import type { NightAction } from '../store/gameStore'
import type { Player, Role, Script } from '../types'
import { registersDemon, registersEvil } from './registration'
import { evilTeamId, isWerewolfStyle, teamWords } from './setup'
import { normalizeCharacterId } from '../data/characters'

// What a night's choices add up to: who the killers picked, who is protected or
// saved, who dies at dawn, and the true answers for information characters.

const hasToken = (p: Player, label: string) => p.tokens.some((t) => t.label.toLowerCase() === label.toLowerCase())

/** The whole table, for poisoning that comes from where people sit (a Demon's neighbours). */
export interface Table {
  script: Script
  players: Player[]
}

/** Drunk or poisoned: their ability doesn't work (the Drunk only thinks they have it). With
 * the table, also poisoned by sitting next to a poisoning Demon (no token needed). */
export function isImpaired(p: Player, roleId: string, table?: Table): boolean {
  // Poisoned or drunk (storyteller scripts), or blocked tonight by a Roleblocker (Mafia).
  // (Having gained the ability, as the Prodigy or the Philosopher does, is having it.)
  const has = p.roleId === roleId || p.tokens.some((t) => t.label === 'Gained ability' && t.roleId === roleId)
  return !has || hasToken(p, 'Poisoned') || hasToken(p, 'Drunk') || hasToken(p, 'Blocked') || (!!table && noDashiiPoisoned(table.script, table.players).has(p.id))
}

const isRole = (p: Player, id: string) => !!p.roleId && normalizeCharacterId(p.roleId) === id

/**
 * A Demon whose poison reaches its two Townsfolk neighbours. The nearest Townsfolk
 * on each side, alive or dead (Outsiders, Minions and Travellers in between are skipped), so
 * it doesn't move when they die, only when characters change. None while that Demon is
 * dead, or drunk or poisoned itself.
 */
export function noDashiiPoisoned(script: Script, players: Player[]): Set<string> {
  const out = new Set<string>()
  const n = players.length
  const townsfolk = (p: Player) => script.roles.find((r) => r.id === p.roleId)?.teamId === 'townsfolk'
  players.forEach((nd, i) => {
    if (!isRole(nd, 'nodashii') || nd.dead || isImpaired(nd, nd.roleId!)) return
    for (const dir of [-1, 1]) {
      for (let step = 1; step < n; step++) {
        const p = players[(((i + dir * step) % n) + n) % n]
        if (p.id === nd.id) break
        if (townsfolk(p)) {
          out.add(p.id)
          break
        }
      }
    }
  })
  return out
}

/**
 * A Demon that makes Townsfolk information false. While it lives (and isn't drunk or
 * poisoned), a Townsfolk's information must be false, even if they are drunk or poisoned.
 */
export function vortoxInPlay(script: Script, players: Player[]): boolean {
  return players.some((p) => isRole(p, 'vortox') && !p.dead && !isImpaired(p, p.roleId!, { script, players }))
}

/** Living players who really have this character and whose ability works tonight. */
function workingHolders(script: Script, players: Player[], roleId: string): Player[] {
  return players.filter((p) => (p.roleId === roleId || p.tokens.some((t) => t.label === 'Gained ability' && t.roleId === roleId)) && !p.dead && !isImpaired(p, roleId, { script, players }))
}

const action = (log: NightAction[], night: number, stepId: string) =>
  log.find((a) => a.night === night && a.stepId === stepId)

/** Why this target survives the killer's attack tonight, or null if they don't. */
function protection(
  script: Script,
  players: Player[],
  log: NightAction[],
  night: number,
  killer: Role,
  targetId: string,
): string | null {
  const target = players.find((p) => p.id === targetId)
  if (!target) return null
  // "The Demon" means the evil killers: a script's Demon or the Werewolves.
  const byDemon = killer.teamId === 'demons' || (isWerewolfStyle(script) && killer.teamId === evilTeamId(script))
  // Their own character, or one they gained (from someone executed).
  const own = [target.roleId, ...target.tokens.filter((t) => t.label === 'Gained ability').map((t) => t.roleId)]
  const safe = script.roles.find((r) => own.includes(r.id) && r.safeFrom === 'demon' && !isImpaired(target, r.id, { script, players }))
  if (byDemon && safe) return `The ${safe.name} is safe from the Demon`
  for (const guard of script.roles.filter((r) => r.protects)) {
    if (guard.protects === 'demon' && !byDemon) continue
    const picked = action(log, night, guard.id)?.targetIds.includes(targetId)
    if (picked && workingHolders(script, players, guard.id).length > 0) return `Protected by the ${guard.name}`
  }
  for (const saver of script.roles.filter((r) => r.saves)) {
    const saved = action(log, night, saver.id)?.savedIds?.includes(targetId)
    if (saved && players.some((p) => p.roleId === saver.id && !p.dead)) return `Saved by the ${saver.name}`
  }
  return null
}

