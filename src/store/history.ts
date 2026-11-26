import { findScript, useGameStore } from './gameStore'
import { playerAlignment } from '../game/alignment'
import { toSharedGame } from '../share/sharedGame'

// Finished games, kept in this browser (and in backups), so I can see how each script
// and character does at my own table. Separate from the game save on purpose: starting
// a new game must never touch it.

export const HISTORY_STORAGE_KEY = 'grimoire-history'
const MAX_GAMES = 1000

export interface HistorySeat {
  name: string
  roleId: string
  roleName: string
  teamId: string
  side: 'good' | 'evil'
  dead: boolean
  /** When they died, and how (as recorded in the game), if they did. */
  died?: { kind: 'night' | 'day'; number: number; cause: string }
}

/** One day's execution: the seat executed (an index into `seats`), or null for nobody. */
export interface HistoryExecution {
  day: number
  seat: number | null
}

export interface HistoryGame {
  id: string
  date: string // ISO date and time the game ended
  scriptId: string
  scriptName: string
  winner: 'good' | 'evil'
  days: number
  seats: HistorySeat[]
  /**
   * The executions, day by day (games recorded before this was kept don't have it). With
   * the deaths, this is the real-game data the simulation's realism checks are set from.
   */
  executions?: HistoryExecution[]
  // Your review, for the advisor to learn from: how good a game it was (1–5 stars),
  // and which side it felt too easy for.
  rating?: 1 | 2 | 3 | 4 | 5
  felt?: 'good' | 'fair' | 'evil'
}

export type Review = Pick<HistoryGame, 'rating' | 'felt'>

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown, max = 60) => (typeof v === 'string' ? v.slice(0, max) : '')

function readSeat(raw: unknown): HistorySeat | null {
  if (!isObj(raw)) return null
  const side = raw.side === 'good' || raw.side === 'evil' ? raw.side : null
  const roleId = str(raw.roleId)
  if (!side || !roleId) return null
  const seat: HistorySeat = { name: str(raw.name, 40), roleId, roleName: str(raw.roleName, 40) || roleId, teamId: str(raw.teamId), side, dead: raw.dead === true }
  const died = raw.died
  if (isObj(died) && (died.kind === 'night' || died.kind === 'day') && isCount(died.number)) seat.died = { kind: died.kind, number: died.number, cause: str(died.cause) }
  return seat
}

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 1000

function readExecutions(raw: unknown, seats: number): HistoryExecution[] | undefined {
  if (!Array.isArray(raw)) return undefined
  return raw
    .slice(0, 1000)
    .filter((e): e is Record<string, unknown> => isObj(e) && isCount(e.day) && (e.seat === null || (isCount(e.seat) && e.seat < seats)))
    .map((e) => ({ day: e.day as number, seat: e.seat as number | null }))
}

/** Checks one saved game; anything malformed is dropped rather than trusted. */
function readGame(raw: unknown): HistoryGame | null {
  if (!isObj(raw)) return null
  const winner = raw.winner === 'good' || raw.winner === 'evil' ? raw.winner : null
  const id = str(raw.id, 100)
  const date = str(raw.date, 40)
  if (!winner || !id || Number.isNaN(Date.parse(date)) || !Array.isArray(raw.seats)) return null
  const seats = raw.seats.slice(0, 30).map(readSeat).filter((s): s is HistorySeat => s !== null)
  if (seats.length === 0) return null
  const days = typeof raw.days === 'number' && raw.days >= 0 && raw.days < 1000 ? Math.floor(raw.days) : 0
  const rating = [1, 2, 3, 4, 5].includes(raw.rating as number) ? (raw.rating as HistoryGame['rating']) : undefined
  const felt = raw.felt === 'good' || raw.felt === 'fair' || raw.felt === 'evil' ? raw.felt : undefined
  const executions = readExecutions(raw.executions, seats.length)
  return {
    id, date, scriptId: str(raw.scriptId, 100), scriptName: str(raw.scriptName) || 'Unknown script', winner, days, seats,
    ...(executions && { executions }),
    ...(rating && { rating }),
    ...(felt && { felt }),
  }
}

export function readHistory(raw: unknown): HistoryGame[] {
  if (!Array.isArray(raw)) return []
  const games = raw.map(readGame).filter((g): g is HistoryGame => g !== null)
  return [...new Map(games.map((g) => [g.id, g])).values()].slice(-MAX_GAMES)
}

export function loadHistory(): HistoryGame[] {
  try {
    return readHistory(JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY) ?? '[]'))
  } catch {
    return []
  }
}

// One copy for screens to read, refreshed whenever the history changes.
let snapshot: HistoryGame[] | null = null
export function historySnapshot(): HistoryGame[] {
  return (snapshot ??= loadHistory())
}

function saveHistory(games: HistoryGame[]): void {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(games.slice(-MAX_GAMES)))
  } catch {
    // storage full or blocked: the game itself still works, it just isn't recorded
  }
  snapshot = null
  listeners.forEach((l) => l())
}

const listeners = new Set<() => void>()
/** For the history screen: call back whenever the history changes. */
export function onHistoryChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function deleteGame(id: string): void {
  saveHistory(loadHistory().filter((g) => g.id !== id))
}

export function clearHistory(): void {
  saveHistory([])
}

/**
 * Which game this is: the script and who sat where with which character. The winner is
 * left out, so changing your mind about the winner updates the same record.
 */
function gameKey(scriptId: string, seats: { name: string; roleId: string }[]): string {
  const text = `${scriptId}|${seats.map((s) => `${s.name}:${s.roleId}`).join(',')}`
  let hash = 5381
  for (let i = 0; i < text.length; i++) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0
  return `${scriptId}-${hash.toString(36)}-${seats.length}`
}

