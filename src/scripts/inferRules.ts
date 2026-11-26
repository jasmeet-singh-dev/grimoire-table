// Reads a new character's ability text and works out how the app should run it: when
// they wake, how many players they pick, whether that kills or protects, once-per-game
// abilities and tokens. It learns from the official characters (the built-in
// editions), whose rules are known:
//   1. Pattern rules read the wording the way those scripts use it ("Each night*" means
//      not the first night; "choose 2 players"; "they die"; "safe from the Demon").
//   2. Where no rule applies, the most similar known abilities decide (nearest
//      neighbours on the words used), so new characters are treated like old ones.

import type { Role } from '../types'

export interface InferredRules {
  wakesFirst: boolean
  wakesOther: boolean
  nightTargets: number
  kills: boolean
  protects: boolean
  oncePerGame: boolean
  targetToken?: Role['targetToken']
}

export interface Inference {
  rules: InferredRules
  /** For each field, whether a pattern rule decided it or the similar abilities did. */
  how: Record<keyof InferredRules, 'rule' | 'similar'>
  /** The known characters this ability is most like. */
  similar: string[]
}

const FIELDS: (keyof InferredRules)[] = ['wakesFirst', 'wakesOther', 'nightTargets', 'kills', 'protects', 'oncePerGame', 'targetToken']

/** The rules a known character actually has, in the same shape (the training labels). */
function knownRules(role: Role): InferredRules {
  return {
    wakesFirst: role.firstNight !== undefined,
    wakesOther: role.otherNight !== undefined,
    nightTargets: role.nightTargets ?? 0,
    kills: !!role.kills,
    protects: !!role.protects,
    oncePerGame: !!role.oncePerGame,
    ...(role.targetToken && { targetToken: role.targetToken }),
  }
}

// 1. Pattern rules. Each returns undefined when the text doesn't say.

type Partial_ = Partial<InferredRules>

