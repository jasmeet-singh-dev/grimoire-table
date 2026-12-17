import qrcode from 'qrcode-generator'
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useDialogFocus } from '../../hooks/useDialogFocus'
import { displayName } from '../../game/players'
import { useHostStore } from '../../net/hostStore'
import { TriangleAlert } from 'lucide-react'
import { joinLink, joinPage, siteForPlayers, type Unreachable } from '../../net/links'
import { copyText } from '../../utils/copyText'
import { useGameStore } from '../../store/gameStore'
import { buttonClasses, fieldClasses, iconClasses, primaryButtonClasses } from '../ui'

/** On a website, rather than from the Storyteller's own computer. */
const ONLINE = location.protocol === 'https:'

/** Hosting a game: the room code and QR for players' devices, and which seat each player has. */
export function PlayersPanel({ onClose }: { onClose: () => void }) {
  const done = useDialogFocus(onClose)
  const { hosting, status, room, error, players, seats, locked, start, stop, seat, admit, remove, lock } = useHostStore()
  const waiting = players.filter((p) => !p.admitted)
  const inGame = players.filter((p) => p.admitted)
  const taken = (name: string) => inGame.some((p) => p.name.toLowerCase() === name.toLowerCase())
  const gamePlayers = useGameStore((s) => s.players)
  const [site, setSite] = useState<string | null>(location.origin) // null: no address players can reach
  const [why, setWhy] = useState<Unreachable>('no-server')
  useEffect(() => {
    let closed = false
    void siteForPlayers().then((s) => {
      if (closed) return
      setSite(s.site)
      if (s.site === null) setWhy(s.why)
    })
    return () => { closed = true }
  }, [])
  const link = room ? joinLink(room, site ?? undefined) : ''
  const [copied, setCopied] = useState<string | null>(null) // the link copied
  const qr = useMemo(() => {
    if (!link) return ''
    const q = qrcode(0, 'M')
    q.addData(link)
    q.make()
    return q.createSvgTag({ cellSize: 5, margin: 2, scalable: true })
  }, [link])

  return createPortal(
    <div role="dialog" aria-modal="true" aria-labelledby="players-title" className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/70 p-4">
      <div className="w-full max-w-2xl space-y-4 rounded-2xl border border-line bg-panel p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <h2 id="players-title" className="text-2xl font-bold">Players</h2>
          <button ref={done} type="button" onClick={onClose} className={`${buttonClasses} min-h-9 text-sm`}>Close</button>
        </div>

        {!hosting ? (
          <div className="space-y-3">
            <p>Host this game so players can follow it on their own phone or laptop: their character, who is alive, nominations and votes, and anything you send them at night.</p>
            <p className="text-sm text-fg-muted">They see only their own character.{!ONLINE && <> Run <code>npm run play</code> on this computer for players on the same Wi-Fi.</>}</p>
            <button type="button" onClick={start} className={primaryButtonClasses}>Host this game</button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-5">
              <div className="min-w-0 flex-1 basis-72 space-y-1">
                <p className="text-sm text-fg-muted">Session code</p>
                <p className="font-display text-3xl font-bold tracking-wider text-accent sm:text-4xl">{room ?? '…'}</p>
                {room && <p className="text-sm">Players open <a href={joinPage(site ?? undefined)} target="_blank" rel="noreferrer" className="break-all underline">{joinPage(site ?? undefined)}</a> and type this code, or use the invite link, which has it filled in:</p>}
                {room && (
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <a href={link} target="_blank" rel="noreferrer" className="break-all underline">{link}</a>
                    <button type="button" onClick={() => void copyText(link).then((ok) => setCopied(ok ? link : ''))} className={`${buttonClasses} min-h-9 text-sm`}>{copied === link ? '✓ Copied' : 'Copy invite link'}</button>
                    {copied === '' && <span role="status">This browser won't copy: hold or right-click the link instead.</span>}
                  </p>
                )}
                {room && site === null && (
                  <p role="alert" className="rounded-lg border border-team-evil/60 bg-team-evil/10 p-3 text-sm">
                    <TriangleAlert aria-hidden="true" className={`${iconClasses} text-team-evil`} />{' '}
                    {why === 'public'
                      ? "Phones can't reach this laptop on this Wi-Fi: networks like eduroam or a university's keep devices apart. Turn on your phone's hotspot, join it with this laptop, restart npm run play and open this page again; or use the hosted site."
                      : why === 'none'
                        ? "This laptop isn't on a network. Join a home Wi-Fi or your phone's hotspot, restart npm run play and open this page again; or use the hosted site."
                        : 'This address works only on this computer. For phones, run npm run play on a home Wi-Fi or a hotspot and open the address it prints; or use the hosted site.'}
                  </p>
                )}
                <p className="text-sm text-fg-muted">
                  {status === 'open' ? 'Connected to the game server.' : status === 'connecting' ? 'Connecting to the game server…' : ONLINE ? 'Not connected: trying again. (This works only where the site runs with its game rooms.)' : 'Not connected: is the game server running (npm run play)?'}
                </p>
                {error && <p role="alert" className="text-sm font-bold text-team-evil">{error}</p>}
              </div>
              {qr && (
                <div className="shrink-0 text-center">
                  <div role="img" aria-label="QR code that opens the page with the code filled in" className="h-32 w-32 rounded-lg bg-white p-1" dangerouslySetInnerHTML={{ __html: qr }} />
                  <p className="mt-1 text-xs text-fg-muted">Or scan, instead of typing</p>
                </div>
              )}
            </div>

            {waiting.length > 0 && (
              <section aria-label="Waiting to come in" className="space-y-2 rounded-xl border border-accent bg-sunken p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold">Waiting to come in ({waiting.length})</h3>
                  {waiting.length > 1 && <button type="button" onClick={() => waiting.forEach((p) => admit(p.id))} className={`${buttonClasses} min-h-9 text-sm`}>Let everyone in</button>}
                </div>
                <ul className="space-y-2">
                  {waiting.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center gap-2">
                      <span className="min-w-[8rem] font-bold">{p.name}</span>
                      <button type="button" onClick={() => admit(p.id)} aria-label={`Let ${p.name} in`} className={`${primaryButtonClasses} min-h-9 text-sm`}>Let in</button>
                      <button type="button" onClick={() => remove(p.id)} aria-label={`Refuse ${p.name}`} className={`${buttonClasses} min-h-9 text-sm`}>Refuse</button>
                      {taken(p.name) && <span className="text-sm text-team-evil">Someone with this name is already in.</span>}
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-fg-muted">Nobody sees anything until you let them in. Check the name is someone at your table.</p>
              </section>
            )}

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold">In the game ({inGame.length})</h3>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={locked} onChange={(e) => lock(e.target.checked)} /> Closed to new players</label>
              </div>
              {inGame.length === 0 && <p className="text-sm text-fg-muted">Nobody yet. When someone types the code, you let them in here.</p>}
              {inGame.some((p) => seats[p.id] === undefined) && <p className="mt-2 text-sm text-team-evil">There are more people than free seats: raise the number of players under ⚙ Tools, or give them a seat here.</p>}
              <ul className="mt-2 space-y-2">
                {inGame.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-3">
                    <span aria-label={p.connected ? 'connected' : 'not connected'} className={`h-2.5 w-2.5 rounded-full ${p.connected ? 'bg-team-good' : 'bg-line'}`} />
                    <span className="min-w-[8rem] font-bold">{p.name}</span>
                    <label className="sr-only" htmlFor={`seat-${p.id}`}>Seat for {p.name}</label>
                    <select id={`seat-${p.id}`} value={seats[p.id] ?? ''} onChange={(e) => seat(p.id, e.target.value || null)} className={fieldClasses}>
                      <option value="">Not seated</option>
                      {gamePlayers.map((g, i) => (
                        <option key={g.id} value={g.id}>Seat {i + 1}: {displayName(gamePlayers, g.id)}</option>
                      ))}
                    </select>
                    <button type="button" onClick={() => { if (window.confirm(`Put ${p.name} out of the game?`)) remove(p.id) }} aria-label={`Put ${p.name} out`} className={`${buttonClasses} min-h-9 text-sm`}>Put out</button>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-fg-muted">Players sit down by themselves when you let them in: at the seat with their name, or the first free one. Change it here.</p>
            </div>

            <button type="button" onClick={stop} className={`${buttonClasses} text-sm`}>Stop hosting</button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
