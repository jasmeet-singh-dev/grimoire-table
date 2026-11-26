import { hasTraits, INTERACTIONS, traitsFor, type Trait } from '../data/characterTraits'
import { simModelFor } from './labModels'
import { countVerdict, fairCount, setupCount, type LabelOverrides } from './count'
import { simulate } from './simulate'
import { pairsIn, predictGoodWin, type BalanceModel } from './train'
import type { Role, Script } from '../types'
import { bagProblems, evilTeamId, isClocktower, randomBag, shownChoices, teamWords, type Bag, type ShownTokens } from '../game/setup'
import type { PersonalModel } from './characterValue'
import { funOf, type FunModel } from './funModel'
import { STUDY_EFFECTS } from './studyEffects'

/**
 * What the lab measured about these characters on this script (npm run lab:study): good's
 * win chance (base at this table size plus each character's effect), and how chaotic,
 * misleading and beginner-friendly they make games. Undefined if the script wasn't studied.
 */
export function measuredSetup(script: Script, bag: Bag, players: number) {
  const study = STUDY_EFFECTS[script.id]
  if (!study) return undefined
  const sizes = Object.keys(study.base).map(Number)
  if (!sizes.length) return undefined
  const nearest = sizes.reduce((a, b) => (Math.abs(b - players) < Math.abs(a - players) ? b : a))
  const fx = [...new Set(bag)].flatMap((id) => (study.effects[id] ? [{ id, ...study.effects[id] }] : []))
  const sum = (k: 'chaos' | 'wrongInfo' | 'beginner' | 'goodWin') => fx.reduce((t, x) => t + x[k], 0)
  const top = (k: 'chaos' | 'wrongInfo' | 'beginner', sign: 1 | -1) => fx.filter((x) => x[k] * sign > 0.02).sort((a, b) => (b[k] - a[k]) * sign).slice(0, 3).map((x) => x.id)
  return {
    goodWin: Math.min(0.95, Math.max(0.05, study.base[nearest] + sum('goodWin'))),
    chaos: sum('chaos'),
    wrongInfo: sum('wrongInfo'),
    beginner: sum('beginner'),
    chaotic: top('chaos', 1),
    calm: top('chaos', -1),
    misleading: top('wrongInfo', 1),
    hard: top('beginner', -1),
  }
}

// The setup advisor: instead of one blind random draw, it makes many valid setups,
// scores each for balance (does either side have an unfair edge?) and interest
// (information, misinformation, day-time drama, good character interactions), and
// suggests the best few, with the reasons in plain words.

export type SetupStyle = 'balanced' | 'beginner' | 'chaotic' | 'good' | 'evil'

export const STYLE_LABELS: Record<SetupStyle, string> = {
  balanced: 'Balanced',
  beginner: 'Beginner-friendly',
  chaotic: 'Chaotic',
  good: 'Good-leaning',
  evil: 'Evil-leaning',
}

export interface SetupSuggestion {
  bag: Bag
  shown: ShownTokens
  score: number
  /** −1 (evil has the edge) … 0 (fair) … +1 (good has the edge). */
  balance: number
  /** The trained model's estimate that good wins (0–1), when the script has a model. */
  goodWinChance?: number
  /** The blackjack-style count (sum of +1 / 0 / −1) and the fair count for this table. */
  count: number
  fairCount: number
  balanceLabel: string
  reasons: string[] // why this is a good game
  warnings: string[] // things to watch out for
}

const norm = (id: string) => id.toLowerCase().replace(/[^a-z0-9]/g, '')

function rolesIn(script: Script, bag: Bag): Role[] {
  return bag.map((id) => script.roles.find((r) => r.id === id)).filter((r): r is Role => r !== undefined)
}



/** Tags read from a character's guide (made in Python), if it has any. */
export type GuideTags = (role: Role) => Trait[]
/** A character's tags: the advisor's own list, or its guide's when the list doesn't know it. */
const tagsOf = (role: Role, guideTags: GuideTags) => (hasTraits(role.id) ? traitsFor(role.id, role.teamId).tags : guideTags(role))
const names = (roles: Role[]) => [...new Set(roles.map((r) => r.name))].join(', ')

