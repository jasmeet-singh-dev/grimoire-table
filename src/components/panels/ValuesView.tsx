import { createElement, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { importLabResults, removeLabModel, simModelFor } from '../../balance/labModels'
import { createPortal } from 'react-dom'
import { describeOffset, type CharacterValue } from '../../balance/characterValue'
import { useLearning } from '../../hooks/useLearning'
import { rateCharacter, ratingKey, RATING_LABELS, RATINGS, type Rating } from '../../store/ratings'
import type { Script } from '../../types'
import { ALIGNMENT_STYLE } from '../tokens/alignmentStyle'
import { roleIcon } from '../tokens/roleIcons'
import { buttonClasses, primaryButtonClasses } from '../ui'

const fmt = (n: number) => `${n > 0 ? '+' : ''}${n}`

/** Every character's value on this script, where it comes from, and your ratings. */
export function ValuesView({ script, onClose }: { script: Script; onClose: () => void }) {
  const { personal, fun } = useLearning(script)
  const close = useRef<HTMLButtonElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState('')
  const source = simModelFor(script.id)

  async function loadResults(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > 5_000_000) return setMessage('That file is too big to be lab results.')
    const result = importLabResults(await file.text())
    if (!result.ok) return setMessage(result.error)
    setMessage(
      `Loaded the lab's model for ${result.scriptName}. Reopen this screen to see the new values; the advisor uses it from now on.` +
        (result.outdated ? ' This file was made with an older lab engine: run the lab again for better results.' : ''),
    )
  }
  useEffect(() => {
    close.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const { evidence } = personal
  const teams = script.teams.filter((t) => personal.values.some((v) => v.role.teamId === t.id))
  const biggest = Math.max(5, ...personal.values.map((v) => Math.abs(v.strength)))

  return createPortal(
    <div role="dialog" aria-modal="true" aria-labelledby="values-title" className="fixed inset-0 z-[60] overflow-y-auto bg-page/98 p-4 sm:p-8">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="values-title" className="text-2xl font-bold">Character values</h2>
            <p className="text-fg-muted">{script.name}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href="./lab.html" target="_blank" rel="noreferrer" className={`${buttonClasses} inline-flex items-center`}>Open the simulation lab ↗</a>
            <input ref={fileInput} type="file" accept=".json,application/json" onChange={loadResults} className="hidden" aria-hidden="true" tabIndex={-1} />
            <button type="button" onClick={() => fileInput.current?.click()} className={buttonClasses}>Load lab results…</button>
            <button ref={close} type="button" onClick={onClose} className={primaryButtonClasses}>Close</button>
          </div>
        </div>
        {message && <p role="status" className="text-sm">{message}</p>}
        <p className="text-sm text-fg-muted">
          Starting model:{' '}
          {source?.from === 'lab' ? (
            <>
              from your simulation lab ({source.model.meta.games.toLocaleString()} games).{' '}
              <button type="button" className="underline" onClick={() => { removeLabModel(script.id); setMessage('Back to the built-in model. Reopen this screen to see it.') }}>
                Use the built-in one instead
              </button>
            </>
          ) : source ? 'the built-in simulator model.' : 'none for this script yet, so values start from the count (+1 / 0 / −1).'}
        </p>

        <div className="space-y-2 rounded-xl border border-line bg-panel p-4 text-sm">
          <p>
            <strong>Value</strong> is how much a character helps its own side, in points of win chance at an even
            table (+5 means its side wins about 5% more often with it in play). It starts from the simulator (where it
            knows the script) and the count value, then moves with <strong>your ratings</strong> below and{' '}
            <strong>your finished games</strong>. The more evidence, the surer it gets. The setup advisor uses these
            values as soon as you have rated a character or played a game.
          </p>
          <p className="text-fg-muted">
            Learning from: {evidence.ratings} rating{evidence.ratings === 1 ? '' : 's'} · {evidence.games} game
            {evidence.games === 1 ? '' : 's'} on this script ({evidence.felt} with "how it felt") · {fun.rated} rated game
            {fun.rated === 1 ? '' : 's'} overall for fun. {describeOffset(personal.offset, evidence.games)}
          </p>
        </div>

        {teams.map((team) => (
          <section key={team.id} aria-labelledby={`values-${team.id}`} className="space-y-2">
            <h3 id={`values-${team.id}`} className={`text-lg font-bold ${ALIGNMENT_STYLE[team.alignment].text}`}>{team.label}</h3>
            <ul className="space-y-2">
              {personal.values
                .filter((v) => v.role.teamId === team.id)
                .map((v) => (
                  <ValueRow key={v.role.id} v={v} biggest={biggest} fun={fun.bonus.get(ratingKey(v.role.id, v.role.teamId))} />
                ))}
            </ul>
          </section>
        ))}
      </div>
    </div>,
    document.body,
  )
}

function ValueRow({ v, biggest, fun }: { v: CharacterValue; biggest: number; fun?: { stars: number; games: number } }) {
  const s = v.sources
  const width = `${Math.min(100, (Math.abs(v.strength) / biggest) * 50)}%`
  const based = [
    s.simulated !== undefined && `simulator ${fmt(Math.round(s.simulated * 25 * 10) / 10)} pts for good`,
    `count ${fmt(s.label)} (${s.labelFrom})`,
    s.rating !== undefined && `you: ${RATING_LABELS[s.rating]}`,
    s.games > 0 && `${s.games} game${s.games === 1 ? '' : 's'}, its side won ${s.sideWon}`,
  ].filter(Boolean)

  return (
    <li className="grid gap-2 rounded-xl border border-line bg-panel p-3 md:grid-cols-[12rem_1fr_auto] md:items-center">
      <div>
        <p className="flex items-center gap-2 font-bold">
          {createElement(roleIcon(v.role), { className: 'h-4 w-4', 'aria-hidden': true })}
          {v.role.name}
        </p>
        <p className="text-xs text-fg-muted">
          {v.confidence === 'high' ? 'Sure' : v.confidence === 'medium' ? 'Fairly sure' : 'Unsure'} · {based.join(' · ')}
        </p>
        {fun && fun.games > 0 && (
          <p className="text-xs text-fg-muted">
            Fun: {fmt(Math.round(fun.stars * 10) / 10)} ★ vs your average ({fun.games} rated game{fun.games === 1 ? '' : 's'})
          </p>
        )}
      </div>

      {/* A bar from the middle: right helps its side, left hurts it. */}
      {v.alwaysInPlay && s.rating === undefined ? (
        <p className="text-sm text-fg-muted">
          In every game, so there is nothing to compare it with. Rate it to say how strong your {v.role.name} players are: that shifts every setup.
        </p>
      ) : (
      <div className="flex items-center gap-3">
        <div className="relative h-3 flex-1 rounded-full bg-sunken" aria-hidden="true">
          <div className="absolute inset-y-0 left-1/2 w-px bg-line" />
          <div
            className={`absolute inset-y-0 rounded-full ${v.strength >= 0 ? 'left-1/2 bg-accent' : 'right-1/2 bg-team-evil'}`}
            style={{ width }}
          />
        </div>
        <span className="w-20 text-right font-mono text-sm">{fmt(v.strength)} pts</span>
      </div>
      )}

      <div role="group" aria-label={`Your rating of the ${v.role.name}`} className="flex flex-wrap gap-1">
        {RATINGS.map((r: Rating) => (
          <button
            key={r}
            type="button"
            aria-pressed={s.rating === r}
            onClick={() => rateCharacter(v.role.id, v.role.teamId, s.rating === r ? null : r)}
            title={`${RATING_LABELS[r]} for its side (click again to clear)`}
            className={`min-h-9 rounded-md border px-2 text-xs font-bold ${
              s.rating === r ? 'border-accent bg-accent text-sunken' : 'border-line hover:bg-raised'
            }`}
          >
            {RATING_LABELS[r]}
          </button>
        ))}
      </div>
    </li>
  )
}
