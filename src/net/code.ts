// Session codes: short enough to read out and type, with far too many to guess (64 words × 90 ×
// 31^5 ≈ 165 billion; the server also limits wrong tries). For example HERON-38-K7QMZ.

const WORDS = [
  'AEGIS', 'RAVEN', 'EMBER', 'CROWN', 'SPIRE', 'GLOOM', 'TALON', 'CANDLE', 'ASHEN', 'VIGIL', 'OMEN', 'THORN',
  'MOTH', 'SIGIL', 'CRYPT', 'DUSK', 'ACORN', 'AMBER', 'ANVIL', 'ARROW', 'BRAMBLE', 'CEDAR', 'CINDER',
  'CLOAK', 'COBALT', 'CORAL', 'COMET', 'DAGGER', 'EAGLE', 'FERN', 'FLINT', 'FROST', 'GARNET', 'GLADE',
  'HAZEL', 'HERON', 'HOLLOW', 'IVORY', 'JADE', 'LANTERN', 'LOTUS', 'MAPLE', 'MARSH', 'MEADOW', 'MIST',
  'NOVA', 'ONYX', 'OPAL', 'OWL', 'PEBBLE', 'PINE', 'QUARTZ', 'RIDDLE', 'RIVER', 'ROWAN', 'SABLE', 'STONE',
  'TIDE', 'TORCH', 'WILLOW', 'BADGER', 'BIRCH', 'LARK', 'WREN',
]
/** No I, L, O, 0 or 1: they look alike, and people type these. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

/** A new code; `random` must be unguessable (see Rooms). */
export function newCode(random: () => number): string {
  const word = WORDS[Math.floor(random() * WORDS.length)]
  const end = Array.from({ length: 5 }, () => LETTERS[Math.floor(random() * LETTERS.length)]).join('')
  return `${word}-${10 + Math.floor(random() * 90)}-${end}`
}

/** A code as someone typed it ("heron 38 k7qmz"), written the usual way. Anything else comes back tidied, and fits no game. */
export function readCode(typed: string): string {
  const plain = typed.toUpperCase().replace(/[^A-Z0-9]/g, '')
  const m = /^([A-Z]+)(\d\d)([A-Z0-9]{4,5})$/.exec(plain)
  return m ? `${m[1]}-${m[2]}-${m[3]}` : plain
}