/** How close a count is to a target range: 0 inside it, growing outside it. */
const miss = (n: number, lo: number, hi: number) => (n < lo ? lo - n : n > hi ? n - hi : 0)

/** Without a model: within 1 count of the target is on target (balance is count / 4). */
const COUNT_BAND = 0.25

function balanceLabel(b: number, fairBand = 0.25): string {
  if (b <= -0.6) return 'Strongly favours evil'
  if (b <= -fairBand) return 'Leans evil'
  if (b < fairBand + 0.0001) return 'Fair'
  if (b < 0.6) return 'Leans good'
  return 'Strongly favours good'
}

/**
 * The balance each style aims for (−1 evil … +1 good). With a trained model this is
 * the win chance: 0 = 50%, +0.24 = good wins about 62%, −0.24 = about 38%.
 */
const TARGET: Record<SetupStyle, number> = { balanced: 0, beginner: 0.04, chaotic: -0.02, good: 0.24, evil: -0.24 }
/** ±4 points of good's win chance around the target counts as on target. */
const MODEL_BAND = 0.08

/**
 * Character interactions make a better story, but with diminishing returns: the first
 * two count fully, the rest only a little, so one character (like the Recluse) that
 * appears in many pairs doesn't take over every suggestion. At most 3 are listed.
 */
function interactionBonus(ids: Set<string>, reasons: string[], each: number): number {
  const found = INTERACTIONS.filter(({ ids: [a, b] }) => ids.has(a) && ids.has(b))
  reasons.push(...found.slice(0, 3).map((f) => f.why))
  return found.reduce((n, _, i) => n + (i < 2 ? each : each * 0.2), 0)
}

function scoreClocktower(script: Script, bag: Bag, shown: ShownTokens, style: SetupStyle, players: number, guideTags: GuideTags) {
  const roles = rolesIn(script, bag)
  const tagged = (all: Role[], tag: Trait) => all.filter((r) => tagsOf(r, guideTags).includes(tag))
  const townsfolk = roles.filter((r) => r.teamId === 'townsfolk')
  const info = [...tagged(roles, 'info-first'), ...tagged(roles, 'info-ongoing'), ...tagged(roles, 'info-death')]
  const ongoing = tagged(roles, 'info-ongoing')
  const protect = tagged(roles, 'protect')
  const day = tagged(roles, 'day-action')
  const misinfo = tagged(roles, 'misinfo')
  const complex = tagged(roles, 'complex')
  const ids = new Set(roles.map((r) => norm(r.id)))
  const reasons: string[] = []
  const warnings: string[] = []
  let interest = 0

  // Information: enough to work with, not so much that evil is solved on day one.
  const infoLo = Math.max(2, Math.round(townsfolk.length * 0.4))
  const infoHi = Math.max(infoLo + 1, Math.round(townsfolk.length * 0.7))
  interest -= miss(info.length, infoLo, infoHi) * 1.5
  if (info.length >= infoLo && info.length <= infoHi) reasons.push(`Good amount of information: ${names(info)}`)
  else if (info.length > infoHi) warnings.push(`A lot of information (${info.length}): evil may be found quickly`)
  else warnings.push(`Little information (${info.length}): the town will be guessing`)

  if (ongoing.length > 0) {
    interest += 1
    reasons.push(`Information every night keeps the game moving: ${names(ongoing)}`)
  } else warnings.push('No information after the first night: later days rely on talk and deduction')

  // Misinformation is what makes storyteller games interesting; how much depends on the style.
  const [misLo, misHi] = style === 'beginner' ? [0, 1] : style === 'chaotic' ? [3, 5] : [1, 2]
  interest -= miss(misinfo.length, misLo, misHi) * (style === 'chaotic' ? 1.5 : 1.2)
  if (misinfo.length > 0) reasons.push(`Misinformation, so good can't trust everything: ${names(misinfo)}`)
  else if (style !== 'beginner') warnings.push('No misinformation: good information will all be true')

  if (shown.drunk) {
    const fake = script.roles.find((r) => r.id === shown.drunk)
    if (fake && tagsOf(fake, guideTags).some((t) => t.startsWith('info'))) {
      interest += 0.8
      reasons.push(`The Drunk thinks they are the ${fake.name}: their false information will cause doubt`)
    }
  }

  // Protection: some is fun, too much leaves the Demon unable to kill.
  interest -= miss(protect.length, 0, 2) * 1.5
  if (protect.length >= 3) warnings.push(`Lots of protection (${names(protect)}): the Demon may struggle to kill`)

  if (day.length > 0) {
    interest += 1
    reasons.push(`Day-time drama: ${names(day)} can act in public`)
  } else interest -= 0.5

  interest += interactionBonus(ids, reasons, 1)

  if (style === 'beginner') {
    interest -= complex.length * 4
    if (complex.length) warnings.push(`Trickier characters for new players: ${names(complex)}`)
  }

  const outsiders = roles.filter((r) => r.teamId === 'outsiders')
  if (players >= 7 && outsiders.length === 0) reasons.push('No Outsiders: a cleaner game for the town')

  return { interest, reasons, warnings }
}

