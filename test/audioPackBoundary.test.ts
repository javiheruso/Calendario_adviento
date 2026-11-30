import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  UNMAPPED_AUDIO_REASONS,
  describeAudioKey,
  isMappedAudioKey,
  prefersCompleteGiftVariant,
  resolveMissionCueKey,
  resolveMissionMusicSurface,
  resolveMusicCueKey,
  resolveSlotCueKey,
  resolveSpecialCueKey,
  resolveWelcomeCueKey,
  unmappedReasonFor,
} from '../src/domain/audioPackBoundary'
import { PUBLISHED_AUDIO_ASSETS } from '../src/domain/publishedAudioAssets'
import {
  REWARD_RETURN_DELAY_MS,
  REWARD_RETURN_VOICE_TAIL_MS,
  resolveRewardReturnDelay,
} from '../src/domain/reward'

const PROJECT_ROOT = resolve(__dirname, '../../..')

/** The reviewed pack keys used by the resolution tests (metadata only). */
const PACK_KEYS = [
  'voice.trasto.welcome',
  'voice.trasto.common.acierto01',
  'voice.trasto.common.acierto02',
  'voice.trasto.common.acierto03',
  'voice.trasto.common.error01',
  'voice.trasto.common.error02',
  'voice.trasto.common.error03',
  'voice.trasto.common.buscar-regalo',
  'voice.trasto.common.pista',
  'voice.trasto.common.regalo-encontrado',
  'voice.trasto.day01.orden01',
  'voice.trasto.day01.orden02',
  'voice.trasto.day02.acierto01',
  'voice.trasto.day02.acierto02',
  'voice.trasto.day02.acierto03',
  'voice.trasto.day02.error01',
  'voice.trasto.day02.introduccion',
  'voice.trasto.day02.regalo-encontrado',
  'voice.trasto.day02.superada',
  'voice.trasto.day02.ultima-pareja',
  'voice.trasto.day06.acierto01',
  'voice.trasto.day06.acierto02',
  'voice.trasto.day06.ayuda',
  'voice.trasto.day06.error01',
  'voice.trasto.day06.superada',
  'voice.trasto.day06.ultima',
  'voice.trasto.day13.broma01',
  'voice.trasto.day14.ayuda01',
  'voice.trasto.day14.ayuda02',
  'voice.trasto.day14.codigo-error',
  'voice.trasto.day14.valor-correcto',
  'voice.trasto.day14.valor-error',
  'voice.trasto.day20.ayuda',
  'voice.trasto.day24.inteligencia-error',
  'voice.trasto.day24.inteligencia-valor',
  'voice.trasto.day24.regalo-encontrado',
  'voice.trasto.day24.regalo-encontrado-completo',
  'voice.trasto.day25.saludo',
  'voice.trasto.day25.pedir-foto',
  'voice.trasto.day25.foto-recibida',
  'voice.trasto.day25.despedida-sin-foto',
  'music.dance',
  'music.finale',
  'music.mission',
  'music.mystery',
  'music.ambient',
  'music.celebration',
  'effect.bell.do',
  'effect.door',
  'effect.envelope',
] as const

const ASSETS = PACK_KEYS.map((key) => ({ key }))

