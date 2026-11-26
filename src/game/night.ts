import type { NightLine, Player, Role, Script } from '../types'

export interface TonightStep {
  id: string
  name: string
  roleId: string | null // null for steps like Dusk that are not a character
  order: number
  lines: NightLine[]
  // shown: this player only THINKS they have the character (e.g. the Drunk): wake them
  // as it, but their information can be wrong.
  holders: { playerId: string; seat: number; dead: boolean; shown: boolean; gained?: boolean }[]
  skip: string | null // why this step doesn't happen tonight, or null
  /**
   * Werewolf: the moderator calls every role every night, in play or not, alive or dead,
   * so the calls give nothing away. Such a step is called but nobody acts: this says why.
   */
  callOnly?: string
}

/** What happened today and tonight, which decides who wakes. */
export interface NightContext {
  executedToday?: string | null // the player executed in the day before this night
  diedToday?: string[] // everyone who died during that day (executed, shot, …)
  // Players killed tonight, with the wake order of the step that killed them.
  killedAt?: Map<string, number>
}

/**
 * Tonight's steps in wake order: the script's fixed steps (Dusk, Dawn, …) plus every
 * character that wakes tonight AND is held by a player (storyteller scripts: the Storyteller only
 * wakes characters in play). With `callEveryRole` (Werewolf), every role on the script is
 * called, in play or not. Night 1 uses the first-night order.
 */
export function tonightSteps(
  script: Script,
  players: Player[],
  nightNumber: number,
  ctx: NightContext = {},
): TonightStep[] {
  const first = nightNumber === 1
  const steps: TonightStep[] = []

  for (const step of script.nightSteps ?? []) {
    const order = first ? step.firstNight : step.otherNight
    if (order === undefined) continue
    steps.push({
      id: step.id,
      name: step.name,
      roleId: null,
      order,
      lines: (first ? step.firstNightLines : step.otherNightLines) ?? [],
      holders: [],
      skip: null,
    })
  }

  for (const role of script.roles) {
    const order = first ? role.firstNight : role.otherNight
    if (order === undefined) continue
    const holders = players
      .map((p, i) => ({ p, seat: i + 1 }))
      // (The Lunatic only thinks they are the Demon: they wake in their own step, never the Demon's.)
      .filter(({ p }) => p.roleId === role.id || (p.shownRoleId === role.id && script.roles.find((r) => r.id === p.roleId)?.seesAs !== 'demons') || script.roles.find((r) => r.id === p.roleId)?.wakesWith === role.id || hasGained(p, role.id))
      .map(({ p, seat }) => ({ playerId: p.id, seat, dead: p.dead, shown: p.roleId !== role.id && !hasGained(p, role.id), ...(hasGained(p, role.id) && { gained: true }) }))
    if (holders.length === 0) {
      if (script.callEveryRole) steps.push({ id: role.id, name: role.name, roleId: role.id, order, lines: (first ? role.firstNightLines : role.otherNightLines) ?? [], holders, skip: null, callOnly: 'Not in play' })
      continue
    }
    const skip = skipReason(script, players, role, holders, order, ctx, first)
    steps.push({
      // Werewolf: a role that can't act is still called, so nobody learns why it's quiet.
      ...(script.callEveryRole && skip ? { skip: null, callOnly: skip } : { skip }),
      id: role.id,
      name: role.name,
      roleId: role.id,
      order,
      lines: (first ? role.firstNightLines : role.otherNightLines) ?? [],
      holders,
    })
  }

  return steps.sort((a, b) => a.order - b.order)
}

/** This player gained that character's ability (the Prodigy's "Gained ability" token). */
function hasGained(p: Player, roleId: string): boolean {
  return p.tokens.some((t) => t.label === 'Gained ability' && t.roleId === roleId)
}

/** True when the script says nothing about who wakes when (e.g. a bare imported list). */
export function hasNightOrder(script: Script): boolean {
  return script.roles.some((r) => r.firstNight !== undefined || r.otherNight !== undefined)
}

/** Why a character doesn't wake tonight (dead, or their condition isn't met). */
function skipReason(
  script: Script,
  players: Player[],
  role: Role,
  holders: TonightStep['holders'],
  order: number,
  ctx: NightContext,
  first = false,
): string | null {
  const killed = ctx.killedAt ?? new Map<string, number>()
  // A once-per-game ability that's been used: they don't wake for it any more.
  if (role.oncePerGame) {
    const alive = holders.filter((h) => !h.dead).map((h) => players.find((p) => p.id === h.playerId))
    if (alive.length > 0 && alive.every((p) => p?.tokens.some((t) => t.label === 'Ability used'))) return 'Ability already used'
  }
  if (role.wakeIf === 'died-tonight') {
    return holders.some((h) => killed.has(h.playerId)) ? null : `Only if the ${role.name} dies tonight`
  }
  if (role.wakeIf === 'execution-today') {
    return ctx.executedToday ? null : 'Nobody was executed today'
  }
  // A gained ability to keep or lose (the Prodigy): nothing to decide until one is gained.
  if (role.mightLose && !first) {
    const gained = holders.some((h) => players.find((p) => p.id === h.playerId)?.tokens.some((t) => t.label === 'Gained ability'))
    if (!gained) return 'Has not gained an ability yet'
  }
  if (role.wakeIf === 'outsider-died-today' && !first && holders.some((h) => !h.dead)) {
    const outsiderDied = (ctx.diedToday ?? []).some((id) => script.roles.find((r) => r.id === players.find((p) => p.id === id)?.roleId)?.teamId === 'outsiders')
    if (!outsiderDied) return 'No Outsider died today'
  }
  if (role.wakeIf === 'demon-died') {
    const executed = players.find((p) => p.id === ctx.executedToday)
    const wasDemon = script.roles.find((r) => r.id === executed?.roleId)?.teamId === 'demons'
    const alive = players.filter((p) => !p.dead).length
    if (!wasDemon) return 'The Demon did not die today'
    if (alive < 5) return 'Fewer than 5 players alive'
    return null
  }
  // Dead players have no ability, and nor does anyone killed earlier tonight (and not
  // saved before their turn). Exception: a Nurse or Witch who is tonight's victim still
  // wakes, because they may save themselves.
  const killedBefore = (h: TonightStep['holders'][number]) => (killed.get(h.playerId) ?? Infinity) < order
  const out = (h: TonightStep['holders'][number]) => h.dead || (killedBefore(h) && !role.saves)
  if (holders.every(out)) return holders.some((h) => !h.dead) ? 'Killed earlier tonight' : 'Dead: no ability'
  return null
}