export interface Victim {
  playerId: string
  killerId: string
  cause: string
  survives: string | null // the reason they live, or null: they die at dawn
}

/** Everyone the killers picked tonight, and whether they die. */
export function tonightVictims(script: Script, players: Player[], log: NightAction[], night: number): Victim[] {
  const victims: Victim[] = []
  for (const killer of script.roles.filter((r) => r.kills)) {
    const picked = action(log, night, killer.id)?.targetIds ?? []
    // Werewolves don't kill on the first night (the moderator is their victim).
    if (picked.length === 0 || night < (killer.killsFrom ?? 1)) continue
    const holders = players.filter((p) => !p.dead && (p.roleId === killer.id || p.shownRoleId === killer.id || script.roles.find((r) => r.id === p.roleId)?.wakesWith === killer.id))
    // Only a Lunatic (who just thinks they are the Demon) chose: nobody dies.
    const onlyPretend = holders.length > 0 && holders.every((p) => p.roleId !== killer.id)
    const act = action(log, night, killer.id)
    for (const playerId of picked) {
      const target = players.find((p) => p.id === playerId)
      if (!target || target.dead) continue
      // The Demon chose themselves (and can pass it on): they die, and a Minion takes over.
      if (killer.passesOn && target.roleId === killer.id && !onlyPretend) {
        victims.push({ playerId, killerId: killer.id, cause: `Killed themselves (passed on the ${killer.name})`, survives: null })
        continue
      }
      const targetRole = script.roles.find((r) => r.id === target.roleId)
      // A sober Mayor attacked: the storyteller may have someone else die instead.
      const bounced = targetRole?.deflects && !isImpaired(target, targetRole.id, { script, players }) && act?.bounceTo
      const victimId = bounced ? act!.bounceTo! : playerId
      if (players.find((p) => p.id === victimId)?.dead) continue
      victims.push({
        playerId: victimId,
        killerId: killer.id,
        cause: bounced ? `Killed by the ${killer.name} (instead of the ${targetRole!.name})` : `Killed by the ${killer.name}`,
        survives: onlyPretend
          ? `Not really the ${killer.name} (they only think they are)`
          : protection(script, players, log, night, killer, victimId),
      })
    }
  }
  return victims
}

/** Saves (or kills) a character has already used on earlier nights. */
export function usedBefore(log: NightAction[], stepId: string, night: number, kind: 'saves' | 'kills'): number {
  return log
    .filter((a) => a.stepId === stepId && a.night < night)
    .reduce((n, a) => n + (kind === 'saves' ? (a.savedIds?.length ?? 0) : a.targetIds.length), 0)
}

// True answers for information characters (what an unimpaired player should learn).

export interface StepHint {
  text: string
  reveal?: { role: Role; title: string } // a character to show the player
  /** A wrong answer to give when the player is drunk or poisoned. */
  falseText?: string
  falseReveal?: { role: Role; title: string }
  /** The answer as it would be shown on screen ("2", "YES"), true and false. */
  answer?: string
  falseAnswer?: string
  /** A second character to show, to another player (the old Demon after a swap). */
  secondReveal?: { role: Role; title: string; to: string }
  /** Things to show the player full screen, each its own button ("THESE ARE YOUR MINIONS", 3 bluffs…). */
  shows?: { label: string; title: string; roles?: Role[]; detail?: string }[]
  /** The same, false: what to show when they are drunk or poisoned. */
  falseShows?: { label: string; title: string; roles?: Role[]; detail?: string }[]
  /** The hunter found their target: that player becomes this character. */
  becomes?: { playerId: string; roleId: string }
  /** A swapper picked the Demon: these two swap characters & alignments. */
  swap?: { charmerId: string; demonId: string }
}

