/**
 * Pure interpretation of the `family_sync_apply` RPC response and errors.
 *
 * Keeping this out of the Supabase browser module lets the Node test build
 * cover the concurrency-facing behaviour without importing the network client.
 */
import { parseSyncSnapshot, type SyncSnapshot } from './sync'

export interface SyncRpcResponse {
  readonly revision: number
  readonly snapshot: SyncSnapshot
  readonly updatedAt: string | null
}

/**
 * SQLSTATE 40001 is the migration's `revision_conflict`. The message check is a
 * fallback for clients or proxies that do not preserve the code.
 */
export function isRevisionConflictError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false
  }

  const candidate = error as { code?: unknown; message?: unknown }

  return (
    candidate.code === '40001' ||
    (typeof candidate.message === 'string' &&
      candidate.message.includes('revision_conflict'))
  )
}

function readRevision(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) {
    return value
  }

  if (typeof value === 'string' && /^\d+$/.test(value)) {
    return Number(value)
  }

  return null
}

/**
 * Accepts the JSON object returned by `returns jsonb`, and tolerates a
 * one-element array for compatibility with a future `returns table` variant.
 */
export function parseSyncRpcResponse(value: unknown): SyncRpcResponse | null {
  const record = Array.isArray(value) ? value[0] : value

  if (typeof record !== 'object' || record === null || Array.isArray(record)) {
    return null
  }

  const candidate = record as Record<string, unknown>
  const revision = readRevision(candidate.revision)
  const snapshot = parseSyncSnapshot(candidate.snapshot)

  if (revision === null || !snapshot) {
    return null
  }

  return {
    revision,
    snapshot,
    updatedAt:
      typeof candidate.updated_at === 'string' ? candidate.updated_at : null,
  }
}
