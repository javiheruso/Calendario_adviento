import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
} from 'react'
import type { AlbumMediaMetadata } from '../../domain/album'
import {
  createRecordingMix,
  pauseMusic,
  playDanceMusic,
  playMissionSlot,
  resumeMusic,
  stopMusic,
} from '../../audio/audioPackBridge'
import type { RecordingMix } from '../../audio/audioManager'
import { getAsset, type AssetId } from '../../domain/assets'
import {
  cameraConstraints,
  streamFacingMode,
  type CameraFacing,
} from '../../domain/camera'
import {
  DANCE_RECORDING_LIMITER,
  resolveDanceRecordingMix,
} from '../../domain/games/danceRecording'
import { MissionCompletionAction } from '../MissionCompletionAction'
import { useMissionCompletion } from '../useMissionCompletion'
import {
  DANCE_CUES,
  DANCE_MUSIC_END_SECONDS,
  DANCE_TOTAL_SECONDS,
  advanceDance,
  createDanceState,
  danceSnapshot,
  isDanceComplete,
  restartDance,
  startDance,
  type DanceMove,
  type DancePhase,
} from '../../domain/games/dance'
import {
  recorderExtension,
  resolveRecordingCapability,
  selectRecorderMimeType,
} from '../../domain/games/karaokeRecording'
import { RECORDING_TIMESLICE_MS } from '../../domain/recording'
import { AssetGlyph } from '../AssetGlyph'
import { albumErrorMessage } from '../albumMessages'
import { CountdownAnnouncer } from '../CountdownAnnouncer'
import type { MissionGameProps } from './types'

const MOVE_ASSETS: Readonly<Record<DanceMove, AssetId>> = {
  jump: 'game.dance.jump',
  turn: 'game.dance.turn',
  crouch: 'game.dance.crouch',
  clap: 'game.dance.clap',
  wiggle: 'game.dance.wiggle',
  statue: 'game.dance.statue',
  pose: 'game.dance.pose',
}

const TICK_SECONDS = 0.2
const TICK_MS = TICK_SECONDS * 1000
const DANCE_ANNOUNCEMENT_MILESTONES = [30, 10] as const

type CameraState = 'idle' | 'preparing' | 'ready' | 'error'
type RecorderState = 'idle' | 'recording' | 'ready' | 'error'
type SaveState = 'idle' | 'saving' | 'saved' | 'error'

function stopTracks(stream: MediaStream | null): void {
  if (!stream) {
    return
  }

  for (const track of stream.getTracks()) {
    track.stop()
  }
}

function isPermissionDenied(error: unknown): boolean {
  return (
    error instanceof DOMException &&
    (error.name === 'NotAllowedError' || error.name === 'SecurityError')
  )
}

function mediaRecorderSupports(mimeType: string): boolean {
  return (
    typeof MediaRecorder !== 'undefined' &&
    typeof MediaRecorder.isTypeSupported === 'function' &&
    MediaRecorder.isTypeSupported(mimeType)
  )
}

function nextCueAfter(musicSeconds: number) {
  return DANCE_CUES.find((cue) => cue.atSeconds > musicSeconds) ?? null
}

/**
 * Day 1: follow the approved one-minute choreography with the definitive
 * countdown locution, the statue pause and a celebratory ending.
 *
 * Music starts only after the visual countdown, the statue cue silences the
 * track without losing its position, and recording stays optional. The child
 * can restart or repeat the dance at any time and the mission never depends on
 * camera, microphone or audio succeeding.
 */
