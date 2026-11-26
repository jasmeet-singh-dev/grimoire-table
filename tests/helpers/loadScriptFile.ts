// Test helper: load one of the example scripts in /game-scripts as the app would import it.
import { readFileSync } from 'node:fs'
import type { Script } from '../../src/types'
import { parseScriptJson } from '../../src/scripts/importScript'

export function loadScriptFile(file: string): Script {
  const result = parseScriptJson(readFileSync(new URL(`../../game-scripts/${file}`, import.meta.url), 'utf8'))
  if (!result.ok) throw new Error(result.error)
  return result.script
}
