/**
 * Common mission-intro gate rules.
 *
 * Every mission opens with Trasto's narration. Gameplay must not start while a
 * locution is still sounding, but the gate may never become a trap: a disabled
 * voice channel, a muted device, a missing published cue or a failed download
 * must unlock the mission immediately. These helpers keep that decision pure and
 * testable; the React layer only waits for the real playback end.
 */
import { isVoiceAudible, type AudioPreferences } from './audioPreferences'

/**
 * Extra margin over the declared duration before a safety timer unlocks the
 * mission. The real `onVoiceIdle` event is authoritative and usually wins; this
 * bound only protects against a manager that never reports the end.
 */
export const MISSION_INTRO_FALLBACK_MARGIN_MS = 1000

/** Whether the child would actually hear a mission intro. */
export function shouldPlayMissionIntro(
  preferences: Pick<AudioPreferences, 'muted' | 'voice'>,
): boolean {
  return isVoiceAudible(preferences)
}

/**
 * Upper bound for the intro gate. The manager never truncates a locution, so
 * the safety timer is based on the declared window plus a small margin.
 */
export function missionIntroFallbackMs(voiceBusyMs: number): number {
  const safeBusy = Number.isFinite(voiceBusyMs)
    ? Math.max(0, voiceBusyMs)
    : 0

  return safeBusy + MISSION_INTRO_FALLBACK_MARGIN_MS
}