test('the approved policy leaves exactly 7 resources without a compatible event', () => {
  const keys = Object.keys(UNMAPPED_AUDIO_REASONS)

  assert.equal(keys.length, 7)
  assert.equal(new Set(keys).size, keys.length)

  for (const key of keys) {
    assert.equal(isMappedAudioKey(key), false, key)
    assert.ok(unmappedReasonFor(key), key)
  }

  assert.equal(isMappedAudioKey('voice.trasto.day02.introduccion'), true)
  assert.equal(isMappedAudioKey('voice.trasto.day25.saludo'), true)
  assert.equal(isMappedAudioKey('effect.envelope'), true)
  assert.equal(isMappedAudioKey('music.finale'), true)
  assert.equal(isMappedAudioKey('voice.trasto.welcome'), true)
  assert.equal(isMappedAudioKey('music.ambient'), true)
  assert.equal(isMappedAudioKey('music.mission'), true)
  assert.equal(isMappedAudioKey('music.mystery'), true)
  assert.equal(isMappedAudioKey('music.celebration'), true)
  assert.equal(isMappedAudioKey('voice.trasto.common.acierto01'), true)
  assert.equal(isMappedAudioKey('voice.trasto.common.error01'), true)
  assert.equal(isMappedAudioKey('voice.trasto.common.pista'), true)
  assert.equal(unmappedReasonFor('voice.trasto.day25.saludo'), null)
  assert.equal(
    unmappedReasonFor('voice.trasto.common.arbol-completo'),
    'celebration-collision',
  )
  assert.equal(unmappedReasonFor('music.celebration'), null)
})

test('every reviewed key shape is classified without a file path', () => {
  assert.deepEqual(describeAudioKey('voice.trasto.day01.orden03'), {
    key: 'voice.trasto.day01.orden03',
    day: 1,
    slot: 'order',
    role: 'voice',
    variant: 3,
  })

  assert.deepEqual(describeAudioKey('voice.trasto.common.buscar-regalo'), {
    key: 'voice.trasto.common.buscar-regalo',
    day: 99,
    slot: 'hint',
    role: 'voice',
    variant: 0,
  })

  assert.deepEqual(describeAudioKey('voice.trasto.day24.memoria-ronda'), {
    key: 'voice.trasto.day24.memoria-ronda',
    day: 24,
    slot: 'round',
    role: 'voice',
    variant: 0,
  })

  assert.deepEqual(describeAudioKey('effect.bell.fa'), {
    key: 'effect.bell.fa',
    day: null,
    slot: 'bell',
    role: 'bell',
    variant: 0,
  })

  assert.deepEqual(describeAudioKey('music.dance'), {
    key: 'music.dance',
    day: null,
    slot: 'music',
    role: 'music',
    variant: 0,
  })

  assert.equal(describeAudioKey('unknown.key'), null)
})

test('specific mission locutions win over the common fallback', () => {
  assert.equal(
    resolveMissionCueKey(ASSETS, 'mission.intro', 2),
    'voice.trasto.day02.introduccion',
  )
  assert.equal(
    resolveMissionCueKey(ASSETS, 'mission.complete', 2),
    'voice.trasto.day02.superada',
  )
  // Game help is a separate moment: day 6 `ayuda` no longer answers the gift
  // clue, which falls back to the common location cue instead.
  assert.equal(
    resolveMissionCueKey(ASSETS, 'mission.help', 6),
    'voice.trasto.day06.ayuda',
  )
  assert.equal(
    resolveMissionCueKey(ASSETS, 'mission.hint', 6),
    'voice.trasto.common.buscar-regalo',
  )

  // Day 20 keeps its specific `ayuda` unmapped, so the mapped common hint is
  // the only approved fallback. Game help itself stays silent.
  assert.equal(
    resolveMissionCueKey(ASSETS, 'mission.hint', 20),
    'voice.trasto.common.buscar-regalo',
  )
  assert.equal(resolveMissionCueKey(ASSETS, 'mission.help', 20), null)

  assert.equal(
    resolveMissionCueKey(ASSETS, 'gift.found', 2),
    'voice.trasto.day02.regalo-encontrado',
  )
  assert.equal(
    resolveMissionCueKey(ASSETS, 'gift.found', 25),
    'voice.trasto.common.regalo-encontrado',
  )
})

