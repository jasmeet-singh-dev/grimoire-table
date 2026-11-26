import type { Role } from '../types'
import { normalizeCharacterId } from '../data/characters'
import BLOCKS from './blocks.json'
import type { ByHand, Condition, Effect, EffectKind, Group, Learn, Lesson, Program, Rule, TeamName, Who } from './language'

// Turns a character's program (language.ts) into the settings the grimoire runs. Every
// part either maps onto a setting, or is returned as a note for the Storyteller: a byHand
// part (no block for it yet), or a block the Python engine runs but the app doesn't yet,
// written out from what blocks.json says the block means.

export interface Compiled {
  rules: Partial<Role>
  /** What the Storyteller does: `later` marks a block the app will run itself one day. */
  byHand: { kind: ByHand; note: string; later?: boolean }[]
  /** Which nights the program says the character wakes (to check against the night order). */
  wakes: { first: boolean; other: boolean }
}

/** For each effect: null if the app runs it (as a setting below), else what kind of
 * Storyteller job it is until the app does. Typed by the language and checked against
 * blocks.json (tests/rules/language.test.ts), so a new block can't be forgotten here. */
export const APP: Record<EffectKind, ByHand | null> = {
  kill: null, protect: null, safe: null, mark: null, learn: null, swapWithDemon: null, gainExecuted: null,
  addsToBag: null, transformsIfChosen: null, minionsLearn: null, mad: null, markEach: null, executeNominator: null,
  killIfDemon: null, deflectKill: null, registersAs: null, seesAs: null, outsiders: null, byHand: null,
  become: 'become', swapCharacters: 'become', gainAbility: 'gain-ability', regainAbility: 'gain-ability',
  execute: 'death', win: 'win-or-lose', ask: 'learn', nominations: 'vote', extraNomination: 'vote',
  swapSeats: 'other', noPrivateTalk: 'other', grant: 'other', drunk: 'drunk-or-poisoned',
  votesOnlyWith: 'vote', guessCharacters: 'learn', block: 'other', frame: 'other',
}

const WAKE_IF: Partial<Record<TeamName | 'anyone', Role['wakeIf']>> = { outsiders: 'outsider-died-today' }

function wakeIf(c: Condition): Role['wakeIf'] | undefined {
  if ('diedToday' in c) return WAKE_IF[c.diedToday]
  if ('executedToday' in c) return 'execution-today'
  if ('diedTonight' in c || 'killedBy' in c) return 'died-tonight'
  if ('demonDied' in c) return 'demon-died'
  return undefined
}

/** The named lessons the grimoire works out itself. */
const NIGHT_INFO: Partial<Record<Lesson, NonNullable<Role['nightInfo']>>> = {
  'evil-pairs': 'evil-pairs', 'evil-neighbours': 'evil-neighbours', 'any-demon': 'any-demon',
  'executed-character': 'executed-character', 'target-character': 'target-character',
  'outsiders-in-play': 'outsiders-in-play', 'good-and-evil': 'good-and-evil', 'is-evil': 'is-evil',
  'marked-character': 'marked-character', 'different-type': 'different-type', lunatic: 'lunatic',
}

function picks(who: Who | undefined): number {
  if (!who) return 0
  if ('choose' in who) return who.choose
  if ('storytellerChooses' in who) return who.storytellerChooses
  return 0
}

/** Every rule, with those granted to other players. */
function* deep(program: Program): Generator<Rule> {
  for (const r of program) {
    yield r
    for (const e of r.do) if ('grant' in e) yield* deep([e.grant])
  }
}

const night = (r: Rule) => ('night' in r.when ? r.when.night : 'demonDies' in r.when ? 'other' : undefined)
const has = <K extends string>(e: Effect, key: K): e is Extract<Effect, Record<K, unknown>> => key in e
const kindOf = (e: Effect) => Object.keys(e).find((k) => k in APP) as EffectKind

// --- saying a block in words (from blocks.json) --------------------------------------------

type Said = { say?: string | Record<string, string> }

function say(table: Record<string, Said>, part: object): string {
  const [kind, value] = Object.entries(part).find(([k]) => k in table) ?? []
  const s = kind ? table[kind].say : undefined
  const text = typeof s === 'string' ? s : s?.[String(value)] ?? ''
  return text.replace('{v}', String(value))
}

function sayGroup(g: Group | undefined): string {
  return Object.entries(g ?? {}).map(([k, v]) => (v === true ? k : `${k} ${v}`)).join(', ')
}

function sayLearn(learn: Learn): string {
  const q = typeof learn === 'string' ? (BLOCKS.learn.aliases as Record<string, Learn>)[learn] ?? learn : learn
  if (typeof q === 'string') return `they learn: ${q.replace(/-/g, ' ')}`
  const asks: Record<string, string> = BLOCKS.learn.asks
  const what = asks[q.ask].replace(/\.$/, '').toLowerCase()
  return q.ask === 'distance' ? `they learn ${what} (from: ${sayGroup(q.from)}; to: ${sayGroup(q.to)})` : `they learn ${what} (${sayGroup(q.of)})`
}

function sayEffect(e: Effect): string {
  if (has(e, 'learn')) return sayLearn(e.learn)
  if (has(e, 'grant')) return `${say(BLOCKS.rule as Record<string, Said>, { by: e.grant.by ?? 'self' }) || 'another player'}: ${describe(e.grant)}`
  return say(BLOCKS.do, e)
}

