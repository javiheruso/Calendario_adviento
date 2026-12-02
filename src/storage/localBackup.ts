/**
 * Local backup document for the real child snapshot.
 *
 * The document is built from the stored `los24regalos:v1` state, read through
 * the same validated loader as the app, so an adult can keep a private copy
 * before the first import/sync. It is a local file only: nothing here uploads,
 * saves or mutates state. The parental PIN is already part of the local snapshot
 * as a salted PBKDF2 record (never plain text), so it is included for a
 * faithful, restorable backup and flagged explicitly.
 *
 * Pure module: the caller supplies the timestamp and the download side effect
 * lives in `localBackupDownload.ts`, so the Node test build can exercise it.
 */
import type { AppState } from '../domain/types'
import { SCHEMA_VERSION, STORAGE_KEY } from './localState'

export const LOCAL_BACKUP_FORMAT = 'los24regalos-local-backup' as const
export const LOCAL_BACKUP_VERSION = 1 as const

export interface LocalBackupPrivacy {
  /** The file stays on the device and is never uploaded to Supabase. */
  readonly localOnly: true
  /** The snapshot's parental PIN hash is present; it is never plain text. */
  readonly containsParentalPin: boolean
  readonly containsPlainTextPin: false
}

export interface LocalBackup {
  readonly format: typeof LOCAL_BACKUP_FORMAT
  readonly backupVersion: typeof LOCAL_BACKUP_VERSION
  /** When the adult requested the backup, in ISO-8601. */
  readonly createdAt: string
  readonly storageKey: typeof STORAGE_KEY
  readonly schemaVersion: number
  readonly privacy: LocalBackupPrivacy
  /** The full `los24regalos:v1` payload, copied verbatim. */
  readonly payload: AppState
}

/**
 * Copies the given local state into a backup document. The payload is rebuilt
 * from its three stored keys so no runtime-only field is invented or leaked.
 */
export function createLocalBackup(
  state: AppState,
  createdAt: string,
): LocalBackup {
  return {
    format: LOCAL_BACKUP_FORMAT,
    backupVersion: LOCAL_BACKUP_VERSION,
    createdAt,
    storageKey: STORAGE_KEY,
    schemaVersion: SCHEMA_VERSION,
    privacy: {
      localOnly: true,
      containsParentalPin: state.config.parental.pin !== null,
      containsPlainTextPin: false,
    },
    payload: {
      schemaVersion: state.schemaVersion,
      config: state.config,
      progress: state.progress,
    },
  }
}

/** Pretty JSON so the adult can inspect the file without extra tools. */
export function serializeLocalBackup(backup: LocalBackup): string {
  return JSON.stringify(backup, null, 2)
}

/** Stable, readable filename derived from the backup timestamp. */
export function localBackupFileName(createdAt: string): string {
  const stamp = createdAt.replace(/[:.]/g, '-')
  return `los24regalos-backup-${stamp}.json`
}
