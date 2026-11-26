import { tonightVictims } from '../game/nightOutcome'
import { useGameStore } from '../store/gameStore'
import type { Script } from '../types'

/** What today and tonight add up to: who was executed, and who the killers picked. */
export function useNightContext(script: Script, night: number) {
  const players = useGameStore((s) => s.players)
  const nightLog = useGameStore((s) => s.nightLog)
  const executions = useGameStore((s) => s.executions)
  const deaths = useGameStore((s) => s.deaths)
  const executedToday = executions.find((e) => e.day === night - 1)?.playerId ?? null
  const diedToday = deaths.filter((d) => d.phase.kind === 'day' && d.phase.number === night - 1).map((d) => d.playerId)
  const victims = tonightVictims(script, players, nightLog, night)
  const killedAt = new Map<string, number>()
  for (const v of victims) {
    if (v.survives) continue
    const killer = script.roles.find((r) => r.id === v.killerId)
    killedAt.set(v.playerId, (night === 1 ? killer?.firstNight : killer?.otherNight) ?? 0)
  }
  return { executedToday, diedToday, victims, killedAt }
}

