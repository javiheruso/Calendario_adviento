import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import {
  DEFAULT_KARAOKE_TIMING,
  KARAOKE_CONTENT_CONFIG,
  KARAOKE_COUNTDOWN_SECONDS,
  KARAOKE_LINES,
  KARAOKE_LINE_SECONDS,
  KARAOKE_MIN_SONG_SECONDS,
  KARAOKE_SONG_SECONDS,
  KARAOKE_STYLES,
  KARAOKE_STYLE_SECONDS,
  KARAOKE_STYLE_VOICES,
  KARAOKE_TOTAL_SECONDS,
  activeKaraokeLine,
  activeKaraokeStyle,
  advanceKaraoke,
  createKaraokeState,
  isKaraokeComplete,
  karaokeCountdownValue,
  karaokePhase,
  karaokeSnapshot,
  karaokeSnapshotAtSongSeconds,
  karaokeSongSeconds,
  karaokeStateAtSongSeconds,
  karaokeStyleVoice,
  karaokeTimingIssues,
  karaokeTimingSongSeconds,
  karaokeTotalSeconds,
  nextKaraokeLine,
  normalizeKaraokeTiming,
  resetKaraoke,
  startKaraoke,
  type KaraokeTiming,
} from '../src/domain/games/karaoke'
import { karaokeStyleSourceFile } from '../src/domain/games/karaokeStyleVoices'
import {
  KARAOKE_MIME_CANDIDATES,
  cameraConstraints,
  recorderExtension,
  resolveRecordingCapability,
  selectRecorderMimeType,
} from '../src/domain/games/karaokeRecording'
import {
  RECORDING_CONTEXT_RESUME_TIMEOUT_MS,
  RECORDING_KEEP_ALIVE_GAIN,
  RECORDING_TIMESLICE_MS,
} from '../src/domain/recording'

function atSong(seconds: number) {
  const started = startKaraoke(createKaraokeState())
  return advanceKaraoke(started, KARAOKE_COUNTDOWN_SECONDS + seconds)
}

test('the authorized-content seam is explicit and ships no audio track', () => {
  assert.equal(KARAOKE_CONTENT_CONFIG.authorized, false)
  assert.equal(KARAOKE_CONTENT_CONFIG.lyricSource, 'traditional')
  assert.equal(KARAOKE_CONTENT_CONFIG.instrumentalPath, null)
  assert.equal(KARAOKE_CONTENT_CONFIG.guideVocalPath, null)
  assert.equal(KARAOKE_CONTENT_CONFIG.countdownSeconds, KARAOKE_COUNTDOWN_SECONDS)
  assert.equal(KARAOKE_CONTENT_CONFIG.songSeconds, KARAOKE_SONG_SECONDS)
  assert.equal(KARAOKE_CONTENT_CONFIG.styleSeconds, KARAOKE_STYLE_SECONDS)
  assert.equal(KARAOKE_CONTENT_CONFIG.lineSeconds, KARAOKE_LINE_SECONDS)
})

test('the fixed song lasts between 60 and 90 seconds and keeps six styles', () => {
  assert.ok(KARAOKE_SONG_SECONDS >= 60 && KARAOKE_SONG_SECONDS <= 90)
  assert.equal(KARAOKE_SONG_SECONDS, KARAOKE_LINES.length * KARAOKE_LINE_SECONDS)
  assert.equal(KARAOKE_TOTAL_SECONDS, KARAOKE_COUNTDOWN_SECONDS + KARAOKE_SONG_SECONDS)
  assert.deepEqual(
    KARAOKE_STYLES.map((style) => style.id),
    ['robot', 'mouse', 'giant', 'sleepy', 'laugh', 'pop-star'],
  )
  assert.equal(KARAOKE_STYLES.length * KARAOKE_STYLE_SECONDS, KARAOKE_SONG_SECONDS)

  for (const style of KARAOKE_STYLES) {
    assert.ok(style.label.length > 0)
    assert.ok(style.instruction.length > 0)
  }
})

test('the fixed lyric is contiguous and matches its style block', () => {
  assert.equal(KARAOKE_LINES.length, 12)

  for (const [index, line] of KARAOKE_LINES.entries()) {
    const expectedStyle =
      KARAOKE_STYLES[Math.floor(line.startSeconds / KARAOKE_STYLE_SECONDS)]?.id

    assert.equal(line.startSeconds, index * KARAOKE_LINE_SECONDS)
    assert.equal(line.endSeconds, (index + 1) * KARAOKE_LINE_SECONDS)
    assert.equal(line.style, expectedStyle)
    assert.ok(line.text.length > 0)
  }

  assert.equal(KARAOKE_LINES.at(-1)?.endSeconds, KARAOKE_SONG_SECONDS)
})

