// Trains the balance model: a logistic regression that predicts how likely good is to
// win a setup, from which characters are in it and how many players there are.
//
// Data: many random valid setups, each played many times in the simulator. Each
// character starts from its label (+1 / 0 / −1, see LABELS) and the training moves it
// to whatever the games show.

import { labelFor } from '../data/characterTraits'
import type { Script } from '../types'
import { seededRandom } from '../game/random'
import { randomBag, type Bag } from '../game/setup'
import { simulate } from './simulate'

// (Re-exported: the lab, the tools and the tests take it from here.)
export { seededRandom }

export interface BalanceModel {
  scriptId: string
  bias: number
  perPlayer: number // effect of each player above 10 (used for counts not in byPlayers)
  byPlayers: Record<string, number> // a baseline for each player count (they differ a lot)
  weights: Record<string, number> // per copy of the character in the bag
  /**
   * Two characters that change each other: the extra effect (log-odds towards good) of
   * having both in the bag, beyond their own values. "a+b", ids in alphabetical order.
   * Only pairs the games clearly show are kept (see fitPairs).
   */
  pairs?: Record<string, number>
  /**
   * With pairs, a character's own weight is only part of its effect: some of it is in its
   * pairs (every setup has a Minion, so a Minion-finder's value is partly
   * in "Investigator + Spy" and the like). This is each character's effect in a typical
   * setup, pairs included: the number to show, and to compare characters by.
   */
  alone?: Record<string, number>
  meta: {
    setups: number
    games: number
    brier: number // prediction error on held-out setups (lower is better)
    baselineBrier: number // error when always guessing the average
    goodWinRate: Record<string, number> // by player count, random setups
    count?: {
      fair: Record<string, number> // the count where good wins 50%, by player count
      perPoint: number // how much each +1 of count adds to good's win chance (0–1)
      correlation: number // how closely the count follows the win rate (−1…1)
    }
  }
}

export const sigmoid = (x: number) => 1 / (1 + Math.exp(-x))

export const pairKey = (a: string, b: string) => (a < b ? `${a}+${b}` : `${b}+${a}`)

/** The pairs in a bag that the model knows, with their effects. */
export function pairsIn(model: BalanceModel, bag: Bag): { a: string; b: string; effect: number }[] {
  const pairs = model.pairs
  if (!pairs) return []
  const ids = [...new Set(bag)].sort()
  const out: { a: string; b: string; effect: number }[] = []
  for (let i = 0; i < ids.length; i++)
    for (let j = i + 1; j < ids.length; j++) {
      const e = pairs[pairKey(ids[i], ids[j])]
      if (e) out.push({ a: ids[i], b: ids[j], effect: e })
    }
  return out
}
export const pairEffect = (model: BalanceModel, bag: Bag) => pairsIn(model, bag).reduce((n, p) => n + p.effect, 0)

/** A character's effect in a typical setup (its pairs included): for showing and comparing. */
export const typicalValue = (model: BalanceModel, id: string): number | undefined => model.alone?.[id] ?? model.weights[id]

/** Predicted chance that good wins this setup. */
export function predictGoodWin(model: BalanceModel, bag: Bag): number {
  const base = model.byPlayers?.[bag.length] ?? model.bias + model.perPlayer * (bag.length - 10)
  return sigmoid(base + bag.reduce((n, id) => n + (model.weights[id] ?? 0), 0) + pairEffect(model, bag))
}

interface Sample {
  bag: Bag
  rate: number // share of games good won
  games: number
}

/** Plays random setups in the simulator and collects how often good won each. */
export function collectSamples(script: Script, counts: number[], setupsPerCount: number, gamesPerSetup: number, rng: () => number): Sample[] {
  const samples: Sample[] = []
  for (const n of counts) {
    for (let k = 0; k < setupsPerCount; k++) {
      const { bag, shown } = randomBag(script, n, rng)
      if (bag.length !== n) continue
      let good = 0
      for (let g = 0; g < gamesPerSetup; g++) if (simulate(script, bag, shown, rng) === 'good') good++
      samples.push({ bag, rate: good / gamesPerSetup, games: gamesPerSetup })
    }
  }
  return samples
}

