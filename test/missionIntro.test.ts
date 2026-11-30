import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import {
  MISSION_INTRO_FALLBACK_MARGIN_MS,
  missionIntroFallbackMs,
  shouldPlayMissionIntro,
} from '../src/domain/missionIntro'

test('a mission intro is only awaited when the child can hear the voice', () => {
  assert.equal(shouldPlayMissionIntro({ muted: false, voice: true }), true)
  assert.equal(shouldPlayMissionIntro({ muted: true, voice: true }), false)
  assert.equal(shouldPlayMissionIntro({ muted: false, voice: false }), false)
  assert.equal(shouldPlayMissionIntro({ muted: true, voice: false }), false)
})

test('the intro fallback is bounded by the declared locution window', () => {
  assert.equal(missionIntroFallbackMs(25_280), 25_280 + MISSION_INTRO_FALLBACK_MARGIN_MS)
  assert.equal(missionIntroFallbackMs(0), MISSION_INTRO_FALLBACK_MARGIN_MS)
  assert.equal(missionIntroFallbackMs(-50), MISSION_INTRO_FALLBACK_MARGIN_MS)
  assert.equal(
    missionIntroFallbackMs(Number.NaN),
    MISSION_INTRO_FALLBACK_MARGIN_MS,
  )
})
