/**
 * Published final audio pack runtime.
 *
 * Every approved cue resolves against the committed 236-asset catalog, whose
 * paths are `public/`-relative and therefore follow Vite's Pages base path.
 * The runtime has no network bootstrap and never reads a ZIP: the catalog is
 * static data and each MP3 is fetched only when its cue plays.
 */
import {
  describeAudioKey,
  resolveMissionCueKey,
  resolveMusicCueKey,
  resolveSlotCueKey,
  resolveSpecialCueKey,
  resolveWelcomeCueKey,
  type AudioPackRole,
  type AudioPackSlot,
  type LocalCueSelectionOptions,
  type MissionAudioEvent,
  type MusicSurface,
  type SpecialAudioEvent,
} from '../domain/audioPackBoundary'
import {
  PUBLISHED_AUDIO_ASSETS,
  type PublishedAudioAsset,
} from '../domain/publishedAudioAssets'
import type { AudioChannel, FileAudioEntry } from '../domain/audioCatalog'
import { audioManager } from './audioManager'

export interface AudioPackAsset {
  readonly key: string
  readonly path: string
  readonly durationMs: number
  readonly category: PublishedAudioAsset['category']
}

const assets: readonly AudioPackAsset[] = PUBLISHED_AUDIO_ASSETS.map((asset) => ({
  key: asset.key,
  path: asset.src,
  durationMs: asset.durationSeconds * 1000,
  category: asset.category,
}))

const byKey = new Map(assets.map((asset) => [asset.key, asset]))

function channelFor(role: AudioPackRole): AudioChannel {
  if (role === 'music') {
    return 'music'
  }

  if (role === 'voice') {
    return 'voice'
  }

  return 'effects'
}

function entryFor(asset: AudioPackAsset): FileAudioEntry | null {
  const identity = describeAudioKey(asset.key)

  if (!identity) {
    return null
  }

  return {
    kind: 'file',
    channel: channelFor(identity.role),
    provisional: false,
    label: `Audio final: ${asset.key}`,
    src: asset.path,
    durationSeconds:
      asset.durationMs > 0 ? asset.durationMs / 1000 : undefined,
  }
}

function playKey(key: string, scope?: string): boolean {
  const asset = byKey.get(key)

  if (!asset) {
    return false
  }

  const identity = describeAudioKey(asset.key)
  const entry = entryFor(asset)

  if (!identity || !entry) {
    return false
  }

  const options = scope ? { scope } : undefined

  if (identity.role === 'voice') {
    audioManager.playFileVoice(entry, options)
  } else if (identity.role === 'music') {
    audioManager.playFileMusic(entry, options)
  } else {
    audioManager.playFileEffect(entry, options)
  }

  return true
}

const rotations = new Map<string, number>()

export const audioPackRuntime = {
  playEvent(
    event: MissionAudioEvent,
    day: number,
    options: LocalCueSelectionOptions = {},
    scope?: string,
  ): boolean {
    const rotationKey = `${event}:${day}`
    const variant = rotations.get(rotationKey) ?? 0
    const key = resolveMissionCueKey(assets, event, day, { ...options, variant })

    if (!key) {
      return false
    }

    if (
      event === 'mission.success' ||
      event === 'mission.error' ||
      event === 'mission.hint' ||
      event === 'mission.help'
    ) {
      rotations.set(rotationKey, variant + 1)
    }

    return playKey(key, scope)
  },

  playAsset(key: string): boolean {
    return playKey(key)
  },

  playSlot(day: number, slot: AudioPackSlot, variant = 0): boolean {
    const key = resolveSlotCueKey(assets, day, slot, variant)

    return key ? playKey(key) : false
  },

  playSpecial(event: SpecialAudioEvent): boolean {
    const key = resolveSpecialCueKey(assets, event)

    return key ? playKey(key) : false
  },

  playWelcome(): boolean {
    const key = resolveWelcomeCueKey(assets)

    return key ? playKey(key) : false
  },

  playMusicSurface(surface: MusicSurface): boolean {
    const key = resolveMusicCueKey(assets, surface)

    return key ? playKey(key) : false
  },

  stop(): void {
    audioManager.stopVoice()
  },
}
