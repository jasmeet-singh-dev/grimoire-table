import { beforeEach, describe, expect, it } from 'vitest'
import { useGameStore } from '../../src/store/gameStore'
import { werewolfScript } from '../../src/data/scripts'
import { votesNeeded } from '../../src/game/voting'
import { onTrial, trialResult } from '../../src/game/trial'
import type { Nomination } from '../../src/game/voting'

const initial = useGameStore.getState()
beforeEach(() => useGameStore.setState(initial, true))
const s = () => useGameStore.getState()
const id = (seat: number) => s().players[seat - 1].id

const nom = (nomineeId: string, count: number): Nomination => ({
  id: nomineeId, day: 1, nominatorId: 'x', nomineeId, voterIds: Array.from({ length: count }, (_, i) => `v${i}`),
})

describe('who goes on trial', () => {
  it('the two with the most nominations', () => {
    expect(onTrial([nom('a', 1), nom('b', 4), nom('c', 3), nom('d', 2)])).toEqual(['b', 'c'])
  })
  it('everyone tied for second place too', () => {
    expect(onTrial([nom('a', 4), nom('b', 2), nom('c', 2)])).toEqual(['a', 'b', 'c'])
  })
  it('nobody without nominations', () => {
    expect(onTrial([nom('a', 0), nom('b', 1)])).toEqual(['b'])
    expect(onTrial([])).toEqual([])
  })
  it('the trial: most votes is lynched, a tie means nobody', () => {
    const v = (voterId: string, nomineeId: string) => ({ day: 1, voterId, nomineeId })
    expect(trialResult(['a', 'b'], [v('1', 'a'), v('2', 'a'), v('3', 'b')])).toMatchObject({ nomineeId: 'a', tied: false })
    expect(trialResult(['a', 'b'], [v('1', 'a'), v('2', 'b')])).toMatchObject({ nomineeId: null, tied: true })
    expect(trialResult(['a', 'b'], [])).toMatchObject({ nomineeId: null, tied: false })
  })
})

describe('a Werewolf day in the store', () => {
  // The trial version of the rules (two most-nominated on trial), for scripts that use it.
  function toTrialDay() {
    s().importScript({ ...werewolfScript, id: 'werewolf-trial', name: 'Werewolf (trial)', voting: 'plurality', dayStyle: 'trial' })
    const roles = ['werewolf', 'werewolf', 'seer', 'hunter', 'villager', 'villager', 'villager', 'villager', 'villager', 'villager']
    s().players.forEach((p, i) => s().setPlayerRole(p.id, roles[i]))
    s().advancePhase()
    s().advancePhase()
  }
  function toDay() {
    s().setScript('werewolf')
    const roles = ['werewolf', 'werewolf', 'seer', 'hunter', 'villager', 'villager', 'villager', 'villager', 'villager', 'villager']
    s().players.forEach((p, i) => s().setPlayerRole(p.id, roles[i]))
    s().advancePhase()
    s().advancePhase()
  }

  it('each player votes once, only for someone on trial, and can change their mind', () => {
    toTrialDay()
    s().nominate(id(5), id(1))
    s().nominate(id(6), id(3))
    s().nominate(id(7), id(8))
    const [n1, n3] = s().nominations
    for (const v of [5, 6, 7]) s().toggleVote(n1.id, id(v))
    for (const v of [8, 9]) s().toggleVote(n3.id, id(v))
    s().setTrialVote(id(5), id(8)) // not on trial: refused
    expect(s().trialVotes).toEqual([])
    s().setTrialVote(id(5), id(1))
    s().setTrialVote(id(5), id(3)) // changes their vote
    expect(s().trialVotes).toEqual([{ day: 1, voterId: id(5), nomineeId: id(3) }])
  })

  it('dead players do not vote in the trial', () => {
    toTrialDay()
    s().nominate(id(5), id(1))
    s().toggleVote(s().nominations[0].id, id(6))
    s().setDead(id(7), true)
    s().setTrialVote(id(7), id(1))
    expect(s().trialVotes).toEqual([])
  })

  it('the Hunter shoots once when they die; the target dies too', () => {
    toDay()
    s().hunterShoots(id(4), id(1)) // still alive: refused
    expect(s().hunterShots).toEqual({})
    s().execute(id(4)) // lynch the Hunter
    s().hunterShoots(id(4), id(4)) // can't shoot themselves
    s().hunterShoots(id(4), id(1))
    expect(s().players[0].dead).toBe(true)
    expect(s().deaths.at(-1)).toMatchObject({ playerId: id(1), cause: 'Shot by the Hunter' })
    s().hunterShoots(id(4), id(2)) // only once
    expect(s().players[1].dead).toBe(false)
  })

  it('the Hunter may shoot nobody', () => {
    toDay()
    s().execute(id(4))
    s().hunterShoots(id(4), null)
    expect(s().hunterShots).toEqual({ [id(4)]: null })
  })
})

