// The welcome screen's words, and the one choice it remembers (sound on or off). Plain data:
// nothing here loads three.js.

export type PathId = 'storyteller' | 'player'

export const PATHS = {
  storyteller: { title: 'The Grimoire', action: 'Open the Grimoire', text: 'Set up the game, run the night and keep every token in order.' },
  player: { title: 'A Seat at the Table', action: 'Join a game', text: "Join your Storyteller's game on your own phone with the session code." },
} as const

const SOUND_KEY = 'grimoire-sound'

/** Sound is off unless the person turned it on. */
export function savedSound(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) === 'on'
  } catch {
    return false
  }
}
export function saveSound(on: boolean) {
  try {
    localStorage.setItem(SOUND_KEY, on ? 'on' : 'off')
  } catch {
    // private mode or storage full: the choice just isn't remembered
  }
}
