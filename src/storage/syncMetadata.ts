/**
 * Local bookkeeping for family sync.
 *
 * This snapshot is deliberately separate from `los24regalos:v1`: the child
 * state stays the offline source of truth and this store only remembers what
 * was last uploaded, which days changed locally and any unresolved conflict.
 *
 * It never stores a password, a Supabase key, the parental PIN, camera/audio
 * preferences, album media or karaoke assets.
 */
import {
  MISSION_DAYS,
  type MissionDay,
} from '../domain/types'
import {
  configTimestampsFromSnapshot,
  missionDayOrNull,
  parseSyncDayConfig,
  parseSyncSnapshot,
  type SyncConfigUpdatedAt,
  type SyncConflict,
  type SyncSnapshot,
} from '../domain/sync'

export const SYNC_METADATA_KEY = 'los24regalos:sync:v1'
export const SYNC_METADATA_SCHEMA_VERSION = 1 as const

export interface StoredSyncConflict extends SyncConflict {
  readonly detectedAt: string
}

export interface SyncMetadata {
  readonly schemaVersion: typeof SYNC_METADATA_SCHEMA_VERSION
  readonly deviceId: string
  /** Supabase user this metadata belongs to; `null` before sign-in or after reset. */
  readonly userId: string | null
  readonly lastSyncedRevision: number | null
  readonly lastSyncedAt: string | null
  /**
   * When the optional local backup was requested before the first push. It
   * only stops duplicate automatic requests; a blocked download still uploads.
   */
  readonly firstPushBackupAt: string | null
  readonly baseSnapshot: SyncSnapshot | null
  readonly configUpdatedAt: SyncConfigUpdatedAt
  readonly conflicts: readonly StoredSyncConflict[]
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isoTimestampOrNull(value: unknown): string | null {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) {
    return null
  }
  return value
}

