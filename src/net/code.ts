// Session codes: short enough to read out and type, with far too many to guess (about 1.3 billion;
// the server also limits wrong tries). For example EMBER-52-K7QM.

const WORDS = ['AEGIS', 'RAVEN', 'EMBER', 'CROWN', 'SPIRE', 'GLOOM', 'TALON', 'CANDLE', 'ASHEN', 'VIGIL', 'OMEN', 'THORN', 'MOTH', 'SIGIL', 'CRYPT', 'DUSK']
/** No I, L, O, 0 or 1: they look alike, and people type these. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

/** A new code; `random` must be unguessable (see Rooms). */
export function newCode(random: () => number): string {
  const word = WORDS[Math.floor(random() * WORDS.length)]
  const end = Array.from({ length: 4 }, () => LETTERS[Math.floor(random() * LETTERS.length)]).join('')
  return `${word}-${10 + Math.floor(random() * 90)}-${end}`
}

/** A code as someone typed it ("ember 52 k7qm"), written the usual way. Anything else comes back tidied, and fits no game. */
export function readCode(typed: string): string {
  const plain = typed.toUpperCase().replace(/[^A-Z0-9]/g, '')
  const m = /^([A-Z]+)(\d\d)([A-Z0-9]{4})$/.exec(plain)
  return m ? `${m[1]}-${m[2]}-${m[3]}` : plain
}
