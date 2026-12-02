/**
 * Pure family-sync attempt engine.
 *
 * The engine is deliberately independent from React, Supabase and storage. The
 * hook injects the current local snapshot, the local persistence callback and a
 * minimal transport. Tests can therefore mutate "local state" during an await
 * and prove that no progress is lost.
 *
 * Guarantees:
 * - a local snapshot is considered only when it is valid; invalid local state
 *   stops the attempt before any remote read or write;
 * - the local snapshot is re-read *after* every await, so a star or config edit
 *   made during the request is included;
 * - a change made while the push is in flight is reconciled against the pushed
 *   snapshot and reported as `pending`, so the caller keeps the dirty flag.
 */
import {
  mergeSyncSnapshots,
  reconcileAfterSyncPush,
  syncSnapshotSignature,
  type SyncConflict,
  type SyncConfigUpdatedAt,
  type SyncSnapshot,
} from './sync'
import { isRevisionConflictError } from './syncRpc'

export type SyncLocalStatus = 'valid' | 'missing' | 'invalid'
export type SyncAttemptMode = 'auto' | 'manual' | 'import'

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
  readonly mode: SyncAttemptMode
  readonly transport: SyncAttemptTransport
  readonly getLocalStatus: () => SyncLocalStatus
  readonly getCurrentLocal: () => SyncSnapshot
  readonly getBaseSnapshot: () => SyncSnapshot | null
  readonly applyLocal: (snapshot: SyncSnapshot) => boolean
  /** True while an adult has not resolved a previously detected conflict. */
  readonly hasPendingConflicts?: () => boolean
}

export type SyncAttemptOutcome =
  | {
      readonly kind: 'local-invalid'
      readonly localStatus: Exclude<SyncLocalStatus, 'valid'>
    }
  | { readonly kind: 'conflicts-pending' }
  | { readonly kind: 'remote-missing'; readonly local: SyncSnapshot }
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

  if (initialStatus !== 'valid') {
    // No remote read and no defaults: an invalid local snapshot needs an
    // explicit adult recovery/import action. The remote row is never touched.
    return { kind: 'local-invalid', localStatus: initialStatus }
  }

  if (input.hasPendingConflicts?.()) {
    // Do not advance the base or push while an adult has unresolved days.
    // Otherwise the next merge could mask those pending conflicts.
    return { kind: 'conflicts-pending' }
  }

  const remote = await input.transport.readRemote()

  if (!remote) {
    if (input.mode !== 'import') {
      return { kind: 'remote-missing', local: input.getCurrentLocal() }
    }

    const local = input.getCurrentLocal()
    const currentStatus = input.getLocalStatus()

    if (currentStatus !== 'valid') {
      return { kind: 'local-invalid', localStatus: currentStatus }
    }

    if (!input.applyLocal(local)) {
      return { kind: 'local-persist-failed' }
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
