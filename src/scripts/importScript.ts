import { normalizeCharacterId, type CharacterTeam } from '../data/characters'
import {
  builtInEdition, CLOCKTOWER_NIGHT, CLOCKTOWER_RULES, EDITION_CHARACTERS, editionRole, knownCharacters, OFFICIAL_AIDS, officialScripts,
} from '../data/clocktower'
import { CLOCKTOWER_STEPS } from '../data/clocktowerNight'
import type { CharacterLibrary, LibraryCharacter } from './characterLibrary'
import { buildReferences, inferRules, rulesToRole, type Reference } from './inferRules'
import { compile } from '../rules/compile'
import type { TeamName } from '../rules/language'
import { readAbility } from '../rules/reader'
import type { Alignment, NightLine, NightStep, Role, Script, StorytellerAid, Team } from '../types'
import { readImages } from '../utils/imageUrl'

export const MAX_SCRIPT_FILE_BYTES = 1_000_000
const MAX_ENTRIES = 300
const MAX_ROLE_NAME = 40
const MAX_SCRIPT_NAME = 60
const MAX_ABILITY = 300
const MAX_REMINDERS = 10
export const MAX_TOKEN_LABEL = 30

const TEAMS: Record<CharacterTeam, Team> = {
  townsfolk: { id: 'townsfolk', label: 'Townsfolk', alignment: 'good' },
  outsider: { id: 'outsiders', label: 'Outsiders', alignment: 'good' },
  minion: { id: 'minions', label: 'Minions', alignment: 'evil' },
  demon: { id: 'demons', label: 'Demons', alignment: 'evil' },
  traveller: { id: 'travellers', label: 'Travellers', alignment: 'other' },
}
const TEAM_ORDER: CharacterTeam[] = ['townsfolk', 'outsider', 'minion', 'demon', 'traveller']

export type ImportResult =
  | { ok: true; script: Script; warnings: string[] }
  | { ok: false; error: string }

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function cleanText(value: unknown, max: number): string {
  if (typeof value !== 'string') return ''
  return Array.from(value.trim()).slice(0, max).join('')
}

/** Reads a list of token labels, dropping anything that is not a usable string. */
function cleanReminders(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null
  const labels = value.map((v) => cleanText(v, MAX_TOKEN_LABEL)).filter((v) => v !== '')
  return [...new Set(labels)].slice(0, MAX_REMINDERS)
}

const MAX_LINES = 30
const MAX_LINE_LENGTH = 500

/**
 * Night text from JSON: a string (one line per newline) or a list of strings.
 * A line in quotes is read aloud ("say"); anything else is an instruction ("do").
 */
function parseLines(value: unknown): NightLine[] | undefined {
  const raw = typeof value === 'string' ? value.split('\n') : Array.isArray(value) ? value : []
  const lines = raw
    .map((v) => cleanText(v, MAX_LINE_LENGTH))
    .filter((v) => v !== '')
    .slice(0, MAX_LINES)
    .map((text): NightLine => {
      const quoted = /^["“](.*)["”]$/s.exec(text)
      return quoted ? { kind: 'say', text: quoted[1].trim() } : { kind: 'do', text }
    })
  return lines.length > 0 ? lines : undefined
}

function orderNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1000 ? value : undefined
}

/** firstNight / otherNight order and their reminder text, as in the official format. */
function readNight(entry: Record<string, unknown>): Partial<NightStep> {
  const night: Partial<NightStep> = {}
  const first = orderNumber(entry.firstNight)
  const other = orderNumber(entry.otherNight)
  const firstLines = parseLines(entry.firstNightReminder)
  const otherLines = parseLines(entry.otherNightReminder)
  // The official format uses 0 for "does not wake".
  if (first) night.firstNight = first
  if (other) night.otherNight = other
  if (firstLines) night.firstNightLines = firstLines
  if (otherLines) night.otherNightLines = otherLines
  return night
}

function isTeam(value: unknown): value is CharacterTeam {
  return typeof value === 'string' && value in TEAMS
}

