/**
 * Day 25 digital special rules.
 *
 * The special is deliberately independent from the 24 missions: it is not a
 * `MissionDay`, it never writes `ProgressState`, it never grants a star and it
 * never requires a completed mission. It shares the private album day
 * namespace only so its two photos can live beside the rest of the memories.
 *
 * Dates use the visitor's LOCAL calendar, exactly like the 24 doors. The
 * special opens at local midnight on 25 December and stays available
 * afterwards. Adult preview is a session-only override.
 */
import { SEASON } from './calendar'
import { SPECIAL_DAY } from './types'

export { SPECIAL_DAY }

/** Stable album id for the adult-provided Trasto photo (upsert, never duplicated). */
export const SPECIAL_TRASTO_PHOTO_ID = 'special25-trasto-photo'

/** Local-only magical send animation; no network request is involved. */
export const SPECIAL25_SEND_ANIMATION_MS = 1800

export const SPECIAL25_MESSAGE =
  '¡Hola! Soy Trasto. Esta noche vuelvo al Polo Norte con Papá Noel, pero antes quiero guardar un recuerdo contigo. Aquí tienes mi foto con tu regalo. Ahora enséñame los regalos de esta Navidad: la foto se quedará en este dispositivo, en nuestro álbum secreto.'

export const SPECIAL25_PHOTO_REQUEST =
  'Ahora tu foto: abre la cámara o elige una imagen de la galería. Si prefieres, también puedes terminar sin enviar ninguna foto.'

export const SPECIAL25_FAREWELL_WITH_PHOTO =
  '¡Ya tengo vuestro recuerdo en mi trineo! La carta y el diploma físicos os esperan bajo el árbol. ¡Hasta la próxima Navidad!'

export const SPECIAL25_FAREWELL_WITHOUT_PHOTO =
  'Me llevo vuestro recuerdo en el corazón. La carta y el diploma físicos os esperan bajo el árbol. ¡Hasta la próxima Navidad!'

export const SPECIAL25_PHYSICAL_KEEPSAKE_NOTE =
  'La carta y el diploma siguen siendo físicos: la app no los sustituye ni los borra.'

function localDateKey(date: Date): number {
  return date.getFullYear() * 10_000 + (date.getMonth() + 1) * 100 + date.getDate()
}

/** Local midnight of 25 December of the active season. */
export function getSpecial25ReleaseDate(year: number = SEASON.year): Date {
  return new Date(year, SEASON.month - 1, SPECIAL_DAY)
}

/** True from local midnight on 25 December onwards. */
export function isSpecial25Released(now: Date = new Date()): boolean {
  return localDateKey(now) >= localDateKey(getSpecial25ReleaseDate())
}

/**
 * Child availability: the local date opens the special. Adult preview and the
 * isolated demo store may open it earlier for family review without touching
 * child progress.
 */
export function isSpecial25Available(
  now: Date = new Date(),
  adultPreview = false,
): boolean {
  return adultPreview || isSpecial25Released(now)
}
