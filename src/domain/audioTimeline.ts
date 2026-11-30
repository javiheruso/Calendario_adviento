/**
 * Pure timing rules for the single-voice channel.
 *
 * The manager relies on the real playback end event. Declared durations are
 * provisional metadata used to plan and test overlap windows, especially while
 * recorded narration still has no asset. A `null` end means only the decoded
 * playback can release the slot, so an unknown file length never truncates a
 * locution.
 */

/** Small safety margin so a queued voice does not start on the same frame. */
export const VOICE_TAIL_MS = 50

export interface VoiceSlot {
  readonly id: string
  /**
   * Absolute time in ms when the slot is free again, or `null` when only the
   * decoded playback end can release it.
   */
  readonly endsAtMs: number | null
}

export interface VoiceRequest {
  readonly active: VoiceSlot | null
  readonly queuedId: string | null
  readonly requestedId: string
  readonly nowMs: number
}

export type VoiceRequestAction = 'start' | 'queue' | 'ignore'

export function voiceSlotEndsAt(
  startedAtMs: number,
  durationSeconds: number,
  tailMs: number = VOICE_TAIL_MS,
): number {
  const safeDuration = Number.isFinite(durationSeconds)
    ? Math.max(0, durationSeconds)
    : 0
  const safeTail = Number.isFinite(tailMs) ? Math.max(0, tailMs) : 0

  return startedAtMs + safeDuration * 1000 + safeTail
}

export function isVoiceSlotActive(
  slot: VoiceSlot | null,
  nowMs: number,
): boolean {
  if (!slot) {
    return false
  }

  return slot.endsAtMs === null || nowMs < slot.endsAtMs
}

/**
 * One voice at a time: an identical request is not repeated, a different
 * request waits for the active locution, and only an idle slot starts at once.
 */
export function planVoiceRequest(input: VoiceRequest): VoiceRequestAction {
  if (isVoiceSlotActive(input.active, input.nowMs)) {
    if (input.active?.id === input.requestedId) {
      return 'ignore'
    }

    if (input.queuedId === input.requestedId) {
      return 'ignore'
    }

    return 'queue'
  }

  if (input.queuedId === input.requestedId) {
    return 'ignore'
  }

  return 'start'
}
