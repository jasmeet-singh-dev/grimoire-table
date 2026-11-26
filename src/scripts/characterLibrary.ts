import { normalizeCharacterId, type CharacterTeam } from '../data/characters'
import { builtInEdition, builtInFirstNight } from '../data/clocktower'
import type { NightLine, Script } from '../types'
import { readImages } from '../utils/imageUrl'
import { auditScript } from './auditRules'

// Character data: a big list of characters with full details (team, ability, reminders,
// night order and night text). It fills in the gaps when a script only lists ids, which
// is how the official script tool exports scripts.
//
// The list I use (private copy only) is roles.json from bra1n/townsquare on GitHub. It
// covers the editions and the experimental characters, with ONE night order for all of them. That single order is
// what fixes mixed scripts: each edition's own sheet only orders its own characters.

export const LIBRARY_STORAGE_KEY = 'grimoire-characters'
const MAX_LIBRARY_ENTRIES = 1000
const MAX_TEXT = 300
const MAX_LABEL = 30

export interface LibraryCharacter {
  id: string
  name: string
  team: CharacterTeam
  edition: string // 'tb', 'bmr', 'snv', or '' for experimental characters
  ability?: string
  reminders?: string[]
  image?: string // token picture links (https only)
  imageEvil?: string
  // Night order, already moved onto the app's scale (dusk 0, Minion info 5,
  // Demon info 8, characters 10 to 99, dawn 100). Missing: doesn't wake.
  firstNight?: number
  otherNight?: number
  firstNightLines?: NightLine[]
  otherNightLines?: NightLine[]
}

export interface CharacterLibrary {
  characters: ReadonlyMap<string, LibraryCharacter>
  // Moves a night number from this file's scale onto the app's. Scripts exported by the
  // official tool use the same global numbers, so their homebrew characters fit in too.
  firstNightScale: (n: number) => number
  otherNightScale: (n: number) => number
}

export type LibraryResult = { ok: true; library: CharacterLibrary; count: number } | { ok: false; error: string }

const TEAM_NAMES: Record<string, CharacterTeam> = {
  townsfolk: 'townsfolk',
  outsider: 'outsider',
  minion: 'minion',
  demon: 'demon',
  traveller: 'traveller',
  traveler: 'traveller', // the townsquare file spells it this way
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(value: unknown, max = MAX_TEXT): string {
  return typeof value === 'string' ? Array.from(value.trim()).slice(0, max).join('') : ''
}

function order(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1000 ? value : 0
}

function lines(value: unknown): NightLine[] | undefined {
  const t = text(value, 500)
  return t ? t.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => ({ kind: 'do' as const, text: l })) : undefined
}

/**
 * The file's own numbers for "Minion info" and "Demon info" on the first night.
 * The townsquare file has no entries for them, so I work them out from characters the
 * app already knows: Minion info sits between the last character that goes before it
 * and the first that goes after it, and the same for Demon info.
 */
function anchors(raw: { id: string; firstNight: number }[]): { minion: number; demon: number; last: number } {
  const known = raw
    .map((r) => ({ lib: r.firstNight, app: builtInFirstNight(r.id) }))
    .filter((k): k is { lib: number; app: number } => k.lib > 0 && k.app !== undefined)
  const last = Math.max(1, ...raw.map((r) => r.firstNight))
  const between = (appAnchor: number, fallback: number) => {
    const before = known.filter((k) => k.app < appAnchor).map((k) => k.lib)
    const after = known.filter((k) => k.app > appAnchor).map((k) => k.lib)
    if (before.length === 0 && after.length === 0) return fallback
    const lo = before.length ? Math.max(...before) : Math.min(...after) - 1
    const hi = after.length ? Math.min(...after) : lo + 1
    return (lo + hi) / 2
  }
  const minion = between(5, last * 0.1)
  const demon = Math.max(minion + 0.01, between(8, last * 0.2))
  return { minion, demon, last }
}

function firstNightScale(a: { minion: number; demon: number; last: number }) {
  return (n: number): number => {
    if (n < a.minion) return 1 + 3.9 * (n / a.minion) // before Minion info: 1 to 4.9
    if (n < a.demon) return 5.1 + 2.8 * ((n - a.minion) / (a.demon - a.minion)) // between: 5.1 to 7.9
    return 10 + 89 * Math.min(1, (n - a.demon) / Math.max(1, a.last - a.demon)) // after Demon info: 10 to 99
  }
}

function otherNightScale(last: number) {
  return (n: number): number => 1 + 98 * Math.min(1, n / Math.max(1, last)) // between dusk (0) and dawn (100)
}

/**
 * Reads character data: a JSON list of characters such as
 *   { "id": "poisoner", "name": "Poisoner", "edition": "tb", "team": "minion",
 *     "firstNight": 17, "firstNightReminder": "…", "otherNight": 7, "reminders": ["Poisoned"], "ability": "…" }
 * Never throws. Fabled and entries without an id, name or team are left out.
 */