/** The current game as a history record, or null when it has no winner yet. */
export function currentGame(now = new Date()): HistoryGame | null {
  const state = useGameStore.getState()
  if (!state.winner) return null
  const script = findScript(state, state.scriptId)
  const seatOf = new Map<string, number>() // player id → index in `seats`
  const seats = state.players.flatMap((p, i): HistorySeat[] => {
    const role = script.roles.find((r) => r.id === p.roleId)
    const side = playerAlignment(p, script)
    if (!role || (side !== 'good' && side !== 'evil')) return []
    seatOf.set(p.id, seatOf.size)
    const seat: HistorySeat = { name: p.name.trim() || `Seat ${i + 1}`, roleId: role.id, roleName: role.name, teamId: role.teamId, side, dead: p.dead }
    // (Their last death: someone brought back and killed again counts once, at the end.)
    const death = p.dead ? state.deaths.findLast((d) => d.playerId === p.id) : undefined
    if (death && death.phase.kind !== 'setup') seat.died = { kind: death.phase.kind, number: death.phase.number, cause: death.cause.slice(0, 60) }
    return [seat]
  })
  if (seats.length === 0) return null
  const executions = state.executions
    .filter((e) => e.playerId === null || seatOf.has(e.playerId))
    .map((e) => ({ day: e.day, seat: e.playerId === null ? null : seatOf.get(e.playerId)! }))
    .sort((a, b) => a.day - b.day)
  const phase = state.phase
  return {
    id: gameKey(script.id, seats),
    date: now.toISOString(),
    scriptId: script.id,
    scriptName: script.name,
    winner: state.winner,
    days: phase.kind === 'setup' ? 0 : phase.number,
    seats,
    executions,
  }
}

/** Adds the game, or updates it if it is already there (same seats and characters). */
function recordGame(game: HistoryGame): void {
  const games = loadHistory()
  const at = games.findIndex((g) => g.id === game.id)
  // Keep the date it first ended and any review already given.
  if (at >= 0) games[at] = { ...game, date: games[at].date, rating: games[at].rating, felt: games[at].felt }
  else games.push(game)
  saveHistory(games)
}

/** Saves your review of a game (a field set to undefined removes it). */
export function reviewGame(id: string, review: Review): void {
  const games = loadHistory()
  const game = games.find((g) => g.id === id)
  if (!game) return
  const next = readGame({ ...game, ...review })
  if (next) saveHistory(games.map((g) => (g.id === id ? next : g)))
}

/** Records every game as soon as a winner is set (from the win banner or the report). */
export function startRecordingGames(): () => void {
  return useGameStore.subscribe((state, before) => {
    if (state.winner && state.winner !== before.winner) {
      const game = currentGame()
      if (game) recordGame(game)
    }
  })
}

export interface Tally {
  games: number
  goodWins: number
}

export interface HistoryStats {
  total: Tally
  byScript: (Tally & { name: string })[]
  // For each character: how often it was in play, and how often its side won.
  byCharacter: { roleId: string; name: string; side: 'good' | 'evil'; games: number; sideWon: number }[]
  byPlayer: { name: string; games: number; won: number; good: number; evil: number }[]
}

export function historyStats(games: HistoryGame[]): HistoryStats {
  const scripts = new Map<string, Tally & { name: string }>()
  const characters = new Map<string, HistoryStats['byCharacter'][number]>()
  const players = new Map<string, HistoryStats['byPlayer'][number]>()
  for (const g of games) {
    const good = g.winner === 'good' ? 1 : 0
    const s = scripts.get(g.scriptName) ?? { name: g.scriptName, games: 0, goodWins: 0 }
    s.games++
    s.goodWins += good
    scripts.set(g.scriptName, s)
    for (const seat of g.seats) {
      const won = seat.side === g.winner ? 1 : 0
      const c = characters.get(seat.roleId) ?? { roleId: seat.roleId, name: seat.roleName, side: seat.side, games: 0, sideWon: 0 }
      c.games++
      c.sideWon += won
      characters.set(seat.roleId, c)
      if (/^Seat \d+$/.test(seat.name)) continue // unnamed seats aren't people to track
      const key = seat.name.toLowerCase()
      const p = players.get(key) ?? { name: seat.name, games: 0, won: 0, good: 0, evil: 0 }
      p.games++
      p.won += won
      p[seat.side]++
      players.set(key, p)
    }
  }
  const byGames = <T extends { games: number }>(a: T, b: T) => b.games - a.games
  return {
    total: { games: games.length, goodWins: games.filter((g) => g.winner === 'good').length },
    byScript: [...scripts.values()].sort(byGames),
    byCharacter: [...characters.values()].sort(byGames),
    byPlayer: [...players.values()].sort(byGames),
  }
}

/**
 * Every finished game, for the simulation (ml/grimoire_sim/realdata.py): sides, characters,
 * deaths and executions. Built like a shared game (share/sharedGame.ts): no names, nothing anyone
 * typed, no id worked out from names, the month only, so the file can go anywhere.
 */
export function gameDataFile(games: HistoryGame[], now = new Date()): string {
  return JSON.stringify({ kind: 'grimoire-game-data', version: 2, exported: now.toISOString().slice(0, 7), games: games.map(toSharedGame).filter((g) => g !== null) }, null, 1)
}

export const gameDataFileName = (now = new Date()) => `grimoire-game-data-${now.toISOString().slice(0, 10)}.json`

/** Saves a text file to the browser's downloads. */
export function downloadText(fileName: string, text: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  URL.revokeObjectURL(url)
}
