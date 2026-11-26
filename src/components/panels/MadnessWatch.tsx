import { displayName } from '../../game/players'
import { madnessToWatch } from '../../game/madness'
import { useGameStore } from '../../store/gameStore'
import type { Script } from '../../types'

/** By day: who must be "mad" about what, so the Storyteller can watch what they say. */
export function MadnessWatch({ script }: { script: Script }) {
  const players = useGameStore((s) => s.players)
  const nightLog = useGameStore((s) => s.nightLog)
  const mad = madnessToWatch(script, players, nightLog)
  if (mad.length === 0) return null
  return (
    <div role="note" className="space-y-1 rounded-md border border-accent p-2 text-sm">
      <p className="font-bold text-accent">Madness to watch</p>
      <ul className="space-y-1">
        {mad.map((m) => (
          <li key={`${m.playerId}-${m.source}`}>
            <strong>{displayName(players, m.playerId)}</strong> (mad, {m.source}): {m.about}
          </li>
        ))}
      </ul>
    </div>
  )
}
