import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { resolveAlbumMediaType } from '../domain/album'
import { getAsset } from '../domain/assets'
import { resolveAssetPath } from '../domain/assetPath'
import type { AlbumStore } from '../storage/albumStore'
import { albumErrorMessage } from './albumMessages'
import { AssetGlyph } from './AssetGlyph'

interface Special25AdultPhotoProps {
  store: AlbumStore
}

interface Notice {
  readonly tone: 'success' | 'warning'
  readonly message: string
}

function imageHref(assetId: 'special25.letter' | 'special25.diploma'): string | null {
  const asset = getAsset(assetId)
  return asset.kind === 'image' ? resolveAssetPath(asset.src) : null
}

/**
 * Adult-only manager for the personalised Trasto photo used by the day 25
 * special. The image is stored in the private album IndexedDB under a fixed
 * day 25 id, so replacing it updates the same memory and deleting it removes
 * only that configuration. Nothing is uploaded.
 */
export function Special25AdultPhoto({ store }: Special25AdultPhotoProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [fileName, setFileName] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [pendingDelete, setPendingDelete] = useState(false)

  const mountedRef = useRef(true)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const load = useCallback(async () => {
    try {
      const photo = await store.getSpecialTrastoPhoto()

      if (!mountedRef.current) {
        return
      }

      if (!photo) {
        setPreviewUrl(null)
        setFileName(null)
        return
      }

      setPreviewUrl(URL.createObjectURL(photo.blob))
      setFileName(photo.metadata.fileName)
    } catch (error) {
      if (mountedRef.current) {
        setNotice({ tone: 'warning', message: albumErrorMessage(error) })
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false)
      }
    }
  }, [store])

  useEffect(() => {
    mountedRef.current = true
    // The async loader updates state only after IndexedDB resolves.
    // oxlint-disable-next-line react/set-state-in-effect
    void load()

    return () => {
      mountedRef.current = false
    }
  }, [load])

  useEffect(() => {
    if (!previewUrl) {
      return
    }

    return () => {
      URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''

    if (!file || busy) {
      return
    }

    const resolved = resolveAlbumMediaType(file.type, file.name)

    if (!resolved || resolved.kind !== 'photo') {
      setNotice({
        tone: 'warning',
        message: 'Ese archivo no es una foto compatible. Elige una imagen para la foto de Trasto.',
      })
      return
    }

    setBusy(true)
    setNotice(null)

    try {
      await store.saveSpecialTrastoPhoto({
        blob: file,
        mimeType: resolved.mimeType,
        fileName: file.name,
      })
      await load()

      if (mountedRef.current) {
        setNotice({
          tone: 'success',
          message:
            'Foto de Trasto guardada solo en este dispositivo y añadida al álbum del día 25.',
        })
      }
    } catch (error) {
      if (mountedRef.current) {
        setNotice({ tone: 'warning', message: albumErrorMessage(error) })
      }
    } finally {
      if (mountedRef.current) {
        setBusy(false)
      }
    }
  }

  async function handleDelete() {
    if (busy) {
      return
    }

    setBusy(true)
    setNotice(null)

    try {
      await store.removeSpecialTrastoPhoto()
      await load()

      if (mountedRef.current) {
        setPendingDelete(false)
        setNotice({
          tone: 'success',
          message:
            'Foto de Trasto eliminada del dispositivo. El especial seguirá funcionando con la ilustración de Trasto.',
        })
      }
    } catch (error) {
      if (mountedRef.current) {
        setNotice({ tone: 'warning', message: albumErrorMessage(error) })
      }
    } finally {
      if (mountedRef.current) {
        setBusy(false)
      }
    }
  }

  const letterHref = imageHref('special25.letter')
  const diplomaHref = imageHref('special25.diploma')

  return (
    <div className="special25-adult">
      <h4>Foto personalizada de Trasto</h4>
      <p className="adult__footnote">
        Esta foto aparece en el especial del día 25 con el regalo de Leyre. Se guarda
        solo en este dispositivo, dentro del álbum privado, y nunca se sube a ningún
        servidor.
      </p>

      {loading ? (
        <p className="adult__footnote" role="status">
          Cargando la foto de Trasto…
        </p>
      ) : previewUrl ? (
        <figure className="special25-adult__preview">
          <img
            src={previewUrl}
            alt="Foto personalizada de Trasto con el regalo"
          />
          <figcaption>{fileName ?? 'Foto de Trasto'}</figcaption>
        </figure>
      ) : (
        <div className="special25-adult__empty" role="status">
          <p>Todavía no hay una foto personalizada de Trasto.</p>
          <p>
            El especial usará la ilustración de Trasto hasta que cargues una foto.
          </p>
        </div>
      )}

      {notice ? (
        <p className={`notice notice--${notice.tone}`} role="status">
          {notice.message}
        </p>
      ) : null}

      <input
        ref={fileInputRef}
        className="special25-adult__input"
        type="file"
        accept="image/*"
        disabled={busy}
        onChange={handleFile}
        aria-label="Elegir la foto personalizada de Trasto"
      />

      {pendingDelete ? (
        <div className="notice notice--warning" role="alert">
          <p>¿Eliminar la foto personalizada de Trasto de este dispositivo?</p>
          <div className="adult__actions">
            <button
              type="button"
              className="button button--danger"
              disabled={busy}
              onClick={() => void handleDelete()}
            >
              Sí, eliminar la foto
            </button>
            <button
              type="button"
              className="button button--secondary"
              disabled={busy}
              onClick={() => setPendingDelete(false)}
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <div className="adult__actions">
          <button
            type="button"
            className="button button--primary"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
          >
            {busy
              ? 'Guardando…'
              : previewUrl
                ? 'Reemplazar foto de Trasto'
                : 'Cargar foto de Trasto'}
          </button>
          {previewUrl ? (
            <button
              type="button"
              className="button button--danger"
              disabled={busy}
              onClick={() => setPendingDelete(true)}
            >
              Eliminar foto
            </button>
          ) : null}
        </div>
      )}

      <div className="special25-adult__keepsakes">
        <h4>Carta y diploma físicos</h4>
        <p className="adult__footnote">
          La app no sustituye ni elimina la carta y el diploma físicos. Estas son sus
          plantillas imprimibles.
        </p>
        <div className="special25-adult__keepsake-grid">
          <figure>
            <AssetGlyph asset={getAsset('special25.letter')} label={false} />
            <figcaption>
              {letterHref ? (
                <a href={letterHref} target="_blank" rel="noreferrer">
                  Abrir plantilla de la carta
                </a>
              ) : (
                'Plantilla de la carta'
              )}
            </figcaption>
          </figure>
          <figure>
            <AssetGlyph asset={getAsset('special25.diploma')} label={false} />
            <figcaption>
              {diplomaHref ? (
                <a href={diplomaHref} target="_blank" rel="noreferrer">
                  Abrir plantilla del diploma
                </a>
              ) : (
                'Plantilla del diploma'
              )}
            </figcaption>
          </figure>
        </div>
      </div>
    </div>
  )
}
