import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import { AUDIO_CATALOG, type AudioEntry } from '../src/domain/audioCatalog'
import { PUBLISHED_AUDIO_ASSETS } from '../src/domain/publishedAudioAssets'
import {
  DEFAULT_KARAOKE_TIMING,
  KARAOKE_CONTENT_CONFIG,
  KARAOKE_STYLE_VOICES,
  karaokeTimingIssues,
} from '../src/domain/games/karaoke'
import {
  KARAOKE_INSTRUMENTAL_MAX_BYTES,
  validateKaraokeInstrumentalFile,
} from '../src/domain/games/karaokeInstrumental'
import {
  KARAOKE_INSTRUMENTAL_BLOB_STORE,
  KARAOKE_INSTRUMENTAL_ID,
  KARAOKE_INSTRUMENTAL_METADATA_STORE,
  KaraokeInstrumentalStorageError,
  createIndexedDbKaraokeInstrumentalStore,
  normalizeKaraokeInstrumentalMetadata,
} from '../src/storage/karaokeInstrumental'
import {
  KARAOKE_TIMING_KEY,
  KARAOKE_TIMING_SCHEMA_VERSION,
  loadKaraokeTiming,
  saveKaraokeTiming,
} from '../src/storage/karaokeTiming'

const PROJECT_ROOT = resolve(__dirname, '../../..')
const PUBLIC_ROOT = resolve(PROJECT_ROOT, 'public')
const AUDIO_EXTENSIONS = new Set([
  '.mp3',
  '.m4a',
  '.aac',
  '.wav',
  '.ogg',
  '.oga',
  '.opus',
  '.flac',
])

class MemoryStorage implements Storage {
  private readonly data = new Map<string, string>()

  get length(): number {
    return this.data.size
  }

  clear(): void {
    this.data.clear()
  }

  getItem(key: string): string | null {
    return this.data.get(key) ?? null
  }

  key(index: number): string | null {
    return Array.from(this.data.keys())[index] ?? null
  }

  removeItem(key: string): void {
    this.data.delete(key)
  }

  setItem(key: string, value: string): void {
    this.data.set(key, value)
  }
}

/**
 * Minimal IndexedDB mock: enough of the API for the karaoke adapter to open its
 * two-store schema, run transactions and report quota failures.
 */
interface FakeRequest<T> {
  result: T
  error: unknown
  onsuccess: (() => void) | null
  onerror: (() => void) | null
  onupgradeneeded: (() => void) | null
  onblocked: (() => void) | null
}

function request<T>(result: T): FakeRequest<T> {
  return {
    result,
    error: null,
    onsuccess: null,
    onerror: null,
    onupgradeneeded: null,
    onblocked: null,
  }
}

class FakeTransaction {
  oncomplete: (() => void) | null = null
  onerror: (() => void) | null = null
  onabort: (() => void) | null = null
  error: unknown = null
  private readonly database: FakeDatabase
  private readonly failWith: unknown

  constructor(database: FakeDatabase) {
    this.database = database
    this.failWith = database.factory.failWith

    setTimeout(() => {
      if (this.failWith) {
        this.error = this.failWith
        this.onerror?.()
        this.onabort?.()
        return
      }

      this.oncomplete?.()
    }, 0)
  }

  objectStore(name: string): FakeObjectStore {
    const records = this.database.stores.get(name)

    if (!records) {
      throw new Error(`Unknown store ${name}`)
    }

    return new FakeObjectStore(this, records)
  }
}

class FakeObjectStore {
  private readonly transaction: FakeTransaction
  readonly records: Map<string, unknown>

  constructor(transaction: FakeTransaction, records: Map<string, unknown>) {
    this.transaction = transaction
    this.records = records
  }

  get(key: string): FakeRequest<unknown> {
    const fakeRequest = request<unknown>(undefined)

    setTimeout(() => {
      if (this.transaction.error) {
        fakeRequest.error = this.transaction.error
        fakeRequest.onerror?.()
        return
      }

      fakeRequest.result = this.records.get(key)
      fakeRequest.onsuccess?.()
    }, 0)

    return fakeRequest
  }

