/**
 * Album store use cases on top of an `AlbumDatabase`.
 *
 * The split keeps IndexedDB details in `albumDb.ts` and lets tests exercise
 * save/list/delete/export with an in-memory mock. Every success value is
 * produced only after the underlying transaction resolves.
 */
import {
  AlbumValidationError,
  albumExportArchiveName,
  albumExportReadme,
  albumTotalBytes,
  buildAlbumMediaMetadata,
  buildAlbumZipManifest,
  createAlbumMediaId,
  resolveAlbumMediaType,
  sortAlbumMedia,
  type AlbumDay,
  type AlbumMediaMetadata,
  type AlbumMediaSource,
  type NewAlbumMetadataInput,
} from '../domain/album'
import { SPECIAL_DAY } from '../domain/types'
import { SPECIAL_TRASTO_PHOTO_ID } from '../domain/special25'
import { AlbumStorageError, mapAlbumStorageError, type AlbumDatabase } from './albumDb'
import { buildZip } from './zip'

export interface SaveAlbumMediaInput {
  readonly day: AlbumDay
  readonly blob: Blob
  readonly mimeType: string
  readonly fileName?: string | null
  readonly source: AlbumMediaSource
}

export interface SaveSpecialTrastoPhotoInput {
  readonly blob: Blob
  readonly mimeType: string
  readonly fileName?: string | null
}

export interface SpecialTrastoPhoto {
  readonly metadata: AlbumMediaMetadata
  readonly blob: Blob
}

export interface AlbumExportResult {
  readonly blob: Blob
  readonly fileName: string
  readonly entryCount: number
  readonly totalBytes: number
}

export interface AlbumStore {
  list(): Promise<AlbumMediaMetadata[]>
  getBlob(id: string): Promise<Blob | null>
  save(input: SaveAlbumMediaInput): Promise<AlbumMediaMetadata>
  remove(id: string): Promise<void>
  /** Upserts the adult-provided Trasto photo under a fixed day 25 id. */
  saveSpecialTrastoPhoto(input: SaveSpecialTrastoPhotoInput): Promise<AlbumMediaMetadata>
  /** Loads the configured Trasto photo, or `null` when none exists. */
  getSpecialTrastoPhoto(): Promise<SpecialTrastoPhoto | null>
  /** Removes only the adult-provided Trasto photo; other day 25 memories stay. */
  removeSpecialTrastoPhoto(): Promise<void>
  exportAll(): Promise<AlbumExportResult>
}

export interface AlbumStoreOptions {
  readonly now?: () => Date
  readonly createId?: (now: Date) => string
}

function asStorageError(error: unknown): AlbumStorageError {
  if (error instanceof AlbumValidationError) {
    throw error
  }

  return mapAlbumStorageError(error)
}

export function createAlbumStore(
  database: AlbumDatabase,
  options: AlbumStoreOptions = {},
): AlbumStore {
  const now = options.now ?? (() => new Date())
  const createId = options.createId ?? createAlbumMediaId

  async function list(): Promise<AlbumMediaMetadata[]> {
    try {
      return sortAlbumMedia(await database.listMetadata())
    } catch (error) {
      throw asStorageError(error)
    }
  }

  async function getBlob(id: string): Promise<Blob | null> {
    try {
      return await database.getBlob(id)
    } catch (error) {
      throw asStorageError(error)
    }
  }

  return {
    list,
    getBlob,

    async save(input) {
      const timestamp = now()
      const metadataInput: NewAlbumMetadataInput = {
        day: input.day,
        mimeType: input.mimeType,
        fileName: input.fileName,
        byteSize: input.blob.size,
        source: input.source,
      }
      const metadata = buildAlbumMediaMetadata(metadataInput, {
        id: createId(timestamp),
        now: timestamp,
      })

      try {
        await database.put({ metadata, blob: input.blob })
      } catch (error) {
        throw asStorageError(error)
      }

      return metadata
    },

    async remove(id) {
      try {
        await database.delete(id)
      } catch (error) {
        throw asStorageError(error)
      }
    },

    async saveSpecialTrastoPhoto(input) {
      const resolved = resolveAlbumMediaType(input.mimeType, input.fileName)

      if (!resolved || resolved.kind !== 'photo') {
        throw new AlbumValidationError(
          'unsupported-type',
          'The Trasto photo must be a supported image.',
        )
      }

      const timestamp = now()
      const metadata = buildAlbumMediaMetadata(
        {
          day: SPECIAL_DAY,
          mimeType: resolved.mimeType,
          fileName: input.fileName ?? 'foto-trasto-dia-25.jpg',
          byteSize: input.blob.size,
          source: 'special',
        },
        { id: SPECIAL_TRASTO_PHOTO_ID, now: timestamp },
      )

      try {
        await database.put({ metadata, blob: input.blob })
      } catch (error) {
        throw asStorageError(error)
      }

      return metadata
    },

    async getSpecialTrastoPhoto() {
      try {
        const listed = await database.listMetadata()
        const metadata = listed.find((entry) => entry.id === SPECIAL_TRASTO_PHOTO_ID)

        if (!metadata) {
          return null
        }

        const blob = await database.getBlob(SPECIAL_TRASTO_PHOTO_ID)

        return blob ? { metadata, blob } : null
      } catch (error) {
        throw asStorageError(error)
      }
    },

    async removeSpecialTrastoPhoto() {
      try {
        await database.delete(SPECIAL_TRASTO_PHOTO_ID)
      } catch (error) {
        throw asStorageError(error)
      }
    },

    async exportAll() {
      const timestamp = now()
      const listed = await list()

      if (listed.length === 0) {
        throw new AlbumValidationError('empty-album', 'There are no memories to export.')
      }

      const manifest = buildAlbumZipManifest(listed)
      const entries = [
        {
          name: 'LEEME.txt',
          data: new Blob([albumExportReadme(timestamp, manifest.length)], {
            type: 'text/plain;charset=utf-8',
          }),
          lastModified: timestamp,
        },
      ]

      for (const item of manifest) {
        const blob = await getBlob(item.media.id)

        if (!blob) {
          throw new AlbumStorageError(
            'not-found',
            `The album blob for ${item.media.id} is missing.`,
          )
        }

        entries.push({
          name: item.name,
          data: blob,
          lastModified: new Date(item.media.createdAt),
        })
      }

      const blob = await buildZip(entries)

      return {
        blob,
        fileName: albumExportArchiveName(timestamp),
        entryCount: manifest.length,
        totalBytes: albumTotalBytes(listed),
      }
    },
  }
}
