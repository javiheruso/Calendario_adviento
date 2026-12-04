/**
 * Day 1 recording mix rules.
 *
 * The dance records an optional clip. Recording only the microphone made the
 * song and Trasto depend on how loud the speakers happened to be: on a real
 * device they were barely audible in the saved video. The recording therefore
 * taps the shared music and voice channels directly, next to the microphone.
 *
 * The tap gains preserve the audible programme level instead of replacing it,
 * so the same ducking that prioritises Trasto while speaking is also reflected
 * in the clip. A limiter keeps the summed microphone + music + voice below the
 * digital ceiling, because the three sources can otherwise align at full scale.
 */

export interface DanceRecordingMixLevels {
  readonly microphone: number
  readonly music: number
  readonly voice: number
}

export interface DanceRecordingLimiter {
  readonly thresholdDb: number
  readonly kneeDb: number
  readonly ratio: number
  readonly attackSeconds: number
  readonly releaseSeconds: number
}

/**
 * Tap gains, applied on top of the manager's existing channel gains. The music
 * and voice taps stay at unity so the clip carries the same clear programme the
 * child hears; the microphone adds the room and the child's own voice.
 */
export const DANCE_RECORDING_MIX: DanceRecordingMixLevels = Object.freeze({
  microphone: 0.85,
  music: 1,
  voice: 1,
})

/** A hard-ish limiter between the summed taps and the recorder destination. */
export const DANCE_RECORDING_LIMITER: DanceRecordingLimiter = Object.freeze({
  thresholdDb: -3,
  kneeDb: 0,
  ratio: 20,
  attackSeconds: 0.003,
  releaseSeconds: 0.25,
})

/** Keeps a tap gain finite and inside the unity range. */
export function clampRecordingGain(value: number): number {
  if (!Number.isFinite(value)) {
    return 0
  }

  return Math.min(1, Math.max(0, value))
}

/**
 * Resolves the tap gains for one recording session. Without a microphone track
 * (video-only fallback) the microphone path is dropped instead of recording a
 * silent second input; the song and Trasto are still captured.
 */
export function resolveDanceRecordingMix(
  hasMicrophone: boolean,
): DanceRecordingMixLevels {
  return {
    microphone: hasMicrophone
      ? clampRecordingGain(DANCE_RECORDING_MIX.microphone)
      : 0,
    music: clampRecordingGain(DANCE_RECORDING_MIX.music),
    voice: clampRecordingGain(DANCE_RECORDING_MIX.voice),
  }
}
