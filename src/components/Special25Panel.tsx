import { useEffect, useRef, useState } from 'react'
import { playSpecialEvent } from '../audio/audioPackBridge'
import type { AlbumMediaMetadata } from '../domain/album'
import { getAsset } from '../domain/assets'
import {
  SPECIAL25_FAREWELL_WITHOUT_PHOTO,
  SPECIAL25_FAREWELL_WITH_PHOTO,
  SPECIAL25_MESSAGE,
  SPECIAL25_PHYSICAL_KEEPSAKE_NOTE,
  SPECIAL25_PHOTO_REQUEST,
  SPECIAL25_SEND_ANIMATION_MS,
  SPECIAL_DAY,
} from '../domain/special25'
import type { AlbumStore } from '../storage/albumStore'
import { requestPersistentStorage } from '../storage/storageStatus'
import { albumErrorMessage } from './albumMessages'
import { AssetGlyph } from './AssetGlyph'
import {
  Special25PhotoStep,
  type Special25PhotoDraft,
  type Special25PhotoSelection,
} from './Special25PhotoStep'

type Special25Step =
  | 'envelope'
  | 'message'
  | 'photo'
  | 'sending'
  | 'memory'
  | 'farewell'

interface Special25PanelProps {
  store: AlbumStore
  cameraEnabled: boolean
  adultPreview: boolean
  onBack: () => void
  onLockAdult: () => void
}

function trastoPhotoAlt(): string {
  return 'Foto personalizada de Trasto con el regalo'
}

/**
 * The digital day 25 special.
 *
 * It is independent from the 24 missions: no mission progress is read or
 * written and no star is granted. The adult photo lives in the private album
 * (day 25, source `special`); the child photo is written to the same album only
 * after the explicit "Enviar al Polo Norte" action. The send itself is a local
 * CSS animation; there is no network request. Both photos are shown as the
 * memory afterwards, and the family can always finish without a photo.
 */
