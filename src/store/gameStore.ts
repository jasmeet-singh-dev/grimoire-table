import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import { restoreSaved, type SavedGame } from './saved'
import { getScript, scripts } from '../data/scripts'
import { BLUFF_COUNT, replacementBluff, suggestBluffs } from '../game/bluffs'
import { MAX_TOKEN_LABEL } from '../scripts/importScript'
import { playerAlignment } from '../game/alignment'
import { nextPhase, phaseLabel, previousPhase, type Phase } from '../game/phase'
import { dealOrder, isClocktower, randomBag, type Bag, type ShownTokens } from '../game/setup'
import { canVote, lynches, type Nomination } from '../game/voting'
import { isImpaired, tonightVictims, usedBefore } from '../game/nightOutcome'
import { registersDemon, registersTownsfolk } from '../game/registration'
import { placePairReminders } from '../game/pairInfo'
import { endLostEffects, pickHasNoEffect } from '../game/effects'
import { onTrial, type TrialVote } from '../game/trial'
import { judgeGuess, type Guess } from '../game/blockRules'
import type { Player, Script } from '../types'

export const MIN_PLAYERS = 5
export const MAX_PLAYERS = 20
export const MAX_NAME_LENGTH = 24
export const MAX_TOKENS_PER_PLAYER = 12
export const MAX_NOTE_LENGTH = 500
export { MAX_TOKEN_LABEL }
const DEFAULT_PLAYERS = 10

function newPlayer(): Player {
  return { id: crypto.randomUUID(), name: '', roleId: null, shownRoleId: null, alignment: null, dead: false, ghostVoteUsed: false, tokens: [], note: '' }
}

/** Keeps existing players and adds or removes seats at the end. */
function resizePlayers(players: Player[], count: number): Player[] {
  if (count <= players.length) return players.slice(0, count)
  const extra = Array.from({ length: count - players.length }, newPlayer)
  return [...players, ...extra]
}

/** Cuts text to a maximum length, counting whole characters (an emoji counts as 1). */
function limitText(text: string, max: number): string {
  return Array.from(text).slice(0, max).join('')
}

/** A new script means a new game: roles, deaths and tokens go; names and notes stay. */
function clearForNewScript(p: Player): Player {
  return { ...p, roleId: null, shownRoleId: null, alignment: null, registersAs: undefined, dead: false, ghostVoteUsed: false, tokens: [] }
}

export interface Execution {
  day: number
  playerId: string | null // null: the day ended with nobody executed
}

/** What the storyteller recorded for one night step: who was picked, and a note. */
export interface NightAction {
  night: number
  stepId: string
  targetIds: string[]
  note: string
  savedIds?: string[] // for savers (Nurse, Witch): tonight's victims they saved
  shownRoleId?: string // the character token shown (pair-info characters)
  bounceTo?: string // the Mayor was attacked and this player dies instead
  passTo?: string // the Demon chose themselves and this Minion becomes the Demon
}

/** A Slayer shot (or a bluffed one) taken during the day. */
export interface Shot {
  day: number
  shooterId: string
  targetId: string
  killed: boolean
}

export const ABILITY_USED = 'Ability used'
/** On a player who gained another character's ability (the token's roleId is that character). */
export const GAINED_ABILITY = 'Gained ability'
export const NO_ABILITY = 'No ability'

/** When and how a player died, for the end-of-game report. */
export interface Death {
  playerId: string
  phase: Phase
  cause: string
}

const MAX_NIGHT_NOTE = 300

/** Everything about the game in progress (not the seats). A new script or reset starts it fresh. */
function freshGame() {
  return {
    phase: { kind: 'setup' } as Phase,
    nominations: [] as Nomination[],
    executions: [] as Execution[],
    demonBluffs: Array<string | null>(BLUFF_COUNT).fill(null),
    bag: [] as Bag,
    bagShown: {} as ShownTokens,
    nightLog: [] as NightAction[],
    deaths: [] as Death[],
    winner: null as 'good' | 'evil' | null,
    trialVotes: [] as TrialVote[],
    hunterShots: {} as Record<string, string | null>, // Hunter's id → who they shot (null: nobody)
    redHerringId: null as string | null, // the good player who registers as the Demon to a Demon-finder
    shots: [] as Shot[],
    guesses: [] as Guess[], // public guesses at a character (the Minions' guess at a hidden Outsider)
    mayorId: null as string | null, // Werewolf option: the elected Mayor
  }
}

/** Replaces one player. An unknown id changes nothing. */
function updatePlayer(players: Player[], playerId: string, change: (p: Player) => Player): Player[] {
  return players.map((p) => (p.id === playerId ? change(p) : p))
}

interface GameState {
  scriptId: string
  players: Player[]
  importedScripts: Script[]
  labelOverrides: Record<string, Record<string, 1 | 0 | -1>> // your count values, per script
  phase: Phase
  nominations: Nomination[]
  executions: Execution[]
  demonBluffs: (string | null)[]
  bag: Bag
  bagShown: ShownTokens
  nightLog: NightAction[]
  deaths: Death[]
  winner: 'good' | 'evil' | null
  trialVotes: TrialVote[]
  hunterShots: Record<string, string | null>
  redHerringId: string | null
  shots: Shot[]
  guesses: Guess[]
  /** Werewolf option: the village elects a Mayor, whose vote counts twice. */
  mayorRule: boolean
  mayorId: string | null
  setMayorRule: (on: boolean) => void
  /** Werewolf option: each player may vote on only one nomination a day (off: one vote per nomination). */
  oneVotePerDay: boolean
  setOneVotePerDay: (on: boolean) => void
  /** Elect a Mayor, or (when the Mayor died) the one they name to take over; null: none. */
  setMayor: (playerId: string | null) => void
  setScript: (scriptId: string) => void
  setPlayerCount: (count: number) => void
  setPlayerName: (playerId: string, name: string) => void
  setPlayerRole: (playerId: string, roleId: string | null) => void
  resetGame: () => void
  setPlayerAlignment: (playerId: string, alignment: 'good' | 'evil' | null) => void
  /** A swapper: the two players swap characters & alignments; the old Demon is poisoned. */
  swapCharacters: (charmerId: string, demonId: string) => void
  /** A gained ability at night: kept, or lost (the Prodigy). */
  keepOrLoseGained: (playerId: string, keep: boolean) => void
  /** The Philosopher: gains that character's ability (once); a player who has it is drunk. */
  gainChosenAbility: (playerId: string, roleId: string) => void
  setDead: (playerId: string, dead: boolean) => void
  toggleDead: (playerId: string) => void
  toggleGhostVote: (playerId: string) => void
  addToken: (playerId: string, label: string, roleId: string | null) => void
  removeToken: (playerId: string, tokenId: string) => void
  setPlayerNote: (playerId: string, note: string) => void
  importScript: (script: Script) => void
  /** Replaces an imported script (built-in ones can't change), keeping the game. */
  updateImportedScript: (script: Script) => void
  removeImportedScript: (scriptId: string) => void
  advancePhase: () => void
  goBackPhase: () => void
  nominate: (nominatorId: string, nomineeId: string) => void
  removeNomination: (nominationId: string) => void
  toggleVote: (nominationId: string, voterId: string) => void
  /** 'Seconded' days: who seconds a nomination (null takes it back). Votes need a second. */
  secondNomination: (nominationId: string, seconderId: string | null) => void
  execute: (playerId: string | null) => void
  undoExecution: () => void
  setDemonBluff: (slot: number, roleId: string | null) => void
  suggestDemonBluffs: (random?: () => number, different?: boolean) => void
  replaceDemonBluff: (slot: number, random?: () => number) => void
  setShownRole: (playerId: string, roleId: string | null) => void
  setBagCount: (roleId: string, count: number) => void
  setBagShown: (roleId: string, shownRoleId: string | null) => void
  randomizeBag: (random?: () => number) => void
  clearBag: () => void
  setBag: (bag: string[], shown: Record<string, string>) => void
  dealBag: (random?: () => number) => void
  setNightTargets: (stepId: string, targetIds: string[]) => void
  setNightNote: (stepId: string, note: string) => void
  toggleSave: (saverStepId: string, victimId: string) => void
  setNightShown: (stepId: string, roleId: string | null) => void
  killAtNight: (playerId: string, cause: string) => void
  setWinner: (winner: 'good' | 'evil' | null) => void
  setTrialVote: (voterId: string, nomineeId: string | null) => void
  hunterShoots: (hunterId: string, targetId: string | null) => void
  setLabelOverride: (scriptId: string, roleId: string, label: 1 | 0 | -1 | null) => void
  setRedHerring: (playerId: string | null) => void
  randomRedHerring: (random?: () => number) => void
  setBounce: (stepId: string, targetId: string | null) => void
  setPassTo: (stepId: string, minionId: string | null) => void
  markAbilityUsed: (playerId: string, used: boolean) => void
  setRegistersAs: (playerId: string, value: 'good' | 'minion' | 'demon' | null) => void
  slayerShoot: (shooterId: string, targetId: string) => void
  /** A public guess at a character, as its program allows (the Minions guess a hidden Outsider). Recorded even if it doesn't count. */
  guessCharacter: (roleId: string, guesserId: string, targetId: string) => void
  makeDemon: (playerId: string) => void
}

