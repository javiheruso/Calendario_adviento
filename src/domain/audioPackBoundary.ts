/**
 * Local-test audio pack boundary.
 *
 * The 236 reviewed audio files are published as static assets. This module
 * never references a file path, a publishable asset route or an audio URL, so
 * it is safe to bundle: it only classifies an `asset_key` and decides which
 * published cue should answer a semantic event.
 *
 * The review document (`docs/AUDIO_MAPPING_REVIEW.md`) is the source of truth.
 * A key listed in `UNMAPPED_AUDIO_REASONS` is deliberately left without an
 * event; the rest are the rows that already carry a `candidato` in that review.
 * No key is mapped to an invented event.
 */

/** Playback family used to route a reviewed cue through the audio manager. */
export type AudioPackRole = 'voice' | 'music' | 'effect' | 'bell'

/** Normalized slot derived from the reviewed `asset_key` suffix. */
export type AudioPackSlot =
  | 'welcome'
  | 'intro'
  | 'success'
  | 'error'
  | 'hint'
  | 'help'
  | 'gift'
  | 'complete'
  | 'tree'
  | 'timer'
  | 'order'
  | 'last'
  | 'farewell'
  | 'object'
  | 'navigation'
  | 'collect'
  | 'retry'
  | 'style'
  | 'step'
  | 'progress'
  | 'round'
  | 'turn'
  | 'phase'
  | 'choice'
  | 'spell'
  | 'crystal-start'
  | 'crystal-ok'
  | 'crystal-error'
  | 'crystal-value'
  | 'launch'
  | 'music'
  | 'effect'
  | 'bell'

/** Why a reviewed cue stays without an approved event. */
export type UnmappedAudioReason =
  | 'no-code-event'
  | 'help-not-modelled'
  | 'celebration-collision'

/**
 * The 7 rows that the review document keeps as "sin mapeo funcional aprobado".
 * Every other reviewed key has a documented candidate event or an approved
 * fallback. The welcome, the common reactions, the common hints and the four
 * background music cues left this list when the owner approved the welcome
 * screen and the music policy for local functional testing.
 *
 * `voice.trasto.common.arbol-completo` stays unplayed on purpose: the approved
 * 24-star celebration is `music.celebration`, so the common voice would only
 * duplicate it. The remaining six keys have no compatible code event yet.
 */
export const UNMAPPED_AUDIO_REASONS: Readonly<Record<string, UnmappedAudioReason>> =
  {
    'voice.trasto.common.arbol-completo': 'celebration-collision',
    'voice.trasto.day08.ayuda': 'help-not-modelled',
    'voice.trasto.day08.error01': 'no-code-event',
    'voice.trasto.day13.broma01': 'no-code-event',
    'voice.trasto.day13.broma02': 'no-code-event',
    'voice.trasto.day20.ayuda': 'help-not-modelled',
    'voice.trasto.day22.ayuda': 'help-not-modelled',
  }

export interface AudioPackIdentity {
  readonly key: string
  readonly day: number | null
  readonly slot: AudioPackSlot
  readonly role: AudioPackRole
  /** Numeric suffix of a variant slot (`acierto02` → 2); `0` when none. */
  readonly variant: number
}

/** Semantic moments the local runtime may ask for. */
export type MissionAudioEvent =
  | 'mission.intro'
  | 'mission.success'
  | 'mission.error'
  | 'mission.hint'
  | 'mission.help'
  | 'gift.found'
  | 'mission.complete'

/**
 * Day 25 semantic moments. They intentionally stay outside the mission events:
 * the digital special is not a mission, and its reviewed files only ever play
 * through the dev-only local harness.
 */
export type SpecialAudioEvent =
  | 'special.greeting'
  | 'special.photo-request'
  | 'special.photo-received'
  | 'special.farewell-no-photo'
  | 'special.envelope'
  | 'special.finale-music'

/** Exact reviewed asset key for each day 25 moment (no guessing, no fallback). */
export const SPECIAL_AUDIO_KEYS: Readonly<Record<SpecialAudioEvent, string>> = {
  'special.greeting': 'voice.trasto.day25.saludo',
  'special.photo-request': 'voice.trasto.day25.pedir-foto',
  'special.photo-received': 'voice.trasto.day25.foto-recibida',
  'special.farewell-no-photo': 'voice.trasto.day25.despedida-sin-foto',
  'special.envelope': 'effect.envelope',
  'special.finale-music': 'music.finale',
}

