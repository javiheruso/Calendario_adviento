/**
 * Family-sync orchestration.
 *
 * The hook keeps the local app state as the source of truth. A remote read is
 * merged locally *first*, persisted through `applySnapshot`, and only then
 * pushed. The pure `runSyncAttempt` engine re-reads the current local state
 * after every await, so a star or config edit made during the request is never
 * lost.
 *
 * Auto-sync is intentionally quiet and debounced: a local save schedules a
 * retry, and online/focus/visibility/pageshow events retry a pending sync.
 * Nothing here navigates or blocks the child flow.
 */
import { useEffect, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import {
  conflictResolutionBase,
  isSyncSnapshotSemanticallyEmpty,
  projectSyncSnapshot,
  resolveSyncConflictDay,
  syncSnapshotSignature,
  toSyncDayConfig,
  type SyncSnapshot,
} from '../domain/sync'
import { runSyncAttempt } from '../domain/syncEngine'
import type { AppConfig, AppState, MissionDay } from '../domain/types'
import { createLocalBackup } from '../storage/localBackup'
import { downloadLocalBackup } from '../storage/localBackupDownload'
import { inspectStoredAppState, loadAppState, type StoredAppStateStatus } from '../storage/localState'
import {
  clearConflict,
  createEmptySyncMetadata,
  hasPendingSync,
  loadSyncMetadata,
  recordConfigChange,
  recordSyncConflicts,
  recordSyncSuccess,
  saveSyncMetadata,
  setDayConfigTimestamp,
  withSyncUser,
  type StoredSyncConflict,
  type SyncMetadata,
} from '../storage/syncMetadata'
import {
  createFamilySyncClient,
  type FamilySyncClient,
} from './familySyncClient'
import { createSupabaseBrowserClient } from './supabaseClient'

export type FamilySyncStatus =
  | 'not-configured'
  | 'initializing'
  | 'signed-out'
  | 'offline'
  | 'synced'
  | 'syncing'
  | 'error'
  | 'conflict'
  | 'needs-recovery'
  | 'dirty'
  | 'no-data'

export type ConflictChoice = 'local' | 'remote'

/**
 * Outcome of the optional local-backup download. `ok: true` means the browser
 * was asked to download the file; it is not a claim that the file finished
 * saving. `local-invalid` means there is no valid stored snapshot to copy, so
 * the app refuses to export in-memory defaults as if they were real data.
 */
export type BackupExportResult =
  | { readonly ok: true; readonly createdAt: string }
  | { readonly ok: false; readonly reason: 'local-invalid' | 'download-failed' }

export interface UseFamilySyncOptions {
  readonly enabled: boolean
  readonly getState: () => AppState
  readonly applySnapshot: (snapshot: SyncSnapshot) => boolean
  readonly localSnapshotStatus: () => StoredAppStateStatus
}

export interface FamilySyncApi {
  readonly isConfigured: boolean
  readonly status: FamilySyncStatus
  readonly sessionEmail: string | null
  readonly busy: boolean
  readonly error: string | null
  readonly online: boolean
  readonly lastSyncedAt: string | null
  readonly conflicts: readonly StoredSyncConflict[]
  exportBackup(): BackupExportResult
  signIn(email: string, password: string): Promise<void>
  signOut(): Promise<void>
  syncNow(): Promise<void>
  recoverFromRemote(): Promise<void>
  resolveConflict(day: MissionDay, choice: ConflictChoice): void
  notifyConfigChange(days: readonly MissionDay[], nextConfig: AppConfig): void
  notifyProgressChange(): void
}

const AUTO_SYNC_DEBOUNCE_MS = 4000
const METADATA_SAVE_ERROR =
  'No se pudo guardar el estado local de sincronización en este dispositivo.'
const LOCAL_INVALID_ERROR =
  'La copia local falta, está incompleta o es desconocida. La sincronización automática está detenida para no subir valores por defecto ni sustituir la nube. Un adulto debe recuperar desde la nube o volver a guardar una copia local válida.'

class LocalPersistError extends Error {
  constructor() {
    super('local_persist_failed')
    this.name = 'LocalPersistError'
  }
}

class SyncAbortedError extends Error {
  constructor() {
    super('sync_aborted')
    this.name = 'SyncAbortedError'
  }
}

function nowIso(): string {
  return new Date().toISOString()
}

export function useFamilySync(options: UseFamilySyncOptions): FamilySyncApi {
  const [client] = useState(() => createSupabaseBrowserClient())
  const [remoteClient] = useState<FamilySyncClient | null>(() =>
    client ? createFamilySyncClient(client) : null,
  )
  const [initial] = useState(() => {
    const initialMetadata = loadSyncMetadata()
    const snapshot = projectSyncSnapshot(
      options.getState(),
      initialMetadata.configUpdatedAt,
    )
    const pending =
      options.localSnapshotStatus() === 'valid' &&
      !isSyncSnapshotSemanticallyEmpty(snapshot) &&
      hasPendingSync(initialMetadata, snapshot)

    return { metadata: initialMetadata, pending }
  })
  const [metadata, setMetadata] = useState<SyncMetadata>(initial.metadata)
  const [session, setSession] = useState<Session | null>(null)
  const [status, setStatus] = useState<FamilySyncStatus>(() =>
    client ? 'initializing' : 'not-configured',
  )
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )
  const [localValid, setLocalValid] = useState(
    () => options.localSnapshotStatus() === 'valid',
  )
  const [dirty, setDirty] = useState(initial.pending)

  const metadataRef = useRef(metadata)
  const sessionRef = useRef(session)
  const onlineRef = useRef(online)
  const getStateRef = useRef(options.getState)
  const enabledRef = useRef(options.enabled)
  const applySnapshotRef = useRef(options.applySnapshot)
  const localSnapshotStatusRef = useRef(options.localSnapshotStatus)
  const busyRef = useRef(false)
  const sessionEpochRef = useRef(0)
  const timerRef = useRef<number | null>(null)
  const performSyncRef = useRef<() => Promise<void>>(async () => {})
  const scheduleRef = useRef<() => void>(() => {})

  useEffect(() => {
    metadataRef.current = metadata
    sessionRef.current = session
    onlineRef.current = online
    getStateRef.current = options.getState
    enabledRef.current = options.enabled
    applySnapshotRef.current = options.applySnapshot
    localSnapshotStatusRef.current = options.localSnapshotStatus
  }, [
    metadata,
    session,
    online,
    options.getState,
    options.enabled,
    options.applySnapshot,
    options.localSnapshotStatus,
  ])

  function currentLocalSnapshot(): SyncSnapshot {
    return projectSyncSnapshot(
      getStateRef.current(),
      metadataRef.current.configUpdatedAt,
    )
  }

  /**
   * Pending work is derived from the persisted base snapshot and the current
   * local snapshot, so unsynced changes survive a reload without an in-memory
   * flag. Defaults-only snapshots are never considered pending.
   */
  function hasPendingLocalWork(source: SyncMetadata = metadataRef.current): boolean {
    if (localSnapshotStatusRef.current() !== 'valid') {
      return false
    }

    const snapshot = projectSyncSnapshot(
      getStateRef.current(),
      source.configUpdatedAt,
    )

    return (
      !isSyncSnapshotSemanticallyEmpty(snapshot) &&
      hasPendingSync(source, snapshot)
    )
  }

  function isCurrentSession(userId: string, epoch: number): boolean {
    return (
      sessionEpochRef.current === epoch &&
      sessionRef.current?.user.id === userId
    )
  }

  function commitMetadata(next: SyncMetadata): boolean {
    metadataRef.current = next
    setMetadata(next)
    return saveSyncMetadata(next)
  }

  function ensureMetadataUser(userId: string): void {
    const next = withSyncUser(metadataRef.current, userId)

    if (next === metadataRef.current) {
      return
    }

    if (!commitMetadata(next)) {
      setError(METADATA_SAVE_ERROR)
      setStatus('error')
      return
    }

    setLocalValid(localSnapshotStatusRef.current() === 'valid')
    setDirty(hasPendingLocalWork(next))
  }

  function clearLocalSession(): void {
    sessionEpochRef.current += 1
    sessionRef.current = null
    setSession(null)
    setStatus('signed-out')
    setDirty(false)

    if (!commitMetadata(createEmptySyncMetadata(null))) {
      setError(METADATA_SAVE_ERROR)
    }

    setLocalValid(localSnapshotStatusRef.current() === 'valid')
  }

  function cancelAutoSync(): void {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  function scheduleAutoSync(): void {
    if (!enabledRef.current || !sessionRef.current || !remoteClient) {
      return
    }

    if (metadataRef.current.conflicts.length > 0) {
      if (localSnapshotStatusRef.current() !== 'valid') {
        setLocalValid(false)
        setStatus('needs-recovery')
      } else {
        setStatus('conflict')
      }
      return
    }

    if (!onlineRef.current) {
      setStatus('offline')
      return
    }

    cancelAutoSync()
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      void performSyncRef.current()
    }, AUTO_SYNC_DEBOUNCE_MS)
  }

  /**
   * Requests the optional local backup once before the first push. The caller
   * (the pure engine) treats this as best effort: a blocked download never
   * stops the upload.
   */
  function requestFirstPushBackup(): void {
    if (metadataRef.current.firstPushBackupAt !== null) {
      return
    }

    // Ignore the export result on purpose: success, a blocked download and a
    // missing browser API all allow the first push to continue.
    exportBackup()

    const next: SyncMetadata = {
      ...metadataRef.current,
      firstPushBackupAt: nowIso(),
    }
    metadataRef.current = next
    setMetadata(next)
    saveSyncMetadata(next)
  }

  async function performSync(): Promise<void> {
    if (!remoteClient) {
      setStatus('not-configured')
      return
    }

    if (!enabledRef.current) {
      return
    }

    if (!sessionRef.current) {
      setStatus('signed-out')
      return
    }

    if (
      metadataRef.current.conflicts.length > 0 &&
      localSnapshotStatusRef.current() !== 'valid'
    ) {
      // Conflicts were detected against a valid local snapshot. A missing or
      // corrupt snapshot must never be resolved with defaults.
      setLocalValid(false)
      setError(LOCAL_INVALID_ERROR)
      setDirty(false)
      setStatus('needs-recovery')
      return
    }

    if (!onlineRef.current) {
      setStatus('offline')
      return
    }

    if (metadataRef.current.conflicts.length > 0) {
      setLocalValid(true)
      setStatus('conflict')
      return
    }

    if (busyRef.current) {
      return
    }

    const userId = sessionRef.current.user.id
    const epoch = sessionEpochRef.current

    busyRef.current = true
    setBusy(true)
    setError(null)
    setStatus('syncing')

    try {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const outcome = await runSyncAttempt({
          transport: {
            readRemote: async () => {
              const remote = await remoteClient.readRemote(userId)

              if (!isCurrentSession(userId, epoch) || !enabledRef.current) {
                throw new SyncAbortedError()
              }

              return remote
            },
            applyRemote: async (expectedRevision, snapshot) => {
              if (!isCurrentSession(userId, epoch) || !enabledRef.current) {
                throw new SyncAbortedError()
              }

              const pushed = await remoteClient.applyRemote(
                expectedRevision,
                snapshot,
              )

              if (!isCurrentSession(userId, epoch) || !enabledRef.current) {
                throw new SyncAbortedError()
              }

              return pushed
            },
          },
          getLocalStatus: () => localSnapshotStatusRef.current(),
          getCurrentLocal: currentLocalSnapshot,
          getBaseSnapshot: () => metadataRef.current.baseSnapshot,
          hasPendingConflicts: () =>
            metadataRef.current.conflicts.length > 0,
          beforeFirstPush: requestFirstPushBackup,
          applyLocal: (snapshot) => {
            if (!isCurrentSession(userId, epoch) || !enabledRef.current) {
              return false
            }

            return applySnapshotRef.current(snapshot)
          },
        })

        if (!isCurrentSession(userId, epoch)) {
          return
        }

        if (outcome.kind === 'local-invalid') {
          setLocalValid(false)
          setError(LOCAL_INVALID_ERROR)
          setDirty(false)
          setStatus('needs-recovery')
          return
        }

        if (outcome.kind === 'conflicts-pending') {
          setLocalValid(true)
          setStatus('conflict')
          return
        }

        if (outcome.kind === 'no-data') {
          // Empty cloud plus defaults or a missing local copy: stay quiet and
          // wait for a real local change instead of creating a row or looping.
          setLocalValid(outcome.localStatus === 'valid')
          setDirty(false)
          setStatus('no-data')
          return
        }

        if (outcome.kind === 'local-persist-failed') {
          setError(
            'No se pudieron guardar los cambios sincronizados en este dispositivo. No se subió nada a la nube.',
          )
          setStatus('error')
          return
        }

        if (outcome.kind === 'conflict') {
          const conflicts: StoredSyncConflict[] = outcome.conflicts.map(
            (conflict) => ({ ...conflict, detectedAt: nowIso() }),
          )

          // Persist the real remote snapshot as the base, never a synthetic
          // local copy. Non-conflicting local-only days stay comparable and
          // pending conflicts remain explicitly blocked until resolved.
          if (
            !commitMetadata(
              recordSyncConflicts(
                metadataRef.current,
                outcome.remote.snapshot,
                outcome.configUpdatedAt,
                conflicts,
              ),
            )
          ) {
            setError(METADATA_SAVE_ERROR)
            setStatus('error')
            return
          }

          setDirty(true)
          setLocalValid(true)
          setStatus('conflict')
          return
        }

        if (outcome.kind === 'revision-conflict') {
          if (attempt === 0) {
            continue
          }

          setError(
            'La nube cambió mientras se sincronizaba. Los cambios locales se conservan; vuelve a intentarlo.',
          )
          setStatus('error')
          return
        }

        // synced
        const priorMetadata = metadataRef.current
        const syncedMetadata = recordSyncSuccess(
          priorMetadata,
          outcome.remote.revision,
          outcome.remote.snapshot,
          nowIso(),
        )
        const nextMetadata = outcome.pending
          ? {
              ...syncedMetadata,
              // Keep the timestamps of local edits made while the push was in
              // flight; the next sync will send them.
              configUpdatedAt: priorMetadata.configUpdatedAt,
            }
          : syncedMetadata
        const alreadyCurrent =
          !outcome.pending &&
          priorMetadata.lastSyncedRevision === outcome.remote.revision &&
          priorMetadata.baseSnapshot !== null &&
          syncSnapshotSignature(priorMetadata.baseSnapshot) ===
            syncSnapshotSignature(outcome.remote.snapshot)

        // A focus/online event on an unchanged device must not rewrite the
        // same metadata again.
        if (!alreadyCurrent && !commitMetadata(nextMetadata)) {
          setError(METADATA_SAVE_ERROR)
          setStatus('error')
          return
        }

        setLocalValid(true)

        if (outcome.pending) {
          setDirty(true)
          setStatus('dirty')
          scheduleAutoSync()
        } else {
          setDirty(false)
          setStatus('synced')
        }

        return
      }
    } catch (syncError) {
      if (syncError instanceof SyncAbortedError) {
        return
      }

      if (syncError instanceof LocalPersistError) {
        setError(
          'No se pudieron guardar los cambios sincronizados en este dispositivo. No se subió nada a la nube.',
        )
        setStatus('error')
      } else {
        setError(
          'No se pudo completar la sincronización. Los cambios locales se conservan.',
        )
        setStatus(onlineRef.current ? 'error' : 'offline')
      }
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  function notifyConfigChange(
    days: readonly MissionDay[],
    nextConfig: AppConfig,
  ): void {
    if (!enabledRef.current || days.length === 0) {
      return
    }

    const at = nowIso()
    let next = recordConfigChange(metadataRef.current, days, at)

    // Keep an open conflict's local side current: the adult may edit the day
    // again after the conflict was detected.
    if (next.conflicts.length > 0) {
      next = {
        ...next,
        conflicts: next.conflicts.map((conflict) =>
          days.includes(conflict.day)
            ? {
                ...conflict,
                local: toSyncDayConfig(nextConfig.days[conflict.day], at),
              }
            : conflict,
        ),
      }
    }

    if (!commitMetadata(next)) {
      setError(METADATA_SAVE_ERROR)
      setStatus('error')
      return
    }

    setLocalValid(localSnapshotStatusRef.current() === 'valid')
    setDirty(true)
    scheduleAutoSync()
  }

  function notifyProgressChange(): void {
    if (!enabledRef.current) {
      return
    }

    setLocalValid(localSnapshotStatusRef.current() === 'valid')
    setDirty(true)
    scheduleAutoSync()
  }

  /**
   * Explicit local-only safety copy. It reads the stored `los24regalos:v1`
   * snapshot, builds a versioned JSON document and requests a download. It
   * never writes state, demo progress, stars, storage or sync metadata.
   */
  function exportBackup(): BackupExportResult {
    if (inspectStoredAppState() !== 'valid') {
      return { ok: false, reason: 'local-invalid' }
    }

    const createdAt = nowIso()
    const backup = createLocalBackup(loadAppState(), createdAt)

    if (!downloadLocalBackup(backup)) {
      return { ok: false, reason: 'download-failed' }
    }

    return { ok: true, createdAt }
  }

  async function signIn(email: string, password: string): Promise<void> {
    if (!remoteClient) {
      return
    }

    setBusy(true)
    setError(null)

    try {
      await remoteClient.signIn(email, password)
    } catch {
      setError('No se pudo iniciar sesión. Revisa el correo y la contraseña.')
      setStatus('error')
    } finally {
      setBusy(false)
    }
  }

  async function signOut(): Promise<void> {
    if (!remoteClient) {
      return
    }

    setBusy(true)
    setError(null)
    cancelAutoSync()

    try {
      await remoteClient.signOut()
    } catch {
      setError('No se pudo cerrar la sesión. Vuelve a intentarlo.')
    } finally {
      // A local-scope sign-out clears this device even without network. The
      // in-memory session and sync metadata are cleared regardless of the
      // transport result; the other phone's session is untouched.
      clearLocalSession()
      setBusy(false)
    }
  }

  async function syncNow(): Promise<void> {
    await performSync()
  }

  async function recoverFromRemote(): Promise<void> {
    if (!remoteClient || !sessionRef.current || !enabledRef.current) {
      return
    }

    if (!onlineRef.current) {
      setStatus('offline')
      return
    }

    if (busyRef.current) {
      return
    }

    // Recovery replaces an invalid local copy. If the local snapshot is valid,
    // use the normal merge path so a local star is never overwritten.
    if (localSnapshotStatusRef.current() === 'valid') {
      await performSync()
      return
    }

    const userId = sessionRef.current.user.id
    const epoch = sessionEpochRef.current

    busyRef.current = true
    setBusy(true)
    setError(null)
    setStatus('syncing')

    try {
      const remote = await remoteClient.readRemote(userId)

      if (!isCurrentSession(userId, epoch) || !enabledRef.current) {
        return
      }

      if (!remote || isSyncSnapshotSemanticallyEmpty(remote.snapshot)) {
        setError(
          'La nube no tiene datos para esta cuenta. No hay nada que recuperar; vuelve a configurar la copia local.',
        )
        setStatus('needs-recovery')
        return
      }

      if (!applySnapshotRef.current(remote.snapshot)) {
        throw new LocalPersistError()
      }

      if (
        !commitMetadata(
          recordSyncSuccess(
            metadataRef.current,
            remote.revision,
            remote.snapshot,
            nowIso(),
          ),
        )
      ) {
        setError(METADATA_SAVE_ERROR)
        setStatus('error')
        return
      }

      setDirty(false)
      setLocalValid(true)
      setStatus('synced')
    } catch (recoveryError) {
      if (recoveryError instanceof SyncAbortedError) {
        return
      }

      if (recoveryError instanceof LocalPersistError) {
        setError(
          'No se pudo guardar la copia recuperada en este dispositivo. La nube no se modificó.',
        )
      } else {
        setError(
          'No se pudo recuperar la copia remota. La nube no se modificó; vuelve a intentarlo.',
        )
      }

      setStatus(onlineRef.current ? 'error' : 'offline')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  function resolveConflict(day: MissionDay, choice: ConflictChoice): void {
    if (!enabledRef.current) {
      return
    }

    if (localSnapshotStatusRef.current() !== 'valid') {
      // Conflicts were detected against a valid local snapshot. Resolving them
      // from missing/default state could delete non-conflicting remote config.
      setLocalValid(false)
      setError(LOCAL_INVALID_ERROR)
      setDirty(false)
      setStatus('needs-recovery')
      return
    }

    const conflict = metadataRef.current.conflicts.find(
      (candidate) => candidate.day === day,
    )

    if (!conflict) {
      return
    }

    const currentSnapshot = currentLocalSnapshot()
    const resolution = resolveSyncConflictDay(
      currentSnapshot,
      conflict,
      choice,
    )

    const baseSnapshot = conflictResolutionBase(
      metadataRef.current.baseSnapshot,
      day,
      conflict,
    )

    if (!baseSnapshot) {
      setError(
        'No se puede resolver el conflicto sin la copia remota asociada. Vuelve a sincronizar desde una copia local válida.',
      )
      setStatus('error')
      return
    }

    if (!applySnapshotRef.current(resolution.snapshot)) {
      setError(
        'No se pudo guardar la resolución del conflicto en este dispositivo.',
      )
      setStatus('error')
      return
    }

    // Keep the real remote base for every other day. Only the resolved day is
    // pinned to the observed remote value, so non-conflicting local-only days
    // are not erased when the base advances.
    let nextMetadata: SyncMetadata = {
      ...metadataRef.current,
      baseSnapshot,
    }
    nextMetadata = clearConflict(nextMetadata, day)
    nextMetadata = setDayConfigTimestamp(
      nextMetadata,
      day,
      resolution.config.updatedAt,
    )

    if (!commitMetadata(nextMetadata)) {
      setError(METADATA_SAVE_ERROR)
      setStatus('error')
      return
    }

    setDirty(true)

    if (nextMetadata.conflicts.length > 0) {
      setStatus('conflict')
      return
    }

    setStatus('dirty')

    if (busyRef.current) {
      scheduleAutoSync()
    } else {
      void performSyncRef.current()
    }
  }

  useEffect(() => {
    performSyncRef.current = performSync
    scheduleRef.current = scheduleAutoSync
  })

  useEffect(() => {
    if (!remoteClient) {
      return
    }

    let active = true

    void remoteClient
      .getSession()
      .then((nextSession) => {
        if (!active) {
          return
        }

        sessionRef.current = nextSession
        setSession(nextSession)

        if (nextSession) {
          ensureMetadataUser(nextSession.user.id)
          void performSyncRef.current()
        } else {
          setStatus('signed-out')
        }
      })
      .catch(() => {
        if (active) {
          setStatus('signed-out')
        }
      })

    const unsubscribe = remoteClient.onAuthStateChange((nextSession) => {
      sessionRef.current = nextSession
      setSession(nextSession)

      if (nextSession) {
        setError(null)
        ensureMetadataUser(nextSession.user.id)
        void performSyncRef.current()
      } else {
        clearLocalSession()
      }
    })

    return () => {
      active = false
      unsubscribe()
    }
  }, [remoteClient])

  useEffect(() => {
    function handleOnline() {
      onlineRef.current = true
      setOnline(true)
      scheduleRef.current()
    }

    function handleOffline() {
      onlineRef.current = false
      setOnline(false)

      if (remoteClient && sessionRef.current) {
        setStatus('offline')
      }
    }

    function handleFocus() {
      scheduleRef.current()
    }

    function handleVisibility() {
      if (document.visibilityState === 'visible') {
        scheduleRef.current()
      }
    }

    function handlePageShow() {
      scheduleRef.current()
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    window.addEventListener('focus', handleFocus)
    window.addEventListener('pageshow', handlePageShow)
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('focus', handleFocus)
      window.removeEventListener('pageshow', handlePageShow)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [remoteClient])

  useEffect(() => {
    if (!options.enabled) {
      cancelAutoSync()
      return
    }

    if (session) {
      scheduleRef.current()
    }
  }, [options.enabled, session])

  useEffect(() => {
    if (dirty) {
      scheduleRef.current()
    }
  }, [dirty])

  useEffect(() => {
    return () => {
      cancelAutoSync()
    }
  }, [])

  return {
    isConfigured: Boolean(remoteClient),
    status,
    sessionEmail: session?.user.email ?? null,
    busy,
    error,
    online,
    lastSyncedAt: metadata.lastSyncedAt,
    conflicts: localValid ? metadata.conflicts : [],
    exportBackup,
    signIn,
    signOut,
    syncNow,
    recoverFromRemote,
    resolveConflict,
    notifyConfigChange,
    notifyProgressChange,
  }
}
