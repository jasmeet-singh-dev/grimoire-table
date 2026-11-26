import type { PublicState } from '../game/publicState'

// The sky and the village at the top of a player's screen: moon and stars by night, a low sun by
// day. Both are always there, so that nightfall can be seen: the sun sets behind the village, the sky darkens, the
// moon comes up (and the other way round at dawn). One house for each seat: its window goes dark when that player dies. Decoration only.

// Width, wall height and roof height of a house: a few kinds, taken in turn.
const HOUSES = [[52, 40, 24], [40, 54, 20], [58, 34, 30], [44, 46, 34], [50, 38, 18], [38, 60, 26], [56, 44, 28]] as const
const STARS = Array.from({ length: 46 }, (_, i) => ({ x: (i * 61.803) % 100, y: ((i * 75.488) % 100) * 0.7, r: 0.5 + ((i * 7) % 5) * 0.22, delay: (i % 9) * 0.6 }))

export function TownSky({ night, seats }: { night: boolean; seats: PublicState['seats'] }) {
  const homes = seats.length ? seats : Array.from({ length: 9 }, (_, i) => ({ seat: i + 1, dead: false }))
  const placed = homes.map((s, i) => {
    const [w, wall, roof] = HOUSES[i % HOUSES.length]
    const x = homes.slice(0, i).reduce((sum, _, k) => sum + HOUSES[k % HOUSES.length][0] + 12, 8)
    return { seat: s.seat, dead: s.dead, x, w, wall, roof, chimney: i % 3 === 1 }
  })
  const last = placed[placed.length - 1]
  return (
    <div aria-hidden="true" className={`town-sky ${night ? 'town-sky-night' : 'town-sky-day'}`}>
      <svg className="town-stars" width="100%" height="100%">
        {STARS.map((s, i) => <circle key={i} cx={`${s.x}%`} cy={`${s.y}%`} r={s.r} style={{ animationDelay: `${s.delay}s` }} />)}
      </svg>
      <span className="town-orb town-sun" />
      <span className="town-orb town-moon" />
      <span className="town-hill town-hill-far" />
      <svg className="town-village" viewBox={`0 0 ${last.x + last.w + 8} 100`} preserveAspectRatio="xMidYMax meet">
        {placed.map(({ seat, dead, x, w, wall, roof, chimney }) => {
          const top = 100 - wall
          return (
            <g key={seat} className="town-house">
              {chimney && <rect x={x + w * 0.68} y={top - roof * 0.95} width="6" height={roof * 0.8} />}
              <path d={`M ${x - 4} ${top} L ${x + w / 2} ${top - roof} L ${x + w + 4} ${top} V 100 H ${x - 4} Z`} />
              <path d={`M ${x - 4} ${top} L ${x + w / 2} ${top - roof} L ${x + w + 4} ${top}`} className="town-eaves" />
              <rect x={x + w / 2 - 6} y={top + 8} width="12" height="14" rx="1" className={dead ? 'town-window-dark' : 'town-window'} style={{ animationDelay: `${(seat * 0.7) % 4}s` }} />
              <path d={`M ${x + w / 2} ${top + 8} v 14 M ${x + w / 2 - 6} ${top + 15} h 12`} className="town-pane" />
            </g>
          )
        })}
      </svg>
      <span className="town-hill" />
    </div>
  )
}
