// Whose screen this is. Each TAB is its own player (so several can play from one browser, and
// nobody finds someone else's name filled in): a reload keeps the seat, a new tab starts empty.
// The last seat taken in this browser is kept too, only to offer the way back to it (a phone that
// closed the tab): never joined, or its name shown, by itself.

const KEY = 'grimoire-player'
const KEEP_MS = 12 * 3600_000 // as long as a room is kept

export interface Seat {
  room: string
  name: string
  playerKey: string
}

const text = (v: unknown): v is string => typeof v === 'string' && v !== ''

function read(store: () => Storage): (Seat & { at: number }) | null {
  try {
    const s = JSON.parse(store().getItem(KEY) ?? 'null') as Partial<Seat & { at: number }> | null
    return s && text(s.room) && text(s.name) && text(s.playerKey) ? { room: s.room, name: s.name, playerKey: s.playerKey, at: Number(s.at) || 0 } : null
  } catch {
    return null
  }
}

/** This tab's seat. */
export const tabSeat = (): Seat | null => read(() => sessionStorage)

/** The last seat taken in this browser, if its game can still be on. */
export function lastSeat(now = Date.now()): Seat | null {
  const s = read(() => localStorage)
  return s && now - s.at < KEEP_MS ? s : null
}

export function takeSeat(seat: Seat): void {
  const value = JSON.stringify({ ...seat, at: Date.now() })
  for (const store of [() => sessionStorage, () => localStorage]) {
    try {
      store().setItem(KEY, value)
    } catch {
      // storage blocked: they join again after a reload
    }
  }
}

/** Leaves the seat. `everywhere`: it no longer exists, so there is no way back to offer either. */
export function leaveSeat(everywhere: boolean): void {
  const mine = tabSeat()
  try {
    sessionStorage.removeItem(KEY)
    if (everywhere && mine && lastSeat()?.playerKey === mine.playerKey) localStorage.removeItem(KEY)
  } catch {
    // storage blocked: nothing was kept
  }
}
