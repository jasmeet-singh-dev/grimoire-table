import type { HistoryGame } from '../store/history'
import { toSharedGame } from './sharedGame'

// Sending a finished game, and taking it back. The key that takes it back is kept in this browser.

export const SHARED_STORAGE_KEY = 'grimoire-shared'
const ADDRESS: string = import.meta.env.VITE_SHARE_URL || `${import.meta.env.BASE_URL}api/games`

type Receipts = Record<string, { id: string; key: string }> // by the game's id in the history

export function readReceipts(raw: unknown): Receipts {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {}
  return Object.fromEntries(Object.entries(raw).flatMap(([game, r]) => {
    const { id, key } = (r ?? {}) as { id?: unknown; key?: unknown }
    return typeof id === 'string' && typeof key === 'string' ? [[game, { id, key }]] : []
  }))
}

export function loadReceipts(): Receipts {
  try {
    return readReceipts(JSON.parse(localStorage.getItem(SHARED_STORAGE_KEY) ?? '{}'))
  } catch {
    return {}
  }
}

let snapshot: Receipts | null = null
const listeners = new Set<() => void>()
export const receipts = (): Receipts => (snapshot ??= loadReceipts())
export function onReceiptsChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function keep(next: Receipts): void {
  try {
    localStorage.setItem(SHARED_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // storage blocked: kept until the page closes
  }
  snapshot = next
  listeners.forEach((l) => l())
}

let on: Promise<boolean> | null = null
/** Whether this copy of the site can receive games (asked once; nothing about a game is sent). */
export function sharingIsOn(): Promise<boolean> {
  return (on ??= fetch(ADDRESS).then((r) => r.json()).then((r: { sharing?: unknown }) => r.sharing === true).catch(() => false))
}

async function ask(method: 'POST' | 'DELETE', body: unknown): Promise<{ ok: boolean; body: Record<string, unknown> }> {
  try {
    const r = await fetch(ADDRESS, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'omit', referrerPolicy: 'no-referrer' })
    return { ok: r.ok, body: (await r.json()) as Record<string, unknown> }
  } catch {
    return { ok: false, body: {} }
  }
}

const problem = (body: Record<string, unknown>) => (typeof body.error === 'string' ? body.error : "Couldn't reach the site. Check the connection and try again.")

/** Sends one game; null when it worked, or what went wrong. */
export async function sendGame(game: HistoryGame): Promise<string | null> {
  const shared = toSharedGame(game)
  if (!shared) return 'This game has nothing to share.'
  const { ok, body } = await ask('POST', shared)
  if (!ok || typeof body.id !== 'string' || typeof body.key !== 'string') return problem(body)
  keep({ ...receipts(), [game.id]: { id: body.id, key: body.key } })
  return null
}

/** Deletes a game sent before; null when it worked, or what went wrong. */
export async function takeBack(gameId: string): Promise<string | null> {
  const receipt = receipts()[gameId]
  if (!receipt) return null
  const { ok, body } = await ask('DELETE', receipt)
  if (!ok) return problem(body)
  keep(Object.fromEntries(Object.entries(receipts()).filter(([id]) => id !== gameId)))
  return null
}
