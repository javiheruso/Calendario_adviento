/**
 * Shared optional-recording limits for the day 1 and day 7 clips.
 *
 * The recorder must not be started against a suspended audio graph: doing so
 * produced clips without sound. These values keep the graph alive and make the
 * browser deliver data before the recording ends.
 */

/**
 * One-second slices make `MediaRecorder` emit data during the clip and give the
 * browser a chance to flush the last slice before `stop`.
 */
export const RECORDING_TIMESLICE_MS = 1000

/**
 * Bounded wait for `AudioContext.resume()`. A blocked autoplay policy can leave
 * the promise pending indefinitely; after this window the recorder falls back
 * instead of waiting forever.
 */
export const RECORDING_CONTEXT_RESUME_TIMEOUT_MS = 1500

/**
 * A -80 dB sine keeps the `MediaStreamDestination` graph producing samples.
 * It is effectively inaudible while preventing a starved/silent destination in
 * browsers that suspend an otherwise idle audio graph.
 */
export const RECORDING_KEEP_ALIVE_GAIN = 0.0001
