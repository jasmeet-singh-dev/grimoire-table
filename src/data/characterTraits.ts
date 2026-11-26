// What each character brings to a game, for the setup advisor. Keys are official-style
// ids (lowercase, no spaces). These are judgment calls; change any number or tag here
// to steer the advisor towards the games your group enjoys.
//
// power: how much the character helps its side (+ helps good, − helps evil).
//   Storyteller-script numbers are relative (the advisor compares setups with each other).
//   Werewolf numbers are the well-known Ultimate Werewolf weights, where a total near
//   0 is a fair game.
// tags:
//   info-first    learns something on the first night (a pair of players, a count…)
//   info-ongoing  learns something every night (neighbours, a Demon check…)
//   info-death    learns something when they die
//   protect       stops kills (Monk, Soldier, Bodyguard…)
//   day-action    does something public by day: drama at the table (Slayer, Virgin)
//   misinfo       makes good information unreliable (Poisoner, Drunk, Spy, Recluse)
//   twist         changes the game when it triggers (a Minion that becomes the Demon, Hunter, Witch…)
//   social        creates table talk (Masons know each other)
//   complex       harder for new players or the storyteller

import { CLOCKTOWER_INTERACTIONS, CLOCKTOWER_LABELS, CLOCKTOWER_TRAITS } from './clocktower'

export const TRAIT_NAMES = ['info-first', 'info-ongoing', 'info-death', 'protect', 'day-action', 'misinfo', 'twist', 'social', 'complex'] as const
export type Trait = (typeof TRAIT_NAMES)[number]

export interface CharacterTraits {
  power: number
  tags: Trait[]
}

const TRAITS: Record<string, CharacterTraits> = {
  ...CLOCKTOWER_TRAITS,
  // Werewolf (Ultimate Werewolf weights)
  villager: { power: 1, tags: [] },
  werewolf: { power: -6, tags: [] },
  seer: { power: 7, tags: ['info-ongoing'] },
  witch: { power: 4, tags: ['protect', 'twist'] },
  bodyguard: { power: 3, tags: ['protect'] },
  hunter: { power: 3, tags: ['twist'] },
  mason: { power: 2, tags: ['social'] },
  // the Cupid & Nurse variant
  cupid: { power: -3, tags: ['twist', 'social'] },
  defender: { power: 3, tags: ['protect'] },
  nurse: { power: 3, tags: ['protect'] },
  scapegoat: { power: 1, tags: ['twist'] },
  tanner: { power: -2, tags: ['twist'] },
  // Mafia
  townsperson: { power: 1, tags: [] },
  detective: { power: 7, tags: ['info-ongoing'] },
  doctor: { power: 3, tags: ['protect'] },
  vigilante: { power: 3, tags: ['twist'] },
  mafioso: { power: -6, tags: [] },
  godfather: { power: -7, tags: ['twist'] },
  roleblocker: { power: -7, tags: ['twist'] },
  framer: { power: -7, tags: ['twist'] },
  jester: { power: -1, tags: ['twist', 'social'] },
}

/** Characters whose abilities play off each other: having both makes a better story. */
export const INTERACTIONS: { ids: [string, string]; why: string }[] = [
  ...CLOCKTOWER_INTERACTIONS,
  { ids: ['mason', 'hunter'], why: 'Masons + Hunter: a trusted pair, and a Hunter who takes someone down' },
  { ids: ['witch', 'bodyguard'], why: 'Witch + Bodyguard: two ways to save the Werewolves\' victim' },
  { ids: ['seer', 'bodyguard'], why: 'Seer + Bodyguard: a Seer who might survive long enough to matter' },
  { ids: ['detective', 'godfather'], why: 'Detective + Godfather: the head of the Mafia shows up innocent' },
  { ids: ['detective', 'framer'], why: 'Detective + Framer: an innocent can be framed, so a "guilty" needs checking' },
  { ids: ['doctor', 'roleblocker'], why: 'Doctor + Roleblocker: the Mafia can block the save' },
  { ids: ['vigilante', 'jester'], why: 'Vigilante + Jester: a shot or a lynch on the wrong suspect' },
  { ids: ['cupid', 'tanner'], why: 'Cupid + Tanner: two very different ways to win alone' },
]

const DEFAULT_POWER: Record<string, number> = {
  townsfolk: 2,
  outsiders: -1,
  minions: -3,
  demons: -6,
  villagers: 2,
  werewolves: -6,
  solo: -1,
}

const idOf = (roleId: string) => roleId.toLowerCase().replace(/[^a-z0-9]/g, '')

/** Is this character in the list above? (Its tags may still be empty: that is a judgment too.) */
export function hasTraits(roleId: string): boolean {
  return idOf(roleId) in TRAITS
}

export function traitsFor(roleId: string, teamId: string): CharacterTraits {
  return TRAITS[idOf(roleId)] ?? { power: DEFAULT_POWER[teamId] ?? 0, tags: [] }
}

/**
 * Starting labels for the balance model: +1 an important good character, −1 an
 * important evil character (or one that badly hurts good), 0 low impact either way.
 * The trained model (npm run train) starts from these and learns the real effect.
 */
export const LABELS: Record<string, 1 | 0 | -1> = {
  ...CLOCKTOWER_LABELS,
  // Werewolf
  villager: 0, werewolf: -1, seer: 1, witch: 1, bodyguard: 1, hunter: 1, mason: 0,
  cupid: 0, defender: 1, nurse: 1, scapegoat: 0, tanner: -1,
  // Mafia
  townsperson: 0, detective: 1, doctor: 1, vigilante: 1, mafioso: -1, godfather: -1, roleblocker: -1, framer: -1, jester: 0,
}

export function labelFor(roleId: string, teamId: string): 1 | 0 | -1 {
  const known = LABELS[idOf(roleId)]
  if (known !== undefined) return known
  return teamId === 'demons' || teamId === 'werewolves' || teamId === 'minions' ? -1 : 0
}