/**
 * Reads a script in the official script-tool JSON format:
 *   [{ "id": "_meta", "name": "My Script" }, "seer", { "id": "baker" }, ...]
 * Homebrew characters can be written in full: { "id": "x", "name": "X", "team": "minion" }.
 * Never throws: bad input gives { ok: false, error }, skipped entries become warnings.
 */
export function parseScriptJson(text: string, library: CharacterLibrary | null = null): ImportResult {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { ok: false, error: 'This file is not valid JSON.' }
  }
  if (isObject(data) && Array.isArray(data.roles)) return parseOwnFormat(data)
  if (!Array.isArray(data)) {
    return {
      ok: false,
      error: 'Expected a list of characters (official script tool) or an object with "teams" and "roles".',
    }
  }
  if (data.length > MAX_ENTRIES) {
    return { ok: false, error: `Too many entries (${data.length}). The limit is ${MAX_ENTRIES}.` }
  }

  let name = ''
  const warnings: string[] = []
  const roles: (Role & { team: CharacterTeam })[] = []
  const aids: StorytellerAid[] = []
  const seen = new Set<string>()

  for (const entry of data) {
    const rawId = typeof entry === 'string' ? entry : isObject(entry) ? entry.id : undefined
    if (typeof rawId !== 'string' || rawId.trim() === '') {
      warnings.push('Skipped an entry without an id.')
      continue
    }
    if (rawId === '_meta') {
      if (isObject(entry)) name = cleanText(entry.name, MAX_SCRIPT_NAME)
      continue
    }

    const id = normalizeCharacterId(rawId)
    // Fabled and Loric are Storyteller aids, not seats: kept apart, shown on the sheet and before the game.
    const aid = readAid(id, entry)
    if (aid) {
      if (!aids.some((a) => a.id === aid.id)) aids.push(aid)
      continue
    }
    const role = readCharacter(id, entry, library)
    if (!role) {
      warnings.push(`Unknown character "${cleanText(rawId, MAX_ROLE_NAME)}" was skipped.`)
      continue
    }
    if (seen.has(id)) continue
    seen.add(id)
    roles.push(role)
  }

  if (roles.length === 0) {
    return { ok: false, error: 'No characters could be read from this file.' }
  }

  if (library) applyOneNightOrder(roles, library)
  roles.sort((a, b) => TEAM_ORDER.indexOf(a.team) - TEAM_ORDER.indexOf(b.team))
  const teams = TEAM_ORDER.filter((t) => roles.some((r) => r.team === t)).map((t) => TEAMS[t])

  return {
    ok: true,
    warnings,
    script: {
      id: `imported-${crypto.randomUUID()}`,
      name: name || 'Imported script',
      teams,
      roles: roles.map(({ team: _team, ...role }) => role), // eslint-disable-line @typescript-eslint/no-unused-vars
      ghostVotes: true,
      voting: 'threshold',
      nightSteps: CLOCKTOWER_STEPS,
      ...(aids.length > 0 && { aids }),
    },
  }
}


/** A Fabled or Loric entry (written out in the file, or an official one by id), or null. */
function readAid(id: string, entry: unknown): StorytellerAid | null {
  const team = isObject(entry) ? entry.team : undefined
  if (team === 'fabled' || team === 'loric') {
    const own = ownFields(entry)
    return { id, name: own.name || OFFICIAL_AIDS[id]?.name || id, kind: team, ...(own.ability && { ability: own.ability }) }
  }
  const known = OFFICIAL_AIDS[id]
  if (!known || knownCharacters.has(id)) return null
  return { id, name: known.name, kind: known.kind, ...(isObject(entry) && ownFields(entry).ability && { ability: ownFields(entry).ability }) }
}

const MAX_TEAMS = 10
const ALIGNMENTS: Alignment[] = ['good', 'evil', 'other']

/**
 * The app's own format, for games with no official script tool (Werewolf and friends):
 * {
 *   "name": "Werewolf", "ghostVotes": false,
 *   "teams": [{ "id": "villagers", "label": "Villagers", "alignment": "good" }, ...],
 *   "roles": [{ "id": "seer", "name": "Seer", "team": "villagers", "ability": "...", "reminders": ["Seen"] }, ...]
 * }
 */
