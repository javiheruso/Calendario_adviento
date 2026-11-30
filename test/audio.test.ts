import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  AUDIO_CATALOG,
  audioEntryDurationSeconds,
  getAudio,
  isAudioId,
  type AudioEntry,
} from '../src/domain/audioCatalog'
import {
  AUDIO_EVENTS,
  getAudioEvent,
  isAudioEventId,
  type AudioEventId,
} from '../src/domain/audioEvents'
import {
  VOICE_TAIL_MS,
  isVoiceSlotActive,
  planVoiceRequest,
  voiceSlotEndsAt,
} from '../src/domain/audioTimeline'
import {
  DEFAULT_AUDIO_PREFERENCES,
  MUSIC_DUCKING_GAIN,
  clampAudioVolume,
  normalizeAudioPreferences,
  resolveAudioCapability,
  resolveAudioMix,
  type AudioPreferences,
} from '../src/domain/audioPreferences'
import {
  PUBLISHED_AUDIO_ASSETS,
  PUBLISHED_AUDIO_COUNT,
} from '../src/domain/publishedAudioAssets'
import {
  AUDIO_PREFERENCES_KEY,
  AUDIO_PREFERENCES_SCHEMA_VERSION,
  loadAudioPreferences,
  saveAudioPreferences,
} from '../src/storage/audioPreferences'

const PROJECT_ROOT = resolve(__dirname, '../../..')

class MemoryStorage implements Storage {
  private readonly data = new Map<string, string>()

  get length(): number {
    return this.data.size
  }

  clear(): void {
    this.data.clear()
  }

  getItem(key: string): string | null {
    return this.data.get(key) ?? null
  }

  key(index: number): string | null {
    return Array.from(this.data.keys())[index] ?? null
  }

  removeItem(key: string): void {
    this.data.delete(key)
  }

  setItem(key: string, value: string): void {
    this.data.set(key, value)
  }
}

function catalogEntries(): [string, AudioEntry][] {
  return Object.entries(AUDIO_CATALOG) as [string, AudioEntry][]
}

test('the audio catalog covers music, voice and effects with provisional entries', () => {
  const entries = catalogEntries()

  for (const channel of ['music', 'voice', 'effects'] as const) {
    assert.ok(
      entries.some(([, entry]) => entry.channel === channel),
      `missing ${channel}`,
    )
  }

  for (const [id, entry] of entries) {
    assert.equal(entry.provisional, true, id)
    assert.ok(entry.label.trim().length > 0, id)

    if (entry.kind === 'tones') {
      assert.ok(entry.tones.length > 0, id)

      for (const tone of entry.tones) {
        assert.ok(tone.frequency > 0, `${id} frequency`)
        assert.ok(tone.duration > 0, `${id} duration`)

        if (tone.gain !== undefined) {
          assert.ok(tone.gain > 0 && tone.gain <= 1, `${id} gain`)
        }
      }

      if (entry.loopSeconds !== undefined) {
        assert.ok(entry.loopSeconds > 0, `${id} loop`)
      }
    }

    if (entry.kind === 'file') {
      assert.ok(entry.src.trim().length > 0, id)
    }

    if (entry.kind === 'silent') {
      assert.ok(entry.note.trim().length > 0, id)
    }
  }
})

test('audio ids keep their channel prefix and resolve through one helper', () => {
  for (const [id, entry] of catalogEntries()) {
    const prefix = entry.channel === 'effects' ? 'effect.' : `${entry.channel}.`
    assert.ok(id.startsWith(prefix), id)
    assert.equal(isAudioId(id), true, id)
  }

  assert.equal(isAudioId('missing.audio'), false)
  assert.equal(getAudio('effect.bell.do').channel, 'effects')
  assert.equal(getAudio('music.ambient').kind, 'tones')
  assert.equal(getAudio('voice.trasto.welcome').kind, 'silent')
})

test('default preferences enable every channel at a moderate volume', () => {
  assert.equal(DEFAULT_AUDIO_PREFERENCES.muted, false)
  assert.equal(DEFAULT_AUDIO_PREFERENCES.music, true)
  assert.equal(DEFAULT_AUDIO_PREFERENCES.voice, true)
  assert.equal(DEFAULT_AUDIO_PREFERENCES.effects, true)
  assert.ok(DEFAULT_AUDIO_PREFERENCES.volume > 0)
  assert.ok(DEFAULT_AUDIO_PREFERENCES.volume < 1)
})

