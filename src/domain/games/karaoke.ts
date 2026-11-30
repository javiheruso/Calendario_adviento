/**
 * Day 7 silly carol rules.
 *
 * The approved mission is a 60–90 second karaoke: six vocal-style orders
 * (robot, mouse, giant, sleepy, laugh, pop star) and a synchronized lyric from
 * the traditional carol «Arre borriquito». Finishing the song completes the
 * mission; there is no score, timer penalty or failed attempt.
 *
 * This module is intentionally pure: it does not touch the camera, microphone,
 * `MediaRecorder` or any audio file. Recording is an optional UI concern built
 * on top of `karaokeRecording.ts`.
 */

export type KaraokeStyleId =
  | 'robot'
  | 'mouse'
  | 'giant'
  | 'sleepy'
  | 'laugh'
  | 'pop-star'

export interface KaraokeStyle {
  readonly id: KaraokeStyleId
  readonly label: string
  /** Short child-facing instruction shown while the style is active. */
  readonly instruction: string
}

export const KARAOKE_COUNTDOWN_SECONDS = 3
export const KARAOKE_SONG_SECONDS = 72
export const KARAOKE_LINE_SECONDS = 6
export const KARAOKE_STYLE_SECONDS = 12
export const KARAOKE_TOTAL_SECONDS =
  KARAOKE_COUNTDOWN_SECONDS + KARAOKE_SONG_SECONDS

/**
 * Authorized-content seam for day 7.
 *
 * The displayed lyric is the traditional «Arre borriquito», but no final
 * authorized instrumental or guide vocal is shipped or invented here. When the
 * family approves a base, only this configuration changes: an authorized source,
 * an instrumental/vocal-guide path under `public/` and the approved timing. The
 * game UI, six styles and optional recording keep working unchanged.
 */
export interface KaraokeContentConfig {
  readonly authorized: boolean
  /**
   * Origin of the displayed lyric. It is the traditional public-domain carol
   * «Arre borriquito»; no authorized recording exists yet. This field only
   * describes the lyric text, never the instrumental, which stays unconfigured.
   */
  readonly lyricSource: 'traditional' | 'authorized'
  /** Public-relative path to the authorized instrumental track, if any. */
  readonly instrumentalPath: string | null
  /** Public-relative path to a guide vocal or reference recording, if any. */
  readonly guideVocalPath: string | null
  readonly countdownSeconds: number
  readonly songSeconds: number
  readonly styleSeconds: number
  readonly lineSeconds: number
}

export const KARAOKE_CONTENT_CONFIG: KaraokeContentConfig = {
  authorized: false,
  lyricSource: 'traditional',
  instrumentalPath: null,
  guideVocalPath: null,
  countdownSeconds: KARAOKE_COUNTDOWN_SECONDS,
  songSeconds: KARAOKE_SONG_SECONDS,
  styleSeconds: KARAOKE_STYLE_SECONDS,
  lineSeconds: KARAOKE_LINE_SECONDS,
}

/** Approved style order from the mission specification. */
export const KARAOKE_STYLES: readonly KaraokeStyle[] = [
  {
    id: 'robot',
    label: 'Robot',
    instruction: 'Voz metálica y movimientos de hojalata: ¡bip, bop, bip!',
  },
  {
    id: 'mouse',
    label: 'Ratón',
    instruction: 'Voz muy aguda y rapidita, con orejas de ratón.',
  },
  {
    id: 'giant',
    label: 'Gigante',
    instruction: 'Voz grave y lenta, como un gigante muy grandote.',
  },
  {
    id: 'sleepy',
    label: 'Dormilón',
    instruction: 'Canta con voz de dormilón y algún bostezo exagerado.',
  },
  {
    id: 'laugh',
    label: 'Risa',
    instruction: 'Canta entre carcajadas: ¡ja, ja, ja, lara lara!',
  },
  {
    id: 'pop-star',
    label: 'Estrella del pop',
    instruction: 'Mucho brillo, micrófono imaginario y pose de estrella.',
  },
]

/**
 * Contract for the six definitive style locutions.
 *
 * The owner published these six reviewed MP3 files, so the game plays them by
 * `assetKey` through the published catalog. The contract keeps no path here:
 * `src` stays `null` and the runtime resolves the Pages-safe catalog entry.
 * Durations come from the reviewed package manifest; `sleepy` keeps its
 * original 5.6 seconds. The instrumental base remains separate and unauthorized
 * (`KARAOKE_CONTENT_CONFIG.authorized === false`); the displayed traditional
 * lyric is fixed in code.
 */