test('specific success and error variants win, and common is only the fallback', () => {
  const variants = [0, 1, 2, 3].map((variant) =>
    resolveMissionCueKey(ASSETS, 'mission.success', 2, { variant }),
  )

  assert.deepEqual(variants, [
    'voice.trasto.day02.acierto01',
    'voice.trasto.day02.acierto02',
    'voice.trasto.day02.acierto03',
    'voice.trasto.day02.acierto01',
  ])

  // Day 13 has no mapped success/error cue of its own, so the approved common
  // reactions answer instead of leaving the moment silent.
  assert.equal(
    resolveMissionCueKey(ASSETS, 'mission.success', 13),
    'voice.trasto.common.acierto01',
  )
  assert.equal(
    resolveMissionCueKey(ASSETS, 'mission.error', 13),
    'voice.trasto.common.error01',
  )
  assert.equal(
    resolveMissionCueKey(ASSETS, 'mission.success', 2, { variant: 0 }),
    'voice.trasto.day02.acierto01',
  )

  assert.deepEqual(
    [0, 1].map((variant) =>
      resolveMissionCueKey(ASSETS, 'mission.success', 6, { variant }),
    ),
    ['voice.trasto.day06.acierto01', 'voice.trasto.day06.acierto02'],
  )
  assert.equal(
    resolveMissionCueKey(ASSETS, 'mission.error', 6),
    'voice.trasto.day06.error01',
  )
})

test('day 24 gift uses the real star count rule from review decision D10', () => {
  assert.equal(prefersCompleteGiftVariant(24, { stars: 23, total: 24 }), false)
  assert.equal(prefersCompleteGiftVariant(24, { stars: 24, total: 24 }), true)
  assert.equal(prefersCompleteGiftVariant(23, { stars: 24, total: 24 }), false)

  assert.equal(
    resolveMissionCueKey(ASSETS, 'gift.found', 24, { stars: 23, total: 24 }),
    'voice.trasto.day24.regalo-encontrado',
  )
  assert.equal(
    resolveMissionCueKey(ASSETS, 'gift.found', 24, { stars: 24, total: 24 }),
    'voice.trasto.day24.regalo-encontrado-completo',
  )
})

test('slot resolution follows the review candidate and skips unmapped rows', () => {
  assert.equal(
    resolveSlotCueKey(ASSETS, 1, 'order', 1),
    'voice.trasto.day01.orden02',
  )
  assert.equal(resolveSlotCueKey(ASSETS, 13, 'error'), null)
  assert.equal(resolveSlotCueKey(ASSETS, 25, 'last'), null)
  assert.equal(
    resolveSlotCueKey(ASSETS, 25, 'farewell'),
    'voice.trasto.day25.despedida-sin-foto',
  )
  assert.equal(
    resolveSlotCueKey(ASSETS, 2, 'last'),
    'voice.trasto.day02.ultima-pareja',
  )
  assert.equal(
    resolveSlotCueKey(ASSETS, 2, 'complete'),
    'voice.trasto.day02.superada',
  )
  assert.equal(
    resolveSlotCueKey(ASSETS, 6, 'last'),
    'voice.trasto.day06.ultima',
  )
  assert.equal(
    resolveSlotCueKey(ASSETS, 6, 'help'),
    'voice.trasto.day06.ayuda',
  )
  assert.equal(
    resolveSlotCueKey(ASSETS, 6, 'complete'),
    'voice.trasto.day06.superada',
  )
  assert.equal(
    resolveSlotCueKey(ASSETS, 14, 'help', 0),
    'voice.trasto.day14.ayuda01',
  )
  assert.equal(
    resolveSlotCueKey(ASSETS, 14, 'help', 1),
    'voice.trasto.day14.ayuda02',
  )
  assert.equal(
    resolveSlotCueKey(ASSETS, 24, 'crystal-value'),
    'voice.trasto.day24.inteligencia-valor',
  )
  assert.equal(
    resolveSlotCueKey(ASSETS, 24, 'crystal-error'),
    'voice.trasto.day24.inteligencia-error',
  )
})