/**
 * Cross-surface background music approved by the owner.
 *
 * `calendar` covers the 24-door calendar, `mission` the normal missions,
 * `mystery` the mystery mission set and `celebration` the moment the child
 * reaches all 24 stars.
 */
export type MusicSurface = 'calendar' | 'mission' | 'mystery' | 'celebration'

/** Exact reviewed music key for each approved surface. */
export const MUSIC_SURFACE_KEYS: Readonly<Record<MusicSurface, string>> = {
  calendar: 'music.ambient',
  mission: 'music.mission',
  mystery: 'music.mystery',
  celebration: 'music.celebration',
}

/** Exact reviewed key for the welcome locution (39.706 s in the manifest). */
export const WELCOME_AUDIO_KEY = 'voice.trasto.welcome'

/**
 * Music surface for a mission. Days 1, 7 and 18 keep their existing audio
 * agreement: day 1 owns `music.dance`, day 7 is the karaoke (its own
 * instrumental and voices must stay isolated) and day 18 prohibits music
 * during the bell sequences. The mystery set follows the review music table.
 */
const MYSTERY_MUSIC_DAYS: ReadonlySet<number> = new Set([14, 20, 22, 24])
const MISSION_MUSIC_EXEMPT_DAYS: ReadonlySet<number> = new Set([1, 7, 18])

export function resolveMissionMusicSurface(day: number): MusicSurface | null {
  if (MISSION_MUSIC_EXEMPT_DAYS.has(day)) {
    return null
  }

  return MYSTERY_MUSIC_DAYS.has(day) ? 'mystery' : 'mission'
}

export interface LocalCueSelectionOptions {
  /** Rotates between available variants so reactions never pile up. */
  readonly variant?: number
  /** Day 24 gift variants need the real star count (review decision D10). */
  readonly stars?: number
  readonly total?: number
}

const SUFFIX_RULES: readonly (readonly [RegExp, AudioPackSlot])[] = [
  [/^welcome$/, 'welcome'],
  [/^introduccion$/, 'intro'],
  [/^superada$/, 'complete'],
  [/^arbol-completo$/, 'tree'],
  [/^regalo-encontrado(?:-completo)?$/, 'gift'],
  [/^acierto\d*$/, 'success'],
  [/^error\d*$/, 'error'],
  // In-game help (`ayuda`) is a different moment than the gift clue
  // (`buscar-regalo`/`pista`); keeping them apart avoids playing a location
  // clue when the child asks for a zone hint.
  [/^(?:ayuda|ayuda\d+)$/, 'help'],
  [/^(?:buscar-regalo|pista)$/, 'hint'],
  [/^(?:cuenta-atras|inicio|diez-segundos|mitad|tiempo)$/, 'timer'],
  [/^orden\d+$/, 'order'],
  [/^(?:ultima|ultima-pareja)$/, 'last'],
  [/^objeto$/, 'object'],
  [/^(?:establo-incompleto|obstaculo)$/, 'navigation'],
  [/^zanahoria\d+$/, 'collect'],
  [/^repetir$/, 'retry'],
  [/^estilo\d+$/, 'style'],
  [/^paso\d+$/, 'step'],
  [/^progreso\d+$/, 'progress'],
  [/^ronda\d+$/, 'round'],
  [/^turno$/, 'turn'],
  [/^memoria-ronda$/, 'round'],
  [/^memoria-turno$/, 'turn'],
  [/^(?:fase\d+|observar)$/, 'phase'],
  [/^(?:carta|dibujo|manualidad)$/, 'choice'],
  [/^conjuro$/, 'spell'],
  [/^despegue$/, 'launch'],
  [/^(?:inteligencia|magia|memoria)-inicio$/, 'crystal-start'],
  [/^(?:inteligencia|magia|memoria)-ok$/, 'crystal-ok'],
  [/^(?:inteligencia|magia|memoria)-error$/, 'crystal-error'],
  [/^inteligencia-valor$/, 'crystal-value'],
  [/^valor-correcto$/, 'success'],
  [/^valor-error$/, 'error'],
  [/^codigo-error$/, 'error'],
  [/^broma\d+$/, 'error'],
  [/^(?:despedida-sin-foto|foto-recibida|pedir-foto|saludo)$/, 'farewell'],
]