describe('a Werewolf day: nominate, second, vote', () => {
  function toDay() {
    s().setScript('werewolf')
    const roles = ['werewolf', 'werewolf', 'seer', 'hunter', 'villager', 'villager', 'villager', 'villager', 'villager', 'villager']
    s().players.forEach((p, i) => s().setPlayerRole(p.id, roles[i]))
    s().advancePhase()
    s().advancePhase()
  }

  it('a majority is more than half the living', () => {
    toDay()
    expect(votesNeeded(s().players, 'majority')).toBe(6) // 10 alive
    s().setDead(id(10), true)
    expect(votesNeeded(s().players, 'majority')).toBe(5) // 9 alive
  })

  it('no vote until someone seconds; the nominator and the nominee cannot second', () => {
    toDay()
    s().nominate(id(5), id(1))
    const n = () => s().nominations[0]
    s().toggleVote(n().id, id(6))
    expect(n().voterIds).toEqual([]) // not seconded yet
    s().secondNomination(n().id, id(5)) // the nominator
    s().secondNomination(n().id, id(1)) // the nominee
    expect(n().seconderId).toBeUndefined()
    s().setDead(id(9), true)
    s().secondNomination(n().id, id(9)) // the dead
    expect(n().seconderId).toBeUndefined()
    s().secondNomination(n().id, id(6))
    expect(n().seconderId).toBe(id(6))
    s().toggleVote(n().id, id(6))
    s().toggleVote(n().id, id(7))
    expect(n().voterIds).toEqual([id(6), id(7)])
  })

  it('votes on one nomination do not move votes on another; taking back the second clears its votes', () => {
    toDay()
    s().nominate(id(5), id(1))
    s().nominate(id(6), id(2))
    const [a, b] = s().nominations
    s().secondNomination(a.id, id(7))
    s().secondNomination(b.id, id(8))
    s().toggleVote(a.id, id(9))
    s().toggleVote(b.id, id(9))
    expect(s().nominations.map((n) => n.voterIds)).toEqual([[id(9)], [id(9)]])
    s().secondNomination(a.id, null)
    expect(s().nominations[0].voterIds).toEqual([])
  })
})

describe('the elected Mayor (Werewolf option)', () => {
  function toDay() {
    s().setScript('werewolf')
    const roles = ['werewolf', 'werewolf', 'seer', 'hunter', 'villager', 'villager', 'villager', 'villager', 'villager', 'villager']
    s().players.forEach((p, i) => s().setPlayerRole(p.id, roles[i]))
    s().setMayorRule(true)
    s().advancePhase()
    s().advancePhase()
  }

  it('only a living player can be Mayor; switching the rule off clears it', () => {
    toDay()
    s().setDead(id(10), true)
    s().setMayor(id(10))
    expect(s().mayorId).toBeNull()
    s().setMayor(id(5))
    expect(s().mayorId).toBe(id(5))
    s().setMayorRule(false)
    expect(s().mayorId).toBeNull()
  })

  it("the Mayor's vote counts twice", async () => {
    const { weightedVotes } = await import('../../src/game/voting')
    expect(weightedVotes(['a', 'b', 'c'], 'b')).toBe(4)
    expect(weightedVotes(['a', 'c'], 'b')).toBe(2)
    expect(weightedVotes(['a', 'b'], null)).toBe(2)
  })

  it('a seconded nomination and the Mayor survive a reload', async () => {
    const { restoreSaved } = await import('../../src/store/saved')
    const { scripts } = await import('../../src/data/scripts')
    toDay()
    s().setMayor(id(5))
    s().nominate(id(6), id(1))
    s().secondNomination(s().nominations[0].id, id(7))
    const saved = JSON.parse(JSON.stringify({ ...s() }))
    const back = restoreSaved(saved, scripts, saved)
    expect(back.nominations[0].seconderId).toBe(id(7))
    expect(back.mayorRule).toBe(true)
    expect(back.mayorId).toBe(id(5))
  })
})

describe('voting on more than one nomination (Werewolf)', () => {
  function toDay(strict: boolean) {
    s().setScript('werewolf')
    const roles = ['werewolf', 'werewolf', 'seer', 'hunter', 'villager', 'villager', 'villager', 'villager', 'villager', 'villager']
    s().players.forEach((p, i) => s().setPlayerRole(p.id, roles[i]))
    s().setOneVotePerDay(strict)
    s().advancePhase()
    s().advancePhase()
    s().nominate(id(5), id(1))
    s().nominate(id(6), id(2))
    for (const [n, sec] of [[0, 7], [1, 8]] as const) s().secondNomination(s().nominations[n].id, id(sec))
  }

  it('usually, each nomination is its own vote: a player may vote on each', () => {
    toDay(false)
    s().toggleVote(s().nominations[0].id, id(9))
    s().toggleVote(s().nominations[1].id, id(9))
    expect(s().nominations.map((n) => n.voterIds)).toEqual([[id(9)], [id(9)]])
  })

  it('with "one vote per player per day", a hand up today cannot go up again', () => {
    toDay(true)
    s().toggleVote(s().nominations[0].id, id(9))
    s().toggleVote(s().nominations[1].id, id(9))
    expect(s().nominations.map((n) => n.voterIds)).toEqual([[id(9)], []])
    s().toggleVote(s().nominations[0].id, id(9)) // takes it back…
    s().toggleVote(s().nominations[1].id, id(9)) // …so it can go elsewhere
    expect(s().nominations.map((n) => n.voterIds)).toEqual([[], [id(9)]])
  })
})
