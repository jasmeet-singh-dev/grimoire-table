import type { Role, Script } from '../types'

// The character check: reads each character's ability text, works out what the text
// asks the Storyteller to do, and compares that with what the grimoire actually does for
// the character. Anything the text asks for that the grimoire doesn't do is listed:
//
// * 'wrong'     the character's rules disagree with its text (the Godfather killing on the
//               first night, a Dreamer allowed to pick Travellers). Fixable in its data.
// * 'missing'   the grimoire has the building block, but this character doesn't use it.
// * 'by hand'   no building block for this yet (copying abilities, madness…): the
//               Storyteller does it by hand, and a new building block would automate it.

export type AuditLevel = 'wrong' | 'missing' | 'by hand'

export interface AuditIssue {
  check: string
  level: AuditLevel
  text: string
}

interface Check {
  id: string
  /** Does the ability text ask for this? */
  asks: RegExp
  /** Does the grimoire do it for this character? */
  done: (role: Role) => boolean
  /** Wording that means the text is about someone else acting ("the Demon may choose"). */
  unless?: RegExp
  level: AuditLevel
  text: string
}

const OTHERS_ACT = /the demon (?:may )?chooses?|the minion (?:& demon )?players may|minions choose|if the demon kills|the demon doesn'?t kill|if they nominate/i

const wakesWithInfo = (r: Role) => !!(r.nightInfo || r.firstNightLines?.length || r.otherNightLines?.length)