function roleFor(key: string): AudioPackRole | null {
  if (key.startsWith('voice.')) {
    return 'voice'
  }

  if (key.startsWith('music.')) {
    return 'music'
  }

  if (key.startsWith('effect.bell.')) {
    return 'bell'
  }

  if (key.startsWith('effect.')) {
    return 'effect'
  }

  return null
}

function suffixOf(key: string): string | null {
  const separator = key.lastIndexOf('.')
  return separator === -1 ? null : key.slice(separator + 1)
}

function dayOf(key: string): number | null {
  if (key.includes('.common.') || key === 'voice.trasto.welcome') {
    return key === 'voice.trasto.welcome' ? 0 : 99
  }

  const match = /\.day(\d{2})\./.exec(key)
  return match ? Number(match[1]) : null
}

function variantOf(suffix: string): number {
  const match = /(\d+)$/.exec(suffix)
  return match ? Number(match[1]) : 0
}

/**
 * Parses a reviewed `asset_key` into a stable, path-free identity. Unknown
 * shapes return `null` instead of guessing, so a future key is ignored until
 * the review document covers it.
 */
export function describeAudioKey(key: string): AudioPackIdentity | null {
  const role = roleFor(key)

  if (!role) {
    return null
  }

  if (role === 'music') {
    return { key, day: null, slot: 'music', role, variant: 0 }
  }

  if (role === 'effect' || role === 'bell') {
    return {
      key,
      day: null,
      slot: role === 'bell' ? 'bell' : 'effect',
      role,
      variant: variantOf(key),
    }
  }

  const suffix = suffixOf(key)

  if (!suffix) {
    return null
  }

  const day = dayOf(key)

  if (key === 'voice.trasto.welcome') {
    return { key, day: 0, slot: 'welcome', role, variant: 0 }
  }

  for (const [pattern, slot] of SUFFIX_RULES) {
    if (pattern.test(suffix)) {
      return { key, day, slot, role, variant: variantOf(suffix) }
    }
  }

  return null
}

export function isMappedAudioKey(key: string): boolean {
  return !(key in UNMAPPED_AUDIO_REASONS)
}

export function unmappedReasonFor(key: string): UnmappedAudioReason | null {
  return UNMAPPED_AUDIO_REASONS[key] ?? null
}

/**
 * Day 24 has two gift variants (review decision D10). The complete variant
 * plays only when the child already holds every star; otherwise the short
 * variant plays. Any other day returns `false`.
 */
export function prefersCompleteGiftVariant(
  day: number,
  options: LocalCueSelectionOptions,
): boolean {
  if (day !== 24) {
    return false
  }

  const stars = options.stars
  const total = options.total

  return (
    typeof stars === 'number' &&
    typeof total === 'number' &&
    total > 0 &&
    stars >= total
  )
}

interface KeyedAsset {
  readonly key: string
}

function keysForDaySlot(
  assets: readonly KeyedAsset[],
  day: number,
  slot: AudioPackSlot,
): string[] {
  return assets
    .filter((asset) => {
      const identity = describeAudioKey(asset.key)

      return (
        identity !== null &&
        identity.day === day &&
        identity.slot === slot &&
        isMappedAudioKey(asset.key)
      )
    })
    .map((asset) => asset.key)
    .sort()
}

function pickVariant(keys: readonly string[], variant: number): string | null {
  if (keys.length === 0) {
    return null
  }

  const index = ((variant % keys.length) + keys.length) % keys.length
  return keys[index] ?? null
}

function pickGiftKey(
  assets: readonly KeyedAsset[],
  day: number,
  options: LocalCueSelectionOptions,
): string | null {
  const keys = keysForDaySlot(assets, day, 'gift')

  if (keys.length === 0) {
    return null
  }

  const complete = keys.find((key) => key.endsWith('-completo'))
  const short = keys.find((key) => !key.endsWith('-completo'))

  if (day === 24 && complete && short) {
    return prefersCompleteGiftVariant(day, options) ? complete : short
  }

  return pickVariant(keys, options.variant ?? 0)
}

