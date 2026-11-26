// A player's own guesses about the others ("I think seat 4 is the Chef, and good"), kept only
// on their device for that game. They are never sent to anyone.

export type Lean = 'good' | 'evil' | 'unsure'

export interface Guess {
  character?: string
  lean?: Lean
  note?: string
}

export type Guesses = Record<number, Guess> // by seat number

const key = (room: string) => `grimoire-guesses:${room}`
export const MAX_NOTE = 80

export function loadGuesses(room: string): Guesses {
  try {
    const raw = localStorage.getItem(key(room))
    const data = raw ? (JSON.parse(raw) as unknown) : {}
    if (!data || typeof data !== 'object') return {}
    const out: Guesses = {}
    for (const [seat, g] of Object.entries(data as Record<string, unknown>)) {
      if (!g || typeof g !== 'object' || !/^\d+$/.test(seat)) continue
      const v = g as Record<string, unknown>
      const guess: Guess = {
        ...(typeof v.character === 'string' && v.character && { character: v.character.slice(0, 40) }),
        ...((v.lean === 'good' || v.lean === 'evil' || v.lean === 'unsure') && { lean: v.lean }),
        ...(typeof v.note === 'string' && v.note.trim() && { note: v.note.slice(0, MAX_NOTE) }),
      }
      if (Object.keys(guess).length) out[Number(seat)] = guess
    }
    return out
  } catch {
    return {}
  }
}

export function saveGuesses(room: string, guesses: Guesses): void {
  try {
    localStorage.setItem(key(room), JSON.stringify(guesses))
  } catch {
    // storage blocked: the guesses last until the page is closed
  }
}

/** One seat's guess changed (an empty guess is removed). */
export function withGuess(guesses: Guesses, seat: number, guess: Guess): Guesses {
  const clean: Guess = {
    ...(guess.character && { character: guess.character }),
    ...(guess.lean && { lean: guess.lean }),
    ...(guess.note?.trim() && { note: guess.note.trim().slice(0, MAX_NOTE) }),
  }
  const next = { ...guesses }
  if (Object.keys(clean).length) next[seat] = clean
  else delete next[seat]
  return next
}
