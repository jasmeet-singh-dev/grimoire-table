import { useState } from 'react'
import { isWerewolfStyle } from '../../game/setup'
import { displayName } from '../../game/players'
import { findScript, useGameStore } from '../../store/gameStore'
import { buttonClasses, cardClasses, fieldClasses, primaryButtonClasses } from '../ui'

/**
 * Werewolf option: the village elects a Mayor (a title, not a card). Their vote counts
 * twice; when they die, they choose who takes over. Shown only when the option is on.
 */
export function MayorPanel() {
  const script = useGameStore((s) => findScript(s, s.scriptId))
  const on = useGameStore((s) => s.mayorRule)
  const mayorId = useGameStore((s) => s.mayorId)
  const players = useGameStore((s) => s.players)
  const phase = useGameStore((s) => s.phase)
  const setMayor = useGameStore((s) => s.setMayor)
  const [choice, setChoice] = useState('')
  const [changing, setChanging] = useState(false)
  if (!on || !isWerewolfStyle(script) || phase.kind === 'setup') return null

  const name = (id: string) => displayName(players, id)
  const mayor = players.find((p) => p.id === mayorId)
  const living = players.filter((p) => !p.dead && p.id !== mayorId)
  const picked = living.some((p) => p.id === choice) ? choice : ''
  const pick = (label: string) => (
    <div className="flex flex-wrap gap-2">
      <label htmlFor="mayor-choice" className="sr-only">{label}</label>
      <select id="mayor-choice" value={picked} onChange={(e) => setChoice(e.target.value)} className={`${fieldClasses} min-h-10 flex-1`}>
        <option value="">{label}</option>
        {living.map((p) => (
          <option key={p.id} value={p.id}>
            {name(p.id)} (seat {players.indexOf(p) + 1})
          </option>
        ))}
      </select>
      <button
        type="button"
        disabled={!picked}
        onClick={() => {
          setMayor(picked)
          setChoice('')
          setChanging(false)
        }}
        className={primaryButtonClasses}
      >
        {mayor?.dead ? 'Pass it on' : 'Elect'}
      </button>
    </div>
  )

  // The Mayor died: they choose who takes over (or nobody).
  if (mayor?.dead) {
    return (
      <section role="alert" aria-labelledby="mayor-title" className="space-y-3 rounded-xl border-2 border-accent bg-panel p-4">
        <h2 id="mayor-title" className="text-lg font-bold text-accent">🎖 The Mayor died: {name(mayor.id)} chooses who takes over</h2>
        <p className="text-sm text-fg-muted">Ask them now. The new Mayor's vote counts twice from today.</p>
        {pick('Who becomes Mayor…')}
        <button type="button" onClick={() => setMayor(null)} className={buttonClasses}>
          Nobody: no more Mayor
        </button>
      </section>
    )
  }

  return (
    <section aria-labelledby="mayor-title" className={`${cardClasses} space-y-2`}>
      <h2 id="mayor-title" className="text-lg font-bold">🎖 Mayor</h2>
      {mayor ? (
        <>
          <p>
            <strong>{name(mayor.id)}</strong> is the Mayor: their vote counts twice. If they die, they choose who takes over.
          </p>
          {changing ? (
            pick('New Mayor…')
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setChanging(true)} className={buttonClasses}>
                Change Mayor
              </button>
              <button type="button" onClick={() => setMayor(null)} className={buttonClasses}>
                No Mayor
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          <p className="text-sm text-fg-muted">
            The village elects a Mayor, usually on the first day before any nomination: anyone may stand, and the one with the most hands wins.
            The Mayor's vote counts twice, and when they die they choose who takes over.
          </p>
          {pick('Who was elected…')}
        </>
      )}
    </section>
  )
}
