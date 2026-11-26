import { useEffect, useState } from 'react'
import { openingFor, type Opening } from '../../data/openings'
import { useGameStore } from '../../store/gameStore'
import type { Script } from '../../types'
import { buttonClasses, cardClasses, primaryButtonClasses, sectionLabelClasses } from '../ui'

/** Before the game, to read aloud: how to play, every character with an example, drawing a character, the story. */
export function OpeningPanel({ script }: { script: Script }) {
  const mayorRule = useGameStore((s) => s.mayorRule)
  const opening = openingFor(script, { mayorRule })
  const [index, setIndex] = useState(0)
  const [reading, setReading] = useState(false)
  const current = opening.sections[Math.min(index, opening.sections.length - 1)]

  return (
    <section aria-labelledby="opening-title" className={cardClasses}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="opening-title" className="text-lg font-bold">Before the game</h2>
        <button type="button" onClick={() => setReading(true)} className={primaryButtonClasses}>
          Read full screen
        </button>
      </div>
      <p className={sectionLabelClasses}>Read aloud to the players</p>
      <div role="tablist" aria-label="Parts to read" className="flex flex-wrap gap-2">
        {opening.sections.map((s, i) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={s.id === current.id}
            onClick={() => setIndex(i)}
            className={`rounded-full border px-3 py-1 text-sm font-bold ${
              s.id === current.id ? 'border-accent bg-raised text-accent' : 'border-line text-fg-muted hover:bg-raised'
            }`}
          >
            {i + 1}. {s.title}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={current.title} className="max-h-80 space-y-2 overflow-y-auto pr-1">
        {current.paragraphs.map((p) => (
          <p key={p} className="leading-relaxed">{p}</p>
        ))}
      </div>
      {reading && <ReadAloud opening={opening} start={index} onClose={(at) => { setIndex(at); setReading(false) }} />}
    </section>
  )
}

/** Big text, one part at a time, for reading from across the table. */
function ReadAloud({ opening, start, onClose }: { opening: Opening; start: number; onClose: (at: number) => void }) {
  const [at, setAt] = useState(start)
  const section = opening.sections[at]
  const last = opening.sections.length - 1

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose(at)
      if (e.key === 'ArrowRight') setAt((n) => Math.min(last, n + 1))
      if (e.key === 'ArrowLeft') setAt((n) => Math.max(0, n - 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [at, last, onClose])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="read-aloud-title"
      className="fixed inset-0 z-[60] flex flex-col overflow-y-auto night-dark bg-[#07080b] p-6 sm:p-10"
    >
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6">
        <div className="flex items-baseline justify-between gap-4">
          <p className={sectionLabelClasses}>
            {opening.title} · {at + 1} of {last + 1}
          </p>
          <button type="button" onClick={() => onClose(at)} className={buttonClasses}>
            Close (Esc)
          </button>
        </div>
        <h2 id="read-aloud-title" className="text-3xl font-bold text-accent">{section.title}</h2>
        <div className="space-y-5 text-2xl leading-relaxed">
          {section.paragraphs.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
        <div className="mt-auto flex justify-between gap-4 pt-6">
          <button type="button" onClick={() => setAt(at - 1)} disabled={at === 0} className={buttonClasses}>
            ← Back
          </button>
          {at < last ? (
            <button type="button" onClick={() => setAt(at + 1)} className={primaryButtonClasses}>
              Next: {opening.sections[at + 1].title} →
            </button>
          ) : (
            <button type="button" onClick={() => onClose(at)} className={primaryButtonClasses}>
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
