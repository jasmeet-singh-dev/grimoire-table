import { simModelFor } from './labModels'
import { bagProblems, randomBag } from '../game/setup'
import type { HistoryGame } from '../store/history'
import { ratingKey, type Rating, type Ratings } from '../store/ratings'
import type { Role, Script } from '../types'
import { countValue, type LabelOverrides } from './count'
import { pairEffect, seededRandom, sigmoid, typicalValue, type BalanceModel } from './train'

// How much each character is worth, from everything the app knows about it.
//
// A value is in log-odds of good winning, per copy of the character (the same unit as
// the trained balance model): +0.2 means a setup with it is a little more likely to be
// won by good. Each source gives an estimate and how sure it is:
//
//   1. the simulator's trained model, for scripts it can play (the built-in scripts, Werewolf)
//   2. the count value (+1 / 0 / −1): built in, from the script file, set by you, or
//      read from the ability text, so every character in any JSON has one
//   3. your rating of the character (Very bad … Very good for its own side)
//   4. your real games: who won, and which side you felt it was too easy for
//
// 1–3 are combined first (the surer a source, the more it counts). That is the starting
// point for 4, a logistic regression on your games that only moves a character's value
// as far as the games give reason to (Bayesian, with 1–3 as the prior). With no games,
// nothing moves; after many, the games decide.

/** Log-odds per +1 of count value (a typical trained weight is about this size). */
const LABEL_STEP = 0.15
/** Log-odds per step of your rating (Very good = 2 steps). */
const RATING_STEP = 0.15
// How unsure each source is (standard deviation, in log-odds).
const SD_SIMULATED = 0.12
const SD_LABEL = 0.25
const SD_RATING = 0.15
const SD_OFFSET = 0.4 // your table's own lean towards good or evil, on this script
// A "felt too easy for good" counts like a game good won 75% of, at half the weight.
const FELT_TARGET = { good: 0.75, fair: 0.5, evil: 0.25 } as const
const FELT_WEIGHT = 0.5

export type Side = 'good' | 'evil' | 'other'

export interface CharacterValue {
  role: Role
  side: Side
  value: number // log-odds towards good, per copy
  sd: number // how unsure the value is
  /** Strength for its own side in win-chance points at an even table (+5 = 5 points). */
  strength: number
  confidence: 'low' | 'medium' | 'high'
  alwaysInPlay: boolean // in every setup, so it can't be compared (a script's only Demon)
  sources: {
    simulated?: number
    label: number
    labelFrom: string
    rating?: Rating
    games: number // your games with this character
    sideWon: number // …that its side won
  }
}

export interface PersonalModel {
  values: CharacterValue[]
  model: BalanceModel // for the setup advisor: predicts good's win chance from a bag
  evidence: { games: number; ratings: number; felt: number }
  offset: number // your table's lean on this script, in log-odds (+ = good wins more)
}

const sideOf = (script: Script, role: Role): Side => script.teams.find((t) => t.id === role.teamId)?.alignment ?? 'other'
const sign = (side: Side) => (side === 'evil' ? -1 : 1)
/** Log-odds near an even game → win-chance points (the slope of the sigmoid at 50% is ¼). */
const toPoints = (logOdds: number) => Math.round(logOdds * 25 * 10) / 10

interface Prior {
  mean: number
  sd: number
}

/** Combines independent estimates, each weighted by how sure it is. */
function combine(parts: Prior[]): Prior {
  const precision = parts.reduce((n, p) => n + 1 / p.sd ** 2, 0)
  return { mean: parts.reduce((n, p) => n + p.mean / p.sd ** 2, 0) / precision, sd: Math.sqrt(1 / precision) }
}

const baselineCache = new Map<string, Record<number, number>>()

/**
 * Each player count's starting point (log-odds before adding characters). From the
 * simulator when it knows the script; otherwise chosen so a typical random setup comes
 * out even, the same idea as the fair count.
 */
function baselines(script: Script, prior: Map<string, Prior>, sim: BalanceModel | undefined): Record<number, number> {
  const out: Record<number, number> = {}
  const key = `${script.id}|${script.roles.map((r) => `${r.id}:${prior.get(r.id)!.mean.toFixed(3)}`).join(',')}`
  const cached = sim ? undefined : baselineCache.get(key)
  if (cached) return cached
  const rng = seededRandom(script.roles.length * 31 + 7)
  for (let n = 5; n <= 20; n++) {
    if (sim) {
      out[n] = sim.byPlayers[n] ?? sim.bias + sim.perPlayer * (n - 10)
      continue
    }
    let total = 0
    let count = 0
    for (let i = 0; i < 80; i++) {
      const { bag, shown } = randomBag(script, n, rng)
      if (bag.length !== n || bagProblems(script, n, bag, shown).length) continue
      total += bag.reduce((x, id) => x + (prior.get(id)?.mean ?? 0), 0)
      count++
    }
    out[n] = count ? -total / count : 0
  }
  if (!sim) {
    if (baselineCache.size > 30) baselineCache.clear()
    baselineCache.set(key, out)
  }
  return out
}

