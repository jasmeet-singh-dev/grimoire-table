// A simplified game simulator, used to train and test the setup advisor.
//
// It does not play like real people (no table talk or bluffing), but it gives every
// character its effect and keeps the win conditions, so that comparing thousands of
// games shows which setups favour good or evil. Players act on simple rules:
//   - Information characters raise or lower the town's suspicion of players; the
//     Poisoner, Drunk, Spy and Recluse make that information wrong.
//   - Each day the town executes its most suspected player (with some noise).
//   - Demons/Werewolves kill at night; protectors and savers sometimes stop them.

import type { Script } from '../types'
import type { Bag, ShownTokens } from '../game/setup'
import { evilTeamId, isClocktower } from '../game/setup'
import { simulateClocktower } from '../data/clocktower'
import { pick, shuffle, type Rng } from '../game/random'

export type Winner = 'good' | 'evil'

const norm = (id: string) => id.toLowerCase().replace(/[^a-z0-9]/g, '')


// Calibration: how much better than chance the village reads people. Tuned so that
// random setups come out near 50/50 (see the training report).
const WOLF_TELL = 1.1

export function simulate(script: Script, bag: Bag, shown: ShownTokens, rng: Rng): Winner {
  return isClocktower(script) ? simulateClocktower(script, bag, shown, rng) : simulateWerewolf(script, bag, rng)
}

// Werewolf (the printed cards)

function simulateWerewolf(script: Script, bag: Bag, rng: Rng): Winner {
  const ids = shuffle(bag, rng).map(norm)
  const team = ids.map((id) => script.roles.find((r) => norm(r.id) === id)?.teamId)
  const wolf = (i: number) => team[i] === evilTeamId(script)
  const alive = ids.map(() => true)
  const living = () => alive.map((a, i) => (a ? i : -1)).filter((i) => i >= 0)
  const firstNightKills = !script.roles.some((r) => (r.killsFrom ?? 1) > 1)

  // Masons vouch for each other: the village (mostly) trusts them.
  const masons = living().filter((i) => ids[i] === 'mason')
  const cleared = new Set<number>(masons.length >= 2 && rng() < 0.7 ? masons : [])
  const knownWolves = new Set<number>()
  const checked = new Set<number>()
  let seerRevealed = false
  let healLeft = ids.includes('witch')
  let killLeft = ids.includes('witch')

  const winner = (): Winner | null => {
    const l = living()
    const wolves = l.filter(wolf).length
    if (wolves === 0) return 'good'
    if (wolves >= l.length - wolves) return 'evil'
    return null
  }
  const kill = (i: number) => {
    if (!alive[i]) return
    alive[i] = false
    if (ids[i] === 'hunter') {
      // The Hunter shoots a known Werewolf if the Seer named one, else a random suspect.
      const known = [...knownWolves].filter((k) => alive[k] && seerRevealed)
      const target = pick(known.length ? known : living().filter((k) => !cleared.has(k)), rng)
      if (target !== undefined) alive[target] = false
    }
  }
  const holder = (id: string) => living().find((i) => ids[i] === id)

  for (let night = 1; night <= 30; night++) {
    // Night
    const seer = holder('seer')
    if (seer !== undefined) {
      const target = pick(living().filter((i) => i !== seer && !checked.has(i)), rng)
      if (target !== undefined) {
        checked.add(target)
        if (wolf(target)) knownWolves.add(target)
        else if (seerRevealed) cleared.add(target)
      }
    }
    if (night >= 2 || firstNightKills) {
      const guard = holder('bodyguard') ?? holder('defender')
      const protectedId =
        guard === undefined
          ? -1
          : seerRevealed && seer !== undefined && seer !== guard
            ? seer
            : (pick(living().filter((i) => i !== guard), rng) ?? -1)
      const goodAlive = living().filter((i) => !wolf(i))
      const victim = seerRevealed && seer !== undefined ? seer : pick(goodAlive, rng)
      const deaths: number[] = []
      if (victim !== undefined && victim !== protectedId) {
        const witch = holder('witch')
        const nurse = holder('nurse')
        if (witch !== undefined && healLeft && rng() < 0.6) healLeft = false
        else if (nurse !== undefined && rng() < 0.5) {
          /* saved by the Nurse */
        } else deaths.push(victim)
      }
      const witch = holder('witch')
      if (witch !== undefined && killLeft && night >= 2 && rng() < 0.3) {
        killLeft = false
        const known = [...knownWolves].filter((k) => alive[k] && seerRevealed)
        const target = pick(known.length ? known : living().filter((i) => i !== witch && !cleared.has(i)), rng)
        if (target !== undefined) deaths.push(target)
      }
      deaths.forEach(kill)
      const w = winner()
      if (w) return w
    }

    // Day: the Seer may come out; the village lynches a suspect.
    const seerNow = holder('seer')
    if (seerNow !== undefined && !seerRevealed && [...knownWolves].some((k) => alive[k]) && rng() < 0.55) {
      seerRevealed = true
      cleared.add(seerNow)
    }
    const accused = [...knownWolves].filter((k) => alive[k])
    let lynched: number | undefined
    if (seerRevealed && seerNow !== undefined && accused.length && rng() < 0.85) lynched = accused[0]
    else {
      // No hard information: a nearly random lynch, with small tells. Players who were
      // vouched for (Masons, a Seer's cleared pick) are much less likely to be chosen.
      const pool = living()
      const weights = pool.map((i) => (cleared.has(i) ? 0.35 : 1) * (wolf(i) ? WOLF_TELL : 1))
      let roll = rng() * weights.reduce((a, b) => a + b, 0)
      lynched = pool.find((_, k) => (roll -= weights[k]) < 0) ?? pool.at(-1)
    }
    if (lynched !== undefined) kill(lynched)
    const w = winner()
    if (w) return w
  }
  return 'evil'
}
