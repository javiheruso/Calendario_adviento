/**
 * Pure family-sync rules.
 *
 * Only per-day configuration (hints, hiding spot, manual unlock) and real
 * mission progress are syncable. The parental PIN, camera/audio preferences,
 * album media, karaoke assets and demo/preview progress never enter this
 * projection.
 *
 * The merge is deliberately conservative:
 * - progress keeps the first non-null timestamp, so a star or a revealed hint
 *   is never lost;
 * - on a first connection the remote configured value wins over a local
 *   default, never the other way around;
 * - once a base snapshot exists, a day changed on both sides becomes an
 *   explicit conflict instead of a silent overwrite.
 *
 * This module has no DOM, Supabase or storage dependency, so the Node test
 * build can compile it.
 */
import { createDefaultDaySettings } from './config'
import {
  MISSION_DAYS,
  type AppConfig,
  type AppState,
  type DayProgress,
  type DaySettings,
  type MissionDay,
  type ProgressState,
} from './types'

export const SYNC_SCHEMA_VERSION = 1 as const

export interface SyncHints {
  readonly main: string | null
  readonly location: string | null
}

export interface SyncDayConfig {
  readonly hints: SyncHints
  readonly hidingSpot: string | null
  readonly manuallyUnlocked: boolean
  /** When this day's syncable configuration last changed locally. */
  readonly updatedAt: string | null
}

export interface SyncDayProgress {
  readonly missionCompletedAt: string | null
  readonly giftFoundAt: string | null
  readonly hintRevealedAt: string | null
  readonly locationHintRevealedAt: string | null
}

export interface SyncSnapshot {
  readonly schemaVersion: typeof SYNC_SCHEMA_VERSION
  readonly days: Readonly<Record<MissionDay, SyncDayConfig>>
  readonly progress: Readonly<Record<MissionDay, SyncDayProgress>>
}

export type SyncConfigUpdatedAt = Partial<Record<MissionDay, string>>

export interface SyncConflict {
  readonly day: MissionDay
  readonly local: SyncDayConfig
  readonly remote: SyncDayConfig
}

export interface MergeSyncInput {
  readonly local: SyncSnapshot
  readonly remote: SyncSnapshot
  readonly base: SyncSnapshot | null
}

export interface MergeSyncResult {
  readonly snapshot: SyncSnapshot
  readonly conflicts: readonly SyncConflict[]
  readonly configUpdatedAt: SyncConfigUpdatedAt
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null
}

function isoTimestampOrNull(value: unknown): string | null {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) {
    return null
  }
  return value
}

function missionDayOrNull(value: unknown): MissionDay | null {
  return typeof value === 'number' && MISSION_DAYS.includes(value as MissionDay)
    ? (value as MissionDay)
    : null
}

export function createDefaultSyncDayConfig(): SyncDayConfig {
  const defaults = createDefaultDaySettings()

  return {
    hints: { main: defaults.hints.main, location: defaults.hints.location },
    hidingSpot: defaults.hidingSpot,
    manuallyUnlocked: defaults.manuallyUnlocked,
    updatedAt: null,
  }
}

function createDefaultSyncDayProgress(): SyncDayProgress {
  return {
    missionCompletedAt: null,
    giftFoundAt: null,
    hintRevealedAt: null,
    locationHintRevealedAt: null,
  }
}

export function createEmptySyncSnapshot(): SyncSnapshot {
  const days = {} as Record<MissionDay, SyncDayConfig>
  const progress = {} as Record<MissionDay, SyncDayProgress>

  for (const day of MISSION_DAYS) {
    days[day] = createDefaultSyncDayConfig()
    progress[day] = createDefaultSyncDayProgress()
  }

  return { schemaVersion: SYNC_SCHEMA_VERSION, days, progress }
}

export function parseSyncDayConfig(value: unknown): SyncDayConfig {
  if (!isObject(value)) {
    return createDefaultSyncDayConfig()
  }

  const hints = isObject(value.hints) ? value.hints : {}

  return {
    hints: {
      main: stringOrNull(hints.main),
      location: stringOrNull(hints.location),
    },
    hidingSpot: stringOrNull(value.hidingSpot),
    manuallyUnlocked: value.manuallyUnlocked === true,
    updatedAt: isoTimestampOrNull(value.updatedAt),
  }
}

