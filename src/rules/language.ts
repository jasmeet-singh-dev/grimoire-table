// The rule language: every character written as a short program of rules, each one
// "when → (if) → (who) → do". The parts are few and general, so new characters (homebrew
// included) are new combinations of known parts rather than new code, and the ability
// reader's job is to translate wording into these parts (a fixed set of choices it can
// learn), not to invent behaviour.
//
// The list of parts, with what each one means, is blocks.json, shared with the Python
// engine (ml/grimoire_sim/blocks.py). These types say the same in TypeScript; the *_KINDS
// tables below are checked against blocks.json by tests/rules/language.test.ts, so the
// two can't drift apart. check.ts checks a program against blocks.json; compile.ts turns
// one into the settings the grimoire runs, and the rest into notes for the Storyteller.
//
//   { when: { night: 'other' }, if: [{ diedToday: 'outsiders' }], who: { choose: 1 }, do: [{ kill: {} }] }
//   { when: { dies: 'executed' }, do: [{ win: 'other-team' }] }
//   { when: { night: 'other' }, do: [{ learn: { ask: 'count', of: { dead: true, evil: true } } }] }
//
// The characters themselves are not part of the language: they come in packs
// (packs/<name>/programs.json).

/** A team, as the scripts name them. */
export type TeamName = 'townsfolk' | 'outsiders' | 'minions' | 'demons' | 'travellers'

/** When something happened, looking back from now ("today" at night is the day just played). */
export type Whens = 'today' | 'tonight' | 'last-night' | 'ever'

/** When the rule happens. */
export type When =
  | { night: 'first' | 'other' | 'each' | 'next' } // 'other' is the official "each night*"; 'next' the coming night
  | { day: true | 'private' } // acts by day (publicly), or in a private visit to the Storyteller
  | { nominated: { by?: TeamName; first?: boolean } } // when this player is nominated
  | { dies: 'night' | 'demon' | 'executed' | 'any' } // when this player dies
  | { setup: true } // when the bag is made
  | { always: true } // a lasting effect (no moment of its own)
  | { anytime: true }
  | { afterExecution: true }
  | { demonDies: true }
  | { markedDies: true } // the player this character marked dies
  | { dusk: true } // as the day ends

/** Only if… */
export type Condition =
  | { diedToday: TeamName | 'anyone' } // someone (of that team) died by day
  | { executedToday: true }
  | { diedTonight: 'self' } // this player died tonight
  | { demonDied: { minAlive: number } } // the Demon died, with at least this many alive
  | { fromNight: number } // not before this night
  | { aliveAtLeast: number } // counted just before the event
  | { targetIs: string } // 'self', 'demon', 'evil', 'good', or a character id
  | { judgedMad: 'marked-character' | 'outsider' | 'self' } // the Storyteller judges
  | { executedDied: true }
  | { aliveExactly: number }
  | { noExecutionToday: true }
  | { killedBy: 'demon' }
  | { onDay: number }
  | { happened: { event: string; when?: Whens; byMe?: boolean; none?: boolean } } // in the game's memory
  | { evilAlive: 'none' | 'at-least-good' } // a game's own win rules (Werewolf, Mafia)

/** How players are picked (with any `who`). */
export interface WhoOptions {
  not?: string[] // 'self', 'travellers', or a team
  dead?: boolean // only dead players
  anyone?: boolean // dead players too
  upTo?: boolean // up to that many
  optional?: boolean // may pick nobody
  public?: boolean // out loud
  sets?: number // up to this many sets of picks
  team?: string // only this team
  inPlay?: boolean // only characters in play
}

/** Who it is done to. */
export type Who = (
  | { choose: number } // the player chooses players
  | { storytellerChooses: number } // the Storyteller picks the players (a pair, a shown player)
  | { chooseCharacter: 'good' | 'any' } // the player chooses a character
  | { the: 'self' | 'nominator' | 'neighbours' | 'executed' | 'demon' | 'marked' | 'victim' }
) & WhoOptions

/** A group of players, for a question: who they are, what they register as, what they did. */
export interface Group {
  alive?: boolean
  dead?: boolean
  neighbours?: boolean
  chosen?: boolean
  others?: boolean
  evil?: boolean
  good?: boolean
  demon?: boolean
  team?: string
  character?: string
  voted?: Whens
  nominator?: Whens
  nominee?: Whens
  woke?: Whens
  died?: Whens
  executed?: Whens
  guessedRight?: Whens
}

export type Ask = 'count' | 'any' | 'same-side' | 'pairs' | 'distance' | 'characters' | 'who'

/** A "learn" that is a question: an answer kind about a group (distance: from one group to another). */
export interface Question {
  ask: Ask
  of?: Group
  from?: Group
  to?: Group
  redHerring?: boolean // one good player registers as the Demon to this player
}

/** The named lessons (the older ones are questions too: blocks.json "aliases"). */
export type Lesson =
  | 'pair' // 1 of 2 players is a particular character of a team
  | 'evil-pairs' | 'evil-neighbours' | 'any-demon' | 'executed-character' | 'target-character'
  | 'outsiders-in-play' | 'good-and-evil' | 'is-evil'
  | 'marked-character' // the player the Storyteller marked, and their character (Grandmother)
  | 'lunatic' // they think they are the Demon: they act as it, the real Demon learns who and whom (Lunatic)
  | 'different-type' // a player of a different character type than the one shown last night
  | 'in-play-character' | 'abnormal-count' | 'grimoire'