function patterns(text: string, team: string): Partial_ {
  const t = text.toLowerCase()
  const out: Partial_ = {}
  const night = /each night|at night|tonight/.test(t)
  const day = /during the day|each day|on your 1st day/.test(t) && !night

  // When they wake.
  if (/each night\*/.test(t) || /at night\*/.test(t)) {
    out.wakesFirst = false
    out.wakesOther = true
  } else if (/each night[,:]|once per game, at night[,:]/.test(t)) {
    out.wakesFirst = true
    out.wakesOther = true
  } else if (/you start knowing|know each other/.test(t)) {
    out.wakesFirst = true
    out.wakesOther = false
  } else if (/if you die at night|if the demon kills you/.test(t)) {
    out.wakesFirst = false
    out.wakesOther = true
  } else if (day || !night) {
    // Never mentions the night: a passive or daytime ability, they don't wake.
    out.wakesFirst = false
    out.wakesOther = false
  }
  if (day) out.wakesOther = false

  // How many players they pick at night.
  // The most they can ever pick ("choose 3 players tonight" for the Po).
  const numbers = { a: 1, an: 1, one: 1, two: 2, three: 3 } as Record<string, number>
  const chooses = [...t.matchAll(/(?<!publicly )choose (\d|a|an|one|two|three)\b[^:.]*?\bplayers?\b/g)].map(
    (m) => numbers[m[1]] ?? Number(m[1]),
  )
  if (night && chooses.length) {
    out.nightTargets = Math.max(...chooses)
  } else if (/1 of 2 players/.test(t)) {
    out.nightTargets = 2
  } else if (day || !/choose/.test(t) || /choose a character|choose a good character/.test(t)) {
    out.nightTargets = 0
  }

  // Kills: "…: they die" from a night choice (not "you die", not a daytime shot).
  if (night && /: they die|choose a player: they die|choose 2 players: they die|they die, even if/.test(t)) out.kills = true
  else if (day || /\byou die\b/.test(t)) out.kills = false

  // Protects someone else tonight.
  if (/they are safe from|they can't die|they cannot die/.test(t)) out.protects = true
  else if (/you are safe|you can't die/.test(t)) out.protects = false

  // "Once per game", or a one-off "the 1st time" (not a Demon's extra life).
  if (/once per game/.test(t) || (/the 1st time/.test(t) && team !== 'demons')) out.oncePerGame = true
  else out.oncePerGame = false

  // A token on whoever they pick.
  if (/they are poisoned/.test(t) && !/neighbo/.test(t)) out.targetToken = { label: 'Poisoned', until: team === 'demons' ? 'replaced' : 'dusk' }
  else if (/safe from the demon tonight/.test(t)) out.targetToken = { label: 'Safe', until: 'dawn' }
  else if (/can't die tonight/.test(t)) out.targetToken = { label: 'Protected', until: 'dawn' }
  else if (/they are "mad"|they are mad/.test(t)) out.targetToken = { label: 'Mad', until: 'replaced' }
  // Tokens are only read from the wording (their names can't be guessed from similar abilities).
  if (!('targetToken' in out)) out.targetToken = undefined

  return out
}

// 2. Nearest neighbours on the words of the ability.

const STOP = new Set(['the', 'a', 'an', 'you', 'your', 'are', 'is', 'if', 'of', 'to', 'they', 'their', 'that', 'this', 'it', 'or', 'and', 'in', 'on', 'be', 'as', 'by', 'for', 'not'])

function words(text: string): Map<string, number> {
  const tokens = text.toLowerCase().replace(/[^a-z0-9*\s]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w))
  const bag = new Map<string, number>()
  for (let i = 0; i < tokens.length; i++) {
    bag.set(tokens[i], (bag.get(tokens[i]) ?? 0) + 1)
    if (i > 0) bag.set(`${tokens[i - 1]} ${tokens[i]}`, (bag.get(`${tokens[i - 1]} ${tokens[i]}`) ?? 0) + 1)
  }
  return bag
}

function cosine(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0
  let na = 0
  let nb = 0
  for (const [k, v] of a) {
    na += v * v
    dot += v * (b.get(k) ?? 0)
  }
  for (const v of b.values()) nb += v * v
  return na && nb ? dot / Math.sqrt(na * nb) : 0
}

export interface Reference {
  role: Role
  bag: Map<string, number>
  rules: InferredRules
}

export function buildReferences(roles: Role[]): Reference[] {
  return roles.filter((r) => r.ability).map((role) => ({ role, bag: words(role.ability!), rules: knownRules(role) }))
}

/** Majority vote of the k most similar known characters, for one field. */
function vote<K extends keyof InferredRules>(neighbours: Reference[], field: K): InferredRules[K] {
  const counts = new Map<string, { value: InferredRules[K]; n: number }>()
  for (const ref of neighbours) {
    const value = ref.rules[field]
    const key = JSON.stringify(value ?? null)
    const entry = counts.get(key) ?? { value, n: 0 }
    entry.n++
    counts.set(key, entry)
  }
  return [...counts.values()].sort((a, b) => b.n - a.n)[0]?.value as InferredRules[K]
}

/** Reads one ability. `references` are known characters to learn from (not including this one). */
export function inferRules(ability: string, teamId: string, references: Reference[], k = 3): Inference {
  const fromRules = patterns(ability, teamId)
  const bag = words(ability)
  const neighbours = references
    .map((ref) => ({ ref, sim: cosine(bag, ref.bag) + (ref.role.teamId === teamId ? 0.05 : 0) }))
    .sort((a, b) => b.sim - a.sim)
    .slice(0, k)
    .map((x) => x.ref)

  const rules = {} as InferredRules
  const how = {} as Inference['how']
  for (const field of FIELDS) {
    if (field in fromRules) {
      ;(rules as unknown as Record<string, unknown>)[field] = fromRules[field]
      how[field] = 'rule'
    } else {
      ;(rules as unknown as Record<string, unknown>)[field] = vote(neighbours, field)
      how[field] = 'similar'
    }
  }
  if (rules.targetToken === undefined) delete rules.targetToken
  return { rules, how, similar: neighbours.map((n) => n.role.name) }
}

/**
 * Turns read rules into a Role's night settings, with a place in the night order that
 * mirrors the first edition: poisoners and protectors early, killers after, information last.
 */
export function rulesToRole(name: string, teamId: string, r: InferredRules): Partial<Role> {
  const evil = teamId === 'minions' || teamId === 'demons'
  const order = r.kills ? 40 : evil ? 12 : r.protects ? 20 : 60
  const picks = r.nightTargets === 1 ? 'chooses a player' : r.nightTargets > 1 ? `chooses ${r.nightTargets} players` : ''
  const lines = [
    { kind: 'say' as const, text: `${name}, open your eyes.` },
    { kind: 'do' as const, text: picks ? `The ${name} ${picks}.` : `Give the ${name} their information.` },
    { kind: 'say' as const, text: `${name}, close your eyes.` },
  ]
  return {
    ...(r.wakesFirst && { firstNight: order === 40 ? 30 : order, firstNightLines: lines }),
    ...(r.wakesOther && { otherNight: order, otherNightLines: lines }),
    ...(r.nightTargets > 0 && { nightTargets: r.nightTargets }),
    ...(r.kills && { kills: true }),
    ...(r.protects && { protects: 'demon' as const }),
    ...(r.oncePerGame && { oncePerGame: true }),
    ...(r.targetToken && { targetToken: r.targetToken }),
  }
}

/** Leave-one-out test on known characters: how often each field is read correctly. */
export function evaluateReader(roles: Role[]): Record<keyof InferredRules, number> & { overall: number } {
  const refs = buildReferences(roles)
  const right = Object.fromEntries(FIELDS.map((f) => [f, 0])) as Record<keyof InferredRules, number>
  for (const ref of refs) {
    const others = refs.filter((r) => r !== ref)
    const { rules } = inferRules(ref.role.ability!, ref.role.teamId, others)
    for (const f of FIELDS) if (JSON.stringify(rules[f] ?? null) === JSON.stringify(ref.rules[f] ?? null)) right[f]++
  }
  const result = Object.fromEntries(FIELDS.map((f) => [f, right[f] / refs.length])) as Record<keyof InferredRules, number>
  const overall = FIELDS.reduce((n, f) => n + result[f], 0) / FIELDS.length
  return { ...result, overall }
}

/**
 * Rules read straight from the wording, for any character the app doesn't know: who they
 * can't pick, how they change the Outsider count, and a night kill written over two
 * sentences ("Each night*, choose a player. If good, they die").
 */
export function textRules(text: string): Partial<Role> {
  const t = text.toLowerCase()
  const out: Partial<Role> = {}
  if (/\(not yourself|not yourself\)|\(not you\b/.test(t)) out.notSelf = true
  if (/\(not [^)]*travell?ers?\)/.test(t)) out.notTravellers = true
  // "[+1 Outsider]", "[-1 or +1 Outsider]", "[+0 or +1 Outsider]": the choices for the bag.
  const bracket = /\[([^\]]*)\]/.exec(t)?.[1] ?? ''
  const outsiders = /([+-]\d+)(?:\s*or\s*([+-]\d+))?\s*outsiders?/.exec(bracket)
  if (outsiders) out.setupOutsiders = [outsiders[1], outsiders[2]].filter(Boolean).map(Number)
  if (/(?:each night\*?|at night|tonight),? choose[^.]*\.?[^.]*\bthey die\b/.test(t)) out.kills = true
  return out
}
