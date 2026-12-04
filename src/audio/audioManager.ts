/**
 * Browser audio manager.
 *
 * Responsibilities:
 * - create or resume the `AudioContext` only from a user interaction;
 * - play catalog music, voice and effects without blocking game logic;
 * - apply the pure `resolveAudioMix` gains, including music ducking while a
 *   voice is audible;
 * - stop mission-scoped audio on unmount and release every node on `stopAll`;
 * - stay silent and report a clear message when the browser, autoplay policy or
 *   an audio asset fails. No game depends on audio to be playable.
 *
 * This module is the only place that touches Web Audio or loads audio files.
 */
import {
  audioEntryDurationSeconds,
  getAudio,
  isAudioId,
  type AudioChannel,
  type AudioEntry,
  type AudioId,
  type AudioTone,
  type FileAudioEntry,
} from '../domain/audioCatalog'
import { getAudioEvent, type AudioEventId } from '../domain/audioEvents'
import { planVoiceRequest, type VoiceSlot } from '../domain/audioTimeline'
import {
  DEFAULT_AUDIO_PREFERENCES,
  resolveAudioMix,
  type AudioPreferences,
} from '../domain/audioPreferences'
import { resolveAssetPath } from '../domain/assetPath'
import {
  RECORDING_CONTEXT_RESUME_TIMEOUT_MS,
  RECORDING_KEEP_ALIVE_GAIN,
} from '../domain/recording'

export type AudioStatus = 'idle' | 'running' | 'suspended' | 'unsupported' | 'error'

export interface AudioSnapshot {
  readonly status: AudioStatus
  readonly message: string | null
}

export interface AudioPlayOptions {
  /** Overrides the current scope; useful for app-level sounds inside a mission. */
  readonly scope?: string
  /** Extra gain multiplier, from 0 to 1. */
  readonly gain?: number
}

export interface RecordingLimiterOptions {
  readonly thresholdDb: number
  readonly kneeDb: number
  readonly ratio: number
  readonly attackSeconds: number
  readonly releaseSeconds: number
}

export interface RecordingMixOptions {
  /** Microphone tap gain, from 0 to 1. */
  readonly microphoneGain: number
  /** Music tap gain applied on top of the live channel gain, from 0 to 1. */
  readonly musicGain: number
  /** Voice tap gain applied on top of the live channel gain, from 0 to 1. */
  readonly voiceGain: number
  /** Optional limiter that protects the summed taps from clipping. */
  readonly limiter?: RecordingLimiterOptions
}

/**
 * A recorder-ready audio track built from the live music/voice channels plus
 * the camera microphone. `stop` disconnects the extra graph without touching
 * the shared playback channels or closing the manager context.
 */
export interface RecordingMix {
  readonly stream: MediaStream
  /**
   * Resolves once the shared playback context is running. A caller must not
   * start a `MediaRecorder` before this returns `true`, otherwise the
   * destination track can be silent. Returns `false` when the context cannot be
   * activated, so the caller can use a safe fallback.
   */
  ensureRunning(): Promise<boolean>
  stop(): void
}

/** Result of a voice request. Only one locution can be audible at a time. */
export type VoicePlaybackState = 'started' | 'queued' | 'ignored'

interface ActiveSource {
  readonly scope: string
  readonly channel: AudioChannel
  stop(): void
}

interface CurrentVoice {
  readonly id: string
  readonly scope: string
  readonly startedAtMs: number
  readonly durationSeconds: number | null
  stop(): void
}

interface QueuedVoice {
  readonly id: string
  readonly entry: AudioEntry
  readonly scope: string
  readonly options: AudioPlayOptions
}

interface MusicSource {
  readonly scope: string
  stop(): void
}

interface OneShotLifecycle {
  /** A voice stopped before its asset finished loading must not start later. */
  isCancelled?(): boolean
  onStart?(stop: () => void): void
  onEnd?(): void
}

interface ScheduleToneOptions {
  readonly extraGain?: number
  /** Music patterns manage their own registry. */
  readonly register?: boolean
  readonly onEnded?: () => void
}

type AudioContextConstructor = new () => AudioContext

