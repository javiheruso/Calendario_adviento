import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import {
  SPECIAL25_FAREWELL_WITHOUT_PHOTO,
  SPECIAL25_MESSAGE,
  SPECIAL25_PHYSICAL_KEEPSAKE_NOTE,
  SPECIAL25_SEND_ANIMATION_MS,
  SPECIAL_DAY,
  SPECIAL_TRASTO_PHOTO_ID,
  getSpecial25ReleaseDate,
  isSpecial25Available,
  isSpecial25Released,
} from '../src/domain/special25'

test('the day 25 special opens at local midnight and stays available', () => {
  const release = getSpecial25ReleaseDate()

  assert.equal(release.getFullYear(), 2026)
  assert.equal(release.getMonth(), 11)
  assert.equal(release.getDate(), 25)
  assert.equal(release.getHours(), 0)

  assert.equal(isSpecial25Released(new Date(2026, 11, 24, 23, 59, 59, 999)), false)
  assert.equal(isSpecial25Released(new Date(2026, 11, 25, 0, 0, 0, 0)), true)
  assert.equal(isSpecial25Released(new Date(2026, 11, 26, 12, 0, 0, 0)), true)
  assert.equal(isSpecial25Released(new Date(2027, 0, 1, 0, 0, 0, 0)), true)
})

test('adult preview can open the special before the release date', () => {
  const before = new Date(2026, 11, 20, 12, 0, 0, 0)

  assert.equal(isSpecial25Available(before, false), false)
  assert.equal(isSpecial25Available(before, true), true)
  assert.equal(isSpecial25Available(new Date(2026, 11, 25, 0, 0, 0, 0), false), true)
})

test('the special keeps a stable identity and a local-only send animation', () => {
  assert.equal(SPECIAL_DAY, 25)
  assert.equal(SPECIAL_TRASTO_PHOTO_ID, 'special25-trasto-photo')
  assert.ok(SPECIAL25_SEND_ANIMATION_MS > 0)
  assert.ok(Number.isFinite(SPECIAL25_SEND_ANIMATION_MS))
})

test('the special copy keeps the physical letter and diploma explicit', () => {
  assert.match(SPECIAL25_MESSAGE, /foto/i)
  assert.match(SPECIAL25_MESSAGE, /dispositivo/i)
  assert.match(SPECIAL25_FAREWELL_WITHOUT_PHOTO, /carta/i)
  assert.match(SPECIAL25_FAREWELL_WITHOUT_PHOTO, /diploma/i)
  assert.match(SPECIAL25_PHYSICAL_KEEPSAKE_NOTE, /físicos/i)
  assert.match(SPECIAL25_PHYSICAL_KEEPSAKE_NOTE, /no los sustituye/i)
})