/**
 * Fits the model by gradient descent on the log-loss. Features are scaled first (a
 * Werewolf bag can hold 15 Villagers, which otherwise makes training overshoot), each
 * player count gets its own baseline, and each character is pulled gently towards its
 * label so rare characters keep a sensible value.
 */
export function fitModel(script: Script, samples: Sample[], options: { priorScale?: number; l2?: number; steps?: number } = {}): BalanceModel {
  const { priorScale = 0.25, l2 = 0.02, steps = 4000 } = options
  const ids = script.roles.map((r) => r.id)
  const counts = [...new Set(samples.map((s) => s.bag.length))].sort((a, b) => a - b)
  const total = samples.reduce((n, s) => n + s.games, 0)
  const countOf = (s: Sample, id: string) => s.bag.filter((b) => b === id).length

  // Scale: each character's count is divided by its spread across the samples.
  const scale: Record<string, number> = {}
  for (const id of ids) {
    const xs = samples.map((s) => countOf(s, id))
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length
    const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length)
    scale[id] = sd > 1e-6 ? sd : 1
  }
  // Pre-count features once (counts divided by their spread), and the player-count index.
  const feats = samples.map((s) => ids.map((id) => countOf(s, id) / scale[id]))
  const group = samples.map((s) => counts.indexOf(s.bag.length))

  // A character with the same count in every setup of a player count (a script's
  // only Demon) can't be told apart from that player count's baseline: its
  // weight would just be the starting guess. It is left at 0 and the baselines take it.
  const fixed = ids.map((id) => counts.every((n) => new Set(samples.filter((s) => s.bag.length === n).map((s) => countOf(s, id))).size <= 1))
  // Weights in scaled units; the prior is the label (per copy), converted to scaled units.
  const prior = script.roles.map((r, j) => (fixed[j] ? 0 : labelFor(r.id, r.teamId) * priorScale * scale[r.id]))
  const w = [...prior]
  const base = counts.map(() => 0)
  const lr = 0.5
  // Each feature gets its own step size, from its typical size, so features present in
  // almost every setup don't overshoot (they made training oscillate).
  const meanSq = ids.map((_, j) => samples.reduce((n, s, k) => n + feats[k][j] ** 2 * s.games, 0) / total || 1)

  for (let step = 0; step < steps; step++) {
    const gw = ids.map(() => 0)
    const gb = counts.map(() => 0)
    const nb = counts.map(() => 0)
    samples.forEach((s, k) => {
      let x = base[group[k]]
      const f = feats[k]
      for (let j = 0; j < ids.length; j++) x += w[j] * f[j]
      const err = (sigmoid(x) - s.rate) * s.games
      gb[group[k]] += err
      nb[group[k]] += s.games
      for (let j = 0; j < ids.length; j++) if (f[j]) gw[j] += err * f[j]
    })
    for (let g = 0; g < counts.length; g++) base[g] -= (lr * gb[g]) / Math.max(1, nb[g])
    for (let j = 0; j < ids.length; j++) if (!fixed[j]) w[j] -= (lr / meanSq[j]) * (gw[j] / total + l2 * (w[j] - prior[j]))
  }

  // Back to per-copy weights for the app (features were counts ÷ spread, not centred,
  // so the baselines carry over unchanged).
  const weights = Object.fromEntries(ids.map((id, j) => [id, Math.round((w[j] / scale[id]) * 1000) / 1000]))
  const byPlayers = Object.fromEntries(counts.map((n, g) => [n, Math.round(base[g] * 1000) / 1000]))
  const mid = counts.indexOf(10) >= 0 ? base[counts.indexOf(10)] : base[Math.floor(counts.length / 2)]
  return {
    scriptId: script.id,
    bias: Math.round(mid * 1000) / 1000,
    perPlayer: 0,
    byPlayers,
    weights,
    meta: { setups: samples.length, games: total, brier: 0, baselineBrier: 0, goodWinRate: {} },
  }
}

