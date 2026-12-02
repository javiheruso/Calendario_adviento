import { useState, type FormEvent } from 'react'
import type { SyncDayConfig } from '../domain/sync'
import type {
  BackupExportResult,
  FamilySyncStatus,
  ConflictChoice,
} from '../sync/useFamilySync'
import type { StoredSyncConflict } from '../storage/syncMetadata'

interface FamilySyncSectionProps {
  readonly configured: boolean
  readonly demoMode: boolean
  readonly status: FamilySyncStatus
  readonly sessionEmail: string | null
  readonly busy: boolean
  readonly error: string | null
  readonly online: boolean
  readonly remoteMissing: boolean
  readonly canImportLocal: boolean
  readonly conflicts: readonly StoredSyncConflict[]
  readonly onSignIn: (email: string, password: string) => Promise<void>
  readonly onSignOut: () => Promise<void>
  readonly onSyncNow: () => Promise<void>
  readonly onExportBackup: () => BackupExportResult
  readonly onImportLocal: () => Promise<void>
  readonly onRecoverFromRemote: () => Promise<void>
  readonly onResolveConflict: (day: StoredSyncConflict['day'], choice: ConflictChoice) => void
}

const STATUS_LABELS: Readonly<Record<FamilySyncStatus, string>> = {
  'not-configured': 'No configurado',
  initializing: 'Comprobando',
  'signed-out': 'Sin sesión',
  offline: 'Sin conexión',
  synced: 'Sincronizado',
  syncing: 'Sincronizando',
  error: 'Error',
  conflict: 'Conflicto',
  'ready-to-import': 'Nube vacía',
  'needs-recovery': 'Copia local no válida',
  dirty: 'Cambios pendientes',
}

const STATUS_NOTES: Readonly<Record<FamilySyncStatus, string>> = {
  'not-configured':
    'La sincronización familiar está desactivada. Define VITE_SUPABASE_URL y VITE_SUPABASE_PUBLISHABLE_KEY para activarla; la app sigue funcionando igual y sin conexión.',
  initializing: 'Comprobando la sesión guardada en este dispositivo…',
  'signed-out':
    'Sin sesión. Inicia sesión con la cuenta familiar para sincronizar configuración y progreso.',
  offline:
    'Sin conexión. Los cambios locales se conservan y la sincronización se reintentará al recuperar la red.',
  synced: 'Configuración y progreso sincronizados con la nube.',
  syncing: 'Sincronizando cambios locales…',
  error:
    'No se pudo completar la sincronización. Los datos locales se conservan; puedes reintentar con «Sincronizar ahora».',
  conflict:
    'La configuración de uno o más días cambió en ambos dispositivos. Elige explícitamente qué versión conservar en cada día.',
  'ready-to-import':
    'La nube está vacía. Importa explícitamente los datos locales cuando quieras; nada se sube automáticamente.',
  'needs-recovery':
    'La copia local falta, está incompleta o es desconocida. La sincronización automática está detenida para no subir valores por defecto ni sustituir la nube. Un adulto debe recuperar desde la nube o volver a guardar una copia local válida.',
  dirty: 'Hay cambios locales pendientes de sincronizar.',
}

function describeConfig(config: SyncDayConfig): string {
  const parts: string[] = []

  if (config.hints.main) {
    parts.push(`pista: ${config.hints.main}`)
  }

  if (config.hints.location) {
    parts.push(`ayuda: ${config.hints.location}`)
  }

  if (config.hidingSpot) {
    parts.push(`escondite: ${config.hidingSpot}`)
  }

  if (config.manuallyUnlocked) {
    parts.push('desbloqueo manual')
  }

  return parts.length > 0 ? parts.join(' · ') : 'sin configuración'
}

