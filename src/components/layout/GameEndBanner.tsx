import { useState } from 'react'
import { checkWin } from '../../game/winCheck'
import { findScript, useGameStore } from '../../store/gameStore'
import { ReportView } from '../panels/ReportView'
import { buttonClasses, primaryButtonClasses } from '../ui'

/** Says when a side has won (or is one death away), with a shortcut to the report. */
export function GameEndBanner() {
  const state = useGameStore()
  const setWinner = useGameStore((s) => s.setWinner)
  const makeDemon = useGameStore((s) => s.makeDemon)
  const [dismissed, setDismissed] = useState<string | null>(null)
  const [reporting, setReporting] = useState(false)
  const { end, warnings, promote } = checkWin({ ...state, script: findScript(state, state.scriptId) })
  const key = end ? `${end.title}|${end.reason}` : null

  if (!end && warnings.length === 0) return null

  return (
    <div aria-live="polite" className="space-y-2">
      {end && key !== dismissed && (
        <div
          role="alert"
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 p-4 ${
            end.winner === 'good' ? 'border-team-good' : end.winner === 'evil' ? 'border-team-evil' : 'border-accent'
          } bg-panel`}
        >
          <div>
            <p
              className={`text-xl font-bold ${
                end.winner === 'good' ? 'text-team-good' : end.winner === 'evil' ? 'text-team-evil' : 'text-accent'
              }`}
            >
              <span aria-hidden="true">{end.winner === 'good' ? '◯ ' : end.winner === 'evil' ? '▲ ' : '◆ '}</span>
              {end.title}
            </p>
            <p className="text-fg">{end.reason}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setWinner(end.winner === 'other' ? null : end.winner)
                setReporting(true)
              }}
              className={primaryButtonClasses}
            >
              End game & report
            </button>
            <button type="button" onClick={() => setDismissed(key)} className={buttonClasses}>
              Keep playing
            </button>
          </div>
        </div>
      )}
      {warnings.length > 0 && (
        <ul className="space-y-1 rounded-xl border border-accent/60 bg-panel px-4 py-2 text-sm">
          {warnings.map((w) => (
            <li key={w}>
              <span aria-hidden="true" className="text-accent">⚠ </span>
              {w}
            </li>
          ))}
          {promote && (
            <li>
              <button type="button" onClick={() => makeDemon(promote)} className={`${primaryButtonClasses} mt-1 text-sm`}>
                Make {state.players.find((p) => p.id === promote)?.name || 'them'} the Demon
              </button>
              <span className="ml-2 text-fg-muted">Then wake them tonight and show YOU ARE and the Demon token.</span>
            </li>
          )}
        </ul>
      )}
      {reporting && <ReportView onClose={() => setReporting(false)} />}
    </div>
  )
}