const INITIAL_SNAPSHOT: AudioSnapshot = { status: 'idle', message: null }
const LOOKAHEAD_SECONDS = 0.05
const DEFAULT_SCOPE = 'app'

/**
 * Planners and engines may attach the manager to a test harness later. Today
 * the app uses this single instance; `createAudioManager` keeps construction
 * explicit and avoids hidden module state beyond the exported singleton.
 */
export class AudioManager {
  private context: AudioContext | null = null
  private channels: Record<AudioChannel, GainNode> | null = null
  private preferences: AudioPreferences = { ...DEFAULT_AUDIO_PREFERENCES }
  private snapshot: AudioSnapshot = INITIAL_SNAPSHOT
  private readonly listeners = new Set<() => void>()
  private readonly activeSources = new Set<ActiveSource>()
  private readonly voiceIdleListeners = new Set<() => void>()
  private readonly voiceActivityListeners = new Set<(active: boolean) => void>()
  private readonly bufferCache = new Map<string, AudioBuffer>()
  private currentMusic: MusicSource | null = null
  private currentVoice: CurrentVoice | null = null
  private queuedVoice: QueuedVoice | null = null
  /**
   * Day 1 owns a choreographed track. During the statue phase the music must be
   * silent without losing its position in the timeline, so the music channel is
   * gated instead of stopping the source. A new track always clears the gate.
   */
  private musicPaused = false
  private musicSession = 0
  private currentScope = DEFAULT_SCOPE
  private voiceActivityActive = false
  private disposed = false

  public readonly getSnapshot = (): AudioSnapshot => this.snapshot

  public readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /**
   * Notifies when no active or queued locution remains. A screen transition can
   * wait for the real playback end instead of approximating it from declared
   * durations, so a long file is never cut.
   */
  public readonly onVoiceIdle = (listener: () => void): (() => void) => {
    this.voiceIdleListeners.add(listener)
    return () => {
      this.voiceIdleListeners.delete(listener)
    }
  }

  /**
   * Notifies when an audible voice source starts or ends. Consumers that play
   * their own media (the day 7 instrumental) use it to duck that media only
   * while a real locution is sounding, not merely when a voice is queued.
   * The listener is called immediately with the current value.
   */
  public readonly onVoiceActivity = (
    listener: (active: boolean) => void,
  ): (() => void) => {
    this.voiceActivityListeners.add(listener)
    listener(this.isVoiceActive())
    return () => {
      this.voiceActivityListeners.delete(listener)
    }
  }

  /** True while at least one voice source is actually sounding. */
  public isVoiceActive(): boolean {
    return [...this.activeSources].some(
      (source) => source.channel === 'voice',
    )
  }

  /** True while a voice is active or queued, even before its file starts. */
  public hasVoice(): boolean {
    return this.currentVoice !== null || this.queuedVoice !== null
  }

  public setPreferences(preferences: AudioPreferences): void {
    this.preferences = preferences
    this.applyGains()
  }

  /**
   * Creates or resumes the context. Call it synchronously from a user gesture
   * (a click, tap or key press) so the autoplay policy can allow playback.
   */
  public async unlock(): Promise<AudioStatus> {
    const context = this.ensureContext()

    if (!context) {
      return this.snapshot.status
    }

    try {
      if (context.state === 'suspended') {
        await context.resume()
      }

      if (context.state === 'running') {
        this.emit({ status: 'running', message: null })
        this.applyGains()
        return 'running'
      }

      this.emit({
        status: 'suspended',
        message:
          'El navegador ha bloqueado el audio. Pulsa un botón de sonido para activarlo.',
      })
      return 'suspended'
    } catch {
      this.emit({
        status: 'error',
        message: 'No se pudo iniciar el audio. Puedes seguir jugando en silencio.',
      })
      return 'error'
    }
  }

  /**
   * Plays a semantic event through its catalog mapping.
   *
   * The UI never passes cue ids, so replacing a provisional cue with an
   * authorized recording changes the mapping and the catalog, not the caller.
   */
  public playEvent(id: AudioEventId, options: AudioPlayOptions = {}): void {
    const event = getAudioEvent(id)

    if (event.delivery === 'effect') {
      this.playEffect(event.cue, options)
      return
    }

    if (event.delivery === 'voice') {
      this.playVoice(event.cue, options)
      return
    }

    this.playMusic(event.cue, options)
  }