export function FamilySyncSection({
  configured,
  demoMode,
  status,
  sessionEmail,
  busy,
  error,
  online,
  remoteMissing,
  canImportLocal,
  conflicts,
  onSignIn,
  onSignOut,
  onSyncNow,
  onExportBackup,
  onImportLocal,
  onRecoverFromRemote,
  onResolveConflict,
}: FamilySyncSectionProps) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  // `requested` means this session asked the browser to download the file; it
  // does not prove the file finished saving. `confirmed` is the adult's own
  // statement that a backup already exists. Both are local to this panel.
  const [backupRequested, setBackupRequested] = useState(false)
  const [backupConfirmed, setBackupConfirmed] = useState(false)
  const [backupError, setBackupError] = useState<string | null>(null)
  const importUnlocked = backupRequested || backupConfirmed

  function handleExportBackup() {
    const result = onExportBackup()

    if (result.ok) {
      setBackupRequested(true)
      setBackupError(null)
      return
    }

    setBackupError(
      result.reason === 'local-invalid'
        ? 'No hay una copia local válida que exportar. Configura y guarda los datos en este dispositivo antes de descargar la copia de seguridad.'
        : 'No se pudo iniciar la descarga. Revisa los permisos de descarga del navegador y vuelve a intentarlo.',
    )
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!email.trim() || !password) {
      return
    }

    const submittedEmail = email.trim()
    const submittedPassword = password
    setPassword('')
    await onSignIn(submittedEmail, submittedPassword)
  }

  return (
    <section className="adult-section family-sync" aria-labelledby="family-sync-title">
      <h3 id="family-sync-title">Sincronización familiar</h3>
      <p className="adult__footnote">
        Opcional. Sincroniza solo las pistas, los escondites, el desbloqueo manual
        y el progreso real entre dispositivos. El PIN, la cámara, el audio, el
        álbum, el karaoke y la demo nunca se sincronizan.
      </p>

      <p className="family-sync__status" role="status" aria-live="polite">
        <span className={`tag ${status === 'synced' ? 'tag--ok' : status === 'conflict' || status === 'error' || status === 'needs-recovery' ? 'tag--warn' : 'tag--info'}`}>
          {STATUS_LABELS[status]}
        </span>
        <span>{STATUS_NOTES[status]}</span>
      </p>

      {demoMode ? (
        <p className="notice notice--info" role="status">
          El modo demostración y la vista previa no se sincronizan. Sal del modo
          demo para subir o descargar datos reales.
        </p>
      ) : null}

      {error ? (
        <p className="notice notice--warning" role="alert">
          {error}
        </p>
      ) : null}

      {!online ? (
        <p className="notice notice--warning" role="status">
          Este dispositivo está sin conexión. Los cambios se conservan en local.
        </p>
      ) : null}

      {!demoMode ? (
        <div className="family-sync__backup">
          <h4>Copia de seguridad local</h4>
          <p className="adult__footnote">
            Descarga el estado completo de <code>los24regalos:v1</code> (versión,
            fecha y configuración/progreso locales) antes de conectar este
            dispositivo. El archivo queda solo en este dispositivo y no se sube a
            Supabase.
          </p>
          <p className="notice notice--info">
            Contiene configuración privada: pistas, escondites y el PIN parental
            guardado como hash con sal, nunca en claro. Consérvalo en un lugar
            privado y no lo compartas.
          </p>
          <div className="adult__actions">
            <button
              type="button"
              className="button button--secondary"
              disabled={busy}
              onClick={handleExportBackup}
            >
              Descargar copia de seguridad local (JSON)
            </button>
          </div>
          {backupRequested ? (
            <p className="adult__footnote" role="status">
              Descarga solicitada. Revisa la carpeta de descargas de este
              dispositivo antes de importar o sincronizar.
            </p>
          ) : null}
          {backupError ? (
            <p className="notice notice--warning" role="alert">
              {backupError}
            </p>
          ) : null}
        </div>
      ) : null}

      {!configured ? null : sessionEmail ? (
        <div className="family-sync__session">
          <p className="adult__footnote">
            Sesión iniciada como <strong>{sessionEmail}</strong>.
          </p>
          <div className="adult__actions">
            <button
              type="button"
              className="button button--secondary"
              disabled={busy || !online || demoMode}
              onClick={() => void onSyncNow()}
            >
              Sincronizar ahora
            </button>
            <button
              type="button"
              className="button button--secondary"
              disabled={busy}
              onClick={() => void onSignOut()}
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      ) : (
        <form className="family-sync__form" onSubmit={(event) => void handleSubmit(event)}>
          <label className="field">
            <span>Correo de la cuenta familiar</span>
            <input
              type="email"
              name="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={busy || demoMode}
              required
            />
          </label>
          <label className="field">
            <span>Contraseña</span>
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={busy || demoMode}
              required
            />
          </label>
          <div className="adult__actions">
            <button
              type="submit"
              className="button button--primary"
              disabled={busy || !online || demoMode}
            >
              Iniciar sesión
            </button>
          </div>
          <p className="adult__footnote">
            No hay registro público en la app. La cuenta familiar y el registro de
            nuevas cuentas se gestionan en el panel de Supabase.
          </p>
        </form>
      )}

      {status === 'needs-recovery' && sessionEmail && !demoMode ? (
        <div className="family-sync__import">
          <p className="adult__footnote">
            La recuperación descarga la copia remota y la guarda en este
            dispositivo. No sube defaults ni modifica la fila remota.
          </p>
          <div className="adult__actions">
            <button
              type="button"
              className="button button--primary"
              disabled={busy || !online}
              onClick={() => void onRecoverFromRemote()}
            >
              Recuperar desde la nube
            </button>
          </div>
        </div>
      ) : null}

      {remoteMissing && canImportLocal && !demoMode ? (
        <div className="family-sync__import">
          <h4>Primera importación a la nube</h4>
          <p className="adult__footnote">
            La nube no tiene datos para esta cuenta. Antes de importar, descarga
            la copia de seguridad local de arriba y comprueba que el archivo está
            en este dispositivo. Solo entonces se habilita la subida explícita.
          </p>
          {!importUnlocked ? (
            <label className="check">
              <input
                type="checkbox"
                checked={backupConfirmed}
                disabled={busy}
                onChange={(event) => setBackupConfirmed(event.target.checked)}
              />
              <span>
                Ya guardé una copia de seguridad local de este dispositivo y
                quiero importar igualmente.
              </span>
            </label>
          ) : (
            <p className="adult__footnote" role="status">
              {backupRequested
                ? 'Descarga solicitada en este dispositivo: la importación está habilitada para esta sesión.'
                : 'Confirmaste que ya guardaste una copia: la importación está habilitada para esta sesión.'}
            </p>
          )}
          <div className="adult__actions">
            <button
              type="button"
              className="button button--primary"
              disabled={busy || !online || !importUnlocked}
              onClick={() => void onImportLocal()}
            >
              Importar datos locales a la nube
            </button>
          </div>
        </div>
      ) : null}

      {conflicts.length > 0 ? (
        <div className="family-sync__conflicts">
          <h4>Conflictos de configuración</h4>
          <p className="adult__footnote">
            Estos días cambiaron en local y en la nube desde la última
            sincronización. Elige una versión por día; no se sobrescribe nada de
            forma silenciosa.
          </p>
          {conflicts.map((conflict) => (
            <article key={conflict.day} className="family-sync__conflict">
              <h5>Día {conflict.day}</h5>
              <p>
                <strong>Local:</strong> {describeConfig(conflict.local)}
              </p>
              <p>
                <strong>Remoto:</strong> {describeConfig(conflict.remote)}
              </p>
              <div className="adult__actions">
                <button
                  type="button"
                  className="button button--secondary"
                  disabled={busy || demoMode}
                  onClick={() => onResolveConflict(conflict.day, 'local')}
                >
                  Usar local
                </button>
                <button
                  type="button"
                  className="button button--secondary"
                  disabled={busy || demoMode}
                  onClick={() => onResolveConflict(conflict.day, 'remote')}
                >
                  Usar remoto
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : null}

      <p className="adult__footnote">
        El PIN familiar sigue siendo estrictamente local y no concede ningún
        permiso en Supabase. La sesión de sincronización es independiente del PIN
        y solo la usa el adulto.
      </p>
    </section>
  )
}