test('corrupt or out-of-range preferences fall back safely', () => {
  assert.deepEqual(normalizeAudioPreferences(null), DEFAULT_AUDIO_PREFERENCES)
  assert.deepEqual(normalizeAudioPreferences('loud'), DEFAULT_AUDIO_PREFERENCES)
  assert.deepEqual(normalizeAudioPreferences([]), DEFAULT_AUDIO_PREFERENCES)

  const clamped = normalizeAudioPreferences({
    muted: true,
    music: false,
    voice: 'yes',
    effects: 0,
    volume: 4,
  })

  assert.equal(clamped.muted, true)
  assert.equal(clamped.music, false)
  assert.equal(clamped.voice, DEFAULT_AUDIO_PREFERENCES.voice)
  assert.equal(clamped.effects, DEFAULT_AUDIO_PREFERENCES.effects)
  assert.equal(clamped.volume, 1)

  assert.equal(normalizeAudioPreferences({ volume: -3 }).volume, 0)
  assert.equal(normalizeAudioPreferences({ volume: '0.5' }).volume, DEFAULT_AUDIO_PREFERENCES.volume)
  assert.equal(clampAudioVolume(0.333), 0.33)
  assert.equal(clampAudioVolume(Number.POSITIVE_INFINITY), DEFAULT_AUDIO_PREFERENCES.volume)
})

test('the mix respects mute, channel toggles, volume and voice ducking', () => {
  const preferences: AudioPreferences = {
    muted: false,
    music: true,
    voice: true,
    effects: true,
    volume: 0.8,
  }

  assert.deepEqual(resolveAudioMix(preferences), {
    music: 0.8,
    voice: 0.8,
    effects: 0.8,
  })

  const ducked = resolveAudioMix(preferences, { voiceActive: true })
  assert.equal(ducked.music, 0.8 * MUSIC_DUCKING_GAIN)
  assert.equal(ducked.voice, 0.8)
  assert.equal(ducked.effects, 0.8)

  const noMusic = resolveAudioMix({ ...preferences, music: false })
  assert.equal(noMusic.music, 0)
  assert.equal(noMusic.voice, 0.8)

  const noEffects = resolveAudioMix({ ...preferences, effects: false })
  assert.equal(noEffects.effects, 0)

  const muted = resolveAudioMix({ ...preferences, muted: true }, { voiceActive: true })
  assert.deepEqual(muted, { music: 0, voice: 0, effects: 0 })
})

test('music is not ducked when the voice channel is disabled', () => {
  const base: AudioPreferences = {
    muted: false,
    music: true,
    voice: false,
    effects: true,
    volume: 0.6,
  }

  assert.equal(resolveAudioMix(base, { voiceActive: true }).music, 0.6)
  assert.equal(resolveAudioMix(base, { voiceActive: false }).music, 0.6)
})

test('audio capability distinguishes unsupported, gesture-gated and ready', () => {
  assert.equal(
    resolveAudioCapability({ hasAudioContext: false, hasUserActivation: true }),
    'unsupported',
  )
  assert.equal(
    resolveAudioCapability({ hasAudioContext: true, hasUserActivation: false }),
    'needs-gesture',
  )
  assert.equal(
    resolveAudioCapability({ hasAudioContext: true, hasUserActivation: true }),
    'ready',
  )
  assert.equal(
    resolveAudioCapability({
      hasAudioContext: true,
      hasUserActivation: false,
      contextRunning: true,
    }),
    'ready',
  )
})

test('audio preferences round-trip through local storage', () => {
  const storage = new MemoryStorage()
  const preferences: AudioPreferences = {
    muted: true,
    music: false,
    voice: true,
    effects: false,
    volume: 0.35,
  }

  assert.deepEqual(loadAudioPreferences(storage), DEFAULT_AUDIO_PREFERENCES)
  assert.equal(saveAudioPreferences(preferences, storage), true)
  assert.deepEqual(loadAudioPreferences(storage), preferences)

  storage.setItem(
    AUDIO_PREFERENCES_KEY,
    JSON.stringify({
      schemaVersion: AUDIO_PREFERENCES_SCHEMA_VERSION + 1,
      preferences,
    }),
  )
  assert.deepEqual(loadAudioPreferences(storage), DEFAULT_AUDIO_PREFERENCES)

  storage.setItem(AUDIO_PREFERENCES_KEY, '{')
  assert.deepEqual(loadAudioPreferences(storage), DEFAULT_AUDIO_PREFERENCES)
})

