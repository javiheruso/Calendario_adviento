/**
 * Local persistence for the adult-edited karaoke timing.
 *
 * Only the phrase and style windows are stored; lyric text stays in the
 * approved domain data so the panel cannot invent new words. A corrupt or
 * out-of-range snapshot falls back to the approved default and every failed
 * write returns `false` instead of pretending the timing was saved.
 */
import {
  DEFAULT_KARAOKE_TIMING,
  normalizeKaraokeTiming,
  type KaraokeTiming,
} from '../domain/games/karaoke'

export const KARAOKE_TIMING_KEY = 'los24regalos:karaoke:v1'
export const KARAOKE_TIMING_SCHEMA_VERSION = 1

interface KaraokeTimingSnapshot {
  readonly schemaVersion: number
  readonly timing: KaraokeTiming
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function defaultStorage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function loadKaraokeTiming(
  storage: Storage | null = defaultStorage(),
): KaraokeTiming {
  if (!storage) {
    return DEFAULT_KARAOKE_TIMING
  }

  try {
    const raw = storage.getItem(KARAOKE_TIMING_KEY)

    if (!raw) {
      return DEFAULT_KARAOKE_TIMING
    }

    const parsed: unknown = JSON.parse(raw)

    if (!isRecord(parsed) || parsed.schemaVersion !== KARAOKE_TIMING_SCHEMA_VERSION) {
      return DEFAULT_KARAOKE_TIMING
    }

    return normalizeKaraokeTiming(parsed.timing)
  } catch {
    return DEFAULT_KARAOKE_TIMING
  }
}

export function saveKaraokeTiming(
  timing: KaraokeTiming,
  storage: Storage | null = defaultStorage(),
): boolean {
  if (!storage) {
    return false
  }

  const snapshot: KaraokeTimingSnapshot = {
    schemaVersion: KARAOKE_TIMING_SCHEMA_VERSION,
    timing: normalizeKaraokeTiming(timing),
  }

  try {
    storage.setItem(KARAOKE_TIMING_KEY, JSON.stringify(snapshot))
    return true
  } catch {
    return false
  }
}
