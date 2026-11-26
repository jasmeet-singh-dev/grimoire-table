import type { ByHand, Condition, Effect, Learn, Program, Rule, TeamName, When, Who } from './language'

// The ability reader. Storyteller-script abilities follow one grammar:
//
//     "Each night*,   choose a player (not yourself):   they are safe from the Demon tonight."
//      WHEN            HOW                                 WHAT
//
// so each sentence is split into those three parts, each part is matched against its own
// list of phrases, and the matches become a rule of the language. Wording that matches
// nothing is kept as "unsure", so it is shown to the Storyteller rather than guessed.

export interface ReadPart {
  text: string // the words, as written
  meaning: string // what they were read as, in plain words ('' if unsure)
}

export interface ReadSentence {
  text: string
  when: ReadPart[]
  how: ReadPart[]
  what: ReadPart[]
  unsure: string[]
}

export interface Reading {
  sentences: ReadSentence[]
  program: Program
}

interface Phrase<T> {
  re: RegExp
  meaning: string
  value: (m: RegExpExecArray) => T
}

const TEAM: Record<string, TeamName> = {
  townsfolk: 'townsfolk', outsider: 'outsiders', outsiders: 'outsiders', minion: 'minions', minions: 'minions', demon: 'demons', traveller: 'travellers', travellers: 'travellers',
}
const NUM: Record<string, number> = { a: 1, an: 1, one: 1, '1': 1, two: 2, '2': 2, three: 3, '3': 3 }

// WHEN: the moment (and any condition).
type WhenPart = { when?: When; if?: Condition; once?: boolean }
const WHEN: Phrase<WhenPart>[] = [
  { re: /\b(?:each|every) night\*|\b(?:each|every) night except (?:the|your) (?:first|1st)(?: night)?\b|\bon (?:each|every) night but the first\b/, meaning: 'every night except the first', value: () => ({ when: { night: 'other' } }) },
  { re: /\b(?:each|every) night\b(?!\*)/, meaning: 'every night', value: () => ({ when: { night: 'each' } }) },
  { re: /\b(?:on your 1st night|on the 1st night|you start knowing|you start by)\b/, meaning: 'the first night', value: () => ({ when: { night: 'first' } }) },
  { re: /\bonce per game, at night\*/, meaning: 'once, on a night after the first', value: () => ({ when: { night: 'other' }, once: true }) },
  { re: /\bonce per game, at night\b/, meaning: 'once, at night', value: () => ({ when: { night: 'each' }, once: true }) },
  { re: /\bonce per game, during the day\b/, meaning: 'once, by day', value: () => ({ when: { day: true }, once: true }) },
  { re: /\bonce per game\b/, meaning: 'once per game', value: () => ({ once: true }) },
  { re: /\b(?:during the day|each day|by day|on your 1st day)\b/, meaning: 'by day', value: () => ({ when: { day: true } }) },
  { re: /\bif (?:an? |1 )?(outsider|townsfolk|minion|demon)?s? ?died today\b|\bif 1 died today\b/, meaning: 'only if one died by day', value: (m) => ({ if: { diedToday: TEAM[m[1] ?? 'outsider'] ?? 'anyone' } }) },
  { re: /\bthe 1st time you die\b/, meaning: 'the first time they die', value: () => ({ when: { dies: 'any' }, once: true }) },
  { re: /\bthe 1st time you are nominated, if the nominator is an? (townsfolk|outsider|minion)\b|\bthe 1st time you are nominated\b/, meaning: 'the first time they are nominated',
    value: (m) => ({ when: { nominated: { first: true, ...(m[1] && { by: TEAM[m[1]] }) } }, once: true }) },
  { re: /\bdied by execution today\b/, meaning: 'only if someone was executed today', value: () => ({ if: { executedToday: true } }) },
  { re: /\bknow each other\b/, meaning: 'the first night', value: () => ({ when: { night: 'first' } }) },
  { re: /\bif you die(?:d)? (?:at night|tonight)\b/, meaning: 'when they die at night', value: () => ({ when: { dies: 'night' } }) },
  { re: /\bif you die by execution\b|\bif you are executed\b/, meaning: 'when they are executed', value: () => ({ when: { dies: 'executed' } }) },
  { re: /\b(?:when|if) you (?:die|learn that you died)\b/, meaning: 'when they die', value: () => ({ when: { dies: 'any' } }) },
  { re: /\bif the demon kills you\b/, meaning: 'when the Demon kills them', value: () => ({ when: { dies: 'demon' } }) },
  { re: /\bthe demon dies\b(?! by execution)/, meaning: 'when the Demon dies', value: () => ({ when: { night: 'other' }, if: { demonDied: { minAlive: 5 } } }) },
  { re: /\btonight\b/, meaning: 'tonight', value: () => ({}) },
  { re: /\bthe 1st time (?:an? )?(townsfolk|outsider|minion|player)? ?nominates you\b|\bthe first (townsfolk|outsider|minion|player) (?:that|who|to) nominates? you\b/, meaning: 'the first time they are nominated',
    value: (m) => ({ when: { nominated: { first: true, ...(TEAM[m[1] ?? m[2] ?? ''] && { by: TEAM[m[1] ?? m[2]] }) } }, once: true }) },
  { re: /\bwhen you are nominated\b|\bif you are nominated\b/, meaning: 'when they are nominated', value: () => ({ when: { nominated: {} } }) },
]

