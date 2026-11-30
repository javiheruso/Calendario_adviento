import type { MissionDay } from '../domain/types'

/** Stable scope name shared by the mission wrapper and the intro gate. */
export function missionAudioScope(day: MissionDay): string {
  return `mission:${day}`
}
