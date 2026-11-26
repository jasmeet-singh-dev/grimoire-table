import type { Role, Script } from '../types'
import { shuffle } from './random'

export interface SetupCounts {
  townsfolk: number
  outsiders: number
  minions: number
  demons: number
}

// Standard storyteller-script setup, by number of players (travellers not counted).
// Some characters change these numbers during setup, so treat them as the starting point.
const TABLE: Record<number, SetupCounts> = {
  5: { townsfolk: 3, outsiders: 0, minions: 1, demons: 1 },
  6: { townsfolk: 3, outsiders: 1, minions: 1, demons: 1 },
  7: { townsfolk: 5, outsiders: 0, minions: 1, demons: 1 },
  8: { townsfolk: 5, outsiders: 1, minions: 1, demons: 1 },
  9: { townsfolk: 5, outsiders: 2, minions: 1, demons: 1 },
  10: { townsfolk: 7, outsiders: 0, minions: 2, demons: 1 },
  11: { townsfolk: 7, outsiders: 1, minions: 2, demons: 1 },
  12: { townsfolk: 7, outsiders: 2, minions: 2, demons: 1 },
  13: { townsfolk: 9, outsiders: 0, minions: 3, demons: 1 },
  14: { townsfolk: 9, outsiders: 1, minions: 3, demons: 1 },
  15: { townsfolk: 9, outsiders: 2, minions: 3, demons: 1 },
}

/** True for Clocktower-style scripts (Townsfolk and Demons), which have setup counts and bluffs. */
export function isClocktower(script: Script): boolean {
  const teamIds = new Set(script.teams.map((t) => t.id))
  return teamIds.has('townsfolk') && teamIds.has('demons')
}

/** Setup counts for a Clocktower-style script, or null for other games (or under 5 players). */
export function setupCounts(script: Script, playerCount: number): SetupCounts | null {
  if (!isClocktower(script)) return null
  if (!Number.isFinite(playerCount) || playerCount < 5) return null
  return TABLE[Math.min(15, Math.floor(playerCount))]
}

// The bag: which character tokens go out, and checking it against the rules.

export interface TeamTarget {
  teamId: string
  label: string
  min: number
  max: number
  count: number // how many are in the bag now
}

export interface SetupPlan {
  targets: TeamTarget[]
  notes: string[]
  total: number
}

/** Bag entries: a role id per token. The Drunk's (or Lunatic's) fake token is kept separately. */
export type Bag = string[]
export type ShownTokens = Record<string, string> // real role id → token they are shown

// Moderated games (Werewolf, Mafia): an evil team that kills at night and a town that
// lynches by day. Their teams go by different names.
const EVIL_TEAMS = ['werewolves', 'mafia']

/** Werewolf-style scripts (Werewolf, Mafia): a moderator, night kills, day lynches. */
export function isWerewolfStyle(script: Script): boolean {
  return script.teams.some((t) => EVIL_TEAMS.includes(t.id))
}
/** The killing team of a moderated game: the Werewolves, or the Mafia. */
export function evilTeamId(script: Script): string {
  return script.teams.find((t) => EVIL_TEAMS.includes(t.id))?.id ?? script.teams.find((t) => t.alignment === 'evil')?.id ?? 'werewolves'
}
/** The town of a moderated game: the Villagers, or the Town. */
function goodTeamId(script: Script): string {
  return script.teams.find((t) => t.alignment === 'good')?.id ?? 'villagers'
}
/** How to talk about the teams: "a Werewolf" / "in the Mafia", "the Villagers" / "the Town". */
export function teamWords(script: Script): { evilOne: string; evilMany: string; evilA: string; goodMany: string } {
  const evil = script.teams.find((t) => t.id === evilTeamId(script))
  const good = script.teams.find((t) => t.id === goodTeamId(script))
  if (evil?.id === 'werewolves') return { evilOne: 'Werewolf', evilMany: 'Werewolves', evilA: 'a Werewolf', goodMany: good?.label ?? 'Villagers' }
  const many = evil?.label ?? 'Evil'
  return { evilOne: `member of the ${many}`, evilMany: `the ${many}`, evilA: `in the ${many}`, goodMany: good?.label ? `the ${good.label}` : 'the Town' }
}
/** How many of this character the setup table asks for, or undefined if it has no table. */
function setupCountFor(role: Role, players: number): number | undefined {
  const rows = role.setupCount?.table
  if (!rows?.length) return undefined
  return [...rows].sort((x, y) => x.from - y.from).filter((r) => r.from <= players).at(-1)?.count ?? rows[0].count
}