function scoreWerewolf(script: Script, bag: Bag, style: SetupStyle, guideTags: GuideTags) {
  const roles = rolesIn(script, bag)
  const tagged = (all: Role[], tag: Trait) => all.filter((r) => tagsOf(r, guideTags).includes(tag))
  const E = evilTeamId(script)
  const specials = [...new Set(roles.filter((r) => r.teamId !== E && !r.multiple).map((r) => r.id))]
  const groups = tagged(roles, 'social')
  const twists = tagged(roles, 'twist')
  const protect = tagged(roles, 'protect')
  const ids = new Set(roles.map((r) => norm(r.id)))
  const reasons: string[] = []
  const warnings: string[] = []
  let interest = 0

  const [lo, hi] = style === 'beginner' ? [1, 2] : style === 'chaotic' ? [3, 6] : [2, 4]
  interest -= miss(specials.length + (groups.length ? 1 : 0), lo, hi) * 1.2
  if (specials.length) reasons.push(`Special roles to make the nights interesting: ${names(roles.filter((r) => specials.includes(r.id)))}`)
  if (groups.length) {
    interest += 0.6
    reasons.push(`${names(groups)}: a trusted group that drives table talk`)
  }
  if (twists.length) {
    interest += 0.5 * twists.length
    reasons.push(`Twists that can turn the game: ${names(twists)}`)
  }
  if (protect.length >= 3) warnings.push(`Lots of protection (${names(protect)}): the Werewolves may struggle`)
  const wolves = roles.filter((r) => r.teamId === E).length
  if (specials.length <= 1 && !groups.length) {
    warnings.push(
      E === 'werewolves'
        ? `Few special roles keep this fair: with ${wolves} ${wolves === 1 ? 'Werewolf' : 'Werewolves'}, every special villager helps the village. For more specials, choose Good-leaning.`
        : `Few special roles keep this fair: with ${wolves} in ${teamWords(script).evilMany}, every special town role helps the town. For more specials, choose Good-leaning.`,
    )
  }
  interest += interactionBonus(ids, reasons, 0.8)
  const villagers = roles.filter((r) => r.multiple && r.teamId !== E && !r.setupCount).length
  if (villagers > roles.length / 2) warnings.push(`${villagers} plain Villagers: quieter nights`)
  return { interest, reasons, warnings }
}

const FUN_WEIGHT = 1.5

