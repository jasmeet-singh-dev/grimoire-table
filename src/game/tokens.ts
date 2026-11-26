import type { Script } from '../types'

export interface TokenGroup {
  roleId: string
  roleName: string
  labels: string[]
}

/** The tokens a script offers, grouped by the character they belong to, in script order. */
export function scriptTokens(script: Script): TokenGroup[] {
  return script.roles
    .filter((r) => r.reminders && r.reminders.length > 0)
    .map((r) => ({ roleId: r.id, roleName: r.name, labels: r.reminders! }))
}
