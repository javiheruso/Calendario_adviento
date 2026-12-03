/**
 * Pure family-sync attempt engine.
 *
 * The engine is deliberately independent from React, Supabase and storage. The
 * hook injects the current local snapshot, the local persistence callback and a
 * minimal transport. Tests can therefore mutate "local state" during an await
 * and prove that no progress is lost.
 *
 * Guarantees:
 * - a corrupt or unknown local snapshot stops the attempt before any remote
 *   read or write;
 * - a missing local snapshot is allowed to pull a non-empty remote row, but it
 *   never seeds defaults when the remote is empty too;
 * - a non-empty local snapshot pushes automatically into an empty cloud. The
 *   optional first-push backup is best effort and can never block the upload;
 * - the local snapshot is re-read *after* every await, so a star or config edit
 *   made during the request is included;
 * - a change made while the push is in flight is reconciled against the pushed
 *   snapshot and reported as `pending`, so the caller keeps the dirty flag.
 */
import {
  isSyncSnapshotSemanticallyEmpty,
  mergeSyncSnapshots,
  reconcileAfterSyncPush,
  syncSnapshotSignature,
  type SyncConflict,
  type SyncConfigUpdatedAt,
  type SyncSnapshot,
} from './sync'
import { isRevisionConflictError } from './syncRpc'

export type SyncLocalStatus = 'valid' | 'missing' | 'invalid'

export interface SyncRemoteRecord {
  readonly revision: number
  readonly snapshot: SyncSnapshot
}

export interface SyncAttemptTransport {
  readRemote(): Promise<SyncRemoteRecord | null>
  applyRemote(
    expectedRevision: number,
    snapshot: SyncSnapshot,
  ): Promise<SyncRemoteRecord>
}

export interface SyncAttemptInput {
  readonly transport: SyncAttemptTransport
  readonly getLocalStatus: () => SyncLocalStatus
  readonly getCurrentLocal: () => SyncSnapshot
  readonly getBaseSnapshot: () => SyncSnapshot | null
  readonly applyLocal: (snapshot: SyncSnapshot) => boolean
  /** True while an adult has not resolved a previously detected conflict. */
  readonly hasPendingConflicts?: () => boolean
  /**
   * Best-effort local backup attempt before the very first push. The engine
   * swallows any failure, so a blocked download can never block the upload.
   */
  readonly beforeFirstPush?: () => void
}

export type SyncAttemptOutcome =
  | {
      readonly kind: 'local-invalid'
      readonly localStatus: Exclude<SyncLocalStatus, 'valid'>
    }
  | { readonly kind: 'conflicts-pending' }
  | {
      readonly kind: 'no-data'
      readonly localStatus: 'valid' | 'missing'
    }
  | { readonly kind: 'local-persist-failed' }
  | {
      readonly kind: 'conflict'
      readonly snapshot: SyncSnapshot
      readonly conflicts: readonly SyncConflict[]
      readonly configUpdatedAt: SyncConfigUpdatedAt
      readonly remote: SyncRemoteRecord
    }
  | {
      readonly kind: 'synced'
      readonly snapshot: SyncSnapshot
      readonly remote: SyncRemoteRecord
      readonly pending: boolean
    }
  | { readonly kind: 'revision-conflict' }

async function finishAfterPush(
  input: SyncAttemptInput,
  pushed: SyncRemoteRecord,
): Promise<SyncAttemptOutcome> {
  const afterPush = input.getCurrentLocal()
  const reconciliation = reconcileAfterSyncPush(afterPush, pushed.snapshot)

  if (
    syncSnapshotSignature(reconciliation.snapshot) !==
      syncSnapshotSignature(afterPush) &&
    !input.applyLocal(reconciliation.snapshot)
  ) {
    return { kind: 'local-persist-failed' }
  }

  return {
    kind: 'synced',
    snapshot: reconciliation.snapshot,
    remote: pushed,
    pending: reconciliation.pending,
  }
}

