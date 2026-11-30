import type { AlbumSaveOutcome, SaveRecordingToAlbumInput } from '../domain/album'
import type { AudioPreferences } from '../domain/audioPreferences'
import type { MissionDefinition } from '../domain/types'
import { MISSION_GAMES } from './missionGames'

interface MissionGameSlotProps {
  mission: MissionDefinition
  /** Local parental switch; games must not request media when false. */
  cameraEnabled: boolean
  audioPreferences: AudioPreferences
  /** Opens the existing hint and gift/star flow once the game succeeds. */
  onComplete: () => boolean | void
  onSaveRecording?: (
    input: SaveRecordingToAlbumInput,
  ) => Promise<AlbumSaveOutcome>
}

export function MissionGameSlot({
  mission,
  cameraEnabled,
  audioPreferences,
  onComplete,
  onSaveRecording,
}: MissionGameSlotProps) {
  const Game = MISSION_GAMES[mission.kind]

  if (Game) {
    return (
      <Game
        mission={mission}
        cameraEnabled={cameraEnabled}
        audioPreferences={audioPreferences}
        onComplete={onComplete}
        onSaveRecording={onSaveRecording}
      />
    )
  }

  return (
    <div className="notice notice--warning" role="alert">
      <p>
        <strong>Esta misión figura como disponible, pero su juego no está registrado.</strong>
      </p>
      <p>
        Es un error de configuración interna. No se simula ningún progreso para no
        inventar un resultado.
      </p>
    </div>
  )
}
