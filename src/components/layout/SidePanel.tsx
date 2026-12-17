import { useEffect, useRef, useState, type ReactNode } from 'react'
import { X, type LucideIcon } from 'lucide-react'

export interface SideTab {
  id: string
  icon: LucideIcon
  label: string
  content: ReactNode
  /** Stays loaded while another tab is open, so that nothing half-done in it is lost. */
  keep?: boolean
  wide?: boolean
}

const KEY = 'grimoire-side-panel' // 'closed' once someone has closed it

function startsOpen(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'closed' && window.innerWidth >= 1024
  } catch {
    return true
  }
}

/**
 * The slider on the right: the panel and its tabs as one piece, one panel open at a time; closing it
 * leaves the whole screen to the circle. `main` is the tab of the phase: a new phase turns to it.
 */
export function SidePanel({ tabs, main, children }: { tabs: SideTab[]; main: string; children: ReactNode }) {
  const [open, setOpen] = useState(startsOpen)
  const [chosen, setChosen] = useState(main)
  const [phaseTab, setPhaseTab] = useState(main)
  if (phaseTab !== main) {
    setPhaseTab(main)
    setChosen(main)
  }
  const current = tabs.find((t) => t.id === chosen) ?? tabs.find((t) => t.id === main) ?? tabs[0]
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    try {
      localStorage.setItem(KEY, open ? 'open' : 'closed')
    } catch {
      // storage blocked: open again next time
    }
  }, [open])

  return (
    <div className="side-layout">
      <div className="min-w-0 space-y-4">{children}</div>
      <div className="side-dock">
        <aside id="side-panel" aria-label="Game tools" hidden={!open} className={`side-panel ${current.wide ? 'is-wide' : ''}`}>
          <div className="side-panel-head">
            <button type="button" onClick={() => setOpen(false)} className="side-close" aria-label="Hide panel" title="Hide panel">
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          {tabs.filter((t) => t.keep || (open && t.id === current.id)).map((t) => (
            <div key={t.id} hidden={t.id !== current.id} className="space-y-4">{t.content}</div>
          ))}
        </aside>
        <nav aria-label="Panels" className="side-rail">
          {tabs.map((t) => {
            const active = open && t.id === current.id
            const Icon = t.icon
            return (
              <button key={t.id} type="button" aria-expanded={active} aria-controls="side-panel" title={active ? 'Hide panel' : t.label} onClick={() => { setOpen(!active); setChosen(t.id) }}
                className={`side-tab ${active ? 'is-open' : ''} ${t.id === main ? 'is-main' : ''}`}>
                <Icon size={20} aria-hidden="true" />
                <span>{t.label}</span>
              </button>
            )
          })}
        </nav>
      </div>
    </div>
  )
}