/** Removes the night tokens that run out now (at dawn or at dusk). */
function expireTokens(players: Player[], script: Script, when: 'dawn' | 'dusk'): Player[] {
  const ending = script.roles.filter((r) => r.targetToken?.until === when)
  if (ending.length === 0) return players
  return players.map((p) => {
    const tokens = p.tokens.filter((t) => !ending.some((r) => r.id === t.roleId && r.targetToken!.label === t.label))
    return tokens.length === p.tokens.length ? p : { ...p, tokens }
  })
}

function hasToken(p: Player, label: string): boolean {
  return p.tokens.some((t) => t.label === label)
}

/** Adds (or removes) the "Ability used" token on a player. */
function withAbilityUsed(players: Player[], playerId: string, used: boolean): Player[] {
  return updatePlayer(players, playerId, (p) => {
    const has = hasToken(p, ABILITY_USED)
    if (used === has) return p
    return used
      ? { ...p, tokens: [...p.tokens, { id: crypto.randomUUID(), label: ABILITY_USED, roleId: p.roleId }] }
      : { ...p, tokens: p.tokens.filter((t) => t.label !== ABILITY_USED) }
  })
}

/**
 * Makes playerId the red herring (or nobody): only good players, and the "Red Herring"
 * reminder follows it so exactly one seat shows it. Returns null if not allowed.
 */
function withRedHerring(state: GameState, playerId: string | null): Partial<GameState> | null {
  const script = findScript(state, state.scriptId)
  const target = state.players.find((p) => p.id === playerId)
  if (playerId !== null && (!target || playerAlignment(target, script) === 'evil')) return null
  const teller = script.roles.find((r) => r.nightInfo === 'any-demon')
  const players = state.players.map((p) => {
    const tokens = p.tokens.filter((t) => t.label.toLowerCase() !== 'red herring')
    if (p.id === playerId) tokens.push({ id: crypto.randomUUID(), label: 'Red Herring', roleId: teller?.id ?? null })
    return tokens.length === p.tokens.length && p.id !== playerId ? p : { ...p, tokens }
  })
  return { redHerringId: playerId, players }
}

/** Adds a death record if the player was alive; removes their latest one on revival. */
/**
 * The Prodigy: the first time a player of the right team nominates them, they gain that
 * player's ability (a "Gained ability" token for that character). Only ever once.
 */
function withGainedAbility(players: Player[], script: Script, nominator: Player, nominee: Player): Player[] {
  const role = script.roles.find((r) => r.id === nominee.roleId)
  const rule = role?.gainsOnNomination
  if (!role || !rule || !nominator.roleId || nominee.dead) return players
  if (hasToken(nominee, GAINED_ABILITY) || hasToken(nominee, NO_ABILITY)) return players
  const by = rule.by
  const fits = !by || (by === 'townsfolk' ? registersTownsfolk(nominator, script) : script.roles.find((r) => r.id === nominator.roleId)?.teamId === by)
  if (!fits) return players
  return updatePlayer(players, nominee.id, (p) => ({ ...p, tokens: [...p.tokens, { id: crypto.randomUUID(), label: GAINED_ABILITY, roleId: nominator.roleId }] }))
}

/**
 * Gaining an ability: a player dies by execution (`victim`, as they were before), so a living
 * gainer has that player's ability now, instead of the last one ("Lunch" marks who). If that
 * player was evil, the gainer is poisoned until a good player dies by execution.
 */
function withCannibal(players: Player[], script: Script, victim: Player | undefined): Player[] {
  if (!victim || victim.dead || !victim.roleId) return players // already dead: no new ability
  const cannibals = script.roles.filter((r) => r.gainsExecuted)
  const eaters = players.filter((p) => !p.dead && p.id !== victim.id && cannibals.some((r) => r.id === p.roleId))
  if (eaters.length === 0) return players
  const evil = playerAlignment(victim, script) === 'evil'
  let out = players.map((p) => ({ ...p, tokens: p.tokens.filter((t) => !(t.label === 'Lunch' && cannibals.some((r) => r.id === t.roleId))) }))
  for (const c of eaters) {
    out = updatePlayer(out, c.id, (p) => {
      const kept = p.tokens.filter((t) => t.label !== GAINED_ABILITY && !(t.label === 'Poisoned' && t.roleId === p.roleId))
      return {
        ...p,
        tokens: [
          ...kept,
          ...(victim.roleId !== p.roleId ? [{ id: crypto.randomUUID(), label: GAINED_ABILITY, roleId: victim.roleId }] : []),
          ...(evil ? [{ id: crypto.randomUUID(), label: 'Poisoned', roleId: p.roleId }] : []),
        ],
      }
    })
    out = updatePlayer(out, victim.id, (p) => ({ ...p, tokens: [...p.tokens, { id: crypto.randomUUID(), label: 'Lunch', roleId: c.roleId }] }))
  }
  return out
}

