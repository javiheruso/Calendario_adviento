/**
 * App-facing final audio bridge.
 *
 * Components ask this module for a semantic moment; it resolves the published
 * final MP3 and, only when a catalog key is missing, keeps the previous
 * synthesized cue. Playback is always fire-and-forget, so a failed download
 * never blocks a mission and the game stays playable in silence.
 */
import { audioManager, type RecordingMix, type RecordingMixOptions } from './audioManager'
import {
  resolveMissionMusicSurface,
  type MissionAudioEvent,
  type LocalCueSelectionOptions,
  type AudioPackSlot,
  type SpecialAudioEvent,
} from '../domain/audioPackBoundary'
import { audioPackRuntime } from './audioPackRuntime'

const BELL_KEYS = [
  'effect.bell.do',
  'effect.bell.re',
  'effect.bell.mi',
  'effect.bell.fa',
] as const

const SYNTH_BELLS = [
  'effect.bell.do',
  'effect.bell.re',
  'effect.bell.mi',
  'effect.bell.fa',
] as const

function playEvent(
  event: MissionAudioEvent,
  day: number,
  options: LocalCueSelectionOptions = {},
  scope?: string,
): boolean {
  return audioPackRuntime.playEvent(event, day, options, scope)
}

/**
 * Mission intro. No synthesized fallback exists for spoken narration.
 *
 * The optional scope lets the mission panel start the intro before the scope
 * effect runs, so leaving the mission always releases a pending intro. The
 * return value tells the caller whether a published intro cue exists.
 */
export function playMissionIntro(day: number, scope?: string): boolean {
  return playEvent('mission.intro', day, {}, scope)
}

/** Gift-clue locution, specific to the day and falling back to the common cue. */
export function playMissionHint(day: number): void {
  playEvent('mission.hint', day)
}

/**
 * In-game help locution (zone hint, model view). It never borrows the gift
 * clue, so asking for help cannot reveal a hiding place.
 */
export function playMissionHelp(day: number): void {
  playEvent('mission.help', day)
}

/** Round feedback for game hooks. No synthesized fallback for voice. */
export function playMissionReaction(
  day: number,
  kind: 'success' | 'error',
): void {
  playEvent(kind === 'success' ? 'mission.success' : 'mission.error', day)
}

/**
 * Trasto's welcome locution. It only starts after an explicit user gesture and
 * keeps the same message visible on screen.
 */
export function playWelcomeNarration(): void {
  audioPackRuntime.playWelcome()
}

/**
 * Mission completion: the specific `superada` locution plus the success
 * effect. If the final cue is absent it keeps the synthesized success chime.
 */
export function playMissionComplete(day: number): void {
  const handled = playEvent('mission.complete', day)

  if (handled) {
    audioPackRuntime.playAsset('effect.success')
    return
  }

  audioManager.playEvent('mission.complete')
}

/**
 * Gift confirmation: the day-specific gift narration (day 24 uses the real
 * star count) plus the celebration effect. If the final cue is absent the
 * synthesized celebration plays instead.
 */
export function playGiftConfirmed(
  day: number,
  stars: number,
  total: number,
): void {
  const handled = playEvent('gift.found', day, { stars, total })

  if (handled) {
    audioPackRuntime.playAsset('effect.celebration')
  } else {
    audioManager.playEvent('gift.confirmed')
  }

  // The approved fanfare belongs to the moment the child reaches all 24
  // stars, whichever mission happened to be the last one.
  if (total > 0 && stars >= total) {
    playCelebrationMusic()
  }
}

/** Opening a door. Falls back to the existing interface tap. */
export function playDoor(): void {
  if (!audioPackRuntime.playAsset('effect.door')) {
    audioManager.playEffect('effect.ui.tap')
  }
}

/**
 * Bell note for days 18 and 24. The final MP3 wins; a synthesized bell is the
 * safe fallback if that key ever disappears from the published catalog.
 */
export function playBell(note: number): void {
  const index = Math.min(BELL_KEYS.length - 1, Math.max(0, Math.trunc(note)))

  if (!audioPackRuntime.playAsset(BELL_KEYS[index]!)) {
    audioManager.playEffect(SYNTH_BELLS[index]!)
  }
}

/** Dance music for day 1. */
export function playDanceMusic(): void {
  audioPackRuntime.playAsset('music.dance')
}

/**
 * Calendar background music. The final `music.ambient` cue wins; if absent the
 * synthesized ambient pattern keeps the surface covered.
 */
export function playCalendarMusic(): void {
  if (!audioPackRuntime.playMusicSurface('calendar')) {
    audioManager.playMusic('music.ambient')
  }
}

/**
 * Mission background music. Days 1 (dance) and 18 (bell sequences) keep their
 * existing audio agreement and start no extra cue.
 */
export function playMissionMusic(day: number): void {
  const surface = resolveMissionMusicSurface(day)

  if (!surface) {
    return
  }

  audioPackRuntime.playMusicSurface(surface)
}

/** Fanfare for the approved all-24-stars celebration. */
export function playCelebrationMusic(): void {
  if (!audioPackRuntime.playMusicSurface('celebration')) {
    audioManager.playMusic('music.celebration')
  }
}

/** Day 25 reviewed cue. The special stays playable if the file fails. */
export function playSpecialEvent(event: SpecialAudioEvent): void {
  audioPackRuntime.playSpecial(event)
}

/** Plays one published asset by `asset_key` (game-level cue hooks). */
export function playAudioAsset(key: string): void {
  audioPackRuntime.playAsset(key)
}

/**
 * Plays a mapped mechanic/timer/step cue for a day. Games call this only when
 * the review document models the step; an absent or unmapped slot is a no-op.
 */
export function playMissionSlot(
  day: number,
  slot: AudioPackSlot,
  variant = 0,
): void {
  audioPackRuntime.playSlot(day, slot, variant)
}

/**
 * Builds the optional day 1 recording mix: microphone + live music + live
 * voice. Returns `null` when Web Audio is not available, so the caller can
 * fall back to the microphone-only stream.
 */
export function createRecordingMix(
  microphoneStream: MediaStream | null,
  options: RecordingMixOptions,
): RecordingMix | null {
  return audioManager.createRecordingMix(microphoneStream, options)
}

/** Stops only the music cue (the dance track after the choreography ends). */
export function stopMusic(): void {
  audioManager.stopMusic()
}

/**
 * Silences the music channel without losing the track position. Day 1 uses it
 * for the statue pause so the approved cues stay aligned with the track.
 */
export function pauseMusic(): void {
  audioManager.pauseMusic()
}

/** Restores the music channel after `pauseMusic`. */
export function resumeMusic(): void {
  audioManager.resumeMusic()
}

/** Fires when the active and queued locutions have both ended. */
export function onVoiceIdle(listener: () => void): () => void {
  return audioManager.onVoiceIdle(listener)
}

/** Milliseconds covered by the active and queued declared locutions. */
export function voiceBusyMs(): number {
  return audioManager.voiceBusyMs()
}

/** True while a locution is active or queued. */
export function hasVoice(): boolean {
  return audioManager.hasVoice()
}

/** Fires when an audible voice source starts or ends. */
export function onVoiceActivity(
  listener: (active: boolean) => void,
): () => void {
  return audioManager.onVoiceActivity(listener)
}

/** Stops the active and queued locutions without touching music or effects. */
export function stopMissionVoice(): void {
  audioManager.stopVoice()
}