  put(value: unknown): FakeRequest<string> {
    const fakeRequest = request<string>('')
    const key = (value as { id?: string }).id ?? ''

    setTimeout(() => {
      if (this.transaction.error) {
        fakeRequest.error = this.transaction.error
        fakeRequest.onerror?.()
        return
      }

      this.records.set(key, value)
      fakeRequest.result = key
      fakeRequest.onsuccess?.()
    }, 0)

    return fakeRequest
  }

  delete(key: string): FakeRequest<undefined> {
    const fakeRequest = request<undefined>(undefined)

    setTimeout(() => {
      if (this.transaction.error) {
        fakeRequest.error = this.transaction.error
        fakeRequest.onerror?.()
        return
      }

      this.records.delete(key)
      fakeRequest.onsuccess?.()
    }, 0)

    return fakeRequest
  }
}

class FakeDatabase {
  readonly stores = new Map<string, Map<string, unknown>>()
  readonly objectStoreNames = {
    contains: (name: string) => this.stores.has(name),
  }
  onversionchange: (() => void) | null = null
  readonly factory: FakeIndexedDb

  constructor(factory: FakeIndexedDb) {
    this.factory = factory
  }

  createObjectStore(name: string): void {
    this.stores.set(name, new Map())
  }

  transaction(): FakeTransaction {
    return new FakeTransaction(this)
  }

  close(): void {}
}

class FakeIndexedDb {
  readonly databases: FakeDatabase[] = []
  failWith: unknown = null

  open(): FakeRequest<FakeDatabase> {
    const fakeRequest = request<FakeDatabase>(undefined as unknown as FakeDatabase)
    const database = new FakeDatabase(this)
    this.databases.push(database)
    fakeRequest.result = database

    setTimeout(() => {
      fakeRequest.onupgradeneeded?.()
      fakeRequest.onsuccess?.()
    }, 0)

    return fakeRequest
  }
}

function audioFile(): File {
  return new File([new Uint8Array([1, 2, 3, 4])], 'base-instrumental.mp3', {
    type: 'audio/mpeg',
  })
}

test('edited karaoke timing round-trips through local storage', () => {
  const storage = new MemoryStorage()
  const custom = {
    ...DEFAULT_KARAOKE_TIMING,
    lines: DEFAULT_KARAOKE_TIMING.lines.map((line, index) => ({
      ...line,
      startSeconds: index * 5,
      endSeconds: (index + 1) * 5,
    })),
    styles: DEFAULT_KARAOKE_TIMING.styles.map((style, index) => ({
      ...style,
      startSeconds: index * 10,
      endSeconds: (index + 1) * 10,
    })),
  }

  assert.equal(saveKaraokeTiming(custom, storage), true)
  assert.deepEqual(loadKaraokeTiming(storage), custom)

  const raw = storage.getItem(KARAOKE_TIMING_KEY)
  assert.ok(raw)
  assert.equal(JSON.parse(raw).schemaVersion, KARAOKE_TIMING_SCHEMA_VERSION)
})

test('corrupt or invalid karaoke timing falls back to the approved default', () => {
  const storage = new MemoryStorage()
  storage.setItem(KARAOKE_TIMING_KEY, '{not-json')
  assert.equal(loadKaraokeTiming(storage), DEFAULT_KARAOKE_TIMING)

  storage.setItem(
    KARAOKE_TIMING_KEY,
    JSON.stringify({
      schemaVersion: KARAOKE_TIMING_SCHEMA_VERSION,
      timing: {
        lines: [{ id: 'karaoke-line-1', startSeconds: 30, endSeconds: 1 }],
        styles: [],
      },
    }),
  )
  assert.equal(loadKaraokeTiming(storage), DEFAULT_KARAOKE_TIMING)
  assert.deepEqual(karaokeTimingIssues(DEFAULT_KARAOKE_TIMING), [])
})

