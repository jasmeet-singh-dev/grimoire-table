import type { Phase } from './phase'
import { phaseLabel } from './phase'
import { countedVoters, onTheBlock, votesNeeded, type Nomination } from './voting'
import type { Player, Script } from '../types'
import { playerAlignment } from './alignment'

// What everyone at the table may know, and nothing else: the game server sends this to the
// players' phones. No character, alignment, reminder token or night pick is in it, until the
// Storyteller says who has won: then everyone may see who was who (`ending`).

export interface PublicSeat {
  seat: number
  name: string
  dead: boolean
  ghostVote: boolean // a dead player who still has their vote
}

export interface PublicNomination {
  nominator: string
  nominee: string
  votes: number
}

export interface PublicState {
  scriptName: string
  phase: string // "Setup", "Night 3", "Day 2"
  isNight: boolean
  alive: number
  votesNeeded: number
  seats: PublicSeat[]
  nominations: PublicNomination[] // today's
  onTheBlock: string | null // who would be executed now
  executedToday: string | null
  characters: { name: string; team: string; ability?: string }[] // the script sheet
  /** Once the Storyteller has said who won: the result, and who was who. */
  ending: Ending | null
}

export interface Ending {
  winner: 'good' | 'evil'
  title: string // "The Werewolves win!"
  seats: { seat: number; name: string; character: string; side: 'good' | 'evil' | 'other' }[]
}

/** "The Werewolves win!" when one team is that side, else "Good wins!" / "Evil wins!". */
function winTitle(script: Script, winner: 'good' | 'evil'): string {
  const teams = script.teams.filter((t) => t.alignment === winner)
  if (teams.length !== 1) return winner === 'good' ? 'Good wins!' : 'Evil wins!'
  const label = teams[0].label
  return `The ${label} ${/s$/i.test(label) ? 'win' : 'wins'}!` // (the Werewolves win, the Town wins)
}

export function publicState(input: {
  script: Script
  players: Player[]
  phase: Phase
  nominations: Nomination[]
  executions: { day: number; playerId: string | null }[]
  winner?: 'good' | 'evil' | null
}): PublicState {
  const { script, players, phase } = input
  const name = (id: string | null | undefined) => {
    const i = players.findIndex((p) => p.id === id)
    return i < 0 ? '' : players[i].name || `Player ${i + 1}`
  }
  const day = phase.kind === 'day' ? phase.number : null
  const today = day === null ? [] : input.nominations.filter((n) => n.day === day)
  const voting = script.voting ?? 'threshold'
  const needed = votesNeeded(players, voting)
  const block = day === null ? null : onTheBlock(today.map((n) => ({ ...n, voterIds: countedVoters(n, players, script).counted })), needed)
  const executed = day === null ? undefined : input.executions.find((e) => e.day === day)
  const teamLabel = (id: string) => script.teams.find((t) => t.id === id)?.label ?? id
  return {
    scriptName: script.name,
    phase: phaseLabel(phase),
    isNight: phase.kind === 'night',
    alive: players.filter((p) => !p.dead).length,
    votesNeeded: needed,
    seats: players.map((p, i) => ({ seat: i + 1, name: p.name || `Player ${i + 1}`, dead: p.dead, ghostVote: p.dead && !!script.ghostVotes && !p.ghostVoteUsed })),
    nominations: today.map((n) => ({ nominator: name(n.nominatorId), nominee: name(n.nomineeId), votes: countedVoters(n, players, script).counted.length })),
    onTheBlock: block?.nomineeId ? name(block.nomineeId) : null,
    executedToday: executed ? (executed.playerId ? name(executed.playerId) : 'nobody') : null,
    characters: script.roles.map((r) => ({ name: r.name, team: teamLabel(r.teamId), ...(r.ability && { ability: r.ability }) })),
    ending: input.winner
      ? {
          winner: input.winner,
          title: winTitle(script, input.winner),
          seats: players.map((p, i) => ({
            seat: i + 1,
            name: p.name || `Player ${i + 1}`,
            character: script.roles.find((r) => r.id === p.roleId)?.name ?? '',
            side: playerAlignment(p, script) ?? 'other',
          })),
        }
      : null,
  }
}
