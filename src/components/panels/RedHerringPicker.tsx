import { Shuffle } from 'lucide-react'
import { playerAlignment } from '../../game/alignment'
import { displayName } from '../../game/players'
import { useGameStore } from '../../store/gameStore'
import type { Script } from '../../types'
import { iconClasses, buttonClasses, fieldClasses } from '../ui'

/** Choose the red herring: a good player who registers as the Demon to the character that looks for one. */
export function RedHerringPicker({ script, compact = false }: { script: Script; compact?: boolean }) {
  const players = useGameStore((s) => s.players)
  const redHerringId = useGameStore((s) => s.redHerringId)
  const setRedHerring = useGameStore((s) => s.setRedHerring)
  const randomRedHerring = useGameStore((s) => s.randomRedHerring)
  const good = players.filter((p) => p.roleId && playerAlignment(p, script) !== 'evil')
  const current = players.find((p) => p.id === redHerringId)
  // The character that learns if a player is the Demon (its red herring is chosen here).
  const seeker = script.roles.find((r) => r.nightInfo === 'any-demon')?.name ?? 'Demon finder'

  return (
    <div className={`space-y-1 rounded-lg border ${current ? 'border-line' : 'border-accent'} p-2 text-sm`}>
      {!compact && (
        <p className="font-bold">
          {seeker} in play: {current ? 'red herring' : 'choose the red herring'}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`red-herring-${compact ? 'night' : 'setup'}`} className={compact ? 'font-bold' : 'sr-only'}>
          Red herring
        </label>
        <select
          id={`red-herring-${compact ? 'night' : 'setup'}`}
          value={current ? current.id : ''}
          onChange={(e) => setRedHerring(e.target.value || null)}
          className={`${fieldClasses} min-h-9`}
        >
          <option value="">Nobody yet…</option>
          {good.map((p) => (
            <option key={p.id} value={p.id}>
              {displayName(players, p.id)} ({script.roles.find((r) => r.id === p.roleId)?.name})
            </option>
          ))}
        </select>
        <button type="button" onClick={() => randomRedHerring()} disabled={good.length === 0} className={`${buttonClasses} text-sm`}>
          <Shuffle className={iconClasses} aria-hidden="true" /> Random
        </button>
      </div>
      {!compact && (
        <p className="text-xs text-fg-muted">
          A good player who registers as the Demon to the {seeker}. Pick before the first night.
        </p>
      )}
    </div>
  )
}