function parseOwnFormat(data: Record<string, unknown>): ImportResult {
  const warnings: string[] = []
  const rawTeams = Array.isArray(data.teams) ? data.teams : []
  const rawRoles = data.roles as unknown[]
  if (rawTeams.length > MAX_TEAMS) return { ok: false, error: `Too many teams (limit ${MAX_TEAMS}).` }
  if (rawRoles.length > MAX_ENTRIES) return { ok: false, error: `Too many roles (limit ${MAX_ENTRIES}).` }

  const teams: Team[] = []
  for (const t of rawTeams) {
    const id = isObject(t) ? cleanText(t.id, MAX_ROLE_NAME) : ''
    const label = isObject(t) ? cleanText(t.label, MAX_ROLE_NAME) || id : ''
    const alignment = isObject(t) && ALIGNMENTS.includes(t.alignment as Alignment) ? (t.alignment as Alignment) : null
    if (!id || !alignment) {
      warnings.push(`Skipped a team without an id or with an alignment other than good, evil or other.`)
      continue
    }
    if (teams.some((x) => x.id === id)) continue
    teams.push({ id, label, alignment })
  }

  const roles: Role[] = []
  for (const r of rawRoles) {
    if (!isObject(r)) continue
    const name = cleanText(r.name, MAX_ROLE_NAME)
    const id = cleanText(r.id, MAX_ROLE_NAME) || normalizeCharacterId(name)
    const teamId = cleanText(r.team, MAX_ROLE_NAME)
    if (!id || !name || !teams.some((t) => t.id === teamId)) {
      warnings.push(`Skipped role "${name || id || '?'}": it needs a name and one of the listed teams.`)
      continue
    }
    if (roles.some((x) => x.id === id)) continue
    const ability = cleanText(r.ability, MAX_ABILITY)
    const reminders = cleanReminders(r.reminders) ?? []
    const targets = orderNumber(r.nightTargets)
    roles.push({
      ...readNight(r),
      ...(targets !== undefined && targets <= 5 && { nightTargets: Math.floor(targets) }),
      ...(r.kills === true && { kills: true }),
      ...(r.multiple === true && { multiple: true }),
      ...(r.protects === 'demon' || r.protects === 'killers' ? { protects: r.protects } : {}),
      ...(r.saves === true && { saves: true }),
      ...(typeof r.saveLimit === 'number' && r.saveLimit >= 0 && { saveLimit: Math.floor(r.saveLimit) }),
      ...(typeof r.killLimit === 'number' && r.killLimit >= 0 && { killLimit: Math.floor(r.killLimit) }),
      ...(r.wakeIf === 'died-tonight' || r.wakeIf === 'execution-today' ? { wakeIf: r.wakeIf } : {}),
      ...(r.nightInfo === 'is-evil' || r.nightInfo === 'target-character' || r.nightInfo === 'executed-character'
        ? { nightInfo: r.nightInfo }
        : {}),
      ...(r.notSelf === true && { notSelf: true }),
      ...(r.appearsGood === true && { appearsGood: true }),
      ...(typeof r.wakesWith === 'string' && cleanText(r.wakesWith, MAX_ROLE_NAME) && { wakesWith: cleanText(r.wakesWith, MAX_ROLE_NAME) }),
      ...((r.label === 1 || r.label === 0 || r.label === -1) && { label: r.label }),
      ...readTokenRules(r),
      ...(r.onDeath === 'shoot' && { onDeath: 'shoot' as const }),
      ...(typeof r.killsFrom === 'number' && r.killsFrom >= 1 && { killsFrom: Math.floor(r.killsFrom) }),
      ...(readSetupCount(r.setupCount) ?? {}),
      id, name, teamId,
      ...(ability && { ability }),
      ...(reminders.length > 0 && { reminders }),
      ...readImages(r.image),
    })
  }

  if (roles.length === 0) return { ok: false, error: 'No roles could be read from this file.' }

  // Night steps that are not characters, like "Nightfall" and "Morning".
  const steps: NightStep[] = (Array.isArray(data.steps) ? data.steps : [])
    .slice(0, 20)
    .filter(isObject)
    .map((st, i) => {
      const step: NightStep = {
        ...readNight(st),
        id: cleanText(st.id, MAX_ROLE_NAME) || `step-${i}`,
        name: cleanText(st.name, MAX_ROLE_NAME) || 'Step',
      }
      // Steps keep 0 (e.g. nightfall goes first), unlike characters where 0 means "doesn't wake".
      if (st.firstNight === 0) step.firstNight = 0
      if (st.otherNight === 0) step.otherNight = 0
      return step
    })
  const introduction = parseLines(data.introduction)
  const usedTeams = teams.filter((t) => roles.some((r) => r.teamId === t.id))

  return {
    ok: true,
    warnings,
    script: {
      id: `imported-${crypto.randomUUID()}`,
      name: cleanText(data.name, MAX_SCRIPT_NAME) || 'Imported script',
      teams: usedTeams,
      roles,
      ghostVotes: data.ghostVotes === true,
      voting: data.voting === 'plurality' || data.voting === 'majority' ? data.voting : 'threshold',
      ...(data.deathsAt === 'dawn' && { deathsAt: 'dawn' as const }),
      ...((data.dayStyle === 'trial' || data.dayStyle === 'seconded') && { dayStyle: data.dayStyle }),
      ...(data.callEveryRole === true && { callEveryRole: true }),
      ...(steps.length > 0 && { nightSteps: steps }),
      ...(introduction && { introduction }),
    },
  }
}