test('audio preference save reports failure instead of pretending success', () => {
  const storage = new MemoryStorage()
  storage.setItem = () => {
    throw new Error('quota')
  }

  assert.equal(saveAudioPreferences(DEFAULT_AUDIO_PREFERENCES, storage), false)
  assert.equal(saveAudioPreferences(DEFAULT_AUDIO_PREFERENCES, null), false)
})

test('the published catalog carries all 236 final MP3 files', () => {
  assert.equal(PUBLISHED_AUDIO_COUNT, 236)
  assert.equal(PUBLISHED_AUDIO_ASSETS.length, 236)
  assert.equal(new Set(PUBLISHED_AUDIO_ASSETS.map((asset) => asset.key)).size, 236)
  assert.equal(new Set(PUBLISHED_AUDIO_ASSETS.map((asset) => asset.src)).size, 236)

  for (const asset of PUBLISHED_AUDIO_ASSETS) {
    assert.match(
      asset.src,
      /^assets\/audio\/final\/[a-z0-9/_-]+\.mp3$/,
      `${asset.key} must use a Pages-safe public path`,
    )
    assert.ok(asset.durationSeconds > 0, `${asset.key} must have a duration`)
  }

  // The fallback cue catalog stays synthesized; final playback lives in the
  // published pack catalog instead of duplicating 236 file entries here.
  const fileEntries = catalogEntries().filter(([, entry]) => entry.kind === 'file')
  assert.equal(fileEntries.length, 0)

  const serialized = JSON.stringify(AUDIO_CATALOG)
  assert.doesNotMatch(serialized, /assets\/audio\/final/i)
  assert.doesNotMatch(serialized, /\.mp3/i)
})

test('semantic audio events resolve to existing catalog cues', () => {
  const eventIds = Object.keys(AUDIO_EVENTS) as AudioEventId[]

  assert.ok(eventIds.length > 0)

  for (const id of eventIds) {
    assert.equal(isAudioEventId(id), true, id)

    const event = getAudioEvent(id)
    const entry = getAudio(event.cue) as AudioEntry

    assert.equal(entry.channel, event.channel, id)
    assert.equal(entry.provisional, true, id)
    assert.notEqual(entry.kind, 'file', id)

    const expectedDelivery =
      event.channel === 'effects'
        ? 'effect'
        : event.channel === 'voice'
          ? 'voice'
          : 'music'
    assert.equal(event.delivery, expectedDelivery, id)
  }

  assert.equal(isAudioEventId('missing.event'), false)
})