test('a refused timing write reports false instead of a false success', () => {
  const storage = {
    get length() {
      return 0
    },
    clear() {},
    getItem() {
      return null
    },
    key() {
      return null
    },
    removeItem() {},
    setItem() {
      throw Object.assign(new Error('full'), { name: 'QuotaExceededError' })
    },
  } satisfies Storage

  assert.equal(saveKaraokeTiming(DEFAULT_KARAOKE_TIMING, storage), false)
})

test('instrumental validation rejects empty, oversized and non-audio files', () => {
  assert.equal(
    validateKaraokeInstrumentalFile({
      fileName: 'base.mp3',
      mimeType: 'audio/mpeg',
      byteSize: 10,
    }),
    null,
  )
  assert.equal(
    validateKaraokeInstrumentalFile({
      fileName: 'base.mp3',
      mimeType: '',
      byteSize: 10,
    }),
    null,
  )
  assert.equal(
    validateKaraokeInstrumentalFile({
      fileName: 'base.pdf',
      mimeType: 'application/pdf',
      byteSize: 10,
    }),
    'unsupported-type',
  )
  assert.equal(
    validateKaraokeInstrumentalFile({
      fileName: 'base.mp3',
      mimeType: 'audio/mpeg',
      byteSize: 0,
    }),
    'empty',
  )
  assert.equal(
    validateKaraokeInstrumentalFile({
      fileName: 'base.mp3',
      mimeType: 'audio/mpeg',
      byteSize: KARAOKE_INSTRUMENTAL_MAX_BYTES + 1,
    }),
    'too-large',
  )
})

test('IndexedDB adapter round-trips, replaces and deletes the instrumental', async () => {
  const factory = new FakeIndexedDb()
  const store = createIndexedDbKaraokeInstrumentalStore(
    factory as unknown as IDBFactory,
  )

  const first = await store.save({
    blob: audioFile(),
    fileName: 'base-instrumental.mp3',
    mimeType: 'audio/mpeg',
    updatedAt: '2026-12-07T10:00:00.000Z',
  })

  assert.equal(first.id, KARAOKE_INSTRUMENTAL_ID)
  assert.equal(first.fileName, 'base-instrumental.mp3')
  assert.equal((await store.getMetadata())?.byteSize, 4)
  assert.equal(await (await store.get())?.blob.text(), '\u0001\u0002\u0003\u0004')

  const replacement = await store.save({
    blob: new File([new Uint8Array([9, 9])], 'otra-base.mp3', {
      type: 'audio/mpeg',
    }),
    fileName: 'otra-base.mp3',
    mimeType: 'audio/mpeg',
    updatedAt: '2026-12-08T10:00:00.000Z',
  })
  assert.equal(replacement.fileName, 'otra-base.mp3')
  assert.equal((await store.getMetadata())?.byteSize, 2)

  await store.delete()
  assert.equal(await store.getMetadata(), null)
  assert.equal(await store.get(), null)

  const schema = factory.databases[0]
  assert.equal(schema?.stores.has(KARAOKE_INSTRUMENTAL_METADATA_STORE), true)
  assert.equal(schema?.stores.has(KARAOKE_INSTRUMENTAL_BLOB_STORE), true)
})

test('instrumental storage maps quota failures and invalid input', async () => {
  const quotaFactory = new FakeIndexedDb()
  quotaFactory.failWith = Object.assign(new Error('full'), {
    name: 'QuotaExceededError',
  })
  const quotaStore = createIndexedDbKaraokeInstrumentalStore(
    quotaFactory as unknown as IDBFactory,
  )

  await assert.rejects(
    quotaStore.save({
      blob: audioFile(),
      fileName: 'base-instrumental.mp3',
      mimeType: 'audio/mpeg',
    }),
    (error: unknown) =>
      error instanceof KaraokeInstrumentalStorageError && error.code === 'quota',
  )

  const store = createIndexedDbKaraokeInstrumentalStore(
    new FakeIndexedDb() as unknown as IDBFactory,
  )
  await assert.rejects(
    store.save({
      blob: new File(['pdf'], 'base.pdf', { type: 'application/pdf' }),
      fileName: 'base.pdf',
      mimeType: 'application/pdf',
    }),
    (error: unknown) =>
      error instanceof KaraokeInstrumentalStorageError && error.code === 'invalid',
  )
})

