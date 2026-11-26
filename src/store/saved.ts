// Reading the game back from browser storage. Anything stored there might be old,
// half-written or edited by hand, so every field is checked and anything that does
// not fit is dropped or replaced with a safe default. The app then always starts
// in a valid state, even from a damaged save.

import type { Death, Execution, NightAction, Shot } from './gameStore'
import type { Alignment, NightLine, NightStep, Player, Role, Script, Team, Token } from '../types'
import type { Phase } from '../game/phase'
import { safeImageUrl } from '../utils/imageUrl'
import type { Guess } from '../game/blockRules'
import type { TrialVote } from '../game/trial'
import type { Nomination } from '../game/voting'

export interface SavedGame {
  scriptId: string
  players: Player[]
  importedScripts: Script[]
  labelOverrides: Record<string, Record<string, 1 | 0 | -1>>
  phase: Phase
  nominations: Nomination[]
  executions: Execution[]
  nightLog: NightAction[]
  deaths: Death[]
  demonBluffs: (string | null)[]
  bag: string[]
  bagShown: Record<string, string>
  winner: 'good' | 'evil' | null
  trialVotes: TrialVote[]
  hunterShots: Record<string, string | null>
  redHerringId: string | null
  shots: Shot[]
  guesses?: Guess[]
  mayorRule?: boolean // Werewolf option: the village elects a Mayor
  mayorId?: string | null
  oneVotePerDay?: boolean // Werewolf option: one vote per player per day
}

const MIN_PLAYERS = 5
const MAX_PLAYERS = 20

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown, max = 500): string | null => (typeof v === 'string' ? Array.from(v).slice(0, max).join('') : null)
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const ALIGNMENTS: Alignment[] = ['good', 'evil', 'other']

function lines(v: unknown): NightLine[] | undefined {
  const out = list(v)
    .filter(isObj)
    .map((l) => ({ kind: l.kind === 'say' ? 'say' : 'do', text: str(l.text) ?? '' }) as NightLine)
    .filter((l) => l.text !== '')
  return out.length ? out : undefined
}

function night(o: Obj): Partial<NightStep> {
  const n: Partial<NightStep> = {}
  const first = num(o.firstNight)
  const other = num(o.otherNight)
  if (first !== undefined) n.firstNight = first
  if (other !== undefined) n.otherNight = other
  const fl = lines(o.firstNightLines)
  const ol = lines(o.otherNightLines)
  if (fl) n.firstNightLines = fl
  if (ol) n.otherNightLines = ol
  return n
}