test('the app shell asks for semantic events instead of raw effect ids', () => {
  const source = readFileSync(resolve(PROJECT_ROOT, 'src/App.tsx'), 'utf8')
  const bridge = readFileSync(
    resolve(PROJECT_ROOT, 'src/audio/audioPackBridge.ts'),
    'utf8',
  )

  assert.match(source, /playMissionComplete\(view\.day\)/)
  assert.match(source, /playGiftConfirmed\(/)
  assert.match(source, /playDoor\(\)/)
  assert.match(source, /playMissionHint\(view\.day\)/)
  assert.match(source, /playEvent\('audio\.test'\)/)
  assert.doesNotMatch(source, /playEffect\('effect\./)

  // The synthesized fallback stays in one place: the local bridge, never a
  // component.
  assert.match(bridge, /audioManager\.playEvent\('mission\.complete'\)/)
  assert.match(bridge, /audioManager\.playEvent\('gift\.confirmed'\)/)
})

test('the approved welcome and music policy stay wired to the shell', () => {
  const app = readFileSync(resolve(PROJECT_ROOT, 'src/App.tsx'), 'utf8')
  const bridge = readFileSync(
    resolve(PROJECT_ROOT, 'src/audio/audioPackBridge.ts'),
    'utf8',
  )
  const welcome = readFileSync(
    resolve(PROJECT_ROOT, 'src/components/WelcomeNarration.tsx'),
    'utf8',
  )

  // Welcome: explicit click and a visible replay label.
  assert.match(app, /playWelcomeNarration\(\)/)
  assert.match(app, /<WelcomeNarration/)
  assert.match(welcome, /data-welcome-play/)
  assert.match(welcome, /Volver a escuchar la bienvenida/)

  // Calendar and mission surfaces.
  assert.match(app, /playCalendarMusic\(\)/)
  assert.match(app, /playMissionMusic\(view\.day\)/)
  assert.match(bridge, /resolveMissionMusicSurface/)

  // The fanfare belongs to the all-24-stars moment.
  assert.match(bridge, /total > 0 && stars >= total/)
  assert.match(bridge, /playCelebrationMusic\(\)/)
})

test('the file playback seam stays active for published assets', () => {
  const manager = readFileSync(
    resolve(PROJECT_ROOT, 'src/audio/audioManager.ts'),
    'utf8',
  )
  const catalog = readFileSync(
    resolve(PROJECT_ROOT, 'src/domain/audioCatalog.ts'),
    'utf8',
  )

  assert.match(catalog, /kind: 'file'/)
  assert.match(manager, /loadBuffer/)
  assert.match(manager, /resolveAssetPath/)
  assert.match(manager, /entry\.kind === 'file'/)
  assert.match(manager, /startFileMusic/)
})

test('the manager routes every voice through the single-voice lifecycle', () => {
  const source = readFileSync(
    resolve(PROJECT_ROOT, 'src/audio/audioManager.ts'),
    'utf8',
  )

  assert.match(source, /planVoiceRequest/)
  assert.match(source, /this\.currentVoice/)
  assert.match(source, /this\.queuedVoice/)
  assert.match(source, /finishVoice/)
  assert.match(source, /isCancelled/)
})

test('declared and provisional cue durations stay positive and finite', () => {
  for (const [id, entry] of catalogEntries()) {
    const duration = audioEntryDurationSeconds(entry)

    if (entry.kind === 'silent') {
      assert.equal(duration, null, id)
      continue
    }

    if (entry.kind === 'file') {
      if (entry.durationSeconds !== undefined) {
        assert.ok(
          Number.isFinite(entry.durationSeconds) && entry.durationSeconds > 0,
          `${id} declared duration`,
        )
      }
      continue
    }

    const span = entry.tones.reduce(
      (end, tone) => Math.max(end, (tone.start ?? 0) + tone.duration),
      0,
    )

    assert.ok(duration !== null && duration > 0, `${id} duration`)
    assert.equal(duration, span, `${id} duration must match the tone span`)

    if (entry.loopSeconds !== undefined) {
      assert.ok(entry.loopSeconds >= span, `${id} loop must cover its pattern`)
    }
  }

  const declaredFile: AudioEntry = {
    kind: 'file',
    channel: 'voice',
    provisional: true,
    label: 'Synthetic contract fixture',
    src: 'assets/audio/test.mp3',
    durationSeconds: 2.5,
  }

  assert.equal(audioEntryDurationSeconds(declaredFile), 2.5)
})

test('the single-voice planner starts, queues and ignores using declared windows', () => {
  const active = {
    id: 'voice.trasto.welcome',
    endsAtMs: voiceSlotEndsAt(1_000, 2),
  }

  assert.equal(active.endsAtMs, 1_000 + 2_000 + VOICE_TAIL_MS)
  assert.equal(isVoiceSlotActive(active, 2_000), true)
  assert.equal(isVoiceSlotActive(active, active.endsAtMs ?? 0), false)

  assert.equal(
    planVoiceRequest({
      active: null,
      queuedId: null,
      requestedId: 'voice.trasto.welcome',
      nowMs: 0,
    }),
    'start',
  )

  assert.equal(
    planVoiceRequest({
      active,
      queuedId: null,
      requestedId: 'voice.trasto.welcome',
      nowMs: 2_000,
    }),
    'ignore',
  )

  assert.equal(
    planVoiceRequest({
      active,
      queuedId: null,
      requestedId: 'voice.trasto.celebrate',
      nowMs: 2_000,
    }),
    'queue',
  )

  assert.equal(
    planVoiceRequest({
      active,
      queuedId: 'voice.trasto.celebrate',
      requestedId: 'voice.trasto.celebrate',
      nowMs: 2_000,
    }),
    'ignore',
  )

  assert.equal(
    planVoiceRequest({
      active,
      queuedId: null,
      requestedId: 'voice.trasto.celebrate',
      nowMs: (active.endsAtMs ?? 0) + 1,
    }),
    'start',
  )

  assert.equal(
    planVoiceRequest({
      active: { id: 'voice.trasto.welcome', endsAtMs: null },
      queuedId: null,
      requestedId: 'voice.trasto.celebrate',
      nowMs: 999_999,
    }),
    'queue',
  )
})