/**
 * Werewolves for this many players: the Werewolf card's table when the script has one
 * (5+: 1, 7+: 2, 12+: 3, 19+: 4), otherwise one per 4 players.
 */
export function werewolfCount(players: number, script?: Script): number {
  const evil = script ? evilTeamId(script) : 'werewolves'
  const wolf = script?.roles.find((r) => r.teamId === evil && r.setupCount)
  return (wolf && setupCountFor(wolf, players)) ?? Math.max(1, Math.floor(players / 4))
}

/** All the Outsider changes the bag could add up to (Godfather can go either way). */
function outsiderShifts(script: Script, bag: Bag, withAdds = true): number[] {
  let sums = [0]
  for (const id of new Set(bag)) {
    const role = script.roles.find((r) => r.id === id)
    const options = role?.setupOutsiders
    if (options?.length) sums = sums.flatMap((s) => options.map((o) => s + o))
    // "[+the X]": an added Outsider in place of a Townsfolk (none if it was drawn anyway).
    for (const add of withAdds ? (role?.setupAdds ?? []) : []) {
      if (script.roles.find((r) => r.id === add)?.teamId === 'outsiders') sums = [...new Set(sums.flatMap((s) => [s, s + 1]))]
    }
  }
  return sums
}

function countByTeam(script: Script, bag: Bag, teamId: string): number {
  return bag.filter((id) => script.roles.find((r) => r.id === id)?.teamId === teamId).length
}

/**
 * How many of each team the bag should hold for this many players.
 * Storyteller scripts: the standard table, adjusted by characters that add Outsiders.
 * Werewolf: one Werewolf per 4 players, the rest Villagers (or Solo roles).
 */
export function setupPlan(script: Script, players: number, bag: Bag): SetupPlan {
  const notes: string[] = []
  const team = (id: string) => script.teams.find((t) => t.id === id)

  if (isClocktower(script)) {
    const base = setupCounts(script, players)
    if (!base) return { targets: [], notes: ['This script needs at least 5 players.'], total: players }
    const extra = Math.max(0, players - 15)
    if (extra > 0) notes.push(`Over 15 players: the ${extra} extra are usually Travellers; here they count as Townsfolk.`)
    const shifts = outsiderShifts(script, bag)
    const lo = Math.min(...shifts)
    const hi = Math.max(...shifts)
    for (const id of new Set(bag)) {
      const role = script.roles.find((r) => r.id === id)
      for (const add of role?.setupAdds ?? []) {
        const added = script.roles.find((r) => r.id === add)
        if (added) notes.push(`${role!.name}: the ${added.name} must be in play (in place of a Townsfolk).`)
      }
      if (role?.setupOutsiders?.length) {
        const text = role.setupOutsiders.map((n) => (n > 0 ? `+${n}` : `${n}`)).join(' or ')
        notes.push(`${role.name}: ${text} Outsider${role.setupOutsiders.some((n) => Math.abs(n) !== 1) ? 's' : ''}.`)
      }
    }
    const outMin = Math.max(0, base.outsiders + lo)
    const outMax = Math.max(0, base.outsiders + hi)
    const fixed = base.minions + base.demons
    const rows: [string, number, number][] = [
      ['townsfolk', players - fixed - outMax, players - fixed - outMin],
      ['outsiders', outMin, outMax],
      ['minions', base.minions, base.minions],
      ['demons', base.demons, base.demons],
    ]
    return {
      total: players,
      notes,
      targets: rows
        .filter(([id]) => team(id))
        .map(([id, min, max]) => ({ teamId: id, label: team(id)!.label, min, max, count: countByTeam(script, bag, id) })),
    }
  }

  if (isWerewolfStyle(script)) {
    const E = evilTeamId(script)
    const wolves = werewolfCount(players, script)
    const others = script.teams.filter((t) => t.id !== E)
    const otherCount = others.reduce((n, t) => n + countByTeam(script, bag, t.id), 0)
    const words = teamWords(script)
    notes.push(
      E === 'werewolves'
        ? `${wolves} ${wolves > 1 ? 'Werewolves' : 'Werewolf'} for ${players} players. Fill the rest with Villagers and special roles.`
        : `${wolves} in ${words.evilMany} for ${players} players (special ${team(E)?.label} roles take one of these seats). Fill the rest with ${words.goodMany} and special roles.`,
    )
    for (const r of script.roles.filter((x) => x.setupCount && x.teamId !== E)) {
      const n = setupCountFor(r, players)
      notes.push(`${r.name}: ${n}${r.setupCount?.optional ? ' if you use them' : ''}.`)
    }
    return {
      total: players,
      notes,
      targets: [
        { teamId: E, label: team(E)!.label, min: wolves, max: wolves, count: countByTeam(script, bag, E) },
        { teamId: others.map((t) => t.id).join('+'), label: others.map((t) => t.label).join(' + '), min: players - wolves, max: players - wolves, count: otherCount },
      ],
    }
  }

  return { total: players, notes: ['Pick one character per player.'], targets: [] }
}