export type Learn = Lesson | Question

/** Parts with no block yet, and what the Storyteller is asked to do. */
export type ByHand =
  | 'learn' // some other information
  | 'become' // changes character
  | 'change-side' // changes alignment
  | 'gain-ability' // gains another character's ability
  | 'lose-ability' // loses their ability
  | 'drunk-or-poisoned' // makes players drunk or poisoned in some other way
  | 'madness'
  | 'win-or-lose' // changes who wins
  | 'vote' // changes voting or nominations
  | 'death' // some other death or survival rule
  | 'other'

type Until = 'dawn' | 'dusk' | 'replaced' | 'never'

/** What happens to them. Any effect may carry its own `if`. */
export type Effect = (
  | { kill: { passesOn?: boolean } } // they die (passesOn: choosing themselves makes a Minion the Demon)
  | { protect: 'demon' | 'killers' } // safe from the Demon / from every killer tonight
  | { safe: 'demon' } // this player can't be killed by the Demon
  | { mark: string; until: Until } // a reminder token on them
  | { learn: Learn; team?: TeamName } // the player is told something
  | { swapWithDemon: true } // a chosen Demon swaps characters & alignments with this player
  | { gainExecuted: true } // has the ability of the latest player to die by execution
  | { addsToBag: string } // at setup, that character is added in place of a Townsfolk ("[+the X]")
  | { transformsIfChosen: string } // that character, if chosen, becomes a not-in-play Townsfolk
  | { minionsLearn: true } // all Minions learn this character is in play
  | { mad: 'pick' | 'self' } // their pick must be "mad" about something / they must be (or not be) about themselves
  | { markEach: string[]; until: Until } // a different token on each pick (Mad, 2nd)
  | { executeNominator: true } // the nominator is executed
  | { killIfDemon: true } // they die if they are the Demon
  | { deflectKill: true } // if killed at night, another player might die instead
  | { registersAs: 'evil' | 'good' } // might register as the other side
  | { seesAs: TeamName } // believes they are a character of that team
  | { outsiders: number[] } // the bag's Outsider count changes by one of these
  | { byHand: ByHand } // no block for this yet: the Storyteller does it
  | { become: 'dead-demon' | 'townsfolk-not-in-play' | 'chosen-character' }
  | { swapCharacters: true } // the two chosen swap characters; their sides stay
  | { gainAbility: 'marked' }
  | { regainAbility: 'dusk' }
  | { execute: true }
  | { win: 'good' | 'evil' | 'own-team' | 'other-team' | 'self' }
  | { ask: 'yes-no' | 'advice' | 'true-and-false' } // the Storyteller answers in private
  | { nominations: { by?: string; mustInclude?: string } }
  | { extraNomination: number }
  | { swapSeats: true }
  | { noPrivateTalk: true }
  | { grant: Rule } // another player gets a rule of their own
  | { drunk: true } // always drunk
  | { votesOnlyWith: string } // may vote only if the player marked with this token votes too
  | { guessCharacters: true }
  | { block: true } // their ability does nothing tonight (the Roleblocker)
  | { frame: true } // they look evil to investigations tonight (the Framer)
) & { if?: Condition[] }

export interface Rule {
  when: When
  if?: Condition[]
  who?: Who
  do: Effect[]
  /** Once per game; 'shared': one use between everyone who has the rule. */
  once?: boolean | 'shared'
  /** Who acts on it (default: the character's player). */
  by?: 'self' | 'demon' | 'minions' | 'storyteller' | 'team'
  /** Why it is written so, or, for a byHand part, what the Storyteller does. */
  note?: string
}

export type Program = Rule[]

// --- the kinds of each part, to check against blocks.json -------------------------------

type KeysOf<U> = U extends unknown ? keyof U : never
export type WhenKind = KeysOf<When>
export type ConditionKind = KeysOf<Condition>
export type WhoKind = Exclude<KeysOf<Who>, keyof WhoOptions>
export type EffectKind = Exclude<KeysOf<Effect>, 'if' | 'team' | 'until'>

const kinds = <K extends string>(all: Record<K, true>): K[] => Object.keys(all) as K[]
export const WHEN_KINDS = kinds<WhenKind>({ night: true, day: true, nominated: true, dies: true, setup: true, always: true, anytime: true, afterExecution: true, demonDies: true, markedDies: true, dusk: true })
export const CONDITION_KINDS = kinds<ConditionKind>({
  diedToday: true, executedToday: true, diedTonight: true, demonDied: true, fromNight: true, aliveAtLeast: true, targetIs: true,
  judgedMad: true, executedDied: true, aliveExactly: true, noExecutionToday: true, killedBy: true, onDay: true, happened: true, evilAlive: true,
})
export const WHO_KINDS = kinds<WhoKind>({ choose: true, storytellerChooses: true, chooseCharacter: true, the: true })
export const WHO_OPTION_KINDS = kinds<keyof WhoOptions>({ not: true, dead: true, anyone: true, upTo: true, optional: true, public: true, sets: true, team: true, inPlay: true })
export const GROUP_KINDS = kinds<keyof Group>({
  alive: true, dead: true, neighbours: true, chosen: true, others: true, evil: true, good: true, demon: true, team: true, character: true,
  voted: true, nominator: true, nominee: true, woke: true, died: true, executed: true, guessedRight: true,
})
