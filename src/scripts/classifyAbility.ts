import type { Role, Script } from '../types'

// Reads a character's ability text and gives it a count value, like a card in
// blackjack's Hi-Lo count:
//   +1  helps good a lot when played well (strong information, protection, a way to
//       kill or confirm evil)
//    0  low impact either way (first-night hints, setup changes, plain villagers)
//   −1  helps evil (evil characters, and good characters that mislead or can lose the game)
// It explains each decision, so you can see why and change it.

export type Label = 1 | 0 | -1

export interface Classified {
  label: Label
  reason: string
}

const has = (text: string, ...words: (string | RegExp)[]) =>
  words.some((w) => (typeof w === 'string' ? text.includes(w) : w.test(text)))

/** The count value for one character, from its team and ability text. */
export function classifyAbility(role: Role, script: Script): Classified {
  const team = script.teams.find((t) => t.id === role.teamId)
  const text = (role.ability ?? '').toLowerCase()
  const evilTeam = team?.alignment === 'evil'

  if (team?.id === 'travellers' || team?.alignment === 'other') {
    return { label: 0, reason: 'Plays for itself or travels: no clear side' }
  }

  if (evilTeam) {
    // Evil is −1, unless all it does is change the setup.
    if (text && has(text, 'there are extra', /\[[+-]\d/) && !has(text, 'night', 'kill', 'die', 'poison', 'choose')) {
      return { label: 0, reason: 'Evil, but it only changes the setup' }
    }
    return { label: -1, reason: text ? 'Evil character' : 'Evil character (no ability text)' }
  }

  if (!text) return { label: 0, reason: 'No ability text to read: set it yourself if you know it' }

  // Good characters that hurt good: false information, or a way for good to lose.
  if (has(text, 'you do not know', 'you think you are', 'drunk', 'poison', 'your team loses', 'good loses', 'evil wins', 'register as evil', 'might register')) {
    return { label: -1, reason: 'On the good team, but it misleads good or can lose the game' }
  }

  // Outsiders are never strong helpers.
  if (role.teamId === 'outsiders') return { label: 0, reason: 'Outsider: little help to good' }

  if (has(text, 'no special power', 'no ability')) return { label: 0, reason: 'No special power' }
  // A character whose text is about itself being killed (the Scapegoat) is a sacrifice.
  const self = role.name.toLowerCase()
  if (has(text, `killing the ${self}`, `the ${self} is lynched`, `the ${self} is executed`)) {
    return { label: 0, reason: 'Mostly a sacrifice for the town' }
  }
  if (has(text, 'first night only')) return { label: 0, reason: 'Acts on the first night only' }

  if (has(text, 'safe from', 'protect', 'defend', 'guard', "can't die", 'cannot die', 'heal', 'save')) {
    return { label: 1, reason: 'Protects players from being killed' }
  }
  if (has(text, 'they die', 'executed immediately', 'killing', 'kill someone', 'kill one', 'retaliate', 'die with you')) {
    return { label: 1, reason: 'Can kill or expose evil' }
  }
  if (has(text, 'your team wins', 'good wins')) return { label: 1, reason: 'Can win the game for good' }
  if (has(text, /each night\*?,? (you learn|choose)/, 'werewolf or not', 'thumbs up', 'if either is a demon')) {
    return { label: 1, reason: 'Gets information every night' }
  }
  if (has(text, 'you start knowing') && has(text, 'minion', 'demon')) {
    return { label: 1, reason: 'Starts with information about evil players' }
  }
  if (has(text, 'you start knowing')) return { label: 0, reason: 'A first-night hint about good players' }
  if (has(text, 'learn', 'woken', 'wake')) return { label: 1, reason: 'Learns something useful' }
  return { label: 0, reason: 'No strong effect found in the ability text' }
}
