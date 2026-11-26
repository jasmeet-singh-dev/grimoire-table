import type { Effect, Program, Rule } from '../rules/language'
import { programOf } from '../rules/packs'
import type { Player, Role, Script } from '../types'
import { playerAlignment } from './alignment'
import { isImpaired, type Table } from './nightOutcome'

// The grimoire running characters' rules from their programs (the rule language), not from
// their names. This file: the rules that end the game, a "win" block.
//
//   { when: { dies: 'executed' }, do: [{ win: 'other-team' }] }                       if executed, their team loses
//   { when: { dusk: true }, if: [{ aliveExactly: 3 }, { noExecutionToday: true }], do: [{ win: 'own-team' }] }
//   { when: { anytime: true }, by: 'minions', who: { choose: 1, public: true }, once: 'shared',
//     do: [{ win: 'evil', if: [{ targetIs: 'self' }] }] }                               a public guess of this player
//
// As in the Python engine: a drunk or poisoned player's ability does nothing, and the dead
// have no ability except rules about their own death.

export type Side = 'good' | 'evil' | 'other'

/** A win block's side, for the player who has the ability. */
function sideOf(win: Extract<Effect, { win: unknown }>['win'], holder: Player, script: Script): Side {
  if (win === 'good' || win === 'evil') return win
  if (win === 'self') return 'other' // (they win alone: the Jester)
  const own: Side = playerAlignment(holder, script) === 'evil' ? 'evil' : 'good'
  return win === 'own-team' ? own : own === 'good' ? 'evil' : 'good'
}

const winOf = (rule: Rule) => rule.do.find((e): e is Extract<Effect, { win: unknown }> => 'win' in e)

/** Each character in the script whose program has a rule, with the rule. */
function rulesIn(script: Script, pick: (r: Rule) => boolean): { role: Role; rule: Rule }[] {
  return script.roles.flatMap((role) => (programOf(role, script.id) ?? ([] as Program)).filter(pick).map((rule) => ({ role, rule })))
}

const holders = (players: Player[], role: Role) => players.filter((p) => p.roleId === role.id || p.tokens.some((t) => t.label === 'Gained ability' && t.roleId === role.id))
// (With the table: a Townsfolk next to a poisoning Demon is poisoned. Characters whose execution or guess ends the game are
// Outsiders, so only the executed player is needed for them.)
const works = (p: Player, role: Role, table?: Table) => !isImpaired(p, role.id, table)

const diesExecuted = (r: Rule) => 'dies' in r.when && r.when.dies === 'executed' && !!winOf(r) && !r.if?.length
const atDusk = (r: Rule) => 'dusk' in r.when && !!winOf(r)
/** A public guess by others: right if they pick this player (a hidden Outsider). */
const isGuess = (r: Rule) => !!r.by && r.by !== 'self' && !!r.who && 'choose' in r.who && !!r.who.public && r.do.some((e) => 'win' in e && e.if?.some((c) => 'targetIs' in c && c.targetIs === 'self'))

export interface BlockEnd { winner: Side; reason: string }

/** The executed player's own rule ends the game (the Saint). */
export function executionWin(script: Script, executed: Player | undefined): BlockEnd | null {
  if (!executed) return null
  for (const { role, rule } of rulesIn(script, diesExecuted)) {
    if (holders([executed], role).length && works(executed, role)) {
      return { winner: sideOf(winOf(rule)!.win, executed, script), reason: `The ${role.name} was executed.` }
    }
  }
  return null
}

/** How many players count (Travellers don't). */
const counted = (script: Script, players: Player[]) => players.filter((p) => script.roles.find((r) => r.id === p.roleId)?.teamId !== 'travellers')

/** At dusk (the day ended with no execution recorded as "nobody"): a living player's rule ends the game (the Mayor). */
export function duskWin(script: Script, players: Player[], noExecutionToday: boolean): BlockEnd | null {
  const alive = counted(script, players).filter((p) => !p.dead)
  for (const { role, rule } of rulesIn(script, atDusk)) {
    for (const p of holders(alive, role).filter((h) => works(h, role, { script, players }))) {
      const ok = (rule.if ?? []).every((c) =>
        'aliveExactly' in c ? alive.length === c.aliveExactly : 'noExecutionToday' in c ? noExecutionToday : 'aliveAtLeast' in c ? alive.length >= c.aliveAtLeast : false)
      if (ok) return { winner: sideOf(winOf(rule)!.win, p, script), reason: `Only ${alive.length} players are alive, nobody was executed today, and the ${role.name} lives.` }
    }
  }
  return null
}

/** What a recorded guess did. */
export interface Guess { day: number; guesserId: string; targetId: string; roleId: string; counts: boolean; right: boolean }

/** A public guess at a character: does it count (a real guesser, not used up),
 * and is it right (the target has the character and their ability works)? */
export function judgeGuess(script: Script, players: Player[], guesses: Guess[], roleId: string, guesserId: string, targetId: string): { counts: boolean; right: boolean } {
  const role = script.roles.find((r) => r.id === roleId)
  const rule = role && programOf(role, script.id)?.find(isGuess)
  const guesser = players.find((p) => p.id === guesserId)
  const target = players.find((p) => p.id === targetId)
  if (!role || !rule || !guesser || !target) return { counts: false, right: false }
  const team = script.roles.find((r) => r.id === guesser.roleId)?.teamId
  const real = rule.by === 'minions' ? team === 'minions' : rule.by === 'demon' ? team === 'demons' : true
  const used = rule.once && guesses.some((g) => g.roleId === roleId && g.counts)
  const counts = real && !used && !guesser.dead
  return { counts, right: counts && holders([target], role).length > 0 && works(target, role, { script, players }) }
}

/** A right guess ends the game. */
export function guessWin(script: Script, players: Player[], guesses: Guess[]): BlockEnd | null {
  const g = guesses.find((x) => x.right)
  const role = g && script.roles.find((r) => r.id === g.roleId)
  const rule = role && programOf(role, script.id)?.find(isGuess)
  const target = g && players.find((p) => p.id === g.targetId)
  const win = rule && winOf(rule)
  if (!g || !role || !win || !target) return null
  return { winner: sideOf(win.win, target, script), reason: `The ${role.name} was guessed.` }
}

/** The characters in this script that others may guess. */
export function guessable(script: Script): Role[] {
  return rulesIn(script, isGuess).map((x) => x.role)
}

/** Close calls: a living player whose rule would end the game. */
export function blockWarnings(script: Script, players: Player[]): string[] {
  const alive = counted(script, players).filter((p) => !p.dead)
  const out: string[] = []
  for (const { role, rule } of rulesIn(script, diesExecuted)) {
    for (const p of holders(alive, role).filter((h) => works(h, role, { script, players }))) {
      out.push(`The ${role.name} is alive: if they are executed, ${sideOf(winOf(rule)!.win, p, script)} wins.`)
    }
  }
  for (const { role, rule } of rulesIn(script, atDusk)) {
    const need = rule.if?.find((c) => 'aliveExactly' in c)
    if (need && 'aliveExactly' in need && alive.length === need.aliveExactly) {
      for (const p of holders(alive, role).filter((h) => works(h, role, { script, players }))) {
        out.push(`The ${role.name} is alive: if nobody is executed today, ${sideOf(winOf(rule)!.win, p, script)} wins.`)
      }
    }
  }
  return out
}
