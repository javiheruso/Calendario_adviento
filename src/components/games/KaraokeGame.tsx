import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
} from 'react'
import {
  onVoiceActivity,
  playMissionSlot,
  stopMusic,
} from '../../audio/audioPackBridge'
import type { AlbumMediaMetadata } from '../../domain/album'
import { getAsset, type AssetId } from '../../domain/assets'
import {
  DEFAULT_AUDIO_PREFERENCES,
  resolveAudioMix,
} from '../../domain/audioPreferences'
import {
  KARAOKE_COUNTDOWN_SECONDS,
  KARAOKE_STYLES,
  advanceKaraoke,
  createKaraokeState,
  isKaraokeComplete,
  karaokeCountdownValue,
  karaokeSnapshot,
  karaokeSongSeconds,
  karaokeStateAtSongSeconds,
  karaokeTimingSongSeconds,
  resetKaraoke,
  startKaraoke,
  type KaraokePhase,
  type KaraokeTiming,
  type KaraokeState,
  type KaraokeStyleId,
} from '../../domain/games/karaoke'
import {
  cameraConstraints,
  recorderExtension,
  resolveRecordingCapability,
  selectRecorderMimeType,
  type CameraFacing,
} from '../../domain/games/karaokeRecording'
import {
  RECORDING_CONTEXT_RESUME_TIMEOUT_MS,
  RECORDING_KEEP_ALIVE_GAIN,
  RECORDING_TIMESLICE_MS,
} from '../../domain/recording'
import { createIndexedDbKaraokeInstrumentalStore } from '../../storage/karaokeInstrumental'
import { loadKaraokeTiming } from '../../storage/karaokeTiming'
import { albumErrorMessage } from '../albumMessages'
import { AssetGlyph } from '../AssetGlyph'
import { CountdownAnnouncer } from '../CountdownAnnouncer'
import { MissionCompletionAction } from '../MissionCompletionAction'
import { useMissionCompletion } from '../useMissionCompletion'
import type { MissionGameProps } from './types'

const STYLE_ASSETS: Readonly<Record<KaraokeStyleId, AssetId>> = {
  robot: 'game.karaoke.robot',
  mouse: 'game.karaoke.mouse',
  giant: 'game.karaoke.giant',
  sleepy: 'game.karaoke.sleepy',
  laugh: 'game.karaoke.laugh',
  'pop-star': 'game.karaoke.pop-star',
}

const TICK_SECONDS = 0.2
const TICK_MS = TICK_SECONDS * 1000
const KARAOKE_ANNOUNCEMENT_MILESTONES = [30, 10] as const

type CameraState = 'idle' | 'preparing' | 'ready' | 'error'
type RecorderState = 'idle' | 'recording' | 'ready' | 'error'
type InstrumentalState = 'loading' | 'ready' | 'missing' | 'error'

interface LoadedInstrumental {
  readonly fileName: string
  readonly url: string
}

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

function canUseMediaApis(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  )
}

function mediaRecorderSupports(mimeType: string): boolean {
  return (
    typeof MediaRecorder !== 'undefined' &&
    typeof MediaRecorder.isTypeSupported === 'function' &&
    MediaRecorder.isTypeSupported(mimeType)
  )
}

/**
 * Day 7: a 72-second karaoke of the traditional «Arre borriquito» carol with six
 * timed vocal styles and a synchronized lyric. Finishing the song always
 * completes the mission.
 *
 * Recording is optional. When the family opts in, the front camera is requested
 * by default, the child may switch to the rear camera before recording, and
 * only the camera/microphone stream is recorded: the karaoke interface is never
 * part of the video. The private album is an explicit opt-in after the song:
 * the UI only claims a save when the IndexedDB write resolves, and the
 * temporary download remains available as a fallback.
 */