/** A per-character count table: { "optional": true, "table": [{ "from": 0, "count": 2 }, …] }. */
function readSetupCount(value: unknown): { setupCount: NonNullable<Role['setupCount']> } | null {
  if (!isObject(value) || !Array.isArray(value.table)) return null
  const table = value.table
    .filter(isObject)
    .map((row) => ({ from: Number(row.from), count: Number(row.count) }))
    .filter((row) => Number.isInteger(row.from) && Number.isInteger(row.count) && row.from >= 0 && row.count >= 0 && row.count <= 20)
    .slice(0, 10)
  if (table.length === 0) return null
  return { setupCount: { ...(value.optional === true && { optional: true }), table } }
}

// Reading one character is split into small steps. Besides being easier to follow,
// this keeps each function's branches few: lint rules that trace every path through a
// function slow to a crawl on one with dozens of optional fields.

/** What the script file itself says about a character (all optional). */
function ownFields(entry: unknown) {
  if (!isObject(entry)) return { name: '', team: undefined as unknown, ability: '', reminders: null as string[] | null, label: undefined as Role['label'] }
  // The official format has "reminders" and "remindersGlobal"; both become tokens here.
  const lists = [cleanReminders(entry.reminders), cleanReminders(entry.remindersGlobal)]
  const reminders = lists[0] || lists[1] ? [...new Set([...(lists[0] ?? []), ...(lists[1] ?? [])])].slice(0, MAX_REMINDERS) : null
  const label: Role['label'] = entry.label === 1 || entry.label === 0 || entry.label === -1 ? entry.label : undefined
  return { name: cleanText(entry.name, MAX_ROLE_NAME), team: entry.team, ability: cleanText(entry.ability, MAX_ABILITY), reminders, label }
}

function pickTeam(own: unknown, ...fallbacks: (CharacterTeam | undefined)[]): CharacterTeam | undefined {
  if (isTeam(own)) return own
  if (own === 'traveler') return 'traveller'
  return fallbacks.find((t) => t !== undefined)
}

/** Night order and text from the character data, for a character the app doesn't know. */
function libraryNight(lib: LibraryCharacter): Partial<Role> {
  const night: Partial<Role> = {}
  const wake: NightLine[] = [{ kind: 'do', text: `Wake the ${lib.name}.` }]
  if (lib.firstNight) Object.assign(night, { firstNight: lib.firstNight, firstNightLines: lib.firstNightLines ?? wake })
  if (lib.otherNight) Object.assign(night, { otherNight: lib.otherNight, otherNightLines: lib.otherNightLines ?? wake })
  return night
}

