import { describe, expect, it } from 'vitest'
import { applyGuideSetup } from '../../src/game/guideSetup'
import { bagProblems, randomBag, setupPlan } from '../../src/game/setup'
import { parseScriptJson } from '../../src/scripts/importScript'
import type { HowToRun, Script, SetupRules } from '../../src/types'

// Made-up characters, as a homebrew script and the guides the character reader would give them.
function script(): Script {
  const r = parseScriptJson(JSON.stringify([
    { id: '_meta', name: 'Setup rules test' },
    ...['Ash', 'Birch', 'Cedar', 'Dogwood', 'Elm', 'Fir', 'Gorse'].map((name) => ({ id: name.toLowerCase(), name, team: 'townsfolk', ability: 'You have no ability.' })),
    { id: 'lantern', name: 'Lantern', team: 'townsfolk', ability: 'Each night, you learn something.' },
    { id: 'moth', name: 'Moth', team: 'outsider', ability: 'You have no ability.' },
    { id: 'wisp', name: 'Wisp', team: 'outsider', ability: 'You have no ability.' },
    { id: 'reed', name: 'Reed', team: 'outsider', ability: 'You have no ability.' },
    { id: 'hexer', name: 'Hexer', team: 'minion', ability: 'Each night, choose a player: they are poisoned.' },
    { id: 'beast', name: 'Beast', team: 'demon', ability: 'Each night*, choose a player: they die.' },
  ]))
  if (!r.ok) throw new Error(r.error)
  return r.script
}
const guides = (rules: Record<string, SetupRules>) => (name: string): HowToRun | undefined =>
  rules[name] ? { setup: [], firstNight: [], otherNights: [], also: [], tokens: [], setupTokens: [], setupRules: rules[name] } : undefined
const role = (s: Script, id: string) => s.roles.find((r) => r.id === id)!

describe('setup rules from the guides', () => {
  it('fill in what the character does not say: Outsiders, a partner, a Townsfolk they think they are', () => {
    const { script: s, applied, check } = applyGuideSetup(script(), guides({
      Beast: { outsiders: [1] },
      Lantern: { adds: ['Moth'] },
      Wisp: { seesAs: 'townsfolk' },
    }))
    expect(role(s, 'beast').setupOutsiders).toEqual([1])
    expect(role(s, 'lantern').setupAdds).toEqual(['moth'])
    expect(role(s, 'wisp').seesAs).toBe('townsfolk')
    expect(applied).toEqual(['Lantern: the Moth must be in play too', 'Wisp: thinks they are a Townsfolk (choose which at setup)', 'Beast: +1 Outsider'])
    expect(check).toEqual([])
  })

  it('the bag follows them: one more Outsider with the Beast, the Moth with the Lantern', () => {
    const { script: s } = applyGuideSetup(script(), guides({ Beast: { outsiders: [1] }, Lantern: { adds: ['Moth'] } }))
    // 7 players: 5 Townsfolk, 0 Outsiders, 1 Minion, 1 Demon; the Beast makes it 4 and 1.
    const plan = setupPlan(s, 7, ['beast'])
    expect(plan.targets.find((t) => t.teamId === 'outsiders')).toMatchObject({ min: 1, max: 1 })
    for (let seed = 1; seed < 20; seed++) {
      let x = seed
      const random = () => ((x = (x * 16807) % 2147483647) / 2147483647)
      const { bag } = randomBag(s, 7, random, ['lantern'])
      expect(bag).toContain('lantern')
      expect(bag).toContain('moth')
    }
    expect(bagProblems(s, 7, ['lantern', 'ash', 'birch', 'cedar', 'reed', 'hexer', 'beast'], {}).join(' ')).toMatch(/needs the Moth/)
  })

  it('a rule the character states itself wins', () => {
    const base = script()
    const own = { ...base, roles: base.roles.map((r) => (r.id === 'beast' ? { ...r, setupOutsiders: [2] } : r)) }
    const { script: s, applied } = applyGuideSetup(own, guides({ Beast: { outsiders: [1] } }))
    expect(role(s, 'beast').setupOutsiders).toEqual([2])
    expect(applied).toEqual([])
    expect(s).toBe(own) // nothing changed: the same script
  })

  it('passes on the check-by-hand lines from Python as written, and a partner missing from the script', () => {
    const { applied, check } = applyGuideSetup(script(), guides({
      Hexer: { minions: 1, check: ['Hexer: +1 Minion (from Python).'] },
      Beast: { copies: 1 }, // no check line given: nothing is made up here
      Reed: { complex: true, check: ['Reed: read its How to Run.'] },
      Lantern: { adds: ['Gargoyle'] },
      Ash: { outsiders: [0] }, // "you may... or not": no change
    }))
    expect(applied).toEqual([])
    expect(check).toEqual([
      'Lantern: needs the Gargoyle, which isn\'t on this script.',
      'Reed: read its How to Run.',
      'Hexer: +1 Minion (from Python).',
    ])
  })
})