export function KaraokeGame({
  mission,
  cameraEnabled = true,
  audioPreferences = DEFAULT_AUDIO_PREFERENCES,
  onComplete,
  onSaveRecording,
}: MissionGameProps) {
  const [timing] = useState<KaraokeTiming>(loadKaraokeTiming)
  const [state, setState] = useState<KaraokeState>(createKaraokeState)
  const [instrumental, setInstrumental] = useState<LoadedInstrumental | null>(null)
  const [instrumentalState, setInstrumentalState] =
    useState<InstrumentalState>('loading')
  const [playbackNotice, setPlaybackNotice] = useState<string | null>(null)
  const [wantRecording, setWantRecording] = useState(false)
  const [facing, setFacing] = useState<CameraFacing>('user')
  const [previewStream, setPreviewStream] = useState<MediaStream | null>(null)
  const [cameraState, setCameraState] = useState<CameraState>('idle')
  const [cameraNotice, setCameraNotice] = useState<string | null>(null)
  const [recorderState, setRecorderState] = useState<RecorderState>('idle')
  const [recordingNotice, setRecordingNotice] = useState<string | null>(null)
  const [recordingUrl, setRecordingUrl] = useState<string | null>(null)
  const [recordingBlob, setRecordingBlob] = useState<Blob | null>(null)
  const [recordingType, setRecordingType] = useState<string | null>(null)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedMedia, setSavedMedia] = useState<AlbumMediaMetadata | null>(null)
  const [styleVoiceActive, setStyleVoiceActive] = useState(false)

  const mountedRef = useRef(true)
  const cameraRequestRef = useRef(0)
  const streamRef = useRef<MediaStream | null>(null)
  const previewVideoRef = useRef<HTMLVideoElement | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const recordingSessionRef = useRef(0)
  const audioContextRef = useRef<AudioContext | null>(null)
  const keepAliveRef = useRef<{
    oscillator: OscillatorNode
    gain: GainNode
  } | null>(null)
  // Set when the song ends while the recorder is still active: the audio graph
  // and camera tracks must be released only after `onstop` flushes the clip.
  const releaseAfterStopRef = useRef(false)
  const recordingUrlRef = useRef<string | null>(null)
  const instrumentalAudioRef = useRef<HTMLAudioElement | null>(null)
  const instrumentalUrlRef = useRef<string | null>(null)
  const instrumentalStartedRef = useRef(false)
  const stateRef = useRef(state)
  const previousPhaseRef = useRef<KaraokePhase>('ready')
  const styleCueRef = useRef<KaraokeStyleId | null>(null)

  const songLength = karaokeTimingSongSeconds(timing)
  const snapshot = karaokeSnapshot(state, timing)
  const complete = isKaraokeComplete(state, timing)
  // A requested clip must finish before the automatic return; an existing clip
  // keeps the explicit family action (preview, save, download) available.
  const awaitingRecording =
    wantRecording && !recordingUrl && recorderState === 'recording'
  const completion = useMissionCompletion(complete, onComplete, {
    enabled: !awaitingRecording && !recordingUrl,
  })
  // Refs keep the async getUserMedia continuation honest even before React
  // commits the effect that releases the preview at the end of the song. A
  // layout effect updates them synchronously with the commit, before a pending
  // getUserMedia microtask can attach tracks to a finished session.
  const completeRef = useRef(complete)
  const cameraEnabledRef = useRef(cameraEnabled)
  const sessionActive = state.started && !complete
  // The instrumental is separate from the shared manager, so it ducks from the
  // manager's real voice-source activity: only while a locution is actually
  // sounding, never merely because a style block changed or a voice is queued.
  const instrumentalGain = resolveAudioMix(audioPreferences, {
    voiceActive: styleVoiceActive,
  }).music
  const controlsLocked = sessionActive
  const capability = resolveRecordingCapability(
    typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia),
    typeof MediaRecorder !== 'undefined',
  )
  const previewHasAudio = Boolean(previewStream?.getAudioTracks().length)
  const downloadExtension = recorderExtension(recordingType)

  const stopRecordingKeepAlive = useCallback(() => {
    const keepAlive = keepAliveRef.current
    keepAliveRef.current = null

    if (!keepAlive) {
      return
    }

    try {
      keepAlive.oscillator.stop()
    } catch {
      // Already stopped.
    }

    try {
      keepAlive.oscillator.disconnect()
    } catch {
      // Already disconnected.
    }

    try {
      keepAlive.gain.disconnect()
    } catch {
      // Already disconnected.
    }
  }, [])

  const closeAudioContext = useCallback(() => {
    stopRecordingKeepAlive()
    const context = audioContextRef.current
    audioContextRef.current = null

    if (context && context.state !== 'closed') {
      void context.close().catch(() => undefined)
    }
  }, [stopRecordingKeepAlive])

  const releasePreviewResources = useCallback(() => {
    stopTracks(streamRef.current)
    streamRef.current = null
    closeAudioContext()
  }, [closeAudioContext])

  const stopPreview = useCallback(() => {
    releasePreviewResources()
    setPreviewStream(null)
  }, [releasePreviewResources])

  useLayoutEffect(() => {
    completeRef.current = complete
    cameraEnabledRef.current = cameraEnabled
    stateRef.current = state
  }, [complete, cameraEnabled, state])

  // The karaoke owns its stage: calendar/mission background music is stopped on
  // entry and again on exit. The day 7 music surface is exempt, so the shell
  // cannot restart mission music behind the karaoke base.
  useEffect(() => {
    stopMusic()

    return () => {
      stopMusic()
    }
  }, [])

  // Duck the instrumental from the real voice source, not from a style block.
  useEffect(() => {
    return onVoiceActivity(setStyleVoiceActive)
  }, [])

  // The definitive countdown locution fires once per countdown. A repeat goes
  // through the ready phase, which also clears the style cue tracker.
  useEffect(() => {
    const phase = snapshot.phase

    if (phase === previousPhaseRef.current) {
      return
    }

    previousPhaseRef.current = phase

    if (phase === 'countdown') {
      playMissionSlot(mission.day, 'timer', 0)
    }

    if (phase === 'ready') {
      styleCueRef.current = null
    }
  }, [snapshot.phase, mission.day])

  // Each of the six style blocks owns one published `estiloNN` locution. The
  // cue fires only when the active style changes, so ticks never stack voices.
  useEffect(() => {
    if (snapshot.phase !== 'singing') {
      return
    }

    const style = snapshot.style

    if (!style || styleCueRef.current === style.id) {
      return
    }

    const index = KARAOKE_STYLES.findIndex((entry) => entry.id === style.id)

    if (index < 0) {
      return
    }

    styleCueRef.current = style.id
    playMissionSlot(mission.day, 'style', index)
  }, [snapshot.phase, snapshot.style, mission.day])

  const clearRecordingResult = useCallback(() => {
    if (recordingUrlRef.current) {
      URL.revokeObjectURL(recordingUrlRef.current)
      recordingUrlRef.current = null
    }

    recordingSessionRef.current += 1
    setRecordingUrl(null)
    setRecordingBlob(null)
    setRecordingType(null)
    setRecordingNotice(null)
    setRecorderState('idle')
    setSaveState('idle')
    setSaveError(null)
    setSavedMedia(null)
  }, [])

  // Stop the camera, microphone, audio graph and recorder when the mission view
  // unmounts, and revoke the temporary blob URL.
  useEffect(() => {
    mountedRef.current = true

    return () => {
      mountedRef.current = false
      cameraRequestRef.current += 1
      recordingSessionRef.current += 1
      releaseAfterStopRef.current = false

      const recorder = recorderRef.current
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop()
        } catch {
          // The component is leaving; the track cleanup below is enough.
        }
      }

      recorderRef.current = null
      stopTracks(streamRef.current)
      streamRef.current = null
      // Leaving discards the clip, so the graph can close immediately here.
      closeAudioContext()

      if (recordingUrlRef.current) {
        URL.revokeObjectURL(recordingUrlRef.current)
        recordingUrlRef.current = null
      }

      const audio = instrumentalAudioRef.current
      if (audio) {
        audio.pause()
      }
      instrumentalAudioRef.current = null

      if (instrumentalUrlRef.current) {
        URL.revokeObjectURL(instrumentalUrlRef.current)
        instrumentalUrlRef.current = null
      }
    }
  }, [closeAudioContext])

  // Load the adult-provided instrumental from IndexedDB. It stays a local blob
  // URL: no upload, no `public/` asset and no server request.
  useEffect(() => {
    const store = createIndexedDbKaraokeInstrumentalStore()
    let cancelled = false
    let createdUrl: string | null = null

    store
      .get()
      .then((record) => {
        if (cancelled) {
          return
        }

        if (!record) {
          setInstrumentalState('missing')
          return
        }

        createdUrl = URL.createObjectURL(record.blob)
        instrumentalUrlRef.current = createdUrl
        setInstrumental({ fileName: record.metadata.fileName, url: createdUrl })
        setInstrumentalState('ready')
      })
      .catch(() => {
        if (!cancelled) {
          setInstrumentalState('error')
        }
      })

    return () => {
      cancelled = true

      if (createdUrl && createdUrl === instrumentalUrlRef.current) {
        URL.revokeObjectURL(createdUrl)
        instrumentalUrlRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    const audio = instrumentalAudioRef.current

    if (audio) {
      audio.volume = Math.min(1, Math.max(0, instrumentalGain))
    }
  }, [instrumentalGain, instrumental])

  // When the song starts and an instrumental exists, delay the actual audio
  // until the countdown ends. If the base arrives late, join at the current
  // lyric position instead of restarting the song.
  useEffect(() => {
    if (!state.started || complete || !instrumental) {
      return
    }

    const audio = instrumentalAudioRef.current

    if (!audio || instrumentalStartedRef.current) {
      return
    }

    const current = stateRef.current
    const delayMs = Math.max(
      0,
      (KARAOKE_COUNTDOWN_SECONDS - current.elapsedSeconds) * 1000,
    )
    const startAt = Math.max(
      0,
      Math.min(songLength, karaokeSongSeconds(current, timing)),
    )
    const timer = window.setTimeout(() => {
      audio.currentTime = startAt
      void audio
        .play()
        .then(() => {
          instrumentalStartedRef.current = true

          if (mountedRef.current) {
            setPlaybackNotice(null)
          }
        })
        .catch(() => {
          instrumentalStartedRef.current = false

          if (mountedRef.current) {
            setPlaybackNotice(
              'La base instrumental no se pudo reproducir. El karaoke sigue con la letra y el tiempo.',
            )
          }
        })
    }, delayMs)

    return () => window.clearTimeout(timer)
  }, [state.started, complete, instrumental, songLength, timing])

  // The real audio position drives the lyric while it plays. Before the base
  // starts, after a playback failure or when no instrumental exists, the same
  // clamped clock keeps the mission playable.
  useEffect(() => {
    if (!state.started || complete) {
      return
    }

    const timer = window.setInterval(() => {
      const audio = instrumentalAudioRef.current
      const usingAudio =
        Boolean(instrumentalStartedRef.current) &&
        Boolean(audio) &&
        audio !== null &&
        !audio.paused &&
        audio.currentTime > 0

      if (usingAudio && audio) {
        setState((current) => {
          const next = karaokeStateAtSongSeconds(audio.currentTime, timing)

          // Avoid a visible backward jump if the base starts a fraction after
          // the fallback clock crossed the countdown boundary.
          return next.elapsedSeconds >= current.elapsedSeconds ? next : current
        })
        return
      }

      setState((current) => advanceKaraoke(current, TICK_SECONDS, timing))
    }, TICK_MS)

    return () => window.clearInterval(timer)
  }, [state.started, complete, instrumental, timing])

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

  // The song end closes the recorder and releases the camera even before the
  // child taps "Continuar". A failed close never blocks mission completion.
  useEffect(() => {
    if (!complete) {
      return
    }

    const audio = instrumentalAudioRef.current
    if (audio) {
      audio.pause()
    }
    instrumentalStartedRef.current = false

    // Invalidate any getUserMedia call that is still pending: its tracks must
    // be stopped as soon as they arrive, not attached to a finished session.
    cameraRequestRef.current += 1

    const recorder = recorderRef.current
    recorderRef.current = null
    let waitingForStop = false

    if (recorder && recorder.state !== 'inactive') {
      waitingForStop = true
      // The audio graph and camera tracks stay alive until `onstop` has
      // delivered the final chunk. Closing the context first produced silent
      // or truncated clips.
      releaseAfterStopRef.current = true

      try {
        recorder.stop()
      } catch {
        waitingForStop = false
        releaseAfterStopRef.current = false
        // Surface the problem after the effect finishes; completion still wins.
        window.setTimeout(() => {
          if (!mountedRef.current) {
            return
          }

          setRecorderState('error')
          setRecordingNotice(
            'La grabación no se pudo cerrar correctamente, pero la misión está completada.',
          )
        }, 0)
      }
    }

    if (!waitingForStop) {
      releasePreviewResources()
    }
  }, [complete, releasePreviewResources])

  async function prepareCamera(nextFacing: CameraFacing) {
    if (!cameraEnabledRef.current) {
      return
    }

    if (!canUseMediaApis()) {
      setCameraState('error')
      setCameraNotice(
        'Este navegador no ofrece cámara y micrófono para grabar. Puedes cantar y completar la misión sin grabar.',
      )
      return
    }

    stopPreview()
    cameraRequestRef.current += 1
    const requestId = cameraRequestRef.current

    setCameraNotice(null)
    setCameraState('preparing')

    try {
      const stream = await navigator.mediaDevices.getUserMedia(
        cameraConstraints(nextFacing, true),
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
    } catch (error) {
      if (
        !mountedRef.current ||
        !cameraEnabledRef.current ||
        completeRef.current ||
        requestId !== cameraRequestRef.current
      ) {
        return
      }

      if (isPermissionDenied(error)) {
        setCameraState('error')
        setCameraNotice(
          'No hay permiso para usar la cámara o el micrófono. Puedes cantar y completar la misión sin grabar.',
        )
        return
      }

      // A missing or busy microphone should not also cost the image. Try a
      // video-only preview; if that also fails, keep the mission playable.
      try {
        const videoOnly = await navigator.mediaDevices.getUserMedia(
          cameraConstraints(nextFacing, false),
        )

        if (
          !mountedRef.current ||
          !cameraEnabledRef.current ||
          completeRef.current ||
          requestId !== cameraRequestRef.current
        ) {
          stopTracks(videoOnly)
          return
        }

        streamRef.current = videoOnly
        setPreviewStream(videoOnly)
        setCameraState('ready')
        setCameraNotice(
          'No se pudo abrir el micrófono: la grabación tendrá imagen sin sonido. La canción sigue igual.',
        )
      } catch {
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
          'No se pudo abrir la cámara. Puedes cantar y completar la misión sin grabar.',
        )
      }
    }
  }

  async function startRecording() {
    const media = streamRef.current

    if (!media) {
      setRecorderState('error')
      setRecordingNotice(
        'No hay cámara preparada, así que la canción empezará sin grabar. La misión sigue disponible.',
      )
      return
    }

    const requestId = cameraRequestRef.current
    let recordingStream = media
    const audioTracks = media.getAudioTracks()

    if (audioTracks.length > 0) {
      try {
        const context = new AudioContext()
        const source = context.createMediaStreamSource(new MediaStream(audioTracks))
        const destination = context.createMediaStreamDestination()
        const keepAliveOscillator = context.createOscillator()
        const keepAliveGain = context.createGain()

        source.connect(destination)

        // Keep the destination producing samples for the whole clip. The
        // oscillator is effectively inaudible and is released with the context.
        keepAliveOscillator.type = 'sine'
        keepAliveOscillator.frequency.value = 440
        keepAliveGain.gain.value = RECORDING_KEEP_ALIVE_GAIN
        keepAliveOscillator.connect(keepAliveGain)
        keepAliveGain.connect(destination)
        keepAliveOscillator.start()

        audioContextRef.current = context
        keepAliveRef.current = {
          oscillator: keepAliveOscillator,
          gain: keepAliveGain,
        }

        // A blocked autoplay policy can leave `resume()` pending forever. The
        // bounded wait lets the microphone-only fallback start instead.
        await Promise.race([
          context.resume(),
          new Promise<void>((resolve) => {
            window.setTimeout(resolve, RECORDING_CONTEXT_RESUME_TIMEOUT_MS)
          }),
        ])

        if (context.state !== 'running') {
          throw new Error('The audio context did not start.')
        }

        // The song may have ended, the mission may have been left or the
        // camera may have changed while `resume()` was pending.
        if (
          !mountedRef.current ||
          completeRef.current ||
          requestId !== cameraRequestRef.current ||
          streamRef.current !== media
        ) {
          closeAudioContext()
          return
        }

        recordingStream = new MediaStream([
          ...media.getVideoTracks(),
          ...destination.stream.getAudioTracks(),
        ])
      } catch {
        closeAudioContext()
        recordingStream = media
        setCameraNotice(
          'No se pudo preparar la mezcla de audio: se grabará el micrófono directo. La canción sigue igual.',
        )
      }
    }

    if (!mountedRef.current) {
      closeAudioContext()
      return
    }

    // A forced container without an audio codec can drop the sound. When the
    // stream has audio, `null` lets the browser choose its own default.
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

        stopPreview()
        setRecorderState('error')
        setRecordingNotice(
          'La grabación se ha detenido por un error. Puedes seguir cantando y completar la misión sin grabar.',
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
            setRecordingBlob(null)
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
          // The final chunk is already in `chunks`; now it is safe to release
          // the audio context and camera tracks.
          if (releaseAfterStopRef.current) {
            releaseAfterStopRef.current = false
            releasePreviewResources()
          }
        }
      }

      recorder.start(RECORDING_TIMESLICE_MS)
      recorderRef.current = recorder
      setRecorderState('recording')
      setRecordingNotice(null)
    } catch {
      closeAudioContext()
      setRecorderState('error')
      setRecordingNotice(
        'Este navegador no ha podido iniciar la grabación. Puedes cantar y completar la misión sin grabar.',
      )
    }
  }

  function handleStart() {
    setState((current) => startKaraoke(current))

    if (!cameraEnabled) {
      setWantRecording(false)
      return
    }

    if (!wantRecording) {
      return
    }

    if (streamRef.current && recorderState !== 'recording') {
      void startRecording()
      return
    }

    if (!cameraNotice) {
      setRecorderState('error')
      setRecordingNotice(
        'La cámara no está lista, así que la canción empezará sin grabar. La misión sigue disponible.',
      )
    }
  }

  function handleRecordingToggle(event: ChangeEvent<HTMLInputElement>) {
    const enabled = event.target.checked

    if (!cameraEnabled || controlsLocked || recorderState === 'recording') {
      return
    }

    setWantRecording(enabled)

    if (enabled) {
      clearRecordingResult()
      void prepareCamera(facing)
      return
    }

    cameraRequestRef.current += 1
    recordingSessionRef.current += 1
    stopPreview()
    setCameraState('idle')
    setCameraNotice(null)
  }

  function handleFacingChange(nextFacing: CameraFacing) {
    if (
      !cameraEnabled ||
      controlsLocked ||
      recorderState === 'recording' ||
      nextFacing === facing
    ) {
      return
    }

    setFacing(nextFacing)

    if (wantRecording) {
      void prepareCamera(nextFacing)
    }
  }

  function handleRepeat() {
    recordingSessionRef.current += 1
    clearRecordingResult()
    stopPreview()

    const audio = instrumentalAudioRef.current
    if (audio) {
      audio.pause()
      audio.currentTime = 0
    }
    instrumentalStartedRef.current = false

    setPlaybackNotice(null)
    setState(resetKaraoke())
    setRecorderState('idle')
    setCameraNotice(null)

    if (wantRecording) {
      void prepareCamera(facing)
    } else {
      setCameraState('idle')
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
    <div className="game game--karaoke">
      {instrumental ? (
        <audio
          ref={instrumentalAudioRef}
          src={instrumental.url}
          preload="auto"
          className="visually-hidden"
          aria-hidden="true"
        />
      ) : null}

      <p className="game__lead">
        Karaoke de {songLength} segundos con la letra de «Arre borriquito» y seis
        estilos de voz. Canta cada tramo como pida Trasto. La canción termina sola y
        completar la misión no tiene penalización.
      </p>

      <progress
        className="karaoke-progress"
        max={1}
        value={snapshot.progress}
        aria-label="Progreso del villancico"
      />

      <CountdownAnnouncer
        seconds={Math.max(0, songLength - snapshot.songSeconds)}
        label="Villancico"
        milestones={KARAOKE_ANNOUNCEMENT_MILESTONES}
      />

      <p className="game__status">
        {snapshot.phase === 'ready'
          ? 'Todo listo para cantar'
          : snapshot.phase === 'countdown'
            ? 'Cuenta atrás'
            : snapshot.phase === 'complete'
              ? '¡Villancico terminado!'
              : `Cantando: ${Math.floor(snapshot.songSeconds)} s de ${songLength} s`}
      </p>

      {instrumentalState === 'missing' ? (
        <p className="notice notice--info" role="status">
          No hay base instrumental guardada. Un adulto puede importarla en el panel
          familiar; mientras tanto, el karaoke sigue con la letra y el tiempo.
        </p>
      ) : null}

      {instrumentalState === 'error' ? (
        <p className="notice notice--warning" role="status">
          No se pudo leer la base instrumental guardada. El karaoke sigue con la letra
          y el tiempo, sin bloquear la misión.
        </p>
      ) : null}

      {playbackNotice ? (
        <p className="notice notice--warning" role="status">
          {playbackNotice}
        </p>
      ) : null}

      {snapshot.phase === 'ready' ? (
        <section className="karaoke-stage" aria-labelledby="karaoke-ready-title">
          <h3 id="karaoke-ready-title">Los seis estilos</h3>
          <figure className="karaoke-hero">
            <AssetGlyph
              asset={getAsset('game.karaoke.stage')}
              label={false}
              className="karaoke-hero__stage"
              priority
            />
            <span className="karaoke-hero__mic" aria-hidden="true">
              <AssetGlyph asset={getAsset('game.karaoke.microphone')} label={false} />
            </span>
            <span className="karaoke-hero__trasto" aria-hidden="true">
              <AssetGlyph asset={getAsset('game.karaoke.trasto')} label={false} />
            </span>
            <figcaption className="karaoke-hero__caption">
              Trasto te espera en el escenario con el micrófono.
            </figcaption>
          </figure>
          <ol className="karaoke-styles">
            {KARAOKE_STYLES.map((style) => (
              <li key={style.id}>
                <span className="karaoke-styles__glyph" aria-hidden="true">
                  <AssetGlyph asset={getAsset(STYLE_ASSETS[style.id])} label={false} />
                </span>
                <span>
                  <strong>{style.label}</strong>
                  <span className="karaoke-styles__instruction">{style.instruction}</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="karaoke-stage__note">
            {instrumental
              ? `Base instrumental local: ${instrumental.fileName}. La letra es «Arre borriquito».`
              : 'Letra de «Arre borriquito». No hay base instrumental configurada todavía; esta versión funciona con la letra y el tiempo.'}
          </p>
        </section>
      ) : null}

      {snapshot.phase === 'countdown' ? (
        <section className="karaoke-stage" aria-label="Cuenta atrás del villancico">
          <p className="karaoke-countdown" role="status">
            {karaokeCountdownValue(state)}
          </p>
          <p className="karaoke-stage__note">Prepara la voz y el primer estilo…</p>
        </section>
      ) : null}

      {snapshot.phase === 'singing' ? (
        <>
          {snapshot.style ? (
            <section className="karaoke-style" aria-label="Estilo de voz actual">
              <p className="karaoke-style__glyph" aria-hidden="true">
                <AssetGlyph asset={getAsset(STYLE_ASSETS[snapshot.style.id])} label={false} />
              </p>
              <span className="karaoke-style__trasto" aria-hidden="true">
                <AssetGlyph asset={getAsset('brand.trasto.sings')} label={false} />
              </span>
              <p className="karaoke-style__text">
                <span className="karaoke-style__label">{snapshot.style.label}</span>
                {snapshot.style.instruction}
              </p>
            </section>
          ) : null}

          <section className="karaoke-lyrics" aria-live="polite" aria-label="Letra actual">
            <p className="karaoke-lyrics__current">{snapshot.activeLine?.text ?? '…'}</p>
            <p className="karaoke-lyrics__next">
              {snapshot.nextLine ? `Siguiente: ${snapshot.nextLine.text}` : 'Última línea'}
            </p>
          </section>
        </>
      ) : null}

      {!complete && !cameraEnabled ? (
        <div className="notice notice--info" role="status">
          <p>
            <strong>La cámara y la grabación opcional están desactivadas en el panel
            familiar.</strong> Puedes cantar y completar la misión con normalidad; no se
            pedirá ningún permiso.
          </p>
        </div>
      ) : null}

      {!complete && cameraEnabled ? (
        <section className="karaoke-recording" aria-labelledby="karaoke-recording-title">
          <h3 id="karaoke-recording-title">Grabación opcional</h3>

          {capability !== 'ready' ? (
            <div className="notice notice--warning" role="status">
              <p>
                {capability === 'no-user-media'
                  ? 'Este navegador no ofrece acceso a la cámara. Puedes cantar y completar la misión sin grabar.'
                  : 'Este navegador no puede grabar vídeo. Puedes cantar y completar la misión sin grabar.'}
              </p>
            </div>
          ) : (
            <>
              <label className="karaoke-record-toggle">
                <input
                  type="checkbox"
                  checked={wantRecording}
                  disabled={controlsLocked}
                  onChange={handleRecordingToggle}
                />
                <span>Quiero grabar un recuerdo (opcional)</span>
              </label>

              <div className="karaoke-recording__row">
                <span className="karaoke-recording__label">Cámara</span>
                <div className="karaoke-facing" role="group" aria-label="Cámara para grabar">
                  <button
                    type="button"
                    className={`button button--secondary karaoke-facing__button${
                      facing === 'user' ? ' karaoke-facing__button--active' : ''
                    }`}
                    aria-pressed={facing === 'user'}
                    disabled={controlsLocked}
                    onClick={() => handleFacingChange('user')}
                  >
                    Frontal
                  </button>
                  <button
                    type="button"
                    className={`button button--secondary karaoke-facing__button${
                      facing === 'environment' ? ' karaoke-facing__button--active' : ''
                    }`}
                    aria-pressed={facing === 'environment'}
                    disabled={controlsLocked}
                    onClick={() => handleFacingChange('environment')}
                  >
                    Trasera
                  </button>
                </div>
              </div>

              <p className="karaoke-recording__note" role="status">
                {cameraState === 'idle'
                  ? 'Marca la casilla si quieres grabar. La cámara frontal es la opción por defecto.'
                  : cameraState === 'preparing'
                    ? 'Pidiendo permiso para cámara y micrófono…'
                    : cameraState === 'ready'
                      ? previewHasAudio
                        ? 'Cámara y micrófono listos. Vista previa en directo.'
                        : 'Cámara lista sin micrófono. La grabación tendrá imagen sin sonido.'
                      : 'La grabación no está disponible, pero la canción se puede jugar.'}
              </p>

              {cameraNotice ? (
                <div className="notice notice--warning" role="status">
                  <p>{cameraNotice}</p>
                </div>
              ) : null}

              {previewStream ? (
                <div className="karaoke-camera">
                  <video
                    ref={previewVideoRef}
                    className="karaoke-camera__video"
                    autoPlay
                    muted
                    playsInline
                    aria-label="Vista previa de la cámara"
                  />
                  <p className="karaoke-recording__note">
                    Solo se graban la cámara y el micrófono. La interfaz del karaoke no
                    aparece en el vídeo.
                  </p>
                </div>
              ) : null}

              <p className="karaoke-recording__note">
                Si grabas, al terminar la canción podrás guardar el vídeo en el álbum
                privado o descargarlo. Nada se sube a ningún servidor.
              </p>
            </>
          )}
        </section>
      ) : null}

      {!complete && recorderState === 'recording' ? (
        <p className="karaoke-recording__status" role="status">
          Grabando… la canción continúa aunque la grabación falle.
        </p>
      ) : null}

      {recordingNotice ? (
        <div className="notice notice--warning" role="status">
          <p>{recordingNotice}</p>
        </div>
      ) : null}

      <div className="game__actions">
        {snapshot.phase === 'ready' ? (
          <button type="button" className="button button--primary" onClick={handleStart}>
            Empezar el villancico
          </button>
        ) : null}

        {complete ? (
          <button type="button" className="button button--secondary" onClick={handleRepeat}>
            Repetir canción
          </button>
        ) : null}
      </div>

      {complete ? (
        <>
          <div className="game__complete" role="status">
            <p>
              <strong>¡Villancico terminado!</strong> Has cantado los seis estilos y has
              llegado al final. No hay penalización: si algo salió raro, puedes repetirlo.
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
              className="karaoke-recording-result"
              aria-labelledby="karaoke-recording-result-title"
            >
              <h3 id="karaoke-recording-result-title">Vista previa de la grabación</h3>
              <video
                className="karaoke-recording-result__video"
                src={recordingUrl}
                controls
                playsInline
                aria-label="Vista previa de la grabación del villancico"
              />
              <a
                className="button button--secondary karaoke-download"
                href={recordingUrl}
                download={`villancico-disparatado.${downloadExtension}`}
              >
                Descargar vídeo
              </a>

              <div className="karaoke-album-save">
                {savedMedia ? (
                  <p className="karaoke-album-save__success" role="status">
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
                    <p className="karaoke-recording__note">
                      El vídeo no está guardado hasta que el navegador confirma la
                      escritura. Si falla, puedes descargarlo o intentarlo de nuevo.
                    </p>
                  </>
                )}
              </div>
              <p className="karaoke-recording__note">
                El vídeo sigue siendo temporal hasta que lo guardes en el álbum o lo
                descargues. Nada se sube a ningún servidor.
              </p>
            </section>
          ) : null}

          {!recordingUrl && !recordingNotice ? (
            <p className="karaoke-recording__note">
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
          : 'Para adultos: la cámara y la grabación opcional están desactivadas en el panel familiar. La canción y la misión funcionan sin pedir permisos. No se sube nada a ningún servidor.'}
      </p>
    </div>
  )
}
