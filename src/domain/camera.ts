/**
 * Shared camera constraints.
 *
 * Photo capture and the day 7 recording both ask for the same facing mode, so
 * the constraint shape lives here instead of being duplicated per feature.
 */

export type CameraFacing = 'user' | 'environment'

/**
 * `ideal` asks for the chosen side without failing on devices that only
 * expose one camera. Each caller decides its own intended default; album
 * capture and karaoke keep the front camera, the day 1 dance defaults to the
 * rear camera so the child can be filmed while dancing.
 */
export function cameraConstraints(
  facing: CameraFacing,
  withAudio: boolean,
): MediaStreamConstraints {
  return {
    audio: withAudio,
    video: { facingMode: { ideal: facing } },
  }
}

/**
 * Reports the facing mode the browser actually selected, when it exposes one.
 *
 * With `facingMode: { ideal }` a device without the requested camera may fall
 * back silently. Reading the track settings lets the UI say which camera is
 * live instead of promising a side the hardware does not have.
 */
export function streamFacingMode(stream: MediaStream | null): CameraFacing | null {
  const track = stream?.getVideoTracks()[0]

  if (!track || typeof track.getSettings !== 'function') {
    return null
  }

  const facing = track.getSettings().facingMode

  return facing === 'user' || facing === 'environment' ? facing : null
}
