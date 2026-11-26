// Every example script in /game-scripts must import cleanly and give a playable night.
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { tonightSteps } from '../../src/game/night'
import { parseScriptJson } from '../../src/scripts/importScript'

const DIR = new URL('../../game-scripts/', import.meta.url)
const files = readdirSync(DIR).filter((f) => f.endsWith('.json'))

describe('example scripts', () => {
  it('every example script imports without warnings and has a night script', () => {
    expect(files.length).toBeGreaterThan(0)
    for (const file of files) {
      const result = parseScriptJson(readFileSync(new URL(file, DIR), 'utf8'))
      if (!result.ok) throw new Error(`${file}: ${result.error}`)
      expect(result.warnings, file).toEqual([])
      const everyone = result.script.roles.map((r, i) => ({
        id: `p${i}`, name: '', roleId: r.id, shownRoleId: null, alignment: null, dead: false, ghostVoteUsed: false, tokens: [], note: '',
      }))
      for (const night of [1, 2]) {
        const steps = tonightSteps(result.script, everyone, night)
        expect(steps.length, `${file} night ${night}`).toBeGreaterThan(2)
        for (const step of steps) expect(step.lines.length, `${file} night ${night}: ${step.name}`).toBeGreaterThan(0)
      }
    }
  })
})
