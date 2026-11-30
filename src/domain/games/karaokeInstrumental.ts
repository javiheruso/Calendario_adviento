/**
 * Local-only validation for the adult-provided karaoke instrumental base.
 *
 * The instrumental never becomes a project asset: it is chosen from the
 * family's device, stored only in IndexedDB and played from an object URL.
 * These pure checks keep the adult panel from storing empty, oversized or
 * non-audio files and mirror the album's honest failure posture.
 */

export const KARAOKE_INSTRUMENTAL_MAX_BYTES = 25 * 1024 * 1024

export type KaraokeInstrumentalIssue =
  | 'empty'
  | 'missing-name'
  | 'too-large'
  | 'unsupported-type'

export interface KaraokeInstrumentalCandidate {
  readonly fileName: string
  readonly mimeType: string
  readonly byteSize: number
}

function isAudioMimeType(mimeType: string): boolean {
  return mimeType.toLowerCase().startsWith('audio/')
}

/**
 * Returns the first blocking issue, or `null` when the file can be stored.
 * Browsers may report an empty MIME type for a local audio file, so the
 * extension is accepted as a fallback while still rejecting obvious non-audio
 * files such as images or videos.
 */
export function validateKaraokeInstrumentalFile(
  candidate: KaraokeInstrumentalCandidate,
): KaraokeInstrumentalIssue | null {
  if (candidate.fileName.trim().length === 0) {
    return 'missing-name'
  }

  if (!Number.isFinite(candidate.byteSize) || candidate.byteSize <= 0) {
    return 'empty'
  }

  if (candidate.byteSize > KARAOKE_INSTRUMENTAL_MAX_BYTES) {
    return 'too-large'
  }

  const mimeType = candidate.mimeType.trim()

  if (mimeType.length === 0) {
    return /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|webm)$/i.test(candidate.fileName)
      ? null
      : 'unsupported-type'
  }

  return isAudioMimeType(mimeType) ? null : 'unsupported-type'
}

export function karaokeInstrumentalIssueMessage(
  issue: KaraokeInstrumentalIssue,
): string {
  switch (issue) {
    case 'missing-name':
      return 'El archivo no tiene nombre. Elige un audio de la base instrumental.'
    case 'empty':
      return 'El archivo está vacío. Elige un audio válido.'
    case 'too-large':
      return 'El archivo es demasiado grande para guardarlo en este dispositivo. Usa un audio de menos de 25 MB.'
    case 'unsupported-type':
      return 'Ese archivo no parece ser audio. Elige un MP3, M4A, OGG, WAV u otro formato de audio.'
  }
}
