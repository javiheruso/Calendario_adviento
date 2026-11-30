import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import {
  DEFAULT_KARAOKE_TIMING,
  KARAOKE_MAX_SONG_SECONDS,
  KARAOKE_STYLES,
  karaokeTimingIssues,
  karaokeTimingLines,
  karaokeTimingSongSeconds,
  type KaraokeTiming,
} from '../domain/games/karaoke'
import {
  karaokeInstrumentalIssueMessage,
  validateKaraokeInstrumentalFile,
} from '../domain/games/karaokeInstrumental'
import {
  createIndexedDbKaraokeInstrumentalStore,
  karaokeInstrumentalErrorMessage,
  type KaraokeInstrumentalMetadata,
} from '../storage/karaokeInstrumental'
import { loadKaraokeTiming, saveKaraokeTiming } from '../storage/karaokeTiming'

interface InstrumentalPreview {
  readonly metadata: KaraokeInstrumentalMetadata
  readonly url: string
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }

  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/**
 * Adult-only karaoke setup.
 *
 * The instrumental is chosen locally, stored in IndexedDB and auditioned from
 * an object URL; it is never uploaded or copied into `public/`. Timing edits
 * cover only the start/end of the approved lyric phrases and the six style
 * windows. The lyric text itself is not editable, so the panel cannot invent
 * words. The six definitive style locutions stay inactive until a later
 * authorization maps their files.
 */