export function DanceGame({
  mission,
  cameraEnabled = true,
  onComplete,
  onSaveRecording,
}: MissionGameProps) {
  const [state, setState] = useState(createDanceState)
  const [wantRecording, setWantRecording] = useState(false)
  // The child usually dances in front of the phone, so the rear camera is the
  // intended default. A missing rear camera falls back safely via `ideal`.
  const [facing, setFacing] = useState<CameraFacing>('environment')
  const [previewStream, setPreviewStream] = useState<MediaStream | null>(null)
  const [cameraState, setCameraState] = useState<CameraState>('idle')
  const [cameraNotice, setCameraNotice] = useState<string | null>(null)
  const [recorderState, setRecorderState] = useState<RecorderState>('idle')
  const [recordingNotice, setRecordingNotice] = useState<string | null>(null)
  const [recordingUrl, setRecordingUrl] = useState<string | null>(null)
  const [recordingBlob, setRecordingBlob] = useState<Blob | null>(null)
  const [recordingType, setRecordingType] = useState<string | null>(null)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedMedia, setSavedMedia] = useState<AlbumMediaMetadata | null>(null)

  const snapshot = danceSnapshot(state)
  const complete = isDanceComplete(state)
  // A requested clip must finish before the automatic return; an existing clip
  // keeps the explicit family action (preview, save, download) available.
  const awaitingRecording =
    wantRecording && !recordingUrl && recorderState === 'recording'
  const completion = useMissionCompletion(complete, onComplete, {
    enabled: !awaitingRecording && !recordingUrl,
  })
  const activeCue = snapshot.activeCue
  const nextCue = nextCueAfter(snapshot.musicSeconds)

  const mountedRef = useRef(true)
  const cameraRequestRef = useRef(0)
  const recordingSessionRef = useRef(0)
  const streamRef = useRef<MediaStream | null>(null)
  const previewVideoRef = useRef<HTMLVideoElement | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const recordingMixRef = useRef<RecordingMix | null>(null)
  const recordingUrlRef = useRef<string | null>(null)
  const stateRef = useRef(state)
  const completeRef = useRef(complete)
  const cameraEnabledRef = useRef(cameraEnabled)
  const wantRecordingRef = useRef(wantRecording)
  // Tracks the last committed phase so the countdown locution and the music
  // start/stop exactly once per transition, including restart and repeat.
  const previousPhaseRef = useRef<DancePhase>('ready')

  const capability = resolveRecordingCapability(
    typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia),
    typeof MediaRecorder !== 'undefined',
  )
  const downloadExtension = recorderExtension(recordingType)
  const danceActive = state.started && !complete
  const recordingControlsLocked = danceActive || recorderState === 'recording'

  useLayoutEffect(() => {
    stateRef.current = state
    completeRef.current = complete
    cameraEnabledRef.current = cameraEnabled
    wantRecordingRef.current = wantRecording
  }, [state, complete, cameraEnabled, wantRecording])

  // Each approved choreography step has a reviewed `ordenNN` locution. The
  // visual cue and the voice are index-aligned by the review document.
  useEffect(() => {
    if (!activeCue) {
      return
    }

    const index = DANCE_CUES.findIndex((cue) => cue.id === activeCue.id)

    if (index >= 0) {
      playMissionSlot(mission.day, 'order', index)
    }
  }, [activeCue, mission.day])

  /**
   * Plays the definitive countdown locution as soon as the countdown starts and
   * starts the music only once the countdown has ended. The 5.84 s locution runs
   * slightly into the ducked music; it is never truncated.
   */
  useEffect(() => {
    const phase = snapshot.phase
    const previous = previousPhaseRef.current
    previousPhaseRef.current = phase

    if (phase === previous) {
      return
    }

    if (phase === 'countdown') {
      stopMusic()
      playMissionSlot(mission.day, 'timer', 0)
      return
    }

    if (phase === 'dancing') {
      playDanceMusic()
      return
    }

    if (phase === 'celebrating' || phase === 'complete') {
      stopMusic()
    }
  }, [snapshot.phase, mission.day])

  // The approved statue cue owns the 32→36 musical pause. The channel is gated
  // rather than stopped, so the track keeps its position for the later cues.
  useEffect(() => {
    if (!state.started || complete) {
      return
    }

    if (snapshot.statue) {
      pauseMusic()
    } else {
      resumeMusic()
    }
  }, [state.started, complete, snapshot.statue])

  useEffect(() => {
    if (!state.started || complete) {
      return
    }

    const timer = window.setInterval(() => {
      setState((current) => advanceDance(current, TICK_SECONDS))
    }, TICK_MS)

    return () => window.clearInterval(timer)
  }, [state.started, complete])

  useEffect(() => {
    const video = previewVideoRef.current

    if (!video) {
      return
    }

    video.srcObject = previewStream

    return () => {
      video.srcObject = null
    }
  }, [previewStream])

  const releaseRecordingMix = useCallback(() => {
    const mix = recordingMixRef.current
    recordingMixRef.current = null
    mix?.stop()
  }, [])

  const stopActiveRecorder = useCallback(() => {
    const recorder = recorderRef.current
    recorderRef.current = null

    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop()
      } catch {
        // Leaving the mission or resetting: the mix cleanup below is enough.
        releaseRecordingMix()
      }
      return
    }

    // No active recorder will emit `stop`, so release the mix right away.
    releaseRecordingMix()
  }, [releaseRecordingMix])

  const releasePreview = useCallback(() => {
    cameraRequestRef.current += 1
    stopTracks(streamRef.current)
    streamRef.current = null
    setPreviewStream(null)
  }, [])

  const clearRecordingResult = useCallback(() => {
    recordingSessionRef.current += 1

    if (recordingUrlRef.current) {
      URL.revokeObjectURL(recordingUrlRef.current)
      recordingUrlRef.current = null
    }

    setRecordingUrl(null)
    setRecordingBlob(null)
    setRecordingType(null)
    setRecordingNotice(null)
    setRecorderState('idle')
    setSaveState('idle')
    setSaveError(null)
    setSavedMedia(null)
  }, [])

  // Stop camera, microphone, recorder and music when the mission view unmounts.
  useEffect(() => {
    mountedRef.current = true

    return () => {
      mountedRef.current = false
      cameraRequestRef.current += 1
      recordingSessionRef.current += 1
      stopActiveRecorder()
      // `onstop` ignores late events after unmount, so the mix is released here.
      releaseRecordingMix()
      stopTracks(streamRef.current)
      streamRef.current = null

      if (recordingUrlRef.current) {
        URL.revokeObjectURL(recordingUrlRef.current)
        recordingUrlRef.current = null
      }

      stopMusic()
    }
  }, [releaseRecordingMix, stopActiveRecorder])

  // The dance end closes the recorder and releases the camera even before the
  // child taps "Continuar". A failed close never blocks mission completion.
  useEffect(() => {
    if (!complete) {
      return
    }

    cameraRequestRef.current += 1
    stopActiveRecorder()
    stopTracks(streamRef.current)
    streamRef.current = null
  }, [complete, stopActiveRecorder])

  async function prepareCamera(nextFacing: CameraFacing) {
    if (!cameraEnabledRef.current) {
      return
    }

    const hasUserMedia =
      typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)

    if (!hasUserMedia || typeof MediaRecorder === 'undefined') {
      setCameraState('error')
      setCameraNotice(
        'Este navegador no ofrece cámara y grabación. Puedes bailar y completar la misión sin grabar.',
      )
      return
    }

    releasePreview()
    const requestId = cameraRequestRef.current
    const opposite: CameraFacing = nextFacing === 'user' ? 'environment' : 'user'
    const requestedLabel = nextFacing === 'user' ? 'frontal' : 'trasera'
    const oppositeLabel = opposite === 'user' ? 'frontal' : 'trasera'

    setCameraNotice(null)
    setCameraState('preparing')

    // Prefer the requested camera with sound. A missing or busy microphone
    // should not also cost the image, and a one-camera device should still
    // record with whichever camera it exposes.
    const attempts: ReadonlyArray<{
      facing: CameraFacing
      withAudio: boolean
      fallback: boolean
    }> = [
      { facing: nextFacing, withAudio: true, fallback: false },
      { facing: nextFacing, withAudio: false, fallback: false },
      { facing: opposite, withAudio: true, fallback: true },
      { facing: opposite, withAudio: false, fallback: true },
    ]

    let permissionDenied = false

    for (const attempt of attempts) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia(
          cameraConstraints(attempt.facing, attempt.withAudio),
        )

        if (
          !mountedRef.current ||
          !cameraEnabledRef.current ||
          completeRef.current ||
          requestId !== cameraRequestRef.current
        ) {
          stopTracks(stream)
          return
        }

        streamRef.current = stream
        setPreviewStream(stream)
        setCameraState('ready')

        // `ideal` lets a one-camera device fall back silently. Reflect what the
        // browser actually selected so the selector never promises a dead side.
        const actualFacing = streamFacingMode(stream)

        if (actualFacing && actualFacing !== nextFacing) {
          setFacing(actualFacing)
        }

        if (!attempt.withAudio) {
          setCameraNotice(
            'No se pudo abrir el micrófono: no se grabará tu voz. Con la mezcla de audio disponible, el vídeo sí incluirá la canción y la voz de Trasto; si el navegador no puede mezclar, quedará solo la imagen. La misión sigue igual.',
          )
        } else if (attempt.fallback) {
          setCameraNotice(
            `Este dispositivo no ofrece la cámara ${requestedLabel}; se está usando la ${oppositeLabel}. Puedes cambiar de cámara antes de grabar.`,
          )
        }

        if (stateRef.current.started && wantRecordingRef.current && !recorderRef.current) {
          void startRecording()
        }

        return
      } catch (error) {
        if (isPermissionDenied(error)) {
          permissionDenied = true
          break
        }
      }
    }

    if (
      !mountedRef.current ||
      !cameraEnabledRef.current ||
      completeRef.current ||
      requestId !== cameraRequestRef.current
    ) {
      return
    }

    setCameraState('error')
    setCameraNotice(
      permissionDenied
        ? 'No hay permiso para usar la cámara o el micrófono. Puedes bailar y completar la misión sin grabar.'
        : 'No se pudo abrir la cámara. Puedes bailar y completar la misión sin grabar.',
    )
  }

  async function startRecording() {
    const media = streamRef.current

    if (!media) {
      setRecorderState('error')
      setRecordingNotice(
        'No hay cámara preparada, así que el baile empieza sin grabar. La misión sigue disponible.',
      )
      return
    }

    const requestId = cameraRequestRef.current
    const hasMicrophone = media.getAudioTracks().length > 0
    let recordingStream = media

    // Blend the live music and Trasto's voice with the microphone so the saved
    // clip does not depend on the speaker volume captured by the microphone.
    // Without Web Audio the previous microphone-only stream is still recorded.
    releaseRecordingMix()

    const levels = resolveDanceRecordingMix(hasMicrophone)
    const mix = createRecordingMix(media, {
      microphoneGain: levels.microphone,
      musicGain: levels.music,
      voiceGain: levels.voice,
      limiter: DANCE_RECORDING_LIMITER,
    })

    if (mix) {
      recordingMixRef.current = mix
      const running = await mix.ensureRunning()

      // Revalidate after the await: the session may have left, completed,
      // unchecked recording or replaced the camera stream in the meantime.
      if (
        !mountedRef.current ||
        completeRef.current ||
        !wantRecordingRef.current ||
        requestId !== cameraRequestRef.current ||
        streamRef.current !== media ||
        recorderRef.current
      ) {
        releaseRecordingMix()
        return
      }

      if (running) {
        recordingStream = new MediaStream([
          ...media.getVideoTracks(),
          ...mix.stream.getAudioTracks(),
        ])
      } else {
        // The context could not be activated (for example a slow permission
        // continuation without a gesture). Start no recorder against a
        // suspended mix: keep the safe microphone-only fallback instead.
        releaseRecordingMix()

        if (hasMicrophone) {
          setCameraNotice(
            'No se pudo activar la mezcla de audio: se grabará el micrófono directo. El baile sigue igual.',
          )
        }
      }
    } else if (hasMicrophone) {
      setCameraNotice(
        'No se pudo preparar la mezcla de audio: se grabará el micrófono directo. El baile sigue igual.',
      )
    }

    if (!mountedRef.current) {
      releaseRecordingMix()
      return
    }

    // Do not force a container without an audio codec when the stream has an
    // audio track; in that case `null` lets the browser pick its own default.
    const hasAudio = recordingStream.getAudioTracks().length > 0
    const mimeType = selectRecorderMimeType(mediaRecorderSupports, hasAudio)

    try {
      const recorder = mimeType
        ? new MediaRecorder(recordingStream, { mimeType })
        : new MediaRecorder(recordingStream)
      const sessionId = recordingSessionRef.current + 1
      recordingSessionRef.current = sessionId
      const chunks: Blob[] = []

      recorder.ondataavailable = (event: BlobEvent) => {
        if (sessionId === recordingSessionRef.current && event.data.size > 0) {
          chunks.push(event.data)
        }
      }

      recorder.onerror = () => {
        if (sessionId !== recordingSessionRef.current || !mountedRef.current) {
          return
        }

        recordingSessionRef.current += 1
        stopActiveRecorder()
        // The session id changed, so `onstop` ignores its cleanup callback.
        releaseRecordingMix()
        setRecorderState('error')
        setRecordingNotice(
          'La grabación se ha detenido por un error. Puedes seguir bailando y completar la misión sin grabar.',
        )
      }

      recorder.onstop = () => {
        if (sessionId !== recordingSessionRef.current || !mountedRef.current) {
          return
        }

        try {
          const type = recorder.mimeType || mimeType || ''
          const blob = new Blob(chunks, type ? { type } : undefined)

          if (blob.size === 0) {
            setRecorderState('error')
            setRecordingNotice(
              'La grabación terminó sin datos. No se ha creado ningún vídeo; la misión sigue completada.',
            )
            return
          }

          const url = URL.createObjectURL(blob)

          if (recordingUrlRef.current) {
            URL.revokeObjectURL(recordingUrlRef.current)
          }

          recordingUrlRef.current = url
          setRecordingUrl(url)
          setRecordingBlob(blob)
          setRecordingType(type || null)
          setRecorderState('ready')
          setRecordingNotice(null)
        } finally {
          releaseRecordingMix()
        }
      }

      recorder.start(RECORDING_TIMESLICE_MS)
      recorderRef.current = recorder
      setRecorderState('recording')
      setRecordingNotice(null)
    } catch {
      releaseRecordingMix()
      setRecorderState('error')
      setRecordingNotice(
        'Este navegador no ha podido iniciar la grabación. Puedes bailar y completar la misión sin grabar.',
      )
    }
  }

  function beginDance() {
    if (cameraEnabled && wantRecording && streamRef.current && !recorderRef.current) {
      void startRecording()
    }

    // Keep the refs honest before the commit: a pending getUserMedia may resolve
    // before React runs the layout effect and must still see the started run.
    stateRef.current = startDance(stateRef.current)
    setState((current) => startDance(current))
  }

  function restart() {
    recordingSessionRef.current += 1
    stopActiveRecorder()
    // A new session id makes the recorder's `onstop` skip its cleanup.
    releaseRecordingMix()
    clearRecordingResult()
    releasePreview()
    setCameraState('idle')
    setCameraNotice(null)

    const next = restartDance()
    stateRef.current = next
    completeRef.current = false
    setState(next)

    if (cameraEnabled && wantRecording) {
      void prepareCamera(facing)
    }
  }

  function handleRecordingToggle(event: ChangeEvent<HTMLInputElement>) {
    const enabled = event.target.checked

    if (!cameraEnabled || recordingControlsLocked) {
      return
    }

    setWantRecording(enabled)

    if (enabled) {
      clearRecordingResult()
      void prepareCamera(facing)
      return
    }

    recordingSessionRef.current += 1
    stopActiveRecorder()
    releaseRecordingMix()
    releasePreview()
    setCameraState('idle')
    setCameraNotice(null)
  }

  /**
   * Front/rear switches are only offered before a recording starts. During the
   * preview the old stream is fully stopped before the new one is requested;
   * while the dance or the recorder is active the controls are disabled so a
   * mid-recording swap cannot corrupt the clip.
   */
  function handleFacingChange(nextFacing: CameraFacing) {
    if (!cameraEnabled || recordingControlsLocked || nextFacing === facing) {
      return
    }

    setFacing(nextFacing)

    if (wantRecording) {
      void prepareCamera(nextFacing)
    }
  }

  async function handleSaveRecording() {
    if (!recordingBlob || saveState === 'saving' || savedMedia) {
      return
    }

    if (!onSaveRecording) {
      setSaveState('error')
      setSaveError('El álbum privado no está disponible en esta vista.')
      return
    }

    const extension = recorderExtension(recordingType)
    const sessionId = recordingSessionRef.current
    setSaveState('saving')
    setSaveError(null)

    try {
      const result = await onSaveRecording({
        day: mission.day,
        blob: recordingBlob,
        mimeType: recordingType ?? recordingBlob.type ?? '',
        fileName: `grabacion-dia-${String(mission.day).padStart(2, '0')}.${extension}`,
      })

      if (!mountedRef.current || sessionId !== recordingSessionRef.current) {
        return
      }

      if (result.ok) {
        setSavedMedia(result.media)
        setSaveState('saved')
      } else {
        setSaveState('error')
        setSaveError(albumErrorMessage(result.error))
      }
    } catch (error) {
      if (!mountedRef.current || sessionId !== recordingSessionRef.current) {
        return
      }

      setSaveState('error')
      setSaveError(albumErrorMessage(error))
    }
  }

  return (
    <div className="game game--dance">
      <p className="game__lead">
        Trasto ha preparado un baile de un minuto. Primero suena la cuenta atrás y
        después cada paso aparece en pantalla. En ¡Estatua! hay una pausa musical
        para quedarse quieta. Grabar es opcional: solo se piden cámara y micrófono
        si lo eliges, y el baile funciona igual sin ellos.
      </p>

      <progress
        className="dance-progress"
        max={1}
        value={snapshot.progress}
        aria-label="Progreso del baile"
      />

      <CountdownAnnouncer
        seconds={Math.max(0, DANCE_MUSIC_END_SECONDS - snapshot.musicSeconds)}
        label="Baile"
        milestones={DANCE_ANNOUNCEMENT_MILESTONES}
      />

      <p className="game__status">
        {snapshot.phase === 'ready'
          ? 'Todo listo para bailar'
          : snapshot.phase === 'countdown'
            ? 'Cuenta atrás'
            : snapshot.phase === 'celebrating'
              ? '¡Celebración final!'
              : snapshot.phase === 'complete'
                ? '¡Baile terminado!'
                : snapshot.statue
                  ? '¡Estatua! Pausa musical'
                  : `Música: ${Math.floor(snapshot.musicSeconds)} s de ${DANCE_MUSIC_END_SECONDS} s`}
      </p>

      {snapshot.phase === 'ready' ? (
        <section className="dance-stage" aria-label="Baile del duende">
          <p className="dance-stage__glyph" aria-hidden="true">
            <AssetGlyph asset={getAsset('game.dance.celebrate')} label={false} />
          </p>
          <p className="dance-stage__note">
            Cuando pulses empezar, suena la cuenta atrás y después sigue los pasos.
            Puedes repetir el baile las veces que quieras.
          </p>
        </section>
      ) : null}

      {snapshot.phase === 'countdown' ? (
        <section className="dance-stage" aria-label="Cuenta atrás del baile">
          <p className="dance-countdown" role="status">
            {snapshot.countdown}
          </p>
          <p className="dance-stage__note">Prepárate para mover el esqueleto…</p>
        </section>
      ) : null}

      {snapshot.phase !== 'ready' && snapshot.phase !== 'countdown' ? (
        <section
          className={`dance-cue${snapshot.statue ? ' dance-cue--statue' : ''}${
            activeCue?.kind === 'pose' ? ' dance-cue--pose' : ''
          }`}
          aria-live="polite"
          aria-label="Paso actual"
        >
          <p className="dance-cue__glyph" aria-hidden="true">
            <AssetGlyph
              asset={getAsset(
                activeCue ? MOVE_ASSETS[activeCue.move] : 'game.dance.celebrate',
              )}
              label={false}
            />
          </p>
          <p className="dance-cue__label">
            {activeCue?.label ?? '¡A bailar!'}
          </p>
          {snapshot.statue ? (
            <p className="dance-cue__hint">
              Pausa musical: quieta como una estatua hasta que Trasto diga «¡Sigue
              bailando!».
            </p>
          ) : null}
          {activeCue?.kind === 'pose' ? (
            <p className="dance-cue__hint">
              ¡Fanfarria final! Mantén la pose de duende para terminar el baile.
            </p>
          ) : null}
        </section>
      ) : null}

      {snapshot.phase === 'dancing' && nextCue ? (
        <p className="dance-next">
          Siguiente paso: <strong>{nextCue.label}</strong> en{' '}
          {Math.max(0, nextCue.atSeconds - snapshot.musicSeconds).toFixed(0)} s
        </p>
      ) : null}

      {snapshot.phase === 'celebrating' ? (
        <p className="dance-celebration" role="status">
          <span aria-hidden="true">
            <AssetGlyph asset={getAsset('game.dance.celebrate')} label={false} />
          </span>{' '}
          ¡Bravo! El baile ha terminado; ahora la celebración final.
        </p>
      ) : null}

      {!complete && !cameraEnabled ? (
        <div className="notice notice--info" role="status">
          <p>
            <strong>La cámara y la grabación opcional están desactivadas en el panel
            familiar.</strong> Puedes bailar y completar la misión con normalidad; no se
            pedirá ningún permiso.
          </p>
        </div>
      ) : null}

      {!complete && cameraEnabled ? (
        <section className="dance-recording" aria-labelledby="dance-recording-title">
          <h3 id="dance-recording-title">Grabación opcional</h3>

          {capability !== 'ready' ? (
            <div className="notice notice--warning" role="status">
              <p>
                {capability === 'no-user-media'
                  ? 'Este navegador no ofrece acceso a la cámara. Puedes bailar y completar la misión sin grabar.'
                  : 'Este navegador no puede grabar vídeo. Puedes bailar y completar la misión sin grabar.'}
              </p>
            </div>
          ) : (
            <>
              <label className="dance-recording__toggle">
                <input
                  type="checkbox"
                  checked={wantRecording}
                  disabled={recordingControlsLocked}
                  onChange={handleRecordingToggle}
                />
                <span>Quiero grabar un recuerdo (opcional)</span>
              </label>

              <div className="dance-recording__row">
                <span className="dance-recording__label">Cámara</span>
                <div className="dance-facing" role="group" aria-label="Cámara para grabar">
                  <button
                    type="button"
                    className={`button button--secondary dance-facing__button${
                      facing === 'environment' ? ' dance-facing__button--active' : ''
                    }`}
                    aria-pressed={facing === 'environment'}
                    disabled={recordingControlsLocked}
                    onClick={() => handleFacingChange('environment')}
                  >
                    Trasera
                  </button>
                  <button
                    type="button"
                    className={`button button--secondary dance-facing__button${
                      facing === 'user' ? ' dance-facing__button--active' : ''
                    }`}
                    aria-pressed={facing === 'user'}
                    disabled={recordingControlsLocked}
                    onClick={() => handleFacingChange('user')}
                  >
                    Frontal
                  </button>
                </div>
              </div>

              <p className="dance-recording__note" role="status">
                {cameraState === 'idle'
                  ? 'Marca la casilla si quieres grabar. Se usará la cámara trasera por defecto.'
                  : cameraState === 'preparing'
                    ? 'Pidiendo permiso para cámara y micrófono…'
                    : cameraState === 'ready'
                      ? 'Cámara y micrófono listos. Vista previa en directo.'
                      : 'La grabación no está disponible, pero el baile se puede completar.'}
              </p>

              {cameraNotice ? (
                <div className="notice notice--warning" role="status">
                  <p>{cameraNotice}</p>
                </div>
              ) : null}

              {previewStream ? (
                <div className="dance-camera">
                  <video
                    ref={previewVideoRef}
                    className="dance-camera__video"
                    autoPlay
                    muted
                    playsInline
                    aria-label="Vista previa de la cámara"
                  />
                  <p className="dance-recording__note">
                    El vídeo incluye la cámara, tu voz y la canción con Trasto. La
                    interfaz del baile no aparece en el vídeo y nada se sube a ningún
                    servidor.
                  </p>
                </div>
              ) : null}

              <p className="dance-recording__note">
                Si grabas, al terminar podrás guardar el vídeo en el álbum privado o
                descargarlo. Nada se sube a ningún servidor.
              </p>
            </>
          )}
        </section>
      ) : null}

      {!complete && recorderState === 'recording' ? (
        <p className="dance-recording__status" role="status">
          Grabando… el baile continúa aunque la grabación falle.
        </p>
      ) : null}

      {recordingNotice ? (
        <div className="notice notice--warning" role="status">
          <p>{recordingNotice}</p>
        </div>
      ) : null}

      <div className="game__actions">
        {snapshot.phase === 'ready' ? (
          <button
            type="button"
            className="button button--primary"
            onClick={beginDance}
          >
            Empezar el baile
          </button>
        ) : null}

        {state.started && !complete ? (
          <button
            type="button"
            className="button button--secondary"
            onClick={restart}
          >
            Reiniciar baile
          </button>
        ) : null}

        {complete ? (
          <button
            type="button"
            className="button button--secondary"
            onClick={restart}
          >
            Repetir baile
          </button>
        ) : null}
      </div>

      {complete ? (
        <>
          <div className="game__complete" role="status">
            <p>
              <strong>¡Coreografía completada!</strong> Has seguido los doce pasos,
              aguantado la estatua y terminado con la pose de duende.
            </p>
            <p className="dance-stage__note">
              Duración total: {DANCE_TOTAL_SECONDS} s, incluida la cuenta atrás y la
              celebración.
            </p>
            {recordingUrl ? (
              <button type="button" className="button button--primary" onClick={onComplete}>
                Continuar
              </button>
            ) : (
              <MissionCompletionAction completion={completion} />
            )}
          </div>

          {recordingUrl ? (
            <section
              className="dance-recording-result"
              aria-labelledby="dance-recording-result-title"
            >
              <h3 id="dance-recording-result-title">Vista previa de la grabación</h3>
              <video
                className="dance-recording-result__video"
                src={recordingUrl}
                controls
                playsInline
                aria-label="Vista previa de la grabación del baile"
              />
              <a
                className="button button--secondary dance-download"
                href={recordingUrl}
                download={`baile-del-duende.${downloadExtension}`}
              >
                Descargar vídeo
              </a>

              <div className="dance-album-save">
                {savedMedia ? (
                  <p className="dance-album-save__success" role="status">
                    <strong>Guardado en el álbum privado.</strong> Archivo:{' '}
                    {savedMedia.fileName}. Solo los adultos pueden abrirlo desde el panel
                    familiar. Recuerda exportar una copia de vez en cuando.
                  </p>
                ) : (
                  <>
                    <button
                      type="button"
                      className="button button--primary"
                      disabled={saveState === 'saving'}
                      onClick={() => void handleSaveRecording()}
                    >
                      {saveState === 'saving'
                        ? 'Guardando en el álbum…'
                        : 'Guardar en el álbum privado'}
                    </button>
                    {saveError ? (
                      <p className="notice notice--warning" role="alert">
                        {saveError}
                      </p>
                    ) : null}
                    <p className="dance-recording__note">
                      El vídeo no está guardado hasta que el navegador confirma la
                      escritura. Si falla, puedes descargarlo o intentarlo de nuevo.
                    </p>
                  </>
                )}
              </div>
              <p className="dance-recording__note">
                El vídeo sigue siendo temporal hasta que lo guardes en el álbum o lo
                descargues. Nada se sube a ningún servidor.
              </p>
            </section>
          ) : null}

          {!recordingUrl && !recordingNotice ? (
            <p className="dance-recording__note">
              {wantRecording
                ? (cameraNotice ??
                  'No se ha creado ningún vídeo. La misión está completada igualmente.')
                : 'No has grabado nada. La misión está completada igualmente.'}
            </p>
          ) : null}
        </>
      ) : null}

      <p className="game__hint">
        {cameraEnabled
          ? 'Para adultos: la cámara y el micrófono solo se piden si se marca la grabación opcional. Guardar en el álbum es una acción explícita y solo se confirma cuando el navegador termina de escribir. Al salir de la misión se liberan la cámara y el micrófono. No se sube nada a ningún servidor.'
          : 'Para adultos: la cámara y la grabación opcional están desactivadas en el panel familiar. El baile y la misión funcionan sin pedir permisos. No se sube nada a ningún servidor.'}
      </p>
    </div>
  )
}
