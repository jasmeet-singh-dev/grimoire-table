import { useCallback, useEffect, useState } from 'react'
import { BookOpen, Eye, EyeOff, Moon, Package, Quote, ScrollText, Search, Settings, Sparkles, Sun, Users, VenetianMask } from 'lucide-react'
import { AdvisorPanel } from '../components/panels/AdvisorPanel'
import { BagPanel } from '../components/panels/BagPanel'
import { BluffsPanel } from '../components/panels/BluffsPanel'
import { Circle } from '../components/layout/Circle'
import { DayPanel } from '../components/panels/DayPanel'
import { GameEndBanner } from '../components/layout/GameEndBanner'
import { GrimoireView } from '../components/layout/GrimoireView'
import { GameLog } from '../components/panels/GameLog'
import { GameSettings } from '../components/layout/GameSettings'
import { HunterPanel } from '../components/panels/HunterPanel'
import { MayorPanel } from '../components/panels/MayorPanel'
import { NightPanel } from '../components/panels/NightPanel'
import { OpeningPanel } from '../components/panels/OpeningPanel'
import { DayTimer } from '../components/layout/DayTimer'
import { PhaseBar } from '../components/layout/PhaseBar'
import { ScriptSheet } from '../components/panels/ScriptSheet'
import { HistoryView } from '../components/panels/HistoryView'
import { iconClasses, buttonClasses, cardClasses } from '../components/ui'
import { SidePanel, type SideTab } from '../components/layout/SidePanel'
import { isClocktower } from '../game/setup'
import { findScript, useGameStore } from '../store/gameStore'
import { PlayersPanel } from '../components/host/PlayersPanel'
import { resumeHosting, useHostStore } from '../net/hostStore'

function App() {
  const script = useGameStore((s) => findScript(s, s.scriptId))
  const phase = useGameStore((s) => s.phase)
  const playerCount = useGameStore((s) => s.players.length)
  const [showHistory, setShowHistory] = useState(false)
  const closeHistory = useCallback(() => setShowHistory(false), [])
  // Hide everything secret, so the screen can be left where players can see it.
  const [hidden, setHidden] = useState(false)
  // The grimoire as a player sees it (the Spy): just the circle and every token on it.
  const [showing, setShowing] = useState(false)
  const closeShowing = useCallback(() => setShowing(false), [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)
      if (!typing && e.key.toLowerCase() === 'h' && !e.ctrlKey && !e.metaKey && !e.altKey) setHidden((h) => !h)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const logBefore = phase.kind === 'setup' ? 0 : phase.kind === 'day' ? phase.number : phase.number + 1
  // Hosting for players' devices (picked back up after a reload).
  const [showPlayers, setShowPlayers] = useState(false)
  const hosting = useHostStore((s) => s.hosting)
  const joined = useHostStore((s) => s.players.filter((p) => p.connected && p.admitted).length)
  const waiting = useHostStore((s) => s.players.filter((p) => !p.admitted).length)
  useEffect(() => resumeHosting(), [])

  const tabs: SideTab[] = [
    ...(phase.kind === 'setup'
      ? [
          // Keyed so old suggestions disappear when the script or player count changes.
          { id: 'advisor', icon: Sparkles, label: 'Advisor', keep: true, content: <AdvisorPanel key={`${script.id}-${playerCount}`} script={script} /> },
          { id: 'bag', icon: Package, label: 'Bag', keep: true, content: <BagPanel script={script} /> },
          { id: 'opening', icon: Quote, label: 'Opening', keep: true, content: <OpeningPanel key={script.id} script={script} /> },
        ]
      : phase.kind === 'night'
        ? [{ id: 'night', icon: Moon, label: 'Night', keep: true, content: <NightPanel key={`night-${phase.number}`} script={script} night={phase.number} /> }]
        : [{ id: 'day', icon: Sun, label: 'Day', keep: true, content: <DayPanel day={phase.number} /> }]),
    ...(isClocktower(script) ? [{ id: 'bluffs', icon: VenetianMask, label: 'Bluffs', keep: true, content: <BluffsPanel script={script} /> }] : []),
    ...(phase.kind !== 'setup' && phase.number > 1 ? [{ id: 'log', icon: ScrollText, label: 'Log', keep: true, content: <GameLog beforeDay={logBefore} /> }] : []),
    { id: 'script', icon: BookOpen, label: 'Script', wide: true, content: <ScriptSheet script={script} /> },
    {
      id: 'tools', icon: Settings, label: 'Tools', content: (
        <section aria-label="Tools" className={`${cardClasses} space-y-4`}>
          <h2 className="text-xl font-bold">Tools</h2>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setShowing(true)} title="Just the circle, with every character and reminder token: for the Spy, or any player who sees the grimoire" className={`${buttonClasses} text-sm`}>
              <Search className={iconClasses} aria-hidden="true" /> Show the grimoire to a player
            </button>
            <button type="button" onClick={() => setShowHistory(true)} className={`${buttonClasses} text-sm`}>History & backup</button>
          </div>
          <GameSettings />
        </section>
      ),
    },
  ]

  return (
    <main className="mx-auto max-w-[96rem] space-y-4 p-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <a href="#/" title="Back to the welcome screen" className="mr-1">
            <h1 className="text-2xl font-bold">Grimoire</h1>
          </a>
          <button
            type="button"
            aria-pressed={hidden}
            onClick={() => setHidden((h) => !h)}
            title="Hide or show the grimoire (H)"
            className={`${buttonClasses} min-h-9 text-sm`}
          >
            {hidden ? <><Eye className={iconClasses} aria-hidden="true" /> Show</> : <><EyeOff className={iconClasses} aria-hidden="true" /> Hide</>}
          </button>
          <button type="button" onClick={() => setShowPlayers(true)} title="Host this game on players' phones" className={`${buttonClasses} min-h-9 text-sm`}>
            <Users className={iconClasses} aria-hidden="true" /> Players{hosting ? ` · ${joined}` : ''}
            {waiting > 0 && <span className="ml-2 rounded-full bg-accent px-2 py-0.5 text-sunken">{waiting} waiting</span>}
          </button>
        </div>
        <PhaseBar />
      </header>
      {phase.kind === 'day' && <DayTimer />}
      {showPlayers && <PlayersPanel onClose={() => setShowPlayers(false)} />}
      {showing && <GrimoireView script={script} onClose={closeShowing} />}
      {hidden ? (
        <section
          aria-label="The grimoire is hidden"
          className="grid min-h-[60vh] place-items-center rounded-2xl border border-line bg-panel text-center"
        >
          <div className="space-y-4">
            <p className="text-2xl font-bold">The grimoire is hidden</p>
            <p className="text-fg-muted">Nothing secret is on screen. Press the button or H to show it again.</p>
            <button type="button" onClick={() => setHidden(false)} className={buttonClasses}>
              👁 Show grimoire
            </button>
          </div>
        </section>
      ) : (
        <>
      <GameEndBanner />
      {showHistory && <HistoryView onClose={closeHistory} />}
      <SidePanel tabs={tabs} main={phase.kind === 'setup' ? 'advisor' : phase.kind}>
        <HunterPanel />
        <MayorPanel />
        <Circle script={script} />
      </SidePanel>
        </>
      )}
    </main>
  )
}

export default App