function recordLife(deaths: Death[], before: Player | undefined, dead: boolean, phase: Phase, cause: string): Death[] {
  if (!before || before.dead === dead) return deaths
  if (dead) return [...deaths, { playerId: before.id, phase, cause }]
  const last = deaths.map((d) => d.playerId).lastIndexOf(before.id)
  return last < 0 ? deaths : deaths.filter((_, i) => i !== last)
}

/** The day number if it is daytime, otherwise null. */
function currentDay(state: Pick<GameState, 'phase'>): number | null {
  return state.phase.kind === 'day' ? state.phase.number : null
}

/** Built-in scripts followed by the ones imported this session. */
function allScripts(state: Pick<GameState, 'importedScripts'>): Script[] {
  return [...scripts, ...state.importedScripts]
}

/** The script with this id, or the first built-in one if it does not exist. */
export function findScript(state: Pick<GameState, 'importedScripts'>, id: string): Script {
  return state.importedScripts.find((s) => s.id === id) ?? getScript(id)
}

// Browser storage, with a fallback to memory where it is unavailable (private
// windows, blocked storage, or tests), so saving never crashes the app.
const memory = new Map<string, string>()
const safeStorage: StateStorage = {
  getItem: (key) => {
    try {
      return localStorage.getItem(key)
    } catch {
      return memory.get(key) ?? null
    }
  },
  setItem: (key, value) => {
    try {
      localStorage.setItem(key, value)
    } catch {
      memory.set(key, value)
    }
  },
  removeItem: (key) => {
    try {
      localStorage.removeItem(key)
    } catch {
      memory.delete(key)
    }
  },
}

/** The parts of the state that are saved (everything except the actions). */
function savedPart(s: SavedGame): SavedGame {
  return {
    scriptId: s.scriptId,
    players: s.players,
    importedScripts: s.importedScripts,
    labelOverrides: s.labelOverrides,
    phase: s.phase,
    nominations: s.nominations,
    executions: s.executions,
    nightLog: s.nightLog,
    deaths: s.deaths,
    demonBluffs: s.demonBluffs,
    bag: s.bag,
    bagShown: s.bagShown,
    winner: s.winner,
    trialVotes: s.trialVotes,
    hunterShots: s.hunterShots,
    redHerringId: s.redHerringId,
    mayorRule: s.mayorRule,
    mayorId: s.mayorId,
    oneVotePerDay: s.oneVotePerDay,
    shots: s.shots,
    guesses: s.guesses,
  }
}

export const STORAGE_KEY = 'grimoire-game'

