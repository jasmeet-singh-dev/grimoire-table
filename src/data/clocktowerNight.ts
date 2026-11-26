import type { NightLine, NightStep, Role } from '../types'

// The night every script in this format has, whatever its characters: dusk, the Minion and
// Demon info, dawn. What to say ("say") and what to do ("do"); the wording is ours, so
// adjust it to match how the game is run. Each character's own night is in src/data/clocktower.

export const say = (text: string): NightLine => ({ kind: 'say', text })
export const act = (text: string): NightLine => ({ kind: 'do', text })

const EYES_SHUT = act('Make sure everyone has their eyes shut.')

/** Steps every storyteller night has, whatever characters are in play. */
export const CLOCKTOWER_STEPS: NightStep[] = [
  {
    id: 'dusk',
    name: 'Dusk',
    firstNight: 0,
    otherNight: 0,
    firstNightLines: [say('Night falls on the town. Everyone, close your eyes.'), EYES_SHUT],
    otherNightLines: [say('Night falls on the town. Everyone, close your eyes.'), EYES_SHUT],
  },
  {
    id: 'minioninfo',
    name: 'Minion info',
    firstNight: 5,
    firstNightLines: [
      act('Only with 7 or more players.'),
      say('Minions, open your eyes.'),
      act('Show "This is the Demon" and point to the Demon. Show "These are your Minions" and point to the other Minions.'),
      say('Minions, close your eyes.'),
    ],
  },
  {
    id: 'demoninfo',
    name: 'Demon info',
    firstNight: 8,
    firstNightLines: [
      act('Only with 7 or more players.'),
      say('Demon, open your eyes.'),
      act('Show "These are your Minions" and point to every Minion.'),
      act('Show "These characters are not in play" and the 3 bluff tokens.'),
      say('Demon, close your eyes.'),
    ],
  },
  {
    id: 'dawn',
    name: 'Dawn',
    firstNight: 100,
    otherNight: 100,
    firstNightLines: [act('Wait a moment, then:'), say('The sun rises. Everyone, open your eyes.')],
    otherNightLines: [
      act('Wait a moment, then:'),
      say('The sun rises. Everyone, open your eyes.'),
      act('Announce who died in the night, if anyone.'),
    ],
  },
]

export type CharacterNight = Pick<NightStep, 'firstNight' | 'otherNight' | 'firstNightLines' | 'otherNightLines'>

export type CharacterRules = Pick<
  Role,
  'nightTargets' | 'kills' | 'setupOutsiders' | 'seesAs' | 'wakeIf' | 'protects' | 'safeFrom' | 'nightInfo' | 'notSelf' | 'pairTeam' | 'oncePerGame' | 'targetToken' | 'registers' | 'deflects' | 'passesOn' | 'nominationTrap' | 'dayKill'
>
