/**
 * Browser download for the local backup file.
 *
 * This is the only side effect of the backup action: it creates an object URL
 * and clicks a temporary anchor. It never writes to localStorage, IndexedDB,
 * the sync metadata or React state. Returning `true` means the download was
 * requested, not that the browser's download manager finished the file; the UI
 * must not claim more than that.
 */
import {
  localBackupFileName,
  serializeLocalBackup,
  type LocalBackup,
} from './localBackup'

const REVOKE_DELAY_MS = 1000

export function downloadLocalBackup(backup: LocalBackup): boolean {
  if (
    typeof document === 'undefined' ||
    typeof Blob === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return false
  }

  let url: string | null = null

  try {
    const blob = new Blob([serializeLocalBackup(backup)], {
      type: 'application/json',
    })
    url = URL.createObjectURL(blob)

    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = localBackupFileName(backup.createdAt)
    anchor.rel = 'noopener'
    anchor.style.display = 'none'
    document.body.appendChild(anchor)

    try {
      anchor.click()
    } finally {
      anchor.remove()
    }

    return true
  } catch {
    return false
  } finally {
    if (url !== null) {
      const pendingUrl = url
      setTimeout(() => URL.revokeObjectURL(pendingUrl), REVOKE_DELAY_MS)
    }
  }
}
