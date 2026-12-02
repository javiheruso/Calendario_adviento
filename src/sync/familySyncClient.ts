/**
 * Thin transport around the Supabase Auth and family-sync RPCs.
 *
 * The app only reads its own row and writes through `family_sync_apply`, which
 * compares `expected_revision` under a row lock. A revision mismatch is a
 * normal concurrent-update signal, not a fatal error: the caller re-reads and
 * merges again.
 */
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { parseSyncSnapshot, type SyncSnapshot } from '../domain/sync'
import {
  isRevisionConflictError,
  parseSyncRpcResponse,
} from '../domain/syncRpc'

export const FAMILY_SYNC_RPC = 'family_sync_apply'
export const FAMILY_SYNC_TABLE = 'family_sync'

export interface RemoteFamilySyncRecord {
  readonly revision: number
  readonly snapshot: SyncSnapshot
  readonly updatedAt: string | null
}

export class RevisionConflictError extends Error {
  constructor() {
    super('revision_conflict')
    this.name = 'RevisionConflictError'
  }
}

export class FamilySyncTransportError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FamilySyncTransportError'
  }
}

function readRevision(value: unknown): number {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) {
    return value
  }

  if (typeof value === 'string' && /^\d+$/.test(value)) {
    return Number(value)
  }

  throw new FamilySyncTransportError('invalid_revision')
}

function readRecord(value: unknown): RemoteFamilySyncRecord {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new FamilySyncTransportError('invalid_remote_record')
  }

  const record = value as Record<string, unknown>
  const snapshot = parseSyncSnapshot(record.snapshot)

  if (!snapshot) {
    throw new FamilySyncTransportError('invalid_remote_snapshot')
  }

  return {
    revision: readRevision(record.revision),
    snapshot,
    updatedAt:
      typeof record.updated_at === 'string' ? record.updated_at : null,
  }
}

export interface FamilySyncClient {
  getSession(): Promise<Session | null>
  onAuthStateChange(listener: (session: Session | null) => void): () => void
  signIn(email: string, password: string): Promise<void>
  signOut(): Promise<void>
  readRemote(userId: string): Promise<RemoteFamilySyncRecord | null>
  applyRemote(
    expectedRevision: number,
    snapshot: SyncSnapshot,
  ): Promise<RemoteFamilySyncRecord>
}

export function createFamilySyncClient(client: SupabaseClient): FamilySyncClient {
  return {
    async getSession() {
      const { data, error } = await client.auth.getSession()

      if (error) {
        throw new FamilySyncTransportError(error.message)
      }

      return data.session
    },

    onAuthStateChange(listener) {
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        listener(session)
      })

      return () => {
        data.subscription.unsubscribe()
      }
    },

    async signIn(email, password) {
      const { error } = await client.auth.signInWithPassword({ email, password })

      if (error) {
        throw new FamilySyncTransportError(error.message)
      }
    },

    async signOut() {
      // `local` clears only this device's session and does not require the
      // network, so signing out here never revokes the other phone's session.
      const { error } = await client.auth.signOut({ scope: 'local' })

      if (error) {
        throw new FamilySyncTransportError(error.message)
      }
    },

    async readRemote(userId) {
      const { data, error } = await client
        .from(FAMILY_SYNC_TABLE)
        .select('revision, snapshot, updated_at')
        .eq('user_id', userId)
        .maybeSingle()

      if (error) {
        throw new FamilySyncTransportError(error.message)
      }

      if (!data) {
        return null
      }

      return readRecord(data)
    },

    async applyRemote(expectedRevision, snapshot) {
      const { data, error } = await client.rpc(FAMILY_SYNC_RPC, {
        expected_revision: expectedRevision,
        next_snapshot: snapshot,
      })

      if (error) {
        if (isRevisionConflictError(error)) {
          throw new RevisionConflictError()
        }

        throw new FamilySyncTransportError(error.message)
      }

      const record = parseSyncRpcResponse(data)

      if (!record) {
        throw new FamilySyncTransportError('invalid_rpc_response')
      }

      return record
    },
  }
}