/** How well the model predicts setups it never saw (mean squared error of the win rate). */
export function evaluate(model: BalanceModel, samples: Sample[]): { brier: number; baselineBrier: number } {
  const mean = samples.reduce((n, s) => n + s.rate, 0) / samples.length
  let brier = 0
  let base = 0
  for (const s of samples) {
    brier += (predictGoodWin(model, s.bag) - s.rate) ** 2
    base += (mean - s.rate) ** 2
  }
  return { brier: brier / samples.length, baselineBrier: base / samples.length }
}

/**
 * Learns which pairs of characters change each other: a poisoner + an info character, a protector + a hard-to-kill one,
 * Baron + Saint… Each pair seen together often enough gets an extra effect, fitted
 * together with every character's own value and the player-count baselines (so a pair
 * can't just soak up a single value the first fit got slightly wrong). Every pair starts
 * at 0 and is pulled back towards it (a prior: most pairs don't matter); the fit takes
 * turns (one value at a time, a Newton step each).
 *
 * Which pairs to keep: with hundreds of pairs, some look real by luck. So the games are
 * also split in two halves, fitted separately, and a pair is kept only when both halves
 * agree on its direction, each clearly (`keepZ` errors from 0), and it is big enough to
 * matter (`minEffect`, in log-odds: 0.08 is 2 points of win chance). Returns the pairs
 * and the model refitted with them on all the games.
 */
export function fitPairs(
  model: BalanceModel,
  samples: Sample[],
  options: { priorSd?: number; minSamples?: number; rounds?: number; keepZ?: number; minEffect?: number } = {},
): { pairs: Record<string, number>; tested: number; model: BalanceModel } {
  const { priorSd = 0.15, minSamples = 30, rounds = 40, keepZ = 2, minEffect = 0.08 } = options
  const all = fitAll(model, samples, priorSd, minSamples, rounds)
  const a = fitAll(model, samples.filter((_, k) => k % 2 === 0), priorSd, minSamples / 2, rounds)
  const b = fitAll(model, samples.filter((_, k) => k % 2 === 1), priorSd, minSamples / 2, rounds)
  const clear = (q: { value: number; error: number } | undefined, sign: number) => !!q && q.value * sign >= keepZ * q.error
  const round = (v: number) => Math.round(v * 1000) / 1000
  const pairs: Record<string, number> = {}
  for (const [key, q] of all.pairs) {
    const sign = Math.sign(q.value)
    if (Math.abs(q.value) >= minEffect && clear(a.pairs.get(key), sign) && clear(b.pairs.get(key), sign)) pairs[key] = round(Math.max(-0.8, Math.min(0.8, q.value)))
  }
  // The values to go with them: refitted with only the kept pairs.
  const final = fitAll(model, samples, priorSd, minSamples, rounds, new Set(Object.keys(pairs)))
  const weights = { ...model.weights }
  const byPlayers = { ...model.byPlayers }
  for (const [id, v] of final.ones) weights[id] = round(v)
  for (const [n, v] of final.bases) byPlayers[n] = round(v)
  for (const [key, q] of final.pairs) pairs[key] = round(Math.max(-0.8, Math.min(0.8, q.value)))
  // Each character's typical effect: its own weight plus its pairs, as often as its
  // partners are in the setups it is in.
  const alone: Record<string, number> = {}
  const withId = new Map<string, number>()
  const together = new Map<string, number>()
  for (const s of samples) {
    const ids = [...new Set(s.bag)]
    for (const id of ids) withId.set(id, (withId.get(id) ?? 0) + 1)
    for (const key of Object.keys(pairs)) {
      const [x, y] = key.split('+')
      if (ids.includes(x) && ids.includes(y)) together.set(key, (together.get(key) ?? 0) + 1)
    }
  }
  for (const [id, w] of Object.entries(weights)) {
    let v = w
    for (const [key, e] of Object.entries(pairs)) {
      const [x, y] = key.split('+')
      if (x === id || y === id) v += (e * (together.get(key) ?? 0)) / Math.max(1, withId.get(id) ?? 0)
    }
    alone[id] = round(v)
  }
  return { pairs, tested: all.pairs.size, model: { ...model, weights, byPlayers, pairs, alone } }
}