/**
 * Resolves any mapped slot for a day (mechanics, timers, crystal steps). Used
 * by game-level hooks that follow the review document's candidate event.
 */
export function resolveSlotCueKey(
  assets: readonly KeyedAsset[],
  day: number,
  slot: AudioPackSlot,
  variant = 0,
): string | null {
  return pickVariant(keysForDaySlot(assets, day, slot), variant)
}

/**
 * Resolves the reviewed cue for a semantic voice event.
 *
 * Specific mission locutions always win over the cross-cutting common set
 * (review decision D9). `success`, `error`, `mission.hint` and `gift.found`
 * fall back to day 99 only when the day has no mapped cue, so a common
 * reaction never replaces a compatible day-specific line.
 */
export function resolveMissionCueKey(
  assets: readonly KeyedAsset[],
  event: MissionAudioEvent,
  day: number,
  options: LocalCueSelectionOptions = {},
): string | null {
  const variant = options.variant ?? 0

  switch (event) {
    case 'mission.intro':
      return pickVariant(keysForDaySlot(assets, day, 'intro'), 0)

    case 'mission.complete':
      return pickVariant(keysForDaySlot(assets, day, 'complete'), 0)

    case 'mission.success': {
      const specific = pickVariant(keysForDaySlot(assets, day, 'success'), variant)

      // Common reactions are a fallback only: a matching day-specific cue
      // always wins, and the queue still avoids stacking them.
      return specific ?? pickVariant(keysForDaySlot(assets, 99, 'success'), variant)
    }

    case 'mission.error': {
      const specific = pickVariant(keysForDaySlot(assets, day, 'error'), variant)

      return specific ?? pickVariant(keysForDaySlot(assets, 99, 'error'), variant)
    }

    case 'mission.hint': {
      const specific = pickVariant(keysForDaySlot(assets, day, 'hint'), variant)

      if (specific) {
        return specific
      }

      // Common hints (`buscar-regalo`, `pista`) only answer a missing day cue.
      return pickVariant(keysForDaySlot(assets, 99, 'hint'), variant)
    }

    case 'mission.help':
      // Game help is day-specific and never borrows the gift clue. A day that
      // has no mapped `ayuda` stays silent instead of revealing a location.
      return pickVariant(keysForDaySlot(assets, day, 'help'), variant)

    case 'gift.found': {
      const specific = pickGiftKey(assets, day, options)

      if (specific) {
        return specific
      }

      return pickVariant(keysForDaySlot(assets, 99, 'gift'), variant)
    }
  }
}

/**
 * Resolves one exact day 25 reviewed cue. There is no common fallback and no
 * synthesized substitute: a missing key returns `null` so the special stays
 * silent instead of inventing an event. Production never calls this resolver
 * because the local runtime is compile-time absent there.
 */
export function resolveSpecialCueKey(
  assets: readonly KeyedAsset[],
  event: SpecialAudioEvent,
): string | null {
  const key = SPECIAL_AUDIO_KEYS[event]

  if (!isMappedAudioKey(key)) {
    return null
  }

  return assets.some((asset) => asset.key === key) ? key : null
}

/** Resolves the approved welcome locution, or `null` when it is absent. */
export function resolveWelcomeCueKey(
  assets: readonly KeyedAsset[],
): string | null {
  if (!isMappedAudioKey(WELCOME_AUDIO_KEY)) {
    return null
  }

  return assets.some((asset) => asset.key === WELCOME_AUDIO_KEY)
    ? WELCOME_AUDIO_KEY
    : null
}

/** Resolves the approved background music for a surface, or `null`. */
export function resolveMusicCueKey(
  assets: readonly KeyedAsset[],
  surface: MusicSurface,
): string | null {
  const key = MUSIC_SURFACE_KEYS[surface]

  if (!isMappedAudioKey(key)) {
    return null
  }

  return assets.some((asset) => asset.key === key) ? key : null
}