const fixedCache = new Map<string, Map<string, Record<number, number>>>()

/**
 * Characters with the same number of copies in every valid setup of each player count,
 * e.g. the only Demon on a script. Found by drawing setups.
 */
export function fixedCounts(script: Script): Map<string, Record<number, number>> {
  const key = `${script.id}|${script.roles.map((r) => r.id).join(',')}`
  const cached = fixedCache.get(key)
  if (cached) return cached
  const rng = seededRandom(script.roles.length * 13 + 1)
  const seen = new Map<string, Map<number, Set<number>>>(script.roles.map((r) => [r.id, new Map()]))
  for (let n = 5; n <= 20; n++) {
    for (let i = 0; i < 25; i++) {
      const { bag, shown } = randomBag(script, n, rng)
      if (bag.length !== n || bagProblems(script, n, bag, shown).length) continue
      for (const r of script.roles) {
        const per = seen.get(r.id)!
        if (!per.has(n)) per.set(n, new Set())
        per.get(n)!.add(bag.filter((x) => x === r.id).length)
      }
    }
  }
  const out = new Map<string, Record<number, number>>()
  for (const [id, per] of seen) {
    const sets = [...per.values()]
    if (sets.length === 0 || sets.some((x) => x.size !== 1)) continue
    const counts = Object.fromEntries([...per].map(([n, x]) => [n, [...x][0]]))
    if (Object.values(counts).every((c) => c > 0)) out.set(id, counts)
  }
  if (fixedCache.size > 30) fixedCache.clear()
  fixedCache.set(key, out)
  return out
}

/** Your games on this script whose characters are all still in it. */
function usableGames(script: Script, history: HistoryGame[]): HistoryGame[] {
  const ids = new Set(script.roles.map((r) => r.id))
  return history.filter((g) => g.scriptId === script.id && g.seats.every((s) => ids.has(s.roleId)))
}

/**
 * Every character's value on this script, and a balance model built from them.
 * Pure: pass in the ratings, history and count values to use.
 */