function seatOf(players: Player[], id: string) {
  return players.findIndex((p) => p.id === id)
}

/** Nearest living neighbour on each side (skipping the dead), as neighbour info counts. */
export function aliveNeighbours(players: Player[], playerId: string): Player[] {
  const i = seatOf(players, playerId)
  if (i < 0) return []
  const out: Player[] = []
  for (const dir of [-1, 1]) {
    for (let step = 1; step < players.length; step++) {
      const p = players[(i + dir * step + players.length) % players.length]
      if (p.id === playerId) break
      if (!p.dead) {
        if (!out.includes(p)) out.push(p)
        break
      }
    }
  }
  return out
}

/** The neighbouring pairs of players who register as evil (Recluse/Spy as set). */
export function evilPairList(script: Script, players: Player[]): [Player, Player][] {
  if (players.length < 2) return []
  const pairs: [Player, Player][] = []
  for (let i = 0; i < players.length; i++) {
    const a = players[i]
    const b = players[(i + 1) % players.length]
    if (players.length === 2 && i === 1) break
    if (registersEvil(a, script) && registersEvil(b, script)) pairs.push([a, b])
  }
  return pairs
}

export interface HintContext {
  log: NightAction[]
  night: number
  executedToday: string | null
  redHerringId?: string | null
}