  /** Effects are fire-and-forget: callers never wait for them to finish. */
  public playEffect(id: AudioId, options: AudioPlayOptions = {}): void {
    this.playEffectEntry(getAudio(id) as AudioEntry, options)
  }

  /** Plays a published final MP3 as a fire-and-forget effect. */
  public playFileEffect(
    entry: FileAudioEntry,
    options: AudioPlayOptions = {},
  ): void {
    this.playEffectEntry(entry, options)
  }

  private playEffectEntry(entry: AudioEntry, options: AudioPlayOptions): void {
    if (entry.channel !== 'effects') {
      return
    }

    this.playOneShot(entry, this.resolveScope(options), options.gain)
  }

  /**
   * Plays a voice cue without overlapping another locution.
   *
   * An identical active or queued cue is ignored, a different cue waits for the
   * current one to end, and a silent placeholder never occupies the voice slot.
   * The music channel keeps ducking only while an audible voice source exists.
   */
  public playVoice(id: AudioId, options: AudioPlayOptions = {}): VoicePlaybackState {
    return this.playVoiceEntry(id, getAudio(id) as AudioEntry, options)
  }

  /**
   * Plays a published final MP3 as a voice cue. The entry is a `file` entry
   * whose `src` is relative to `public/`; the single-voice queue, ducking and
   * failure handling are identical to a synthesized catalog voice cue.
   */
  public playFileVoice(
    entry: FileAudioEntry,
    options: AudioPlayOptions = {},
  ): VoicePlaybackState {
    return this.playVoiceEntry(entry.src, entry, options)
  }

  private playVoiceEntry(
    id: string,
    entry: AudioEntry,
    options: AudioPlayOptions,
  ): VoicePlaybackState {
    if (entry.channel !== 'voice' || entry.kind === 'silent') {
      return 'ignored'
    }

    const scope = this.resolveScope(options)
    const action = planVoiceRequest({
      active: this.voiceSlot(),
      queuedId: this.queuedVoice?.id ?? null,
      requestedId: id,
      nowMs: Date.now(),
    })

    if (action === 'ignore') {
      return 'ignored'
    }

    if (action === 'queue') {
      this.queuedVoice = { id, entry, scope, options: { ...options } }
      return 'queued'
    }

    // Only the real playback end releases the slot, so a declared duration can
    // never truncate a locution. The pure planner still accepts declared
    // windows for scheduling and tests.
    this.startVoice(id, entry, scope, options)
    return 'started'
  }

  /** Starts a music cue, replacing any current one. */
  public playMusic(id: AudioId, options: AudioPlayOptions = {}): void {
    this.playMusicEntry(getAudio(id) as AudioEntry, options)
  }

  /** Starts a published final MP3 as music, replacing any current cue. */
  public playFileMusic(
    entry: FileAudioEntry,
    options: AudioPlayOptions = {},
  ): void {
    this.playMusicEntry(entry, options)
  }

  private playMusicEntry(entry: AudioEntry, options: AudioPlayOptions): void {
    if (entry.channel !== 'music') {
      return
    }

    this.stopMusic()
    this.musicPaused = false
    const context = this.ensureContext()

    if (!context || !this.channels) {
      return
    }

    const scope = this.resolveScope(options)
    const session = ++this.musicSession
    const destination = this.channels.music
    let stopImpl: () => void = () => undefined

    const musicSource: MusicSource = {
      scope,
      stop: () => {
        stopImpl()
        if (this.currentMusic === musicSource) {
          this.currentMusic = null
        }
        this.applyGains()
      },
    }

    const start = () => {
      if (!this.context || session !== this.musicSession) {
        return
      }

      if (entry.kind === 'silent') {
        return
      }

      if (entry.kind === 'file') {
        void this.startFileMusic(context, entry, destination, session, (stop) => {
          stopImpl = stop
        })
        return
      }

      const cycles = new Set<ActiveSource>()
      let timer: number | null = null

      const playCycle = () => {
        const source = this.scheduleTones(
          context,
          entry.tones,
          destination,
          scope,
          'music',
          {
            extraGain: options.gain,
            register: false,
            onEnded: () => {
              cycles.delete(source)
            },
          },
        )
        cycles.add(source)
      }

      playCycle()

      if (entry.loopSeconds && entry.loopSeconds > 0) {
        timer = window.setInterval(playCycle, entry.loopSeconds * 1000)
      }

      stopImpl = () => {
        if (timer !== null) {
          window.clearInterval(timer)
          timer = null
        }
        for (const cycle of cycles) {
          cycle.stop()
        }
        cycles.clear()
      }
    }

    this.currentMusic = musicSource

    if (context.state === 'running') {
      this.emit({ status: 'running', message: null })
      start()
      return
    }

    void this.resumeContext(context).then((running) => {
      if (running) {
        start()
      }
    })
  }