export function personalModel(
  script: Script,
  input: { ratings?: Ratings; history?: HistoryGame[]; overrides?: LabelOverrides; sim?: BalanceModel | null } = {},
): PersonalModel {
  const { ratings = {}, history = [], overrides = {} } = input
  const sim = input.sim === null ? undefined : (input.sim ?? simModelFor(script.id)?.model)

  // 1–3: the starting value for each character.
  const prior = new Map<string, Prior>()
  const info = new Map<string, Pick<CharacterValue['sources'], 'simulated' | 'label' | 'labelFrom' | 'rating'>>()
  const fixed = fixedCounts(script)
  for (const role of script.roles) {
    const side = sideOf(script, role)
    const count = countValue(role, script, overrides)
    const rating = ratings[ratingKey(role.id, role.teamId)]
    if (fixed.has(role.id)) {
      // In every game (a script's only Demon): there is nothing to compare it with, so
      // its value is 0 and the baseline carries it. Your rating still counts: rating
      // that Demon "Very good" makes every setup a little better for evil.
      prior.set(role.id, rating !== undefined ? { mean: rating * RATING_STEP * sign(side), sd: SD_RATING } : { mean: 0, sd: 0.05 })
      info.set(role.id, { label: count.label, labelFrom: count.source, rating })
      continue
    }
    // Its effect in a typical setup (with the lab's pairs, part of it is in its pairs).
    const simulated = sim ? typicalValue(sim, role.id) : undefined
    const parts: Prior[] = [
      simulated !== undefined ? { mean: simulated, sd: SD_SIMULATED } : { mean: count.label * LABEL_STEP, sd: SD_LABEL },
    ]
    // With the simulator's value, the count is mostly the same evidence: count it lightly.
    if (simulated !== undefined) parts.push({ mean: count.label * LABEL_STEP, sd: SD_LABEL * 2 })
    if (rating !== undefined) parts.push({ mean: rating * RATING_STEP * sign(side), sd: SD_RATING })
    prior.set(role.id, combine(parts))
    info.set(role.id, { simulated, label: count.label, labelFrom: count.source, rating })
  }
  const base = baselines(script, prior, sim)
  // Older models gave an always-present character a weight (just their starting guess):
  // move it into the baseline, where it belongs.
  for (const [id, perCount] of fixed) {
    const w = sim?.weights[id]
    if (!w) continue
    for (const n of Object.keys(base).map(Number)) base[n] += w * (perCount[n] ?? 0)
  }

  // 4: your games. Maximise how well the values explain them, pulled towards the prior.
  const games = usableGames(script, history)
  // The lab's pair effects (two characters that change each other) are taken as known.
  // Values are a character's typical effect, which already holds its average pair share:
  // to add the pairs actually in a bag, that share comes out first.
  const pairShare = (id: string) => (sim?.pairs && sim.alone?.[id] !== undefined ? sim.alone[id] - (sim.weights[id] ?? 0) : 0)
  type Obs = { counts: Map<string, number>; n: number; target: number; weight: number; pairs: number }
  const obs: Obs[] = []
  for (const g of games) {
    const counts = new Map<string, number>()
    for (const s of g.seats) counts.set(s.roleId, (counts.get(s.roleId) ?? 0) + 1)
    const pairs = sim ? pairEffect(sim, g.seats.map((s) => s.roleId)) : 0
    obs.push({ counts, n: g.seats.length, target: g.winner === 'good' ? 1 : 0, weight: 1, pairs })
    if (g.felt) obs.push({ counts, n: g.seats.length, target: FELT_TARGET[g.felt], weight: FELT_WEIGHT, pairs })
  }
  const w = new Map([...prior].map(([id, p]) => [id, p.mean]))
  let offset = 0
  const predict = (o: Obs) => {
    let x = (base[o.n] ?? 0) + offset + o.pairs
    for (const [id, c] of o.counts) x += ((w.get(id) ?? 0) - pairShare(id)) * c
    return sigmoid(x)
  }
  // Newton-style steps: each value moves by its gradient divided by its curvature, which
  // converges in a few dozen steps for data this small and can't overshoot wildly.
  for (let step = 0; step < (obs.length ? 60 : 0); step++) {
    const grad = new Map<string, number>()
    const curve = new Map<string, number>()
    let gOff = offset / SD_OFFSET ** 2
    let hOff = 1 / SD_OFFSET ** 2
    for (const o of obs) {
      const p = predict(o)
      const err = (p - o.target) * o.weight
      const h = Math.max(p * (1 - p), 0.05) * o.weight
      gOff += err
      hOff += h
      for (const [id, c] of o.counts) {
        grad.set(id, (grad.get(id) ?? 0) + err * c)
        curve.set(id, (curve.get(id) ?? 0) + h * c * c)
      }
    }
    offset -= gOff / hOff
    for (const [id, p] of prior) {
      const g = (grad.get(id) ?? 0) + (w.get(id)! - p.mean) / p.sd ** 2
      const h = (curve.get(id) ?? 0) + 1 / p.sd ** 2
      w.set(id, w.get(id)! - g / h)
    }
  }

  // How sure each value is now (the curvature at the answer: more games, more sure).
  const values: CharacterValue[] = script.roles.map((role) => {
    const p = prior.get(role.id)!
    let curvature = 1 / p.sd ** 2
    let played = 0
    let sideWon = 0
    const side = sideOf(script, role)
    for (const o of obs) {
      const c = o.counts.get(role.id)
      if (!c) continue
      const q = predict(o)
      curvature += q * (1 - q) * c * c * o.weight
    }
    for (const g of games) {
      if (!g.seats.some((s) => s.roleId === role.id)) continue
      played++
      if (g.winner === side) sideWon++
    }
    const value = w.get(role.id)!
    const sd = Math.sqrt(1 / curvature)
    return {
      role,
      side,
      value,
      sd,
      strength: toPoints(value * sign(side)),
      confidence: sd < 0.1 ? 'high' : sd < 0.17 ? 'medium' : 'low',
      alwaysInPlay: fixed.has(role.id),
      sources: { ...info.get(role.id)!, games: played, sideWon },
    }
  })

  // The advisor's model adds the pairs in each bag, so each weight leaves out its pair share.
  const weights = Object.fromEntries(values.map((v) => [v.role.id, Math.round((v.value - pairShare(v.role.id)) * 1000) / 1000]))
  const byPlayers = Object.fromEntries(Object.entries(base).map(([n, b]) => [n, b + offset]))
  return {
    values,
    offset,
    evidence: {
      games: games.length,
      felt: games.filter((g) => g.felt).length,
      ratings: script.roles.filter((r) => ratings[ratingKey(r.id, r.teamId)] !== undefined).length,
    },
    model: {
      scriptId: script.id,
      bias: byPlayers[10] ?? 0,
      perPlayer: 0,
      byPlayers,
      weights,
      ...(sim?.pairs && { pairs: sim.pairs }),
      meta: { setups: 0, games: games.length, brier: 0, baselineBrier: 0, goodWinRate: {} },
    },
  }
}

/** "Very good for evil", "+3.2 points for good", in words, for the values table. */
/** Your table's lean on this script, in words. */
export function describeOffset(offset: number, games: number): string {
  if (games === 0) return 'No games played on this script yet.'
  const pts = toPoints(offset)
  if (Math.abs(pts) < 2) return `Across your ${games} game${games === 1 ? '' : 's'}, this script plays about as expected.`
  return `At your table this script leans ${pts > 0 ? 'good' : 'evil'} (${pts > 0 ? '+' : ''}${pts} points for good) across ${games} game${games === 1 ? '' : 's'}.`
}

