import { Moon, PencilLine, Sun } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { currentGame, downloadText, gameDataFile, gameDataFileName, historySnapshot, onHistoryChange, reviewGame } from '../../store/history'
import { createPortal } from 'react-dom'
import { buildReport, reportText } from '../../game/report'
import { findScript, useGameStore } from '../../store/gameStore'
import { ShareGame } from './ShareGame'
import { iconClasses, buttonClasses, primaryButtonClasses, sectionLabelClasses } from '../ui'

/** The end-of-game report: who was who, who did what to whom, and how it ended. */
export function ReportView({ onClose }: { onClose: () => void }) {
  const state = useGameStore()
  const setWinner = useGameStore((s) => s.setWinner)
  const close = useRef<HTMLButtonElement>(null)
  const [copied, setCopied] = useState(false)
  const report = buildReport({ ...state, script: findScript(state, state.scriptId) })

  // The latest close handler, so callers don't have to keep it stable.
  const closeHandler = useRef(onClose)
  useEffect(() => {
    closeHandler.current = onClose
  }, [onClose])

  // Runs once: focus "Close", close on Escape, and put focus back where it was after.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    close.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeHandler.current()
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      opener?.focus()
    }
  }, [])

  async function copy() {
    try {
      await navigator.clipboard.writeText(reportText(report))
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  function download() {
    downloadText(`grimoire-report-${new Date().toISOString().slice(0, 10)}.txt`, reportText(report), 'text/plain')
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-title"
      className="fixed inset-0 z-[60] overflow-y-auto bg-page/98 p-4 sm:p-8"
    >
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="report-title" className="text-2xl font-bold">Game report</h2>
            <p className="text-fg-muted">{report.title}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={copy} className={buttonClasses}>{copied ? 'Copied ✓' : 'Copy as text'}</button>
            <button type="button" onClick={download} className={buttonClasses}>Download .txt</button>
            <button ref={close} type="button" onClick={onClose} className={primaryButtonClasses}>Close</button>
          </div>
        </div>

        <div role="group" aria-label="Who won" className="flex flex-wrap items-center gap-2">
          <span className={sectionLabelClasses}>Result</span>
          {(['good', 'evil', null] as const).map((w) => (
            <button
              key={String(w)}
              type="button"
              aria-pressed={state.winner === w}
              onClick={() => setWinner(w)}
              className={`min-h-10 rounded-lg border px-4 text-sm font-bold ${
                state.winner === w
                  ? w === 'good'
                    ? 'border-team-good bg-team-good text-sunken'
                    : w === 'evil'
                      ? 'border-team-evil bg-team-evil text-sunken'
                      : 'border-accent bg-accent text-sunken'
                  : 'border-line bg-panel hover:bg-raised'
              }`}
            >
              {w === 'good' ? '◯ Good won' : w === 'evil' ? '▲ Evil won' : 'Not decided'}
            </button>
          ))}
        </div>

        {state.winner && <GameReview />}

        <section aria-labelledby="cast-title" className="space-y-2">
          <h3 id="cast-title" className="text-lg font-bold">Who was who</h3>
          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full text-left text-sm">
              <thead className="bg-panel text-fg-muted">
                <tr>
                  <th scope="col" className="p-2">Seat</th>
                  <th scope="col" className="p-2">Player</th>
                  <th scope="col" className="p-2">Character</th>
                  <th scope="col" className="p-2">Side</th>
                  <th scope="col" className="p-2">Ended</th>
                </tr>
              </thead>
              <tbody>
                {report.cast.map((c) => (
                  <tr key={c.seat} className="border-t border-line align-top">
                    <td className="p-2">{c.seat}</td>
                    <td className="p-2 font-bold">
                      {c.name}
                      {c.note && <p className="font-normal text-fg-muted"><PencilLine className={iconClasses} aria-hidden="true" /> {c.note}</p>}
                    </td>
                    <td className="p-2">
                      {c.character}
                      {c.thought && <p className="text-accent">🍺 thought they were the {c.thought}</p>}
                    </td>
                    <td className={`p-2 font-bold ${c.alignment === 'Evil' ? 'text-team-evil' : c.alignment === 'Good' ? 'text-team-good' : ''}`}>
                      {c.alignment}
                    </td>
                    <td className="p-2">{c.fate}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {report.redHerring && (
            <p className="text-sm"><strong>Red herring:</strong> {report.redHerring}</p>
          )}
          {report.bluffs.length > 0 && (
            <p className="text-sm"><strong>Demon bluffs:</strong> {report.bluffs.join(', ')}</p>
          )}
        </section>

        <section aria-labelledby="story-title" className="space-y-2">
          <h3 id="story-title" className="text-lg font-bold">What happened</h3>
          {report.timeline.length === 0 ? (
            <p className="text-fg-muted">The game hasn't started yet. Start the first night to begin the story.</p>
          ) : (
            <ol className="grid gap-3 sm:grid-cols-2">
              {report.timeline.map((t) => (
                <li key={t.title} className="rounded-xl border border-line bg-panel p-3">
                  <h4 className="font-bold">
                    <span aria-hidden="true" className={t.kind === 'night' ? 'text-team-good' : 'text-accent'}>
                      {t.kind === 'night' ? <Moon className={iconClasses} aria-hidden="true" /> : <Sun className={iconClasses} aria-hidden="true" />}{' '}
                    </span>
                    {t.title}
                  </h4>
                  <ul className="mt-1 space-y-1 text-sm">
                    {t.lines.map((line, i) => (
                      <li key={i} className={line === 'Nothing recorded.' ? 'text-fg-muted' : ''}>{line}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          )}
          <p className="text-sm text-fg-muted">
            Night actions come from the "What happened" boxes in the night script; votes and{' '}
            {findScript(state, state.scriptId).voting === 'plurality' ? 'lynchings' : 'executions'} from the day panel.
          </p>
        </section>
      </div>
    </div>,
    document.body,
  )
}

/**
 * How good was the game, and was it fair? Saved with the game in the history, where the
 * setup advisor learns from it: stars teach it what your group enjoys, "felt" teaches it
 * about balance beyond who happened to win.
 */
function GameReview() {
  const games = useSyncExternalStore(onHistoryChange, historySnapshot)
  const id = useGameStore(() => currentGame()?.id)
  const game = games.find((g) => g.id === id)
  if (!game) return null
  const feltOptions = [
    ['good', 'Too easy for good'],
    ['fair', 'Fair'],
    ['evil', 'Too easy for evil'],
  ] as const
  return (
    <section aria-labelledby="review-title" className="space-y-2 rounded-xl border border-line bg-panel p-3">
      <h3 id="review-title" className="font-bold">Rate this game <span className="font-normal text-fg-muted">(the setup advisor learns from it)</span></h3>
      <div role="group" aria-label="How good was the game" className="flex flex-wrap items-center gap-1">
        <span className={`${sectionLabelClasses} mr-2`}>How good</span>
        {([1, 2, 3, 4, 5] as const).map((n) => (
          <button
            key={n}
            type="button"
            aria-label={`${n} star${n === 1 ? '' : 's'}`}
            aria-pressed={game.rating === n}
            onClick={() => reviewGame(game.id, { rating: game.rating === n ? undefined : n })}
            className={`h-10 w-10 rounded-md text-2xl ${game.rating && n <= game.rating ? 'text-accent' : 'text-fg-muted'} hover:bg-raised`}
          >
            ★
          </button>
        ))}
      </div>
      <div role="group" aria-label="How the balance felt" className="flex flex-wrap items-center gap-2">
        <span className={`${sectionLabelClasses} mr-2`}>It felt</span>
        {feltOptions.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={game.felt === value}
            onClick={() => reviewGame(game.id, { felt: game.felt === value ? undefined : value })}
            className={`min-h-10 rounded-lg border px-3 text-sm font-bold ${
              game.felt === value ? 'border-accent bg-accent text-sunken' : 'border-line hover:bg-raised'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button type="button" onClick={() => downloadText(gameDataFileName(), gameDataFile(games))} className={buttonClasses}>
          Download game data
        </button>
        <ShareGame game={game} explain />
        <span className="text-sm text-fg-muted">
          the file has all {games.length} finished game{games.length === 1 ? '' : 's'}, without names (for the simulation)
        </span>
      </div>
    </section>
  )
}
