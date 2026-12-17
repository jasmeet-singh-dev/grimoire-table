import { create } from 'zustand'
import { findScript, useGameStore } from '../store/gameStore'
import { RoomClient, roomUrl, type Status } from './client'
import type { PlayerSummary, Reveal } from './protocol'
import { changeSeat, followSeats, seatEveryone, type Seats } from './seating'
import { playerViews } from './views'

// The Storyteller hosting a game: the room, who has joined, which seat each has, and keeping
// every player's device up to date. The room survives a reload (kept in this browser).

const KEY = 'grimoire-host'

interface Saved {
  room: string
  hostKey: string
  seats: Record<string, string> // joined player → seat (a game player's id)
}

interface HostState {
  hosting: boolean
  status: Status
  room: string | null
  error: string | null
  players: PlayerSummary[]
  seats: Record<string, string>
  locked: boolean // closed to new players
  start: () => void
  stop: () => void
  seat: (joinedId: string, gamePlayerId: string | null) => void
  admit: (joinedId: string) => void
  /** Refuses someone waiting, or puts a player out of the game. */
  remove: (joinedId: string) => void
  lock: (on: boolean) => void
  /** Sends a reveal to the device of whoever sits in that seat; false if nobody is there. */
  sendReveal: (gamePlayerId: string, reveal: Reveal) => boolean
}

function load(): Saved | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as Saved) : null
  } catch {
    return null
  }
}

function save(s: Saved | null): void {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s))
    else localStorage.removeItem(KEY)
  } catch {
    // storage blocked: the room is lost on reload
  }
}

let client: RoomClient | null = null
let hostKey: string | undefined
let unsubscribe: (() => void) | null = null
let pending: number | undefined

function sendState(): void {
  const { seats } = useHostStore.getState()
  const g = useGameStore.getState()
  const views = playerViews({ script: findScript(g, g.scriptId), players: g.players, phase: g.phase, nominations: g.nominations, executions: g.executions, winner: g.winner, seats })
  client?.send({ t: 'state', public: views.public, private: views.private })
}

/** Soon after any change (a few changes in a row are sent once). */
function scheduleSend(): void {
  window.clearTimeout(pending)
  pending = window.setTimeout(sendState, 150)
}

/** Seats whoever was let in and has none, names their seats, and keeps it for a reload. */
function arrange(from: Seats): void {
  const host = useHostStore.getState()
  const { seats, names } = seatEveryone(host.players, useGameStore.getState().players, from)
  useHostStore.setState({ seats })
  save({ room: host.room ?? '', hostKey: hostKey ?? '', seats })
  for (const [id, name] of Object.entries(names)) useGameStore.getState().setPlayerName(id, name)
}

/** The game changed: show the players, and if it has other seats now, seat people again. */
function onGameChange(state: { players: { id: string }[] }, before: { players: { id: string }[] }): void {
  scheduleSend()
  if (state.players === before.players) return
  const [now, then] = [state.players.map((p) => p.id), before.players.map((p) => p.id)]
  if (now.join() === then.join() || !useHostStore.getState().players.length) return
  const seats = followSeats(useHostStore.getState().seats, then, now)
  // (New seats have no names: they take them again.)
  const { players } = useGameStore.getState()
  for (const p of useHostStore.getState().players) {
    const seat = players.find((s) => s.id === seats[p.id])
    if (seat && !seat.name.trim()) useGameStore.getState().setPlayerName(seat.id, p.name)
  }
  arrange(seats)
}

export const useHostStore = create<HostState>()((set, get) => ({
  hosting: false,
  status: 'closed',
  room: null,
  error: null,
  players: [],
  seats: {},
  locked: false,

  start: () => {
    if (client) return
    const saved = load()
    hostKey = saved?.hostKey
    set({ hosting: true, room: saved?.room ?? null, seats: saved?.seats ?? {}, error: null })
    client = new RoomClient(
      () => roomUrl(get().room),
      (msg) => {
        if (msg.t === 'hosted') {
          hostKey = msg.hostKey
          set({ room: msg.room, error: null })
          save({ room: msg.room, hostKey: msg.hostKey, seats: get().seats })
          scheduleSend()
        } else if (msg.t === 'players') {
          // Someone put out before the game started leaves their seat free again.
          const gone = get().players.filter((p) => !msg.players.some((q) => q.id === p.id))
          if (useGameStore.getState().phase.kind === 'setup') for (const p of gone) if (get().seats[p.id]) get().seat(p.id, null)
          set({ players: msg.players, locked: msg.locked })
          arrange(get().seats)
          scheduleSend()
        } else if (msg.t === 'error') {
          set({ error: msg.message })
          // The saved room is gone (the server restarted, or half a day passed): start a new one.
          if (/belongs to another|No game/.test(msg.message)) {
            hostKey = undefined
            save(null)
            set({ room: null })
            client?.reconnect()
          }
        }
      },
      (status) => set({ status }),
      () => client?.send({ t: 'host', ...(get().room && { room: get().room! }), ...(hostKey && { hostKey }) }),
    )
    unsubscribe = useGameStore.subscribe(onGameChange)
  },

  stop: () => {
    unsubscribe?.()
    unsubscribe = null
    client?.send({ t: 'end' })
    client?.close()
    client = null
    save(null)
    set({ hosting: false, status: 'closed', room: null, players: [], seats: {}, locked: false, error: null })
  },

  seat: (joinedId, gamePlayerId) => {
    const { players } = useGameStore.getState()
    const { seats, names } = changeSeat(get().players, players, get().seats, joinedId, gamePlayerId)
    for (const [id, name] of Object.entries(names)) useGameStore.getState().setPlayerName(id, name)
    arrange(seats)
    scheduleSend()
  },

  admit: (playerId) => client?.send({ t: 'admit', playerId }),
  remove: (playerId) => client?.send({ t: 'remove', playerId }),
  lock: (on) => client?.send({ t: 'lock', on }),

  sendReveal: (gamePlayerId, reveal) => {
    const joined = Object.entries(get().seats).find(([, g]) => g === gamePlayerId)?.[0]
    if (!joined || !client) return false
    return client.send({ t: 'reveal', playerId: joined, reveal })
  },
}))

/** Picks a hosted game back up after a reload. */
export function resumeHosting(): void {
  if (load()) useHostStore.getState().start()
}