  public stopMusic(): void {
    this.musicSession += 1
    this.musicPaused = false
    const music = this.currentMusic
    this.currentMusic = null
    music?.stop()
  }

  /**
   * Silences the music channel while the current track keeps its position.
   * Used by the day 1 choreography so the statue pause never desynchronises the
   * later cues. No-op when no music is playing.
   */
  public pauseMusic(): void {
    if (this.musicPaused) {
      return
    }

    this.musicPaused = true
    this.applyGains()
  }

  /** Restores the music channel after `pauseMusic`. */
  public resumeMusic(): void {
    if (!this.musicPaused) {
      return
    }

    this.musicPaused = false
    this.applyGains()
  }

  /**
   * Builds a recorder-ready stream from the live music and voice channels plus
   * an optional microphone stream.
   *
   * Connecting the existing channel gain nodes to an extra destination keeps
   * normal speaker playback untouched. The taps therefore carry the same
   * volume, mute, statue-pause and voice-ducking state the child hears, while
   * the limiter stops the summed microphone + music + voice from clipping.
   *
   * Returns `null` when Web Audio is unavailable or the graph cannot be built;
   * callers then keep the previous microphone-only recording path.
   */
  public createRecordingMix(
    microphoneStream: MediaStream | null,
    options: RecordingMixOptions,
  ): RecordingMix | null {
    const context = this.ensureContext()

    if (!context || !this.channels) {
      return null
    }

    let destination: MediaStreamAudioDestinationNode

    try {
      destination = context.createMediaStreamDestination()
    } catch {
      return null
    }

    const gains: GainNode[] = []
    let microphoneSource: MediaStreamAudioSourceNode | null = null
    let limiter: DynamicsCompressorNode | null = null
    let keepAliveOscillator: OscillatorNode | null = null
    let keepAliveGain: GainNode | null = null
    let stopped = false

    const cleanup = () => {
      if (stopped) {
        return
      }

      stopped = true

      if (keepAliveOscillator) {
        try {
          keepAliveOscillator.stop()
        } catch {
          // Already stopped.
        }

        try {
          keepAliveOscillator.disconnect()
        } catch {
          // Already disconnected.
        }
      }

      if (keepAliveGain) {
        try {
          keepAliveGain.disconnect()
        } catch {
          // Already disconnected.
        }
      }

      for (const gain of gains) {
        try {
          gain.disconnect()
        } catch {
          // Already disconnected.
        }
      }

      if (microphoneSource) {
        try {
          microphoneSource.disconnect()
        } catch {
          // Already disconnected.
        }
      }

      if (limiter) {
        try {
          limiter.disconnect()
        } catch {
          // Already disconnected.
        }
      }

      for (const track of destination.stream.getTracks()) {
        try {
          track.stop()
        } catch {
          // The recorder already released the track.
        }
      }
    }

    const tap = (source: AudioNode, value: number) => {
      const gain = context.createGain()
      gain.gain.value = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0))
      source.connect(gain)
      gain.connect(limiter as DynamicsCompressorNode)
      gains.push(gain)
    }

    try {
      limiter = context.createDynamicsCompressor()

      if (options.limiter) {
        limiter.threshold.value = options.limiter.thresholdDb
        limiter.knee.value = options.limiter.kneeDb
        limiter.ratio.value = options.limiter.ratio
        limiter.attack.value = options.limiter.attackSeconds
        limiter.release.value = options.limiter.releaseSeconds
      }

      limiter.connect(destination)

      tap(this.channels.music, options.musicGain)
      tap(this.channels.voice, options.voiceGain)

      const audioTracks = microphoneStream?.getAudioTracks() ?? []

      if (audioTracks.length > 0 && options.microphoneGain > 0) {
        microphoneSource = context.createMediaStreamSource(new MediaStream(audioTracks))
        tap(microphoneSource, options.microphoneGain)
      }

      // An idle destination can stop producing samples on some browsers. The
      // inaudible oscillator keeps the graph alive for the whole recording and
      // is stopped/disconnected by `cleanup`.
      keepAliveOscillator = context.createOscillator()
      keepAliveGain = context.createGain()
      keepAliveOscillator.type = 'sine'
      keepAliveOscillator.frequency.value = 440
      keepAliveGain.gain.value = RECORDING_KEEP_ALIVE_GAIN
      keepAliveOscillator.connect(keepAliveGain)
      keepAliveGain.connect(destination)
      keepAliveOscillator.start()
    } catch {
      cleanup()
      return null
    }

    const ensureRunning = (): Promise<boolean> => {
      if (stopped) {
        return Promise.resolve(false)
      }

      if (context.state === 'running') {
        return Promise.resolve(true)
      }

      // `resume()` may stay pending when it is not allowed by the autoplay
      // policy. A bounded wait lets the caller fall back instead of hanging.
      return new Promise<boolean>((resolve) => {
        let settled = false
        const finish = (running: boolean) => {
          if (settled) {
            return
          }

          settled = true
          resolve(!stopped && running)
        }
        const timer = window.setTimeout(() => {
          finish(context.state === 'running')
        }, RECORDING_CONTEXT_RESUME_TIMEOUT_MS)

        context.resume().then(
          () => {
            window.clearTimeout(timer)
            finish(context.state === 'running')
          },
          () => {
            window.clearTimeout(timer)
            finish(false)
          },
        )
      })
    }

    return { stream: destination.stream, ensureRunning, stop: cleanup }
  }

  public stopVoice(): void {
    const voice = this.currentVoice
    this.currentVoice = null
    this.queuedVoice = null
    voice?.stop()

    for (const source of [...this.activeSources]) {
      if (source.channel === 'voice') {
        source.stop()
      }
    }

    this.notifyVoiceIdle()
  }

  /** Audio played inside this scope is stopped by the matching `exitScope`. */
  public enterScope(scope: string): void {
    this.currentScope = scope
  }

  public exitScope(scope: string): void {
    if (this.currentMusic?.scope === scope) {
      this.stopMusic()
    }

    if (this.currentVoice?.scope === scope) {
      const voice = this.currentVoice
      this.currentVoice = null
      voice.stop()
    }

    if (this.queuedVoice?.scope === scope) {
      this.queuedVoice = null
    }

    for (const source of [...this.activeSources]) {
      if (source.scope === scope) {
        source.stop()
      }
    }

    if (this.currentScope === scope) {
      this.currentScope = DEFAULT_SCOPE
    }

    this.notifyVoiceIdle()
  }

  public stopAll(): void {
    this.stopMusic()

    const voice = this.currentVoice
    this.currentVoice = null
    this.queuedVoice = null
    voice?.stop()

    for (const source of [...this.activeSources]) {
      source.stop()
    }

    this.activeSources.clear()
    this.currentScope = DEFAULT_SCOPE
    this.applyGains()
    this.notifyVoiceIdle()
  }

  public dispose(): void {
    this.stopAll()
    this.disposed = true

    const context = this.context
    this.context = null
    this.channels = null
    this.bufferCache.clear()

    if (context && context.state !== 'closed') {
      void context.close().catch(() => undefined)
    }
  }

  private resolveScope(options: AudioPlayOptions): string {
    return options.scope ?? this.currentScope
  }

  private voiceSlot(): VoiceSlot | null {
    if (!this.currentVoice) {
      return null
    }

    return {
      id: this.currentVoice.id,
      // A decoded or synthesized source releases the slot on its end event.
      endsAtMs: null,
    }
  }

  private startVoice(
    id: string,
    entry: AudioEntry,
    scope: string,
    options: AudioPlayOptions,
  ): void {
    let cancelled = false
    const voice: CurrentVoice = {
      id,
      scope,
      startedAtMs: Date.now(),
      durationSeconds: audioEntryDurationSeconds(entry),
      stop: () => {
        cancelled = true
      },
    }

    this.currentVoice = voice

    this.playOneShot(entry, scope, options.gain, {
      isCancelled: () => cancelled,
      onStart: (stop) => {
        voice.stop = () => {
          cancelled = true
          stop()
        }

        if (cancelled) {
          voice.stop()
        }
      },
      onEnd: () => {
        this.finishVoice(voice)
      },
    })
  }

  private finishVoice(voice: CurrentVoice): void {
    if (this.currentVoice !== voice) {
      return
    }

    this.currentVoice = null
    const queued = this.queuedVoice
    this.queuedVoice = null

    if (!queued) {
      this.notifyVoiceIdle()
      return
    }

    this.startVoice(queued.id, queued.entry, queued.scope, queued.options)
  }

  private notifyVoiceIdle(): void {
    if (this.currentVoice || this.queuedVoice) {
      return
    }

    for (const listener of [...this.voiceIdleListeners]) {
      listener()
    }
  }

  /**
   * Milliseconds covered by the declared manifest durations of the active and
   * queued locutions. It lets a screen transition wait for a narration without
   * depending on the real decoded length, which is still authoritative: the
   * manager never truncates a locution, and this value only delays a change.
   */
  public voiceBusyMs(): number {
    const now = Date.now()
    const current = this.currentVoice
    const currentRemaining =
      current && current.durationSeconds !== null
        ? Math.max(
            0,
            current.startedAtMs + current.durationSeconds * 1000 - now,
          )
        : 0
    const queued = this.queuedVoice?.entry
    const queuedDuration = queued
      ? (audioEntryDurationSeconds(queued) ?? 0) * 1000
      : 0

    return currentRemaining + queuedDuration
  }

  private ensureContext(): AudioContext | null {
    if (this.disposed) {
      return null
    }

    if (this.context && this.context.state !== 'closed') {
      return this.context
    }

    if (this.context) {
      // The browser closed the context (reclaim or page lifecycle). Drop any
      // source that belonged to it before creating a fresh graph.
      this.context = null
      this.channels = null
      this.stopAll()
    }

    const Constructor = getAudioContextConstructor()

    if (!Constructor) {
      this.emit({
        status: 'unsupported',
        message:
          'Este navegador no puede reproducir audio. Todas las actividades siguen disponibles en silencio.',
      })
      return null
    }

    try {
      const context = new Constructor()
      const music = context.createGain()
      const voice = context.createGain()
      const effects = context.createGain()

      music.connect(context.destination)
      voice.connect(context.destination)
      effects.connect(context.destination)

      this.context = context
      this.channels = { music, voice, effects }
      this.applyGains()

      context.onstatechange = () => {
        if (this.context !== context || this.disposed) {
          return
        }

        if (context.state === 'running') {
          this.emit({ status: 'running', message: null })
        } else if (context.state === 'suspended') {
          this.emit({
            status: 'suspended',
            message:
              'El navegador ha suspendido el audio. Pulsa un botón de sonido para reanudarlo.',
          })
        }
      }

      return context
    } catch {
      this.emit({
        status: 'error',
        message: 'No se pudo iniciar el audio. Puedes seguir jugando en silencio.',
      })
      return null
    }
  }

  private async resumeContext(context: AudioContext): Promise<boolean> {
    try {
      if (context.state === 'suspended') {
        await context.resume()
      }

      if (context.state === 'running') {
        this.emit({ status: 'running', message: null })
        this.applyGains()
        return true
      }

      this.emit({
        status: 'suspended',
        message:
          'El navegador ha bloqueado el audio. Pulsa un botón de sonido para activarlo.',
      })
      return false
    } catch {
      this.emit({
        status: 'error',
        message: 'No se pudo iniciar el audio. Puedes seguir jugando en silencio.',
      })
      return false
    }
  }

  private playOneShot(
    entry: AudioEntry,
    scope: string,
    extraGain?: number,
    lifecycle?: OneShotLifecycle,
  ): void {
    if (entry.kind === 'silent') {
      lifecycle?.onEnd?.()
      return
    }

    const context = this.ensureContext()

    if (!context || !this.channels) {
      lifecycle?.onEnd?.()
      return
    }

    const destination = this.channels[entry.channel]

    const start = () => {
      if (!this.context || !this.channels) {
        lifecycle?.onEnd?.()
        return
      }

      if (entry.kind === 'file') {
        void this.playFileOnce(
          context,
          entry,
          destination,
          scope,
          extraGain,
          lifecycle,
        )
        return
      }

      const source = this.scheduleTones(
        context,
        entry.tones,
        destination,
        scope,
        entry.channel,
        {
          extraGain,
          onEnded: lifecycle?.onEnd,
        },
      )

      if (lifecycle?.isCancelled?.()) {
        source.stop()
        return
      }

      lifecycle?.onStart?.(() => source.stop())
    }

    if (context.state === 'running') {
      this.emit({ status: 'running', message: null })
      start()
      return
    }

    void this.resumeContext(context).then((running) => {
      if (running) {
        start()
      } else {
        lifecycle?.onEnd?.()
      }
    })
  }

  private scheduleTones(
    context: AudioContext,
    tones: readonly AudioTone[],
    destination: AudioNode,
    scope: string,
    channel: AudioChannel,
    options: ScheduleToneOptions = {},
  ): ActiveSource {
    const register = options.register ?? true
    const extraGain = options.extraGain ?? 1
    const oscillators: OscillatorNode[] = []
    const gains: GainNode[] = []
    const base = context.currentTime + LOOKAHEAD_SECONDS
    let remaining = Math.max(1, tones.length)
    let finished = false

    const source: ActiveSource = {
      scope,
      channel,
      stop: () => {
        for (const oscillator of oscillators) {
          try {
            oscillator.stop()
          } catch {
            // Already stopped; finishing below is still safe.
          }
        }
        finish()
      },
    }

    const finish = () => {
      if (finished) {
        return
      }

      finished = true

      if (register) {
        this.activeSources.delete(source)
      }

      for (const gain of gains) {
        try {
          gain.disconnect()
        } catch {
          // Disconnecting an already-disconnected node is harmless.
        }
      }

      this.applyGains()
      options.onEnded?.()
    }

    for (const tone of tones) {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      const start = base + Math.max(0, tone.start ?? 0)
      const duration = Math.max(0.03, tone.duration)
      const peak = Math.max(
        0.0001,
        Math.min(1, (tone.gain ?? 0.5) * extraGain),
      )

      oscillator.type = tone.wave ?? 'sine'
      oscillator.frequency.setValueAtTime(tone.frequency, start)
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(
        peak,
        start + Math.min(0.02, duration / 2),
      )
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
      oscillator.connect(gain)
      gain.connect(destination)
      oscillator.start(start)
      oscillator.stop(start + duration + 0.03)
      oscillators.push(oscillator)
      gains.push(gain)

      oscillator.onended = () => {
        remaining -= 1

        if (remaining <= 0) {
          finish()
        }
      }
    }

    if (register) {
      this.activeSources.add(source)
    }

    this.applyGains()
    return source
  }

  private async playFileOnce(
    context: AudioContext,
    entry: Extract<AudioEntry, { kind: 'file' }>,
    destination: AudioNode,
    scope: string,
    extraGain?: number,
    lifecycle?: OneShotLifecycle,
  ): Promise<void> {
    const buffer = await this.loadBuffer(context, entry)

    if (
      !buffer ||
      this.context !== context ||
      lifecycle?.isCancelled?.()
    ) {
      lifecycle?.onEnd?.()
      return
    }

    try {
      const node = context.createBufferSource()
      const gain = context.createGain()
      gain.gain.value = extraGain ?? 1
      node.buffer = buffer
      node.connect(gain)
      gain.connect(destination)

      let finished = false

      const active: ActiveSource = {
        scope,
        channel: entry.channel,
        stop: () => {
          try {
            node.stop()
          } catch {
            // A one-shot that already ended needs no extra stop.
          }
          finish()
        },
      }

      const finish = () => {
        if (finished) {
          return
        }

        finished = true
        this.activeSources.delete(active)

        try {
          gain.disconnect()
        } catch {
          // Already disconnected.
        }

        this.applyGains()
        lifecycle?.onEnd?.()
      }

      node.onended = finish
      this.activeSources.add(active)
      this.applyGains()
      node.start()
      lifecycle?.onStart?.(active.stop)
    } catch {
      this.reportAssetFailure()
      lifecycle?.onEnd?.()
    }
  }

  private async startFileMusic(
    context: AudioContext,
    entry: Extract<AudioEntry, { kind: 'file' }>,
    destination: AudioNode,
    session: number,
    setStop: (stop: () => void) => void,
  ): Promise<void> {
    const buffer = await this.loadBuffer(context, entry)

    if (!buffer || this.context !== context || session !== this.musicSession) {
      return
    }

    try {
      const node = context.createBufferSource()
      const gain = context.createGain()
      node.buffer = buffer
      node.loop = true
      node.connect(gain)
      gain.connect(destination)
      node.start()
      setStop(() => {
        try {
          node.stop()
        } catch {
          // Already stopped.
        }
        try {
          gain.disconnect()
        } catch {
          // Already disconnected.
        }
      })
    } catch {
      this.reportAssetFailure()
    }
  }

  private async loadBuffer(
    context: AudioContext,
    entry: Extract<AudioEntry, { kind: 'file' }>,
  ): Promise<AudioBuffer | null> {
    const cached = this.bufferCache.get(entry.src)

    if (cached) {
      return cached
    }

    try {
      // Final entries stay `public/`-relative, so Vite's base path still
      // applies to the published asset.
      const url = entry.src.startsWith('/')
        ? entry.src
        : resolveAssetPath(entry.src)
      const response = await fetch(url)

      if (!response.ok) {
        throw new Error('Audio asset request failed.')
      }

      const data = await response.arrayBuffer()
      const buffer = await context.decodeAudioData(data)
      this.bufferCache.set(entry.src, buffer)
      return buffer
    } catch {
      this.reportAssetFailure()
      return null
    }
  }

  private applyGains(): void {
    if (!this.channels) {
      return
    }

    const voiceActive = [...this.activeSources].some(
      (source) => source.channel === 'voice',
    )
    this.setVoiceActivity(voiceActive)
    const mix = resolveAudioMix(this.preferences, { voiceActive })

    this.setGain(this.channels.music, this.musicPaused ? 0 : mix.music)
    this.setGain(this.channels.voice, mix.voice)
    this.setGain(this.channels.effects, mix.effects)
  }

  private setVoiceActivity(active: boolean): void {
    if (this.voiceActivityActive === active) {
      return
    }

    this.voiceActivityActive = active

    for (const listener of [...this.voiceActivityListeners]) {
      listener(active)
    }
  }

  private setGain(node: GainNode, value: number): void {
    try {
      node.gain.setTargetAtTime(value, node.context.currentTime, 0.02)
    } catch {
      try {
        node.gain.value = value
      } catch {
        // A closed context cannot receive gain updates.
      }
    }
  }

  private reportAssetFailure(): void {
    this.emit({
      message:
        'No se pudo cargar un audio. La actividad continúa en silencio y sin bloquear el juego.',
    })
  }

  private emit(patch: Partial<AudioSnapshot>): void {
    const next: AudioSnapshot = {
      status: patch.status ?? this.snapshot.status,
      message: patch.message !== undefined ? patch.message : this.snapshot.message,
    }

    if (next.status === this.snapshot.status && next.message === this.snapshot.message) {
      return
    }

    this.snapshot = next

    for (const listener of this.listeners) {
      listener()
    }
  }
}

function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') {
    return null
  }

  const typedWindow = window as Window & {
    webkitAudioContext?: AudioContextConstructor
  }

  return window.AudioContext ?? typedWindow.webkitAudioContext ?? null
}

export const audioManager = new AudioManager()

export { isAudioId }