export async function runSyncAttempt(
  input: SyncAttemptInput,
): Promise<SyncAttemptOutcome> {
  const initialStatus = input.getLocalStatus()

  if (initialStatus === 'invalid') {
    // A corrupt/unknown snapshot needs an explicit adult recovery action. The
    // remote row is never read or modified from this state.
    return { kind: 'local-invalid', localStatus: 'invalid' }
  }

  if (input.hasPendingConflicts?.()) {
    if (initialStatus !== 'valid') {
      // Persisted conflicts were detected against a valid local snapshot. If
      // that snapshot is now missing, resolving against the in-memory defaults
      // could erase non-conflicting remote configuration. Validity wins over
      // conflicts: only the explicit adult recovery path may continue.
      return { kind: 'local-invalid', localStatus: initialStatus }
    }

    // Do not advance the base or push while an adult has unresolved days.
    // Otherwise the next merge could mask those pending conflicts.
    return { kind: 'conflicts-pending' }
  }

  const remote = await input.transport.readRemote()
  const afterReadStatus = input.getLocalStatus()

  if (afterReadStatus === 'invalid') {
    return { kind: 'local-invalid', localStatus: 'invalid' }
  }

  if (!remote) {
    if (afterReadStatus === 'missing') {
      // No local data and no remote row: a clean empty state. Never seed the
      // cloud with defaults from a device that has not created real data.
      return { kind: 'no-data', localStatus: 'missing' }
    }

    const local = input.getCurrentLocal()

    if (isSyncSnapshotSemanticallyEmpty(local)) {
      // Defaults alone are not worth a remote row. Wait for a real change.
      return { kind: 'no-data', localStatus: 'valid' }
    }

    if (input.beforeFirstPush) {
      try {
        input.beforeFirstPush()
      } catch {
        // The backup is optional; a blocked or failed download must never
        // prevent the first push.
      }
    }

    let pushed: SyncRemoteRecord

    try {
      pushed = await input.transport.applyRemote(0, local)
    } catch (error) {
      if (isRevisionConflictError(error)) {
        return { kind: 'revision-conflict' }
      }

      throw error
    }

    return finishAfterPush(input, pushed)
  }

  if (afterReadStatus === 'missing') {
    if (isSyncSnapshotSemanticallyEmpty(remote.snapshot)) {
      // The remote row exists but only holds defaults: keep the device empty
      // instead of writing defaults that were never real family data.
      return { kind: 'no-data', localStatus: 'missing' }
    }

    // A new device recovers the remote snapshot automatically; no manual
    // import step is required.
    if (!input.applyLocal(remote.snapshot)) {
      return { kind: 'local-persist-failed' }
    }

    return {
      kind: 'synced',
      snapshot: remote.snapshot,
      remote,
      pending: false,
    }
  }

  // Re-read after the await: a local star or config edit may have happened
  // while the remote snapshot was being fetched.
  const currentLocal = input.getCurrentLocal()
  const currentStatus = input.getLocalStatus()

  if (currentStatus !== 'valid') {
    return { kind: 'local-invalid', localStatus: currentStatus }
  }

  const merged = mergeSyncSnapshots({
    local: currentLocal,
    remote: remote.snapshot,
    base: input.getBaseSnapshot(),
  })
  const currentSignature = syncSnapshotSignature(currentLocal)
  const mergedSignature = syncSnapshotSignature(merged.snapshot)

  if (mergedSignature !== currentSignature && !input.applyLocal(merged.snapshot)) {
    return { kind: 'local-persist-failed' }
  }

  if (merged.conflicts.length > 0) {
    return {
      kind: 'conflict',
      snapshot: merged.snapshot,
      conflicts: merged.conflicts,
      configUpdatedAt: merged.configUpdatedAt,
      remote,
    }
  }

  if (mergedSignature === syncSnapshotSignature(remote.snapshot)) {
    return {
      kind: 'synced',
      snapshot: merged.snapshot,
      remote,
      pending: false,
    }
  }

  let pushed: SyncRemoteRecord

  try {
    pushed = await input.transport.applyRemote(remote.revision, merged.snapshot)
  } catch (error) {
    if (isRevisionConflictError(error)) {
      return { kind: 'revision-conflict' }
    }

    throw error
  }

  return finishAfterPush(input, pushed)
}