// HOW: who is chosen, and by whom.
const HOW: Phrase<Who>[] = [
  { re: /\b(?:publicly )?(?:choose|point (?:at|to)|pick|select|target) (?:(a|an|one|two|three|\d) (?:more )?(?:alive |dead |living |good |evil |other )?players?\b|(someone|somebody|anyone|another player)\b)(?:\s*\((not [^)]*)\))?/, meaning: 'they choose players',
    value: (m) => {
      // "another player" is anyone but themselves.
      const not = [...(m[3] && /yourself/.test(m[3]) || m[2] === 'another player' ? ['self' as const] : []), ...(m[3] && /travell?ers/.test(m[3]) ? ['travellers' as const] : [])]
      return { choose: (m[1] && NUM[m[1]]) || 1, ...(not.length && { not }) }
    } },
  { re: /\bchoose (?:a|an) (good )?character\b/, meaning: 'they choose a character', value: (m) => ({ chooseCharacter: m[1] ? 'good' : 'any' }) },
  { re: /\ba good player\b|\ban opposing player\b|\byou learn a player\b/, meaning: 'the Storyteller picks a player for them', value: () => ({ storytellerChooses: 1 }) },
  { re: /\bwho you choose at night\b/, meaning: 'they choose players (as the Demon they think they are)', value: () => ({ choose: 1 }) },
  { re: /\b1 of 2 players is\b|\bit is 1 of 2 players\b/, meaning: 'the Storyteller shows 2 players', value: () => ({ storytellerChooses: 2 }) },
  { re: /\bchoose a player & a character\b/, meaning: 'they choose a player and a character', value: () => ({ choose: 1 }) },
]

