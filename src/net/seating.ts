import type { Player } from '../types'

// Which seat each joined player has. Someone let in sits down by themselves: at the seat with
// their name, or the first free one, and an unnamed seat takes their name. '' means the
// Storyteller chose "Not seated", so they are left standing.

export type Seats = Record<string, string> // joined player → a game player's id, or ''

interface Joined {
  id: string
  name: string
  admitted: boolean
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Seats everyone let in who has no seat yet; `names` are the names seats now take. */
export function seatEveryone(joined: Joined[], players: Player[], seats: Seats): { seats: Seats; names: Record<string, string> } {
  const here = new Set(joined.map((p) => p.id))
  const real = new Set(players.map((p) => p.id))
  const next: Seats = Object.fromEntries(Object.entries(seats).filter(([id, seat]) => here.has(id) && (seat === '' || real.has(seat))))
  const taken = new Set(Object.values(next))
  const names: Record<string, string> = {}
  const standing = joined.filter((p) => p.admitted && next[p.id] === undefined)
  const sit = (p: Joined, seat: Player | undefined) => {
    if (!seat) return
    next[p.id] = seat.id
    taken.add(seat.id)
    if (!seat.name.trim()) names[seat.id] = p.name
  }
  // (Names first, so nobody is given a seat that says someone else who is here.)
  for (const p of standing) sit(p, players.find((s) => !taken.has(s.id) && same(s.name, p.name)))
  for (const p of standing) if (next[p.id] === undefined) sit(p, players.find((s) => !taken.has(s.id) && !s.name.trim()))
  return { seats: next, names }
}

/** The Storyteller gives someone a seat (or none): their name goes with them, and whoever had it stands up. */
export function changeSeat(joined: Joined[], players: Player[], seats: Seats, joinedId: string, seatId: string | null): { seats: Seats; names: Record<string, string> } {
  const nameOf = (id: string) => joined.find((p) => p.id === id)?.name ?? ''
  const next: Seats = { ...seats, [joinedId]: seatId ?? '' }
  const names: Record<string, string> = {}
  const seatName = (id: string) => names[id] ?? players.find((p) => p.id === id)?.name ?? ''
  const leave = (who: string, seat: string | undefined) => { if (seat && same(seatName(seat), nameOf(who))) names[seat] = '' }
  if (seats[joinedId] !== seatId) leave(joinedId, seats[joinedId])
  for (const [other, seat] of Object.entries(seats)) {
    if (other === joinedId || !seatId || seat !== seatId) continue
    leave(other, seat)
    delete next[other]
  }
  if (seatId && !seatName(seatId).trim()) names[seatId] = nameOf(joinedId)
  return { seats: next, names }
}

/** After "New game" every seat is a new one: people stay where they sat. */
export function followSeats(seats: Seats, before: string[], now: string[]): Seats {
  const real = new Set(now)
  return Object.fromEntries(Object.entries(seats).flatMap(([id, seat]) => {
    if (seat === '' || real.has(seat)) return [[id, seat]]
    const moved = now[before.indexOf(seat)]
    return moved && !before.includes(moved) ? [[id, moved]] : []
  }))
}
