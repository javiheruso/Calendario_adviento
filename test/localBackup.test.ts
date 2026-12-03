import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  setParentalPin,
  updateDaySettings,
} from '../src/domain/config'
import { confirmGiftFound } from '../src/domain/progress'
import type { AppState, PinRecord } from '../src/domain/types'
import {
  LOCAL_BACKUP_FORMAT,
  LOCAL_BACKUP_VERSION,
  createLocalBackup,
  localBackupFileName,
  serializeLocalBackup,
} from '../src/storage/localBackup'
import { createInitialState, STORAGE_KEY } from '../src/storage/localState'

const PROJECT_ROOT = resolve(__dirname, '../../..')
const CREATED_AT = '2026-12-02T21:00:00.000Z'

const PIN_RECORD: PinRecord = {
  algorithm: 'PBKDF2-SHA-256',
  iterations: 120_000,
  salt: 'AAAAAAAAAAAAAAAAAAAAAA==',
  hash: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
}

function sampleState(withPin: boolean): AppState {
  let state = createInitialState()
  state = {
    ...state,
    config: updateDaySettings(state.config, 3, {
      hints: { main: 'Busca cerca del árbol', location: 'Estante bajo' },
      hidingSpot: 'Caja azul',
    }),
    progress: confirmGiftFound(state.progress, 3, new Date('2026-12-02T20:00:00.000Z')),
  }

  if (withPin) {
    state = { ...state, config: setParentalPin(state.config, PIN_RECORD) }
  }

  return state
}

test('the local backup carries version, date and the full local payload', () => {
  const state = sampleState(true)
  const backup = createLocalBackup(state, CREATED_AT)

  assert.equal(backup.format, LOCAL_BACKUP_FORMAT)
  assert.equal(backup.backupVersion, LOCAL_BACKUP_VERSION)
  assert.equal(backup.createdAt, CREATED_AT)
  assert.equal(backup.storageKey, STORAGE_KEY)
  assert.equal(backup.schemaVersion, 1)
  assert.equal(backup.privacy.localOnly, true)
  assert.equal(backup.privacy.containsParentalPin, true)
  assert.equal(backup.privacy.containsPlainTextPin, false)

  // The payload is the stored snapshot, not a sync projection: the private
  // config and progress must survive a faithful backup.
  assert.deepEqual(backup.payload, state)
  assert.equal(backup.payload.config.days[3].hints.main, 'Busca cerca del árbol')
  assert.equal(backup.payload.config.days[3].hidingSpot, 'Caja azul')
  assert.ok(backup.payload.progress.days[3]?.giftFoundAt)
  assert.deepEqual(backup.payload.config.parental.pin, PIN_RECORD)
})

test('the backup never invents configuration and never claims a PIN that is absent', () => {
  const state = sampleState(false)
  const backup = createLocalBackup(state, CREATED_AT)

  assert.equal(backup.privacy.containsParentalPin, false)
  assert.equal(backup.payload.config.parental.pin, null)

  for (const day of [1, 2, 4, 24] as const) {
    assert.equal(backup.payload.config.days[day].hidingSpot, null)
    assert.equal(backup.payload.config.days[day].hints.main, null)
    assert.equal(backup.payload.config.days[day].hints.location, null)
    assert.equal(backup.payload.config.days[day].manuallyUnlocked, false)
  }
})

test('the serialized backup is valid JSON with only the documented top-level keys', () => {
  const state = sampleState(true)
  const serialized = serializeLocalBackup(createLocalBackup(state, CREATED_AT))
  const parsed = JSON.parse(serialized) as Record<string, unknown>

  assert.deepEqual(Object.keys(parsed).sort(), [
    'backupVersion',
    'createdAt',
    'format',
    'payload',
    'privacy',
    'schemaVersion',
    'storageKey',
  ])
  assert.equal(parsed.format, LOCAL_BACKUP_FORMAT)
  assert.equal(parsed.createdAt, CREATED_AT)
  assert.deepEqual(parsed.payload, state)
})

test('the backup filename is stable and filesystem-friendly', () => {
  assert.equal(
    localBackupFileName(CREATED_AT),
    'los24regalos-backup-2026-12-02T21-00-00-000Z.json',
  )
})

