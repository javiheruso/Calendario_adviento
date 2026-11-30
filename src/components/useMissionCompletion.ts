import { useState } from 'react'
import { useAutoAdvance } from './useAutoAdvance'

/**
 * Shared auto-advance delay after a mission objective is objectively met.
 * The game keeps its completion message visible for this short confirmation
 * before the mission panel takes over with the congratulation and hint.
 */
export const MISSION_COMPLETION_CONFIRMATION_MS = 1600

export interface MissionCompletionControl {
  /** True after the automatic attempt, only while the game is still mounted. */
  readonly attempted: boolean
  /** Retries a completion write that returned `false` or threw. */
  readonly retry: () => void
}

export interface MissionCompletionOptions {
  /**
   * False while a requested recording is still being prepared or a saved clip
   * is waiting for its explicit family action.
   */
  readonly enabled?: boolean
  readonly delayMs?: number
}

interface CompletionTracking {
  readonly complete: boolean
  readonly attempted: boolean
}

/**
 * Single auto-completion seam for knowledge-based mission endings.
 *
 * Physical activities still own their necessary manual confirmation: their
 * `complete` state only becomes true after that confirmation. Games with an
 * optional recording pass `enabled: false` until the clip is ready and keep
 * their explicit Continue only for the recording action.
 */
export function useMissionCompletion(
  complete: boolean,
  onComplete: () => boolean | void,
  options: MissionCompletionOptions = {},
): MissionCompletionControl {
  const [tracking, setTracking] = useState<CompletionTracking>({
    complete,
    attempted: false,
  })
  const enabled = options.enabled ?? true

  // Adjust state during render when the game restarts after a completion, so a
  // second run can auto-advance again without an effect-driven extra render.
  if (tracking.complete !== complete) {
    setTracking({ complete, attempted: false })
  }

  const attempt = () => {
    setTracking({ complete: true, attempted: true })
    onComplete()
  }

  useAutoAdvance(
    complete && enabled,
    options.delayMs ?? MISSION_COMPLETION_CONFIRMATION_MS,
    attempt,
  )

  const retry = () => {
    setTracking({ complete: true, attempted: true })
    onComplete()
  }

  return { attempted: tracking.attempted && complete, retry }
}
