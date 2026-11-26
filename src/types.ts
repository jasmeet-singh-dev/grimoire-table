import type { Trait } from './data/characterTraits'

// Shared data types for the whole app.

/** Which side a team plays for. Decides the colour and symbol. */
export type Alignment = 'good' | 'evil' | 'other'

export interface Team {
  id: string
  label: string
  alignment: Alignment
}

export interface Role {
  id: string
  name: string
  teamId: string
  ability?: string // shown on the script sheet when the script provides it
  label?: 1 | 0 | -1 // count value set in the script file (else tested or read from the ability)
  reminders?: string[] // token labels this character puts on players, e.g. "Poisoned"
  image?: string // token picture (an https link from the script or character data)
  imageEvil?: string // its evil version, shown when the character is on the evil side
  // Night order: lower numbers wake first; missing means they don't wake that night.
  firstNight?: number
  otherNight?: number
  firstNightLines?: NightLine[]
  otherNightLines?: NightLine[]
  nightTargets?: number // how many players this character picks at night (for the night log)
  kills?: boolean // its night choice can kill (a Demon, Werewolf, …): offer "died tonight"
  multiple?: boolean // several players may have it (Villager, Werewolf)
  setupOutsiders?: number[] // changes the Outsider count at setup, e.g. Baron [2], Godfather [-1, 1]
  seesAs?: string // this character is shown a token from another team, e.g. Drunk → "townsfolk"
  // Only wake when this is true; otherwise the step is skipped with the reason.
  // 'outsider-died-today': on nights after the first, only if an Outsider died by day (Godfather).
  wakeIf?: 'died-tonight' | 'execution-today' | 'demon-died' | 'outsider-died-today'
  protects?: 'demon' | 'killers' // their night pick can't be killed by the Demon / by any killer tonight
  safeFrom?: 'demon' // always safe (the Soldier)
  saves?: boolean // can save tonight's victim after seeing them (Nurse, Witch's life potion)
  saveLimit?: number // how many saves per game (Nurse: 1)
  killLimit?: number // how many kills per game (Witch's death potion: 1)
  // 'outsiders-in-play': first night, which Outsiders are in play (Godfather).
  // 'good-and-evil': their pick's character plus one from the other side (Dreamer).
  // 'marked-character': the player marked with their token, and that player's character (Grandmother).
  // 'different-type': the Storyteller shows a player of a different character type than last night.
  // 'lunatic': they act as the Demon they think they are; their picks only get CHOSEN tokens.
  // 'snake-charm': if they picked the Demon, the two swap characters & alignments.
  nightInfo?: 'executed-character' | 'target-character' | 'any-demon' | 'evil-neighbours' | 'evil-pairs' | 'is-evil' | 'shows-pair'
    | 'outsiders-in-play' | 'good-and-evil' | 'snake-charm' | 'marked-character' | 'different-type' | 'lunatic'
  pairTeam?: string // for 'shows-pair': the team whose token is shown (e.g. townsfolk)
  killsFrom?: number // first night their pick can kill (Werewolf: 2, the moderator is the first victim)
  notSelf?: boolean // can't pick themselves (Bodyguard, Monk, Butler)
  notTravellers?: boolean // can't pick a Traveller (Dreamer)
  onDeath?: 'shoot' // when they die they take someone with them (Hunter)
  // How many go in the bag, by player count: the count of the last row whose `from` is
  // at or below the number of players. optional: the character may be left out entirely.
  setupCount?: { optional?: boolean; table: { from: number; count: number }[] }
  oncePerGame?: boolean // the ability can be used once (Slayer, Virgin, Courtier…): marked "Ability used"
  // A token put on the player they pick, and when it comes off: at dawn (Monk's Safe),
  // at dusk the next day (Poisoner's Poisoned), or when they pick again (Butler's Master).
  // 'never': it stays, one per pick (the Seer's Seen, Cupid's Lover).
  targetToken?: { label: string; until: 'dawn' | 'dusk' | 'replaced' | 'never' }
  // Tokens put on the character themselves once a limited ability is spent (the Witch's
  // "Heal used" and "Kill used", the Nurse's "Save used").
  usedLabels?: { save?: string; kill?: string }
  registers?: 'evil' | 'good' // might register as the other side (Recluse: evil; Spy: good)
  appearsGood?: boolean // always shows up as good to information (Mafia's Godfather)
  wakesWith?: string // wakes at night with that role's step, as one team (the Godfather with the Mafia)
  deflects?: boolean // if killed at night, another player might die instead (Mayor)
  passesOn?: boolean // choosing themselves makes a Minion the new Demon
  nominationTrap?: boolean // the 1st time a Townsfolk nominates them, that nominator is executed (Virgin)
  // The 1st time a player of this team nominates them, they gain the nominator's ability
  // (Prodigy): a "Gained ability" token for that character, and they wake in its step.
  gainsOnNomination?: { by?: string }
  mightLose?: boolean // each night*, the Storyteller decides whether they keep a gained ability
  // They choose a character and gain its ability (Philosopher: 'good'); if it's in play, that player is drunk.
  gainsChosenCharacter?: 'good' | 'any'
  // They have the ability of the latest player to die by execution; if that player is evil,
  // they are poisoned until a good player dies by execution.
  gainsExecuted?: boolean
  setupAdds?: string[] // characters that must be in play when this one is, each in place of a Townsfolk
  // Their night pick: if it is that character, it becomes a not-in-play Townsfolk (a hunter's target).
  transforms?: { from: string }
  // Madness: 'pick': their pick must be mad about something; 'self': they
  // must be mad (or must not be) about their own character. A Mad token marks it.
  madness?: 'pick' | 'self'
  pickLabels?: string[] // a token for each pick, in order (Mad, then 2nd)
  minionsLearn?: boolean // all Minions learn on the first night that this character is in play
  dayKill?: 'demon' // once per game by day: kills the player if they are the Demon (Slayer)
  readFromAbility?: boolean // the night rules were read from the ability text: worth checking
}

