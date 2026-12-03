import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  createDefaultConfig,
  setCameraEnabled,
  setParentalPin,
  updateDaySettings,
} from '../src/domain/config'
import {
  completeMission,
  confirmGiftFound,
  createEmptyProgress,
  revealHint,
} from '../src/domain/progress'
import {
  applySyncSnapshotToState,
  conflictResolutionBase,
  createEmptySyncSnapshot,
  diffConfigDays,
  hashSyncSnapshot,
  isSyncSnapshotSemanticallyEmpty,
  mergeSyncSnapshots,
  parseSyncSnapshot,
  projectSyncSnapshot,
  reconcileAfterSyncPush,
  replaceSyncDayConfig,
  resolveSyncConflictDay,
  syncSnapshotSignature,
  toSyncDayConfig,
} from '../src/domain/sync'
import {
  isRevisionConflictError,
  parseSyncRpcResponse,
} from '../src/domain/syncRpc'
import {
  isSecretSupabaseKey,
  resolveSupabaseConfig,
} from '../src/domain/supabaseConfig'
import type {
  AppState,
  DaySettings,
  MissionDay,
  PinRecord,
} from '../src/domain/types'
import {
  STORAGE_KEY,
  createInitialState,
  inspectStoredAppState,
  saveAppState,
} from '../src/storage/localState'
import {
  SYNC_METADATA_KEY,
  clearConflict,
  createEmptySyncMetadata,
  hasPendingSync,
  loadSyncMetadata,
  recordConfigChange,
  recordSyncSuccess,
  saveSyncMetadata,
  withConflicts,
  withSyncUser,
  type StoredSyncConflict,
} from '../src/storage/syncMetadata'

const PROJECT_ROOT = resolve(__dirname, '../../..')
const FIRST = '2026-12-01T10:00:00.000Z'
const LATER = '2026-12-01T12:00:00.000Z'
const REMOTE = '2026-12-02T09:00:00.000Z'

const PIN_RECORD: PinRecord = {
  algorithm: 'PBKDF2-SHA-256',
  iterations: 120_000,
  salt: 'AAAAAAAAAAAAAAAAAAAAAA==',
  hash: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
}

class MemoryStorage implements Storage {
  private readonly data = new Map<string, string>()

  get length(): number {
    return this.data.size
  }

  clear(): void {
    this.data.clear()
  }

  getItem(key: string): string | null {
    return this.data.get(key) ?? null
  }

  key(index: number): string | null {
    return Array.from(this.data.keys())[index] ?? null
  }

  removeItem(key: string): void {
    this.data.delete(key)
  }

  setItem(key: string, value: string): void {
    this.data.set(key, value)
  }
}

function stateWithGift(day: MissionDay, at: string): AppState {
  const initial = createInitialState()
  const progress = confirmGiftFound(
    createEmptyProgress(),
    day,
    new Date(at),
  )

  return { ...initial, progress }
}

function stateWithMission(day: MissionDay, at: string): AppState {
  const initial = createInitialState()
  const progress = completeMission(
    createEmptyProgress(),
    day,
    new Date(at),
  )

  return { ...initial, progress }
}

function stateWithHint(day: MissionDay, hint: string): AppState {
  const initial = createInitialState()

  return {
    ...initial,
    config: updateDaySettings(initial.config, day, {
      hints: { main: hint },
    }),
  }
}

function snapshotWithHint(day: MissionDay, hint: string) {
  return projectSyncSnapshot(stateWithHint(day, hint), {
    [day]: FIRST,
  })
}

function snapshotWithGift(day: MissionDay, at: string) {
  return projectSyncSnapshot(stateWithGift(day, at), {})
}

test('the projection excludes every local-only surface', () => {
  const initial = createInitialState()
  const state: AppState = {
    ...initial,
    config: setParentalPin(
      setCameraEnabled(initial.config, false),
      PIN_RECORD,
    ),
  }
  const snapshot = projectSyncSnapshot(state, {})
  const json = JSON.stringify(snapshot)

  assert.equal('parental' in snapshot, false)
  assert.equal(json.includes('PBKDF2'), false)
  assert.equal(json.includes('cameraEnabled'), false)
  assert.equal(json.includes('pin'), false)
  assert.equal(json.includes('album'), false)
  assert.equal(json.includes('karaoke'), false)
  assert.equal(json.includes('demo'), false)
})

