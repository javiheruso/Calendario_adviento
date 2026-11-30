/**
 * Semantic audio events for moments the app already models.
 *
 * Components ask for an event, not a cue id, so an authorized recording can
 * later replace its catalog entry and this mapping without touching the UI.
 * Only moments already backed by code or the current specification are listed;
 * the review document keeps every unmapped asset out of this contract.
 */
import type { AudioChannel, AudioId } from './audioCatalog'

export type AudioEventDelivery = 'effect' | 'voice' | 'music'

export interface AudioEventDefinition {
  readonly cue: AudioId
  readonly channel: AudioChannel
  readonly delivery: AudioEventDelivery
}

export const AUDIO_EVENTS = {
  /** Mission success click. It runs after the progress transition succeeds. */
  'mission.complete': {
    cue: 'effect.success',
    channel: 'effects',
    delivery: 'effect',
  },
  /** Star confirmation. It runs only after the star is persisted. */
  'gift.confirmed': {
    cue: 'effect.celebration',
    channel: 'effects',
    delivery: 'effect',
  },
  /** Parental "Probar sonido" control. */
  'audio.test': {
    cue: 'effect.success',
    channel: 'effects',
    delivery: 'effect',
  },
} as const satisfies Record<string, AudioEventDefinition>

export type AudioEventId = keyof typeof AUDIO_EVENTS

export function getAudioEvent<K extends AudioEventId>(id: K): (typeof AUDIO_EVENTS)[K] {
  return AUDIO_EVENTS[id]
}

export function isAudioEventId(value: string): value is AudioEventId {
  return value in AUDIO_EVENTS
}
