import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from 'react'
import { resolveAlbumMediaType } from '../domain/album'
import {
  PHOTO_CAPTURE_MIME,
  PHOTO_CAPTURE_QUALITY,
  capturePhotoBlob,
  photoCaptureFileName,
  resolvePhotoCaptureCapability,
  type PhotoCaptureDeps,
} from '../domain/albumCapture'
import { getAsset } from '../domain/assets'
import { cameraConstraints } from '../domain/camera'
import { SPECIAL_DAY } from '../domain/special25'
import { captureErrorMessage } from './albumMessages'
import { AssetGlyph } from './AssetGlyph'

export interface Special25PhotoDraft {
  readonly blob: Blob
  readonly source: 'capture' | 'import'
  readonly fileName: string
}

export interface Special25PhotoSelection {
  readonly draft: Special25PhotoDraft
  readonly url: string
}

interface Special25PhotoStepProps {
  cameraEnabled: boolean
  photo: Special25PhotoSelection | null
  busy: boolean
  onSelect: (draft: Special25PhotoDraft) => void
  onClear: () => void
  onSend: () => void
  onFinishWithoutPhoto: () => void
}

type CameraState = 'idle' | 'requesting' | 'ready' | 'error'

function stopStream(stream: MediaStream | null): void {
  if (!stream) {
    return
  }

  for (const track of stream.getTracks()) {
    track.stop()
  }
}

function hasUserMediaSupport(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function'
  )
}

function hasCanvasPhotoSupport(): boolean {
  if (typeof document === 'undefined') {
    return false
  }

  try {
    return typeof document.createElement('canvas').toBlob === 'function'
  } catch {
    return false
  }
}

function errorName(error: unknown): string {
  return typeof error === 'object' && error !== null && 'name' in error
    ? String((error as { name: unknown }).name)
    : ''
}

function cameraErrorMessage(error: unknown): string {
  const name = errorName(error)

  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'No hay permiso para usar la cámara. Puedes elegir una foto de la galería o terminar sin enviar ninguna.'
  }

  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'Este dispositivo no tiene una cámara disponible. Puedes elegir una foto de la galería o terminar sin enviar ninguna.'
  }

  if (name === 'NotReadableError' || name === 'AbortError') {
    return 'La cámara está ocupada o no se puede leer ahora mismo. Cierra otras apps que la usen, elige una foto de la galería o termina sin enviar ninguna.'
  }

  return 'No se pudo abrir la cámara. Reinténtalo, elige una foto de la galería o termina sin enviar ninguna.'
}

/**
 * Child-facing photo step for the day 25 special.
 *
 * The camera is requested only after an explicit press and only when the
 * parental switch allows it. Leaving, closing, capturing or switching to the
 * gallery stops every track. The preview URL belongs to the parent panel, which
 * revokes it when the photo is replaced or the special unmounts.
 */