test('the projection keeps per-day config, progress and config timestamp', () => {
  const initial = createInitialState()
  const state: AppState = {
    ...initial,
    config: updateDaySettings(initial.config, 5, {
      hints: { main: 'Mira cerca del árbol', location: 'En el salón' },
      hidingSpot: 'Detrás del sofá',
      manuallyUnlocked: true,
    }),
    progress: confirmGiftFound(
      completeMission(createEmptyProgress(), 5, new Date(FIRST)),
      5,
      new Date(LATER),
    ),
  }
  const snapshot = projectSyncSnapshot(state, { 5: REMOTE })

  assert.equal(snapshot.days[5].hints.main, 'Mira cerca del árbol')
  assert.equal(snapshot.days[5].hints.location, 'En el salón')
  assert.equal(snapshot.days[5].hidingSpot, 'Detrás del sofá')
  assert.equal(snapshot.days[5].manuallyUnlocked, true)
  assert.equal(snapshot.days[5].updatedAt, REMOTE)
  assert.equal(snapshot.progress[5].missionCompletedAt, FIRST)
  assert.equal(snapshot.progress[5].giftFoundAt, LATER)
})

test('progress merge never loses a star or a revealed hint and keeps the first timestamp', () => {
  const local = snapshotWithGift(1, LATER)
  const remote = snapshotWithGift(1, FIRST)
  const localHint = projectSyncSnapshot(
    {
      ...createInitialState(),
      progress: revealHint(
        createEmptyProgress(),
        3,
        'location',
        new Date(LATER),
      ),
    },
    {},
  )
  const remoteHint = projectSyncSnapshot(
    {
      ...createInitialState(),
      progress: revealHint(
        createEmptyProgress(),
        3,
        'location',
        new Date(FIRST),
      ),
    },
    {},
  )
  const merged = mergeSyncSnapshots({
    local,
    remote,
    base: null,
  })
  const mergedHints = mergeSyncSnapshots({
    local: localHint,
    remote: remoteHint,
    base: null,
  })

  assert.equal(merged.snapshot.progress[1].giftFoundAt, FIRST)
  assert.equal(mergedHints.snapshot.progress[3].locationHintRevealedAt, FIRST)
})

test('progress merge keeps a mission timestamp present on only one side', () => {
  const local = projectSyncSnapshot(stateWithMission(2, LATER), {})
  const remote = projectSyncSnapshot(createInitialState(), {})
  const merged = mergeSyncSnapshots({ local, remote, base: null })

  assert.equal(merged.snapshot.progress[2].missionCompletedAt, LATER)
})

test('first connection never overwrites configured remote hints with local defaults', () => {
  const local = projectSyncSnapshot(createInitialState(), {})
  const remote = snapshotWithHint(5, 'Pista remota')
  const merged = mergeSyncSnapshots({ local, remote, base: null })

  assert.equal(merged.conflicts.length, 0)
  assert.equal(merged.snapshot.days[5].hints.main, 'Pista remota')
  assert.equal(merged.snapshot.days[6].hints.main, null)
})

test('first connection marks a genuinely different configured day as a conflict', () => {
  const local = snapshotWithHint(5, 'Pista local')
  const remote = snapshotWithHint(5, 'Pista remota')
  const merged = mergeSyncSnapshots({ local, remote, base: null })

  assert.equal(merged.conflicts.length, 1)
  assert.equal(merged.conflicts[0]?.day, 5)
  assert.equal(merged.snapshot.days[5].hints.main, 'Pista local')
  assert.equal(merged.configUpdatedAt[5], FIRST)
})

test('with a base, only the side that changed wins', () => {
  const base = snapshotWithHint(1, 'Base')
  const localChanged = snapshotWithHint(1, 'Local')
  const remoteChanged = snapshotWithHint(1, 'Remoto')

  const localWins = mergeSyncSnapshots({
    local: localChanged,
    remote: base,
    base,
  })
  const remoteWins = mergeSyncSnapshots({
    local: base,
    remote: remoteChanged,
    base,
  })

  assert.equal(localWins.conflicts.length, 0)
  assert.equal(localWins.snapshot.days[1].hints.main, 'Local')
  assert.equal(remoteWins.conflicts.length, 0)
  assert.equal(remoteWins.snapshot.days[1].hints.main, 'Remoto')
})

