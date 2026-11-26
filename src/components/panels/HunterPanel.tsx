import { useState } from 'react'
import { displayName } from '../../game/players'
import { findScript, useGameStore } from '../../store/gameStore'
import { buttonClasses, fieldClasses, primaryButtonClasses } from '../ui'

/** A Hunter has died: ask who they shoot (cards: "When killed, the hunter gets to retaliate"). */
export function HunterPanel() {
  const players = useGameStore((s) => s.players)
  const hunterShots = useGameStore((s) => s.hunterShots)
  const roles = useGameStore((s) => findScript(s, s.scriptId).roles)
  const hunterShoots = useGameStore((s) => s.hunterShoots)
  const [choice, setChoice] = useState<Record<string, string>>({})

  const waiting = players.filter(
    (p) => p.dead && roles.find((r) => r.id === p.roleId)?.onDeath === 'shoot' && !(p.id in hunterShots),
  )
  if (waiting.length === 0) return null

  return (
    <>
      {waiting.map((hunter) => {
        const role = roles.find((r) => r.id === hunter.roleId)!
        const targets = players.filter((p) => !p.dead && p.id !== hunter.id)
        const picked = targets.some((p) => p.id === choice[hunter.id]) ? choice[hunter.id] : ''
        return (
          <section
            key={hunter.id}
            role="alert"
            aria-labelledby={`hunter-${hunter.id}`}
            className="space-y-3 rounded-xl border-2 border-accent bg-panel p-4"
          >
            <h2 id={`hunter-${hunter.id}`} className="text-lg font-bold text-accent">
              🏹 The {role.name} died: {displayName(players, hunter.id)} retaliates
            </h2>
            <p className="text-sm text-fg-muted">They choose one other player to kill. Ask them now.</p>
            <div className="flex flex-wrap gap-2">
              <label htmlFor={`hunter-target-${hunter.id}`} className="sr-only">Who the {role.name} shoots</label>
              <select
                id={`hunter-target-${hunter.id}`}
                value={picked}
                onChange={(e) => setChoice((c) => ({ ...c, [hunter.id]: e.target.value }))}
                className={`${fieldClasses} min-h-10 flex-1`}
              >
                <option value="">Who do they shoot…</option>
                {targets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {displayName(players, p.id)} (seat {players.indexOf(p) + 1})
                  </option>
                ))}
              </select>
              <button type="button" disabled={!picked} onClick={() => hunterShoots(hunter.id, picked)} className={primaryButtonClasses}>
                Shoot
              </button>
              <button type="button" onClick={() => hunterShoots(hunter.id, null)} className={buttonClasses}>
                Nobody
              </button>
            </div>
          </section>
        )
      })}
    </>
  )
}