/** A rule in words: "When they die by execution: their team loses." */
export function describe(rule: Rule, only?: Effect): string {
  const head = [
    say(BLOCKS.rule as Record<string, Said>, { by: rule.by ?? 'self' }),
    say(BLOCKS.when, rule.when),
    ...(rule.if ?? []).map((c) => say(BLOCKS.if, c)),
    rule.who ? say(BLOCKS.who, rule.who) : '',
    rule.once ? say(BLOCKS.rule as Record<string, Said>, { once: rule.once }) : '',
  ].filter(Boolean).join(', ')
  const body = (only ? [only] : rule.do).map((e) => [...(e.if ?? []).map((c) => say(BLOCKS.if, c)), sayEffect(e)].join(', ')).join('; ')
  const text = head ? `${head}: ${body}` : body
  return text.charAt(0).toUpperCase() + text.slice(1) + '.'
}

// --- compiling ----------------------------------------------------------------------------

export function compile(program: Program): Compiled {
  const out: Partial<Role> = {}
  const byHand: Compiled['byHand'] = []
  const nights = [...deep(program)].map(night)
  const wakes = {
    first: nights.some((n) => n === 'first' || n === 'each'),
    other: nights.some((n) => n !== undefined && n !== 'first'),
  }
  const atNight = program.filter((r) => night(r) !== undefined && 'night' in r.when)

  const targets = Math.max(0, ...atNight.map((r) => picks(r.who)))
  if (targets > 0) out.nightTargets = targets
  for (const r of atNight) {
    const who = r.who
    if (who && 'choose' in who) {
      if (who.not?.includes('self')) out.notSelf = true
      if (who.not?.includes('travellers')) out.notTravellers = true
    }
  }

  const later = (rule: Rule, e: Effect, kind: ByHand) => {
    const note = rule.note ?? describe(rule, e)
    if (!byHand.some((b) => b.note === note)) byHand.push({ kind, note, later: true })
  }

  for (const rule of program) {
    if (rule.once && !rule.if?.some((c) => 'onDay' in c)) out.oncePerGame = true // (one day only is not once per game)
    if ('demonDies' in rule.when) out.wakeIf = 'demon-died'
    for (const c of rule.if ?? []) {
      const w = wakeIf(c)
      if (w) out.wakeIf = w
      if ('fromNight' in c) out.killsFrom = c.fromNight
      if ('judgedMad' in c && c.judgedMad !== 'marked-character') out.madness = 'self'
    }
    for (const e of rule.do) {
      const job = APP[kindOf(e)]
      if (job) later(rule, e, job)
      else if (has(e, 'kill')) {
        if ('day' in rule.when) continue
        out.kills = true
        if (e.kill.passesOn) out.passesOn = true
        // A kill only on later nights, by a character who also wakes on the first night.
        if ('night' in rule.when && rule.when.night === 'other' && wakes.first) out.killsFrom = 2
      } else if (has(e, 'protect')) out.protects = e.protect
      else if (has(e, 'safe')) out.safeFrom = e.safe
      else if (has(e, 'mark')) out.targetToken = { label: e.mark, until: e.until }
      else if (has(e, 'learn')) {
        // (The app's pair step shows a token; a pair from the Demons is only pointed at: the Sage.)
        if (e.learn === 'pair' && e.team === 'demons') later(rule, e, 'learn')
        else if (e.learn === 'pair') {
          out.nightInfo = 'shows-pair'
          if (e.team) out.pairTeam = e.team
        } else if (typeof e.learn === 'string' && NIGHT_INFO[e.learn]) out.nightInfo = NIGHT_INFO[e.learn]
        else later(rule, e, 'learn')
      } else if (has(e, 'swapWithDemon')) out.nightInfo = 'snake-charm'
      else if (has(e, 'executeNominator')) out.nominationTrap = true
      else if (has(e, 'gainExecuted')) out.gainsExecuted = true
      else if (has(e, 'addsToBag')) out.setupAdds = [...(out.setupAdds ?? []), normalizeCharacterId(e.addsToBag)]
      else if (has(e, 'transformsIfChosen')) out.transforms = { from: normalizeCharacterId(e.transformsIfChosen) }
      else if (has(e, 'minionsLearn')) out.minionsLearn = true
      else if (has(e, 'mad')) out.madness = e.mad
      else if (has(e, 'markEach')) {
        out.targetToken = { label: e.markEach[0], until: e.until }
        out.pickLabels = e.markEach
      }
      else if (has(e, 'killIfDemon')) out.dayKill = 'demon'
      else if (has(e, 'deflectKill')) out.deflects = true
      else if (has(e, 'registersAs')) out.registers = e.registersAs
      else if (has(e, 'seesAs')) out.seesAs = e.seesAs
      else if (has(e, 'outsiders')) out.setupOutsiders = e.outsiders
      // Gaining the nominator's ability, and maybe losing it at night (the Prodigy).
      else if (has(e, 'byHand') && e.byHand === 'gain-ability' && 'nominated' in rule.when) {
        out.gainsOnNomination = rule.when.nominated.by ? { by: rule.when.nominated.by } : {}
      } else if (has(e, 'byHand') && e.byHand === 'gain-ability' && rule.who && 'chooseCharacter' in rule.who) {
        out.gainsChosenCharacter = rule.who.chooseCharacter // the Philosopher
      } else if (has(e, 'byHand') && e.byHand === 'lose-ability' && 'night' in rule.when) out.mightLose = true
      else if (has(e, 'byHand')) byHand.push({ kind: e.byHand, note: rule.note ?? '' })
    }
  }
  return { rules: out, byHand, wakes }
}