export function parseSyncDayProgress(value: unknown): SyncDayProgress {
  if (!isObject(value)) {
    return createDefaultSyncDayProgress()
  }

  return {
    missionCompletedAt: isoTimestampOrNull(value.missionCompletedAt),
    giftFoundAt: isoTimestampOrNull(value.giftFoundAt),
    hintRevealedAt: isoTimestampOrNull(value.hintRevealedAt),
    locationHintRevealedAt: isoTimestampOrNull(value.locationHintRevealedAt),
  }
}

/**
 * Accepts only the current sync schema. An unknown or malformed remote payload
 * is rejected so it can never replace local data silently.
 */
export function parseSyncSnapshot(value: unknown): SyncSnapshot | null {
  if (!isObject(value) || value.schemaVersion !== SYNC_SCHEMA_VERSION) {
    return null
  }

  if (!isObject(value.days) || !isObject(value.progress)) {
    return null
  }

  const days = {} as Record<MissionDay, SyncDayConfig>
  const progress = {} as Record<MissionDay, SyncDayProgress>

  for (const day of MISSION_DAYS) {
    const rawDay = value.days[String(day)]
    const rawProgress = value.progress[String(day)]

    // An incomplete snapshot is not a valid remote state: filling missing days
    // with defaults could silently overwrite a configured day on another
    // device. Require every mission day before accepting the payload.
    if (!isObject(rawDay) || !isObject(rawProgress)) {
      return null
    }

    days[day] = parseSyncDayConfig(rawDay)
    progress[day] = parseSyncDayProgress(rawProgress)
  }

  return { schemaVersion: SYNC_SCHEMA_VERSION, days, progress }
}

/** Settings to their syncable shape, excluding the parental block entirely. */
export function toSyncDayConfig(
  settings: DaySettings,
  updatedAt: string | null = null,
): SyncDayConfig {
  return {
    hints: { main: settings.hints.main, location: settings.hints.location },
    hidingSpot: settings.hidingSpot,
    manuallyUnlocked: settings.manuallyUnlocked,
    updatedAt,
  }
}

/**
 * Projects the local app state onto the sync contract. `parental` is absent by
 * construction: the PIN, camera preference and every other parental field stay
 * local.
 */
export function projectSyncSnapshot(
  state: AppState,
  configUpdatedAt: SyncConfigUpdatedAt,
): SyncSnapshot {
  const days = {} as Record<MissionDay, SyncDayConfig>
  const progress = {} as Record<MissionDay, SyncDayProgress>

  for (const day of MISSION_DAYS) {
    days[day] = toSyncDayConfig(
      state.config.days[day],
      configUpdatedAt[day] ?? null,
    )

    const dayProgress = state.progress.days[day]
    progress[day] = {
      missionCompletedAt: dayProgress?.missionCompletedAt ?? null,
      giftFoundAt: dayProgress?.giftFoundAt ?? null,
      hintRevealedAt: dayProgress?.hintRevealedAt ?? null,
      locationHintRevealedAt: dayProgress?.locationHintRevealedAt ?? null,
    }
  }

  return { schemaVersion: SYNC_SCHEMA_VERSION, days, progress }
}

export function isSyncDayConfigured(day: SyncDayConfig): boolean {
  return (
    day.hidingSpot !== null ||
    day.hints.main !== null ||
    day.hints.location !== null ||
    day.manuallyUnlocked
  )
}

/**
 * True when the snapshot carries no real family data: every day keeps its
 * default configuration and every progress timestamp is null. Such a snapshot
 * must never create a remote row or replace a configured remote day.
 */
export function isSyncSnapshotSemanticallyEmpty(
  snapshot: SyncSnapshot,
): boolean {
  for (const day of MISSION_DAYS) {
    if (isSyncDayConfigured(snapshot.days[day])) {
      return false
    }

    const progress = snapshot.progress[day]

    if (
      progress.missionCompletedAt !== null ||
      progress.giftFoundAt !== null ||
      progress.hintRevealedAt !== null ||
      progress.locationHintRevealedAt !== null
    ) {
      return false
    }
  }

  return true
}

/** Signature used for conflict detection; it ignores the informational timestamp. */
export function configSignature(day: SyncDayConfig): string {
  return JSON.stringify([
    day.hints.main,
    day.hints.location,
    day.hidingSpot,
    day.manuallyUnlocked,
  ])
}

/** Stable signature of the semantic snapshot (configuration + progress). */
export function syncSnapshotSignature(snapshot: SyncSnapshot): string {
  const parts: Array<readonly [MissionDay, string, string, string, string, string]> = []

  for (const day of MISSION_DAYS) {
    const config = snapshot.days[day]
    const progress = snapshot.progress[day]

    parts.push([
      day,
      configSignature(config),
      progress.missionCompletedAt ?? '',
      progress.giftFoundAt ?? '',
      progress.hintRevealedAt ?? '',
      progress.locationHintRevealedAt ?? '',
    ])
  }

  return JSON.stringify(parts)
}