export const useGameStore = create<GameState>()(persist<GameState, [], [], SavedGame>((set) => ({
  scriptId: scripts[0].id,
  players: Array.from({ length: DEFAULT_PLAYERS }, newPlayer),
  importedScripts: [],
  labelOverrides: {},
  mayorRule: false, // a choice for the group, kept between games
  oneVotePerDay: false, // the same
  ...freshGame(),

  // Roles and tokens belong to a script, so switching clears them (names and notes stay).
  // An unknown script id is ignored.
  setScript: (scriptId) =>
    set((state) => {
      if (!allScripts(state).some((s) => s.id === scriptId)) return state
      return { scriptId, players: state.players.map(clearForNewScript), ...freshGame() }
    }),

  setPlayerCount: (count) => {
    if (!Number.isFinite(count)) return
    const safe = Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, Math.round(count)))
    set((state) => {
      // Removed seats also leave the nominations, votes and executions they were part of.
      const players = resizePlayers(state.players, safe)
      const ids = new Set(players.map((p) => p.id))
      return {
        players,
        nominations: state.nominations
          .filter((n) => ids.has(n.nominatorId) && ids.has(n.nomineeId))
          .map((n) => ({ ...n, voterIds: n.voterIds.filter((v) => ids.has(v)) })),
        executions: state.executions.filter((e) => e.playerId === null || ids.has(e.playerId)),
        nightLog: state.nightLog.map((a) => ({ ...a, targetIds: a.targetIds.filter((t) => ids.has(t)) })),
        deaths: state.deaths.filter((d) => ids.has(d.playerId)),
        trialVotes: state.trialVotes.filter((v) => ids.has(v.voterId) && ids.has(v.nomineeId)),
        redHerringId: state.redHerringId && ids.has(state.redHerringId) ? state.redHerringId : null,
        shots: state.shots.filter((x) => ids.has(x.shooterId) && ids.has(x.targetId)),
        guesses: state.guesses.filter((x) => ids.has(x.guesserId) && ids.has(x.targetId)),
        mayorId: state.mayorId && ids.has(state.mayorId) ? state.mayorId : null,
      }
    })
  },

  setPlayerName: (playerId, name) =>
    set((state) => ({
      players: state.players.map((p) =>
        p.id === playerId ? { ...p, name: limitText(name, MAX_NAME_LENGTH) } : p,
      ),
    })),

  // A role is accepted only if it exists in the current script (or is null to clear).
  setPlayerRole: (playerId, roleId) =>
    set((state) => {
      const valid =
        roleId === null || findScript(state, state.scriptId).roles.some((r) => r.id === roleId)
      if (!valid) return state
      return {
        // A new character brings its own alignment, so any override is dropped.
        players: updatePlayer(state.players, playerId, (p) =>
          p.roleId === roleId
            ? p
            : { ...p, roleId, shownRoleId: (roleId && state.bagShown[roleId]) || null, alignment: null, registersAs: undefined },
        ),
      }
    }),

  // Same number of seats, but everything on them is cleared.
  resetGame: () =>
    set((state) => ({ players: Array.from({ length: state.players.length }, newPlayer), ...freshGame() })),

  // Adds the script and switches to it, which clears roles like any script change.
  // A script whose id is already taken is ignored.
  updateImportedScript: (script) =>
    set((state) => (state.importedScripts.some((s) => s.id === script.id)
      ? { importedScripts: state.importedScripts.map((s) => (s.id === script.id ? script : s)) }
      : state)),

  importScript: (script) =>
    set((state) => {
      if (allScripts(state).some((s) => s.id === script.id)) return state
      // Importing a script with the same name again updates the saved copy.
      const same = state.importedScripts.find((s) => s.name === script.name)
      const saved = same ? { ...script, id: same.id } : script
      return {
        importedScripts: same
          ? state.importedScripts.map((s) => (s.id === same.id ? saved : s))
          : [...state.importedScripts, saved],
        scriptId: saved.id,
        players: state.players.map(clearForNewScript),
        ...freshGame(),
      }
    }),

  // Forgets a saved script. If it is the one in use, the game moves to the first built-in script.
  removeImportedScript: (scriptId) =>
    set((state) => {
      if (!state.importedScripts.some((s) => s.id === scriptId)) return state
      const importedScripts = state.importedScripts.filter((s) => s.id !== scriptId)
      if (state.scriptId !== scriptId) return { importedScripts }
      return { importedScripts, scriptId: scripts[0].id, players: state.players.map(clearForNewScript), ...freshGame() }
    }),

  swapCharacters: (charmerId, demonId) =>
    set((state) => {
      const script = findScript(state, state.scriptId)
      const a = state.players.find((p) => p.id === charmerId)
      const b = state.players.find((p) => p.id === demonId)
      if (!a || !b || a.id === b.id || !a.roleId || !b.roleId) return state
      const side = (roleId: string | null) => {
        const team = script.roles.find((r) => r.id === roleId)?.teamId
        return script.teams.find((t) => t.id === team)?.alignment === 'evil' ? 'evil' : 'good'
      }
      const sideOf = (p: Player) => p.alignment ?? side(p.roleId)
      // Each takes the other's character and side (kept only where it differs from the new character's team).
      const become = (p: Player, from: Player): Player => {
        const alignment = sideOf(from)
        return { ...p, roleId: from.roleId, shownRoleId: null, registersAs: undefined, alignment: alignment === side(from.roleId) ? null : alignment }
      }
      const charmerRole = a.roleId
      const poisoned = { id: crypto.randomUUID(), label: 'Poisoned', roleId: charmerRole }
      return {
        players: state.players.map((p) => {
          if (p.id === a.id) return become(a, b)
          if (p.id === b.id) {
            const next = become(b, a)
            return next.tokens.length < MAX_TOKENS_PER_PLAYER ? { ...next, tokens: [...next.tokens, poisoned] } : next
          }
          return p
        }),
      }
    }),

  // null goes back to the character's own alignment. Anything else is ignored.
  setPlayerAlignment: (playerId, alignment) =>
    set((state) => {
      if (alignment !== null && alignment !== 'good' && alignment !== 'evil') return state
      return { players: updatePlayer(state.players, playerId, (p) => ({ ...p, alignment })) }
    }),

  // Coming back to life also gives the ghost vote back.
  setDead: (playerId, dead) =>
    set((state) => ({
      players: updatePlayer(state.players, playerId, (p) =>
        p.dead === dead ? p : { ...p, dead, ghostVoteUsed: false },
      ),
      deaths: recordLife(state.deaths, state.players.find((p) => p.id === playerId), dead, state.phase, 'Marked dead'),
    })),

  toggleDead: (playerId) =>
    set((state) => {
      const before = state.players.find((p) => p.id === playerId)
      return {
        players: updatePlayer(state.players, playerId, (p) => ({ ...p, dead: !p.dead, ghostVoteUsed: false })),
        deaths: recordLife(state.deaths, before, !before?.dead, state.phase, 'Marked dead'),
      }
    }),

  // Only dead players have a ghost vote to use.
  toggleGhostVote: (playerId) =>
    set((state) => ({
      players: updatePlayer(state.players, playerId, (p) =>
        p.dead ? { ...p, ghostVoteUsed: !p.ghostVoteUsed } : p,
      ),
    })),

  // roleId must be a character in the current script, or null for a custom token.
  addToken: (playerId, label, roleId) =>
    set((state) => {
      const clean = limitText(label.trim(), MAX_TOKEN_LABEL)
      if (clean.toLowerCase() === 'red herring') return withRedHerring(state, playerId) ?? state
      const validRole =
        roleId === null || findScript(state, state.scriptId).roles.some((r) => r.id === roleId)
      if (clean === '' || !validRole) return state
      return {
        players: updatePlayer(state.players, playerId, (p) =>
          p.tokens.length >= MAX_TOKENS_PER_PLAYER
            ? p
            : { ...p, tokens: [...p.tokens, { id: crypto.randomUUID(), label: clean, roleId }] },
        ),
      }
    }),

  removeToken: (playerId, tokenId) =>
    set((state) => {
      const token = state.players.find((p) => p.id === playerId)?.tokens.find((t) => t.id === tokenId)
      if (token?.label.toLowerCase() === 'red herring') return withRedHerring(state, null) ?? state
      return {
        players: updatePlayer(state.players, playerId, (p) => ({
          ...p,
          tokens: p.tokens.filter((t) => t.id !== tokenId),
        })),
      }
    }),

  setPlayerNote: (playerId, note) =>
    set((state) => ({
      players: updatePlayer(state.players, playerId, (p) => ({
        ...p,
        note: limitText(note, MAX_NOTE_LENGTH),
      })),
    })),

  // Leaving a night applies its deaths: everyone the killers picked dies at dawn,
  // unless protected or saved.
  advancePhase: () =>
    set((state) => {
      const phase = nextPhase(state.phase)
      const script = findScript(state, state.scriptId)
      // Dusk: tokens that last "until dusk" (the Poisoner's) come off.
      if (state.phase.kind !== 'night') return { phase, players: expireTokens(state.players, script, 'dusk') }
      const night = state.phase.number
      const dying = tonightVictims(script, state.players, state.nightLog, night).filter((v) => !v.survives)
      let players = state.players
      let deaths = state.deaths
      for (const v of dying) {
        const before = players.find((p) => p.id === v.playerId)
        if (!before || before.dead) continue
        deaths = recordLife(deaths, before, true, state.phase, v.cause)
        players = updatePlayer(players, v.playerId, (p) => ({ ...p, dead: true, ghostVoteUsed: false }))
      }
      for (const a of state.nightLog.filter((x) => x.night === night)) {
        const role = script.roles.find((r) => r.id === a.stepId)
        // The Demon killed themselves: the chosen Minion becomes the Demon.
        if (role?.passesOn && a.passTo) {
          const demonDied = dying.some((v) => v.killerId === role.id && players.find((p) => p.id === v.playerId)?.roleId === role.id)
          const heir = players.find((p) => p.id === a.passTo)
          if (demonDied && heir && !heir.dead) {
            players = updatePlayer(players, heir.id, (p) => ({ ...p, roleId: role.id, shownRoleId: null, alignment: null }))
          }
        }
        // A once-per-game ability used tonight is now spent.
        if (role?.oncePerGame && (a.targetIds.length > 0 || a.note)) {
          for (const h of players.filter((p) => p.roleId === role.id)) players = withAbilityUsed(players, h.id, true)
        }
        // A limited save or kill used tonight (the Witch's potions, the Nurse's save).
        const spent = [
          role?.usedLabels?.save && a.savedIds?.length ? role.usedLabels.save : null,
          role?.usedLabels?.kill && role.killLimit !== undefined && a.targetIds.length ? role.usedLabels.kill : null,
        ].filter((x): x is string => !!x)
        for (const label of spent) {
          for (const h of players.filter((p) => p.roleId === role!.id && !hasToken(p, label))) {
            players = updatePlayer(players, h.id, (p) => ({ ...p, tokens: [...p.tokens, { id: crypto.randomUUID(), label, roleId: role!.id }] }))
          }
        }
      }
      // Dawn: tokens that last "until dawn" (the Monk's Safe) come off.
      players = expireTokens(players, script, 'dawn')
      return { phase, players, deaths }
    }),
  goBackPhase: () => set((state) => ({ phase: previousPhase(state.phase) })),

  // Only by day. The dead cannot nominate. Each player nominates at most once
  // per day, and can be nominated at most once per day.
  nominate: (nominatorId, nomineeId) =>
    set((state) => {
      const day = currentDay(state)
      const nominator = state.players.find((p) => p.id === nominatorId)
      const nomineeExists = state.players.some((p) => p.id === nomineeId)
      if (day === null || !nominator || nominator.dead || !nomineeExists) return state
      const today = state.nominations.filter((n) => n.day === day)
      if (today.some((n) => n.nominatorId === nominatorId || n.nomineeId === nomineeId)) return state
      const nomination: Nomination = { id: crypto.randomUUID(), day, nominatorId, nomineeId, voterIds: [] }
      const nominations = [...state.nominations, nomination]
      // The Virgin: the first time they are nominated, a Townsfolk nominator is executed at once.
      const script = findScript(state, state.scriptId)
      const nominee = state.players.find((p) => p.id === nomineeId)!
      let players = withGainedAbility(state.players, script, nominator, nominee)
      const trap = script.roles.find((r) => r.id === nominee.roleId && r.nominationTrap)
      if (!trap || hasToken(nominee, ABILITY_USED)) return { nominations, players }
      players = withAbilityUsed(players, nomineeId, true)
      const triggers = !isImpaired(nominee, trap.id, { script, players: state.players }) && registersTownsfolk(nominator, script)
      if (!triggers || state.executions.some((e) => e.day === day)) return { nominations, players }
      const deaths = recordLife(state.deaths, nominator, true, state.phase, `${lynches(script.voting) ? 'Lynched' : 'Executed'} (nominated the ${trap.name})`)
      players = withCannibal(updatePlayer(players, nominatorId, (p) => ({ ...p, dead: true, ghostVoteUsed: false })), script, nominator)
      return { nominations, players, deaths, executions: [...state.executions, { day, playerId: nominatorId }] }
    }),

  gainChosenAbility: (playerId, roleId) =>
    set((state) => {
      const script = findScript(state, state.scriptId)
      const chooser = state.players.find((p) => p.id === playerId)
      const own = script.roles.find((r) => r.id === chooser?.roleId)
      const chosen = script.roles.find((r) => r.id === roleId)
      if (!chooser || !own?.gainsChosenCharacter || !chosen || roleId === own.id) return state
      const side = script.teams.find((t) => t.id === chosen.teamId)?.alignment
      if (own.gainsChosenCharacter === 'good' && side !== 'good') return state
      if (hasToken(chooser, GAINED_ABILITY) || hasToken(chooser, ABILITY_USED)) return state
      let players = updatePlayer(state.players, playerId, (p) => ({ ...p, tokens: [...p.tokens, { id: crypto.randomUUID(), label: GAINED_ABILITY, roleId }] }))
      players = withAbilityUsed(players, playerId, true)
      // "If this character is in play, they are drunk."
      for (const p of players.filter((x) => x.roleId === roleId && x.id !== playerId)) {
        players = updatePlayer(players, p.id, (q) => ({ ...q, tokens: [...q.tokens, { id: crypto.randomUUID(), label: 'Drunk', roleId: own.id }] }))
      }
      return { players }
    }),

  keepOrLoseGained: (playerId, keep) =>
    set((state) => {
      if (keep) return state
      return {
        players: updatePlayer(state.players, playerId, (p) =>
          hasToken(p, GAINED_ABILITY)
            ? { ...p, tokens: [...p.tokens.filter((t) => t.label !== GAINED_ABILITY), { id: crypto.randomUUID(), label: NO_ABILITY, roleId: p.roleId }] }
            : p,
        ),
      }
    }),

  // Dead players who voted on it get their ghost vote back.
  removeNomination: (nominationId) =>
    set((state) => {
      const nomination = state.nominations.find((n) => n.id === nominationId)
      if (!nomination) return state
      const voters = new Set(nomination.voterIds)
      return {
        nominations: state.nominations.filter((n) => n.id !== nominationId),
        players: state.players.map((p) => (p.dead && voters.has(p.id) ? { ...p, ghostVoteUsed: false } : p)),
      }
    }),

  // A dead player's vote spends their ghost vote; taking it back returns it.
  toggleVote: (nominationId, voterId) =>
    set((state) => {
      const nomination = state.nominations.find((n) => n.id === nominationId)
      const voter = state.players.find((p) => p.id === voterId)
      if (!nomination || !voter || nomination.day !== currentDay(state)) return state
      const script = findScript(state, state.scriptId)
      if (!canVote(voter, nomination, script.ghostVotes ?? false)) return state
      // A nomination nobody has seconded isn't voted on yet.
      if (script.dayStyle === 'seconded' && !nomination.seconderId) return state
      const voting = !nomination.voterIds.includes(voterId)
      // Option: one vote a day, so a hand already up today on another nomination can't go up again.
      if (voting && script.dayStyle === 'seconded' && state.oneVotePerDay && state.nominations.some((n) => n.day === nomination.day && n.id !== nominationId && n.voterIds.includes(voterId))) return state
      // In plurality games (Werewolf) everyone points at one person, so a new vote
      // moves the player's vote away from any other nomination that day.
      const single = script.voting === 'plurality' && voting
      return {
        nominations: state.nominations.map((n) =>
          n.id === nominationId
            ? { ...n, voterIds: voting ? [...n.voterIds, voterId] : n.voterIds.filter((v) => v !== voterId) }
            : single && n.day === nomination.day
              ? { ...n, voterIds: n.voterIds.filter((v) => v !== voterId) }
              : n,
        ),
        players: voter.dead
          ? updatePlayer(state.players, voterId, (p) => ({ ...p, ghostVoteUsed: voting }))
          : state.players,
      }
    }),

  secondNomination: (nominationId, seconderId) =>
    set((state) => {
      const nomination = state.nominations.find((n) => n.id === nominationId)
      if (!nomination || nomination.day !== currentDay(state)) return state
      if (seconderId !== null) {
        const seconder = state.players.find((p) => p.id === seconderId)
        // A living player other than the nominator and the nominee.
        if (!seconder || seconder.dead || seconderId === nomination.nominatorId || seconderId === nomination.nomineeId) return state
      }
      return {
        nominations: state.nominations.map((n) =>
          n.id === nominationId ? { ...n, seconderId, ...(seconderId === null && { voterIds: [] }) } : n,
        ),
      }
    }),

  // One execution (or "nobody") per day; the executed player dies.
  execute: (playerId) =>
    set((state) => {
      const day = currentDay(state)
      if (day === null || state.executions.some((e) => e.day === day)) return state
      if (playerId !== null && !state.players.some((p) => p.id === playerId)) return state
      const plurality = lynches(findScript(state, state.scriptId).voting)
      const victim = state.players.find((p) => p.id === playerId)
      const players = playerId === null
        ? state.players
        : updatePlayer(state.players, playerId, (p) => (p.dead ? p : { ...p, dead: true, ghostVoteUsed: false }))
      return {
        executions: [...state.executions, { day, playerId }],
        deaths: recordLife(state.deaths, victim, true, state.phase, plurality ? 'Lynched' : 'Executed'),
        players: withCannibal(players, findScript(state, state.scriptId), victim),
      }
    }),

  // Takes back today's execution and brings that player back to life.
  undoExecution: () =>
    set((state) => {
      const day = currentDay(state)
      const execution = state.executions.find((e) => e.day === day)
      if (!execution) return state
      const victim = state.players.find((p) => p.id === execution.playerId)
      return {
        executions: state.executions.filter((e) => e !== execution),
        deaths: recordLife(state.deaths, victim, false, state.phase, ''),
        players:
          execution.playerId === null
            ? state.players
            : updatePlayer(state.players, execution.playerId, (p) => ({ ...p, dead: false, ghostVoteUsed: false })),
      }
    }),

  // The roleId must be in the current script; null empties the slot.
  setDemonBluff: (slot, roleId) =>
    set((state) => {
      if (!Number.isInteger(slot) || slot < 0 || slot >= BLUFF_COUNT) return state
      if (roleId !== null && !findScript(state, state.scriptId).roles.some((r) => r.id === roleId)) return state
      return { demonBluffs: state.demonBluffs.map((b, i) => (i === slot ? roleId : b)) }
    }),

  // The strongest bluffs available; `different` avoids the current ones where it can.
  suggestDemonBluffs: (random, different) =>
    set((state) => {
      const avoid = different ? state.demonBluffs.filter((b): b is string => b !== null) : []
      const picks = suggestBluffs(findScript(state, state.scriptId), state.players, random, avoid)
      return { demonBluffs: Array.from({ length: BLUFF_COUNT }, (_, i) => picks[i] ?? null) }
    }),

  // Swap one bluff (e.g. it came into play) for the strongest free character.
  replaceDemonBluff: (slot, random) =>
    set((state) => {
      if (!Number.isInteger(slot) || slot < 0 || slot >= BLUFF_COUNT) return state
      const others = state.demonBluffs.filter((_, i) => i !== slot)
      const pick = replacementBluff(findScript(state, state.scriptId), state.players, others, random)
      return { demonBluffs: state.demonBluffs.map((b, i) => (i === slot ? pick : b)) }
    }),

  // The token a player was shown instead of their own (the Drunk's Townsfolk).
  setShownRole: (playerId, roleId) =>
    set((state) => {
      const player = state.players.find((p) => p.id === playerId)
      if (!player) return state
      if (roleId !== null && (roleId === player.roleId || !findScript(state, state.scriptId).roles.some((r) => r.id === roleId))) {
        return state
      }
      return { players: updatePlayer(state.players, playerId, (p) => ({ ...p, shownRoleId: roleId })) }
    }),

  // How many of this character go in the bag (0 or 1, unless it may appear several times).
  setBagCount: (roleId, count) =>
    set((state) => {
      const role = findScript(state, state.scriptId).roles.find((r) => r.id === roleId)
      if (!role || !Number.isFinite(count)) return state
      const safe = Math.max(0, Math.min(role.multiple ? MAX_PLAYERS : 1, Math.floor(count)))
      const bag = [...state.bag.filter((id) => id !== roleId), ...Array<string>(safe).fill(roleId)]
      const bagShown = { ...state.bagShown }
      if (safe === 0) delete bagShown[roleId]
      // A character now in the bag can no longer be the Drunk's fake token.
      for (const [real, fake] of Object.entries(bagShown)) if (fake === roleId && safe > 0) delete bagShown[real]
      return { bag, bagShown }
    }),

  setBagShown: (roleId, shownRoleId) =>
    set((state) => {
      const roles = findScript(state, state.scriptId).roles
      if (!roles.some((r) => r.id === roleId)) return state
      const bagShown = { ...state.bagShown }
      if (shownRoleId === null) delete bagShown[roleId]
      else if (roles.some((r) => r.id === shownRoleId) && shownRoleId !== roleId) bagShown[roleId] = shownRoleId
      else return state
      return { bagShown }
    }),

  randomizeBag: (random) =>
    set((state) => {
      const { bag, shown } = randomBag(findScript(state, state.scriptId), state.players.length, random)
      return { bag, bagShown: shown }
    }),

  clearBag: () => set({ bag: [], bagShown: {} }),

  // Loads a whole bag (e.g. a suggestion from the setup advisor). Unknown characters are dropped.
  setBag: (bag, shown) =>
    set((state) => {
      const roles = findScript(state, state.scriptId).roles
      const known = (id: unknown): id is string => typeof id === 'string' && roles.some((r) => r.id === id)
      const clean = bag.filter(known).slice(0, MAX_PLAYERS)
      const bagShown: ShownTokens = {}
      for (const [real, fake] of Object.entries(shown)) {
        if (known(real) && known(fake) && real !== fake && clean.includes(real) && !clean.includes(fake)) bagShown[real] = fake
      }
      return { bag: clean, bagShown }
    }),

  // Every seat draws a token: real character, plus the fake token for the Drunk.
  // Only when the bag holds exactly one token per player.
  dealBag: (random) =>
    set((state) => {
      if (state.bag.length !== state.players.length) return state
      const order = dealOrder(state.bag, random)
      const players = state.players.map((p, i) => ({
        ...clearForNewScript(p),
        roleId: order[i],
        shownRoleId: state.bagShown[order[i]] ?? null,
      }))
      const script = findScript(state, state.scriptId)
      const picks = isClocktower(script) ? suggestBluffs(script, players, random) : []
      // Dealing clears every seat's reminders, so the red herring goes too.
      return { players, demonBluffs: Array.from({ length: BLUFF_COUNT }, (_, i) => picks[i] ?? null), redHerringId: null }
    }),

  // Who a character picked tonight (for the night log and the report).
  setNightTargets: (stepId, targetIds) =>
    set((state) => {
      if (state.phase.kind !== 'night') return state
      const night = state.phase.number
      const ids = new Set(state.players.map((p) => p.id))
      const role = findScript(state, state.scriptId).roles.find((r) => r.id === stepId)
      // "Not yourself" characters (Bodyguard, Monk, Butler) can't pick their own seat.
      const own = new Set(state.players.filter((p) => role?.notSelf && (p.roleId === stepId || p.shownRoleId === stepId)).map((p) => p.id))
      const clean = [...new Set(targetIds)].filter((id) => ids.has(id) && !own.has(id)).slice(0, 5)
      if (role?.kills && night < (role.killsFrom ?? 1) && clean.length > 0) return state
      // A once-per-game kill (the Witch's death potion) can't be used again.
      if (role?.killLimit !== undefined && clean.length > 0 && usedBefore(state.nightLog, stepId, night, 'kills') >= role.killLimit) {
        return state
      }
      const existing = state.nightLog.find((a) => a.night === night && a.stepId === stepId)
      const entry: NightAction = { ...existing, night, stepId, targetIds: clean, note: existing?.note ?? '' }
      // Their token (Safe, Poisoned, Master…) moves to whoever they picked.
      let players = state.players
      if (role?.targetToken) {
        const { label, until } = role.targetToken
        // A drunk or poisoned character's pick does nothing: no Poisoned, Safe, Drunk… goes on it.
        const holders = state.players.filter((p) => !p.dead && (p.roleId === stepId || p.tokens.some((t) => t.label === GAINED_ABILITY && t.roleId === stepId)))
        const working = holders.length === 0 || holders.some((p) => !isImpaired(p, stepId, { script: findScript(state, state.scriptId), players: state.players }))
        const noEffect = !working && pickHasNoEffect(label)
        // Tokens that stay (the Seer's Seen) build up; only tonight's earlier pick is undone.
        const undo = until === 'never' ? new Set(existing?.targetIds ?? []) : null
        // (Picks that each get their own token: Mad, then 2nd.)
        const labels = role.pickLabels?.length ? role.pickLabels : [label]
        players = players.map((p) => {
          const tokens = p.tokens.filter((t) => !(t.roleId === stepId && labels.includes(t.label) && (!undo || undo.has(p.id))))
          const slot = clean.indexOf(p.id)
          if (slot >= 0 && !noEffect) tokens.push({ id: crypto.randomUUID(), label: labels[Math.min(slot, labels.length - 1)], roleId: stepId })
          return { ...p, tokens }
        })
      }
      // Pair-info characters: their reminders follow the pair.
      if (role?.nightInfo === 'shows-pair') players = placePairReminders(findScript(state, state.scriptId), players, role, clean, entry.shownRoleId)
      return { nightLog: [...state.nightLog.filter((a) => a !== existing), entry], players }
    }),

  setNightNote: (stepId, note) =>
    set((state) => {
      if (state.phase.kind !== 'night') return state
      const night = state.phase.number
      const existing = state.nightLog.find((a) => a.night === night && a.stepId === stepId)
      const entry: NightAction = {
        ...existing,
        night,
        stepId,
        targetIds: existing?.targetIds ?? [],
        note: limitText(note, MAX_NIGHT_NOTE),
      }
      return { nightLog: [...state.nightLog.filter((a) => a !== existing), entry] }
    }),

  // Which character token was shown tonight (for pair-info characters, and the report).
  setNightShown: (stepId, roleId) =>
    set((state) => {
      if (state.phase.kind !== 'night') return state
      if (roleId !== null && !findScript(state, state.scriptId).roles.some((r) => r.id === roleId)) return state
      const night = state.phase.number
      const existing = state.nightLog.find((a) => a.night === night && a.stepId === stepId)
      const entry: NightAction = { ...existing, night, stepId, targetIds: existing?.targetIds ?? [], note: existing?.note ?? '' }
      if (roleId === null) delete entry.shownRoleId
      else entry.shownRoleId = roleId
      const script = findScript(state, state.scriptId)
      const role = script.roles.find((r) => r.id === stepId)
      const players = role?.nightInfo === 'shows-pair' ? placePairReminders(script, state.players, role, entry.targetIds, entry.shownRoleId) : state.players
      return { nightLog: [...state.nightLog.filter((a) => a !== existing), entry], players }
    }),

  // A Nurse or Witch saves (or un-saves) one of tonight's victims, within their limit.
  toggleSave: (saverStepId, victimId) =>
    set((state) => {
      if (state.phase.kind !== 'night') return state
      const night = state.phase.number
      const script = findScript(state, state.scriptId)
      const saver = script.roles.find((r) => r.id === saverStepId)
      if (!saver?.saves) return state
      const existing = state.nightLog.find((a) => a.night === night && a.stepId === saverStepId)
      const saved = existing?.savedIds ?? []
      let next: string[]
      if (saved.includes(victimId)) {
        next = saved.filter((id) => id !== victimId)
      } else {
        const isVictim = tonightVictims(script, state.players, state.nightLog, night).some((v) => v.playerId === victimId)
        const used = usedBefore(state.nightLog, saverStepId, night, 'saves') + saved.length
        if (!isVictim || used >= (saver.saveLimit ?? Infinity)) return state
        next = [...saved, victimId]
      }
      const entry: NightAction = {
        ...existing,
        night,
        stepId: saverStepId,
        targetIds: existing?.targetIds ?? [],
        note: existing?.note ?? '',
        savedIds: next,
      }
      return { nightLog: [...state.nightLog.filter((a) => a !== existing), entry] }
    }),

  // A night kill: the player dies now, with the cause kept for the report.
  killAtNight: (playerId, cause) =>
    set((state) => {
      if (state.phase.kind !== 'night') return state
      const before = state.players.find((p) => p.id === playerId)
      if (!before || before.dead) return state
      return {
        players: updatePlayer(state.players, playerId, (p) => ({ ...p, dead: true, ghostVoteUsed: false })),
        deaths: recordLife(state.deaths, before, true, state.phase, limitText(cause.trim() || `Died in ${phaseLabel(state.phase)}`, 80)),
      }
    }),

  setWinner: (winner) =>
    set((state) => (winner === null || winner === 'good' || winner === 'evil' ? { winner } : state)),

  // Trial (Werewolf cards): each living player votes once, for one of those on trial.
  setTrialVote: (voterId, nomineeId) =>
    set((state) => {
      const day = currentDay(state)
      const voter = state.players.find((p) => p.id === voterId)
      if (day === null || !voter || voter.dead) return state
      const accused = onTrial(state.nominations.filter((n) => n.day === day))
      if (nomineeId !== null && !accused.includes(nomineeId)) return state
      const others = state.trialVotes.filter((v) => !(v.day === day && v.voterId === voterId))
      return { trialVotes: nomineeId === null ? others : [...others, { day, voterId, nomineeId }] }
    }),

  // The red herring: a good player who registers as the Demon to them.
  // The "Red Herring" reminder moves with it, so the seat shows who it is.
  setRedHerring: (playerId) => set((state) => withRedHerring(state, playerId) ?? state),
  setMayorRule: (on) => set(() => ({ mayorRule: on, ...(!on && { mayorId: null }) })),
  setOneVotePerDay: (on) => set(() => ({ oneVotePerDay: on })),
  // Only a living player can be (or become) the Mayor.
  setMayor: (playerId) =>
    set((state) => (playerId === null || state.players.some((p) => p.id === playerId && !p.dead) ? { mayorId: playerId } : state)),

  randomRedHerring: (random = Math.random) => {
    const state = useGameStore.getState()
    const script = findScript(state, state.scriptId)
    const good = state.players.filter((p) => p.roleId && playerAlignment(p, script) !== 'evil')
    const pick = good[Math.floor(random() * good.length)]
    if (pick) state.setRedHerring(pick.id)
  },

  // The Mayor was attacked: someone else dies instead (or null: the Mayor dies after all).
  setBounce: (stepId, targetId) =>
    set((state) => {
      if (state.phase.kind !== 'night') return state
      if (targetId !== null && !state.players.some((p) => p.id === targetId && !p.dead)) return state
      const night = state.phase.number
      const existing = state.nightLog.find((a) => a.night === night && a.stepId === stepId)
      if (!existing) return state
      const entry: NightAction = { ...existing }
      if (targetId === null) delete entry.bounceTo
      else entry.bounceTo = targetId
      return { nightLog: state.nightLog.map((a) => (a === existing ? entry : a)) }
    }),

  // The Demon chose themselves: which Minion becomes the new Demon at dawn.
  setPassTo: (stepId, minionId) =>
    set((state) => {
      if (state.phase.kind !== 'night') return state
      const script = findScript(state, state.scriptId)
      const minion = state.players.find((p) => p.id === minionId)
      if (minionId !== null && (!minion || minion.dead || script.roles.find((r) => r.id === minion.roleId)?.teamId !== 'minions')) {
        return state
      }
      const night = state.phase.number
      const existing = state.nightLog.find((a) => a.night === night && a.stepId === stepId)
      if (!existing) return state
      const entry: NightAction = { ...existing }
      if (minionId === null) delete entry.passTo
      else entry.passTo = minionId
      return { nightLog: state.nightLog.map((a) => (a === existing ? entry : a)) }
    }),

  markAbilityUsed: (playerId, used) => set((state) => ({ players: withAbilityUsed(state.players, playerId, used) })),

  // How a Recluse or Spy registers (only for characters that can register otherwise).
  setRegistersAs: (playerId, value) =>
    set((state) => {
      const script = findScript(state, state.scriptId)
      const player = state.players.find((p) => p.id === playerId)
      const role = script.roles.find((r) => r.id === player?.roleId)
      if (!player || !role?.registers) return state
      const allowed = role.registers === 'evil' ? ['minion', 'demon'] : ['good']
      if (value !== null && !allowed.includes(value)) return state
      return { players: updatePlayer(state.players, playerId, (p) => ({ ...p, registersAs: value ?? undefined })) }
    }),

  // A public Slayer shot. Only a real, sober, unused Slayer can kill, and only the
  // Demon (or a Recluse registering as one). Bluffed shots are recorded too.
  slayerShoot: (shooterId, targetId) =>
    set((state) => {
      const day = currentDay(state)
      const shooter = state.players.find((p) => p.id === shooterId)
      const target = state.players.find((p) => p.id === targetId)
      if (day === null || !shooter || shooter.dead || !target || target.dead) return state
      const script = findScript(state, state.scriptId)
      const role = script.roles.find((r) => r.id === shooter.roleId)
      const real = !!role?.dayKill && !hasToken(shooter, ABILITY_USED)
      const killed = real && !isImpaired(shooter, role!.id, { script, players: state.players }) && registersDemon(target, script)
      let players = real ? withAbilityUsed(state.players, shooterId, true) : state.players
      let deaths = state.deaths
      if (killed) {
        deaths = recordLife(deaths, target, true, state.phase, `Shot by the ${role!.name}`)
        players = updatePlayer(players, targetId, (p) => ({ ...p, dead: true, ghostVoteUsed: false }))
      }
      return { players, deaths, shots: [...state.shots, { day, shooterId, targetId, killed }] }
    }),

  guessCharacter: (roleId, guesserId, targetId) =>
    set((state) => {
      const day = currentDay(state)
      if (day === null) return state
      const script = findScript(state, state.scriptId)
      const { counts, right } = judgeGuess(script, state.players, state.guesses, roleId, guesserId, targetId)
      return { guesses: [...state.guesses, { day, guesserId, targetId, roleId, counts, right }] }
    }),

  // A Minion becomes the Demon.
  makeDemon: (playerId) =>
    set((state) => {
      const script = findScript(state, state.scriptId)
      const player = state.players.find((p) => p.id === playerId)
      const demonRole =
        script.roles.find((r) => r.teamId === 'demons' && state.players.some((p) => p.roleId === r.id)) ??
        script.roles.find((r) => r.teamId === 'demons')
      if (!player || player.dead || !demonRole) return state
      const from = player.roleId
      return {
        players: updatePlayer(state.players, playerId, (p) => ({
          ...p,
          roleId: demonRole.id,
          registersAs: undefined,
          shownRoleId: null,
          alignment: null,
          tokens: [...p.tokens, { id: crypto.randomUUID(), label: 'Is The Demon', roleId: from }],
        })),
      }
    }),

  // Your own count value for a character (null goes back to the tested/read value).
  setLabelOverride: (scriptId, roleId, label) =>
    set((state) => {
      const script = allScripts(state).find((s) => s.id === scriptId)
      if (!script?.roles.some((r) => r.id === roleId)) return state
      if (label !== null && label !== 1 && label !== 0 && label !== -1) return state
      const forScript = { ...state.labelOverrides[scriptId] }
      if (label === null) delete forScript[roleId]
      else forScript[roleId] = label
      return { labelOverrides: { ...state.labelOverrides, [scriptId]: forScript } }
    }),

  // A dead Hunter takes someone with them (or chooses nobody). Once per Hunter.
  hunterShoots: (hunterId, targetId) =>
    set((state) => {
      const hunter = state.players.find((p) => p.id === hunterId)
      const role = findScript(state, state.scriptId).roles.find((r) => r.id === hunter?.roleId)
      if (!hunter?.dead || role?.onDeath !== 'shoot' || hunterId in state.hunterShots) return state
      const target = state.players.find((p) => p.id === targetId)
      if (targetId !== null && (!target || target.dead || targetId === hunterId)) return state
      // The Hunter's shot is spent; their target gets the "Shot" reminder.
      const marked = withAbilityUsed(state.players, hunterId, true)
      return {
        hunterShots: { ...state.hunterShots, [hunterId]: targetId },
        players: marked,
        ...(target && {
          players: updatePlayer(marked, target.id, (p) => ({
            ...p,
            dead: true,
            ghostVoteUsed: false,
            tokens: [...p.tokens, { id: crypto.randomUUID(), label: 'Shot', roleId: role.id }],
          })),
          deaths: recordLife(state.deaths, target, true, state.phase, `Shot by the ${role.name}`),
        }),
      }
    }),
}),
  {
    name: STORAGE_KEY,
    version: 1,
    storage: createJSONStorage(() => safeStorage),
    partialize: savedPart,
    // Whatever comes back from storage is checked field by field before use.
    merge: (saved, current) => ({ ...current, ...restoreSaved(saved, scripts, savedPart(current)) }),
  },
))

// Whenever the seats change in play, effects whose ability has ended come off (the Poisoner
// died: the poisoned player is healthy again). Not during setup, while tokens are laid out.
useGameStore.subscribe((state, before) => {
  if (state.players === before.players || state.phase.kind === 'setup') return
  const players = endLostEffects(state.players, findScript(state, state.scriptId))
  if (players !== state.players) useGameStore.setState({ players })
})