test('the family panel keeps the local backup optional and never gates sync on it', () => {
  const section = readFileSync(
    resolve(PROJECT_ROOT, 'src/components/FamilySyncSection.tsx'),
    'utf8',
  )
  const adultPanel = readFileSync(
    resolve(PROJECT_ROOT, 'src/components/AdultPanel.tsx'),
    'utf8',
  )
  const app = readFileSync(resolve(PROJECT_ROOT, 'src/App.tsx'), 'utf8')

  assert.match(section, /onExportBackup/)
  assert.match(section, /Copia de seguridad local \(opcional\)/)
  assert.match(section, /Descargar copia de seguridad local \(JSON\)/)
  assert.match(section, /hash con sal/)
  assert.match(section, /no se sube a\s+Supabase/)
  assert.match(section, /Es opcional: la\s+sincronización no la exige/)
  assert.match(section, /status === 'needs-recovery'/)
  assert.match(section, /Recuperar desde la nube/)
  assert.match(section, /role="alert"/)

  // The former mandatory import/backup gate must be gone from the normal flow.
  assert.doesNotMatch(
    section,
    /importUnlocked|Ya guardé una copia de seguridad local|Importar datos locales a la nube/,
  )

  // The backup is a download only: the component must not write local storage,
  // the album database or the sync metadata.
  assert.doesNotMatch(
    section,
    /localStorage\.(setItem|removeItem|clear)|sessionStorage\.|indexedDB\.|saveAppState\(|saveSyncMetadata\(/,
  )

  assert.match(adultPanel, /<FamilySyncSection/)
  assert.match(adultPanel, /onExportBackup=\{familySync\.exportBackup\}/)
  assert.doesNotMatch(
    app,
    /FamilySyncSection/,
    'the backup and sync controls must render only inside the adult panel',
  )
})

test('the backup action reads the stored snapshot without mutating sync state', () => {
  const hook = readFileSync(
    resolve(PROJECT_ROOT, 'src/sync/useFamilySync.ts'),
    'utf8',
  )
  const download = readFileSync(
    resolve(PROJECT_ROOT, 'src/storage/localBackupDownload.ts'),
    'utf8',
  )

  assert.match(hook, /function exportBackup\(\): BackupExportResult/)
  assert.match(hook, /inspectStoredAppState\(\) !== 'valid'/)
  assert.match(hook, /createLocalBackup\(loadAppState\(\), createdAt\)/)
  assert.match(hook, /downloadLocalBackup\(backup\)/)
  assert.match(hook, /reason: 'local-invalid'/)
  assert.match(hook, /reason: 'download-failed'/)

  // No persistence call belongs to the export path. Read only the function body.
  const start = hook.indexOf('function exportBackup')
  const end = hook.indexOf('async function signIn', start)
  const exportBody = hook.slice(start, end)
  assert.doesNotMatch(exportBody, /saveAppState|saveSyncMetadata|commitMetadata|saveDemoProgress/)

  assert.doesNotMatch(
    download,
    /localStorage\.(setItem|removeItem|clear)|sessionStorage\.|indexedDB\.|saveAppState\(|saveSyncMetadata\(|saveDemoProgress\(/,
  )
})

test('the docs record the real family account protocol and the pending anon/RLS check', () => {
  const familySync = readFileSync(
    resolve(PROJECT_ROOT, 'docs/FAMILY_SYNC.md'),
    'utf8',
  )
  const deployment = readFileSync(
    resolve(PROJECT_ROOT, 'docs/DEPLOYMENT.md'),
    'utf8',
  )
  const qa = readFileSync(
    resolve(PROJECT_ROOT, 'docs/QA_FAMILY_SYNC.md'),
    'utf8',
  )

  assert.match(familySync, /## Optional local backup/)
  assert.match(familySync, /## Automatic first push/)
  assert.match(familySync, /## Real family account protocol/)
  assert.match(familySync, /Source device \(first\)/)
  assert.match(familySync, /Second device/)
  assert.match(familySync, /Offline\/reconnect/)
  assert.match(familySync, /two accounts/)
  assert.match(familySync, /never uploaded to Supabase/)
  assert.match(familySync, /PIN hash/)

  assert.match(deployment, /First real connection on the deployed site/)
  assert.match(deployment, /Source device/)
  assert.match(deployment, /Second device/)
  assert.match(deployment, /anon/)

  assert.match(qa, /First device/)
  assert.match(qa, /Second device/)
  assert.match(qa, /Offline and reconnect/)
  assert.match(qa, /PENDING|Pending/)
  assert.match(qa, /`anon`/)
  assert.match(qa, /RLS/)
})
