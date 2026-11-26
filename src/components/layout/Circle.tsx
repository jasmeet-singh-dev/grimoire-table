import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { circleLayout, seatPercents } from '../../utils/layout'
import { useGameStore } from '../../store/gameStore'
import type { Script } from '../../types'
import { PlayerSeat } from './PlayerSeat'
import { SeatPopover } from '../seat/SeatPopover'
import { useNightContext } from '../../hooks/useNightContext'
import { useWikiGuide } from '../../hooks/useWikiGuide'
import { isClocktower } from '../../game/setup'
import { setupTokensToPlace, type TokenToPlace } from '../../game/setupTokens'
import { cachedGuide } from '../../data/clocktower'

export function Circle({ script }: { script: Script }) {
  const players = useGameStore((s) => s.players)
  const mayorId = useGameStore((s) => (s.mayorRule ? s.mayorId : null))
  const total = players.length
  const assigned = players.filter((p) => p.roleId !== null).length
  const alive = players.filter((p) => !p.dead).length
  // Only one seat's panel is open at a time; the token element is where it attaches.
  const [open, setOpen] = useState<{ playerId: string; token: HTMLButtonElement } | null>(null)
  const close = useCallback(() => setOpen(null), [])
  const phase = useGameStore((s) => s.phase)
  const night = phase.kind === 'night' ? phase.number : 0
  const { killedAt } = useNightContext(script, night)
  const addToken = useGameStore((s) => s.addToken)
  // Setup tokens the wiki says go on a player before the first night: pick one, then a seat.
  useWikiGuide(undefined)
  const preparing = isClocktower(script) && (phase.kind === 'setup' || night === 1)
  const toPlace = preparing ? setupTokensToPlace(script, players, cachedGuide) : []
  const [placing, setPlacing] = useState<TokenToPlace | null>(null)
  useEffect(() => {
    if (!placing) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setPlacing(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [placing])

  const roomRef = useRef<HTMLDivElement>(null)
  const room = useRoom(roomRef)
  const layout = circleLayout(total, room.widthRem, room.heightRem)
  const positions = seatPercents(total, layout)
  const openIndex = open ? players.findIndex((p) => p.id === open.playerId) : -1

  return (
    <div ref={roomRef} className="overflow-x-auto">
      <div
        className="relative mx-auto"
        style={{ height: `${layout.heightRem}rem`, minWidth: `${layout.widthRem}rem` }}
      >
        <div className="absolute left-1/2 top-1/2 max-w-xs -translate-x-1/2 -translate-y-1/2 text-center">
          <p className="text-lg font-bold">{script.name}</p>
          <p className="text-fg-muted">
            {alive} of {total} alive · {assigned} characters assigned
          </p>
          {placing ? (
            <p role="status" className="mt-2 text-sm font-bold text-accent">
              Click the seat to get {placing.label} ({placing.roleName}).{' '}
              <button type="button" onClick={() => setPlacing(null)} className="underline">Cancel</button>
            </p>
          ) : toPlace.length > 0 && (
            <div className="mt-2 space-y-1 text-sm">
              <p className="font-bold">Place before the first night:</p>
              <div className="flex flex-wrap justify-center gap-1">
                {toPlace.map((t) => (
                  <button key={`${t.roleId}-${t.label}-${t.onPlayer ?? ''}`} type="button" onClick={() => (t.onPlayer ? addToken(t.onPlayer, t.label, t.roleId) : setPlacing(t))} className="rounded-full border-2 border-accent bg-panel px-2 py-0.5 text-xs font-bold hover:bg-raised">
                    {t.label} <span className="font-normal text-fg-muted">({t.roleName})</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {players.map((player, index) => {
          const pos = positions[index]
          return (
            <PlayerSeat
              key={player.id}
              player={player}
              seatNumber={index + 1}
              script={script}
              open={open?.playerId === player.id}
              dyingTonight={night > 0 && killedAt.has(player.id)}
              tokenRem={layout.tokenRem}
              mayor={mayorId === player.id}
              onToggle={(token) => {
                if (placing) {
                  addToken(player.id, placing.label, placing.roleId)
                  setPlacing(null)
                  return
                }
                setOpen((now) => (now?.playerId === player.id ? null : { playerId: player.id, token }))
              }}
              style={{
                left: `${pos.left}%`,
                top: `${pos.top}%`,
                width: `${layout.seatWidthRem}rem`,
              }}
            />
          )
        })}
      </div>

      {open && openIndex >= 0 && (
        <SeatPopover
          key={open.playerId}
          player={players[openIndex]}
          seatNumber={openIndex + 1}
          script={script}
          anchor={open.token}
          onClose={close}
        />
      )}
    </div>
  )
}

/**
 * The room the circle has: the width of its column and the height of the window, in rem.
 * Zero until measured (and in tests), which gives the full-size circle.
 */
function useRoom(ref: RefObject<HTMLDivElement | null>) {
  const [px, setPx] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const measure = () => setPx({ width: el.clientWidth, height: window.innerHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [ref])
  // Read the rem size on every render, so the text-size setting is taken into account.
  const rem = typeof document === 'undefined' ? 16 : parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  return { widthRem: px.width / rem, heightRem: px.height > 0 ? px.height / rem - 1 : 0 }
}
