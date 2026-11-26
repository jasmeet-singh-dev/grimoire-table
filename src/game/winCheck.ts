import type { Death, Execution } from '../store/gameStore'
import type { Player, Script } from '../types'
import { playerAlignment } from './alignment'
import { blockWarnings, duskWin, executionWin, guessWin, type BlockEnd, type Guess } from './blockRules'
import { isImpaired } from './nightOutcome'
import type { Phase } from './phase'
import { evilTeamId, isClocktower, isWerewolfStyle, teamWords } from './setup'

export interface GameEnd {
  winner: 'good' | 'evil' | 'other'
  title: string // e.g. "Evil wins"
  reason: string
}

export interface WinCheck {
  end: GameEnd | null
  warnings: string[] // close calls, e.g. "one more death and evil wins"
  /** A Minion should take over as the Demon now. */
  promote?: string
}

interface Input {
  script: Script
  players: Player[]
  phase: Phase
  deaths: Death[]
  executions: Execution[]
  guesses?: Guess[]
}

const roleOf = (script: Script, p: Player) => script.roles.find((r) => r.id === p.roleId)
const hasToken = (p: Player, label: string) => p.tokens.some((t) => t.label.toLowerCase() === label.toLowerCase())

/**
 * Has the game been won, and is it close? Only once the game has started and
 * every seat has a character. Travellers (if any) never count.
 */
export function checkWin({ script, players, phase, deaths, executions, guesses = [] }: Input): WinCheck {
  const none: WinCheck = { end: null, warnings: [] }
  if (phase.kind === 'setup' || players.some((p) => p.roleId === null)) return none
  const counted = players.filter((p) => roleOf(script, p)?.teamId !== 'travellers')
  const alive = counted.filter((p) => !p.dead)
  const executedToday = phase.kind === 'day' ? executions.find((e) => e.day === phase.number) : undefined
  const lastExecution = [...deaths].reverse().find((d) => d.cause === 'Executed' || d.cause === 'Lynched')
  const executedPlayer = players.find((p) => p.id === lastExecution?.playerId)

  if (isClocktower(script)) {
    const demons = alive.filter((p) => roleOf(script, p)?.teamId === 'demons')

    // A character's own rule ends the game: executed, or guessed.
    const ruled = executionWin(script, executedPlayer) ?? guessWin(script, players, guesses)
    if (ruled) return { end: ended(ruled), warnings: [] }

    if (demons.length === 0) {
      const sw = alive.find((p) => roleOf(script, p)?.id === 'scarlet-woman' || roleOf(script, p)?.id === 'scarletwoman')
      if (sw && !isImpaired(sw, sw.roleId!, { script, players }) && alive.length + 1 >= 5) {
        return {
          end: null,
          warnings: [`The Demon is dead, but the ${roleOf(script, sw)?.name} becomes the Demon. The game goes on.`],
          promote: sw.id,
        }
      }
      return { end: { winner: 'good', title: 'Good wins', reason: 'The Demon is dead.' }, warnings: [] }
    }

    if (alive.length <= 2) {
      return {
        end: { winner: 'evil', title: 'Evil wins', reason: `Only ${alive.length} players are alive and the Demon is one of them.` },
        warnings: [],
      }
    }

    const warnings: string[] = []
    // At dusk (the day ended with nobody executed): a living character's rule (the Mayor).
    const dusk = duskWin(script, players, !!executedToday && executedToday.playerId === null)
    if (dusk) return { end: ended(dusk), warnings: [] }
    if (alive.length === 3) warnings.push('Only 3 players are alive: if one more dies and the Demon lives, evil wins.')
    warnings.push(...blockWarnings(script, players))
    return { end: null, warnings }
  }

  if (isWerewolfStyle(script)) {
    const wolves = alive.filter((p) => playerAlignment(p, script) === 'evil')
    const others = alive.filter((p) => playerAlignment(p, script) !== 'evil')

    // Those who win by being lynched: Werewolf's Tanner, Mafia's Jester.
    const lynchedRole = executedPlayer ? roleOf(script, executedPlayer) : undefined
    if (lynchedRole && (lynchedRole.id === 'tanner' || lynchedRole.id === 'jester')) {
      return { end: { winner: 'other', title: `The ${lynchedRole.name} wins`, reason: `The ${lynchedRole.name} was lynched, so they win alone.` }, warnings: [] }
    }
    if (alive.length === 2 && alive.every((p) => hasToken(p, 'Lover'))) {
      return { end: { winner: 'other', title: 'The Lovers win', reason: 'The two Lovers are the last players alive.' }, warnings: [] }
    }
    if (alive.length === 0) {
      return { end: { winner: 'other', title: 'Nobody wins', reason: 'Everyone is dead.' }, warnings: [] }
    }
    // Werewolf keeps its own words; Mafia (and others) name their teams.
    const werewolf = evilTeamId(script) === 'werewolves'
    const w = teamWords(script)
    const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1)
    if (wolves.length === 0) {
      return werewolf
        ? { end: { winner: 'good', title: 'The Villagers win', reason: 'Every Werewolf is dead.' }, warnings: [] }
        : { end: { winner: 'good', title: `${cap(w.goodMany)} wins`, reason: `Every ${w.evilOne} is dead.` }, warnings: [] }
    }
    if (wolves.length >= others.length) {
      return {
        end: {
          winner: 'evil',
          title: werewolf ? 'The Werewolves win' : `${cap(w.evilMany)} wins`,
          reason: werewolf
            ? `${wolves.length} ${wolves.length > 1 ? 'Werewolves' : 'Werewolf'} and only ${others.length} other${others.length === 1 ? '' : 's'} alive: the village can't outvote them.`
            : `${wolves.length} of ${w.evilMany} and only ${others.length} other${others.length === 1 ? '' : 's'} alive: the town can't outvote them.`,
        },
        warnings: [],
      }
    }
    const warnings: string[] = []
    if (wolves.length === others.length - 1) warnings.push(werewolf ? 'One more villager death and the Werewolves win.' : `One more death in ${w.goodMany} and ${w.evilMany} wins.`)
    if (wolves.length === 1) warnings.push(werewolf ? 'Only one Werewolf left: lynch them and the village wins.' : `Only one ${w.evilOne} left: lynch them and ${w.goodMany} wins.`)
    return { end: null, warnings }
  }

  // Other games: only the plain cases.
  const evil = alive.filter((p) => playerAlignment(p, script) === 'evil')
  if (evil.length === 0) return { end: { winner: 'good', title: 'Good wins', reason: 'No evil players are left alive.' }, warnings: [] }
  if (evil.length === alive.length) return { end: { winner: 'evil', title: 'Evil wins', reason: 'Only evil players are left alive.' }, warnings: [] }
  return none
}

const ended = (b: BlockEnd): GameEnd => ({ winner: b.winner, title: b.winner === 'good' ? 'Good wins' : 'Evil wins', reason: b.reason })