/** An imported script from storage, or null if it is not usable. */
export function restoreScript(v: unknown): Script | null {
  if (!isObj(v)) return null
  const id = str(v.id, 80)
  const name = str(v.name, 80)
  if (!id || !id.startsWith('imported-') || !name) return null
  const teams: Team[] = list(v.teams)
    .filter(isObj)
    .map((t) => ({ id: str(t.id, 40) ?? '', label: str(t.label, 40) ?? '', alignment: t.alignment as Alignment }))
    .filter((t) => t.id && t.label && ALIGNMENTS.includes(t.alignment))
  const teamIds = new Set(teams.map((t) => t.id))
  const roles: Role[] = list(v.roles)
    .filter(isObj)
    .map((r) => {
      const role: Role = { id: str(r.id, 40) ?? '', name: str(r.name, 40) ?? '', teamId: str(r.teamId, 40) ?? '' }
      const ability = str(r.ability, 300)
      if (ability) role.ability = ability
      const reminders = list(r.reminders).map((x) => str(x, 30)).filter((x): x is string => !!x)
      if (reminders.length) role.reminders = reminders.slice(0, 10)
      const image = safeImageUrl(r.image)
      const imageEvil = safeImageUrl(r.imageEvil)
      if (image) role.image = image
      if (image && imageEvil) role.imageEvil = imageEvil
      Object.assign(role, night(r))
      const targets = num(r.nightTargets)
      if (targets !== undefined) role.nightTargets = Math.max(0, Math.min(5, Math.floor(targets)))
      if (r.kills === true) role.kills = true
      if (r.multiple === true) role.multiple = true
      const shifts = list(r.setupOutsiders).map(num).filter((x): x is number => x !== undefined)
      if (shifts.length) role.setupOutsiders = shifts
      const seesAs = str(r.seesAs, 40)
      if (seesAs) role.seesAs = seesAs
      if (r.oncePerGame === true) role.oncePerGame = true
      if (r.deflects === true) role.deflects = true
      if (r.readFromAbility === true) role.readFromAbility = true
      if (r.nominationTrap === true) role.nominationTrap = true
      if (isObj(r.gainsOnNomination)) {
        const by = str(r.gainsOnNomination.by, 40)
        role.gainsOnNomination = by ? { by } : {}
      }
      if (r.mightLose === true) role.mightLose = true
      if (r.appearsGood === true) role.appearsGood = true
      const wakesWith = str(r.wakesWith, 40)
      if (wakesWith) role.wakesWith = wakesWith
      if (r.gainsExecuted === true) role.gainsExecuted = true
      const adds = list(r.setupAdds).map((x) => str(x, 40)).filter((x): x is string => !!x)
      if (adds.length) role.setupAdds = adds.slice(0, 5)
      if (isObj(r.transforms) && str(r.transforms.from, 40)) role.transforms = { from: str(r.transforms.from, 40)! }
      if (r.minionsLearn === true) role.minionsLearn = true
      if (r.madness === 'pick' || r.madness === 'self') role.madness = r.madness
      const pickLabels = list(r.pickLabels).map((x) => str(x, 30)).filter((x): x is string => !!x)
      if (pickLabels.length) role.pickLabels = pickLabels.slice(0, 5)
      if (r.gainsChosenCharacter === 'good' || r.gainsChosenCharacter === 'any') role.gainsChosenCharacter = r.gainsChosenCharacter
      if (r.dayKill === 'demon') role.dayKill = 'demon'
      if (r.passesOn === true) role.passesOn = true
      if (r.registers === 'evil' || r.registers === 'good') role.registers = r.registers
      if (isObj(r.targetToken)) {
        const label = str(r.targetToken.label, 30)
        const until = r.targetToken.until
        if (label && (until === 'dawn' || until === 'dusk' || until === 'replaced' || until === 'never')) role.targetToken = { label, until }
      }
      if (isObj(r.usedLabels)) {
        const save = str(r.usedLabels.save, 30)
        const kill = str(r.usedLabels.kill, 30)
        if (save || kill) role.usedLabels = { ...(save && { save }), ...(kill && { kill }) }
      }
      const pairTeam = str(r.pairTeam, 40)
      if (pairTeam) role.pairTeam = pairTeam
      if (r.label === 1 || r.label === 0 || r.label === -1) role.label = r.label
      if (r.notSelf === true) role.notSelf = true
      if (r.notTravellers === true) role.notTravellers = true
      if (r.onDeath === 'shoot') role.onDeath = 'shoot'
      const killsFrom = num(r.killsFrom)
      if (killsFrom !== undefined && killsFrom >= 1) role.killsFrom = Math.floor(killsFrom)
      if (isObj(r.setupCount)) {
        const table = list(r.setupCount.table)
          .filter(isObj)
          .map((row) => ({ from: num(row.from) ?? -1, count: num(row.count) ?? -1 }))
          .filter((row) => row.from >= 0 && row.count >= 0)
        if (table.length) role.setupCount = { ...(r.setupCount.optional === true && { optional: true }), table }
      }
      if (r.wakeIf === 'died-tonight' || r.wakeIf === 'execution-today' || r.wakeIf === 'demon-died' || r.wakeIf === 'outsider-died-today') role.wakeIf = r.wakeIf
      if (r.protects === 'demon' || r.protects === 'killers') role.protects = r.protects
      if (r.safeFrom === 'demon') role.safeFrom = 'demon'
      if (r.saves === true) role.saves = true
      const saveLimit = num(r.saveLimit)
      if (saveLimit !== undefined && saveLimit >= 0) role.saveLimit = Math.floor(saveLimit)
      const killLimit = num(r.killLimit)
      if (killLimit !== undefined && killLimit >= 0) role.killLimit = Math.floor(killLimit)
      const infos = ['executed-character', 'target-character', 'any-demon', 'evil-neighbours', 'evil-pairs', 'is-evil', 'shows-pair', 'outsiders-in-play', 'good-and-evil', 'snake-charm', 'marked-character', 'different-type', 'lunatic']
      if (typeof r.nightInfo === 'string' && infos.includes(r.nightInfo)) role.nightInfo = r.nightInfo as Role['nightInfo']
      return role
    })
    .filter((r) => r.id && r.name && teamIds.has(r.teamId))
  if (roles.length === 0) return null
  const script: Script = { id, name, teams, roles }
  if (v.ghostVotes === true) script.ghostVotes = true
  if (v.voting === 'plurality' || v.voting === 'threshold' || v.voting === 'majority') script.voting = v.voting
  if (v.dayStyle === 'trial' || v.dayStyle === 'seconded') script.dayStyle = v.dayStyle
  if (v.callEveryRole === true) script.callEveryRole = true
  if (v.deathsAt === 'dawn' || v.deathsAt === 'immediate') script.deathsAt = v.deathsAt
  const steps = list(v.nightSteps)
    .filter(isObj)
    .map((s) => ({ ...night(s), id: str(s.id, 40) ?? '', name: str(s.name, 40) ?? '' }))
    .filter((s) => s.id && s.name)
  if (steps.length) script.nightSteps = steps
  const intro = lines(v.introduction)
  if (intro) script.introduction = intro
  const aids = list(v.aids).filter(isObj).flatMap((a) => {
    const aid = { id: str(a.id, 40) ?? '', name: str(a.name, 40) ?? '', kind: a.kind === 'loric' ? 'loric' as const : 'fabled' as const }
    const ability = str(a.ability, 300)
    return aid.id && aid.name && (a.kind === 'fabled' || a.kind === 'loric') ? [{ ...aid, ...(ability && { ability }) }] : []
  })
  if (aids.length) script.aids = aids.slice(0, 20)
  return script
}

