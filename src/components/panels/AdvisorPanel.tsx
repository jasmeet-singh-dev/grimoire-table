import { Sparkles } from 'lucide-react'
import { createElement, useCallback, useState, useSyncExternalStore } from 'react'
import { useLearning } from '../../hooks/useLearning'
import { ValuesView } from './ValuesView'
import { LEARNED_BALANCE } from '../../data/learnedBalance'
import { countVerdict } from '../../balance/count'
import { adviseSetups, STYLE_LABELS, type SetupStyle, type SetupSuggestion } from '../../balance/setupAdvisor'
import { hasTraits, type Trait } from '../../data/characterTraits'
import { cachedGuide, guidesVersion, subscribeGuides } from '../../data/clocktower'
import { useGameStore } from '../../store/gameStore'
import type { Role, Script } from '../../types'
import { ALIGNMENT_STYLE } from '../tokens/alignmentStyle'
import { roleIcon } from '../tokens/roleIcons'
import { iconClasses, buttonClasses, cardClasses, fieldClasses, primaryButtonClasses } from '../ui'

const STYLE_HELP: Record<SetupStyle, string> = {
  balanced: 'Fair for both sides, with information, misinformation and a bit of drama.',
  beginner: 'Fair and simple: few tricky characters, easy to run and to play.',
  chaotic: 'Lots of misinformation: nobody can trust anything. For experienced players.',
  good: 'Gives the town an edge, e.g. for new players against strong evil players.',
  evil: 'Gives evil an edge, e.g. when the town is very experienced.',
}

const TAG_WORDS: Record<Trait, string> = {
  'info-first': 'information on the first night',
  'info-ongoing': 'information on other nights',
  'info-death': 'information when they die',
  protect: 'protection',
  'day-action': 'acts in public by day',
  misinfo: 'misinformation',
  twist: 'a twist',
  social: 'table talk',
  complex: 'tricky to run',
}
const guideTags = (role: Role): Trait[] => cachedGuide(role.name)?.tags?.map((t) => t.tag) ?? []