test('the displayed lyric is the traditional Arre borriquito carol', () => {
  assert.equal(KARAOKE_LINES.length, 12)

  const lyric = KARAOKE_LINES.map((line) => line.text).join(' ')

  assert.match(lyric, /Arre, borriquito/)
  assert.match(lyric, /vamos a Belén/)
  assert.match(lyric, /que mañana es fiesta/)
  assert.doesNotMatch(lyric, /Polo Norte hay un taller|saltamontes/)
})

test('the timeline stays ready until the child starts and then counts 3, 2, 1', () => {
  const ready = createKaraokeState()
  assert.equal(karaokePhase(ready), 'ready')
  assert.equal(karaokeCountdownValue(ready), null)
  assert.equal(advanceKaraoke(ready, 20), ready, 'the song never moves before starting')

  const started = startKaraoke(ready)
  assert.equal(startKaraoke(started), started, 'starting twice never rewinds the song')
  assert.equal(karaokeCountdownValue(started), 3)
  assert.equal(karaokeCountdownValue(advanceKaraoke(started, 1)), 2)
  assert.equal(karaokeCountdownValue(advanceKaraoke(started, 2)), 1)
  assert.equal(karaokeCountdownValue(advanceKaraoke(started, 3)), null)
  assert.equal(karaokePhase(advanceKaraoke(started, 3)), 'singing')
})

test('lyrics and style orders change at their exact boundaries', () => {
  assert.equal(activeKaraokeLine(atSong(0))?.text, KARAOKE_LINES[0]?.text)
  assert.equal(activeKaraokeLine(atSong(5.9))?.text, KARAOKE_LINES[0]?.text)
  assert.equal(activeKaraokeLine(atSong(6))?.text, KARAOKE_LINES[1]?.text)
  assert.equal(activeKaraokeLine(atSong(12))?.style, 'mouse')
  assert.equal(activeKaraokeStyle(atSong(0))?.id, 'robot')
  assert.equal(activeKaraokeStyle(atSong(11.9))?.id, 'robot')
  assert.equal(activeKaraokeStyle(atSong(12))?.id, 'mouse')
  assert.equal(activeKaraokeStyle(atSong(24))?.id, 'giant')
  assert.equal(activeKaraokeStyle(atSong(36))?.id, 'sleepy')
  assert.equal(activeKaraokeStyle(atSong(48))?.id, 'laugh')
  assert.equal(activeKaraokeStyle(atSong(60))?.id, 'pop-star')
  assert.equal(activeKaraokeStyle(atSong(71.9))?.id, 'pop-star')
})

test('the next line is exposed only while the current line is playing', () => {
  assert.equal(nextKaraokeLine(createKaraokeState()), null)
  assert.equal(nextKaraokeLine(atSong(0))?.id, KARAOKE_LINES[1]?.id)
  assert.equal(nextKaraokeLine(atSong(60))?.id, KARAOKE_LINES[11]?.id)
  assert.equal(nextKaraokeLine(atSong(66)), null)
  assert.equal(nextKaraokeLine(atSong(71.9)), null)
})

test('finishing the song completes the mission without a penalty or extra attempt', () => {
  const nearEnd = atSong(71.9)
  assert.equal(isKaraokeComplete(nearEnd), false)
  assert.equal(karaokeSongSeconds(nearEnd), 71.9)

  const complete = advanceKaraoke(nearEnd, 0.1)
  assert.equal(karaokePhase(complete), 'complete')
  assert.equal(isKaraokeComplete(complete), true)
  assert.equal(activeKaraokeLine(complete), null)
  assert.equal(activeKaraokeStyle(complete), null)
  assert.equal(karaokeSongSeconds(complete), KARAOKE_SONG_SECONDS)
  assert.equal(karaokeSnapshot(complete).progress, 1)
  assert.equal(advanceKaraoke(complete, 500), complete)
})

test('resetting returns to the ready screen for another performance', () => {
  const reset = resetKaraoke()
  assert.equal(karaokePhase(reset), 'ready')
  assert.equal(reset.started, false)
  assert.equal(karaokeSnapshot(reset).progress, 0)
})