/** FNV-1a over the semantic signature, used for logs and change checks. */
export function hashSyncSnapshot(snapshot: SyncSnapshot): string {
  const input = syncSnapshotSignature(snapshot)
  let hash = 0x811c9dc5

  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }

  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function diffConfigDays(previous: AppConfig, next: AppConfig): MissionDay[] {
  const changed: MissionDay[] = []

  for (const day of MISSION_DAYS) {
    if (
      configSignature(toSyncDayConfig(previous.days[day])) !==
      configSignature(toSyncDayConfig(next.days[day]))
    ) {
      changed.push(day)
    }
  }

  return changed
}

function earlierTimestamp(
  first: string | null,
  second: string | null,
): string | null {
  if (first === null) {
    return second
  }

  if (second === null) {
    return first
  }

  const firstTime = Date.parse(first)
  const secondTime = Date.parse(second)

  if (Number.isNaN(firstTime)) {
    return second
  }

  if (Number.isNaN(secondTime)) {
    return first
  }

  return firstTime <= secondTime ? first : second
}

function mergeDayProgress(
  local: SyncDayProgress,
  remote: SyncDayProgress,
): SyncDayProgress {
  return {
    missionCompletedAt: earlierTimestamp(
      local.missionCompletedAt,
      remote.missionCompletedAt,
    ),
    giftFoundAt: earlierTimestamp(local.giftFoundAt, remote.giftFoundAt),
    hintRevealedAt: earlierTimestamp(local.hintRevealedAt, remote.hintRevealedAt),
    locationHintRevealedAt: earlierTimestamp(
      local.locationHintRevealedAt,
      remote.locationHintRevealedAt,
    ),
  }
}

function newerConfig(
  first: SyncDayConfig,
  second: SyncDayConfig,
): SyncDayConfig {
  const firstTime = first.updatedAt ? Date.parse(first.updatedAt) : Number.NaN
  const secondTime = second.updatedAt ? Date.parse(second.updatedAt) : Number.NaN

  if (Number.isNaN(firstTime)) {
    return second
  }

  if (Number.isNaN(secondTime)) {
    return first
  }

  return secondTime > firstTime ? second : first
}

/**
 * Merges a local and a remote snapshot. Progress is always combined; config is
 * chosen per day and conflicting days are returned for explicit adult review.
 */
export function mergeSyncSnapshots(input: MergeSyncInput): MergeSyncResult {
  const { local, remote, base } = input
  const days = {} as Record<MissionDay, SyncDayConfig>
  const progress = {} as Record<MissionDay, SyncDayProgress>
  const configUpdatedAt: SyncConfigUpdatedAt = {}
  const conflicts: SyncConflict[] = []

  for (const day of MISSION_DAYS) {
    const localDay = local.days[day]
    const remoteDay = remote.days[day]
    const baseDay = base?.days[day] ?? null
    const localConfigured = isSyncDayConfigured(localDay)
    const remoteConfigured = isSyncDayConfigured(remoteDay)
    let chosen: SyncDayConfig

    if (!baseDay) {
      if (
        localConfigured &&
        remoteConfigured &&
        configSignature(localDay) !== configSignature(remoteDay)
      ) {
        conflicts.push({ day, local: localDay, remote: remoteDay })
        chosen = localDay
      } else if (remoteConfigured && !localConfigured) {
        // Never overwrite configured remote hints with local defaults.
        chosen = remoteDay
      } else if (localConfigured && remoteConfigured) {
        chosen = newerConfig(localDay, remoteDay)
      } else {
        chosen = localDay
      }
    } else {
      const baseSignature = configSignature(baseDay)
      const localChanged = configSignature(localDay) !== baseSignature
      const remoteChanged = configSignature(remoteDay) !== baseSignature

      if (localChanged && remoteChanged) {
        if (configSignature(localDay) === configSignature(remoteDay)) {
          chosen = newerConfig(localDay, remoteDay)
        } else {
          conflicts.push({ day, local: localDay, remote: remoteDay })
          chosen = localDay
        }
      } else if (localChanged) {
        chosen = localDay
      } else if (remoteChanged) {
        chosen = remoteDay
      } else {
        chosen = localDay
      }
    }

    days[day] = chosen

    if (chosen.updatedAt) {
      configUpdatedAt[day] = chosen.updatedAt
    }

    progress[day] = mergeDayProgress(local.progress[day], remote.progress[day])
  }

  return {
    snapshot: { schemaVersion: SYNC_SCHEMA_VERSION, days, progress },
    conflicts,
    configUpdatedAt,
  }
}