/** The true answer for this character's step tonight, if the app can work it out. */
export function stepHint(script: Script, players: Player[], role: Role, holder: Player | undefined, ctx: HintContext): StepHint | null {
  const name = (id: string) => {
    const i = seatOf(players, id)
    return i < 0 ? '?' : players[i].name || `Player ${i + 1}`
  }
  const roleOf = (p: Player | undefined) => script.roles.find((r) => r.id === p?.roleId)
  const targets = action(ctx.log, ctx.night, role.id)?.targetIds ?? []

  // Their target, if chosen, becomes a not-in-play Townsfolk.
  if (role.transforms && !role.nightInfo) {
    const t = players.find((p) => p.id === targets[0])
    const from = script.roles.find((r) => r.id === role.transforms!.from)
    if (!from) return null
    if (!t) return { text: `They may point at a living player (or shake their head). Any pick uses up their ability. If it is the ${from.name}, the ${from.name} becomes a not-in-play Townsfolk.` }
    if (t.roleId !== from.id) return { text: `${name(t.id)} is not the ${from.name}: nothing happens. Their ability is now used up.` }
    const choice = script.roles.find((r) => r.teamId === 'townsfolk' && !players.some((p) => p.roleId === r.id))
    return {
      text: `${name(t.id)} is the ${from.name}! Wake them: show YOU ARE and a not-in-play Townsfolk${choice ? `, e.g. the ${choice.name}` : ''}. They now have that ability.`,
      ...(choice && { shows: [{ label: `YOU ARE: ${choice.name}`, title: 'You are', roles: [choice] }], becomes: { playerId: t.id, roleId: choice.id } }),
      falseText: 'Drunk or poisoned: nothing happens to the player they chose.',
    }
  }
  switch (role.nightInfo) {
    case 'executed-character': {
      const executed = players.find((p) => p.id === ctx.executedToday)
      const r = roleOf(executed)
      if (!executed || !r) return null
      const other = otherRole(script, r)
      return {
        text: `${name(executed.id)} was executed today. They were the ${r.name}.`,
        reveal: { role: r, title: 'Executed today' },
        ...(other && { falseText: `Show a different character, e.g. the ${other.name}.`, falseReveal: { role: other, title: 'Executed today' } }),
      }
    }
    case 'target-character': {
      const t = players.find((p) => p.id === targets[0])
      const r = roleOf(t)
      if (!t || !r) return { text: 'Pick the player they chose to see their character.' }
      const other = otherRole(script, r)
      return {
        text: `${name(t.id)} is the ${r.name}.`,
        reveal: { role: r, title: `${name(t.id)} is` },
        ...(other && { falseText: `Show a different character, e.g. the ${other.name}.`, falseReveal: { role: other, title: `${name(t.id)} is` } }),
      }
    }
    case 'any-demon': {
      if (targets.length < 2) return { text: 'Pick both players they chose to see the answer.' }
      const yes = targets.some((id) => {
        const p = players.find((x) => x.id === id)
        return (p && registersDemon(p, script)) || id === ctx.redHerringId || (p && hasToken(p, 'Red Herring'))
      })
      return {
        text: yes ? 'Answer: YES (nod). One of them is the Demon or the Red Herring.' : 'Answer: NO (shake your head).',
        falseText: yes ? 'Say NO (shake your head).' : 'Say YES (nod).',
        answer: yes ? 'YES' : 'NO',
        falseAnswer: yes ? 'NO' : 'YES',
      }
    }
    case 'evil-neighbours': {
      if (!holder) return null
      const n = aliveNeighbours(players, holder.id).filter((p) => registersEvil(p, script)).length
      const wrong = n === 0 ? 1 : n - 1
      const others = [0, 1, 2].filter((k) => k !== n)
      return { text: `Answer: ${n} (of their 2 alive neighbours).`, falseText: `Give ${others.join(' or ')} instead (any number but ${n}).`, answer: String(n), falseAnswer: String(wrong) }
    }
    case 'evil-pairs': {
      const pairs = evilPairList(script, players)
      const who = pairs.map(([a, b]) => `${name(a.id)} & ${name(b.id)}`).join(', ')
      const wrong = pairs.length === 0 ? 1 : pairs.length - 1
      return {
        text: `Answer: ${pairs.length} pair${pairs.length === 1 ? '' : 's'} of evil players sit together${who ? ` (${who})` : ''}.`,
        falseText: `Give ${wrong} instead.`,
        answer: String(pairs.length),
        falseAnswer: String(wrong),
      }
    }
    case 'is-evil': {
      const t = players.find((p) => p.id === targets[0])
      if (!t) return { text: 'Pick the player they asked about to see the answer.' }
      // The Godfather always shows up innocent; a player framed tonight shows up guilty.
      const role = roleOf(t)
      const wolf = !role?.appearsGood && (hasToken(t, 'Framed') || role?.teamId === evilTeamId(script) || registersEvil(t, script))
      const { evilA } = teamWords(script)
      const cap = evilA.charAt(0).toUpperCase() + evilA.slice(1)
      return {
        text: `${name(t.id)} ${wolf ? `IS ${evilA}` : `is NOT ${evilA}`}.`,
        falseText: wolf ? `Say they are NOT ${evilA}.` : `Say they ARE ${evilA}.`,
        answer: wolf ? `👍 ${cap}` : `👎 Not ${evilA}`,
        falseAnswer: wolf ? `👎 Not ${evilA}` : `👍 ${cap}`,
      }
    }
    case 'outsiders-in-play': {
      if (ctx.night !== 1) return null
      const outsiders = players.filter((p) => roleOf(p)?.teamId === 'outsiders')
      if (outsiders.length === 0) return { text: 'No Outsiders are in play: show them no tokens.', ...falseOutsiders(script, players) }
      const list = outsiders.map((p) => `${name(p.id)} (${roleOf(p)!.name})`).join(', ')
      const tokens = [...new Map(outsiders.map((p) => [roleOf(p)!.id, roleOf(p)!])).values()]
      return {
        text: `Show the tokens of the Outsiders in play: ${outsiders.map((p) => roleOf(p)!.name).join(', ')}. (${list})`,
        shows: [{ label: `the Outsiders (${tokens.map((r) => r.name).join(', ')})`, title: 'These Outsiders are in play', roles: tokens }],
        ...falseOutsiders(script, players),
      }
    }
    case 'good-and-evil': {
      const t = players.find((p) => p.id === targets[0])
      const r = roleOf(t)
      if (!t || !r) return { text: 'Pick the player they chose to see their character.' }
      const evil = alignmentOf(script, r) === 'evil'
      const other = otherSide(script, players, evil ? 'good' : 'evil')
      const wrong = otherSide(script, players, evil ? 'evil' : 'good', r.id)
      const otherWord = evil ? 'a Townsfolk or Outsider' : 'a Minion or Demon'
      return {
        text: `${name(t.id)} is the ${r.name}. Show the ${r.name} token and ${otherWord}${other ? `, e.g. the ${other.name}` : ''}.`,
        ...(other && { shows: [{ label: `${r.name} & ${other.name}`, title: `${name(t.id)} is one of these`, roles: evil ? [other, r] : [r, other] }] }),
        ...(other && wrong && { falseShows: [{ label: `${evil ? other.name : wrong.name} & ${evil ? wrong.name : other.name} (both wrong)`, title: `${name(t.id)} is one of these`, roles: evil ? [other, wrong] : [wrong, other] }] }),
        reveal: { role: r, title: `${name(t.id)} is one of these` },
        ...(other && wrong && {
          falseText: `Both wrong: show a good and an evil character that aren't theirs, e.g. the ${evil ? other.name : wrong.name} and the ${evil ? wrong.name : other.name}.`,
        }),
      }
    }
    case 'lunatic': {
      if (!holder) return null
      const fake = script.roles.find((r) => r.id === holder.shownRoleId)
      const demonName = fake?.name ?? 'Demon'
      if (ctx.night === 1) {
        if (players.length < 7) return { text: `Fewer than 7 players: the ${demonName} gets no Minion info, so the Lunatic doesn't learn any either. Let them sleep.` }
        const minions = players.filter((p) => script.roles.find((r) => r.id === p.roleId)?.teamId === 'minions').length
        const fakeMinions = players.filter((p) => p.id !== holder.id && !p.dead).slice(0, minions)
        const goodTeams = new Set(script.teams.filter((t) => t.alignment === 'good').map((t) => t.id))
        const good = script.roles.filter((r) => goodTeams.has(r.teamId) && r.id !== holder.roleId)
        const bluffs = [...good.filter((r) => !players.some((p) => p.roleId === r.id)), ...good].slice(0, 3)
        return {
          text: `Act as the ${demonName}. Show THESE ARE YOUR MINIONS and point to ${minions} player(s), any players (e.g. ${fakeMinions.map((p) => name(p.id)).join(', ') || 'anyone'}). Show 3 good characters as bluffs (e.g. ${bluffs.map((r) => r.name).join(', ')}).`,
          shows: [
            ...(fake ? [{ label: `YOU ARE: ${fake.name}`, title: 'You are', roles: [fake] }] : []),
            { label: 'THESE ARE YOUR MINIONS', title: 'These are your Minions' },
            { label: `3 bluffs (${bluffs.map((r) => r.name).join(', ')})`, title: 'These characters are not in play', roles: bluffs },
          ],
        }
      }
      const picked = targets.map(name)
      return {
        text: picked.length
          ? `They chose ${picked.join(', ')}: CHOSEN token${picked.length > 1 ? 's' : ''} placed. Nobody dies from it. When the real Demon wakes, point at the Lunatic and at ${picked.join(', ')}.`
          : `Act as the ${demonName}: let them choose, and pick their choice here. Their picks don't die.`,
      }
    }
    case 'different-type': {
      // The character type (Townsfolk, Outsider, Minion, Demon) of the player shown last night.
      const typeOf = (p: Player | undefined) => script.teams.find((t) => t.id === roleOf(p)?.teamId)
      const lastPick = [...ctx.log].filter((a) => a.stepId === role.id && a.night < ctx.night && a.targetIds.length).sort((a, b) => b.night - a.night)[0]
      const last = players.find((p) => p.id === lastPick?.targetIds[0])
      const lastType = typeOf(last)
      const picked = players.find((p) => p.id === targets[0])
      const others = players.filter((p) => p.id !== holder?.id && typeOf(p) && typeOf(p)?.id !== lastType?.id && typeOf(p)?.id !== 'travellers')
      const suggestion = others.find((p) => !p.dead) ?? others[0]
      const before = last && lastType ? `Last night you showed ${name(last.id)} (${lastType.label}). ` : ''
      if (!picked) {
        return { text: `${before}Point to a player of ${lastType ? `a type other than ${lastType.label}` : 'any type'}${suggestion ? `, e.g. ${name(suggestion.id)} (${typeOf(suggestion)!.label})` : ''}, and pick them here.` }
      }
      const same = lastType && typeOf(picked)?.id === lastType.id
      const sameType = players.find((p) => p.id !== holder?.id && p.id !== last?.id && lastType && typeOf(p)?.id === lastType.id)
      return {
        text: `${before}Point to ${name(picked.id)} (${typeOf(picked)?.label ?? '?'}).${same ? ` ⚠ Same type as last night: pick a ${others.length ? 'different one' : 'player of another type'}.` : ''}`,
        ...(sameType && { falseText: `False info: point to a player of the same type as last night, e.g. ${name(sameType.id)} (${lastType!.label}).` }),
      }
    }
    case 'marked-character': {
      const label = role.targetToken?.label
      const marked = players.find((p) => p.id === targets[0]) ?? players.find((p) => label && p.tokens.some((t) => t.label === label))
      const r = roleOf(marked)
      if (!marked || !r) return { text: `Pick the ${label ?? 'marked player'} first: any good player.` }
      const evil = script.teams.find((t) => t.id === r.teamId)?.alignment === 'evil'
      return {
        text: `${name(marked.id)} is the ${label ?? 'marked player'}: show the ${r.name} token and point to ${name(marked.id)}.${evil ? ` ⚠ The ${r.name} is evil: the ${label ?? 'marked player'} must be a good player, so pick another.` : ''}`,
        reveal: { role: r, title: `Your ${label?.toLowerCase() ?? 'player'} is` },
        ...(() => {
          const other = otherRole(script, r)
          return other ? { falseText: `Show a different character, e.g. the ${other.name}.`, falseReveal: { role: other, title: `Your ${label?.toLowerCase() ?? 'player'} is` } } : {}
        })(),
      }
    }
    case 'snake-charm': {
      const t = players.find((p) => p.id === targets[0])
      const r = roleOf(t)
      if (!t || !r) return { text: 'Pick the player they chose: if it is the Demon, the two swap.' }
      if (r.teamId !== 'demons' || !holder) return { text: `${name(t.id)} is not the Demon: nothing happens.`, falseText: 'Nothing happens either way.' }
      const charmer = roleOf(holder)
      return {
        text: `${name(t.id)} is the Demon (${r.name})! Show the ${charmer?.name ?? 'chooser'} "You are" and the ${r.name} token, thumbs down (now evil). Then wake ${name(t.id)}: "You are" the ${charmer?.name ?? 'chooser'}, thumbs up (now good, and poisoned).`,
        reveal: { role: r, title: 'You are' },
        ...(charmer && { secondReveal: { role: charmer, title: 'You are', to: name(t.id) } }),
        swap: { charmerId: holder.id, demonId: t.id },
        falseText: 'Drunk or poisoned: nothing happens, even though they chose the Demon. Say nothing.',
      }
    }
    default:
      return null
  }
}