function generateDeviceId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID()
    }
  } catch {
    // Fall through to the timestamp id when Web Crypto is unavailable.
  }

  return `sync-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function createEmptySyncMetadata(
  userId: string | null = null,
): SyncMetadata {
  return {
    schemaVersion: SYNC_METADATA_SCHEMA_VERSION,
    deviceId: generateDeviceId(),
    userId,
    lastSyncedRevision: null,
    lastSyncedAt: null,
    firstPushBackupAt: null,
    baseSnapshot: null,
    configUpdatedAt: {},
    conflicts: [],
  }
}

/**
 * Keeps sync metadata isolated per Supabase user. Switching accounts (or
 * signing out) resets the base revision, conflicts and timestamps instead of
 * leaking another user's remote state into the next session.
 */
export function withSyncUser(
  metadata: SyncMetadata,
  userId: string | null,
): SyncMetadata {
  if (metadata.userId === userId) {
    return metadata
  }

  return createEmptySyncMetadata(userId)
}

function normalizeRevision(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
    ? value
    : null
}

function normalizeConfigUpdatedAt(value: unknown): SyncConfigUpdatedAt {
  if (!isObject(value)) {
    return {}
  }

  const timestamps: SyncConfigUpdatedAt = {}

  for (const day of MISSION_DAYS) {
    const timestamp = isoTimestampOrNull(value[String(day)])

    if (timestamp) {
      timestamps[day] = timestamp
    }
  }

  return timestamps
}

function normalizeConflict(value: unknown): StoredSyncConflict | null {
  if (!isObject(value)) {
    return null
  }

  const day = missionDayOrNull(value.day)

  if (day === null) {
    return null
  }

  const local = parseSyncDayConfig(value.local)
  const remote = parseSyncDayConfig(value.remote)
  const detectedAt = isoTimestampOrNull(value.detectedAt) ?? new Date().toISOString()

  return { day, local, remote, detectedAt }
}

function normalizeConflicts(value: unknown): StoredSyncConflict[] {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .map((conflict) => normalizeConflict(conflict))
    .filter((conflict): conflict is StoredSyncConflict => conflict !== null)
}

function normalizeMetadata(value: unknown): SyncMetadata | null {
  if (!isObject(value) || value.schemaVersion !== SYNC_METADATA_SCHEMA_VERSION) {
    return null
  }

  const baseSnapshot =
    value.baseSnapshot === null ? null : parseSyncSnapshot(value.baseSnapshot)

  return {
    schemaVersion: SYNC_METADATA_SCHEMA_VERSION,
    deviceId:
      typeof value.deviceId === 'string' && value.deviceId.trim().length > 0
        ? value.deviceId
        : generateDeviceId(),
    userId:
      typeof value.userId === 'string' && value.userId.trim().length > 0
        ? value.userId
        : null,
    lastSyncedRevision: normalizeRevision(value.lastSyncedRevision),
    lastSyncedAt: isoTimestampOrNull(value.lastSyncedAt),
    firstPushBackupAt: isoTimestampOrNull(value.firstPushBackupAt),
    baseSnapshot,
    configUpdatedAt: normalizeConfigUpdatedAt(value.configUpdatedAt),
    conflicts: normalizeConflicts(value.conflicts),
  }
}

function defaultStorage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function loadSyncMetadata(
  storage: Storage | null = defaultStorage(),
): SyncMetadata {
  if (!storage) {
    return createEmptySyncMetadata()
  }

  try {
    const raw = storage.getItem(SYNC_METADATA_KEY)

    if (!raw) {
      return createEmptySyncMetadata()
    }

    return normalizeMetadata(JSON.parse(raw) as unknown) ?? createEmptySyncMetadata()
  } catch {
    return createEmptySyncMetadata()
  }
}

export function saveSyncMetadata(
  metadata: SyncMetadata,
  storage: Storage | null = defaultStorage(),
): boolean {
  if (!storage) {
    return false
  }

  try {
    storage.setItem(SYNC_METADATA_KEY, JSON.stringify(metadata))
    return true
  } catch {
    return false
  }
}

export function resetSyncMetadata(
  storage: Storage | null = defaultStorage(),
): boolean {
  if (!storage) {
    return false
  }

  try {
    storage.removeItem(SYNC_METADATA_KEY)
    return true
  } catch {
    return false
  }
}

/** Records that one or more days changed locally at `at`. */
export function recordConfigChange(
  metadata: SyncMetadata,
  days: readonly MissionDay[],
  at: string,
): SyncMetadata {
  const configUpdatedAt: SyncConfigUpdatedAt = { ...metadata.configUpdatedAt }

  for (const day of days) {
    configUpdatedAt[day] = at
  }

  return { ...metadata, configUpdatedAt }
}

/**
 * Stores the authoritative snapshot after a successful read/write. The base
 * snapshot is what future merges compare against; unresolved conflicts are
 * cleared because callers only reach this after a clean merge.
 */
export function recordSyncSuccess(
  metadata: SyncMetadata,
  revision: number,
  snapshot: SyncSnapshot,
  at: string,
): SyncMetadata {
  return {
    ...metadata,
    lastSyncedRevision: revision,
    lastSyncedAt: at,
    baseSnapshot: snapshot,
    configUpdatedAt: configTimestampsFromSnapshot(snapshot),
    conflicts: [],
  }
}

/**
 * Records a detected conflict set together with the *real* remote snapshot that
 * produced it. Advancing the base to the remote snapshot (never to a synthetic
 * local copy) lets later merges push local-only days without erasing them and
 * keeps the conflict day comparable.
 */
export function recordSyncConflicts(
  metadata: SyncMetadata,
  remoteSnapshot: SyncSnapshot,
  configUpdatedAt: SyncConfigUpdatedAt,
  conflicts: readonly StoredSyncConflict[],
): SyncMetadata {
  return {
    ...metadata,
    baseSnapshot: remoteSnapshot,
    configUpdatedAt,
    conflicts,
  }
}

export function withConflicts(
  metadata: SyncMetadata,
  conflicts: readonly StoredSyncConflict[],
): SyncMetadata {
  return { ...metadata, conflicts }
}

export function clearConflict(
  metadata: SyncMetadata,
  day: MissionDay,
): SyncMetadata {
  return {
    ...metadata,
    conflicts: metadata.conflicts.filter((conflict) => conflict.day !== day),
  }
}

export function setDayConfigTimestamp(
  metadata: SyncMetadata,
  day: MissionDay,
  updatedAt: string | null,
): SyncMetadata {
  const configUpdatedAt: SyncConfigUpdatedAt = { ...metadata.configUpdatedAt }

  if (updatedAt) {
    configUpdatedAt[day] = updatedAt
  } else {
    delete configUpdatedAt[day]
  }

  return { ...metadata, configUpdatedAt }
}

export function conflictForDay(
  metadata: SyncMetadata,
  day: MissionDay,
): StoredSyncConflict | null {
  return metadata.conflicts.find((conflict) => conflict.day === day) ?? null
}

export function hasPendingSync(
  metadata: SyncMetadata,
  snapshot: SyncSnapshot,
): boolean {
  if (!metadata.baseSnapshot) {
    return true
  }

  const base = metadata.baseSnapshot

  for (const day of MISSION_DAYS) {
    const localDay = snapshot.days[day]
    const baseDay = base.days[day]

    if (
      JSON.stringify([
        localDay.hints.main,
        localDay.hints.location,
        localDay.hidingSpot,
        localDay.manuallyUnlocked,
      ]) !==
      JSON.stringify([
        baseDay.hints.main,
        baseDay.hints.location,
        baseDay.hidingSpot,
        baseDay.manuallyUnlocked,
      ])
    ) {
      return true
    }

    const localProgress = snapshot.progress[day]
    const baseProgress = base.progress[day]

    if (
      localProgress.missionCompletedAt !== baseProgress.missionCompletedAt ||
      localProgress.giftFoundAt !== baseProgress.giftFoundAt ||
      localProgress.hintRevealedAt !== baseProgress.hintRevealedAt ||
      localProgress.locationHintRevealedAt !== baseProgress.locationHintRevealedAt
    ) {
      return true
    }
  }

  return false
}
