/**
 * IndexedDB storage for the adult-provided karaoke instrumental base.
 *
 * The blob never leaves the device: it is written here from a local file and
 * played through an object URL. A separate metadata store keeps the adult panel
 * cheap to load without pulling the audio blob. Saves and deletes touch both
 * stores in one transaction so the panel cannot advertise a file whose blob is
 * missing. Every failure is mapped to a stable code; the UI never reports a
 * false success.
 */
import {
  KARAOKE_INSTRUMENTAL_MAX_BYTES,
  validateKaraokeInstrumentalFile,
} from '../domain/games/karaokeInstrumental'

export const KARAOKE_INSTRUMENTAL_DB_NAME = 'los24regalos-karaoke'
export const KARAOKE_INSTRUMENTAL_DB_VERSION = 1
export const KARAOKE_INSTRUMENTAL_METADATA_STORE = 'metadata'
export const KARAOKE_INSTRUMENTAL_BLOB_STORE = 'blob'
export const KARAOKE_INSTRUMENTAL_ID = 'karaoke-base'

export type KaraokeInstrumentalStorageErrorCode =
  | 'quota'
  | 'unavailable'
  | 'blocked'
  | 'transaction'
  | 'invalid'

export class KaraokeInstrumentalStorageError extends Error {
  readonly code: KaraokeInstrumentalStorageErrorCode

  constructor(code: KaraokeInstrumentalStorageErrorCode, message: string) {
    super(message)
    this.name = 'KaraokeInstrumentalStorageError'
    this.code = code
  }
}

export interface KaraokeInstrumentalMetadata {
  readonly id: typeof KARAOKE_INSTRUMENTAL_ID
  readonly fileName: string
  readonly mimeType: string
  readonly byteSize: number
  readonly updatedAt: string
}

export interface KaraokeInstrumentalRecord {
  readonly metadata: KaraokeInstrumentalMetadata
  readonly blob: Blob
}

export interface SaveKaraokeInstrumentalInput {
  readonly blob: Blob
  readonly fileName: string
  readonly mimeType?: string
  /** Injectable clock for deterministic tests. */
  readonly updatedAt?: string
}

export interface KaraokeInstrumentalStore {
  getMetadata(): Promise<KaraokeInstrumentalMetadata | null>
  get(): Promise<KaraokeInstrumentalRecord | null>
  save(input: SaveKaraokeInstrumentalInput): Promise<KaraokeInstrumentalMetadata>
  delete(): Promise<void>
}

function errorName(error: unknown): string {
  return typeof error === 'object' && error !== null && 'name' in error
    ? String((error as { name: unknown }).name)
    : ''
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : ''
}

/** Maps browser storage failures to codes the adult panel can explain. */
export function mapKaraokeInstrumentalError(
  error: unknown,
): KaraokeInstrumentalStorageError {
  if (error instanceof KaraokeInstrumentalStorageError) {
    return error
  }

  const name = errorName(error)
  const message = errorMessage(error)

  if (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    /quota|storage is full|disk is full/i.test(message)
  ) {
    return new KaraokeInstrumentalStorageError(
      'quota',
      'The device has no space left for the karaoke instrumental.',
    )
  }

  if (name === 'SecurityError' || name === 'InvalidAccessError') {
    return new KaraokeInstrumentalStorageError(
      'blocked',
      'The browser blocked local karaoke storage.',
    )
  }

  return new KaraokeInstrumentalStorageError(
    'transaction',
    'The karaoke storage transaction failed.',
  )
}

export function karaokeInstrumentalErrorMessage(error: unknown): string {
  const mapped = mapKaraokeInstrumentalError(error)

  switch (mapped.code) {
    case 'quota':
      return 'No hay espacio suficiente en este dispositivo para guardar la base instrumental. Libera espacio e inténtalo de nuevo.'
    case 'unavailable':
      return 'Este navegador no permite guardar la base instrumental en el dispositivo.'
    case 'blocked':
      return 'El navegador ha bloqueado el almacenamiento local de la base instrumental.'
    case 'invalid':
      return 'La base instrumental no cumple el formato esperado.'
    case 'transaction':
      return 'No se pudo guardar la base instrumental. Inténtalo de nuevo.'
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function normalizeKaraokeInstrumentalMetadata(
  value: unknown,
): KaraokeInstrumentalMetadata | null {
  if (!isObject(value)) {
    return null
  }

  if (
    value.id !== KARAOKE_INSTRUMENTAL_ID ||
    typeof value.fileName !== 'string' ||
    value.fileName.trim().length === 0 ||
    typeof value.mimeType !== 'string' ||
    typeof value.byteSize !== 'number' ||
    !Number.isFinite(value.byteSize) ||
    value.byteSize <= 0 ||
    value.byteSize > KARAOKE_INSTRUMENTAL_MAX_BYTES ||
    typeof value.updatedAt !== 'string' ||
    Number.isNaN(Date.parse(value.updatedAt))
  ) {
    return null
  }

  return {
    id: KARAOKE_INSTRUMENTAL_ID,
    fileName: value.fileName,
    mimeType: value.mimeType,
    byteSize: value.byteSize,
    updatedAt: value.updatedAt,
  }
}

function getGlobalIndexedDb(): IDBFactory | null {
  return typeof indexedDB === 'undefined' ? null : indexedDB
}

export function isKaraokeInstrumentalStorageAvailable(): boolean {
  return getGlobalIndexedDb() !== null
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(mapKaraokeInstrumentalError(request.error))
  })
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(mapKaraokeInstrumentalError(transaction.error))
    transaction.onabort = () => reject(mapKaraokeInstrumentalError(transaction.error))
  })
}

