import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import {
  DANCE_RECORDING_LIMITER,
  DANCE_RECORDING_MIX,
  clampRecordingGain,
  resolveDanceRecordingMix,
} from '../src/domain/games/danceRecording'
import { MUSIC_DUCKING_GAIN } from '../src/domain/audioPreferences'

test('the dance recording keeps the song and Trasto at an audible tap level', () => {
  const mix = resolveDanceRecordingMix(true)

  // A unity tap keeps the same clear programme the child hears; the previous
  // microphone-only recording is what made both sources barely audible.
  assert.equal(mix.music, DANCE_RECORDING_MIX.music)
  assert.equal(mix.voice, DANCE_RECORDING_MIX.voice)
  assert.ok(mix.music >= 0.75)
  assert.ok(mix.voice >= 0.75)
  assert.ok(mix.microphone > 0)
  assert.ok(mix.microphone < 1)

  for (const gain of [mix.microphone, mix.music, mix.voice]) {
    assert.ok(gain >= 0 && gain <= 1, `gain ${gain} must stay in range`)
  }
})

test('voice priority still ducks the recorded music instead of muting it', () => {
  const mix = resolveDanceRecordingMix(true)
  const duckedMusic = mix.music * MUSIC_DUCKING_GAIN

  assert.ok(MUSIC_DUCKING_GAIN > 0, 'music must never be fully muted by ducking')
  assert.ok(MUSIC_DUCKING_GAIN < 1, 'voice must still take priority')
  assert.ok(duckedMusic > 0.2, 'the ducked song must stay clearly audible')
})

test('a video-only fallback drops the microphone tap but keeps the programme', () => {
  const withMic = resolveDanceRecordingMix(true)
  const withoutMic = resolveDanceRecordingMix(false)

  assert.equal(withoutMic.microphone, 0)
  assert.equal(withoutMic.music, withMic.music)
  assert.equal(withoutMic.voice, withMic.voice)
})

test('recording gains are clamped defensively', () => {
  assert.equal(clampRecordingGain(-2), 0)
  assert.equal(clampRecordingGain(4), 1)
  assert.equal(clampRecordingGain(Number.NaN), 0)
  assert.equal(clampRecordingGain(Number.POSITIVE_INFINITY), 0)
  assert.equal(clampRecordingGain(0.42), 0.42)
})

test('the limiter protects the summed taps from clipping', () => {
  assert.ok(DANCE_RECORDING_LIMITER.thresholdDb < 0)
  assert.equal(DANCE_RECORDING_LIMITER.kneeDb, 0)
  assert.ok(DANCE_RECORDING_LIMITER.ratio >= 10)
  assert.ok(DANCE_RECORDING_LIMITER.attackSeconds > 0)
  assert.ok(DANCE_RECORDING_LIMITER.releaseSeconds > 0)
})
