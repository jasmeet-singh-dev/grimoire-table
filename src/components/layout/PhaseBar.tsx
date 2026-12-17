import { ChevronLeft, Moon, Settings, Sun } from 'lucide-react'
import { useCallback, useState } from 'react'
import { nextPhase, phaseLabel } from '../../game/phase'
import { votesNeeded } from '../../game/voting'
import { findScript, useGameStore } from '../../store/gameStore'
import { askNewGame } from '../../game/newGame'
import { ReportView } from '../panels/ReportView'
import { iconClasses, buttonClasses, primaryButtonClasses } from '../ui'

/** Shows Setup / Night N / Day N and moves the game forward or back. */
export function PhaseBar() {
  const phase = useGameStore((s) => s.phase)
  const players = useGameStore((s) => s.players)
  const advancePhase = useGameStore((s) => s.advancePhase)
  const goBackPhase = useGameStore((s) => s.goBackPhase)
  const voting = useGameStore((s) => findScript(s, s.scriptId).voting ?? 'threshold')
  const winner = useGameStore((s) => s.winner)
  const [reporting, setReporting] = useState(false)
  const closeReport = useCallback(() => setReporting(false), [])

  const alive = players.filter((p) => !p.dead).length
  const Icon = phase.kind === 'night' ? Moon : phase.kind === 'day' ? Sun : Settings
  const detail =
    phase.kind === 'setup'
      ? 'Seat everyone and hand out characters'
      : phase.kind === 'night'
        ? `${phase.number === 1 ? 'First night' : 'Night'} · ${alive} alive`
        : voting === 'plurality'
          ? `${alive} alive · most votes is lynched`
          : voting === 'majority'
            ? `${alive} alive · ${votesNeeded(players, voting)} votes to lynch (a majority)`
            : `${alive} alive · ${votesNeeded(players)} votes to execute`

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel px-4 py-2">
      <span
        aria-hidden="true"
        className={`text-3xl ${phase.kind === 'night' ? 'text-team-good' : phase.kind === 'day' ? 'text-accent' : 'text-fg-muted'}`}
      >
        <Icon size={30} strokeWidth={1.75} />
      </span>
      <div className="mr-2" aria-live="polite">
        <p className="text-xl font-bold leading-tight">{phaseLabel(phase)}</p>
        <p className="text-sm text-fg-muted">{detail}</p>
      </div>
      <button type="button" onClick={goBackPhase} disabled={phase.kind === 'setup'} className={buttonClasses}>
        <ChevronLeft className={iconClasses} aria-hidden="true" /> Back
      </button>
      <button type="button" onClick={advancePhase} className={primaryButtonClasses}>
        {phase.kind === 'setup' ? 'Start the first night' : `Start ${phaseLabel(nextPhase(phase))}`}
      </button>
      {/* (The report is about a finished game: it opens by ending one.) */}
      {phase.kind !== 'setup' && (
        <button type="button" onClick={() => setReporting(true)} className={buttonClasses}>{winner ? 'Game report' : 'End game'}</button>
      )}
      <button type="button" onClick={askNewGame} className={buttonClasses}>New game</button>
      {reporting && <ReportView onClose={closeReport} />}
    </div>
  )
}
