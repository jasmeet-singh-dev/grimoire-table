import { LABELS } from '../data/characterTraits'
import { KNOWN_LABELS, TESTED_CLOCKTOWER_IDS } from '../data/clocktower'
import { LEARNED_BALANCE } from '../data/learnedBalance'
import type { Role, Script } from '../types'
import { classifyAbility, type Label } from '../scripts/classifyAbility'
import { seededRandom } from '../game/random'
import { bagProblems, randomBag, type Bag } from '../game/setup'

// The setup count, like blackjack's Hi-Lo card count: every character is worth +1, 0
// or −1, and a setup's count is the sum. A count above "fair" favours good; below it
// favours evil. Fair depends on the script and the number of players (like the
// true count depends on the decks left), so the app reports the count relative to it.

export type LabelOverrides = Record<string, Record<string, Label>> // script id → role id → value

export interface CountValue {
  label: Label
  source: 'you' | 'script file' | 'tested' | 'known character (not simulated yet)' | 'read from ability'
  reason: string
}

const norm = (id: string) => id.toLowerCase().replace(/[^a-z0-9]/g, '')

const WEREWOLF_IDS = new Set(['villager', 'werewolf', 'seer', 'witch', 'bodyguard', 'hunter', 'mason', 'cupid', 'defender', 'nurse', 'scapegoat', 'tanner'])

/** A character's count value, and where it came from. */
export function countValue(role: Role, script: Script, overrides: LabelOverrides = {}): CountValue {
  const yours = overrides[script.id]?.[role.id]
  if (yours !== undefined) return { label: yours, source: 'you', reason: 'Set by you' }
  if (role.label !== undefined) return { label: role.label, source: 'script file', reason: "From the script's JSON" }
  // Names repeat across games (Werewolf's Witch is good; another game's Witch may be an
  // evil Minion), so tested values only count for the same kind of game.
  const clocktower = script.teams.some((t) => t.id === 'demons')
  const id = norm(role.id)
  const sameGame = clocktower ? !WEREWOLF_IDS.has(id) || TESTED_CLOCKTOWER_IDS.has(id) : WEREWOLF_IDS.has(id)
  const tested = sameGame ? LABELS[id] : undefined
  if (tested !== undefined) return { label: tested, source: 'tested', reason: 'Built-in value, checked against simulated games' }
  const known = clocktower ? KNOWN_LABELS[id] : undefined
  if (known !== undefined) return { label: known, source: 'known character (not simulated yet)', reason: 'Value from what this character does' }
  const read = classifyAbility(role, script)
  return { label: read.label, source: 'read from ability', reason: read.reason }
}

/** The running count of a bag: the sum of its characters' values. */
export function setupCount(script: Script, bag: Bag, overrides: LabelOverrides = {}): number {
  return bag.reduce((n, id) => {
    const role = script.roles.find((r) => r.id === id)
    return role ? n + countValue(role, script, overrides).label : n
  }, 0)
}


const fairCache = new Map<string, number>()

/**
 * The count of a fair setup for this script and player count. From the trained model
 * (where good wins 50%) when there is one; otherwise the average count of valid random
 * setups, which is the best guess without played games.
 */
export function fairCount(script: Script, players: number, overrides: LabelOverrides = {}): number {
  const learned = LEARNED_BALANCE.find((m) => m.scriptId === script.id)?.meta.count?.fair[players]
  const custom = overrides[script.id] && Object.keys(overrides[script.id]).length > 0
  if (learned !== undefined && !custom) return learned
  const key = `${script.id}|${players}|${JSON.stringify(overrides[script.id] ?? {})}|${script.roles.length}`
  const cached = fairCache.get(key)
  if (cached !== undefined) return cached
  const rng = seededRandom(players * 97 + script.roles.length)
  let total = 0
  let n = 0
  for (let i = 0; i < 300; i++) {
    const { bag, shown } = randomBag(script, players, rng)
    if (bag.length !== players || bagProblems(script, players, bag, shown).length) continue
    total += setupCount(script, bag, overrides)
    n++
  }
  const fair = n ? Math.round((total / n) * 10) / 10 : 0
  fairCache.set(key, fair)
  return fair
}

/** "+2 above fair: favours good", in words. */
export function countVerdict(relative: number): string {
  const r = Math.round(relative * 10) / 10
  const sign = r > 0 ? `+${r}` : `${r}`
  if (r >= 2) return `${sign} above fair: favours good`
  if (r >= 1) return `${sign} above fair: leans good`
  if (r <= -2) return `${sign} below fair: favours evil`
  if (r <= -1) return `${sign} below fair: leans evil`
  return `${sign} from fair: balanced`
}
