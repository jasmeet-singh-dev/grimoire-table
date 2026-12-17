import { EyeOff, MessagesSquare, Moon, PencilLine } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { TokenArt } from '../components/tokens/TokenArt'
import { buttonClasses, cardClasses, fieldClasses, primaryButtonClasses } from '../components/ui'
import type { PublicState } from '../game/publicState'
import { RoomClient, roomUrl, type Status } from '../net/client'
import { readCode } from '../net/code'
import { roomFromAddress } from '../net/links'
import type { PrivateView, Reveal } from '../net/protocol'
import type { Alignment } from '../types'
import { asRole } from './asRole'
import { CharacterCard } from './CharacterCard'
import { GuessSheet } from './GuessSheet'
import { lastSeat, leaveSeat, tabSeat, takeSeat, type Seat } from './seat'
import { loadGuesses, saveGuesses, withGuess, type Guesses } from './guesses'
import { TownCircle } from './TownCircle'
import { TownSky } from './TownSky'

// A player's own screen, on their phone or laptop: their character (hidden until they look),
// who is alive, the day's nominations and votes, the script, and anything the Storyteller
// sends them. It shows only what the Storyteller's grimoire sends this player.

/** One line on what to do now. */
function nowLine(pub: PublicState | null, dead: boolean): string {
  if (!pub) return 'The game begins when the Storyteller is ready.'
  if (pub.isNight) return 'The town sleeps. Keep your eyes closed.'
  if (!/^Day/.test(pub.phase)) return 'The Storyteller is preparing the game.'
  if (pub.executedToday) return 'The day is nearly over.'
  return dead ? 'You are dead, but you can still talk and help your team.' : 'Talk, share what you know, and nominate.'
}