export function parseCharacterLibrary(json: string): LibraryResult {
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    return { ok: false, error: 'This file is not valid JSON.' }
  }
  if (!Array.isArray(data)) return { ok: false, error: 'Character data should be a list of characters.' }
  if (data.length > MAX_LIBRARY_ENTRIES) return { ok: false, error: `Too many characters (limit ${MAX_LIBRARY_ENTRIES}).` }

  const raw = data.filter(isObject).flatMap((e) => {
    const id = normalizeCharacterId(text(e.id, 60))
    const name = text(e.name, 40)
    const team = TEAM_NAMES[text(e.team, 20).toLowerCase()]
    if (!id || id === 'meta' || !name || !team) return []
    return [{ e, id, name, team, firstNight: order(e.firstNight), otherNight: order(e.otherNight) }]
  })
  if (raw.length === 0) return { ok: false, error: 'No characters with an id, name and team were found. Is this a script instead?' }

  const a = anchors(raw)
  const first = firstNightScale(a)
  const other = otherNightScale(Math.max(1, ...raw.map((r) => r.otherNight)))

  const characters = new Map<string, LibraryCharacter>()
  for (const { e, id, name, team, firstNight, otherNight } of raw) {
    if (characters.has(id)) continue
    const reminders = [e.reminders, e.remindersGlobal]
      .flatMap((list) => (Array.isArray(list) ? list : []))
      .map((r) => text(r, MAX_LABEL))
      .filter(Boolean)
    const ability = text(e.ability)
    const firstLines = lines(e.firstNightReminder)
    const otherLines = lines(e.otherNightReminder)
    characters.set(id, {
      id, name, team,
      edition: text(e.edition, 20).toLowerCase(),
      ...(ability && { ability }),
      ...(reminders.length > 0 && { reminders: [...new Set(reminders)].slice(0, 10) }),
      ...readImages(e.image),
      ...(firstNight > 0 && { firstNight: first(firstNight) }),
      ...(otherNight > 0 && { otherNight: other(otherNight) }),
      ...(firstNight > 0 && firstLines && { firstNightLines: firstLines }),
      ...(otherNight > 0 && otherLines && { otherNightLines: otherLines }),
    })
  }
  return { ok: true, library: { characters, firstNightScale: first, otherNightScale: other }, count: characters.size }
}

/** The character data saved in this browser, or null. Never throws. */
export function loadLibrary(): CharacterLibrary | null {
  try {
    const saved = localStorage.getItem(LIBRARY_STORAGE_KEY)
    if (!saved) return null
    const result = parseCharacterLibrary(saved)
    return result.ok ? result.library : null
  } catch {
    return null
  }
}

/** Saves the file's text (it is read again, and so checked again, on every load). */
export function saveLibrary(json: string): boolean {
  try {
    localStorage.setItem(LIBRARY_STORAGE_KEY, json)
    return true
  } catch {
    return false
  }
}

export function removeLibrary(): void {
  try {
    localStorage.removeItem(LIBRARY_STORAGE_KEY)
  } catch {
    // nothing saved, or storage blocked: either way there is nothing to remove
  }
}

export interface HealthIssue {
  level: 'warn' | 'info'
  text: string
}

const names = (list: { name: string }[]) => list.map((r) => r.name).join(', ')

/**
 * Things worth checking in a script before playing it: rules that were guessed,
 * characters without ability text, and night order that may be off.
 */
export function scriptHealth(script: Script, library: CharacterLibrary | null): HealthIssue[] {
  const issues: HealthIssue[] = []
  const clocktower = script.nightSteps?.some((s) => s.id === 'minioninfo') ?? false

  const guessed = script.roles.filter((r) => r.readFromAbility)
  if (guessed.length > 0) {
    issues.push({
      level: 'warn',
      text: `Night rules guessed from the ability text: ${names(guessed)}. Check their night steps before playing.`,
    })
  }
  const noAbility = script.roles.filter((r) => !r.ability)
  if (noAbility.length > 0) {
    issues.push({ level: 'warn', text: `No ability text: ${names(noAbility)}. Players can't read these on the script sheet.` })
  }

  // What each character's ability asks for that the grimoire doesn't do (see auditRules).
  const audit = auditScript(script)
  for (const row of audit) {
    for (const found of row.issues) {
      if (found.level !== 'by hand') issues.push({ level: 'warn', text: `${row.role.name}: ${found.text}.` })
    }
  }
  const byHand = audit.flatMap((row) => row.issues.filter((i) => i.level === 'by hand').map((i) => `${row.role.name} (${i.text})`))
  if (byHand.length > 0) issues.push({ level: 'info', text: `Run by hand, the grimoire can't do these yet: ${byHand.join('; ')}.` })

  if (clocktower) {
    const editions = new Set(script.roles.map((r) => builtInEdition(r.id) ?? library?.characters.get(r.id)?.edition ?? 'homebrew'))
    if (editions.size > 1) {
      const missing = script.roles.filter((r) => !library?.characters.has(r.id) && (r.firstNight || r.otherNight))
      if (!library) {
        issues.push({
          level: 'warn',
          text: 'Characters from more than one edition: the night order between them may be off. Load character data (in the settings bar) and import the script again to fix it.',
        })
      } else if (missing.length > 0) {
        issues.push({
          level: 'warn',
          text: `Not in your character data, so their place in the night order is a guess: ${names(missing)}.`,
        })
      } else {
        issues.push({ level: 'info', text: 'Characters from more than one edition, put in one night order from your character data.' })
      }
    }
  }
  return issues
}