test('MediaRecorder MIME negotiation prefers WebM and never assumes MP4', () => {
  assert.match(KARAOKE_MIME_CANDIDATES[0], /webm/)

  assert.equal(selectRecorderMimeType(() => false), null)
  assert.equal(
    selectRecorderMimeType((mime) => mime === 'video/mp4'),
    'video/mp4',
  )
  assert.equal(
    selectRecorderMimeType((mime) => mime === 'video/webm;codecs=vp8,opus'),
    'video/webm;codecs=vp8,opus',
  )
  assert.equal(selectRecorderMimeType(() => true), KARAOKE_MIME_CANDIDATES[0])
})

test('MIME negotiation never forces a container without audio when audio is recorded', () => {
  const videoOnlySupport = (mime: string) =>
    mime === 'video/webm' || mime === 'video/mp4'

  // Without audio the first supported explicit container is still usable.
  assert.equal(selectRecorderMimeType(videoOnlySupport), 'video/webm')

  // With an audio track, a type that omits its audio codec is not forced: the
  // browser default is the safer fallback and keeps the sound.
  assert.equal(selectRecorderMimeType(videoOnlySupport, true), null)
  assert.equal(
    selectRecorderMimeType(
      (mime) => mime === 'video/webm;codecs=vp8,opus',
      true,
    ),
    'video/webm;codecs=vp8,opus',
  )
  assert.equal(
    selectRecorderMimeType(
      (mime) => mime === 'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      true,
    ),
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  )
})

test('recording slices and the keep-alive source stay bounded', () => {
  assert.ok(RECORDING_TIMESLICE_MS >= 250)
  assert.ok(RECORDING_TIMESLICE_MS <= 5000)
  assert.ok(RECORDING_KEEP_ALIVE_GAIN > 0)
  assert.ok(RECORDING_KEEP_ALIVE_GAIN < 0.001)
  assert.ok(RECORDING_CONTEXT_RESUME_TIMEOUT_MS >= 500)
  assert.ok(RECORDING_CONTEXT_RESUME_TIMEOUT_MS <= 5000)
})

test('recording extensions follow the negotiated container', () => {
  assert.equal(recorderExtension('video/webm;codecs=vp9,opus'), 'webm')
  assert.equal(recorderExtension('video/mp4'), 'mp4')
  assert.equal(recorderExtension('video/quicktime'), 'mov')
  assert.equal(recorderExtension('video/ogg'), 'ogv')
  assert.equal(recorderExtension(null), 'webm')
})

test('the front camera is the default and audio can be requested independently', () => {
  assert.deepEqual(cameraConstraints('user', true), {
    audio: true,
    video: { facingMode: { ideal: 'user' } },
  })
  assert.deepEqual(cameraConstraints('environment', false), {
    audio: false,
    video: { facingMode: { ideal: 'environment' } },
  })
})

test('recording capability reports missing browser APIs as playable fallbacks', () => {
  assert.equal(resolveRecordingCapability(true, true), 'ready')
  assert.equal(resolveRecordingCapability(false, true), 'no-user-media')
  assert.equal(resolveRecordingCapability(true, false), 'no-media-recorder')
})

test('the six published style locutions resolve by asset key', () => {
  assert.equal(KARAOKE_STYLE_VOICES.length, 6)
  assert.deepEqual(
    KARAOKE_STYLE_VOICES.map((entry) => entry.style),
    ['robot', 'mouse', 'giant', 'sleepy', 'laugh', 'pop-star'],
  )

  for (const entry of KARAOKE_STYLE_VOICES) {
    assert.equal(entry.authorized, true)
    assert.equal(entry.src, null)
    assert.ok(entry.durationSeconds > 0)
    assert.ok(
      entry.durationSeconds <= KARAOKE_STYLE_SECONDS,
      `${entry.style} must fit its 12 s style block`,
    )
    assert.match(entry.assetKey, /^voice\.trasto\.day07\.estilo0[1-6]$/)
    assert.match(
      karaokeStyleSourceFile(entry.style),
      /^locuciones\/dia07-estilo0[1-6]\.mp3$/,
    )
  }

  assert.equal(karaokeStyleVoice('sleepy')?.durationSeconds, 5.6)
  assert.equal(karaokeStyleVoice('robot')?.durationSeconds, 2.24)
  assert.equal(karaokeStyleVoice('pop-star')?.durationSeconds, 4.64)
})