/** One line of the storyteller's night script: something to read aloud, or to do. */
export interface NightLine {
  kind: 'say' | 'do'
  text: string
}

/** A night step that is not a character, like "Dusk" or "Minion info". */
export interface NightStep {
  id: string
  name: string
  firstNight?: number
  otherNight?: number
  firstNightLines?: NightLine[]
  otherNightLines?: NightLine[]
}

/** A script is a list of teams and roles. It is data, so any game can be described. */
export interface Script {
  id: string
  name: string
  teams: Team[]
  roles: Role[]
  ghostVotes?: boolean // dead players keep one vote (storyteller scripts), so track whether it is used
  // 'threshold' (storyteller scripts): half the living must vote. 'plurality': most votes wins.
  // 'majority' (Werewolf): more than half the living must vote to lynch.
  voting?: 'threshold' | 'plurality' | 'majority'
  // 'trial': everyone nominates, the two most-nominated go on trial, then one vote each.
  // 'seconded': a nomination needs a second before the vote; a majority lynches at once.
  dayStyle?: 'trial' | 'seconded'
  // Werewolf: the moderator calls every role every night, in or out of play, alive or dead,
  // so nobody can tell from the calls who is in the game.
  callEveryRole?: boolean
  nightSteps?: NightStep[]
  // How the script describes night deaths ('dawn' for Werewolf). In every game a player
  // killed earlier in the night no longer wakes, and the app marks deaths at dawn.
  deathsAt?: 'immediate' | 'dawn'
  introduction?: NightLine[] // read aloud before the first night
  // Fabled and Loric: Storyteller aids that change the game, not characters anyone plays
  // (the Galaxy Sim lets players change part of the script before the game).
  aids?: StorytellerAid[]
}

export interface StorytellerAid {
  id: string
  name: string
  kind: 'fabled' | 'loric'
  ability?: string
}

/** A marker placed on a player, such as "Poisoned". roleId is the character it came from. */
export interface Token {
  id: string
  label: string
  roleId: string | null // null for a custom token you typed yourself
}

export interface Player {
  id: string
  name: string
  roleId: string | null // null means no role chosen yet
  // The token this player was shown, when it differs from their real character.
  // The Drunk draws a Townsfolk token and believes it: their roleId is "drunk",
  // shownRoleId is e.g. "chef".
  shownRoleId: string | null
  alignment: 'good' | 'evil' | null // null: follows the character's team
  dead: boolean
  ghostVoteUsed: boolean
  tokens: Token[]
  note: string
  // How a Recluse or Spy registers to other characters' abilities (null: their real side).
  registersAs?: 'good' | 'minion' | 'demon' | null
}

/** A character's How to Run, read from a wiki: what to do before and during each night. */
/** When in the game a How to Run line is needed (sorted by ml/grimoire_sim/moments.py). */
export type Moment =
  | 'setup' | 'firstNight' | 'otherNights' | 'eachNight' | 'dawn' | 'day' | 'nomination'
  | 'execution' | 'death' | 'dusk' | 'anyTime' | 'gameEnd' | 'other'

/** The bag rules a character's setup lines state (read by ml/grimoire_sim/setup_rules.py). */
export interface SetupRules {
  /** The Outsider changes the bag may make, e.g. [1] or [0, 1]. */
  outsiders?: number[]
  /** A Minion count change (the bag can't follow it yet: shown to check). */
  minions?: number
  /** Characters that must be in play too, by name. */
  adds?: string[]
  /** Their token is swapped for one of this team: they think they are it. */
  seesAs?: string
  /** A second copy of itself (shown to check). */
  copies?: number
  /** A rule the bag can't follow ("any number", "until there are 3"): shown to check. */
  complex?: boolean
  /** What to check by hand, as written by ml/grimoire_sim/setup_rules.py (check_lines). */
  check?: string[]
}

export interface HowToRun {
  /** Before the first night: preparing tokens and players. */
  setup: string[]
  firstNight: string[]
  otherNights: string[]
  /** Everything else: what to do when something happens (deaths, nominations, by day). */
  also: string[]
  /** Reminder tokens the section names (GRANDCHILD, SAFE…), as written there. */
  tokens: string[]
  /** Tokens that must be on a player before the first night. */
  setupTokens: string[]
  /** Every How to Run line with its moment, in the page's order (guides files from the Python
   * character reader). When there, the panels use it instead of the lists above. */
  moments?: { moment: Moment; text: string }[]
  /** The bag rules its setup lines state. */
  setupRules?: SetupRules
  /** What it brings to a game, with the line that says so (ml/grimoire_sim/keyword_profile.py):
   * the setup advisor uses these for characters its own list doesn't know. */
  tags?: { tag: Trait; why: string }[]
  /** The page's examples of play, and where the guide came from. */
  examples?: string[]
  source?: string
  url?: string
}

/** How far a lookup of many characters has got. */
export interface Progress {
  done: number
  total: number
  current: string
}