const CHECKS: Check[] = [
  // When they wake.
  { id: 'start-knowing', asks: /you start knowing/i, done: (r) => r.firstNight !== undefined, level: 'wrong',
    text: 'starts knowing something, but does not wake on the first night' },
  { id: 'not-first-night', asks: /(each|at) night\*/i, done: (r) => r.firstNight === undefined, unless: /you start knowing|you start by|1st night|first night|\[[^\]]*(?:you choose|evil characters are)|minions choose/i, level: 'wrong',
    text: '"Each night*" means not the first night, but they wake on the first night' },
  { id: 'every-night', asks: /each night(?!\*)[,:]\s*(?:choose|you learn)/i, done: (r) => r.firstNight !== undefined && r.otherNight !== undefined, level: 'wrong',
    text: '"Each night" means every night, including the first, but a night is missing' },
  { id: 'died-today', asks: /if (?:an? |1 |one )?(?:\w+ )?died today|if 1 died today/i, done: (r) => !!r.wakeIf, unless: OTHERS_ACT, level: 'wrong',
    text: 'should wake only when someone died today, but wakes every night' },
  { id: 'died-tonight', asks: /if you die(?:d)? (?:at night|tonight)|if you died tonight/i, done: (r) => r.wakeIf === 'died-tonight' || !!r.deflects, unless: /another player might die/i, level: 'wrong',
    text: 'should wake only on the night they die' },
  { id: 'no-first-kill', asks: /if \d+ died today, choose a player tonight: they die/i, done: (r) => (r.killsFrom ?? 1) >= 2, level: 'wrong',
    text: 'can kill only after someone died by day, never on the first night' },

  // Who they can pick.
  { id: 'picks', asks: /(?:each night\*?|at night|tonight)[^.]*?choose (?:a|an|\d|two|three) (?:alive |dead |living |good |evil )?players?/i, done: (r) => (r.nightTargets ?? 0) > 0, unless: OTHERS_ACT, level: 'missing',
    text: 'chooses players at night, but gets no player pickers' },
  { id: 'not-self', asks: /not yourself/i, done: (r) => !!r.notSelf, level: 'wrong', text: "can't choose themselves, but the picker allows it" },
  { id: 'not-travellers', asks: /\(not [^)]*travellers?\)/i, done: (r) => !!r.notTravellers, level: 'wrong', text: "can't choose Travellers, but the picker allows them" },

  // What their pick does.
  { id: 'kills', asks: /(?:each night\*?|at night|tonight),? choose[^.]*\.?[^.]*\bthey die\b/i, unless: OTHERS_ACT, done: (r) => !!r.kills || !!r.dayKill || !!r.passesOn, level: 'missing',
    text: 'can kill, but the night list never offers "died tonight" for their pick' },
  { id: 'protects', asks: /safe from the demon|can'?t die tonight|cannot die tonight/i, done: (r) => !!r.protects || !!r.safeFrom, level: 'missing',
    text: 'protects players, but the grimoire does not stop the kill' },
  { id: 'marks', asks: /choose[^.]*: they are (?:drunk|poisoned|safe|mad)|is (?:poisoned|drunk) (?:tonight|until)/i, done: (r) => !!r.targetToken || !!r.reminders?.length, level: 'missing',
    text: 'puts an effect on their pick, but no reminder token goes on the player' },
  { id: 'once', asks: /once per game/i, done: (r) => !!r.oncePerGame || !!r.dayKill || !!r.killLimit || !!r.saveLimit, level: 'missing',
    text: 'once per game, but the ability is never marked used' },
  { id: 'setup-varies', asks: /\[[^\]]*(?:\?|\bx\b)[^\]]*outsiders?[^\]]*\]/i, done: () => false, level: 'by hand',
    text: 'changes the Outsider count by a varying amount: adjust the bag by hand' },
  { id: 'setup', asks: /\[[^\]]*[+-]\d+\s*(?:or\s*[+-]\d+\s*)?outsiders?[^\]]*\]/i, done: (r) => !!r.setupOutsiders?.length, level: 'missing',
    text: 'changes the number of Outsiders at setup, but the bag ignores it' },

  // Information.
  { id: 'learns', asks: /you start knowing|(?:each night\*?|at night|tonight)[^.]*you learn/i, done: wakesWithInfo, level: 'missing', text: 'learns something, but there is no night step for it' },
  { id: 'learns-help', asks: /you (?:start knowing|learn)/i, done: (r) => !!r.nightInfo, level: 'by hand',
    text: 'learns something: the grimoire does not work out the answer yet (you do)' },

  // Building blocks the grimoire doesn't have yet.
  { id: 'swap', asks: /swaps? characters|becomes? (?:the|a|an|that|evil|good)|turns? (?:evil|good)|changes? (?:character|alignment)|(?:you|they) become/i,
    done: (r) => r.nightInfo === 'snake-charm' || !!r.passesOn, level: 'by hand', text: 'changes characters or sides: swap the tokens by hand' },
  { id: 'nominate', asks: /nominat/i, done: (r) => !!r.nominationTrap, level: 'by hand', text: 'something happens on a nomination: do it by hand' },
  { id: 'gain-ability', asks: /gain (?:the|their|a|that|this) [^.]*ability|has the ability of|you have (?:the|their) ability/i, done: () => false, level: 'by hand',
    text: 'gains another ability: run that ability by hand' },
  { id: 'lose-ability', asks: /lose (?:this|your|their) ability|might lose/i, done: () => false, level: 'by hand',
    text: 'can lose their ability: decide and mark "No ability" by hand' },
  { id: 'madness', asks: /\bmad\b/i, done: () => false, level: 'by hand', text: 'madness: watch what they claim by hand' },
  { id: 'day-ability', asks: /during the day|each day|publicly (?:choose|guess)/i, done: (r) => !!r.dayKill || !!r.nominationTrap, level: 'by hand',
    text: 'acts by day: record it by hand' },
  { id: 'win-loss', asks: /\b(?:wins?|loses?)\b(?! (?:this|your|their) ability)/i, done: () => false, level: 'by hand',
    text: 'changes who wins: check the end of the game by hand' },
]

/** What a character's ability text asks for that the grimoire doesn't do. */
export function auditRole(role: Role): AuditIssue[] {
  const text = role.ability ?? ''
  if (!text) return []
  return CHECKS.filter((c) => c.asks.test(text) && !(c.unless?.test(text)) && !c.done(role)).map((c) => ({ check: c.id, level: c.level, text: c.text }))
}

export interface AuditRow {
  role: Role
  issues: AuditIssue[]
}

/** Every character on the script with something to check. */
export function auditScript(script: Script): AuditRow[] {
  return script.roles.map((role) => ({ role, issues: auditRole(role) })).filter((row) => row.issues.length > 0)
}

/** How often each check fires across many characters: what to build next, most useful first. */
export function auditSummary(roles: Role[]): { check: string; level: AuditLevel; text: string; characters: string[] }[] {
  const byCheck = new Map<string, { check: string; level: AuditLevel; text: string; characters: string[] }>()
  for (const role of roles) {
    for (const issue of auditRole(role)) {
      const row = byCheck.get(issue.check) ?? { ...issue, characters: [] }
      row.characters.push(role.name)
      byCheck.set(issue.check, row)
    }
  }
  const rank: Record<AuditLevel, number> = { wrong: 0, missing: 1, 'by hand': 2 }
  return [...byCheck.values()].sort((a, b) => rank[a.level] - rank[b.level] || b.characters.length - a.characters.length)
}
