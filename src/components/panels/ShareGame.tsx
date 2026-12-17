import { useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { useDialogFocus } from '../../hooks/useDialogFocus'
import { onReceiptsChange, receipts, sendGame, sharingIsOn, takeBack } from '../../share/share'
import { CUSTOM, toSharedGame, type SharedSeat } from '../../share/sharedGame'
import type { HistoryGame } from '../../store/history'
import { buttonClasses, primaryButtonClasses } from '../ui'

const died = (s: SharedSeat) => (s.died ? `, died ${s.died.kind} ${s.died.number}` : s.dead ? ', died' : '')

/**
 * "Share this game": shows exactly what would be sent, and sends it only on "Send". Where nothing
 * can receive it: hidden, or with `explain`, a line saying where it works.
 */
export function ShareGame({ game, explain = false }: { game: HistoryGame; explain?: boolean }) {
  const [on, setOn] = useState<boolean | null>(null) // null: still asking
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const shared = useSyncExternalStore(onReceiptsChange, receipts)[game.id] !== undefined
  useEffect(() => {
    let here = true
    void sharingIsOn().then((yes) => here && setOn(yes))
    return () => { here = false }
  }, [])
  if (!on && !shared) {
    return explain && on === false ? (
      <span className="text-sm text-fg-muted">Sending it to the shared collection works on the hosted site (or <code>npm run play:share</code>); here, download the file and send that.</span>
    ) : null
  }

  async function run(what: () => Promise<string | null>, done: string) {
    setBusy(true)
    const error = await what()
    setBusy(false)
    setMessage(error ?? done)
    if (!error) setOpen(false)
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {shared ? (
        <>
          <span className="text-sm text-team-good">✓ Shared</span>
          <button type="button" disabled={busy} onClick={() => run(() => takeBack(game.id), 'Deleted from the collection.')} className={`${buttonClasses} min-h-9 text-sm`}>Take it back</button>
        </>
      ) : (
        <button type="button" onClick={() => { setMessage(''); setOpen(true) }} className={`${buttonClasses} min-h-9 text-sm`}>Share this game…</button>
      )}
      {message && !open && <span role="status" className="text-sm text-fg-muted">{message}</span>}
      {open && <ShareDialog game={game} busy={busy} error={message} onSend={() => run(() => sendGame(game), 'Thank you.')} onClose={() => setOpen(false)} />}
    </span>
  )
}

function ShareDialog({ game, busy, error, onSend, onClose }: { game: HistoryGame; busy: boolean; error: string; onSend: () => void; onClose: () => void }) {
  const cancel = useDialogFocus(onClose)
  const g = toSharedGame(game)
  return createPortal(
    <div role="dialog" aria-modal="true" aria-labelledby="share-title" className="fixed inset-0 z-[70] grid place-items-center overflow-y-auto bg-black/70 p-4">
      <div className="w-full max-w-xl space-y-4 rounded-2xl border border-line bg-panel p-5 shadow-2xl">
        <h2 id="share-title" className="text-2xl font-bold">Share this game?</h2>
        <p>It helps the setup advisor and the simulation learn from real tables. This is everything that is sent:</p>
        {g && (
          <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg bg-sunken p-3 text-sm">
            <p>
              Script: {g.scriptId === CUSTOM ? 'a homemade or imported one (its name is not sent)' : g.scriptId} · {g.month} · {g.winner} won after {g.days} day{g.days === 1 ? '' : 's'}
              {g.rating ? ` · ${g.rating} star${g.rating === 1 ? '' : 's'}` : ''}{g.felt ? ` · felt ${g.felt === 'fair' ? 'fair' : `too easy for ${g.felt}`}` : ''}
            </p>
            <ol className="list-inside list-decimal">
              {g.seats.map((s, i) => <li key={i}>{s.roleId === CUSTOM ? 'a homemade character' : s.roleId} ({s.side}){died(s)}</li>)}
            </ol>
            {g.executions && g.executions.length > 0 && <p>Executions: {g.executions.map((e) => `day ${e.day}: ${e.seat === null ? 'nobody' : `seat ${e.seat + 1}`}`).join(', ')}</p>}
            <details><summary className="cursor-pointer text-fg-muted">The same, exactly as sent</summary><pre className="whitespace-pre-wrap break-all text-xs">{JSON.stringify(g, null, 1)}</pre></details>
          </div>
        )}
        <details className="text-sm">
          <summary className="cursor-pointer font-bold">Privacy</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-fg-muted">
            <li>No names, notes, exact date or anything you typed. Nothing is ever sent by itself.</li>
            <li>Only whoever runs this site can read the games; they are used to study how games go.</li>
            <li>Your internet address is used for a moment to stop floods. It is not stored with the game. The company hosting the site handles it, as with any website.</li>
            <li>"Take it back" deletes the game, from this browser (the key is kept here and in your backups). Otherwise it is kept for about two years.</li>
            <li>Ask your players first if you are not sure they would mind.</li>
          </ul>
        </details>
        {error && <p role="alert" className="text-sm font-bold text-team-evil">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button ref={cancel} type="button" onClick={onClose} className={buttonClasses}>Cancel</button>
          <button type="button" disabled={busy || !g} onClick={onSend} className={primaryButtonClasses}>{busy ? 'Sending…' : 'Send'}</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
