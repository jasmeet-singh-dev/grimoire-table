import { beforeEach, describe, expect, it } from 'vitest'
import { buildReport } from '../../src/game/report'
import { ABILITY_USED, findScript, useGameStore } from '../../src/store/gameStore'
import { loadScriptFile } from '../helpers/loadScriptFile'

const initial = useGameStore.getState()
beforeEach(() => useGameStore.setState(initial, true))
const s = () => useGameStore.getState()
const id = (seat: number) => s().players[seat - 1].id
const player = (seat: number) => s().players[seat - 1]
const tokens = (seat: number) => player(seat).tokens.map((t) => t.label)

function seat(roles: string[]) {
  s().setPlayerCount(roles.length)
  roles.forEach((r, i) => s().setPlayerRole(id(i + 1), r))
}
const toNight = (n: number) => {
  while (!(s().phase.kind === 'night' && (s().phase as { number: number }).number === n)) s().advancePhase()
}
const toDay = (n: number) => {
  while (!(s().phase.kind === 'day' && (s().phase as { number: number }).number === n)) s().advancePhase()
}
// 1 Werewolf, 2 Werewolf, 3 Bodyguard, 4 Seer, 5 Witch, 6 Hunter, 7 Mason, 8 Mason, 9 Villager, 10 Villager
const table = ['werewolf', 'werewolf', 'bodyguard', 'seer', 'witch', 'hunter', 'mason', 'mason', 'villager', 'villager']

describe('Werewolf: every role is tracked', () => {
  beforeEach(() => s().setScript('werewolf'))

  it("the Bodyguard's Protected and the Werewolves' Victim come off at dawn", () => {
    seat(table)
    toNight(2)
    s().setNightTargets('bodyguard', [id(9)])
    s().setNightTargets('werewolf', [id(10)])
    expect(tokens(9)).toContain('Protected')
    expect(tokens(10)).toContain('Victim')
    s().advancePhase()
    expect(tokens(9)).not.toContain('Protected')
    expect(tokens(10)).not.toContain('Victim')
    expect(player(10).dead).toBe(true)
  })

  it("the Seer's Seen builds up night after night (a record of who was checked)", () => {
    seat(table)
    toNight(1)
    s().setNightTargets('seer', [id(9)])
    s().setNightTargets('seer', [id(1)]) // changed their mind the same night
    expect(tokens(9)).not.toContain('Seen')
    toNight(2)
    s().setNightTargets('seer', [id(2)])
    expect(tokens(1)).toContain('Seen')
    expect(tokens(2)).toContain('Seen')
  })

  it('the Witch: "Heal used" and "Kill used" appear on her once spent', () => {
    seat(table)
    toNight(2)
    s().setNightTargets('werewolf', [id(9)])
    s().toggleSave('witch', id(9))
    s().advancePhase()
    expect(tokens(5)).toContain('Heal used')
    expect(tokens(5)).not.toContain('Kill used')
    toNight(3)
    s().setNightTargets('witch', [id(1)])
    s().advancePhase()
    expect(tokens(5)).toEqual(expect.arrayContaining(['Heal used', 'Kill used']))
    expect(player(1).dead).toBe(true)
  })

  it('the Hunter: shooting marks the ability used and puts Shot on the target', () => {
    seat(table)
    toDay(1)
    s().execute(id(6)) // the village lynches the Hunter
    s().hunterShoots(id(6), id(1))
    expect(tokens(6)).toContain(ABILITY_USED)
    expect(tokens(1)).toContain('Shot')
    expect(s().deaths.map((d) => d.cause)).toEqual(['Lynched', 'Shot by the Hunter'])
  })

  it('the report says lynched and killed, never executed', () => {
    seat(table)
    toNight(2)
    s().setNightTargets('werewolf', [id(9)])
    toDay(2)
    s().execute(id(10))
    const text = JSON.stringify(buildReport({ ...s(), script: findScript(s(), s().scriptId) }))
    expect(text).toContain('was lynched')
    expect(text).toContain('Killed by the Werewolf')
    expect(text).not.toMatch(/execut/i)
  })
})

describe('Werewolf (Cupid & Nurse variant): roles are tracked too', () => {
  beforeEach(() => s().importScript(loadScriptFile('werewolf-cupid-nurse.json')))

  it("Cupid's two Lovers both get the Lover token, and the Nurse's save is marked", () => {
    seat(['werewolf', 'werewolf', 'cupid', 'nurse', 'defender', 'seer', 'villager', 'villager'])
    toNight(1)
    s().setNightTargets('cupid', [id(7), id(8)])
    expect(tokens(7)).toContain('Lover')
    expect(tokens(8)).toContain('Lover')
    s().setNightTargets('defender', [id(6)])
    expect(tokens(6)).toContain('Protected')
    s().setNightTargets('werewolf', [id(7)])
    s().toggleSave('nurse', id(7))
    s().advancePhase()
    expect(tokens(4)).toContain('Save used')
    expect(tokens(7)).toContain('Lover') // Lovers stay for the whole game
    expect(tokens(6)).not.toContain('Protected')
  })
})