/** Fits single values, baselines and pairs together (see fitPairs). `only`: just these pairs. */
function fitAll(model: BalanceModel, samples: Sample[], priorSd: number, minSamples: number, rounds: number, only?: Set<string>) {
  const noPairs = { ...model, pairs: undefined }
  const x = samples.map((s) => {
    const p = Math.min(1 - 1e-9, Math.max(1e-9, predictGoodWin(noPairs, s.bag)))
    return Math.log(p / (1 - p))
  })
  // Characters in every sample (a script's only Demon) can't be told apart from the rest.
  const everywhere = new Set(samples.length ? samples[0].bag.filter((id) => samples.every((s) => s.bag.includes(id))) : [])
  // Every parameter is a list of (sample, copies) it touches, a current value, and a prior.
  type Param = { key: string; kind: 'pair' | 'one' | 'base'; at: number[]; times: number[]; value: number; mean: number; precision: number; error: number }
  const params: Param[] = []
  const add = (key: string, kind: Param['kind'], at: number[], times: number[], value: number, mean: number, sd: number) =>
    params.push({ key, kind, at, times, value, mean, precision: 1 / sd ** 2, error: 1 })
  const uses = new Map<string, { at: number[]; times: number[] }>()
  const groups = new Map<number, number[]>()
  const seen = new Map<string, number[]>()
  samples.forEach((s, k) => {
    groups.set(s.bag.length, [...(groups.get(s.bag.length) ?? []), k])
    const counts = new Map<string, number>()
    for (const id of s.bag) counts.set(id, (counts.get(id) ?? 0) + 1)
    for (const [id, c] of counts) {
      if (everywhere.has(id)) continue
      const o = uses.get(id) ?? { at: [], times: [] }
      o.at.push(k)
      o.times.push(c)
      uses.set(id, o)
    }
    const ids = [...counts.keys()].filter((id) => !everywhere.has(id)).sort()
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        const key = pairKey(ids[i], ids[j])
        const list = seen.get(key)
        if (list) list.push(k)
        else seen.set(key, [k])
      }
  })
  for (const [n, at] of groups) {
    const b = model.byPlayers[n] ?? model.bias
    add(String(n), 'base', at, at.map(() => 1), b, b, 2)
  }
  // Single values may move (a loose prior around the first fit); pairs start at 0.
  for (const [id, o] of uses) add(id, 'one', o.at, o.times, model.weights[id] ?? 0, model.weights[id] ?? 0, 0.5)
  const candidates = [...seen].filter(([key, ks]) => ks.length >= minSamples && (!only || only.has(key)))
  for (const [key, ks] of candidates) add(key, 'pair', ks, ks.map(() => 1), 0, 0, priorSd)

  for (let r = 0; r < rounds; r++) {
    for (const q of params) {
      let grad = 0
      let hess = 0
      for (let i = 0; i < q.at.length; i++) {
        const k = q.at[i]
        const c = q.times[i]
        const p = sigmoid(x[k])
        grad += (samples[k].rate - p) * samples[k].games * c
        hess += p * (1 - p) * samples[k].games * c * c
      }
      // One Newton step on this value, with its prior pulling it to its mean.
      const step = (grad - q.precision * (q.value - q.mean)) / (hess + q.precision)
      q.value += step
      for (let i = 0; i < q.at.length; i++) x[q.at[i]] += step * q.times[i]
      q.error = 1 / Math.sqrt(hess + q.precision)
    }
  }
  const pairs = new Map<string, { value: number; error: number }>()
  const ones = new Map<string, number>()
  const bases = new Map<string, number>()
  for (const q of params) {
    if (q.kind === 'pair') pairs.set(q.key, { value: q.value, error: q.error })
    else if (q.kind === 'one') ones.set(q.key, q.value)
    else bases.set(q.key, q.value)
  }
  return { pairs, ones, bases }
}