/** False Outsider info for the Godfather: Outsiders on the script that aren't in play. */
function falseOutsiders(script: Script, players: Player[]): Pick<StepHint, 'falseText' | 'falseShows'> {
  const notInPlay = script.roles.filter((r) => r.teamId === 'outsiders' && !players.some((p) => p.roleId === r.id)).slice(0, 2)
  if (notInPlay.length === 0) return { falseText: 'Show them no Outsiders.' }
  return {
    falseText: `Show Outsiders that aren't in play, e.g. ${notInPlay.map((r) => r.name).join(', ')}.`,
    falseShows: [{ label: `${notInPlay.map((r) => r.name).join(', ')} (not in play)`, title: 'These Outsiders are in play', roles: notInPlay }],
  }
}

function alignmentOf(script: Script, role: Role): 'good' | 'evil' | 'other' | undefined {
  return script.teams.find((t) => t.id === role.teamId)?.alignment
}

/** A character from one side for the Dreamer to see, preferring one nobody has (no Travellers). */
function otherSide(script: Script, players: Player[], side: 'good' | 'evil', not?: string): Role | undefined {
  const pool = script.roles.filter((r) => r.id !== not && r.teamId !== 'travellers' && alignmentOf(script, r) === side)
  return pool.find((r) => !players.some((p) => p.roleId === r.id)) ?? pool[0]
}

/** Another character to show as false information (a different one from the same side). */
function otherRole(script: Script, real: Role): Role | undefined {
  const sameSide = script.roles.filter((r) => r.id !== real.id && r.teamId === real.teamId)
  return sameSide[0] ?? script.roles.find((r) => r.id !== real.id)
}