export function configTimestampsFromSnapshot(
  snapshot: SyncSnapshot,
): SyncConfigUpdatedAt {
  const timestamps: SyncConfigUpdatedAt = {}

  for (const day of MISSION_DAYS) {
    const updatedAt = snapshot.days[day].updatedAt

    if (updatedAt) {
      timestamps[day] = updatedAt
    }
  }

  return timestamps
}

/** Replaces one day in a snapshot, used after an explicit conflict resolution. */
export function replaceSyncDayConfig(
  snapshot: SyncSnapshot,
  day: MissionDay,
  config: SyncDayConfig,
): SyncSnapshot {
  return {
    ...snapshot,
    days: { ...snapshot.days, [day]: config },
  }
}

export interface SyncConflictResolution {
  readonly snapshot: SyncSnapshot
  readonly config: SyncDayConfig
}

/**
 * Resolves one conflict against the *current* local snapshot. "Use local" must
 * use today's local day, not the copy captured when the conflict was detected:
 * the adult may have edited that day afterwards.
 */
export function resolveSyncConflictDay(
  currentSnapshot: SyncSnapshot,
  conflict: SyncConflict,
  choice: 'local' | 'remote',
): SyncConflictResolution {
  const config =
    choice === 'local'
      ? currentSnapshot.days[conflict.day]
      : conflict.remote

  return {
    snapshot: replaceSyncDayConfig(currentSnapshot, conflict.day, config),
    config,
  }
}

/**
 * Base snapshot for resolving one conflict. It must come from the real remote
 * snapshot observed when the conflict was detected, never from the local
 * snapshot: a synthetic local base would erase local-only days on the next
 * merge. Returns `null` when no remote base was persisted.
 */
export function conflictResolutionBase(
  baseSnapshot: SyncSnapshot | null,
  day: MissionDay,
  conflict: SyncConflict,
): SyncSnapshot | null {
  if (!baseSnapshot) {
    return null
  }

  return replaceSyncDayConfig(baseSnapshot, day, conflict.remote)
}

export interface SyncPushReconciliation {
  readonly snapshot: SyncSnapshot
  readonly pending: boolean
}

/**
 * Reconciles a local change that happened while the push was in flight. The
 * pushed snapshot becomes the remote base; any newer local work is merged back
 * locally and stays pending for the next sync instead of being lost.
 */
export function reconcileAfterSyncPush(
  currentLocal: SyncSnapshot,
  pushed: SyncSnapshot,
): SyncPushReconciliation {
  if (
    syncSnapshotSignature(currentLocal) === syncSnapshotSignature(pushed)
  ) {
    return { snapshot: pushed, pending: false }
  }

  const merged = mergeSyncSnapshots({
    local: currentLocal,
    remote: pushed,
    base: pushed,
  })

  return { snapshot: merged.snapshot, pending: true }
}

/**
 * Rebuilds an app state from a merged snapshot while preserving every local
 * parental setting. Only syncable day config and progress are replaced.
 */
export function applySyncSnapshotToState(
  state: AppState,
  snapshot: SyncSnapshot,
): AppState {
  const days = {} as Record<MissionDay, DaySettings>
  const progressDays: Partial<Record<MissionDay, DayProgress>> = {}

  for (const day of MISSION_DAYS) {
    const config = snapshot.days[day]
    days[day] = {
      hidingSpot: config.hidingSpot,
      hints: { main: config.hints.main, location: config.hints.location },
      manuallyUnlocked: config.manuallyUnlocked,
    }

    const progress = snapshot.progress[day]

    if (
      progress.missionCompletedAt !== null ||
      progress.giftFoundAt !== null ||
      progress.hintRevealedAt !== null ||
      progress.locationHintRevealedAt !== null
    ) {
      progressDays[day] = {
        day,
        missionCompletedAt: progress.missionCompletedAt,
        giftFoundAt: progress.giftFoundAt,
        hintRevealedAt: progress.hintRevealedAt,
        locationHintRevealedAt: progress.locationHintRevealedAt,
      }
    }
  }

  const progress: ProgressState = { days: progressDays }

  return {
    ...state,
    config: { ...state.config, days },
    progress,
  }
}

export { missionDayOrNull }
