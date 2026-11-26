import { displayName } from '../../game/players'
import { lynches } from '../../game/voting'
import { findScript, useGameStore } from '../../store/gameStore'
import { cardClasses } from '../ui'

/** A short record of earlier days: who was nominated and who was executed. */
export function GameLog({ beforeDay }: { beforeDay: number }) {
  const players = useGameStore((s) => s.players)
  const nominations = useGameStore((s) => s.nominations)
  const executions = useGameStore((s) => s.executions)
  // Werewolf lynches; storyteller scripts execute.
  const word = useGameStore((s) => (lynches(findScript(s, s.scriptId).voting) ? 'lynched' : 'executed'))

  const days = [...new Set([...nominations.map((n) => n.day), ...executions.map((e) => e.day)])]
    .filter((d) => d < beforeDay)
    .sort((a, b) => b - a)
  if (days.length === 0) return null
  const name = (id: string) => displayName(players, id)

  return (
    <section aria-labelledby="log-title" className={cardClasses}>
      <h2 id="log-title" className="text-lg font-bold">Earlier days</h2>
      <ul className="space-y-2 text-sm">
        {days.map((day) => {
          const execution = executions.find((e) => e.day === day)
          return (
            <li key={day}>
              <p className="font-bold">
                Day {day}:{' '}
                {execution === undefined
                  ? `nobody ${word} yet`
                  : execution.playerId
                    ? `☠ ${name(execution.playerId)} ${word}`
                    : `nobody ${word}`}
              </p>
              <ul className="text-fg-muted">
                {nominations
                  .filter((n) => n.day === day)
                  .map((n) => (
                    <li key={n.id}>
                      {name(n.nominatorId)} → {name(n.nomineeId)} ({n.voterIds.length} votes)
                    </li>
                  ))}
              </ul>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
