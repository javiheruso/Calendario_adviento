/**
 * Reviewed day 7 style-locution source files.
 *
 * No component imports this module, so the reviewed MP3 file names never enter
 * the production bundle. Tests and the review document use it to keep the
 * traceability between a style contract and its ZIP entry.
 */
import type { KaraokeStyleId } from './karaoke'

export const KARAOKE_STYLE_SOURCE_FILES: Readonly<
  Record<KaraokeStyleId, string>
> = {
  robot: 'locuciones/dia07-estilo01.mp3',
  mouse: 'locuciones/dia07-estilo02.mp3',
  giant: 'locuciones/dia07-estilo03.mp3',
  sleepy: 'locuciones/dia07-estilo04.mp3',
  laugh: 'locuciones/dia07-estilo05.mp3',
  'pop-star': 'locuciones/dia07-estilo06.mp3',
}

export function karaokeStyleSourceFile(style: KaraokeStyleId): string {
  return KARAOKE_STYLE_SOURCE_FILES[style]
}
