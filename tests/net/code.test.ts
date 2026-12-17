import { expect, it } from 'vitest'
import { newCode, readCode } from '../../src/net/code'
import { secureRandom } from '../../src/net/rooms'

it('makes codes of a word, two digits and five characters that never look alike', () => {
  for (let i = 0; i < 200; i++) expect(newCode(secureRandom)).toMatch(/^[A-Z]+-[1-9]\d-[A-HJKMNP-Z2-9]{5}$/)
})

it('uses many different words, not one most of the time', () => {
  const words = new Set(Array.from({ length: 400 }, () => newCode(secureRandom).split('-')[0]))
  expect(words.size).toBeGreaterThan(40) // of 64
})

it('reads a code however it was typed, old four-character ones too', () => {
  expect(readCode('heron 38 k7qmz')).toBe('HERON-38-K7QMZ')
  expect(readCode('  Ember-52-k7qm ')).toBe('EMBER-52-K7QM')
  expect(readCode('nonsense')).toBe('NONSENSE')
})