function restorePhase(v: unknown): Phase {
  if (isObj(v) && (v.kind === 'night' || v.kind === 'day')) {
    const n = num(v.number)
    if (n !== undefined && Number.isInteger(n) && n >= 1) return { kind: v.kind, number: n }
  }
  return { kind: 'setup' }
}

/**
 * Turns whatever was saved into a valid game, using the defaults for anything
 * missing or broken. builtIn are the scripts that come with the app.
 */
export function restoreSaved(saved: unknown, builtIn: Script[], defaults: SavedGame): SavedGame {
  if (!isObj(saved)) return defaults

  // Imported scripts first: they are kept even if the rest of the game is unusable.
  const importedScripts: Script[] = []
  for (const raw of list(saved.importedScripts)) {
    const script = restoreScript(raw)
    if (script && !importedScripts.some((s) => s.id === script.id)) importedScripts.push(script)
  }
  const all = [...builtIn, ...importedScripts]
  // Your count values: only for scripts and characters that still exist.
  const labelOverrides: SavedGame['labelOverrides'] = {}
  if (isObj(saved.labelOverrides)) {
    for (const [sid, map] of Object.entries(saved.labelOverrides)) {
      const sc = all.find((x) => x.id === sid)
      if (!sc || !isObj(map)) continue
      const clean: Record<string, 1 | 0 | -1> = {}
      for (const [rid, v] of Object.entries(map)) {
        if (sc.roles.some((r) => r.id === rid) && (v === 1 || v === 0 || v === -1)) clean[rid] = v
      }
      if (Object.keys(clean).length) labelOverrides[sid] = clean
    }
  }
  const scriptIdRaw = str(saved.scriptId, 80)
  const script = all.find((s) => s.id === scriptIdRaw)
  if (!script) return { ...defaults, importedScripts, labelOverrides }
  const roleIds = new Set(script.roles.map((r) => r.id))
  const role = (v: unknown) => {
    const id = str(v, 40)
    return id && roleIds.has(id) ? id : null
  }

  // Seats
  const seen = new Set<string>()
  const players: Player[] = []
  for (const p of list(saved.players)) {
    if (!isObj(p)) continue
    const id = str(p.id, 80)
    if (!id || seen.has(id)) continue
    seen.add(id)
    const roleId = role(p.roleId)
    const shown = role(p.shownRoleId)
    const tokens: Token[] = list(p.tokens)
      .filter(isObj)
      .map((t) => ({ id: str(t.id, 80) ?? '', label: str(t.label, 30) ?? '', roleId: role(t.roleId) }))
      .filter((t) => t.id && t.label.trim())
      .slice(0, 12)
    const dead = p.dead === true
    players.push({
      id,
      name: str(p.name, 24) ?? '',
      roleId,
      shownRoleId: shown && shown !== roleId ? shown : null,
      alignment: p.alignment === 'good' || p.alignment === 'evil' ? p.alignment : null,
      dead,
      ghostVoteUsed: dead && p.ghostVoteUsed === true,
      tokens,
      note: str(p.note, 500) ?? '',
      ...((p.registersAs === 'good' || p.registersAs === 'minion' || p.registersAs === 'demon') && { registersAs: p.registersAs }),
    })
  }
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
    return { ...defaults, importedScripts, labelOverrides, scriptId: script.id }
  }
  const ids = new Set(players.map((p) => p.id))
  const pid = (v: unknown) => {
    const id = str(v, 80)
    return id && ids.has(id) ? id : null
  }

  // Day records: only entries about seats that still exist, one per rule.
  const nominations: Nomination[] = []
  for (const n of list(saved.nominations).filter(isObj)) {
    const day = num(n.day)
    const id = str(n.id, 80)
    const nominatorId = pid(n.nominatorId)
    const nomineeId = pid(n.nomineeId)
    if (!id || !day || !nominatorId || !nomineeId) continue
    const sameDay = nominations.filter((x) => x.day === day)
    if (sameDay.some((x) => x.nominatorId === nominatorId || x.nomineeId === nomineeId)) continue
    const voterIds = [...new Set(list(n.voterIds).map(pid).filter((x): x is string => x !== null))]
    const seconderId = pid(n.seconderId)
    nominations.push({ id, day, nominatorId, nomineeId, voterIds, ...(seconderId && { seconderId }) })
  }
  const executions: Execution[] = []
  for (const e of list(saved.executions).filter(isObj)) {
    const day = num(e.day)
    if (!day || executions.some((x) => x.day === day)) continue
    executions.push({ day, playerId: e.playerId === null ? null : pid(e.playerId) })
  }
  const nightLog: NightAction[] = list(saved.nightLog)
    .filter(isObj)
    .map((a) => ({
      night: num(a.night) ?? 0,
      stepId: str(a.stepId, 40) ?? '',
      targetIds: list(a.targetIds).map(pid).filter((x): x is string => x !== null).slice(0, 5),
      note: str(a.note, 300) ?? '',
      ...(typeof a.shownRoleId === 'string' && role(a.shownRoleId) && { shownRoleId: role(a.shownRoleId)! }),
      ...(typeof a.bounceTo === 'string' && pid(a.bounceTo) && { bounceTo: pid(a.bounceTo)! }),
      ...(typeof a.passTo === 'string' && pid(a.passTo) && { passTo: pid(a.passTo)! }),
      ...(Array.isArray(a.savedIds) && {
        savedIds: list(a.savedIds).map(pid).filter((x): x is string => x !== null),
      }),
    }))
    .filter((a) => a.night >= 1 && a.stepId)
  const deaths: Death[] = list(saved.deaths)
    .filter(isObj)
    .map((d) => ({ playerId: pid(d.playerId), phase: restorePhase(d.phase), cause: str(d.cause, 80) ?? '' }))
    .filter((d): d is Death => d.playerId !== null)

  const bluffs = list(saved.demonBluffs).map(role)
  const demonBluffs = [0, 1, 2].map((i) => bluffs[i] ?? null)
  const bag = list(saved.bag).map(role).filter((x): x is string => x !== null).slice(0, MAX_PLAYERS)
  const bagShown: Record<string, string> = {}
  if (isObj(saved.bagShown)) {
    for (const [k, v] of Object.entries(saved.bagShown)) {
      const real = role(k)
      const fake = role(v)
      if (real && fake && real !== fake) bagShown[real] = fake
    }
  }

  const trialVotes: TrialVote[] = list(saved.trialVotes)
    .filter(isObj)
    .map((v) => ({ day: num(v.day) ?? 0, voterId: pid(v.voterId) ?? '', nomineeId: pid(v.nomineeId) ?? '' }))
    .filter((v) => v.day >= 1 && v.voterId && v.nomineeId)
  const hunterShots: Record<string, string | null> = {}
  if (isObj(saved.hunterShots)) {
    for (const [k, v] of Object.entries(saved.hunterShots)) {
      const hunter = pid(k)
      if (hunter) hunterShots[hunter] = v === null ? null : pid(v)
    }
  }

  return {
    scriptId: script.id,
    players,
    trialVotes,
    hunterShots,
    redHerringId: pid(saved.redHerringId),
    mayorRule: saved.mayorRule === true,
    mayorId: pid(saved.mayorId),
    oneVotePerDay: saved.oneVotePerDay === true,
    shots: list(saved.shots)
      .filter(isObj)
      .map((x) => ({ day: num(x.day) ?? 0, shooterId: pid(x.shooterId) ?? '', targetId: pid(x.targetId) ?? '', killed: x.killed === true }))
      .filter((x) => x.day >= 1 && x.shooterId && x.targetId),
    guesses: list(saved.guesses)
      .filter(isObj)
      .map((x) => ({ day: num(x.day) ?? 0, guesserId: pid(x.guesserId) ?? '', targetId: pid(x.targetId) ?? '', roleId: str(x.roleId, 40) ?? '', counts: x.counts === true, right: x.right === true }))
      .filter((x) => x.day >= 1 && x.guesserId && x.targetId && x.roleId),
    importedScripts,
    labelOverrides,
    phase: restorePhase(saved.phase),
    nominations,
    executions,
    nightLog,
    deaths,
    demonBluffs,
    bag,
    bagShown,
    winner: saved.winner === 'good' || saved.winner === 'evil' ? saved.winner : null,
  }
}