export function KaraokeSettingsSection() {
  const [store] = useState(() => createIndexedDbKaraokeInstrumentalStore())
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [instrumental, setInstrumental] = useState<InstrumentalPreview | null>(null)
  const [busy, setBusy] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [timing, setTiming] = useState<KaraokeTiming>(loadKaraokeTiming)
  const [timingNotice, setTimingNotice] = useState<string | null>(null)
  const [timingError, setTimingError] = useState<string | null>(null)
  const urlRef = useRef<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const timingIssues = karaokeTimingIssues(timing)
  const songSeconds = karaokeTimingSongSeconds(timing)
  const lyricLines = karaokeTimingLines(timing)

  function replacePreview(metadata: KaraokeInstrumentalMetadata, blob: Blob) {
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current)
      urlRef.current = null
    }

    const url = URL.createObjectURL(blob)
    urlRef.current = url
    setInstrumental({ metadata, url })
  }

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const record = await store.get()

        if (cancelled) {
          return
        }

        if (record) {
          replacePreview(record.metadata, record.blob)
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(karaokeInstrumentalErrorMessage(error))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void load()

    return () => {
      cancelled = true

      // Revoke the current preview URL even if a later save replaced the one
      // created by this effect.
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current)
        urlRef.current = null
      }
    }
  }, [store])

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''

    if (!file) {
      return
    }

    const issue = validateKaraokeInstrumentalFile({
      fileName: file.name,
      mimeType: file.type,
      byteSize: file.size,
    })

    if (issue) {
      setSaveError(karaokeInstrumentalIssueMessage(issue))
      setNotice(null)
      return
    }

    setBusy(true)
    setSaveError(null)
    setNotice(null)

    try {
      const metadata = await store.save({
        blob: file,
        fileName: file.name,
        mimeType: file.type,
      })
      replacePreview(metadata, file)
      setConfirmingDelete(false)
      setNotice(
        'Base instrumental guardada solo en este dispositivo. Ya puedes escucharla y el karaoke la usará como música de fondo.',
      )
    } catch (error) {
      setSaveError(karaokeInstrumentalErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete() {
    if (!instrumental) {
      return
    }

    setBusy(true)
    setSaveError(null)
    setNotice(null)

    try {
      await store.delete()

      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current)
        urlRef.current = null
      }

      setInstrumental(null)
      setConfirmingDelete(false)
      setNotice('Base instrumental eliminada de este dispositivo.')
    } catch (error) {
      setSaveError(karaokeInstrumentalErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  function updateLine(index: number, field: 'startSeconds' | 'endSeconds', value: string) {
    const seconds = Number(value)

    setTiming((current) => ({
      ...current,
      lines: current.lines.map((line, lineIndex) =>
        lineIndex === index ? { ...line, [field]: seconds } : line,
      ),
    }))
    setTimingNotice(null)
  }

  function updateStyle(index: number, field: 'startSeconds' | 'endSeconds', value: string) {
    const seconds = Number(value)

    setTiming((current) => ({
      ...current,
      styles: current.styles.map((style, styleIndex) =>
        styleIndex === index ? { ...style, [field]: seconds } : style,
      ),
    }))
    setTimingNotice(null)
  }

  function handleSaveTiming() {
    if (timingIssues.length > 0) {
      return
    }

    setTimingError(null)
    setTimingNotice(null)

    if (saveKaraokeTiming(timing)) {
      setTimingNotice(
        'Tiempos guardados en este dispositivo. Se aplicarán la próxima vez que se abra el karaoke.',
      )
      return
    }

    setTimingError(
      'No se pudieron guardar los tiempos en este dispositivo. Se mantienen los tiempos aprobados.',
    )
  }

  function handleResetTiming() {
    setTiming(DEFAULT_KARAOKE_TIMING)
    setTimingError(null)

    if (saveKaraokeTiming(DEFAULT_KARAOKE_TIMING)) {
      setTimingNotice('Tiempos aprobados restaurados.')
      return
    }

    setTimingNotice(null)
    setTimingError(
      'No se pudieron guardar los tiempos aprobados en este dispositivo.',
    )
  }

  return (
    <section className="adult-section" aria-labelledby="adult-karaoke-title">
      <h3 id="adult-karaoke-title">Karaoke del día 7</h3>
      <p className="adult__footnote">
        La base instrumental la aporta un adulto y se guarda solo en el IndexedDB de
        este navegador. Nunca se sube a un servidor ni forma parte de la aplicación.
        Los seis avisos de estilo siguen pendientes de autorización y no suenan
        todavía.
      </p>

      <h4>Base instrumental autorizada</h4>

      {loading ? (
        <p className="adult__footnote" role="status">
          Comprobando si hay una base instrumental guardada…
        </p>
      ) : null}

      {loadError ? (
        <p className="notice notice--warning" role="alert">
          {loadError}
        </p>
      ) : null}

      {!loading && !instrumental ? (
        <div className="notice notice--warning" role="status">
          <p>
            <strong>Falta la base instrumental autorizada.</strong> El karaoke funciona
            con la letra y el tiempo, pero no hay música de fondo hasta que un adulto
            importe el archivo autorizado.
          </p>
        </div>
      ) : null}

      {instrumental ? (
        <div className="karaoke-instrumental">
          <p className="adult__footnote">
            <strong>{instrumental.metadata.fileName}</strong> ·{' '}
            {formatBytes(instrumental.metadata.byteSize)} · guardada el{' '}
            {new Date(instrumental.metadata.updatedAt).toLocaleDateString()}
          </p>
          <audio
            controls
            preload="metadata"
            src={instrumental.url}
            aria-label={`Escuchar la base instrumental ${instrumental.metadata.fileName}`}
          />
        </div>
      ) : null}

      <div className="adult__actions">
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*"
          className="visually-hidden"
          disabled={busy}
          aria-label="Elegir la base instrumental autorizada"
          onChange={(event) => void handleFile(event)}
        />
        <button
          type="button"
          className="button button--secondary"
          disabled={busy}
          onClick={() => fileInputRef.current?.click()}
        >
          {instrumental ? 'Sustituir base instrumental' : 'Importar base instrumental'}
        </button>

        {instrumental && !confirmingDelete ? (
          <button
            type="button"
            className="button button--secondary"
            disabled={busy}
            onClick={() => setConfirmingDelete(true)}
          >
            Eliminar base instrumental
          </button>
        ) : null}
      </div>

      {confirmingDelete ? (
        <div className="notice notice--warning" role="alert">
          <p>
            <strong>¿Eliminar la base instrumental de este dispositivo?</strong> El
            karaoke seguirá funcionando sin música de fondo.
          </p>
          <div className="adult__actions">
            <button
              type="button"
              className="button button--primary"
              disabled={busy}
              onClick={() => void handleDelete()}
            >
              Sí, eliminar
            </button>
            <button
              type="button"
              className="button button--secondary"
              disabled={busy}
              onClick={() => setConfirmingDelete(false)}
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : null}

      {saveError ? (
        <p className="notice notice--warning" role="alert">
          {saveError}
        </p>
      ) : null}

      {notice ? (
        <p className="notice notice--info" role="status">
          {notice}
        </p>
      ) : null}

      <details className="karaoke-timing">
        <summary>
          Tiempos de la letra y de los seis estilos · {songSeconds} s
        </summary>
        <p className="adult__footnote">
          Ajusta cuándo empieza y termina cada frase aprobada y cada estilo. El texto
          no se edita aquí. La canción debe durar entre 60 y {KARAOKE_MAX_SONG_SECONDS}{' '}
          segundos y los tramos no pueden solaparse.
        </p>

        <h4>Frases de la letra</h4>
        <div className="karaoke-timing__list">
          {lyricLines.map((line, index) => (
            <div className="karaoke-timing__row" key={line.id}>
              <span className="karaoke-timing__text">{line.text}</span>
              <label className="karaoke-timing__field">
                <span>Inicio (s)</span>
                <input
                  type="number"
                  min="0"
                  max={KARAOKE_MAX_SONG_SECONDS}
                  step="0.1"
                  value={line.startSeconds}
                  onChange={(event) =>
                    updateLine(index, 'startSeconds', event.target.value)
                  }
                />
              </label>
              <label className="karaoke-timing__field">
                <span>Final (s)</span>
                <input
                  type="number"
                  min="0"
                  max={KARAOKE_MAX_SONG_SECONDS}
                  step="0.1"
                  value={line.endSeconds}
                  onChange={(event) =>
                    updateLine(index, 'endSeconds', event.target.value)
                  }
                />
              </label>
            </div>
          ))}
        </div>

        <h4>Cambios de estilo</h4>
        <div className="karaoke-timing__list">
          {KARAOKE_STYLES.map((style, index) => {
            const block = timing.styles[index]

            return (
              <div className="karaoke-timing__row" key={style.id}>
                <span className="karaoke-timing__text">{style.label}</span>
                <label className="karaoke-timing__field">
                  <span>Inicio (s)</span>
                  <input
                    type="number"
                    min="0"
                    max={KARAOKE_MAX_SONG_SECONDS}
                    step="0.1"
                    value={block?.startSeconds ?? 0}
                    onChange={(event) =>
                      updateStyle(index, 'startSeconds', event.target.value)
                    }
                  />
                </label>
                <label className="karaoke-timing__field">
                  <span>Final (s)</span>
                  <input
                    type="number"
                    min="0"
                    max={KARAOKE_MAX_SONG_SECONDS}
                    step="0.1"
                    value={block?.endSeconds ?? 0}
                    onChange={(event) =>
                      updateStyle(index, 'endSeconds', event.target.value)
                    }
                  />
                </label>
              </div>
            )
          })}
        </div>

        {timingIssues.length > 0 ? (
          <ul className="notice notice--warning" role="alert">
            {timingIssues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        ) : null}

        {timingError ? (
          <p className="notice notice--warning" role="alert">
            {timingError}
          </p>
        ) : null}

        {timingNotice ? (
          <p className="notice notice--info" role="status">
            {timingNotice}
          </p>
        ) : null}

        <div className="adult__actions">
          <button
            type="button"
            className="button button--primary"
            disabled={timingIssues.length > 0}
            onClick={handleSaveTiming}
          >
            Guardar tiempos
          </button>
          <button
            type="button"
            className="button button--secondary"
            onClick={handleResetTiming}
          >
            Restaurar tiempos aprobados
          </button>
        </div>
      </details>
    </section>
  )
}
