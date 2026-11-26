import { useCallback, useEffect, useState } from 'react'
import { bluffLabel, everyoneAssigned, rankedBluffs } from '../../game/bluffs'
import { isClocktower } from '../../game/setup'
import { displayName } from '../../game/players'
import { useGameStore } from '../../store/gameStore'
import type { Role, Script } from '../../types'
import { TokenReveal } from '../tokens/TokenReveal'
import { buttonClasses, cardClasses, fieldClasses, primaryButtonClasses } from '../ui'
import { BLUFF_EXAMPLES } from '../../data/clocktower'

/** Three good characters not in play, for the Demon to pretend to be. */
export function BluffsPanel({ script }: { script: Script }) {
  const players = useGameStore((s) => s.players)
  const bluffs = useGameStore((s) => s.demonBluffs)
  const setDemonBluff = useGameStore((s) => s.setDemonBluff)
  const suggestDemonBluffs = useGameStore((s) => s.suggestDemonBluffs)
  const replaceDemonBluff = useGameStore((s) => s.replaceDemonBluff)
  const [showing, setShowing] = useState(false)
  const closeReveal = useCallback(() => setShowing(false), [])

  const ready = everyoneAssigned(players)
  const assigned = players.filter((p) => p.roleId !== null).length

  // Worked out automatically the moment the last seat gets a character
  // (only if no bluffs were picked yet, so it never overwrites your choice).
  useEffect(() => {
    if (ready && useGameStore.getState().demonBluffs.every((b) => b === null)) suggestDemonBluffs()
  }, [ready, suggestDemonBluffs])

  if (!isClocktower(script)) return null

  // Strongest first; the order is stable for the same table (no random reshuffle on render).
  const candidates = rankedBluffs(script, players, () => 0.5)
  const roleOf = (id: string | null) => script.roles.find((r) => r.id === id)
  const holderOf = (id: string) => players.find((p) => p.roleId === id)
  const demons = players.filter((p) => roleOf(p.roleId)?.teamId === 'demons')
  const chosen = bluffs.map(roleOf).filter((r): r is Role => r !== undefined)

  return (
    <section aria-labelledby="bluffs-title" className={cardClasses}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="bluffs-title" className="text-lg font-bold">Demon bluffs</h2>
        {demons.length > 0 && (
          <span className="truncate text-sm text-fg-muted">
            For {demons.map((d) => displayName(players, d.id)).join(', ')}
          </span>
        )}
      </div>

      {!ready ? (
        <p className="text-sm text-fg-muted">
          Give every seat a character first ({assigned} of {players.length} done). The bluffs are then picked
          automatically from the good characters nobody has.
        </p>
      ) : (
        <>
          <ol className="space-y-2">
            {bluffs.map((id, slot) => {
              const role = roleOf(id)
              const holder = id ? holderOf(id) : undefined
              const usedTwice = id !== null && bluffs.indexOf(id) !== slot
              return (
                <li key={slot} className="space-y-1">
                  <label htmlFor={`bluff-${slot}`} className="sr-only">Bluff {slot + 1}</label>
                  <select
                    id={`bluff-${slot}`}
                    value={id ?? ''}
                    onChange={(e) => setDemonBluff(slot, e.target.value || null)}
                    className={`${fieldClasses} min-h-10 w-full`}
                  >
                    <option value="">Bluff {slot + 1}: none</option>
                    {role && !candidates.includes(role) && <option value={role.id}>{role.name} (in play)</option>}
                    {candidates.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} · {bluffLabel(r)}{r.teamId === 'outsiders' ? ' · Outsider' : ''}
                      </option>
                    ))}
                  </select>
                  {(holder || usedTwice) && (
                    <p className="flex flex-wrap items-center gap-2 text-sm text-team-evil">
                      ⚠ {holder ? `Now in play: ${displayName(players, holder.id)} has the ${role?.name}.` : 'Picked twice.'}
                      <button
                        type="button"
                        onClick={() => replaceDemonBluff(slot)}
                        className="rounded-md border border-team-evil px-2 py-0.5 font-bold hover:bg-team-evil/10"
                      >
                        Replace
                      </button>
                    </p>
                  )}
                </li>
              )
            })}
          </ol>
          {players.some((p) => p.shownRoleId) && (
            <p className="text-sm text-fg-muted">
              Kept out of the bluffs because a player was shown it:{' '}
              {players
                .filter((p) => p.shownRoleId)
                .map((p) => script.roles.find((r) => r.id === p.shownRoleId)?.name)
                .join(', ')}
              .
            </p>
          )}
          <p className="text-xs text-fg-muted">
            Strong bluffs are hard to disprove: characters with no information to check{BLUFF_EXAMPLES.strong && `, like ${BLUFF_EXAMPLES.strong}`}.
            Weak ones{BLUFF_EXAMPLES.weak && ` (${BLUFF_EXAMPLES.weak})`} can be caught out by what the town knows.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => suggestDemonBluffs()} className={buttonClasses}>
              ★ Strongest
            </button>
            <button type="button" onClick={() => suggestDemonBluffs(undefined, true)} className={buttonClasses}>
              ↻ Different bluffs
            </button>
            <button
              type="button"
              onClick={() => setShowing(true)}
              disabled={chosen.length === 0}
              className={primaryButtonClasses}
            >
              Show to the Demon
            </button>
          </div>
        </>
      )}

      {showing && (
        <TokenReveal
          title="These characters are not in play"
          roles={chosen.map((role) => ({ role, alignment: 'good' as const }))}
          onClose={closeReveal}
        />
      )}
    </section>
  )
}