/** One random swap of a character for another of its team, or null if it breaks the setup. */
function swapOne(script: Script, players: number, from: { bag: Bag; shown: ShownTokens }, keep: string[], random: () => number) {
  const i = Math.floor(random() * from.bag.length)
  const out = from.bag[i]
  if (keep.includes(out)) return null
  const team = script.roles.find((r) => r.id === out)?.teamId
  const options = script.roles.filter((r) => r.teamId === team && !from.bag.includes(r.id) && !r.multiple)
  const pick = options[Math.floor(random() * options.length)]
  if (!pick) return null
  const bag = from.bag.map((id, j) => (j === i ? pick.id : id))
  const shown: ShownTokens = { ...from.shown }
  delete shown[out]
  // A character shown another token (the Drunk) needs one that isn't in the bag.
  for (const id of Object.keys(shown)) if (bag.includes(shown[id])) delete shown[id]
  for (const id of bag) {
    if (!script.roles.find((r) => r.id === id)?.seesAs || shown[id]) continue
    const choices = shownChoices(script, id, bag)
    if (!choices.length) return null
    shown[id] = choices[Math.floor(random() * choices.length)].id
  }
  return bagProblems(script, players, bag, shown).length ? null : { bag, shown }
}

/**
 * Suggests the best `count` setups for this script, player count and style.
 * `keep` lists characters that must be in every suggestion.
 */
