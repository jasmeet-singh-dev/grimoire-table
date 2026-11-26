import { createElement, useEffect, useState } from 'react'
import { useDialogFocus } from '../../hooks/useDialogFocus'
import { createPortal } from 'react-dom'
import { playerAlignment } from '../../game/alignment'
import { shownReminders, type ShownReminder } from '../../game/grimoireView'
import { useGameStore } from '../../store/gameStore'
import type { Player, Role, Script } from '../../types'
import { circleLayout, seatPercents } from '../../utils/layout'
import { ALIGNMENT_STYLE } from '../tokens/alignmentStyle'
import { TokenArt } from '../tokens/TokenArt'
import { roleIcon } from '../tokens/roleIcons'
import { buttonClasses } from '../ui'

const CHIP_WIDTH_REM = 8.5 // the column of reminders beside each seat
const NARROW_REM = 48 // below this width (a phone), the list is easier to read than the circle

/**
 * The grimoire as a player would see it, for the Spy (or any character that sees the
 * grimoire): big and plain, every character token and every reminder token and effect
 * each player has right now, in their seat. Nothing of the storyteller's tools, notes or
 * plans. On a wide screen it is the circle; on a phone, the seats in order as a list.
 */
export function GrimoireView({ script, onClose }: { script: Script; onClose: () => void }) {
  const players = useGameStore((s) => s.players)
  const bluffs = useGameStore((s) => s.demonBluffs)
  const phase = useGameStore((s) => s.phase)
  const mayorId = useGameStore((s) => (s.mayorRule ? s.mayorId : null))
  const room = useWindowRem()
  const [withBluffs, setWithBluffs] = useState(false)
  const [withNames, setWithNames] = useState(true)
  const [view, setView] = useState<'circle' | 'list'>(() => (room.width > 0 && room.width < NARROW_REM ? 'list' : 'circle'))
  // Focus "Done", close on Escape, and put focus back where it was after.
  const done = useDialogFocus(onClose)

  const roleOf = (id: string | null) => script.roles.find((r) => r.id === id)
  const shownBluffs = bluffs.map(roleOf).filter((r): r is Role => r !== undefined)
  const when = phase.kind === 'night' ? `Night ${phase.number}` : phase.kind === 'day' ? `Day ${phase.number}` : 'Setup'
  const alive = players.filter((p) => !p.dead).length
  const seats = players.map((player, i) => describeSeat(player, i, script, withNames, mayorId))

  return createPortal(
    <div role="dialog" aria-modal="true" aria-labelledby="grimoire-view-title" className="night-dark fixed inset-0 z-[60] overflow-auto bg-[#07080b] text-fg">
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line bg-[#07080b]/95 px-4 py-2">
        <h2 id="grimoire-view-title" className="text-xl font-bold">
          The Grimoire{' '}
          <span className="text-base font-normal text-fg-muted">
            · {when} · {alive} of {players.length} alive
          </span>
        </h2>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <div role="group" aria-label="Layout" className="flex overflow-hidden rounded-lg border border-line">
            {(['circle', 'list'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={`min-h-9 px-3 font-bold ${view === v ? 'bg-raised text-fg' : 'text-fg-muted hover:bg-token'}`}
              >
                {v === 'circle' ? 'Circle' : 'List'}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={withNames} onChange={(e) => setWithNames(e.target.checked)} className="h-4 w-4" />
            Player names
          </label>
          {shownBluffs.length > 0 && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={withBluffs} onChange={(e) => setWithBluffs(e.target.checked)} className="h-4 w-4" />
              The Demon's bluffs
            </label>
          )}
          <button ref={done} type="button" onClick={onClose} className={buttonClasses}>
            Done
          </button>
        </div>
      </div>

      {view === 'circle' ? <CircleOfSeats seats={seats} room={room} /> : <ListOfSeats seats={seats} />}

      {withBluffs && shownBluffs.length > 0 && (
        <section aria-label="The Demon's bluffs" className="mx-auto mt-2 text-center">
          <p className="text-xs font-bold uppercase tracking-wider text-fg-muted">Not in play (the Demon's bluffs)</p>
          <ul className="mt-1 flex justify-center gap-3">
            {shownBluffs.map((r) => (
              <li key={r.id}>
                <TokenArt role={r} alignment="good" className="h-16 w-16" />
                <span className="sr-only">{r.name}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="px-4 py-4 text-center text-xs text-fg-muted">Your notes and the storyteller tools are never shown here. Press Escape or Done to go back.</p>
    </div>,
    document.body,
  )
}

/** One seat as the shown grimoire draws it. */
interface SeatView {
  key: string
  number: number
  name: string | null // null when names are hidden
  role?: Role
  alignment: ReturnType<typeof playerAlignment>
  dead: boolean
  reminders: ShownReminder[]
  summary: string // everything about the seat, in words (for screen readers)
}

function describeSeat(player: Player, i: number, script: Script, withNames: boolean, mayorId: string | null): SeatView {
  const role = script.roles.find((r) => r.id === player.roleId)
  const alignment = playerAlignment(player, script)
  const reminders = shownReminders(player, script, mayorId)
  const name = withNames ? player.name || `Player ${i + 1}` : null
  const summary = [`Seat ${i + 1}`, name, role ? role.name : 'no character', alignment && ALIGNMENT_STYLE[alignment].label, player.dead && 'dead', ...reminders.map((r) => r.label)]
    .filter(Boolean)
    .join(', ')
  return { key: player.id, number: i + 1, name, role, alignment, dead: player.dead, reminders, summary }
}

/** The character token, with its side's symbol and a skull if dead (neither covers the name). */
function SeatToken({ seat, sizeRem }: { seat: SeatView; sizeRem: number }) {
  const look = seat.alignment ? ALIGNMENT_STYLE[seat.alignment] : null
  return (
    <span className="relative block shrink-0" style={{ width: `${sizeRem}rem`, height: `${sizeRem}rem` }}>
      <TokenArt role={seat.role} alignment={seat.alignment} dead={seat.dead} className="h-full w-full" />
      {look && seat.role && (
        <span className={`absolute -right-1 top-0 grid h-5 w-5 place-items-center rounded-full border border-line bg-panel text-[0.6rem] ${look.text}`}>{look.symbol}</span>
      )}
      {seat.dead && <span className="absolute -left-1 top-0 grid h-5 w-5 place-items-center rounded-full bg-fg text-[0.7rem] text-panel">☠</span>}
    </span>
  )
}

/** A reminder, with its whole label (never cut off) and the icon of the character it is from. */
function Chip({ r }: { r: ShownReminder }) {
  return (
    <li
      title={r.label}
      className={`flex max-w-full items-center gap-1 rounded-lg border-2 bg-panel px-2 py-0.5 text-xs font-bold leading-tight shadow ${
        r.side === 'evil' ? 'border-team-evil' : r.side === 'good' ? 'border-team-good' : 'border-line'
      }`}
    >
      {r.role && createElement(roleIcon(r.role), { className: 'h-3.5 w-3.5 shrink-0', 'aria-hidden': true, strokeWidth: 2 })}
      <span>{r.short ?? r.label}</span>
    </li>
  )
}

function SeatLabel({ seat, className = '' }: { seat: SeatView; className?: string }) {
  return (
    <span className={`font-bold ${className}`}>
      {seat.number}
      {seat.name && <span className="font-normal text-fg-muted"> · {seat.name}</span>}
    </span>
  )
}

/** The seats round the circle, with each seat's reminders just inside the ring. */
function CircleOfSeats({ seats, room }: { seats: SeatView[]; room: { width: number; height: number } }) {
  const total = seats.length
  // The whole screen below the bar, so tokens are as big as they can be.
  const layout = circleLayout(total, room.width - 2, room.height - 6)
  const positions = seatPercents(total, layout)
  // Where each seat's reminders go: against the token, on its side towards the middle, as
  // on a real grimoire. The stack's nearest edge touches the token's rim, whichever way
  // round the circle the seat is (corners too).
  const stacks = seats.map((seat, i) => {
    const pos = positions[i]
    const dx = ((pos.left - 50) / 100) * layout.widthRem
    const dy = ((pos.top - 50) / 100) * layout.heightRem
    const d = Math.hypot(dx, dy) || 1
    const [ux, uy] = [Math.abs(dx / d), Math.abs(dy / d)]
    // The token's centre sits a little below the seat's centre (the name is above it);
    // seats in the lower half reach past their name on the way to the middle.
    const token = { left: pos.left, top: pos.top + (0.65 * 100) / layout.heightRem }
    const rim = layout.tokenRem / 2 + 0.15 + (dy > 0 ? uy * 1.3 : 0)
    const width = Math.min(CHIP_WIDTH_REM, 2.2 + Math.max(0, ...seat.reminders.map((r) => (r.short ?? r.label).length)) * 0.42)
    const height = seat.reminders.length * 1.55 + 1
    const reach = rim + ux * (width / 2) + uy * (height / 2)
    const at = { left: token.left - ((dx / d) * reach * 100) / layout.widthRem, top: token.top - ((dy / d) * reach * 100) / layout.heightRem }
    return { token, at, width }
  })
  return (
    <div className="relative mx-auto my-2" style={{ height: `${layout.heightRem}rem`, width: `${layout.widthRem}rem` }}>
      {/* A faint tether from each token to its reminders, so they can't be mistaken for a neighbour's. */}
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full">
        {seats.map((seat, i) =>
          seat.reminders.length ? (
            <line
              key={seat.key}
              x1={`${stacks[i].token.left}%`}
              y1={`${stacks[i].token.top}%`}
              x2={`${stacks[i].at.left}%`}
              y2={`${stacks[i].at.top}%`}
              stroke="var(--color-fg-muted)"
              strokeOpacity={0.45}
              strokeWidth={2}
              strokeDasharray="3 3"
            />
          ) : null,
        )}
      </svg>
      <ol aria-label="Seats, in order round the circle">
        {seats.map((seat, i) => {
          const pos = positions[i]
          const anchor = stacks[i].at
          const stackW = stacks[i].width
          return (
            <li key={seat.key} aria-label={seat.summary}>
              <div
                aria-hidden="true"
                className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-0.5"
                style={{ left: `${pos.left}%`, top: `${pos.top}%`, width: `${layout.seatWidthRem + 1}rem` }}
              >
                <SeatLabel seat={seat} className="w-full truncate text-center text-sm" />
                <SeatToken seat={seat} sizeRem={layout.tokenRem} />
              </div>
              {seat.reminders.length > 0 && (
                <ul
                  aria-hidden="true"
                  className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-0.5"
                  style={{ left: `${anchor.left}%`, top: `${anchor.top}%`, width: `${stackW}rem` }}
                >
                  {/* Whose they are, on the stack itself. */}
                  <li className="rounded-full bg-raised px-1.5 text-[0.65rem] font-bold leading-4 text-fg-muted">Seat {seat.number}</li>
                  {seat.reminders.map((r, k) => (
                    <Chip key={k} r={r} />
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/** The seats in order round the table (the last sits next to the first), one per row. */
function ListOfSeats({ seats }: { seats: SeatView[] }) {
  return (
    <ol aria-label="Seats, in order round the circle" className="mx-auto max-w-3xl divide-y divide-line px-4 py-2">
      {seats.map((seat) => (
        <li key={seat.key} aria-label={seat.summary} className="flex items-center gap-3 py-2">
          <SeatToken seat={seat} sizeRem={3.5} />
          <div aria-hidden="true" className="min-w-0 flex-1 space-y-1">
            <p>
              <SeatLabel seat={seat} />
              <span className="font-bold"> · {seat.role?.name ?? 'No character'}</span>
              {seat.dead && <span className="text-fg-muted"> · dead</span>}
            </p>
            {seat.reminders.length > 0 && (
              <ul className="flex flex-wrap gap-1">
                {seat.reminders.map((r, k) => (
                  <Chip key={k} r={r} />
                ))}
              </ul>
            )}
          </div>
        </li>
      ))}
    </ol>
  )
}

/** The window's size in rem (0 before it is measured, which gives the full-size circle). */
function useWindowRem() {
  const read = () => {
    if (typeof window === 'undefined') return { width: 0, height: 0 }
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
    return { width: window.innerWidth / rem, height: window.innerHeight / rem }
  }
  const [size, setSize] = useState(read)
  useEffect(() => {
    const onResize = () => setSize(read())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return size
}
