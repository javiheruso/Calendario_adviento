import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { cameraConstraints, streamFacingMode } from '../src/domain/camera'

function fakeStream(facingMode: string | undefined): MediaStream {
  return {
    getVideoTracks: () => [
      {
        getSettings: () => ({ facingMode }),
      },
    ],
  } as unknown as MediaStream
}

test('camera constraints ask for the chosen side without over-constraining', () => {
  assert.deepEqual(cameraConstraints('environment', true), {
    audio: true,
    video: { facingMode: { ideal: 'environment' } },
  })
  assert.deepEqual(cameraConstraints('user', false), {
    audio: false,
    video: { facingMode: { ideal: 'user' } },
  })
})

test('streamFacingMode reports the camera the browser actually selected', () => {
  assert.equal(streamFacingMode(fakeStream('environment')), 'environment')
  assert.equal(streamFacingMode(fakeStream('user')), 'user')
  assert.equal(streamFacingMode(fakeStream(undefined)), null)
  assert.equal(streamFacingMode(fakeStream('left')), null)
  assert.equal(streamFacingMode(null), null)
})