test('instrumental storage is unavailable without IndexedDB', async () => {
  const store = createIndexedDbKaraokeInstrumentalStore(null)

  await assert.rejects(
    store.get(),
    (error: unknown) =>
      error instanceof KaraokeInstrumentalStorageError &&
      error.code === 'unavailable',
  )
})

test('stored instrumental metadata is validated before use', () => {
  assert.equal(normalizeKaraokeInstrumentalMetadata(null), null)
  assert.equal(
    normalizeKaraokeInstrumentalMetadata({
      id: KARAOKE_INSTRUMENTAL_ID,
      fileName: 'base.mp3',
      mimeType: 'audio/mpeg',
      byteSize: 10,
      updatedAt: 'not-a-date',
    }),
    null,
  )
})

function walk(directory: string): string[] {
  const entries: string[] = []

  for (const name of readdirSync(directory)) {
    const absolute = resolve(directory, name)

    if (statSync(absolute).isDirectory()) {
      entries.push(...walk(absolute))
    } else {
      entries.push(absolute)
    }
  }

  return entries
}

test('only the 236 final MP3 files are published and karaoke audio stays local', () => {
  const publishedAudio = walk(PUBLIC_ROOT).filter((file) =>
    AUDIO_EXTENSIONS.has(extname(file).toLowerCase()),
  )
  const relative = publishedAudio.map((file) =>
    file.slice(PUBLIC_ROOT.length + 1).split('\\').join('/'),
  )

  assert.equal(relative.length, 236, 'public/ must contain exactly 236 MP3 files')
  assert.deepEqual(
    [...relative].sort(),
    PUBLISHED_AUDIO_ASSETS.map((asset) => asset.src).sort(),
  )
  assert.equal(
    relative.some((file) => !file.startsWith('assets/audio/final/')),
    false,
    'every published MP3 must live under assets/audio/final/',
  )

  const fileEntries = (Object.entries(AUDIO_CATALOG) as [string, AudioEntry][]).filter(
    ([, entry]) => entry.kind === 'file',
  )
  assert.deepEqual(fileEntries, [], 'the fallback catalog must not activate file cues')

  assert.equal(KARAOKE_CONTENT_CONFIG.authorized, false)
  assert.equal(KARAOKE_CONTENT_CONFIG.instrumentalPath, null)
  assert.equal(KARAOKE_CONTENT_CONFIG.guideVocalPath, null)

  // The six reviewed style locutions are part of the published pack and are
  // played by asset key; the carol base and lyric stay local and unauthorized.
  for (const voice of KARAOKE_STYLE_VOICES) {
    assert.equal(voice.authorized, true)
    assert.equal(voice.src, null)
    assert.ok(
      relative.includes(
        `assets/audio/final/locuciones/dia07-estilo0${KARAOKE_STYLE_VOICES.indexOf(voice) + 1}.mp3`,
      ),
      voice.assetKey,
    )
  }

  assert.equal(
    relative.some((file) => /karaoke|instrumental/i.test(file)),
    false,
    'the instrumental must never become a public asset',
  )
})

test('karaoke storage and playback never upload the instrumental', () => {
  for (const file of [
    'src/storage/karaokeInstrumental.ts',
    'src/components/KaraokeSettingsSection.tsx',
    'src/components/games/KaraokeGame.tsx',
  ]) {
    const source = readFileSync(resolve(PROJECT_ROOT, file), 'utf8')

    assert.doesNotMatch(source, /fetch\s*\(/, `${file} must not fetch`)
    assert.doesNotMatch(
      source,
      /XMLHttpRequest|WebSocket|sendBeacon|navigator\.sendBeacon/,
      `${file} must not send the instrumental to a network`,
    )
  }
})