test('the approved timing validates and spans the 60–90 second window', () => {
  assert.deepEqual(karaokeTimingIssues(DEFAULT_KARAOKE_TIMING), [])
  assert.equal(karaokeTimingSongSeconds(DEFAULT_KARAOKE_TIMING), KARAOKE_SONG_SECONDS)
  assert.equal(
    karaokeTotalSeconds(DEFAULT_KARAOKE_TIMING),
    KARAOKE_TOTAL_SECONDS,
  )
  assert.ok(karaokeTimingSongSeconds(DEFAULT_KARAOKE_TIMING) >= KARAOKE_MIN_SONG_SECONDS)
})

test('a custom phrase and style timing stays valid and drives the snapshot', () => {
  const custom: KaraokeTiming = {
    lines: KARAOKE_LINES.map((line, index) => ({
      id: line.id,
      startSeconds: index * 5,
      endSeconds: (index + 1) * 5,
    })),
    styles: KARAOKE_STYLES.map((style, index) => ({
      style: style.id,
      startSeconds: index * 10,
      endSeconds: (index + 1) * 10,
    })),
  }

  assert.deepEqual(karaokeTimingIssues(custom), [])
  assert.equal(karaokeTimingSongSeconds(custom), 60)
  assert.equal(karaokeTotalSeconds(custom), 63)

  const snapshot = karaokeSnapshotAtSongSeconds(5.1, custom)
  assert.equal(snapshot.activeLine?.id, KARAOKE_LINES[1]?.id)
  assert.equal(snapshot.style?.id, 'robot')

  assert.equal(karaokeSnapshotAtSongSeconds(10, custom).style?.id, 'mouse')
  assert.equal(karaokeSnapshotAtSongSeconds(30, custom).style?.id, 'sleepy')
  assert.equal(karaokeSnapshotAtSongSeconds(60, custom).complete, true)
})

test('invalid timings are rejected and never replace the approved default', () => {
  const overlapping: KaraokeTiming = {
    ...DEFAULT_KARAOKE_TIMING,
    lines: DEFAULT_KARAOKE_TIMING.lines.map((line, index) =>
      index === 1 ? { ...line, startSeconds: 2 } : line,
    ),
  }
  assert.ok(karaokeTimingIssues(overlapping).length > 0)

  const short: KaraokeTiming = {
    lines: KARAOKE_LINES.map((line, index) => ({
      id: line.id,
      startSeconds: index * 2,
      endSeconds: (index + 1) * 2,
    })),
    styles: KARAOKE_STYLES.map((style, index) => ({
      style: style.id,
      startSeconds: index * 4,
      endSeconds: (index + 1) * 4,
    })),
  }
  assert.ok(
    karaokeTimingIssues(short).some((issue) => issue.includes('al menos')),
  )

  const wrongStyleOrder: KaraokeTiming = {
    ...DEFAULT_KARAOKE_TIMING,
    styles: [...DEFAULT_KARAOKE_TIMING.styles].reverse(),
  }
  assert.ok(karaokeTimingIssues(wrongStyleOrder).length > 0)

  assert.equal(
    normalizeKaraokeTiming({
      lines: [{ id: 'karaoke-line-1', startSeconds: 99, endSeconds: 1 }],
      styles: [],
    }),
    DEFAULT_KARAOKE_TIMING,
  )
  assert.equal(normalizeKaraokeTiming('broken'), DEFAULT_KARAOKE_TIMING)
})

test('a real playback position drives lyric, style and completion', () => {
  assert.equal(karaokeStateAtSongSeconds(0).elapsedSeconds, KARAOKE_COUNTDOWN_SECONDS)
  assert.equal(
    karaokeStateAtSongSeconds(KARAOKE_SONG_SECONDS + 50).elapsedSeconds,
    KARAOKE_TOTAL_SECONDS,
  )

  assert.equal(
    activeKaraokeLine(karaokeStateAtSongSeconds(6))?.id,
    KARAOKE_LINES[1]?.id,
  )
  assert.equal(activeKaraokeStyle(karaokeStateAtSongSeconds(12))?.id, 'mouse')
  assert.equal(activeKaraokeStyle(karaokeStateAtSongSeconds(60))?.id, 'pop-star')

  const nearEnd = karaokeSnapshotAtSongSeconds(KARAOKE_SONG_SECONDS - 0.1)
  assert.equal(nearEnd.complete, false)
  assert.equal(karaokeSnapshotAtSongSeconds(KARAOKE_SONG_SECONDS).complete, true)
  assert.equal(karaokeSnapshotAtSongSeconds(KARAOKE_SONG_SECONDS).progress, 1)
})
