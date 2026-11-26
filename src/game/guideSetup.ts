// The bag rules from the characters' guides (the setup lines of their How to Run, read by
// ml/grimoire_sim/setup_rules.py), put on a script's characters so the bag, its checks and the
// setup advisor follow them like the rules read from the ability ("[+1 Outsider]", "[+the X]").
//
// Glue only: the reading and the check-by-hand messages are made in Python. Here a guide's fields
// are copied onto characters that don't already say them (their ability or JSON wins), and a named
// partner is looked up on the script.
import { normalizeCharacterId } from '../data/characters'
import type { HowToRun, Role, Script } from '../types'

export interface GuideSetup {
  /** The script with the rules on its characters (the same object if nothing changed). */
  script: Script
  /** What was added, one line each ("Pyrus: +1 Outsider"). */
  applied: string[]
  /** What to check by hand. */
  check: string[]
}

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`)

export function applyGuideSetup(script: Script, guideOf: (name: string) => HowToRun | null | undefined): GuideSetup {
  const applied: string[] = []
  const check: string[] = []
  const byName = new Map(script.roles.map((r) => [normalizeCharacterId(r.name), r]))
  const roles = script.roles.map((role): Role => {
    const rules = guideOf(role.name)?.setupRules
    if (!rules) return role
    const next: Role = { ...role }
    if (rules.outsiders?.length && !role.setupOutsiders?.length && rules.outsiders.some((n) => n !== 0)) {
      next.setupOutsiders = rules.outsiders
      applied.push(`${role.name}: ${rules.outsiders.map(signed).join(' or ')} Outsider${rules.outsiders.some((n) => Math.abs(n) > 1) ? 's' : ''}`)
    }
    for (const name of rules.adds ?? []) {
      const partner = byName.get(normalizeCharacterId(name))
      if (!partner) check.push(`${role.name}: needs the ${name}, which isn't on this script.`)
      else if (partner.id !== role.id && !(next.setupAdds ?? []).includes(partner.id)) {
        next.setupAdds = [...(next.setupAdds ?? []), partner.id]
        applied.push(`${role.name}: the ${partner.name} must be in play too`)
      }
    }
    if (rules.seesAs && !role.seesAs) {
      next.seesAs = rules.seesAs
      applied.push(`${role.name}: thinks they are a Townsfolk (choose which at setup)`)
    }
    check.push(...(rules.check ?? []))
    return next
  })
  return { script: applied.length ? { ...script, roles } : script, applied, check }
}