function openDatabaseRequest(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest

    try {
      request = factory.open(
        KARAOKE_INSTRUMENTAL_DB_NAME,
        KARAOKE_INSTRUMENTAL_DB_VERSION,
      )
    } catch (error) {
      reject(mapKaraokeInstrumentalError(error))
      return
    }

    request.onupgradeneeded = () => {
      const database = request.result

      if (!database.objectStoreNames.contains(KARAOKE_INSTRUMENTAL_METADATA_STORE)) {
        database.createObjectStore(KARAOKE_INSTRUMENTAL_METADATA_STORE, {
          keyPath: 'id',
        })
      }

      if (!database.objectStoreNames.contains(KARAOKE_INSTRUMENTAL_BLOB_STORE)) {
        database.createObjectStore(KARAOKE_INSTRUMENTAL_BLOB_STORE, {
          keyPath: 'id',
        })
      }
    }

    request.onblocked = () => {
      reject(
        new KaraokeInstrumentalStorageError(
          'blocked',
          'The karaoke database upgrade is blocked.',
        ),
      )
    }

    request.onerror = () => reject(mapKaraokeInstrumentalError(request.error))

    request.onsuccess = () => {
      const database = request.result
      database.onversionchange = () => database.close()
      resolve(database)
    }
  })
}

/**
 * Creates the production adapter. Passing `null` (tests, browsers without
 * IndexedDB) makes every operation reject with `unavailable` instead of
 * silently falling back to a weaker store.
 */
export function createIndexedDbKaraokeInstrumentalStore(
  factory: IDBFactory | null = getGlobalIndexedDb(),
): KaraokeInstrumentalStore {
  let databasePromise: Promise<IDBDatabase> | null = null

  function openDatabase(): Promise<IDBDatabase> {
    if (!factory) {
      return Promise.reject(
        new KaraokeInstrumentalStorageError(
          'unavailable',
          'IndexedDB is not available in this browser.',
        ),
      )
    }

    if (!databasePromise) {
      databasePromise = openDatabaseRequest(factory).catch((error: unknown) => {
        databasePromise = null
        throw error
      })
    }

    return databasePromise
  }

  return {
    async getMetadata() {
      const database = await openDatabase()
      const transaction = database.transaction(
        KARAOKE_INSTRUMENTAL_METADATA_STORE,
        'readonly',
      )
      const result = await requestResult(
        transaction.objectStore(KARAOKE_INSTRUMENTAL_METADATA_STORE).get(
          KARAOKE_INSTRUMENTAL_ID,
        ),
      )

      return normalizeKaraokeInstrumentalMetadata(result)
    },

    async get() {
      const database = await openDatabase()
      const transaction = database.transaction(
        [KARAOKE_INSTRUMENTAL_METADATA_STORE, KARAOKE_INSTRUMENTAL_BLOB_STORE],
        'readonly',
      )
      const [rawMetadata, rawBlob] = await Promise.all([
        requestResult(
          transaction.objectStore(KARAOKE_INSTRUMENTAL_METADATA_STORE).get(
            KARAOKE_INSTRUMENTAL_ID,
          ),
        ),
        requestResult(
          transaction.objectStore(KARAOKE_INSTRUMENTAL_BLOB_STORE).get(
            KARAOKE_INSTRUMENTAL_ID,
          ),
        ),
      ])
      const metadata = normalizeKaraokeInstrumentalMetadata(rawMetadata)

      if (
        !metadata ||
        !isObject(rawBlob) ||
        !(rawBlob.blob instanceof Blob)
      ) {
        return null
      }

      return { metadata, blob: rawBlob.blob }
    },

    async save(input) {
      const fileName = input.fileName.trim()
      const mimeType = input.mimeType ?? input.blob.type ?? ''
      const issue = validateKaraokeInstrumentalFile({
        fileName,
        mimeType,
        byteSize: input.blob.size,
      })

      if (issue) {
        throw new KaraokeInstrumentalStorageError(
          'invalid',
          `The karaoke instrumental is not valid: ${issue}.`,
        )
      }

      const metadata: KaraokeInstrumentalMetadata = {
        id: KARAOKE_INSTRUMENTAL_ID,
        fileName,
        mimeType,
        byteSize: input.blob.size,
        updatedAt: input.updatedAt ?? new Date().toISOString(),
      }
      const database = await openDatabase()
      const transaction = database.transaction(
        [KARAOKE_INSTRUMENTAL_METADATA_STORE, KARAOKE_INSTRUMENTAL_BLOB_STORE],
        'readwrite',
      )
      const done = transactionDone(transaction)

      await Promise.all([
        requestResult(
          transaction.objectStore(KARAOKE_INSTRUMENTAL_METADATA_STORE).put(metadata),
        ),
        requestResult(
          transaction.objectStore(KARAOKE_INSTRUMENTAL_BLOB_STORE).put({
            id: KARAOKE_INSTRUMENTAL_ID,
            blob: input.blob,
          }),
        ),
        done,
      ])

      return metadata
    },

    async delete() {
      const database = await openDatabase()
      const transaction = database.transaction(
        [KARAOKE_INSTRUMENTAL_METADATA_STORE, KARAOKE_INSTRUMENTAL_BLOB_STORE],
        'readwrite',
      )
      const done = transactionDone(transaction)

      await Promise.all([
        requestResult(
          transaction
            .objectStore(KARAOKE_INSTRUMENTAL_METADATA_STORE)
            .delete(KARAOKE_INSTRUMENTAL_ID),
        ),
        requestResult(
          transaction
            .objectStore(KARAOKE_INSTRUMENTAL_BLOB_STORE)
            .delete(KARAOKE_INSTRUMENTAL_ID),
        ),
        done,
      ])
    },
  }
}