/** Suggests interesting, balanced setups instead of a blind random draw. */
export function AdvisorPanel({ script }: { script: Script }) {
  const players = useGameStore((s) => s.players.length)
  const bag = useGameStore((s) => s.bag)
  const setBag = useGameStore((s) => s.setBag)
  const labelOverrides = useGameStore((s) => s.labelOverrides)
  const hasModel = LEARNED_BALANCE.some((m) => m.scriptId === script.id)
  const [style, setStyle] = useState<SetupStyle>('balanced')
  const [keepBag, setKeepBag] = useState(false)
  const [suggestions, setSuggestions] = useState<SetupSuggestion[] | null>(null)
  const [chosen, setChosen] = useState<number | null>(null)
  const { personal, fun } = useLearning(script)
  const [showValues, setShowValues] = useState(false)
  const closeValues = useCallback(() => setShowValues(false), [])
  const learned = personal.evidence.games + personal.evidence.ratings + fun.rated

  useSyncExternalStore(subscribeGuides, guidesVersion) // the list below follows guides as they load
  const fromGuides = script.roles.filter((r) => !hasTraits(r.id)).flatMap((role) => {
    const tags = cachedGuide(role.name)?.tags
    return tags?.length ? [{ role, tags }] : []
  })

  const keepFrom = (on: boolean) => (on ? [...new Set(bag)].filter((id) => !script.roles.find((r) => r.id === id)?.multiple) : [])
  const keep = keepFrom(keepBag)

  function suggest(nextStyle = style, nextKeep = keep) {
    setSuggestions(adviseSetups(script, players, nextStyle, { keep: nextKeep, labels: labelOverrides, personal, fun, guideTags }))
    setChosen(null)
  }

  // Changing the style (or the keep option) while suggestions are showing makes new ones
  // straight away, so what you see always matches the chosen style.
  function changeStyle(next: SetupStyle) {
    setStyle(next)
    if (suggestions) suggest(next, keep)
  }
  function changeKeep(on: boolean) {
    setKeepBag(on)
    if (suggestions) suggest(style, keepFrom(on))
  }

  function use(i: number, s: SetupSuggestion) {
    if (bag.length > 0 && !window.confirm('Replace the tokens in the bag with this setup?')) return
    setBag(s.bag, s.shown)
    setChosen(i)
  }

  return (
    <section aria-labelledby="advisor-title" className={cardClasses}>
      <h2 id="advisor-title" className="text-lg font-bold">
        <Sparkles className={`${iconClasses} text-accent`} aria-hidden="true" /> Setup advisor
      </h2>
      <p className="text-sm text-fg-muted">
        Suggests setups for {players} players that make a good game, not just a random draw.
      </p>
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-fg-muted">
          {learned > 0
            ? `Learning from your table: ${personal.evidence.ratings} character rating${personal.evidence.ratings === 1 ? '' : 's'}, ${personal.evidence.games} game${personal.evidence.games === 1 ? '' : 's'} here, ${fun.rated} rated game${fun.rated === 1 ? '' : 's'}.`
            : 'Rate characters and finished games to teach it what your table likes.'}
        </span>
        <button type="button" onClick={() => setShowValues(true)} className="font-bold text-accent underline">
          Character values & ratings
        </button>
      </p>
      {showValues && <ValuesView script={script} onClose={closeValues} />}

      <div className="space-y-1">
        <label htmlFor="advisor-style" className="text-sm font-bold">Style</label>
        <select
          id="advisor-style"
          value={style}
          onChange={(e) => changeStyle(e.target.value as SetupStyle)}
          className={`${fieldClasses} min-h-10 w-full`}
        >
          {(Object.keys(STYLE_LABELS) as SetupStyle[]).map((s) => (
            <option key={s} value={s}>{STYLE_LABELS[s]}</option>
          ))}
        </select>
        <p className="text-xs text-fg-muted">{STYLE_HELP[style]}</p>
        {hasModel && (
          <p className="text-xs text-fg-muted">
            "Good wins ~%" comes from the trained model and simulated games. The quick count (+1 / 0 / −1 per
            character, like card counting) is a rougher, at-a-glance signal, so the two can differ a little.
          </p>
        )}
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={keepBag}
          onChange={(e) => changeKeep(e.target.checked)}
          disabled={bag.length === 0}
          className="h-4 w-4 accent-accent"
        />
        Keep the characters already in the bag{bag.length === 0 ? ' (the bag is empty)' : ''}
      </label>

      {fromGuides.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-bold">
            {fromGuides.length} character{fromGuides.length === 1 ? '' : 's'} judged from their How to Run
          </summary>
          <p className="text-xs text-fg-muted">Rough guesses from keywords, about 3 in 4 right. The line each came from is shown, so you can check it.</p>
          <ul className="mt-1 space-y-1">
            {fromGuides.map(({ role, tags }) => (
              <li key={role.id}>
                <strong>{role.name}</strong>
                <ul className="text-xs text-fg-muted">
                  {tags.map((t) => <li key={t.tag}><span className="text-fg">{TAG_WORDS[t.tag]}</span>{t.why && ` – ${t.why}`}</li>)}
                </ul>
              </li>
            ))}
          </ul>
        </details>
      )}

      <button type="button" onClick={() => suggest()} className={primaryButtonClasses}>
        {suggestions ? 'Suggest 3 more' : 'Suggest 3 setups'}
      </button>

      {suggestions && suggestions.length === 0 && (
        <p className="text-sm text-team-evil">
          No valid setup found{keep.length ? ' with those characters kept' : ''}. Try fewer kept characters.
        </p>
      )}

      {suggestions && suggestions.length > 0 && (
        <ol className="space-y-3">
          {suggestions.map((s, i) => (
            <li key={`${style}-${i}-${s.bag.join(',')}`} className={`space-y-2 rounded-lg border p-3 ${chosen === i ? 'border-accent bg-raised' : 'border-line'}`}>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-bold">
                  Setup {i + 1} <span className="text-sm font-normal text-fg-muted">· {STYLE_LABELS[style]}</span>
                </h3>
                <BalanceMeter balance={s.balance} label={s.balanceLabel} />
              </div>

              <ul className="space-y-1" aria-label={`Characters in setup ${i + 1}`}>
                {script.teams.map((team) => {
                  const ids = s.bag.filter((id) => script.roles.find((r) => r.id === id)?.teamId === team.id)
                  if (ids.length === 0) return null
                  const look = ALIGNMENT_STYLE[team.alignment]
                  const counts = new Map<string, number>()
                  ids.forEach((id) => counts.set(id, (counts.get(id) ?? 0) + 1))
                  return (
                    <li key={team.id} className="flex flex-wrap items-center gap-1.5 text-sm">
                      <span className={`w-28 shrink-0 font-bold ${look.text}`}>
                        <span aria-hidden="true">{look.symbol} </span>
                        {team.label}
                      </span>
                      {[...counts].map(([id, n]) => {
                        const role = script.roles.find((r) => r.id === id)!
                        const fake = script.roles.find((r) => r.id === s.shown[id])
                        return (
                          <span key={id} className="flex items-center gap-1 rounded-full border border-line bg-panel px-2 py-0.5">
                            {createElement(roleIcon(role), { className: `h-3.5 w-3.5 ${look.text}`, 'aria-hidden': true, strokeWidth: 1.75 })}
                            {role.name}
                            {n > 1 && ` ×${n}`}
                            {fake && <span className="text-accent"> (thinks {fake.name})</span>}
                          </span>
                        )
                      })}
                    </li>
                  )
                })}
              </ul>

              <p className="text-xs text-fg-muted">
                Quick count <strong className="text-fg">{s.count > 0 ? `+${s.count}` : s.count}</strong> ·{' '}
                {countVerdict(s.count - s.fairCount)}
              </p>

              {s.reasons.length > 0 && (
                <ul className="space-y-0.5 text-sm">
                  {s.reasons.map((r) => (
                    <li key={r}>
                      <span aria-hidden="true" className="text-accent">✓ </span>
                      {r}
                    </li>
                  ))}
                </ul>
              )}
              {s.warnings.length > 0 && (
                <ul className="space-y-0.5 text-sm text-fg-muted">
                  {s.warnings.map((w) => (
                    <li key={w}>
                      <span aria-hidden="true">⚠ </span>
                      {w}
                    </li>
                  ))}
                </ul>
              )}

              <button type="button" onClick={() => use(i, s)} className={chosen === i ? primaryButtonClasses : buttonClasses}>
                {chosen === i ? '✓ In the bag' : 'Use this setup'}
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

/** A bar from "favours evil" to "favours good", with the fair zone in the middle. */
function BalanceMeter({ balance, label }: { balance: number; label: string }) {
  const left = `${((balance + 1) / 2) * 100}%`
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="font-bold">{label}</span>
      <span
        role="img"
        aria-label={`Balance: ${label}`}
        className="relative block h-2 w-24 rounded-full bg-gradient-to-r from-team-evil via-line to-team-good"
      >
        <span aria-hidden="true" className="absolute top-1/2 h-3.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded bg-fg" style={{ left }} />
      </span>
    </div>
  )
}
