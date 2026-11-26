import { cachedGuide } from '../../data/clocktower'
import { inPlayLines, MOMENT_TITLES } from '../../game/guideMoments'
import { useWikiGuide } from '../../hooks/useWikiGuide'
import { useGameStore } from '../../store/gameStore'
import type { Moment, Script } from '../../types'

/**
 * The How to Run lines for these moments, for each character in play whose guide has some
 * (guides from the character reader, sorted by moment). Nothing when none has any.
 */
export function GuideReminders({ script, moments, label, className = '' }: { script: Script; moments: readonly Moment[]; label?: string; className?: string }) {
  const players = useGameStore((s) => s.players)
  useWikiGuide(undefined) // re-render when guides arrive
  const groups = moments
    .map((moment) => ({ moment, items: inPlayLines(script, players, [moment], cachedGuide) }))
    .filter((g) => g.items.length > 0)
  if (groups.length === 0) return null
  return (
    <section aria-label={label ?? `How to Run: ${moments.map((m) => MOMENT_TITLES[m]).join(', ')}`} className={`space-y-2 rounded-lg border border-line p-2 text-sm ${className}`}>
      {groups.map(({ moment, items }) => (
        <div key={moment}>
          <p className="font-bold text-accent">
            <span aria-hidden="true">📜 </span>
            {MOMENT_TITLES[moment]}
          </p>
          {items.map(({ role, lines }) => (
            <div key={role.id} className="mt-1">
              <p className="font-bold">{role.name}</p>
              <ul className="list-disc space-y-0.5 pl-5">
                {lines.map((line, i) => <li key={i}>{line}</li>)}
              </ul>
            </div>
          ))}
        </div>
      ))}
    </section>
  )
}