/** Rules read from the ability text, for a character with no rules anywhere else. */
function guessedRules(name: string, team: CharacterTeam, text: string | undefined, hasRules: boolean, reminders: string[]): Partial<Role> {
  if (hasRules || !text) return {}
  const teamId = TEAMS[team].id
  // The ability reader (when / how / what) decides the rules; the similar known characters
  // only fill a gap it leaves (a night with no wording at all).
  const reading = compile(readAbility(text, { team: teamId as TeamName, reminders }).program)
  const similar = inferRules(text, teamId, references()).rules
  const r = reading.rules
  const read = {
    wakesFirst: reading.wakes.first,
    wakesOther: reading.wakes.other || (!reading.wakes.first && similar.wakesOther && !!r.nightTargets),
    nightTargets: r.nightTargets ?? 0,
    kills: !!r.kills,
    protects: !!r.protects,
    oncePerGame: !!r.oncePerGame,
    ...(r.targetToken && { targetToken: r.targetToken }),
  }
  const night = rulesToRole(name, teamId, read)
  // What it can't run yet is written into its night steps, for the Storyteller.
  const notes = reading.byHand.filter((b) => b.note).map((b): NightLine => ({ kind: 'do', text: `By hand: ${b.note}` }))
  const withNotes = (lines: NightLine[] | undefined) => (lines ? [...lines.slice(0, -1), ...notes, ...lines.slice(-1)] : lines)
  return {
    ...night,
    ...(night.firstNightLines && { firstNightLines: withNotes(night.firstNightLines) }),
    ...(night.otherNightLines && { otherNightLines: withNotes(night.otherNightLines) }),
    ...r,
    readFromAbility: true,
  }
}

/** Last touches to the night: text for every step, and no guessed wakes the data rules out. */
function tidyNight(role: Role, lib: LibraryCharacter | undefined, ownNight: Partial<NightStep>, knownRules: boolean, fileSaysNight = false): void {
  const wake: NightLine[] = [{ kind: 'do', text: `Wake the ${role.name}.` }]
  if (role.firstNight && !role.firstNightLines?.length) role.firstNightLines = wake
  if (role.otherNight && !role.otherNightLines?.length) role.otherNightLines = wake
  if (knownRules) return
  // The script file says when they wake (0: not that night): trust it over a guess.
  if (fileSaysNight && !lib) {
    if (!ownNight.firstNight) {
      delete role.firstNight
      delete role.firstNightLines
    }
    if (!ownNight.otherNight) {
      delete role.otherNight
      delete role.otherNightLines
    }
    return
  }
  if (!lib) return
  // The character data also says when a character does NOT wake: trust it over a guess.
  if (!lib.firstNight && !ownNight.firstNight) {
    delete role.firstNight
    delete role.firstNightLines
  }
  if (!lib.otherNight && !ownNight.otherNight) {
    delete role.otherNight
    delete role.otherNightLines
  }
}

/**
 * One character, from the file, the app's own data and the character data, in that
 * order of trust for its name, team and text. Null when it can't be identified.
 */