/** Everything wrong with the bag, in plain words. Empty means it is ready to deal. */
export function bagProblems(script: Script, players: number, bag: Bag, shown: ShownTokens): string[] {
  const problems: string[] = []
  const plan = setupPlan(script, players, bag)
  if (bag.length !== players) {
    problems.push(`The bag has ${bag.length} token${bag.length === 1 ? '' : 's'} for ${players} players.`)
  }
  for (const t of plan.targets) {
    if (t.count < t.min || t.count > t.max) {
      const want = t.min === t.max ? `${t.min}` : `${t.min} to ${t.max}`
      problems.push(`${t.label}: ${t.count} in the bag, should be ${want}.`)
    }
  }
  // Characters with their own count (Seer: 1, Masons: 2 or 3, if used).
  for (const role of script.roles.filter((r) => r.setupCount && r.teamId !== (isWerewolfStyle(script) ? evilTeamId(script) : 'werewolves'))) {
    const want = setupCountFor(role, players)
    const have = bag.filter((b) => b === role.id).length
    if (want === undefined || have === want || (role.setupCount?.optional && have === 0)) continue
    problems.push(`${role.name}: ${have} in the bag, should be ${want}${role.setupCount?.optional ? ' (or none)' : ''}.`)
  }
  if (isWerewolfStyle(script)) {
    const E = evilTeamId(script)
    const evil = bag.filter((id) => script.roles.find((r) => r.id === id)?.teamId === E)
    if (evil.length > 0 && !evil.some((id) => leadsKill(script, id))) {
      const killers = script.roles.filter((r) => r.teamId === E && (r.kills || r.id === 'godfather')).map((r) => r.name).join(' or ')
      problems.push(`The ${team(script, E)} needs someone to lead the kill: add ${killers}.`)
    }
  }
  for (const id of new Set(bag)) {
    const role = script.roles.find((r) => r.id === id)
    if (!role) continue
    if (!role.multiple && bag.filter((b) => b === id).length > 1) problems.push(`${role.name} is in the bag more than once.`)
    for (const add of role.setupAdds ?? []) {
      const added = script.roles.find((r) => r.id === add)
      if (added && !bag.includes(add)) problems.push(`The ${role.name} needs the ${added.name} in play: swap a Townsfolk for the ${added.name}.`)
    }
    if (role.seesAs) {
      const fake = script.roles.find((r) => r.id === shown[id])
      if (!fake) problems.push(`Choose which ${role.seesAs === 'demons' ? 'Demon' : 'Townsfolk'} the ${role.name} will think they are.`)
      else if (bag.includes(fake.id)) problems.push(`The ${role.name} can't be shown the ${fake.name}: it is in play.`)
    }
  }
  return problems
}

/** Can this evil character lead the night kill (a Mafioso or Werewolf, or the Godfather, who has the final say)? */
function leadsKill(script: Script, id: string): boolean {
  const role = script.roles.find((r) => r.id === id)
  return !!role && (!!role.kills || role.id === 'godfather')
}
const team = (script: Script, id: string) => script.teams.find((t) => t.id === id)?.label ?? id

/** Tokens the seesAs character could be shown: that team, not in the bag. */
export function shownChoices(script: Script, roleId: string, bag: Bag): Role[] {
  const team = script.roles.find((r) => r.id === roleId)?.seesAs
  return script.roles.filter((r) => r.teamId === team && !bag.includes(r.id))
}


