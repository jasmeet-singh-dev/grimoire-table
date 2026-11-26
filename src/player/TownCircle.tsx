import type { PublicState } from '../game/publicState'
import type { Guesses } from './guesses'

/** Everyone around the fire, in seat order, with this player's own seat nearest to them. */
export function TownCircle({ pub, mySeat, guesses, onPick }: {
  pub: PublicState
  mySeat: number | null
  guesses: Guesses
  onPick: (seat: number) => void
}) {
  const n = pub.seats.length
  const first = mySeat ? mySeat - 1 : Math.floor(n / 2) // the seat at the bottom of the circle
  return (
    <div className="town-circle" data-crowd={n > 15 ? 'full' : n > 10 ? 'busy' : undefined}>
      <div className="town-ground" aria-hidden="true" />
      <div className="town-centre">
        <span aria-hidden="true" className="town-fire"><span className="town-flame" /><span className="town-logs" /></span>
        <p><strong>{pub.alive}</strong> alive</p>
        <p className="text-fg-muted">{pub.votesNeeded} {pub.votesNeeded === 1 ? 'vote' : 'votes'} to execute</p>
      </div>
      <ol aria-label="Players">
        {pub.seats.map((s, i) => {
          const g = guesses[s.seat]
          const mine = s.seat === mySeat
          const block = pub.onTheBlock === s.name && pub.seats.filter((o) => o.name === s.name).length === 1 // the state gives a name, not a seat
          const angle = Math.PI / 2 + ((i - first) * 2 * Math.PI) / n
          return (
            <li key={s.seat} className="town-seat" style={{ left: `${50 + 40 * Math.cos(angle)}%`, top: `${50 + 41 * Math.sin(angle)}%` }}>
              {/* Tap someone else to note who you think they are. */}
              <button type="button" disabled={mine} onClick={() => onPick(s.seat)}
                aria-label={mine ? `${s.name} (you)` : `Your guess for ${s.name}${g?.character ? `: ${g.character}` : ''}`}
                className={`town-token ${s.dead ? 'town-dead' : ''} ${mine ? 'town-mine' : ''} ${block ? 'town-block' : ''} ${g?.lean === 'evil' ? 'guess-evil' : g?.lean === 'good' ? 'guess-good' : ''}`}>
                {s.dead ? '☠' : s.seat}
                {s.ghostVote && <span className="town-ghost" title="Still has a ghost vote" aria-hidden="true">👻</span>}
              </button>
              <span className={`town-name ${s.dead ? 'text-fg-muted line-through' : ''}`}>{s.name}</span>
              {mine && <span className="town-note text-accent">you</span>}
              {block && <span className="town-note text-team-evil">on block</span>}
              {g && (g.character || g.lean) && (
                <span className={`town-note ${g.lean === 'evil' ? 'text-team-evil' : g.lean === 'good' ? 'text-team-good' : 'text-accent'}`}>{g.character ? `${g.character}?` : g.lean === 'unsure' ? '?' : `${g.lean}?`}</span>
              )}
              {s.ghostVote && <span className="sr-only">still has a ghost vote</span>}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