test('a change on both sides becomes an explicit conflict, not a silent overwrite', () => {
  const base = snapshotWithHint(1, 'Base')
  const local = snapshotWithHint(1, 'Local')
  const remote = snapshotWithHint(1, 'Remoto')
  const merged = mergeSyncSnapshots({ local, remote, base })

  assert.equal(merged.conflicts.length, 1)
  assert.equal(merged.conflicts[0]?.local.hints.main, 'Local')
  assert.equal(merged.conflicts[0]?.remote.hints.main, 'Remoto')
  assert.equal(merged.snapshot.days[1].hints.main, 'Local')
})

test('equal config changes on both sides do not create a conflict', () => {
  const base = snapshotWithHint(1, 'Base')
  const local = snapshotWithHint(1, 'Igual')
  const remote = snapshotWithHint(1, 'Igual')
  const merged = mergeSyncSnapshots({ local, remote, base })

  assert.equal(merged.conflicts.length, 0)
  assert.equal(merged.snapshot.days[1].hints.main, 'Igual')
})

test('applying a snapshot preserves parental settings and replaces syncable data', () => {
  const initial = createInitialState()
  const state: AppState = {
    ...initial,
    config: setParentalPin(
      setCameraEnabled(initial.config, false),
      PIN_RECORD,
    ),
  }
  const snapshot = mergeSyncSnapshots({
    local: projectSyncSnapshot(state, {}),
    remote: {
      ...projectSyncSnapshot(createInitialState(), {}),
      days: {
        ...projectSyncSnapshot(createInitialState(), {}).days,
        4: toSyncDayConfig(
          {
            hidingSpot: 'Armario',
            hints: { main: 'Pista 4', location: null },
            manuallyUnlocked: true,
          } satisfies DaySettings,
          REMOTE,
        ),
      },
      progress: {
        ...projectSyncSnapshot(createInitialState(), {}).progress,
        4: {
          missionCompletedAt: FIRST,
          giftFoundAt: FIRST,
          hintRevealedAt: null,
          locationHintRevealedAt: null,
        },
      },
    },
    base: null,
  }).snapshot
  const next = applySyncSnapshotToState(state, snapshot)

  assert.equal(next.config.parental.pin, PIN_RECORD)
  assert.equal(next.config.parental.cameraEnabled, false)
  assert.equal(next.config.days[4].hints.main, 'Pista 4')
  assert.equal(next.config.days[4].hidingSpot, 'Armario')
  assert.equal(next.progress.days[4]?.giftFoundAt, FIRST)
})

test('diffConfigDays ignores PIN and camera changes but reports day edits', () => {
  const initial = createDefaultConfig()
  const pinOnly = setParentalPin(initial, PIN_RECORD)
  const cameraOnly = setCameraEnabled(initial, false)
  const dayEdit = updateDaySettings(initial, 3, {
    hints: { main: 'Pista' },
  })

  assert.deepEqual(diffConfigDays(initial, pinOnly), [])
  assert.deepEqual(diffConfigDays(initial, cameraOnly), [])
  assert.deepEqual(diffConfigDays(initial, dayEdit), [3])
})

test('the sync signature ignores the informational config timestamp', () => {
  const state = stateWithHint(5, 'Misma pista')
  const first = projectSyncSnapshot(state, { 5: FIRST })
  const later = projectSyncSnapshot(state, { 5: LATER })

  assert.equal(syncSnapshotSignature(first), syncSnapshotSignature(later))
  assert.equal(hashSyncSnapshot(first), hashSyncSnapshot(later))

  const changed = projectSyncSnapshot(stateWithGift(5, FIRST), { 5: FIRST })
  assert.notEqual(hashSyncSnapshot(first), hashSyncSnapshot(changed))
})

test('defaults-only snapshots are semantically empty until real data exists', () => {
  const empty = projectSyncSnapshot(createInitialState(), {})
  const withHint = snapshotWithHint(5, 'Pista real')
  const withStar = snapshotWithGift(5, FIRST)

  assert.equal(isSyncSnapshotSemanticallyEmpty(empty), true)
  assert.equal(isSyncSnapshotSemanticallyEmpty(withHint), false)
  assert.equal(isSyncSnapshotSemanticallyEmpty(withStar), false)
})