function readCharacter(id: string, entry: unknown, library: CharacterLibrary | null): (Role & { team: CharacterTeam }) | null {
  const known = knownCharacters.get(id)
  const lib = library?.characters.get(id)
  const own = ownFields(entry)
  const team = pickTeam(own.team, known?.team, lib?.team)
  const name = own.name || known?.name || lib?.name
  if (!id || !team || !name) return null

  const ability = own.ability || known?.ability || EDITION_CHARACTERS[id]?.ability || lib?.ability
  // (A known character with no reminders of its own here takes the character list's.)
  const reminders = own.reminders ?? (known?.reminders.length ? known.reminders : null) ?? lib?.reminders ?? []
  const knownRules = !!(CLOCKTOWER_NIGHT[id] || CLOCKTOWER_RULES[id] || EDITION_CHARACTERS[id])
  const ownNight = isObject(entry) ? onScale(readNight(entry), library) : {}
  // A character the app doesn't know, with ability text: read its rules from the ability,
  // the way the official characters work. (When the file gives its night order, that order
  // and text win over the guessed ones; the picks, kills and tokens are still read.)
  const guessed = guessedRules(name, team, ability, knownRules, reminders)
  const role: Role & { team: CharacterTeam } = {
    ...guessed,
    ...CLOCKTOWER_NIGHT[id],
    ...editionExtras(id),
    ...CLOCKTOWER_RULES[id],
    ...(own.label !== undefined && { label: own.label }),
    ...(!knownRules && lib ? libraryNight(lib) : {}),
    ...ownNight,
    id, name, teamId: TEAMS[team].id, team,
    ...(ability && { ability }),
    ...(reminders.length > 0 && { reminders }),
    ...ownOrLibraryImages(entry, lib),
  }
  tidyNight(role, lib, ownNight, knownRules, isObject(entry) && ('firstNight' in entry || 'otherNight' in entry))
  return role
}

/** The token picture: the script file's own, else the character data's. */
function ownOrLibraryImages(entry: unknown, lib: LibraryCharacter | undefined): Partial<Role> {
  const own = isObject(entry) ? readImages(entry.image) : {}
  if (own.image) return own
  return lib?.image ? { image: lib.image, ...(lib.imageEvil && { imageEvil: lib.imageEvil }) } : {}
}

/** Night numbers from a script file, moved onto the app's scale when character data is loaded. */
function onScale(night: Partial<NightStep>, library: CharacterLibrary | null): Partial<NightStep> {
  if (!library) return night
  return {
    ...night,
    ...(night.firstNight && { firstNight: library.firstNightScale(night.firstNight) }),
    ...(night.otherNight && { otherNight: library.otherNightScale(night.otherNight) }),
  }
}

/**
 * Each edition's night sheet only orders its own characters, so a script that mixes
 * editions can wake them in the wrong order. The character data has one order for all
 * of them: when the script mixes editions, every character it covers takes its place
 * from there (only the place: who wakes, the text and the rules stay as they are).
 */
function applyOneNightOrder(roles: Role[], library: CharacterLibrary): void {
  const editions = new Set(roles.map((r) => builtInEdition(r.id) ?? library.characters.get(r.id)?.edition ?? 'homebrew'))
  if (editions.size < 2) return
  for (const role of roles) {
    const lib = library.characters.get(role.id)
    if (!lib) continue
    if (role.firstNight && lib.firstNight) role.firstNight = lib.firstNight
    if (role.otherNight && lib.otherNight) role.otherNight = lib.otherNight
  }
}

/** Night order, lines and rules for a built-in edition's character id. */
function editionExtras(id: string): Partial<Role> {
  const c = EDITION_CHARACTERS[id]
  if (!c) return {}
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { id: _id, name: _name, teamId: _team, ability: _ability, ...rest } = editionRole(id, c)
  return rest
}

// The official characters the ability reader learns from (built once, when first needed).
let referenceCache: Reference[] | null = null
function references(): Reference[] {
  if (!referenceCache) {
    referenceCache = buildReferences(officialScripts.flatMap((s) => s.roles))
  }
  return referenceCache
}

/** "targetToken" and "usedLabels" from our own format. */
function readTokenRules(r: Record<string, unknown>): Partial<Role> {
  const out: Partial<Role> = {}
  if (isObject(r.targetToken)) {
    const label = cleanText(r.targetToken.label, MAX_TOKEN_LABEL)
    const until = r.targetToken.until
    if (label && (until === 'dawn' || until === 'dusk' || until === 'replaced' || until === 'never')) out.targetToken = { label, until }
  }
  if (isObject(r.usedLabels)) {
    const save = cleanText(r.usedLabels.save, MAX_TOKEN_LABEL)
    const kill = cleanText(r.usedLabels.kill, MAX_TOKEN_LABEL)
    if (save || kill) out.usedLabels = { ...(save && { save }), ...(kill && { kill }) }
  }
  return out
}