export interface KaraokeStyleVoiceContract {
  readonly style: KaraokeStyleId
  readonly assetKey: string
  readonly durationSeconds: number
  readonly authorized: true
  readonly src: null
}

export const KARAOKE_STYLE_VOICES: readonly KaraokeStyleVoiceContract[] = [
  {
    style: 'robot',
    assetKey: 'voice.trasto.day07.estilo01',
    durationSeconds: 2.24,
    authorized: true,
    src: null,
  },
  {
    style: 'mouse',
    assetKey: 'voice.trasto.day07.estilo02',
    durationSeconds: 2.8,
    authorized: true,
    src: null,
  },
  {
    style: 'giant',
    assetKey: 'voice.trasto.day07.estilo03',
    durationSeconds: 3.04,
    authorized: true,
    src: null,
  },
  {
    style: 'sleepy',
    assetKey: 'voice.trasto.day07.estilo04',
    durationSeconds: 5.6,
    authorized: true,
    src: null,
  },
  {
    style: 'laugh',
    assetKey: 'voice.trasto.day07.estilo05',
    durationSeconds: 4.96,
    authorized: true,
    src: null,
  },
  {
    style: 'pop-star',
    assetKey: 'voice.trasto.day07.estilo06',
    durationSeconds: 4.64,
    authorized: true,
    src: null,
  },
]

export function karaokeStyleVoice(
  style: KaraokeStyleId,
): KaraokeStyleVoiceContract | undefined {
  return KARAOKE_STYLE_VOICES.find((entry) => entry.style === style)
}

export interface KaraokeLine {
  readonly id: string
  readonly startSeconds: number
  readonly endSeconds: number
  readonly text: string
  readonly style: KaraokeStyleId
}

/**
 * Traditional «Arre borriquito» lyric, split into the fixed 12-line timeline.
 * The carol is in the public domain; the instrumental base and the final
 * family-authorized recording are not configured yet.
 */
const TRADITIONAL_CAROL_LYRICS: readonly {
  readonly text: string
  readonly style: KaraokeStyleId
}[] = [
  { text: 'Arre, borriquito, arre, burro, arre,', style: 'robot' },
  { text: 'anda más deprisa, que llegamos tarde.', style: 'robot' },
  { text: 'Arre, borriquito, vamos a Belén,', style: 'mouse' },
  { text: 'que mañana es fiesta y al otro también.', style: 'mouse' },
  { text: 'En el cielo hay una estrella', style: 'giant' },
  { text: 'que a los Reyes Magos guía;', style: 'giant' },
  { text: 'hacia Belén van los magos', style: 'sleepy' },
  { text: 'para ver al tierno Niño.', style: 'sleepy' },
  { text: 'Hacia el portal de Belén', style: 'laugh' },
  { text: 'se dirige un pastorcito,', style: 'laugh' },
  { text: 'cantando de esta manera', style: 'pop-star' },
  { text: 'para alegrar el camino.', style: 'pop-star' },
]

export const KARAOKE_LINES: readonly KaraokeLine[] = TRADITIONAL_CAROL_LYRICS.map(
  (line, index) => ({
    id: `karaoke-line-${index + 1}`,
    startSeconds: index * KARAOKE_LINE_SECONDS,
    endSeconds: (index + 1) * KARAOKE_LINE_SECONDS,
    text: line.text,
    style: line.style,
  }),
)

export const KARAOKE_MIN_SONG_SECONDS = 60
export const KARAOKE_MAX_SONG_SECONDS = 90

/** Editable start/end of one authorized lyric phrase. The text is not editable. */
export interface KaraokeLineTiming {
  readonly id: string
  readonly startSeconds: number
  readonly endSeconds: number
}

/** Editable window for each of the six style orders, in the approved order. */
export interface KaraokeStyleTiming {
  readonly style: KaraokeStyleId
  readonly startSeconds: number
  readonly endSeconds: number
}

export interface KaraokeTiming {
  readonly lines: readonly KaraokeLineTiming[]
  readonly styles: readonly KaraokeStyleTiming[]
}