/** A random bag that follows the plan (as far as the script has enough characters). */
export function randomBag(
  script: Script,
  players: number,
  random = Math.random,
  keep: string[] = [], // characters that must be in the bag (as far as the counts allow)
): { bag: Bag; shown: ShownTokens } {
  const ofTeam = (teamId: string) => script.roles.filter((r) => r.teamId === teamId)
  const kept = (teamId: string) => ofTeam(teamId).filter((r) => keep.includes(r.id))
  // Kept characters of this team first, then random ones.
  const take = (teamId: string, n: number) =>
    [...shuffle(kept(teamId), random), ...shuffle(ofTeam(teamId).filter((r) => !keep.includes(r.id)), random)]
      .slice(0, Math.max(0, n))
      .map((r) => r.id)
  let bag: Bag

  if (isClocktower(script)) {
    const base = setupCounts(script, players)
    if (!base) return { bag: [], shown: {} }
    bag = [...take('demons', base.demons), ...take('minions', base.minions)]
    // A Baron (etc.) changes the Outsider count; pick one option when there is a choice.
    // (An added character is swapped in below, so it isn't counted here.)
    const shifts = outsiderShifts(script, bag, false)
    const shift = shifts[Math.floor(random() * shifts.length)]
    const outsiders = Math.min(ofTeam('outsiders').length, Math.max(0, base.outsiders + shift))
    bag.push(...take('outsiders', outsiders))
    bag.push(...take('townsfolk', players - bag.length))
    // "[+the X]": a character this bag brings in takes a Townsfolk's place.
    for (const id of [...bag]) {
      for (const add of script.roles.find((r) => r.id === id)?.setupAdds ?? []) {
        if (bag.includes(add) || !script.roles.some((r) => r.id === add)) continue
        const swap = bag.findIndex((b, i) => i >= 0 && b !== id && !keep.includes(b) && script.roles.find((r) => r.id === b)?.teamId === 'townsfolk')
        if (swap >= 0) bag[swap] = add
      }
    }
  } else if (isWerewolfStyle(script)) {
    const E = evilTeamId(script)
    const G = goodTeamId(script)
    const wolves = werewolfCount(players, script)
    const wolf = script.roles.find((r) => r.teamId === E && r.multiple) ?? ofTeam(E)[0]
    // The plain filler role: many allowed, no count table (the Villager, the Townsperson).
    const villager = script.roles.find((r) => r.teamId === G && r.multiple && !r.setupCount)
    // Special evil roles (the Godfather) take some of the evil seats, half the time each.
    const evilSpecials = shuffle(ofTeam(E).filter((r) => !r.multiple), random).filter((r) => keep.includes(r.id) || random() < 0.5)
    bag = [...evilSpecials.slice(0, Math.max(0, wolves)).map((r) => r.id)]
    // Someone must lead the kill: when the specials fill every evil seat and none of them does
    // (a lone Roleblocker or Framer), the last one makes way for a plain Mafioso.
    if (wolf && bag.length > 0 && bag.length >= wolves && !bag.some((id) => leadsKill(script, id))) bag[bag.length - 1] = wolf.id
    while (bag.length < wolves && wolf) bag.push(wolf.id)
    // Required characters first (the Seer), then optional groups (Masons) half the time.
    for (const r of script.roles.filter((x) => x.setupCount && x.teamId !== E)) {
      const n = setupCountFor(r, players) ?? 0
      const room = players - bag.length - 1 // keep at least one other seat
      const wanted = !r.setupCount?.optional || keep.includes(r.id) || random() < 0.5
      if (n > 0 && n <= room && wanted) bag.push(...Array<string>(n).fill(r.id))
    }
    const pool = ofTeam(G).filter((r) => !r.multiple && !r.setupCount)
    const specials = [
      ...shuffle(pool.filter((r) => keep.includes(r.id)), random),
      ...shuffle(pool.filter((r) => !keep.includes(r.id)), random),
    ]
    const room = players - bag.length
    // Anywhere from none to most of the rest get a special role (varies, for variety);
    // the others are plain Villagers. Kept characters always fit in.
    const share = Math.round(room * random() * 0.8)
    const keptCount = pool.filter((r) => keep.includes(r.id)).length
    const specialCount = villager
      ? Math.min(specials.length, room, Math.max(keptCount, share))
      : Math.min(specials.length, room)
    bag.push(...specials.slice(0, specialCount).map((r) => r.id))
    while (villager && bag.length < players) bag.push(villager.id)
  } else {
    bag = shuffle(script.roles, random).slice(0, players).map((r) => r.id)
  }

  const shown: ShownTokens = {}
  for (const id of bag) {
    const choices = shownChoices(script, id, bag)
    if (choices.length > 0) shown[id] = choices[Math.floor(random() * choices.length)].id
  }
  return { bag: bag.slice(0, players), shown }
}

/** Hands the bag out at random, one token per seat (in seat order of the shuffled bag). */
export function dealOrder(bag: Bag, random = Math.random): Bag {
  return shuffle(bag, random)
}
