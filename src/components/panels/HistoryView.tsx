import { useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent } from 'react'
import { createPortal } from 'react-dom'
import { MAX_BACKUP_BYTES, backupFileName, isDataKept, keepDataSafe, makeBackup, restoreBackup } from '../../store/backup'
import { clearHistory, deleteGame, downloadText, gameDataFile, gameDataFileName, historySnapshot, historyStats, onHistoryChange } from '../../store/history'
import { receipts } from '../../share/share'
import { ShareGame } from './ShareGame'
import { buttonClasses, cardClasses, primaryButtonClasses, sectionLabelClasses } from '../ui'


const pct = (part: number, whole: number) => (whole ? `${Math.round((100 * part) / whole)}%` : '–')

/** Finished games and what they say about scripts, characters and players; backups. */
export function HistoryView({ onClose }: { onClose: () => void }) {
  const games = useSyncExternalStore(onHistoryChange, historySnapshot)
  const stats = historyStats(games)
  const [message, setMessage] = useState('')
  const [safe, setSafe] = useState<boolean | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const close = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    close.current?.focus()
    isDataKept().then(setSafe)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  function save() {
    const blob = new Blob([makeBackup()], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = backupFileName()
    a.click()
    URL.revokeObjectURL(url)
    setMessage('Backup saved to your downloads. Keep it somewhere safe, e.g. your cloud drive.')
  }

  function saveGameData() {
    downloadText(gameDataFileName(), gameDataFile(games))
    setMessage(`Game data saved to your downloads (${games.length} game${games.length === 1 ? '' : 's'}, no names). For the simulation: npm run sim:realdata -- <that file>`)
  }

  async function restore(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > MAX_BACKUP_BYTES) return setMessage('That file is too big to be a backup.')
    if (!window.confirm('Restore this backup? It replaces the game in progress, saved scripts, character data and game history in this browser.')) return
    const result = restoreBackup(await file.text())
    if (!result.ok) return setMessage(result.error)
    window.alert(`${result.summary} The page will now reload.`)
    window.location.reload()
  }

  return createPortal(
    <div role="dialog" aria-modal="true" aria-labelledby="history-title" className="fixed inset-0 z-[60] overflow-y-auto bg-page/98 p-4 sm:p-8">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="history-title" className="text-2xl font-bold">History & backup</h2>
            <p className="text-fg-muted">Every finished game is recorded here automatically.</p>
          </div>
          <button ref={close} type="button" onClick={onClose} className={primaryButtonClasses}>Close</button>
        </div>

        <section aria-labelledby="backup-title" className={cardClasses}>
          <h3 id="backup-title" className="text-lg font-bold">Your data</h3>
          <p className="text-sm text-fg-muted">
            Everything is kept in this browser only, unless you share a game yourself. A backup file holds all of it: the game in progress, saved
            scripts, count values, character data, your character ratings and this history. Use it to keep a copy, or to carry everything to
            another phone or laptop.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={save} className={primaryButtonClasses}>Save backup file</button>
            <input ref={fileInput} type="file" accept=".json,application/json" onChange={restore} className="hidden" aria-hidden="true" tabIndex={-1} />
            <button type="button" onClick={() => fileInput.current?.click()} className={buttonClasses}>Restore from a backup…</button>
            <button
              type="button"
              onClick={saveGameData}
              disabled={games.length === 0}
              className={buttonClasses}
              title="Just the finished games (characters, deaths, executions; no player names), for the simulation"
            >
              Download game data
            </button>
          </div>
          {safe !== null && (
            <p className="text-sm text-fg-muted">
              {safe
                ? '✓ The browser has agreed to keep this data even when the disk fills up.'
                : "The browser may clear this data if it runs short of space (or in private windows), so save a backup now and then."}
              {!safe && (
                <button
                  type="button"
                  onClick={async () => {
                    const kept = await keepDataSafe()
                    setSafe(kept)
                    if (!kept) setMessage("The browser said no (it decides by how often you use the site). Backups still work.")
                  }}
                  className="ml-2 underline hover:text-fg"
                >
                  Ask the browser to keep it
                </button>
              )}
            </p>
          )}
          {message && <p role="status" className="text-sm">{message}</p>}
        </section>

        {games.length === 0 ? (
          <p className="text-fg-muted">No finished games yet. When a game ends, press "End game & report" (or set the result in the report) and it appears here.</p>
        ) : (
          <>
            <section aria-labelledby="totals-title" className={cardClasses}>
              <h3 id="totals-title" className="text-lg font-bold">
                {stats.total.games} game{stats.total.games === 1 ? '' : 's'} · good won {pct(stats.total.goodWins, stats.total.games)}
              </h3>
              <Table
                label="By script"
                head={['Script', 'Games', 'Good won', 'Evil won']}
                rows={stats.byScript.map((s) => [s.name, s.games, pct(s.goodWins, s.games), pct(s.games - s.goodWins, s.games)])}
              />
            </section>

            <section aria-labelledby="chars-title" className={cardClasses}>
              <h3 id="chars-title" className="text-lg font-bold">Characters</h3>
              <p className="text-sm text-fg-muted">How often each character's side won when it was in play. With only a few games, treat these as stories, not facts.</p>
              <Table
                label="By character"
                head={['Character', 'Side', 'Games', 'Side won']}
                rows={stats.byCharacter.map((c) => [c.name, c.side, c.games, pct(c.sideWon, c.games)])}
              />
            </section>

            {stats.byPlayer.length > 0 && (
              <section aria-labelledby="players-title" className={cardClasses}>
                <h3 id="players-title" className="text-lg font-bold">Players</h3>
                <Table
                  label="By player"
                  head={['Player', 'Games', 'Won', 'Good / evil']}
                  rows={stats.byPlayer.map((p) => [p.name, p.games, pct(p.won, p.games), `${p.good} / ${p.evil}`])}
                />
              </section>
            )}

            <section aria-labelledby="games-title" className={cardClasses}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id="games-title" className="text-lg font-bold">Games</h3>
                <button
                  type="button"
                  onClick={() => window.confirm(`Delete the whole game history? Save a backup first if you might want it.${games.some((g) => receipts()[g.id]) ? ' Games you shared stay in the collection: use "Take it back" first to delete those too.' : ''}`) && clearHistory()}
                  className={`${buttonClasses} text-sm`}
                >
                  Delete all
                </button>
              </div>
              <ul className="space-y-2">
                {[...games].reverse().map((g) => (
                  <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sunken p-2 text-sm">
                    <span>
                      <strong className={g.winner === 'good' ? 'text-team-good' : 'text-team-evil'}>
                        {g.winner === 'good' ? '◯ Good' : '▲ Evil'} won
                      </strong>{' '}
                      · {g.scriptName} · {g.seats.length} players{g.days ? ` · ${g.days} day${g.days === 1 ? '' : 's'}` : ''} ·{' '}
                      <span className="text-fg-muted">{new Date(g.date).toLocaleDateString()}</span>
                      {g.rating && <span className="text-accent"> · {'★'.repeat(g.rating)}{'☆'.repeat(5 - g.rating)}</span>}
                      {g.felt && <span className="text-fg-muted"> · felt {g.felt === 'fair' ? 'fair' : `too easy for ${g.felt}`}</span>}
                      <span className="block text-fg-muted">
                        Evil: {g.seats.filter((s) => s.side === 'evil').map((s) => `${s.name} (${s.roleName})`).join(', ') || 'nobody'}
                      </span>
                      <ShareGame game={g} />
                    </span>
                    <button
                      type="button"
                      aria-label={`Delete the ${g.scriptName} game from ${new Date(g.date).toLocaleDateString()}`}
                      onClick={() => window.confirm(receipts()[g.id] ? 'Delete this game from the history? The copy you shared stays in the collection: use "Take it back" first to delete that too.' : 'Delete this game from the history?') && deleteGame(g.id)}
                      className="grid h-8 w-8 place-items-center rounded-md text-fg-muted hover:bg-raised hover:text-team-evil"
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </div>
    </div>,
    document.body,
  )
}

function Table({ label, head, rows }: { label: string; head: string[]; rows: (string | number)[][] }) {
  return (
    <div className="overflow-x-auto">
      <table aria-label={label} className="w-full text-left text-sm">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} className={`${sectionLabelClasses} pb-1 pr-3`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={String(r[0])} className="border-t border-line">
              {r.map((cell, i) => (
                <td key={i} className={`py-1 pr-3 ${i === 0 ? 'font-bold' : ''}`}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