export function PlayerApp() {
  const [fromLink] = useState(roomFromAddress)
  const here = (s: Seat | null) => (s && (!fromLink || s.room === fromLink) ? s : null) // (a link to another game wins)
  const [mine] = useState(() => here(tabSeat()))
  const [before, setBefore] = useState(() => (mine ? null : here(lastSeat()))) // a way back, offered
  const [room, setRoom] = useState(mine?.room ?? fromLink)
  const [name, setName] = useState(mine?.name ?? '')
  const [joined, setJoined] = useState(false)
  const [waiting, setWaiting] = useState(false) // for the Storyteller to let them in
  const [status, setStatus] = useState<Status>('closed')
  const [error, setError] = useState<string | null>(null)
  const [pub, setPub] = useState<PublicState | null>(null)
  const [me, setMe] = useState<PrivateView>({ seat: null, character: null })
  const [reveal, setReveal] = useState<Reveal | null>(null)
  const [looking, setLooking] = useState(false)
  // The player's own guesses about the others: kept on this device for this game.
  const [guessRoom, setGuessRoom] = useState('')
  const [guesses, setGuesses] = useState<Guesses>({})
  const [guessing, setGuessing] = useState<number | null>(null)
  const updateGuesses = (next: Guesses) => {
    setGuesses(next)
    if (guessRoom) saveGuesses(guessRoom, next)
  }
  const client = useRef<RoomClient | null>(null)
  const key = useRef(mine?.playerKey ?? '')

  /** Nothing of the game stays on the screen. */
  const clear = () => {
    setPub(null)
    setMe({ seat: null, character: null })
    setReveal(null)
    setLooking(false)
    setGuessing(null)
  }
  /** Back to the form, saying why. */
  const out = (why: string, gone: boolean) => {
    client.current?.close()
    key.current = ''
    leaveSeat(gone)
    setBefore(gone ? null : here(lastSeat()))
    setJoined(false)
    setWaiting(false)
    clear()
    setError(why)
  }

  const connect = (code: string, who: string) => {
    client.current?.close()
    client.current = new RoomClient(
      () => roomUrl(code),
      (msg) => {
        if (msg.t === 'joined') {
          key.current = msg.playerKey
          setGuessRoom(msg.room)
          setGuesses(loadGuesses(msg.room))
          takeSeat({ room: msg.room, name: who, playerKey: msg.playerKey })
          setBefore(null)
          setJoined(true)
          setWaiting(!msg.admitted)
          if (!msg.admitted) clear() // (put out while away: at the door again, seeing nothing)
          setError(null)
        } else if (msg.t === 'view') {
          setPub(msg.public)
          setMe(msg.me)
        } else if (msg.t === 'reveal') {
          setReveal(msg.reveal)
        } else if (msg.t === 'removed') {
          out(msg.why === 'ended' ? 'The Storyteller has closed this game.'
            : msg.why === 'put out' ? 'The Storyteller has put you out of the game. To come back, join again: you wait until they let you in.'
              : 'The Storyteller did not let you in. Check with them, then try again.', true)
        } else if (msg.t === 'replaced') {
          out('Your seat was opened in another tab or on another device, so this one has let go of it.', false)
        } else if (msg.t === 'error') {
          setError(msg.message)
        }
      },
      setStatus,
      () => client.current?.send({ t: 'join', room: code, name: who, ...(key.current && { playerKey: key.current }) }),
    )
  }

  // Coming back (a reload, or the phone woke up): join again with the saved key.
  useEffect(() => {
    if (mine) connect(mine.room, mine.name)
    return () => client.current?.close()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!joined) {
    return (
      <main className="min-h-screen pb-10">
        <header className="town-header night-dark town-header-tall">
          <TownSky night seats={[]} />
          <div className="town-title">
            <h1 className="text-4xl font-bold text-accent">Enter the Circle</h1>
            <p>A place by the fire is waiting for you.</p>
          </div>
        </header>
        <div className="mx-auto flex max-w-md flex-col gap-5 px-5 pt-6">
        <form
          className={`${cardClasses} p-5`}
          onSubmit={(e) => {
            e.preventDefault()
            const code = readCode(room)
            if (code && name.trim()) {
              key.current = '' // someone new, not the seat this tab had
              connect(code, name.trim())
            }
          }}
        >
          <label className="block">
            <span className="text-sm text-fg-muted">Session code</span>
            <input value={room} onChange={(e) => setRoom(e.target.value.toUpperCase())} placeholder="From your Storyteller" autoComplete="off" spellCheck={false} autoCapitalize="characters" className={`${fieldClasses} w-full text-lg tracking-widest placeholder:tracking-normal placeholder:text-fg-muted/60`} required />
          </label>
          <label className="block">
            <span className="text-sm text-fg-muted">Your name (as the Storyteller knows you)</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={30} autoComplete="off" className={`${fieldClasses} w-full text-lg`} required />
          </label>
          <button type="submit" className={`${primaryButtonClasses} w-full`}>{status === 'connecting' ? 'Joining…' : 'Join the game'}</button>
          {error && <p role="alert" className="text-center font-bold text-team-evil">{error}</p>}
        </form>
        {before && (
          <div className={`${cardClasses} p-5 text-center`}>
            <p>Were you already in game <strong>{before.room}</strong> on this device?</p>
            <button type="button" onClick={() => { setRoom(before.room); setName(before.name); key.current = before.playerKey; connect(before.room, before.name) }} className={buttonClasses}>Go back to my seat</button>
          </div>
        )}
        <a href="#/" className="text-center text-sm text-fg-muted underline">Back</a>
        </div>
      </main>
    )
  }

  const c = me.character
  const mySeat = pub?.seats.find((s) => s.seat === me.seat)
  const noted = pub?.seats.filter((s) => guesses[s.seat]) ?? []
  const ending = pub?.ending ?? null
  const mySide = ending?.seats.find((s) => s.seat === me.seat)?.side
  const result = !ending || !mySide || mySide === 'other' ? null : mySide === ending.winner ? 'You won!' : 'You lost.'
  return (
    <main className="min-h-screen pb-10">
      <header className="town-header night-dark">
        <TownSky night={pub ? pub.isNight || !/^Day/.test(pub.phase) : true} seats={pub?.seats ?? []} />
        <p className="town-you">
          <span aria-hidden="true" className={`town-dot ${status === 'open' ? 'bg-team-good' : 'bg-team-evil'}`} />
          {name}{me.seat ? ` · seat ${me.seat}` : ''} · {status === 'open' ? 'connected' : 'reconnecting…'}
        </p>
        <div className="town-title">
          <p className="text-xs uppercase tracking-[0.25em]">{pub?.scriptName ?? 'Waiting for the Storyteller'}</p>
          {ending ? (
            <>
              <h1 className={`text-4xl font-bold sm:text-5xl ${ending.winner === 'good' ? 'text-team-good' : 'text-team-evil'}`}>{ending.title}</h1>
              <p className="text-lg font-bold">{result ?? 'The game is over.'}</p>
            </>
          ) : (
            <>
              <h1 className="text-4xl font-bold text-accent sm:text-5xl">{waiting ? 'At the door' : pub?.phase ?? 'Gathering'}</h1>
              <p>{waiting ? 'The Storyteller will let you in.' : nowLine(pub, !!mySeat?.dead)}</p>
            </>
          )}
        </div>
      </header>

      <div className={`mx-auto px-4 pt-5 ${pub ? 'town-page' : 'max-w-md'}`}>
        <section aria-label="Your character" className="town-me">
          {c && me.seat ? (
            <CharacterCard character={c} looking={looking} onLook={setLooking} />
          ) : (
            <div className={`${cardClasses} text-center`}>
              <span aria-hidden="true" className="town-fire mx-auto"><span className="town-flame" /><span className="town-logs" /></span>
              <p className="font-display text-xl font-bold">{me.seat ? `You have seat ${me.seat}` : `Welcome, ${name}`}</p>
              <p className="text-fg-muted">{waiting ? 'You found the game. Wait here until the Storyteller lets you in.' : me.seat ? 'Your character comes when the Storyteller hands them out.' : "You're in. The Storyteller will seat you."}</p>
            </div>
          )}
          {ending && (
            <div role="status" className={`town-ending ${ending.winner === 'good' ? 'is-good' : 'is-evil'}`}>
              <h2 className="font-display text-2xl font-bold">Who was who</h2>
              <ul className="town-reveal">
                {ending.seats.map((s) => (
                  <li key={s.seat} className={s.seat === me.seat ? 'is-me' : ''}>
                    <span className="text-fg-muted">{s.seat}</span>
                    <span className="font-bold">{s.name}</span>
                    <span className={s.side === 'good' ? 'text-team-good' : s.side === 'evil' ? 'text-team-evil' : 'text-team-other'}>{s.character || '?'}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!ending && mySeat?.dead && (
            <p className="town-death"><span aria-hidden="true">☠ </span>You are dead.{mySeat.ghostVote ? ' You still have one ghost vote: choose its moment.' : ''}</p>
          )}
        </section>

        {!pub && (
          <section className={`${cardClasses} mt-5`}>
            <h2 className="text-xl font-bold">While you wait</h2>
            <ul className="town-tips">
              <li><EyeOff className="tip-icon" aria-hidden="true" />Your character shows up here. Keep your screen to yourself.</li>
              <li><Moon className="tip-icon" aria-hidden="true" />At night, close your eyes. The Storyteller wakes you if you're needed.</li>
              <li><MessagesSquare className="tip-icon" aria-hidden="true" />By day, talk to everyone. Some of them are lying.</li>
              <li><PencilLine className="tip-icon" aria-hidden="true" />Tap a player to note who you think they are. Only you see it.</li>
            </ul>
          </section>
        )}

        {pub && (
          <>
            <section aria-label="The town" className="town-square">
              <TownCircle pub={pub} mySeat={me.seat} guesses={guesses} onPick={setGuessing} />
              <p className="text-center text-xs text-fg-muted">Tap a player to note who you think they are (only you see it).</p>
            </section>

            <div className="town-side">
              {!pub.isNight && /^Day/.test(pub.phase) && (
                <section className={cardClasses}>
                  <h2 className="text-xl font-bold">Nominations</h2>
                  {pub.nominations.length === 0 && <p className="text-fg-muted">Nobody has been nominated today.</p>}
                  <ul className="space-y-3">
                    {pub.nominations.map((n, i) => (
                      <li key={i}>
                        <p className="flex justify-between gap-4"><span>{n.nominator} → <strong>{n.nominee}</strong></span><span className="tabular-nums">{n.votes} {n.votes === 1 ? 'vote' : 'votes'}</span></p>
                        <span aria-hidden="true" className={`vote-bar ${n.votes >= pub.votesNeeded ? 'vote-bar-full' : ''}`}><span style={{ width: `${Math.min(100, (n.votes / Math.max(1, pub.votesNeeded)) * 100)}%` }} /></span>
                      </li>
                    ))}
                  </ul>
                  {pub.nominations.length > 0 && <p className="text-sm text-fg-muted">{pub.votesNeeded} needed to execute.</p>}
                  {pub.executedToday ? <p className="font-bold text-team-evil">Executed: {pub.executedToday}</p> : pub.onTheBlock && <p className="font-bold text-team-evil">On the block: {pub.onTheBlock}</p>}
                </section>
              )}

              {noted.length > 0 && (
                <section aria-label="My guesses" className={cardClasses}>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xl font-bold">My guesses</h2>
                    <button type="button" onClick={() => { if (window.confirm('Clear all your guesses?')) updateGuesses({}) }} className={`${buttonClasses} min-h-9 text-sm`}>Clear all</button>
                  </div>
                  <ul className="space-y-1">
                    {noted.map((s) => {
                      const g = guesses[s.seat]
                      return (
                        <li key={s.seat}>
                          <button type="button" onClick={() => setGuessing(s.seat)} className={`guess-row ${g.lean === 'evil' ? 'guess-evil' : g.lean === 'good' ? 'guess-good' : ''}`}>
                            <strong>{s.name}</strong>: {g.character ?? 'unknown'}{g.lean && g.lean !== 'unsure' ? ` (${g.lean})` : ''}{g.note ? `. ${g.note}` : ''}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )}

              <details className={cardClasses}>
                <summary className="cursor-pointer font-bold">The script: {pub.characters.length} characters</summary>
                {[...new Set(pub.characters.map((ch) => ch.team))].map((team) => (
                  <div key={team}>
                    <h3 className="town-team">{team}</h3>
                    <ul className="space-y-2">
                      {pub.characters.filter((ch) => ch.team === team).map((ch) => (
                        <li key={ch.name} className="flex gap-3">
                          <TokenArt role={asRole(ch)} showName={false} className="h-10 w-10 shrink-0" />
                          <div><strong>{ch.name}</strong>{ch.ability && <p className="text-sm text-fg-muted">{ch.ability}</p>}</div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </details>
            </div>
          </>
        )}
      </div>

      {guessing !== null && pub && pub.seats.find((s) => s.seat === guessing) && (
        <GuessSheet
          seat={pub.seats.find((s) => s.seat === guessing)!}
          characters={pub.characters}
          guess={guesses[guessing] ?? {}}
          onSave={(g) => updateGuesses(withGuess(guesses, guessing, g))}
          onClose={() => setGuessing(null)}
        />
      )}

      {reveal && (
        <div role="dialog" aria-modal="true" aria-label={reveal.title} className="night-dark fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-[#07080b] p-6 text-center">
          <h2 className="text-2xl font-bold uppercase tracking-[0.2em] text-fg-muted">{reveal.title}</h2>
          <div className="flex flex-wrap justify-center gap-5">
            {reveal.characters.map((ch) => (
              <div key={ch.name} className="space-y-1">
                <TokenArt role={asRole(ch)} alignment={ch.side as Alignment} className="h-36 w-36" />
                <p className="font-display text-xl font-bold text-fg">{ch.name}</p>
              </div>
            ))}
          </div>
          {reveal.detail && <p className="max-w-md text-2xl font-bold text-fg">{reveal.detail}</p>}
          <button type="button" onClick={() => setReveal(null)} className={buttonClasses}>Done</button>
        </div>
      )}
    </main>
  )
}
