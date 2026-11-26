import { normalizeCharacterId } from '../data/characters'
import type { HistoryGame } from '../store/history'
import { KNOWN } from './known'

// A finished game as it may leave this device: for "Download game data" and "Share this game".
//
// It is built field by field from a short list, never by taking things out of the full record, so
// nothing anyone typed can be in it: no names, no homemade character or script names, no causes
// of death, no id worked out from names, and the month instead of the date. The receiving end
// reads it with the same strict reader.

const TEAMS = ['townsfolk', 'outsiders', 'minions', 'demons', 'travellers', 'villagers', 'werewolves', 'town', 'mafia', 'neutral'] as const
/** Stands for anything that isn't published: a homemade character, team or script. */
export const CUSTOM = 'custom'
const MAX_SEATS = 30
const MAX_DAYS = 60

export interface SharedSeat {
  roleId: string // a published character's id, or "custom"
  teamId: string
  side: 'good' | 'evil'
  dead: boolean
  died?: { kind: 'night' | 'day'; number: number }
}

export interface SharedGame {
  month: string // "2026-12"
  scriptId: string // a built-in script's id, or "custom"
  winner: 'good' | 'evil'
  days: number
  seats: SharedSeat[] // in seat order
  executions?: { day: number; seat: number | null }[]
  rating?: 1 | 2 | 3 | 4 | 5
  felt?: 'good' | 'fair' | 'evil'
}

/** FNV-1a, 32 bits (the same as short_hash in tools/known_characters.py; ids are plain letters and digits). */
function shortHash(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0
  return h
}

const published = (id: unknown): string => {
  const plain = typeof id === 'string' ? normalizeCharacterId(id.slice(0, 60)) : ''
  return plain && KNOWN.has(shortHash(plain)) ? plain : CUSTOM
}
/** Built-in script ids keep their dashes ("bad-moon-rising" style), as the rest of the app writes them. */
const publishedScript = (id: unknown): string => (typeof id === 'string' && published(id) !== CUSTOM && /^[a-z-]{1,40}$/.test(id) ? id : CUSTOM)
const team = (id: unknown): string => TEAMS.find((t) => t === id) ?? CUSTOM
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const whole = (v: unknown, from: number, to: number): v is number => Number.isInteger(v) && (v as number) >= from && (v as number) <= to

function seat(raw: unknown): SharedSeat | null {
  if (!isObj(raw) || (raw.side !== 'good' && raw.side !== 'evil')) return null
  const d = raw.died
  return {
    roleId: published(raw.roleId),
    teamId: team(raw.teamId),
    side: raw.side,
    dead: raw.dead === true,
    ...(isObj(d) && (d.kind === 'night' || d.kind === 'day') && whole(d.number, 1, MAX_DAYS) && { died: { kind: d.kind, number: d.number } }),
  }
}

/** Reads anything (a history record, or what a stranger sent) into a shared game, or null if it isn't one. */
export function readSharedGame(raw: unknown): SharedGame | null {
  if (!isObj(raw) || (raw.winner !== 'good' && raw.winner !== 'evil')) return null
  if (typeof raw.month !== 'string' || !/^20\d\d-(0[1-9]|1[0-2])$/.test(raw.month)) return null
  if (!whole(raw.days, 0, MAX_DAYS) || !Array.isArray(raw.seats) || raw.seats.length < 1 || raw.seats.length > MAX_SEATS) return null
  const seats = raw.seats.map(seat)
  if (!seats.every((s) => s !== null)) return null
  const executions = Array.isArray(raw.executions)
    ? raw.executions.slice(0, MAX_DAYS * 2).flatMap((e: unknown) =>
      isObj(e) && whole(e.day, 1, MAX_DAYS) && (e.seat === null || whole(e.seat, 0, seats.length - 1)) ? [{ day: e.day, seat: e.seat as number | null }] : [])
    : undefined
  return {
    month: raw.month, scriptId: publishedScript(raw.scriptId), winner: raw.winner, days: raw.days, seats,
    ...(executions && { executions }),
    ...(whole(raw.rating, 1, 5) && { rating: raw.rating as SharedGame['rating'] }),
    ...((raw.felt === 'good' || raw.felt === 'fair' || raw.felt === 'evil') && { felt: raw.felt }),
  }
}

export const toSharedGame = (game: HistoryGame): SharedGame | null => readSharedGame({ ...game, month: game.date.slice(0, 7) })