test('pending local work survives a reload through sync metadata', () => {
  const storage = new MemoryStorage()
  const base = snapshotWithGift(1, FIRST)
  const metadata = recordSyncSuccess(
    createEmptySyncMetadata('user-a'),
    2,
    base,
    REMOTE,
  )

  assert.equal(saveSyncMetadata(metadata, storage), true)

  const loaded = loadSyncMetadata(storage)
  const unchanged = projectSyncSnapshot(stateWithGift(1, FIRST), {})
  const withNewStar = projectSyncSnapshot(stateWithGift(2, LATER), {})

  assert.equal(hasPendingSync(loaded, unchanged), false)
  assert.equal(hasPendingSync(loaded, withNewStar), true)
})

test('the family sync hook auto-pulls, auto-pushes and keeps pending work after reload', () => {
  const hook = readFileSync(
    resolve(PROJECT_ROOT, 'src/sync/useFamilySync.ts'),
    'utf8',
  )

  assert.match(hook, /hasPendingSync/)
  assert.match(hook, /requestFirstPushBackup/)
  assert.match(hook, /beforeFirstPush: requestFirstPushBackup/)
  assert.match(hook, /outcome\.kind === 'no-data'/)
  assert.match(hook, /getSession\(\)/)
  assert.match(hook, /onAuthStateChange/)
  assert.match(hook, /addEventListener\('online'/)
  assert.match(hook, /addEventListener\('focus'/)
  assert.match(hook, /visibilitychange/)
  assert.match(hook, /pageshow/)
  assert.match(hook, /notifyConfigChange/)
  assert.match(hook, /notifyProgressChange/)
  assert.match(hook, /setDirty\(true\)\s+scheduleAutoSync\(\)/)
  assert.match(hook, /getSession\(\)[\s\S]*?performSyncRef\.current\(\)/)
  assert.match(
    hook,
    /onAuthStateChange[\s\S]*?performSyncRef\.current\(\)/,
  )
  assert.match(hook, /function handleOnline\(\)[\s\S]*?scheduleRef\.current\(\)/)
  assert.doesNotMatch(hook, /importLocal|ready-to-import/)
})

test('the hook never exposes or resolves conflicts without a valid local snapshot', () => {
  const hook = readFileSync(
    resolve(PROJECT_ROOT, 'src/sync/useFamilySync.ts'),
    'utf8',
  )

  assert.match(hook, /conflicts: localValid \? metadata\.conflicts : \[\]/)
  assert.match(
    hook,
    /function resolveConflict[\s\S]*?localSnapshotStatusRef\.current\(\) !== 'valid'[\s\S]*?needs-recovery/,
  )
  assert.match(
    hook,
    /metadataRef\.current\.conflicts\.length > 0 &&[\s\S]*?localSnapshotStatusRef\.current\(\) !== 'valid'/,
  )
})

test('demo and adult preview pause sync before any remote read or write', () => {
  const app = readFileSync(resolve(PROJECT_ROOT, 'src/App.tsx'), 'utf8')
  const hook = readFileSync(
    resolve(PROJECT_ROOT, 'src/sync/useFamilySync.ts'),
    'utf8',
  )

  assert.match(app, /const syncPaused = usingDemoProgress \|\| special25Preview/)
  assert.match(app, /enabled: !syncPaused/)
  assert.match(app, /if \(usingDemoProgress\)/)
  assert.match(hook, /if \(!enabledRef\.current\)/)
  assert.match(hook, /!isCurrentSession\(userId, epoch\) \|\| !enabledRef\.current/)
})

test('parseSyncSnapshot rejects unknown, incomplete or malformed snapshots', () => {
  assert.equal(parseSyncSnapshot({ schemaVersion: 999 }), null)
  assert.equal(parseSyncSnapshot(null), null)
  assert.equal(
    parseSyncSnapshot({ schemaVersion: 1, days: {}, progress: {} }),
    null,
  )

  const complete = createEmptySyncSnapshot()
  const incomplete = {
    ...complete,
    days: { ...complete.days, 7: undefined },
  }

  assert.equal(parseSyncSnapshot(incomplete), null)
  assert.ok(parseSyncSnapshot(complete))
  assert.equal(parseSyncSnapshot(complete)?.days[1].hints.main, null)
})

test('replaceSyncDayConfig changes one day only', () => {
  const snapshot = createEmptySyncSnapshot()
  const next = replaceSyncDayConfig(
    snapshot,
    7,
    toSyncDayConfig(
      {
        hidingSpot: null,
        hints: { main: 'Día 7', location: null },
        manuallyUnlocked: false,
      },
      REMOTE,
    ),
  )

  assert.equal(next.days[7].hints.main, 'Día 7')
  assert.equal(next.days[8].hints.main, null)
})

test('a local change made during a push is reconciled and stays pending', () => {
  const pushed = createEmptySyncSnapshot()
  const currentWithStar = projectSyncSnapshot(stateWithGift(1, FIRST), {})
  const currentWithHint = projectSyncSnapshot(stateWithHint(2, 'Editada durante el envío'), {
    2: LATER,
  })

  const withStar = reconcileAfterSyncPush(currentWithStar, pushed)
  const withHint = reconcileAfterSyncPush(currentWithHint, pushed)
  const unchanged = reconcileAfterSyncPush(pushed, pushed)

  assert.equal(withStar.pending, true)
  assert.equal(withStar.snapshot.progress[1].giftFoundAt, FIRST)
  assert.equal(withHint.pending, true)
  assert.equal(withHint.snapshot.days[2].hints.main, 'Editada durante el envío')
  assert.equal(withHint.snapshot.days[2].updatedAt, LATER)
  assert.equal(unchanged.pending, false)
  assert.equal(unchanged.snapshot.progress[1].giftFoundAt, null)
})

test('using local in a conflict applies the current day, not the stale conflict copy', () => {
  const base = snapshotWithHint(5, 'Base')
  const local = snapshotWithHint(5, 'Local anterior')
  const remote = snapshotWithHint(5, 'Remoto')
  const conflict = mergeSyncSnapshots({ local, remote, base }).conflicts[0]

  assert.ok(conflict)

  const current = projectSyncSnapshot(
    stateWithHint(5, 'Editado después del conflicto'),
    { 5: LATER },
  )
  const resolution = resolveSyncConflictDay(current, conflict, 'local')

  assert.equal(
    resolution.snapshot.days[5].hints.main,
    'Editado después del conflicto',
  )
  assert.equal(resolution.config.updatedAt, LATER)
  assert.notEqual(resolution.config.hints.main, conflict.local.hints.main)
})

test('the conflict base comes from the real remote snapshot, never local-only days', () => {
  const base = snapshotWithHint(5, 'Remota 5')
  const initial = createInitialState()
  const localState: AppState = {
    ...initial,
    config: updateDaySettings(
      updateDaySettings(initial.config, 5, {
        hints: { main: 'Local 5' },
      }),
      7,
      { hints: { main: 'Solo local 7' } },
    ),
  }
  const local = projectSyncSnapshot(localState, {})
  const remote = snapshotWithHint(5, 'Remota 5')
  const conflict = mergeSyncSnapshots({ local, remote, base: null }).conflicts[0]

  assert.ok(conflict)

  const resolutionBase = conflictResolutionBase(base, 5, conflict)

  assert.ok(resolutionBase)
  assert.equal(resolutionBase?.days[5].hints.main, 'Remota 5')
  assert.equal(resolutionBase?.days[7].hints.main, null)
  assert.notEqual(resolutionBase?.days[7].hints.main, local.days[7].hints.main)
  assert.equal(conflictResolutionBase(null, 5, conflict), null)
})

test('inspectStoredAppState distinguishes valid, missing and invalid snapshots', () => {
  const storage = new MemoryStorage()
  const state = createInitialState()

  assert.equal(inspectStoredAppState(storage), 'missing')

  assert.equal(saveAppState(state, storage), true)
  assert.equal(inspectStoredAppState(storage), 'valid')

  storage.setItem(STORAGE_KEY, '{')
  assert.equal(inspectStoredAppState(storage), 'invalid')

  storage.setItem(
    STORAGE_KEY,
    JSON.stringify({ schemaVersion: 1, config: {}, progress: {} }),
  )
  assert.equal(inspectStoredAppState(storage), 'invalid')

  const incomplete = JSON.parse(JSON.stringify(state)) as {
    config: { days: Record<string, unknown> }
  }
  delete incomplete.config.days[7]
  storage.setItem(STORAGE_KEY, JSON.stringify(incomplete))
  assert.equal(inspectStoredAppState(storage), 'invalid')
})

test('sync metadata round-trips through storage and survives corrupt data', () => {
  const storage = new MemoryStorage()
  const base = snapshotWithHint(5, 'Remota')
  const conflict: StoredSyncConflict = {
    day: 5,
    local: toSyncDayConfig(createDefaultConfig().days[5]),
    remote: base.days[5],
    detectedAt: REMOTE,
  }
  const changed = recordConfigChange(createEmptySyncMetadata(), [3, 5], FIRST)
  assert.equal(changed.configUpdatedAt[3], FIRST)
  assert.equal(changed.configUpdatedAt[5], FIRST)

  const metadata = withConflicts(changed, [conflict])
  const synced = recordSyncSuccess(metadata, 4, base, REMOTE)

  assert.equal(saveSyncMetadata(synced, storage), true)

  const loaded = loadSyncMetadata(storage)
  assert.equal(loaded.lastSyncedRevision, 4)
  assert.equal(loaded.lastSyncedAt, REMOTE)
  assert.equal(loaded.configUpdatedAt[3], undefined)
  assert.equal(loaded.configUpdatedAt[5], FIRST)
  assert.equal(loaded.baseSnapshot?.days[5].hints.main, 'Remota')
  assert.deepEqual(loaded.conflicts, [])

  storage.setItem(SYNC_METADATA_KEY, '{')
  const corrupt = loadSyncMetadata(storage)
  assert.equal(corrupt.baseSnapshot, null)
  assert.deepEqual(corrupt.conflicts, [])

  storage.setItem(SYNC_METADATA_KEY, JSON.stringify({ schemaVersion: 999 }))
  assert.equal(loadSyncMetadata(storage).lastSyncedRevision, null)
})

test('metadata records conflicts and clears them on a successful sync', () => {
  const conflict: StoredSyncConflict = {
    day: 2,
    local: toSyncDayConfig(createDefaultConfig().days[2]),
    remote: {
      ...toSyncDayConfig(createDefaultConfig().days[2]),
      hints: { main: 'Remota', location: null },
    },
    detectedAt: REMOTE,
  }
  const metadata = withConflicts(createEmptySyncMetadata(), [conflict])

  assert.equal(metadata.conflicts.length, 1)

  const synced = recordSyncSuccess(
    metadata,
    2,
    createEmptySyncSnapshot(),
    REMOTE,
  )
  assert.deepEqual(synced.conflicts, [])
  assert.equal(synced.lastSyncedRevision, 2)
})

test('clearing one conflict keeps the other pending conflict', () => {
  const first: StoredSyncConflict = {
    day: 5,
    local: toSyncDayConfig(createDefaultConfig().days[5]),
    remote: snapshotWithHint(5, 'Remota 5').days[5],
    detectedAt: REMOTE,
  }
  const second: StoredSyncConflict = {
    day: 6,
    local: toSyncDayConfig(createDefaultConfig().days[6]),
    remote: snapshotWithHint(6, 'Remota 6').days[6],
    detectedAt: REMOTE,
  }
  const metadata = withConflicts(createEmptySyncMetadata(), [first, second])
  const afterFirst = clearConflict(metadata, 5)

  assert.deepEqual(
    afterFirst.conflicts.map((conflict) => conflict.day),
    [6],
  )

  const afterSecond = clearConflict(afterFirst, 6)
  assert.deepEqual(afterSecond.conflicts, [])
})

test('sync metadata is isolated per Supabase user', () => {
  const userA = withSyncUser(createEmptySyncMetadata(null), 'user-a')

  assert.equal(userA.userId, 'user-a')
  assert.equal(withSyncUser(userA, 'user-a'), userA, 'same user keeps the base')

  const withBase = recordSyncSuccess(
    userA,
    5,
    createEmptySyncSnapshot(),
    REMOTE,
  )
  const userB = withSyncUser(withBase, 'user-b')

  assert.equal(userB.userId, 'user-b')
  assert.equal(userB.baseSnapshot, null)
  assert.equal(userB.lastSyncedRevision, null)
  assert.deepEqual(userB.conflicts, [])

  const signedOut = withSyncUser(userB, null)
  assert.equal(signedOut.userId, null)
  assert.equal(signedOut.baseSnapshot, null)
})

test('RPC errors are classified as a retryable revision conflict only when appropriate', () => {
  assert.equal(isRevisionConflictError({ code: '40001' }), true)
  assert.equal(
    isRevisionConflictError({ message: 'revision_conflict' }),
    true,
  )
  assert.equal(isRevisionConflictError({ code: '42501' }), false)
  assert.equal(isRevisionConflictError(null), false)
})

test('the RPC response parser accepts the jsonb and table shapes only when valid', () => {
  const snapshot = createEmptySyncSnapshot()
  const response = parseSyncRpcResponse({
    revision: 3,
    snapshot,
    updated_at: REMOTE,
  })

  assert.ok(response)
  assert.equal(response?.revision, 3)
  assert.equal(response?.updatedAt, REMOTE)
  assert.equal(response?.snapshot.schemaVersion, 1)

  const arrayResponse = parseSyncRpcResponse([
    { revision: '4', snapshot, updated_at: REMOTE },
  ])
  assert.equal(arrayResponse?.revision, 4)

  assert.equal(parseSyncRpcResponse(null), null)
  assert.equal(parseSyncRpcResponse({ revision: 'x', snapshot }), null)
  assert.equal(
    parseSyncRpcResponse({ revision: 1, snapshot: { schemaVersion: 99 } }),
    null,
  )
})

test('the client uses the revision RPC and never exposes a public sign-up', () => {
  const client = readFileSync(
    resolve(PROJECT_ROOT, 'src/sync/familySyncClient.ts'),
    'utf8',
  )

  assert.match(client, /expected_revision/)
  assert.match(client, /next_snapshot/)
  assert.match(client, /family_sync_apply/)
  assert.match(client, /\.eq\('user_id'/)
  assert.match(client, /signInWithPassword/)
  assert.match(client, /scope: 'local'/)
  assert.doesNotMatch(client, /signUp/)

  const hook = readFileSync(
    resolve(PROJECT_ROOT, 'src/sync/useFamilySync.ts'),
    'utf8',
  )
  assert.match(hook, /clearLocalSession\(\)/)
  assert.match(hook, /withSyncUser/)
  assert.match(hook, /createEmptySyncMetadata\(null\)/)
  assert.match(hook, /finally/)
})

test('the browser client reads only the public URL and publishable key', () => {
  const source = readFileSync(
    resolve(PROJECT_ROOT, 'src/sync/supabaseClient.ts'),
    'utf8',
  )
  const configSource = readFileSync(
    resolve(PROJECT_ROOT, 'src/domain/supabaseConfig.ts'),
    'utf8',
  )

  assert.match(configSource, /VITE_SUPABASE_URL/)
  assert.match(configSource, /VITE_SUPABASE_PUBLISHABLE_KEY/)
  assert.doesNotMatch(configSource, /VITE_SUPABASE_SERVICE_ROLE/)
  assert.match(configSource, /sb_secret_/)
  assert.match(source, /resolveSupabaseConfig/)
  assert.match(source, /persistSession: true/)
  assert.match(source, /autoRefreshToken: true/)
})

test('public Supabase configuration rejects secret keys and malformed URLs', () => {
  const url = 'https://demo.supabase.co'
  const serviceRolePayload = Buffer.from(
    JSON.stringify({ role: 'service_role' }),
  ).toString('base64url')

  assert.equal(isSecretSupabaseKey('sb_secret_abc'), true)
  assert.equal(
    isSecretSupabaseKey(`header.${serviceRolePayload}.signature`),
    true,
  )
  assert.equal(isSecretSupabaseKey('sb_publishable_abc'), false)

  assert.equal(
    resolveSupabaseConfig({
      VITE_SUPABASE_URL: url,
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_abc',
    }),
    null,
  )
  assert.equal(
    resolveSupabaseConfig({
      VITE_SUPABASE_URL: 'not-a-url',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abc',
    }),
    null,
  )
  assert.equal(resolveSupabaseConfig({}), null)

  const valid = resolveSupabaseConfig({
    VITE_SUPABASE_URL: url,
    VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abc',
  })

  assert.equal(valid?.url, url)
  assert.equal(valid?.publishableKey, 'sb_publishable_abc')
})

test('the SQL migration keeps RLS, own-row policies and a SECURITY INVOKER RPC', () => {
  const sql = readFileSync(
    resolve(
      PROJECT_ROOT,
      'supabase/migrations/20261202000000_family_sync.sql',
    ),
    'utf8',
  )

  assert.match(sql, /enable row level security/i)
  assert.match(sql, /for select/i)
  assert.match(sql, /for insert/i)
  assert.match(sql, /for update/i)
  assert.match(sql, /for delete/i)
  assert.match(sql, /security invoker/i)
  assert.doesNotMatch(sql, /security definer/i)
  assert.match(sql, /for update/i)
  assert.match(sql, /expected_revision/)
  assert.match(sql, /revision_conflict/)
  assert.match(sql, /revoke all/i)
  assert.match(sql, /grant execute on function public\.family_sync_apply/i)
})