/** Default timing keeps the approved 72-second, six-style structure. */
export const DEFAULT_KARAOKE_TIMING: KaraokeTiming = {
  lines: KARAOKE_LINES.map((line) => ({
    id: line.id,
    startSeconds: line.startSeconds,
    endSeconds: line.endSeconds,
  })),
  styles: KARAOKE_STYLES.map((style, index) => ({
    style: style.id,
    startSeconds: index * KARAOKE_STYLE_SECONDS,
    endSeconds: (index + 1) * KARAOKE_STYLE_SECONDS,
  })),
}

/** Song length derived from the latest phrase or style boundary. */
export function karaokeTimingSongSeconds(timing: KaraokeTiming): number {
  const ends = [
    ...timing.lines.map((line) => line.endSeconds),
    ...timing.styles.map((style) => style.endSeconds),
  ].filter((value) => Number.isFinite(value) && value > 0)

  return ends.length > 0 ? Math.max(...ends) : 0
}

export function karaokeTotalSeconds(timing: KaraokeTiming): number {
  return KARAOKE_COUNTDOWN_SECONDS + karaokeTimingSongSeconds(timing)
}

/** Joins the fixed lyric text with the editable phrase windows. */
export function karaokeTimingLines(timing: KaraokeTiming): KaraokeLine[] {
  return KARAOKE_LINES.map((line) => {
    const override = timing.lines.find((candidate) => candidate.id === line.id)

    return override
      ? {
          ...line,
          startSeconds: override.startSeconds,
          endSeconds: override.endSeconds,
        }
      : line
  })
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

/**
 * Returns every reason the timing cannot be used. The adult panel shows these
 * messages and refuses to save; storage falls back to the approved default.
 */
export function karaokeTimingIssues(timing: KaraokeTiming): string[] {
  const issues: string[] = []
  const expectedLineIds = KARAOKE_LINES.map((line) => line.id)
  const expectedStyleIds = KARAOKE_STYLES.map((style) => style.id)

  if (timing.lines.length !== expectedLineIds.length) {
    issues.push('Debe haber exactamente una entrada de tiempo por frase de la letra.')
  }

  timing.lines.forEach((line, index) => {
    const expected = expectedLineIds[index]

    if (line.id !== expected) {
      issues.push(`La frase ${index + 1} no coincide con la letra autorizada.`)
    }

    if (
      !isFiniteNumber(line.startSeconds) ||
      !isFiniteNumber(line.endSeconds) ||
      line.startSeconds < 0 ||
      line.endSeconds <= line.startSeconds
    ) {
      issues.push(`La frase ${index + 1} necesita un inicio y un final válidos.`)
    }

    if (
      isFiniteNumber(line.endSeconds) &&
      line.endSeconds > KARAOKE_MAX_SONG_SECONDS
    ) {
      issues.push(
        `La frase ${index + 1} termina después del máximo de ${KARAOKE_MAX_SONG_SECONDS} s.`,
      )
    }

    if (index > 0) {
      const previous = timing.lines[index - 1]

      if (previous && line.startSeconds < previous.endSeconds) {
        issues.push(`La frase ${index + 1} se solapa con la anterior.`)
      }
    }
  })

  if (timing.styles.length !== expectedStyleIds.length) {
    issues.push('Debe haber exactamente un cambio para cada uno de los seis estilos.')
  }

  timing.styles.forEach((style, index) => {
    const expected = expectedStyleIds[index]

    if (style.style !== expected) {
      issues.push(`El cambio de estilo ${index + 1} no sigue el orden aprobado.`)
    }

    if (
      !isFiniteNumber(style.startSeconds) ||
      !isFiniteNumber(style.endSeconds) ||
      style.startSeconds < 0 ||
      style.endSeconds <= style.startSeconds
    ) {
      issues.push(`El estilo ${index + 1} necesita un inicio y un final válidos.`)
    }

    if (
      isFiniteNumber(style.endSeconds) &&
      style.endSeconds > KARAOKE_MAX_SONG_SECONDS
    ) {
      issues.push(
        `El estilo ${index + 1} termina después del máximo de ${KARAOKE_MAX_SONG_SECONDS} s.`,
      )
    }

    if (index > 0) {
      const previous = timing.styles[index - 1]

      if (previous && style.startSeconds < previous.endSeconds) {
        issues.push(`El cambio de estilo ${index + 1} se solapa con el anterior.`)
      }
    }
  })

  const songSeconds = karaokeTimingSongSeconds(timing)

  if (songSeconds < KARAOKE_MIN_SONG_SECONDS) {
    issues.push(
      `La canción debe durar al menos ${KARAOKE_MIN_SONG_SECONDS} s; ahora dura ${songSeconds} s.`,
    )
  }

  if (songSeconds > KARAOKE_MAX_SONG_SECONDS) {
    issues.push(
      `La canción no puede durar más de ${KARAOKE_MAX_SONG_SECONDS} s; ahora dura ${songSeconds} s.`,
    )
  }

  return issues
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function finiteOr(value: unknown, fallback: number): number {
  return isFiniteNumber(value) ? value : fallback
}

function readTimingList(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is Record<string, unknown> => isRecord(entry))
    : []
}

/**
 * Loads persisted timing defensively. A malformed or out-of-range snapshot
 * returns the approved default instead of rendering a broken lyric.
 */
export function normalizeKaraokeTiming(value: unknown): KaraokeTiming {
  if (!isRecord(value)) {
    return DEFAULT_KARAOKE_TIMING
  }

  const lineEntries = readTimingList(value.lines)
  const styleEntries = readTimingList(value.styles)

  const candidate: KaraokeTiming = {
    lines: DEFAULT_KARAOKE_TIMING.lines.map((fallback) => {
      const entry = lineEntries.find((item) => item.id === fallback.id)

      return entry
        ? {
            id: fallback.id,
            startSeconds: finiteOr(entry.startSeconds, fallback.startSeconds),
            endSeconds: finiteOr(entry.endSeconds, fallback.endSeconds),
          }
        : fallback
    }),
    styles: DEFAULT_KARAOKE_TIMING.styles.map((fallback) => {
      const entry = styleEntries.find((item) => item.style === fallback.style)

      return entry
        ? {
            style: fallback.style,
            startSeconds: finiteOr(entry.startSeconds, fallback.startSeconds),
            endSeconds: finiteOr(entry.endSeconds, fallback.endSeconds),
          }
        : fallback
    }),
  }

  return karaokeTimingIssues(candidate).length === 0
    ? candidate
    : DEFAULT_KARAOKE_TIMING
}

export interface KaraokeState {
  readonly started: boolean
  /** Seconds since the start button, including the short countdown. */
  readonly elapsedSeconds: number
}

export type KaraokePhase = 'ready' | 'countdown' | 'singing' | 'complete'

export interface KaraokeSnapshot {
  readonly phase: KaraokePhase
  /** 3, 2 or 1 during the countdown; null outside it. */
  readonly countdown: number | null
  /** Seconds since the song began, clamped to 0…72. */
  readonly songSeconds: number
  readonly activeLine: KaraokeLine | null
  readonly nextLine: KaraokeLine | null
  readonly style: KaraokeStyle | null
  readonly complete: boolean
  readonly progress: number
}

export function createKaraokeState(): KaraokeState {
  return { started: false, elapsedSeconds: 0 }
}

/** Starts the countdown once; starting twice never rewinds the song. */
export function startKaraoke(state: KaraokeState): KaraokeState {
  if (state.started) {
    return state
  }

  return { started: true, elapsedSeconds: 0 }
}

/** Returns to the ready screen for another performance. */
export function resetKaraoke(): KaraokeState {
  return createKaraokeState()
}

/**
 * Advances the timeline. Before the start button, invalid deltas or reaching
 * the end are no-ops, so completion can never be skipped or duplicated.
 */
export function advanceKaraoke(
  state: KaraokeState,
  deltaSeconds: number,
  timing: KaraokeTiming = DEFAULT_KARAOKE_TIMING,
): KaraokeState {
  if (!state.started || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) {
    return state
  }

  const next = Math.min(
    karaokeTotalSeconds(timing),
    state.elapsedSeconds + deltaSeconds,
  )

  if (next === state.elapsedSeconds) {
    return state
  }

  return { ...state, elapsedSeconds: next }
}

export function karaokeSongSeconds(
  state: KaraokeState,
  timing: KaraokeTiming = DEFAULT_KARAOKE_TIMING,
): number {
  if (!state.started) {
    return 0
  }

  return Math.max(
    0,
    Math.min(
      karaokeTimingSongSeconds(timing),
      state.elapsedSeconds - KARAOKE_COUNTDOWN_SECONDS,
    ),
  )
}

export function karaokeCountdownValue(state: KaraokeState): number | null {
  if (!state.started) {
    return null
  }

  const remaining = KARAOKE_COUNTDOWN_SECONDS - state.elapsedSeconds

  if (remaining <= 0) {
    return null
  }

  return Math.min(KARAOKE_COUNTDOWN_SECONDS, Math.max(1, Math.ceil(remaining)))
}

export function karaokePhase(
  state: KaraokeState,
  timing: KaraokeTiming = DEFAULT_KARAOKE_TIMING,
): KaraokePhase {
  if (!state.started) {
    return 'ready'
  }

  if (state.elapsedSeconds < KARAOKE_COUNTDOWN_SECONDS) {
    return 'countdown'
  }

  if (state.elapsedSeconds < karaokeTotalSeconds(timing)) {
    return 'singing'
  }

  return 'complete'
}

function lineAtSongSeconds(
  songSeconds: number,
  timing: KaraokeTiming,
): KaraokeLine | null {
  return (
    karaokeTimingLines(timing).find(
      (line) => songSeconds >= line.startSeconds && songSeconds < line.endSeconds,
    ) ?? null
  )
}

/** Current lyric only while the song is actually playing. */
export function activeKaraokeLine(
  state: KaraokeState,
  timing: KaraokeTiming = DEFAULT_KARAOKE_TIMING,
): KaraokeLine | null {
  if (karaokePhase(state, timing) !== 'singing') {
    return null
  }

  return lineAtSongSeconds(karaokeSongSeconds(state, timing), timing)
}

export function nextKaraokeLine(
  state: KaraokeState,
  timing: KaraokeTiming = DEFAULT_KARAOKE_TIMING,
): KaraokeLine | null {
  const active = activeKaraokeLine(state, timing)

  if (!active) {
    return null
  }

  const index = KARAOKE_LINES.findIndex((line) => line.id === active.id)

  return KARAOKE_LINES[index + 1] ?? null
}

/** Style shown only while the song is playing; null on ready/countdown/complete. */
export function activeKaraokeStyle(
  state: KaraokeState,
  timing: KaraokeTiming = DEFAULT_KARAOKE_TIMING,
): KaraokeStyle | null {
  if (karaokePhase(state, timing) !== 'singing') {
    return null
  }

  const songSeconds = karaokeSongSeconds(state, timing)
  const block = timing.styles.find(
    (style) => songSeconds >= style.startSeconds && songSeconds < style.endSeconds,
  )

  if (!block) {
    return null
  }

  return KARAOKE_STYLES.find((style) => style.id === block.style) ?? null
}

export function isKaraokeComplete(
  state: KaraokeState,
  timing: KaraokeTiming = DEFAULT_KARAOKE_TIMING,
): boolean {
  return karaokePhase(state, timing) === 'complete'
}

/** Fraction of the countdown + song timeline. */
export function karaokeProgress(
  state: KaraokeState,
  timing: KaraokeTiming = DEFAULT_KARAOKE_TIMING,
): number {
  const total = karaokeTotalSeconds(timing)

  if (total <= 0) {
    return 0
  }

  return Math.min(1, Math.max(0, state.elapsedSeconds / total))
}

export function karaokeSnapshot(
  state: KaraokeState,
  timing: KaraokeTiming = DEFAULT_KARAOKE_TIMING,
): KaraokeSnapshot {
  return {
    phase: karaokePhase(state, timing),
    countdown: karaokeCountdownValue(state),
    songSeconds: karaokeSongSeconds(state, timing),
    activeLine: activeKaraokeLine(state, timing),
    nextLine: nextKaraokeLine(state, timing),
    style: activeKaraokeStyle(state, timing),
    complete: isKaraokeComplete(state, timing),
    progress: karaokeProgress(state, timing),
  }
}

/**
 * Builds a started state from a real playback position. The component uses it
 * to keep the lyric, style and countdown derived from the instrumental clock
 * instead of an independent wall-clock tick.
 */
export function karaokeStateAtSongSeconds(
  songSeconds: number,
  timing: KaraokeTiming = DEFAULT_KARAOKE_TIMING,
): KaraokeState {
  const songLength = karaokeTimingSongSeconds(timing)
  const safeSongSeconds = Number.isFinite(songSeconds)
    ? Math.min(songLength, Math.max(0, songSeconds))
    : 0

  return {
    started: true,
    elapsedSeconds: KARAOKE_COUNTDOWN_SECONDS + safeSongSeconds,
  }
}

export function karaokeSnapshotAtSongSeconds(
  songSeconds: number,
  timing: KaraokeTiming = DEFAULT_KARAOKE_TIMING,
): KaraokeSnapshot {
  return karaokeSnapshot(karaokeStateAtSongSeconds(songSeconds, timing), timing)
}