export function Special25Panel({
  store,
  cameraEnabled,
  adultPreview,
  onBack,
  onLockAdult,
}: Special25PanelProps) {
  const [step, setStep] = useState<Special25Step>('envelope')
  const [trastoPhotoUrl, setTrastoPhotoUrl] = useState<string | null>(null)
  const [photo, setPhoto] = useState<Special25PhotoSelection | null>(null)
  const [sending, setSending] = useState(false)
  const [albumWarning, setAlbumWarning] = useState<string | null>(null)
  const [savedToAlbum, setSavedToAlbum] = useState(false)
  const [savedMedia, setSavedMedia] = useState<AlbumMediaMetadata | null>(null)

  const mountedRef = useRef(true)
  const sendingRef = useRef(false)

  useEffect(() => {
    mountedRef.current = true
    let active = true
    let objectUrl: string | null = null

    async function loadTrastoPhoto() {
      try {
        const configured = await store.getSpecialTrastoPhoto()

        if (!active) {
          return
        }

        if (configured) {
          objectUrl = URL.createObjectURL(configured.blob)
          setTrastoPhotoUrl(objectUrl)
        }
      } catch {
        // A missing or unavailable album must never block the special; the
        // generic Trasto artwork is a complete fallback.
      }
    }

    void loadTrastoPhoto()

    return () => {
      active = false
      mountedRef.current = false

      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
      }
    }
  }, [store])

  useEffect(() => {
    if (!photo) {
      return
    }

    return () => {
      URL.revokeObjectURL(photo.url)
    }
  }, [photo])

  useEffect(() => {
    if (step !== 'sending') {
      return
    }

    const timer = window.setTimeout(() => {
      setStep('memory')
    }, SPECIAL25_SEND_ANIMATION_MS)

    return () => {
      window.clearTimeout(timer)
    }
  }, [step])

  function handleOpenEnvelope() {
    playSpecialEvent('special.finale-music')
    playSpecialEvent('special.envelope')
    playSpecialEvent('special.greeting')
    setStep('message')
  }

  function handleGoToPhoto() {
    playSpecialEvent('special.photo-request')
    setStep('photo')
  }

  function handleSelectPhoto(draft: Special25PhotoDraft) {
    const url = URL.createObjectURL(draft.blob)
    setPhoto({ draft, url })
    setSavedToAlbum(false)
    setSavedMedia(null)
    setAlbumWarning(null)
  }

  function handleClearPhoto() {
    setPhoto(null)
    setSavedToAlbum(false)
    setSavedMedia(null)
    setAlbumWarning(null)
  }

  async function handleSend() {
    if (!photo || sendingRef.current) {
      return
    }

    sendingRef.current = true
    setSending(true)
    setAlbumWarning(null)
    setSavedToAlbum(false)

    try {
      // Best effort only; the album panel reports the real persistence state.
      void requestPersistentStorage()
      const media = await store.save({
        day: SPECIAL_DAY,
        blob: photo.draft.blob,
        mimeType: photo.draft.blob.type,
        fileName: photo.draft.fileName,
        source: photo.draft.source,
      })

      if (!mountedRef.current) {
        return
      }

      setSavedMedia(media)
      setSavedToAlbum(true)
    } catch (error) {
      if (!mountedRef.current) {
        return
      }

      // The magic continues so the child is never blocked by storage, but the
      // memory screen states honestly that the album write failed.
      setAlbumWarning(albumErrorMessage(error))
    }

    sendingRef.current = false

    if (!mountedRef.current) {
      return
    }

    setSending(false)
    playSpecialEvent('special.photo-received')
    setStep('sending')
  }

  function handleFinishWithoutPhoto() {
    playSpecialEvent('special.farewell-no-photo')
    setPhoto(null)
    setSavedToAlbum(false)
    setSavedMedia(null)
    setAlbumWarning(null)
    setStep('farewell')
  }

  function handlePhotoAgain() {
    playSpecialEvent('special.photo-request')
    setStep('photo')
  }

  const hasTrastoPhoto = trastoPhotoUrl !== null
  const backLabel = adultPreview ? 'Volver al panel familiar' : 'Volver al calendario'

  return (
    <section className="special25" aria-labelledby="special25-title">
      <div className="special25__topbar">
        <button type="button" className="link-button" onClick={onBack}>
          <span aria-hidden="true">←</span> {backLabel}
        </button>
        {adultPreview ? (
          <button type="button" className="button button--secondary" onClick={onLockAdult}>
            Salir al calendario y bloquear
          </button>
        ) : null}
      </div>

      {adultPreview ? (
        <section className="preview-bar" aria-label="Vista previa del especial del día 25">
          <p>
            <strong>Vista previa de adulto · Día 25.</strong> Estás revisando el especial
            digital con el progreso demo aislado. No concede estrellas ni exige completar
            las 24 misiones.
          </p>
        </section>
      ) : null}

      <header>
        <p className="adult__eyebrow">25 de diciembre · Después de las 24 puertas</p>
        <h2 id="special25-title" tabIndex={-1}>
          El sobre mágico de Trasto
        </h2>
        <p className="adult__lead">
          Un recuerdo digital independiente de las 24 misiones. No da estrellas, no pide
          completar el calendario y no sustituye la carta ni el diploma físicos.
        </p>
      </header>

      {step === 'envelope' ? (
        <section className="special25-envelope" aria-labelledby="special25-envelope-title">
          <div className="special25-envelope__art" aria-hidden="true">
            <AssetGlyph asset={getAsset('special25.envelope')} label={false} />
            <span className="special25-envelope__seal">T</span>
          </div>
          <h3 id="special25-envelope-title">Ha llegado un sobre mágico</h3>
          <p>
            Trasto ha dejado algo para el 25 de diciembre. Ábrelo con calma: dentro hay
            un mensaje y una foto que quiere compartir contigo.
          </p>
          <button
            type="button"
            className="button button--primary"
            onClick={handleOpenEnvelope}
          >
            Abrir el sobre mágico
          </button>
        </section>
      ) : null}

      {step === 'message' ? (
        <section className="special25-message" aria-labelledby="special25-message-title">
          <h3 id="special25-message-title">El mensaje de Trasto</h3>

          <div className="special25-message__photo">
            {hasTrastoPhoto ? (
              <img src={trastoPhotoUrl} alt={trastoPhotoAlt()} />
            ) : (
              <AssetGlyph
                asset={getAsset('brand.trasto.celebrates')}
                label
                className="special25-message__trasto"
              />
            )}
            <p>
              {hasTrastoPhoto
                ? 'Trasto y tu regalo, en su foto personalizada.'
                : 'Trasto te saluda desde el Polo Norte.'}
            </p>
          </div>

          <p className="special25-message__text">{SPECIAL25_MESSAGE}</p>

          {adultPreview && !hasTrastoPhoto ? (
            <p className="notice notice--info" role="status">
              La foto personalizada de Trasto todavía no está cargada. Puedes añadirla en
              el panel familiar, en la sección del especial del día 25.
            </p>
          ) : null}

          <div className="special25__actions">
            <button
              type="button"
              className="button button--primary"
              onClick={handleGoToPhoto}
            >
              Hacer nuestra foto
            </button>
            <button
              type="button"
              className="button button--secondary"
              onClick={handleFinishWithoutPhoto}
            >
              Terminar sin foto
            </button>
          </div>
        </section>
      ) : null}

      {step === 'photo' ? (
        <section className="special25-step" aria-labelledby="special25-photo-title">
          <h3 id="special25-photo-title">La foto de los regalos</h3>
          <p>{SPECIAL25_PHOTO_REQUEST}</p>
          <Special25PhotoStep
            cameraEnabled={cameraEnabled}
            photo={photo}
            busy={sending}
            onSelect={handleSelectPhoto}
            onClear={handleClearPhoto}
            onSend={() => void handleSend()}
            onFinishWithoutPhoto={handleFinishWithoutPhoto}
          />
        </section>
      ) : null}

      {step === 'sending' ? (
        <section
          className="special25-sending"
          aria-labelledby="special25-sending-title"
          aria-live="polite"
        >
          <div className="special25-sending__magic" aria-hidden="true">
            <span className="special25-sending__sparkle special25-sending__sparkle--one">✦</span>
            <AssetGlyph asset={getAsset('special25.envelope')} label={false} />
            <span className="special25-sending__sparkle special25-sending__sparkle--two">✦</span>
            <span className="special25-sending__sparkle special25-sending__sparkle--three">✧</span>
          </div>
          <h3 id="special25-sending-title">El sobre viaja al Polo Norte…</h3>
          <p>La magia ocurre solo en este dispositivo. No se envía ninguna foto a internet.</p>
        </section>
      ) : null}

      {step === 'memory' ? (
        <section className="special25-memory" aria-labelledby="special25-memory-title">
          <h3 id="special25-memory-title">Nuestro recuerdo del día 25</h3>

          <div className="special25-memory__photos">
            <figure>
              {hasTrastoPhoto ? (
                <img src={trastoPhotoUrl} alt={trastoPhotoAlt()} />
              ) : (
                <AssetGlyph
                  asset={getAsset('brand.trasto.celebrates')}
                  label
                  className="special25-memory__trasto"
                />
              )}
              <figcaption>Trasto con tu regalo</figcaption>
            </figure>
            <figure>
              {photo ? (
                <img
                  src={photo.url}
                  alt="Foto de los regalos de esta Navidad"
                />
              ) : null}
              <figcaption>Los regalos de esta Navidad</figcaption>
            </figure>
          </div>

          {albumWarning ? (
            <p className="notice notice--warning" role="status">
              {albumWarning} El recuerdo se ve en esta pantalla, pero no se pudo guardar
              en el álbum del dispositivo.
            </p>
          ) : savedToAlbum ? (
            <p className="notice notice--success" role="status">
              Foto guardada en el álbum del día 25{savedMedia ? ` como ${savedMedia.fileName}` : ''}.
              Solo se puede ver desde este dispositivo.
            </p>
          ) : null}

          <p className="special25-memory__farewell">{SPECIAL25_FAREWELL_WITH_PHOTO}</p>
          <p className="special25__footnote">{SPECIAL25_PHYSICAL_KEEPSAKE_NOTE}</p>

          <div className="special25__actions">
            <button type="button" className="button button--primary" onClick={onBack}>
              {backLabel}
            </button>
          </div>
        </section>
      ) : null}

      {step === 'farewell' ? (
        <section className="special25-farewell" aria-labelledby="special25-farewell-title">
          <AssetGlyph
            asset={getAsset('game.craft.farewell')}
            label
            className="special25-farewell__trasto"
          />
          <h3 id="special25-farewell-title">Hasta la próxima Navidad</h3>
          <p>{SPECIAL25_FAREWELL_WITHOUT_PHOTO}</p>
          <p className="special25__footnote">{SPECIAL25_PHYSICAL_KEEPSAKE_NOTE}</p>

          <div className="special25__actions">
            <button type="button" className="button button--primary" onClick={onBack}>
              {backLabel}
            </button>
            <button
              type="button"
              className="button button--secondary"
              onClick={handlePhotoAgain}
            >
              Aún quiero hacer una foto
            </button>
          </div>
        </section>
      ) : null}
    </section>
  )
}