test('day 25 moments resolve only to their exact reviewed keys', () => {
  assert.equal(
    resolveSpecialCueKey(ASSETS, 'special.greeting'),
    'voice.trasto.day25.saludo',
  )
  assert.equal(
    resolveSpecialCueKey(ASSETS, 'special.photo-request'),
    'voice.trasto.day25.pedir-foto',
  )
  assert.equal(
    resolveSpecialCueKey(ASSETS, 'special.photo-received'),
    'voice.trasto.day25.foto-recibida',
  )
  assert.equal(
    resolveSpecialCueKey(ASSETS, 'special.farewell-no-photo'),
    'voice.trasto.day25.despedida-sin-foto',
  )
  assert.equal(resolveSpecialCueKey(ASSETS, 'special.envelope'), 'effect.envelope')
  assert.equal(
    resolveSpecialCueKey(ASSETS, 'special.finale-music'),
    'music.finale',
  )
  assert.equal(
    resolveSpecialCueKey(
      ASSETS.filter((asset) => asset.key !== 'effect.envelope'),
      'special.envelope',
    ),
    null,
  )
})

test('welcome and background music follow the approved policy', () => {
  assert.equal(resolveWelcomeCueKey(ASSETS), 'voice.trasto.welcome')
  assert.equal(
    resolveWelcomeCueKey(
      ASSETS.filter((asset) => asset.key !== 'voice.trasto.welcome'),
    ),
    null,
  )

  assert.equal(resolveMusicCueKey(ASSETS, 'calendar'), 'music.ambient')
  assert.equal(resolveMusicCueKey(ASSETS, 'mission'), 'music.mission')
  assert.equal(resolveMusicCueKey(ASSETS, 'mystery'), 'music.mystery')
  assert.equal(resolveMusicCueKey(ASSETS, 'celebration'), 'music.celebration')

  // Day 1 keeps the dance track, day 7 owns its local karaoke stage and day 18
  // prohibits music during sequences.
  assert.equal(resolveMissionMusicSurface(1), null)
  assert.equal(resolveMissionMusicSurface(7), null)
  assert.equal(resolveMissionMusicSurface(18), null)

  for (const day of [14, 20, 22, 24]) {
    assert.equal(resolveMissionMusicSurface(day), 'mystery', String(day))
  }

  for (const day of [2, 6, 12, 23]) {
    assert.equal(resolveMissionMusicSurface(day), 'mission', String(day))
  }
})

test('a voice never becomes a reason to cut a screen transition', () => {
  assert.equal(resolveRewardReturnDelay(1800, 0), 1800)
  assert.equal(resolveRewardReturnDelay(1800, 500), 1800)
  assert.equal(
    resolveRewardReturnDelay(1800, 14000),
    14000 + REWARD_RETURN_VOICE_TAIL_MS,
  )
  assert.equal(resolveRewardReturnDelay(1800, Number.NaN), 1800)
  assert.equal(REWARD_RETURN_DELAY_MS, 1800)
})

test('the local boundary module carries no audio route or file extension', () => {
  const source = readFileSync(
    resolve(PROJECT_ROOT, 'src/domain/audioPackBoundary.ts'),
    'utf8',
  )

  assert.doesNotMatch(source, /\.mp3/i)
  assert.doesNotMatch(source, /public\//i)
  assert.doesNotMatch(source, /assets\/audio/i)
  assert.doesNotMatch(source, /https?:\/\//i)
})

test('the published catalog agrees with the 229/7 boundary', () => {
  const keys = PUBLISHED_AUDIO_ASSETS.map((asset) => asset.key)

  assert.equal(keys.length, 236)
  assert.equal(new Set(keys).size, 236)

  const mapped = keys.filter((key) => isMappedAudioKey(key))
  const unmapped = keys.filter((key) => !isMappedAudioKey(key))
  const unclassified = keys.filter((key) => describeAudioKey(key) === null)

  assert.equal(mapped.length, 229)
  assert.equal(unmapped.length, 7)
  assert.deepEqual(
    unmapped.sort(),
    Object.keys(UNMAPPED_AUDIO_REASONS).sort(),
  )
  assert.deepEqual(unclassified, [], 'every published key must classify')
})