export function adviseSetups(
  script: Script,
  players: number,
  style: SetupStyle,
  options: {
    keep?: string[]
    random?: () => number
    tries?: number
    count?: number
    model?: BalanceModel
    /** Your own count values (from the script sheet). */
    labels?: LabelOverrides
    /** Games to play per shortlisted setup to check the model (0 to skip). */
    verifyGames?: number
    /** Character values from your ratings and games (used when there is any evidence). */
    personal?: PersonalModel
    /** What your game ratings say about each character. */
    fun?: FunModel
    /** Swaps to try on each of the best setups, to improve them (0 to skip). */
    improveSteps?: number
    /** Tags from the characters' guides, for characters the trait list doesn't know. */
    guideTags?: GuideTags
  } = {},
): SetupSuggestion[] {
  const { keep = [], random = Math.random, tries = 600, count = 3, labels = {}, guideTags = () => [] } = options
  // Your own values when you have rated characters or played games on this script; else
  // the trained model (npm run train) when the script has one; else the count.
  const found = simModelFor(script.id)
  const sim = found?.model
  const ev = options.personal?.evidence
  const personal = ev && ev.games + ev.ratings > 0 ? options.personal : undefined
  const model = options.model ?? personal?.model ?? sim
  const fun = options.fun && options.fun.rated > 0 ? options.fun : undefined
  const candidates: { bag: Bag; shown: ShownTokens; count: number }[] = []
  for (let i = 0; i < tries; i++) {
    const { bag, shown } = randomBag(script, players, random, keep)
    if (bag.length !== players || bagProblems(script, players, bag, shown).length > 0) continue
    if (!keep.every((id) => bag.includes(id))) continue
    candidates.push({ bag, shown, count: setupCount(script, bag, labels) })
  }
  if (candidates.length === 0) return []

  // Without a trained model (imported scripts), the count decides: each +1 above fair
  // leans the game a step towards good (4 above fair is "strongly good").
  const fair = fairCount(script, players, labels)
  const toBalance = (count: number) => Math.max(-1, Math.min(1, (count - fair) / 4))

  // The simulator can only check scripts it knows how to play.
  // A model from the lab already comes from smarter play than the simulator's, so only
  // the built-in model is checked against it.
  const verifyGames = options.verifyGames ?? (found?.from === 'built-in' ? 120 : 0)
  // How much a simulated result counts against the model: less when the model holds
  // your own ratings and games, which know your table better than the simulator does.
  const simShare = personal ? 0.4 : 0.75
  const score = (c: { bag: Bag; shown: ShownTokens; count: number }, measured?: number) => {
    // A measured win rate (from playing the setup) beats the model's estimate; without a
    // model, the lab's setup study (base rate plus each character's measured effect).
    const study = measuredSetup(script, c.bag, players)
    const chance = measured ?? (model ? predictGoodWin(model, c.bag) : study?.goodWin)
    // With a model: balance is the win chance mapped to −1…+1 (50% → 0, 75% → +0.5).
    const balance = chance !== undefined ? (chance - 0.5) * 2 : toBalance(c.count)
    const parts = isClocktower(script)
      ? scoreClocktower(script, c.bag, c.shown, style, players, guideTags)
      : scoreWerewolf(script, c.bag, style, guideTags)
    // Pairs of characters the lab found change each other: a real interaction makes a
    // better story, whichever side it helps (the balance already counts its effect).
    if (model?.pairs) {
      const strong = pairsIn(model, c.bag).filter((p) => Math.abs(p.effect) >= 0.06).sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect))
      const name = (id: string) => script.roles.find((r) => r.id === id)?.name ?? id
      strong.forEach((_, i) => (parts.interest += i < 2 ? 0.5 : 0.1))
      for (const p of strong.slice(0, 2)) {
        const pts = Math.round(p.effect * 25 * 10) / 10
        parts.reasons.push(`${name(p.a)} + ${name(p.b)} change each other: together ${pts > 0 ? '+' : ''}${pts} points for good (learned in the lab)`)
      }
    }
    // The study's measured feel of the game: chaos, wrong information, how easy for new players.
    if (study) {
      const name = (ids: string[]) => ids.map((id) => script.roles.find((r) => r.id === id)?.name ?? id).join(', ')
      if (style === 'chaotic') {
        parts.interest += study.chaos * 12 + study.wrongInfo * 4
        if (study.chaotic.length) parts.reasons.push(`Measured in the lab: these make games chaotic: ${name(study.chaotic)}`)
      } else if (style === 'beginner') {
        parts.interest += (study.beginner - study.wrongInfo * 0.5 - Math.max(0, study.chaos)) * 12
        if (study.hard.length) parts.warnings.push(`Measured in the lab: harder for new players: ${name(study.hard)}`)
      } else if (study.chaos > 0.15) parts.warnings.push(`Measured in the lab: a chaotic mix (${name(study.chaotic)})`)
      if (study.wrongInfo > 0.2 && style !== 'chaotic') parts.warnings.push(`Measured in the lab: a lot of the town's information will be false (${name(study.misleading)})`)
    }
    if (fun) {
      // Each star above your average is worth about as much as one good feature.
      const f = funOf(fun, script, c.bag)
      parts.interest += f.stars * FUN_WEIGHT
      if (f.liked.length) parts.reasons.push(`Your group rated games with these highly: ${f.liked.join(', ')}`)
      if (f.disliked.length) parts.warnings.push(`Games with these got low ratings from your group: ${f.disliked.join(', ')}`)
    }
    // Fairness matters most: an interesting game that one side can't win isn't fun.
    // With a model, ±4 points of win chance around the style's target counts as on
    // target; with the count alone, being within 1 of the target count does.
    const band = chance !== undefined ? MODEL_BAND : COUNT_BAND
    const gap = Math.max(0, Math.abs(balance - TARGET[style]) - band)
    const fairness = -gap * (chance !== undefined ? 30 : 16)
    return {
      bag: c.bag,
      shown: c.shown,
      count: c.count,
      fairCount: fair,
      score: parts.interest + fairness,
      balance,
      goodWinChance: chance,
      balanceLabel:
        chance !== undefined
          ? `${balanceLabel(balance, 0.1)} · good wins ~${Math.round(chance * 100)}%`
          : `${balanceLabel(balance, COUNT_BAND)} · count ${countVerdict(c.count - fair)}`,
      reasons: parts.reasons,
      warnings: parts.warnings,
    }
  }
  let scored = candidates.map((c) => score(c))
  scored.sort((a, b) => b.score - a.score)

  // Improve the best: swap one character at a time for another of the same team, and
  // keep each swap that scores better. Random draws find good areas; this climbs them.
  const steps = options.improveSteps ?? (isClocktower(script) ? 40 : 0)
  if (steps > 0) {
    const better = scored.slice(0, 16).map((start) => {
      let best = start
      for (let i = 0; i < steps; i++) {
        const next = swapOne(script, players, best, keep, random)
        if (!next) continue
        const tried = score({ ...next, count: setupCount(script, next.bag, labels) })
        if (tried.score > best.score) best = tried
      }
      return best
    })
    scored = [...better, ...scored].sort((a, b) => b.score - a.score)
  }

  // Check the model: play the most promising setups in the simulator and re-rank them
  // by how they actually did. Optimising against a model finds its blind spots; this
  // catches them before you see the suggestion.
  if (verifyGames > 0) {
    const seen = new Set<string>()
    const shortlist = scored.filter((s) => {
      const k = [...s.bag].sort().join(',')
      return !seen.has(k) && seen.add(k)
    }).slice(0, 24)
    const checked = shortlist.map((s) => {
      let good = 0
      for (let g = 0; g < verifyGames; g++) if (simulate(script, s.bag, s.shown, random) === 'good') good++
      const measured = good / verifyGames
      const blended = model ? simShare * measured + (1 - simShare) * predictGoodWin(model, s.bag) : measured
      return score(s, blended)
    })
    checked.sort((a, b) => b.score - a.score)
    scored = [...checked, ...scored.filter((s) => !shortlist.includes(s))]
  }

  // Pick the best, but make the suggestions genuinely different from each other.
  const picked: SetupSuggestion[] = []
  const key = (bag: Bag) => [...bag].sort().join(',')
  const overlap = (a: Bag, b: Bag) => {
    const setA = new Set(a)
    return [...new Set(b)].filter((x) => setA.has(x)).length / new Set([...a, ...b]).size
  }
  // Variety must not override the style: when enough setups are on target (within
  // twice the band), choose only among those. Otherwise use what there is.
  const tolerance = (model ? MODEL_BAND : 0.25) * 2
  const onTarget = scored.filter((x) => Math.abs(x.balance - TARGET[style]) <= tolerance)
  if (onTarget.length >= count) scored = onTarget

  // The evil team shapes the game most, so first try to give each suggestion its own.
  const evilKey = (bag: Bag) =>
    rolesIn(script, bag)
      .filter((r) => script.teams.find((t) => t.id === r.teamId)?.alignment === 'evil')
      .map((r) => r.id)
      .sort()
      .join(',')
  const evilTeams = new Set(scored.map((s) => evilKey(s.bag))).size
  for (const s of scored) {
    if (picked.some((p) => key(p.bag) === key(s.bag) || overlap(p.bag, s.bag) > 0.75)) continue
    if (evilTeams >= count && picked.some((p) => evilKey(p.bag) === evilKey(s.bag))) continue
    // Don't let one supporting evil character (a Minion) be in every suggestion.
    if (picked.length === count - 1 && count > 1 && everywhere([...picked.map((p) => p.bag), s.bag]).length > 0 && hasAlternative(scored, picked)) continue
    picked.push(s)
    if (picked.length === count) break
  }
  for (const s of scored) {
    if (picked.length >= count) break
    if (!picked.some((p) => key(p.bag) === key(s.bag))) picked.push(s)
  }
  // Flag it when a style's target can't be reached with this script and player count.
  const best = picked[0]
  if (best && (style === 'good' || style === 'evil') && best.goodWinChance !== undefined) {
    const short = style === 'good' ? best.balance < TARGET.good - MODEL_BAND : best.balance > TARGET.evil + MODEL_BAND
    if (short) {
      for (const p of picked) {
        p.warnings.unshift(
          `This is as far towards ${style} as ${script.name} allows at ${players} players (good wins ~${Math.round((p.goodWinChance ?? 0.5) * 100)}%).`,
        )
      }
    }
  }
  return picked

  /** Minions (evil, not the Demon or Werewolves) that are in every one of these bags. */
  function everywhere(bags: Bag[]): string[] {
    const minions = (bag: Bag) => rolesIn(script, bag).filter((r) => r.teamId === 'minions').map((r) => r.id)
    return minions(bags[0]).filter((id) => bags.every((b) => b.includes(id)))
  }
  /** Is there any candidate that would avoid a Minion repeated in every suggestion? */
  function hasAlternative(all: SetupSuggestion[], chosen: SetupSuggestion[]): boolean {
    return all.some((c) => !chosen.includes(c) && everywhere([...chosen.map((p) => p.bag), c.bag]).length === 0)
  }
}
