/**
 * Reward-flow rules shared by the mission panel and the calendar shell.
 *
 * The star is persisted before the celebration starts. A child confirmation
 * that could not be written must never navigate away or pretend the star was
 * saved, and an adult preview/demo must never return to the child calendar.
 *
 * The custom event is prepared for a future audio layer: a listener can react
 * to an earned star without the domain code importing Web Audio.
 */

export const STAR_EARNED_EVENT = 'advent:star-earned'

/** Delay between a saved star and the automatic return to the calendar. */
export const REWARD_RETURN_DELAY_MS = 1800

/** Safety margin after a voice's declared end before changing screens. */
export const REWARD_RETURN_VOICE_TAIL_MS = 200

/**
 * Delays the automatic return until the active and queued reviewed locutions
 * finish. The base delay keeps the celebration visible even when no voice is
 * playing, and a voice never truncates a screen transition.
 */
export function resolveRewardReturnDelay(
  baseDelayMs: number,
  voiceBusyMs: number,
  tailMs: number = REWARD_RETURN_VOICE_TAIL_MS,
): number {
  const base = Number.isFinite(baseDelayMs) ? Math.max(0, baseDelayMs) : 0
  const busy = Number.isFinite(voiceBusyMs) ? Math.max(0, voiceBusyMs) : 0
  const tail = Number.isFinite(tailMs) ? Math.max(0, tailMs) : 0

  return busy > 0 ? Math.max(base, busy + tail) : base
}

export interface StarEarnedDetail {
  readonly day: number
  readonly stars: number
  readonly total: number
}

/**
 * Any saved reward navigates automatically. The caller keeps demo progress in
 * its own store, so returning to the demo calendar cannot publish a child star
 * or dispatch the child-only reward event. Preview views have no child
 * destination and their return callback is a deliberate no-op.
 */
export function shouldReturnToCalendar(saved: boolean): boolean {
  return saved
}

/** Builds the detail payload for the future-audio reward event. */
export function starEarnedDetail(
  day: number,
  stars: number,
  total: number,
): StarEarnedDetail {
  return { day, stars, total }
}

/**
 * Persists a progress snapshot before publishing it in memory. A failed write
 * never reaches `publish`, so the UI cannot show a star, hint or completion
 * that the device did not store. Returns the persistence result so callers can
 * gate celebrations and navigation on it.
 */
export function persistBeforePublish<T>(
  next: T,
  persist: (value: T) => boolean,
  publish: (value: T) => void,
): boolean {
  const saved = persist(next)

  if (saved) {
    publish(next)
  }

  return saved
}