export function Special25PhotoStep({
  cameraEnabled,
  photo,
  busy,
  onSelect,
  onClear,
  onSend,
  onFinishWithoutPhoto,
}: Special25PhotoStepProps) {
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [cameraState, setCameraState] = useState<CameraState>('idle')
  const [cameraNotice, setCameraNotice] = useState<string | null>(null)
  const [galleryError, setGalleryError] = useState<string | null>(null)
  const [capturing, setCapturing] = useState(false)

  const mountedRef = useRef(true)
  const requestRef = useRef(0)
  const streamRef = useRef<MediaStream | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const capturingRef = useRef(false)

  const [capability] = useState(() =>
    resolvePhotoCaptureCapability(hasUserMediaSupport(), hasCanvasPhotoSupport()),
  )
  const cameraAvailable = cameraEnabled && capability === 'ready'

  const releaseCamera = useCallback(() => {
    requestRef.current += 1
    stopStream(streamRef.current)
    streamRef.current = null
    setStream(null)
    setCameraState('idle')
  }, [])

  const requestCamera = useCallback(async () => {
    if (!cameraAvailable) {
      return
    }

    releaseCamera()
    const requestId = requestRef.current

    setCameraNotice(null)
    setCameraState('requesting')

    try {
      const nextStream = await navigator.mediaDevices.getUserMedia(
        cameraConstraints('user', false),
      )

      if (!mountedRef.current || requestId !== requestRef.current) {
        stopStream(nextStream)
        return
      }

      streamRef.current = nextStream
      setStream(nextStream)
      setCameraState('ready')
    } catch (error) {
      if (!mountedRef.current || requestId !== requestRef.current) {
        return
      }

      streamRef.current = null
      setStream(null)
      setCameraState('error')
      setCameraNotice(cameraErrorMessage(error))
    }
  }, [cameraAvailable, releaseCamera])

  useEffect(() => {
    mountedRef.current = true

    return () => {
      mountedRef.current = false
      requestRef.current += 1
      stopStream(streamRef.current)
      streamRef.current = null
    }
  }, [])

  useEffect(() => {
    if (cameraEnabled) {
      return
    }

    // The parental switch is an external control: disabling it must close the
    // camera and stop its tracks immediately, so this state update is the
    // intended synchronization.
    // oxlint-disable-next-line react/set-state-in-effect
    releaseCamera()
  }, [cameraEnabled, releaseCamera])

  useEffect(() => {
    const video = videoRef.current

    if (!video) {
      return
    }

    video.srcObject = stream

    return () => {
      video.srcObject = null
    }
  }, [stream])

  async function handleCapture() {
    if (
      !cameraAvailable ||
      cameraState !== 'ready' ||
      capturing ||
      capturingRef.current ||
      photo
    ) {
      return
    }

    const video = videoRef.current

    if (!video) {
      setCameraNotice(captureErrorMessage('not-ready'))
      return
    }

    const deps: PhotoCaptureDeps<HTMLCanvasElement> = {
      createCanvas: () => {
        try {
          return document.createElement('canvas')
        } catch {
          return null
        }
      },
      drawFrame: (canvas, frame) => {
        const context = canvas.getContext('2d')

        if (!context) {
          return false
        }

        context.drawImage(frame.source as CanvasImageSource, 0, 0, canvas.width, canvas.height)
        return true
      },
      toBlob: (canvas, mimeType) =>
        new Promise<Blob | null>((resolve, reject) => {
          try {
            canvas.toBlob((blob) => resolve(blob), mimeType, PHOTO_CAPTURE_QUALITY)
          } catch (error) {
            reject(error)
          }
        }),
    }

    capturingRef.current = true
    setCapturing(true)
    setCameraNotice(null)

    const outcome = await capturePhotoBlob(
      {
        source: video,
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
      },
      deps,
      PHOTO_CAPTURE_MIME,
    )

    capturingRef.current = false

    if (!mountedRef.current) {
      return
    }

    setCapturing(false)

    if (!outcome.ok) {
      // Keep the live camera so the child can simply try again.
      setCameraNotice(captureErrorMessage(outcome.code))
      return
    }

    releaseCamera()
    onSelect({
      blob: outcome.blob,
      source: 'capture',
      fileName: photoCaptureFileName(
        SPECIAL_DAY,
        outcome.blob.type || PHOTO_CAPTURE_MIME,
        new Date(),
      ),
    })
  }

  function handleGallery(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''

    if (!file) {
      return
    }

    const resolved = resolveAlbumMediaType(file.type, file.name)

    if (!resolved || resolved.kind !== 'photo') {
      setGalleryError(
        'Ese archivo no es una foto compatible. Elige una imagen de la galería.',
      )
      return
    }

    setGalleryError(null)
    setCameraNotice(null)
    releaseCamera()
    onSelect({
      blob: file,
      source: 'import',
      fileName:
        file.name.trim().length > 0
          ? file.name
          : photoCaptureFileName(SPECIAL_DAY, resolved.mimeType, new Date()),
    })
  }

  function handleRetake() {
    if (busy) {
      return
    }

    onClear()
    setGalleryError(null)
    setCameraNotice(null)

    if (cameraAvailable) {
      void requestCamera()
    }
  }

  function handleFinishWithoutPhoto() {
    if (busy) {
      return
    }

    releaseCamera()
    onFinishWithoutPhoto()
  }

  function handleSend() {
    if (!photo || busy) {
      return
    }

    releaseCamera()
    onSend()
  }

  return (
    <div className="special25-photo">
      {photo ? (
        <>
          <figure className="special25-photo__preview">
            <img
              src={photo.url}
              alt="Vista previa de la foto de los regalos de Navidad"
            />
          </figure>

          <div className="special25-photo__actions">
            <button
              type="button"
              className="button button--primary"
              disabled={busy}
              onClick={handleSend}
            >
              {busy ? 'Preparando el sobre…' : 'Enviar al Polo Norte'}
            </button>
            <button
              type="button"
              className="button button--secondary"
              disabled={busy}
              onClick={handleRetake}
            >
              Repetir
            </button>
            <button
              type="button"
              className="button button--secondary"
              disabled={busy}
              onClick={handleFinishWithoutPhoto}
            >
              Terminar sin enviar foto
            </button>
          </div>
        </>
      ) : (
        <>
          {cameraState === 'ready' && stream ? (
            <div className="special25-photo__stage">
              <video
                ref={videoRef}
                className="special25-photo__camera"
                autoPlay
                muted
                playsInline
                aria-label="Vista previa de la cámara para la foto de los regalos"
              />
              <div className="special25-photo__actions">
                <button
                  type="button"
                  className="button button--primary"
                  disabled={capturing}
                  onClick={() => void handleCapture()}
                >
                  <AssetGlyph asset={getAsset('album.photo')} label={false} />
                  {capturing ? 'Capturando…' : 'Hacer la foto'}
                </button>
                <button
                  type="button"
                  className="button button--secondary"
                  disabled={capturing}
                  onClick={releaseCamera}
                >
                  Cerrar cámara
                </button>
              </div>
            </div>
          ) : (
            <div className="special25-photo__choices">
              <button
                type="button"
                className="button button--primary"
                disabled={!cameraAvailable || cameraState === 'requesting'}
                onClick={() => void requestCamera()}
              >
                <AssetGlyph asset={getAsset('album.photo')} label={false} />
                {cameraState === 'requesting' ? 'Abriendo cámara…' : 'Hacer una foto'}
              </button>
              <button
                type="button"
                className="button button--secondary"
                onClick={() => fileInputRef.current?.click()}
              >
                <AssetGlyph asset={getAsset('album.import')} label={false} />
                Elegir de la galería
              </button>
            </div>
          )}

          <input
            ref={fileInputRef}
            className="special25-photo__input"
            type="file"
            accept="image/*"
            onChange={handleGallery}
            aria-label="Elegir una foto de los regalos desde la galería"
          />

          {!cameraEnabled ? (
            <div className="notice notice--info" role="status">
              <p>
                <strong>La cámara está desactivada en el panel familiar.</strong> Puedes
                elegir una foto de la galería o terminar sin enviar ninguna.
              </p>
            </div>
          ) : capability !== 'ready' ? (
            <div className="notice notice--warning" role="status">
              <p>
                {capability === 'no-user-media'
                  ? 'Este navegador no ofrece cámara. Puedes elegir una foto de la galería o terminar sin enviar ninguna.'
                  : 'Este navegador no puede preparar fotos desde la cámara. Puedes elegir una foto de la galería o terminar sin enviar ninguna.'}
              </p>
            </div>
          ) : null}

          {cameraNotice ? (
            <p className="notice notice--warning" role="status">
              {cameraNotice}
            </p>
          ) : null}

          {galleryError ? (
            <p className="notice notice--warning" role="alert">
              {galleryError}
            </p>
          ) : null}

          <div className="special25-photo__actions">
            <button
              type="button"
              className="button button--secondary"
              onClick={handleFinishWithoutPhoto}
            >
              Terminar sin enviar foto
            </button>
          </div>
        </>
      )}

      <p className="special25-photo__note">
        La foto se queda en este dispositivo. No se sube a ningún servidor. Al cerrar
        esta vista se libera la cámara.
      </p>
    </div>
  )
}
