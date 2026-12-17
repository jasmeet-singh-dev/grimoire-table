import { Dices, Moon } from 'lucide-react'
import { createElement, useState } from 'react'
import { LEARNED_BALANCE } from '../../data/learnedBalance'
import { countVerdict, fairCount, setupCount } from '../../balance/count'
import { bagProblems, setupPlan, shownChoices } from '../../game/setup'
import { useGameStore } from '../../store/gameStore'
import type { Script } from '../../types'
import { ALIGNMENT_STYLE } from '../tokens/alignmentStyle'
import { roleIcon } from '../tokens/roleIcons'
import { RedHerringPicker } from './RedHerringPicker'
import { iconClasses, buttonClasses, cardClasses, fieldClasses, primaryButtonClasses } from '../ui'

/** Setup: pick the character tokens for the bag (with the right numbers), then deal them. */
export function BagPanel({ script }: { script: Script }) {
  const players = useGameStore((s) => s.players)
  const bag = useGameStore((s) => s.bag)
  const bagShown = useGameStore((s) => s.bagShown)
  const setBagCount = useGameStore((s) => s.setBagCount)
  const setBagShown = useGameStore((s) => s.setBagShown)
  const randomizeBag = useGameStore((s) => s.randomizeBag)
  const clearBag = useGameStore((s) => s.clearBag)
  const dealBag = useGameStore((s) => s.dealBag)
  const advancePhase = useGameStore((s) => s.advancePhase)
  const [dealt, setDealt] = useState(false)

  const labelOverrides = useGameStore((s) => s.labelOverrides)
  const plan = setupPlan(script, players.length, bag)
  // The blackjack-style count of the bag, against the fair count for this table.
  const bagCount = setupCount(script, bag, labelOverrides)
  const fair = fairCount(script, players.length, labelOverrides)
  const perPoint = LEARNED_BALANCE.find((m) => m.scriptId === script.id)?.meta.count?.perPoint
  const estimate = perPoint ? Math.round(Math.min(0.9, Math.max(0.1, 0.5 + (bagCount - fair) * perPoint)) * 100) : null
  const problems = bagProblems(script, players.length, bag, bagShown)
  const count = (id: string) => bag.filter((b) => b === id).length
  // Read the latest bag at click time, so quick repeated taps on + or − all count.
  const changeCount = (id: string, delta: number) => {
    const now = useGameStore.getState().bag.filter((b) => b === id).length
    setBagCount(id, now + delta)
  }
  const targetFor = (teamId: string) => plan.targets.find((t) => t.teamId.split('+').includes(teamId))

  function deal() {
    if (problems.length > 0 && !window.confirm(`The bag doesn't follow the setup:\n\n${problems.join('\n')}\n\nDeal anyway?`)) return
    if (players.some((p) => p.roleId) && !window.confirm('Dealing replaces every character already assigned. Continue?')) return
    dealBag()
    setDealt(true)
  }

  const everyone = players.every((p) => p.roleId !== null)
  const tellerIds = script.roles.filter((r) => r.nightInfo === 'any-demon').map((r) => r.id)
  const tellerInPlay = players.some((p) => tellerIds.includes(p.roleId ?? '') || tellerIds.includes(p.shownRoleId ?? ''))

  return (
    <section aria-labelledby="bag-title" className={cardClasses}>
      {everyone && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent bg-raised p-3">
          <p className="font-bold">Everyone has a character. The game starts at night.</p>
          <button type="button" onClick={advancePhase} className={primaryButtonClasses}>
            <Moon className={iconClasses} aria-hidden="true" /> Start the first night
          </button>
        </div>
      )}
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="bag-title" className="text-lg font-bold">Setup: the bag</h2>
        <span className={`text-sm font-bold ${bag.length === players.length ? 'text-accent' : 'text-fg-muted'}`}>
          {bag.length} / {players.length} tokens
        </span>
      </div>

      {tellerInPlay && <RedHerringPicker script={script} />}

      {plan.targets.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="How many of each team">
          {plan.targets.map((t) => {
            const ok = t.count >= t.min && t.count <= t.max
            return (
              <li
                key={t.teamId}
                className={`rounded-full border px-3 py-1 text-sm ${ok ? 'border-accent text-fg' : 'border-team-evil text-team-evil'}`}
              >
                <strong>{t.label}</strong> {t.count} / {t.min === t.max ? t.min : `${t.min}–${t.max}`}
                {ok && <span aria-label=", correct"> ✓</span>}
              </li>
            )
          })}
        </ul>
      )}
      {bag.length > 0 && (
        <p className="rounded-lg bg-sunken px-3 py-2 text-sm" aria-live="polite">
          <strong>Count {bagCount > 0 ? `+${bagCount}` : bagCount}</strong>
          <span className="text-fg-muted"> (fair is {fair > 0 ? `+${fair}` : fair} at {players.length} players)</span>
          {bag.length === players.length && (
            <>
              {' · '}
              {countVerdict(bagCount - fair)}
              {estimate !== null && <span className="text-fg-muted"> · ≈ {estimate}% good wins</span>}
            </>
          )}
        </p>
      )}
      {plan.notes.map((n) => (
        <p key={n} className="text-sm text-fg-muted">{n}</p>
      ))}

      {script.teams.map((team) => {
        const look = ALIGNMENT_STYLE[team.alignment]
        const roles = script.roles.filter((r) => r.teamId === team.id)
        const t = targetFor(team.id)
        return (
          <div key={team.id} className="space-y-1.5">
            <h3 className={`text-sm font-bold ${look.text}`}>
              <span aria-hidden="true">{look.symbol} </span>
              {team.label}
              {t && t.teamId === team.id && (
                <span className="font-normal text-fg-muted"> · {t.count} of {t.min === t.max ? t.min : `${t.min}–${t.max}`}</span>
              )}
            </h3>
            <ul className="flex flex-wrap gap-1.5">
              {roles.map((r) => {
                const n = count(r.id)
                const icon = createElement(roleIcon(r), { className: 'h-4 w-4 shrink-0', 'aria-hidden': true, strokeWidth: 1.75 })
                if (r.multiple) {
                  return (
                    <li key={r.id} className={`flex items-center gap-1 rounded-full border px-1 py-0.5 text-sm ${n ? 'border-accent' : 'border-line'}`}>
                      <button type="button" onClick={() => changeCount(r.id, -1)} disabled={n === 0} aria-label={`One less ${r.name}`} className="grid h-7 w-7 place-items-center rounded-full hover:bg-raised disabled:opacity-40">−</button>
                      {icon}
                      <span>{r.name} <strong>{n}</strong></span>
                      <button type="button" onClick={() => changeCount(r.id, 1)} aria-label={`One more ${r.name}`} className="grid h-7 w-7 place-items-center rounded-full hover:bg-raised">+</button>
                    </li>
                  )
                }
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      aria-pressed={n > 0}
                      onClick={() => setBagCount(r.id, n > 0 ? 0 : 1)}
                      className={`flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-sm ${
                        n > 0 ? 'border-accent bg-accent font-bold text-sunken' : 'border-line bg-raised hover:bg-token'
                      }`}
                    >
                      {icon}
                      {r.name}
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}

      {/* The Drunk (or Lunatic) draws a token from another team, which they believe. */}
      {[...new Set(bag)]
        .map((id) => script.roles.find((r) => r.id === id))
        .filter((r) => r?.seesAs)
        .map((r) => (
          <div key={r!.id} className="space-y-1 rounded-lg bg-sunken p-3">
            <label htmlFor={`shown-${r!.id}`} className="text-sm font-bold">
              The {r!.name} draws this token (and believes it):
            </label>
            <select
              id={`shown-${r!.id}`}
              value={bagShown[r!.id] ?? ''}
              onChange={(e) => setBagShown(r!.id, e.target.value || null)}
              className={`${fieldClasses} min-h-10 w-full`}
            >
              <option value="">Choose a token not in play…</option>
              {shownChoices(script, r!.id, bag).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        ))}

      {problems.length > 0 && bag.length > 0 && (
        <ul className="space-y-0.5 text-sm text-team-evil" aria-label="Problems with the bag">
          {problems.map((p) => <li key={p}>⚠ {p}</li>)}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => { randomizeBag(); setDealt(false) }} className={buttonClasses}>
          <Dices className={iconClasses} aria-hidden="true" /> Random bag
        </button>
        <button type="button" onClick={() => { clearBag(); setDealt(false) }} disabled={bag.length === 0} className={buttonClasses}>
          Empty
        </button>
        <button type="button" onClick={deal} disabled={bag.length !== players.length} className={primaryButtonClasses}>
          Deal to seats
        </button>
      </div>
      <p className="text-sm text-fg-muted">
        <strong className="text-fg">Real tokens?</strong> Put these tokens in your bag and let everyone draw. Then tap
        each seat and choose what they drew. A Drunk gets the token you picked above automatically.{' '}
        <strong className="text-fg">Deal to seats</strong> instead draws for them here.
      </p>
      {dealt && (
        <p role="status" className="text-sm text-accent">
          Dealt. Open each seat and press "Show to player" to show them their token.
        </p>
      )}
    </section>
  )
}
