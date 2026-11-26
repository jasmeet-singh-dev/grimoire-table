import type { Role, Script } from '../types'

// The info tokens a Storyteller shows (written in capitals in the night sheets and the wiki).
const INFO_TOKENS = ['THIS IS THE DEMON', 'THESE ARE YOUR MINIONS', 'THESE CHARACTERS ARE NOT IN PLAY', 'THIS CHARACTER SELECTED YOU', 'THIS PLAYER IS', 'YOU ARE']

/** What a written step says to show: info tokens, and character tokens named on the script. */
export function showsIn(text: string, script: Script | undefined): { label: string; title: string; roles?: Role[] }[] {
  if (!/\bshow/i.test(text)) return []
  const out: { label: string; title: string; roles?: Role[] }[] = []
  let rest = text
  for (const token of INFO_TOKENS) {
    if (rest.includes(token)) {
      out.push({ label: token, title: token })
      rest = rest.split(token).join(' ')
    }
  }
  for (const role of script?.roles ?? []) {
    const name = role.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    if (new RegExp(`\\bshow[^.]*\\b(?:the )?${name}(?:'s)?(?: character)? tokens?\\b`, 'i').test(rest)) out.push({ label: `${role.name} token`, title: role.name, roles: [role] })
  }
  return out
}
