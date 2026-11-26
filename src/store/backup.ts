import { LIBRARY_STORAGE_KEY, parseCharacterLibrary } from '../scripts/characterLibrary'
import { STORAGE_KEY } from './gameStore'
import { HISTORY_STORAGE_KEY, loadHistory, readHistory } from './history'
import { SHARED_STORAGE_KEY, loadReceipts, readReceipts } from '../share/share'
import { RATINGS_STORAGE_KEY, loadRatings, readRatings, reloadRatings } from './ratings'

// One file with everything this browser keeps: the game in progress, saved scripts and
// count values, character data and the game history. Save it to keep a copy, or to move
// everything to another device; restoring it puts it all back.

const MARK = 'grimoire-backup'
export const MAX_BACKUP_BYTES = 5_000_000

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function makeBackup(now = new Date()): string {
  let game: unknown
  try {
    game = JSON.parse(read(STORAGE_KEY) ?? 'null')
  } catch {
    game = null
  }
  return JSON.stringify({
    app: MARK,
    version: 1,
    savedAt: now.toISOString(),
    game,
    characters: read(LIBRARY_STORAGE_KEY),
    history: loadHistory(),
    ratings: loadRatings(),
    shared: loadReceipts(), // what takes back the games shared from here
  })
}

export function backupFileName(now = new Date()): string {
  return `grimoire-backup-${now.toISOString().slice(0, 10)}.json`
}

export type RestoreResult = { ok: true; summary: string } | { ok: false; error: string }

/**
 * Puts a backup back. The game part is written as it was saved and checked field by
 * field when the app loads it (the same as any save), so reload the page afterwards.
 */
export function restoreBackup(text: string): RestoreResult {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { ok: false, error: 'This file is not valid JSON.' }
  }
  if (typeof data !== 'object' || data === null || (data as { app?: unknown }).app !== MARK) {
    return { ok: false, error: "This isn't a grimoire backup file." }
  }
  const { game, characters, history, ratings, shared } = data as { game?: unknown; characters?: unknown; history?: unknown; ratings?: unknown; shared?: unknown }
  const yourRatings = readRatings(ratings)
  const games = readHistory(history)
  const library = typeof characters === 'string' && parseCharacterLibrary(characters).ok ? characters : null
  const hasGame = typeof game === 'object' && game !== null && 'state' in game
  try {
    if (hasGame) localStorage.setItem(STORAGE_KEY, JSON.stringify(game))
    if (library) localStorage.setItem(LIBRARY_STORAGE_KEY, library)
    else localStorage.removeItem(LIBRARY_STORAGE_KEY)
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(games))
    localStorage.setItem(RATINGS_STORAGE_KEY, JSON.stringify(yourRatings))
    // (Kept beside the ones already here: losing one would mean that game could not be taken back.)
    localStorage.setItem(SHARED_STORAGE_KEY, JSON.stringify({ ...loadReceipts(), ...readReceipts(shared) }))
    reloadRatings()
  } catch {
    return { ok: false, error: "The browser wouldn't save the backup (storage full or blocked)." }
  }
  const parts = [
    hasGame ? 'the game and saved scripts' : null,
    library ? 'character data' : null,
    `${games.length} finished game${games.length === 1 ? '' : 's'}`,
    `${Object.keys(yourRatings).length} character rating${Object.keys(yourRatings).length === 1 ? '' : 's'}`,
  ].filter(Boolean)
  return { ok: true, summary: `Restored ${parts.join(', ')}.` }
}

/** Whether the browser has already agreed to keep this site's data. */
export async function isDataKept(): Promise<boolean> {
  try {
    return (await navigator.storage?.persisted?.()) ?? false
  } catch {
    return false
  }
}

/**
 * Asks the browser to keep this site's data even when the disk gets full. Without it,
 * browsers may clear storage for sites you haven't visited in a while.
 */
export async function keepDataSafe(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false
    return (await navigator.storage.persisted()) || (await navigator.storage.persist())
  } catch {
    return false
  }
}