// WHAT: what happens.
type WhatPart = { effects: Effect[]; byHand?: ByHand }
const LEARN: { re: RegExp; learn: Learn; meaning: string; team?: (m: RegExpExecArray) => TeamName | undefined }[] = [
  { re: /1 of 2 players is a particular (townsfolk|outsider|minion)/, learn: 'pair', meaning: 'learn: one of 2 players is a character', team: (m) => TEAM[m[1]] },
  { re: /pairs of evil players/, learn: 'evil-pairs', meaning: 'learn: how many evil pairs sit together' },
  { re: /how many of your 2 alive neighbou?rs are evil/, learn: 'evil-neighbours', meaning: 'learn: how many neighbours are evil' },
  { re: /if either is (?:the|a) demon/, learn: 'any-demon', meaning: 'learn: yes/no, is one of them the Demon' },
  { re: /which character died by execution/, learn: 'executed-character', meaning: "learn: the executed player's character" },
  { re: /which outsiders are in play/, learn: 'outsiders-in-play', meaning: 'learn: which Outsiders are in play' },
  { re: /1 good & 1 evil character/, learn: 'good-and-evil', meaning: 'learn: a good and an evil character, one is theirs' },
  { re: /you learn (?:if|whether) (?:they are|that player is) evil|you learn their alignment|(?:storyteller|moderator) (?:tells|shows|lets) you (?:know )?(?:if|whether) (?:they are|they're|that player is) evil/, learn: 'is-evil', meaning: 'learn: whether their pick is evil' },
  { re: /the demon knows who you are/, learn: 'lunatic', meaning: 'they act as the Demon; the real Demon learns who they are and their picks' },
  { re: /you learn a player of a different character type than last night/, learn: 'different-type', meaning: 'learn: a player of a different character type than last night' },
  { re: /start knowing a good player & their character/, learn: 'marked-character', meaning: 'learn: the player the Storyteller marked, and their character' },
  { re: /learn their character/, learn: 'target-character', meaning: "learn: their pick's character" },
]
const WHAT: Phrase<WhatPart>[] = [
  { re: /\bif you (?:choose|kill) yourself[^.]*minion becomes the \w+/, meaning: 'choosing themselves passes the Demon on', value: () => ({ effects: [{ kill: { passesOn: true } }] }) },
  { re: /\bif they are the demon, they die\b/, meaning: 'their pick dies if they are the Demon', value: () => ({ effects: [{ killIfDemon: true }] }) },
  { re: /\bif they nominate[^.]*?they die\b/, meaning: 'their pick dies if they nominate', value: () => ({ effects: [], byHand: 'death' }) },
  { re: /\byou have the ability of the recently killed executee\b/, meaning: 'they have the ability of the latest player to die by execution', value: () => ({ effects: [{ gainExecuted: true }] }) },
  { re: /\byou are poisoned until a good player dies by execution\b/, meaning: 'poisoned while that player was evil (the grimoire tracks it)', value: () => ({ effects: [] }) },
  { re: /\bthe ([a-z][\w' -]*?), if chosen, becomes a not-in-play townsfolk\b/, meaning: 'that character, if chosen, becomes a not-in-play Townsfolk', value: (m) => ({ effects: [{ transformsIfChosen: m[1] }] }) },
  { re: /\ball minions know an? [\w' -]+? is in play\b/, meaning: 'all Minions learn this character is in play', value: () => ({ effects: [{ minionsLearn: true }] }) },
  { re: /\byou see the grimoire\b/, meaning: 'they see the Grimoire', value: () => ({ effects: [], byHand: 'learn' }) },
  { re: /\bthey die\b|\bthat player dies\b|(?<=\bplayers? )to kill\b/, meaning: 'their pick dies', value: () => ({ effects: [{ kill: {} }] }) },
  { re: /\b(?:they are|is) safe from the demon\b/, meaning: 'their pick is safe from the Demon', value: () => ({ effects: [{ protect: 'demon' }] }) },
  { re: /\bcan'?t die tonight\b|\bcannot die tonight\b/, meaning: 'their picks are protected from every killer', value: () => ({ effects: [{ protect: 'killers' }] }) },
  { re: /\byou are safe from the demon\b/, meaning: 'they are always safe from the Demon', value: () => ({ effects: [{ safe: 'demon' }] }) },
  { re: /\b(?:they are|is) poisoned\b/, meaning: 'their pick is poisoned', value: () => ({ effects: [{ mark: 'Poisoned', until: 'replaced' }] }) },
  { re: /\bthey are drunk\b/, meaning: 'their pick is drunk', value: () => ({ effects: [{ mark: 'Drunk', until: 'replaced' }] }) },
  { re: /\b(?:is|are) drunk\b/, meaning: 'someone is drunk', value: () => ({ effects: [], byHand: 'drunk-or-poisoned' }) },
  { re: /\bthey are executed\b/, meaning: 'the nominator is executed', value: () => ({ effects: [{ executeNominator: true }] }) },
  { re: /\banother player might die instead\b/, meaning: 'another player might die instead', value: () => ({ effects: [{ deflectKill: true }] }) },
  { re: /\bmight register as evil\b/, meaning: 'might register as evil', value: () => ({ effects: [{ registersAs: 'evil' }] }) },
  { re: /\bmight register as good\b/, meaning: 'might register as good', value: () => ({ effects: [{ registersAs: 'good' }] }) },
  { re: /\byou think you are a (townsfolk|demon)\b/, meaning: 'they believe they are another character', value: (m) => ({ effects: [{ seesAs: TEAM[m[1]] }] }) },
  { re: /\bswaps? characters & alignments with you\b/, meaning: 'a chosen Demon swaps with them', value: () => ({ effects: [{ swapWithDemon: true }] }) },
  { re: /\byou (?:start knowing|learn)\b|(?:^|[,:;&]\s*|\bnight\*?,?\s+|\band\s+)learns?\b/, meaning: 'they learn something', value: () => ({ effects: [], byHand: 'learn' }) },
  { re: /\bgain (?:the|their|that|this|a) [^.]*?ability\b/, meaning: 'they gain another ability', value: () => ({ effects: [], byHand: 'gain-ability' }) },
  { re: /\bmight lose (?:this|your|their) ability\b/, meaning: 'they might lose the ability', value: () => ({ effects: [], byHand: 'lose-ability' }) },
  { re: /\blose (?:this|your|their) ability\b/, meaning: 'they lose their ability (when something happens)', value: () => ({ effects: [], byHand: 'other' }) },
  { re: /\b(?:you|they) become\b|\bbecomes? (?:the|a|an|evil|good)\b|\bturns? (?:evil|good)\b/, meaning: 'someone changes character or side', value: () => ({ effects: [], byHand: 'become' }) },
  { re: /\bmad\b|[“"]mad[”"]/, meaning: 'madness', value: () => ({ effects: [], byHand: 'madness' }) },
  { re: /\b(?:team|good|evil) (?:wins|loses)\b|\byour team loses\b/, meaning: 'changes who wins', value: () => ({ effects: [], byHand: 'win-or-lose' }) },
  { re: /\bvotes?\b|\bnominat/, meaning: 'changes voting', value: () => ({ effects: [], byHand: 'vote' }) },
]

function findAll<T>(text: string, list: Phrase<T>[]): { part: ReadPart; value: T; span: [number, number] }[] {
  const out: { part: ReadPart; value: T; span: [number, number] }[] = []
  for (const p of list) {
    const m = p.re.exec(text)
    if (m && !out.some((o) => m.index < o.span[1] && m.index + m[0].length > o.span[0])) {
      out.push({ part: { text: m[0], meaning: p.meaning }, value: p.value(m), span: [m.index, m.index + m[0].length] })
    }
  }
  return out.sort((a, b) => a.span[0] - b.span[0])
}

/** The sentences of an ability; a "[setup]" bracket is its own sentence. */
function sentences(ability: string): string[] {
  const t = ability.replace(/[’‘]/g, "'").replace(/[“”]/g, '"')
  const bracket = /\[([^\]]*)\]/.exec(t)
  const body = t.replace(/\[[^\]]*\]/, ' ')
  return [...body.split(/(?<=[.!?])\s+/), ...(bracket ? [`[${bracket[1]}]`] : [])].map((s) => s.trim()).filter(Boolean)
}

function readSetup(text: string): Rule | null {
  const effects: Effect[] = []
  const m = /([+-]\d+)(?:\s*or\s*([+-]\d+))?\s*outsiders?/i.exec(text)
  if (m) effects.push({ outsiders: [m[1], m[2]].filter(Boolean).map(Number) })
  // "[+the X]": that character comes into play with this one.
  for (const add of text.matchAll(/\+\s*the ([A-Z][\w' -]*?)(?=[\],.;]|$| or )/g)) effects.push({ addsToBag: add[1].trim() })
  if (effects.length === 0) return { when: { setup: true }, do: [{ byHand: 'other' }], note: `Setup: ${text}` }
  return { when: { setup: true }, do: effects }
}

/** Splits one sentence into when / how / what, and builds its rule. */
function readSentence(raw: string, before: When | undefined, beforeWho?: Who): { sentence: ReadSentence; rule: Rule | null } {
  const text = raw.toLowerCase()
  if (text.startsWith('[')) {
    const rule = readSetup(raw)
    const known = rule?.do.some((e) => 'outsiders' in e || 'addsToBag' in e)
    return { sentence: { text: raw, when: [{ text: raw, meaning: 'at setup' }], how: [], what: known ? [{ text: raw, meaning: 'changes the Outsider count' }] : [], unsure: known ? [] : [raw] }, rule }
  }
  const when = findAll(text, WHEN)
  // Words already read as the moment ("the 1st time… nominates you") aren't read again as the effect,
  // and words read as the effect ("…until a good player dies…") aren't read again as who is chosen.
  const blank = (t: string, spans: [number, number][]) => spans.reduce((acc, [a, b]) => acc.slice(0, a) + ' '.repeat(b - a) + acc.slice(b), t)
  const rest = blank(text, when.filter((x) => x.value.when || x.value.if).map((x) => x.span))
  const what = findAll(rest, WHAT).map((x) => ({ ...x, part: { ...x.part, text: text.slice(x.span[0], x.span[1]) } }))
  // "The Demon may choose…": someone else's choice, not this character's.
  // ("You learn a player…" is both: learning, and the Storyteller picking whom.)
  const how = /the demon (?:may )?chooses?|minions choose/.test(text) ? [] : findAll(blank(text, what.filter((x) => x.value.byHand !== 'learn').map((x) => x.span)), HOW)
  const learn = LEARN.find((l) => l.re.test(text))

  // The first moment named decides when ("Once per game, at night, … during the day" acts at night);
  // later ones only add their conditions.
  const firstWhen = when.find((x) => x.value.when)?.value.when
  const w: WhenPart = { ...Object.assign({}, ...when.map((x) => x.value)), ...(firstWhen && { when: firstWhen }) }
  const conditions = when.map((x) => x.value.if).filter((c): c is Condition => !!c)
  let effects: Effect[] = what.flatMap((x) => x.value.effects)
  const byHand = what.map((x) => x.value.byHand).filter((b): b is ByHand => !!b)
  if (/\byou start knowing\b/.test(text) && !byHand.includes('learn')) byHand.push('learn')
  if (learn) {
    effects.push({ learn: learn.learn, ...(learn.team && { team: learn.team(learn.re.exec(text)!) }) })
    const i = byHand.indexOf('learn')
    if (i >= 0) byHand.splice(i, 1)
  }
  if (effects.some((e) => 'kill' in e && e.kill.passesOn)) {
    effects = effects.filter((e) => !('kill' in e) || e.kill.passesOn)
    const i = byHand.indexOf('become')
    if (i >= 0) byHand.splice(i, 1)
  }

  // Madness is a building block now: their pick must be mad, or they
  // themselves.
  const madAt = byHand.indexOf('madness')
  if (madAt >= 0) {
    byHand.splice(madAt, 1)
    effects.push({ mad: how.some((x) => 'choose' in x.value) ? 'pick' : 'self' })
  }

  const covered = [...when, ...how, ...what].map((x) => x.span)
  const left = text.split('').map((ch, i) => (covered.some(([a, b]) => i >= a && i < b) ? ' ' : ch)).join('')
  const leftover = left.replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((x) => x.length > 3 && !STOP.has(x))
  const unsure = leftover.length > 3 && byHand.length === 0 && !learn && effects.length === 0 ? [raw] : []

  const sentence: ReadSentence = {
    text: raw,
    when: when.map((x) => x.part),
    how: how.map((x) => x.part),
    what: [...what.map((x) => x.part), ...(learn ? [{ text: learn.re.exec(text)![0], meaning: learn.meaning }] : [])],
    unsure,
  }
  if (effects.length === 0 && byHand.length === 0 && !how.length && unsure.length === 0 && !when.length) return { sentence, rule: null }

  let moment: When = w.when ?? before ?? (how.length || conditions.length ? { night: 'each' } : { always: true })
  // "If 1 died today, …tonight": only on a night after a day.
  if (conditions.some((c) => 'diedToday' in c) && 'night' in moment) moment = { night: 'other' }
  // A chosen character, or no pick at all: being drunk or poisoned is the Storyteller's to track.
  if (!how.some((x) => 'choose' in x.value || 'storytellerChooses' in x.value)) {
    if (effects.some((e) => 'mark' in e)) byHand.push('drunk-or-poisoned')
    effects = effects.filter((e) => !('mark' in e))
  }
  const ifs = [...conditions]
  // Woken on the night they die, to pick or to learn something.
  if ('dies' in moment && (moment.dies === 'night' || moment.dies === 'demon') && (how.length || learn || byHand.includes('learn'))) {
    moment = { night: 'other' }
    ifs.push({ diedTonight: 'self' })
  }
  // "They die" with nobody chosen ("When they die…", "the nominator… they die") isn't their
  // night kill: the Storyteller resolves it.
  // (Unless the sentence before chose someone: "…point at a player. That player dies.")
  const pickedBefore = !how.length && beforeWho && 'choose' in beforeWho && /^(?:that player|they|the chosen player|that person|this player)\b/.test(text)
  if (!how.length && !pickedBefore && effects.some((e) => 'kill' in e && !e.kill.passesOn)) {
    effects = effects.filter((e) => !('kill' in e))
    byHand.push('death')
  }
  // A death they cause after dying, or by day, is the Storyteller's to resolve.
  if (('dies' in moment || 'day' in moment) && effects.some((e) => 'kill' in e)) {
    effects = effects.filter((e) => !('kill' in e))
    byHand.push('death')
  }
  // "Each day, you may…: that night, learn…" / "If you nominated today, tonight, learn…":
  // they act by day (or something happens by day), then wake that night to learn.
  if (/\b(?:that night|tonight)\b/.test(text) && (learn || byHand.includes('learn')) && !('night' in moment)) moment = { night: 'other' }
  // A night moment, but the character does nothing themselves (the Goon): no wake.
  const acts = how.length > 0 || !!learn || byHand.includes('learn') || byHand.includes('lose-ability') || effects.some((e) => !('mark' in e))
  if ('night' in moment && !acts && !w.when) moment = { always: true }
  if ('night' in moment && !acts && w.when && !how.length && effects.length === 0 && !byHand.includes('learn')) moment = { always: true }

  const rule: Rule = {
    when: moment,
    ...(ifs.length && { if: ifs }),
    ...(how[0] ? { who: how[0].value } : pickedBefore ? { who: beforeWho } : {}),
    do: [...effects, ...[...byHand, ...(unsure.length ? ['other' as const] : [])].map((b) => ({ byHand: b }))],
    ...(w.once && { once: true }),
    ...((byHand.length || unsure.length) && { note: raw }),
  }
  if (rule.do.length === 0) rule.do.push({ byHand: 'other' })
  return { sentence, rule }
}

const STOP = new Set(['that', 'this', 'they', 'them', 'their', 'with', 'from', 'your', 'you', 'which', 'when', 'what', 'were', 'have', 'even', 'only', 'then', 'also', 'into', 'than', 'each', 'there', 'tonight', 'player', 'players', 'character', 'characters', 'alive', 'dead', 'until', 'dusk', 'dawn'])

/** Tokens that record a state, not something put on a pick. */
const NOT_A_PICK_TOKEN = /^(dead|alive|no ability|ability used|used|once|died today|red herring|is the \w+|\d+ \w+)$/i

/** What else is known about the character besides its wording. */
export interface ReadInput {
  team?: TeamName // its team
  reminders?: string[] // its reminder tokens
  nights?: { first: boolean; other: boolean } // when it wakes, from the night order data
}

/** The token put on the pick: one of the character's own reminders, and how long it stays. */
function pickToken(rule: Rule, sentence: string, reminders: string[]): void {
  const who = rule.who
  if (!who || !('choose' in who || 'storytellerChooses' in who)) return
  // Only a pick whose effect is a token (protected, poisoned, drunk…), not a kill or an answer.
  // (The Grandmother's answer is about the marked player, so the mark stays.)
  if (rule.do.some((e) => !('mark' in e) && !('protect' in e) && !('byHand' in e) && !('mad' in e) && !('learn' in e && (e.learn === 'marked-character' || e.learn === 'different-type' || e.learn === 'lunatic')))) return
  const usable = reminders.filter((r) => !NOT_A_PICK_TOKEN.test(r))
  const marked = rule.do.find((e): e is Extract<Effect, { mark: string }> => 'mark' in e)
  const protect = rule.do.find((e): e is Extract<Effect, { protect: unknown }> => 'protect' in e)
  // A token named in the character's reminders, else one named after the effect.
  const label = (marked && usable.find((r) => r.toLowerCase() === marked.mark.toLowerCase()))
    ?? (protect ? usable.find((r) => /safe|protect/i.test(r)) : undefined) ?? (marked ? marked.mark : usable[0])
    ?? (protect ? (protect.protect === 'demon' ? 'Safe' : 'Protected') : undefined)
  if (!label) return
  const t = sentence.toLowerCase()
  const until = protect && /tonight/.test(t) ? 'dawn' : marked && /until dusk|tomorrow/.test(t) ? 'dusk' : 'replaced'
  // A token for the second pick too ("the 1st player is mad that the 2nd is evil": Mad, 2nd).
  const second = 'choose' in who && who.choose >= 2 && reminders.find((r) => /^(2nd|second)$/i.test(r))
  if (second && !(marked && /^(2nd|second)$/i.test(marked.mark))) {
    rule.do = [...rule.do.filter((e) => !('mark' in e)), { markEach: [label, second], until }]
    return
  }
  rule.do = [...rule.do.filter((e) => !('mark' in e)), { mark: label, until }]
}

/** Reads an ability into when / how / what for each sentence, and a program. */
export function readAbility(ability: string, input: ReadInput = {}): Reading {
  const parts = sentences(ability)
  const read: ReturnType<typeof readSentence>[] = []
  let before: When | undefined
  for (const raw of parts) {
    const r = readSentence(raw, before, read.at(-1)?.rule?.who)
    if (r.rule) pickToken(r.rule, raw, input.reminders ?? [])
    read.push(r)
    // The next sentence carries on in the same moment unless it says otherwise.
    before = r.rule && ('night' in r.rule.when || 'dies' in r.rule.when) ? r.rule.when : undefined
  }
  const program = read.map((r) => r.rule).filter((r): r is Rule => !!r)
  for (const rule of program) {
    if ('night' in rule.when && rule.when.night === 'each' && rule.if?.some((c) => 'diedToday' in c)) rule.when = { night: 'other' }
  }
  // A Demon's "the 1st time you die" is an extra life, not a once-per-game ability.
  if (input.team === 'demons') for (const rule of program) if ('dies' in rule.when) delete rule.once
  if (input.nights) fitNights(program, input.nights)
  return { sentences: read.map((r) => r.sentence), program }
}

/** The night order data says when the character wakes: the program follows it. */
function fitNights(program: Program, nights: { first: boolean; other: boolean }): void {
  for (const rule of program) {
    if (!('night' in rule.when)) continue
    const n = rule.when.night
    const first = n !== 'other' && nights.first
    const other = n !== 'first' && nights.other
    if (first && other) rule.when = { night: 'each' }
    else if (first) rule.when = { night: 'first' }
    else if (other) rule.when = { night: 'other' }
    else if (nights.other) rule.when = { night: 'other' }
    else if (nights.first) rule.when = { night: 'first' }
    else rule.when = { always: true }
  }
  const wakes = (night: 'first' | 'other') => program.some((r) => 'night' in r.when && (r.when.night === night || r.when.night === 'each'))
  const step = (night: 'first' | 'other'): Rule => ({ when: { night }, do: [{ byHand: 'other' }], note: 'The Storyteller has a step for them tonight (see the night sheet).' })
  if (nights.first && !wakes('first')) program.push(step('first'))
  if (nights.other && !wakes('other')) program.push(step('other'))
}
