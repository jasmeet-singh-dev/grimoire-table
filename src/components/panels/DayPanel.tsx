import { useState } from 'react'
import { guessable } from '../../game/blockRules'
import { displayName } from '../../game/players'
import { onTrial, trialResult } from '../../game/trial'
import { canVote, countedVoters, lastWords, lynches, onTheBlock, votesNeeded, weightedVotes } from '../../game/voting'
import { isWerewolfStyle } from '../../game/setup'
import { findScript, useGameStore } from '../../store/gameStore'
import { MadnessWatch } from './MadnessWatch'
import { buttonClasses, cardClasses, fieldClasses, primaryButtonClasses, sectionLabelClasses } from '../ui'
import { GuideReminders } from './GuideReminders'

/** Today's nominations, votes and the execution. Only shown by day. */
export function DayPanel({ day }: { day: number }) {
  const players = useGameStore((s) => s.players)
  const nominations = useGameStore((s) => s.nominations)
  const executions = useGameStore((s) => s.executions)
  const ghostVotes = useGameStore((s) => findScript(s, s.scriptId).ghostVotes ?? false)
  const voting = useGameStore((s) => findScript(s, s.scriptId).voting ?? 'threshold')
  // Werewolf lynches (by a majority, or most votes); storyteller scripts execute with half the living.
  const plurality = lynches(voting)
  const kill = plurality ? 'Lynch' : 'Execute'
  // Werewolf (seconded): a nomination needs a second before the vote; a majority lynches at once.
  const seconded = useGameStore((s) => findScript(s, s.scriptId).dayStyle === 'seconded')
  const secondNomination = useGameStore((s) => s.secondNomination)
  const oneVotePerDay = useGameStore((s) => s.oneVotePerDay)
  // Werewolf option: an elected Mayor's vote counts twice.
  const mayorId = useGameStore((s) => (s.mayorRule ? s.mayorId : null))
  const votesOn = (n: (typeof nominations)[number]) => weightedVotes(countedVoters(n, players, script).counted, mayorId)
  // Werewolf cards: nominations pick two for trial, then one vote each between them.
  const trial = useGameStore((s) => findScript(s, s.scriptId).dayStyle === 'trial')
  const script = useGameStore((s) => findScript(s, s.scriptId))
  const deaths = useGameStore((s) => s.deaths)
  const trialVotes = useGameStore((s) => s.trialVotes)
  const setTrialVote = useGameStore((s) => s.setTrialVote)
  const nominate = useGameStore((s) => s.nominate)
  const removeNomination = useGameStore((s) => s.removeNomination)
  const toggleVote = useGameStore((s) => s.toggleVote)
  const execute = useGameStore((s) => s.execute)
  const undoExecution = useGameStore((s) => s.undoExecution)
  const [nominatorId, setNominatorId] = useState('')
  const [nomineeId, setNomineeId] = useState('')
  const [otherId, setOtherId] = useState('')

  const name = (id: string) => displayName(players, id)
  const today = nominations.filter((n) => n.day === day)
  const needed = votesNeeded(players, voting)
  const accused = trial ? onTrial(today) : []
  const todayTrialVotes = trialVotes.filter((v) => v.day === day)
  const result = trialResult(accused, todayTrialVotes)
  // Seconded days: the first nomination to reach a majority is lynched at once.
  const firstMajority = seconded ? today.find((n) => n.seconderId && votesOn(n) >= needed) : undefined
  const block = trial
    ? { nomineeId: result.nomineeId, votes: result.nomineeId ? result.counts[result.nomineeId] : 0, tied: result.tied }
    : seconded
      ? { nomineeId: firstMajority?.nomineeId ?? null, votes: firstMajority ? votesOn(firstMajority) : 0, tied: false }
      : // Votes that don't count (a sober Butler without their Master) are left out.
      onTheBlock(today.map((n) => ({ ...n, voterIds: countedVoters(n, players, script).counted })), needed)
  const execution = executions.find((e) => e.day === day)
  const canNominate = players.filter((p) => !p.dead && !today.some((n) => n.nominatorId === p.id))
  const canBeNominated = players.filter((p) => !today.some((n) => n.nomineeId === p.id))
  // Drop a stale choice (that player has nominated, died or left) instead of submitting it.
  const nominator = canNominate.some((p) => p.id === nominatorId) ? nominatorId : ''
  const nominee = canBeNominated.some((p) => p.id === nomineeId) ? nomineeId : ''

  return (
    <section aria-labelledby="day-title" className={cardClasses}>
      <MadnessWatch script={script} />
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id="day-title" className="text-lg font-bold">
          {trial ? 'Nominations & trial' : seconded ? 'Nominations' : plurality ? 'Accusations' : 'Nominations'} · Day {day}
        </h2>
        <span className="text-sm text-fg-muted">
          {trial ? 'Top 2 go on trial' : seconded ? `${needed} votes lynch (a majority)` : plurality ? 'Most votes is lynched' : `${needed} votes needed`}
        </span>
      </div>

      <p className="text-sm text-fg-muted">
        {seconded
          ? `Anyone alive may nominate a suspect; another living player must second it before the vote. Then everyone alive votes. With ${needed} votes (more than half of the ${players.filter((p) => !p.dead).length} living), the nominee is lynched at once and the day is over. ${oneVotePerDay ? 'Each player may vote on only one nomination today.' : 'Each nomination is its own vote: a player may vote on each one.'}`
          : trial
          ? 'Everyone nominates: tap who points at each player. The two with the most nominations go on trial and each can plead for their life. Then everyone has one vote, and the one with the most votes is lynched immediately. A tie means nobody.'
          : plurality
          ? 'Accuse as many players as you like. At the end of the day, only the one with the most votes is lynched. A tie means nobody.'
          : `Any number of nominations per day. At the end of the day, only the player with the most votes is executed, and only with at least ${needed} votes (half the living). A tie means nobody.`}
      </p>

      {/* The characters' How to Run for today (guides sorted by moment), each where it's needed. */}
      <GuideReminders script={script} moments={['day', 'anyTime', 'death']} />

      {/* Execution status */}
      <div className="rounded-lg bg-sunken p-3" aria-live="polite">
        {execution ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold">
              {execution.playerId
                ? `☠ ${name(execution.playerId)} was ${plurality ? 'lynched' : 'executed'}`
                : `No ${plurality ? 'lynching' : 'execution'} today`}
            </p>
            <button type="button" onClick={undoExecution} className={buttonClasses}>Undo</button>
            {execution.playerId && isWerewolfStyle(script) && (
              <div className="w-full space-y-1 text-sm">
                <p className="font-bold">Now say, the same words whatever they were:</p>
                <p className="italic">"{lastWords(name(execution.playerId))}"</p>
                <p className="text-fg-muted">Wait a few seconds. If they point at someone (the Hunter), record it in the panel that appears.</p>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <p>
              {trial && accused.length === 0 ? (
                'Nobody is on trial yet: record the nominations below.'
              ) : block.nomineeId ? (
                <>
                  <strong className="text-team-evil">{name(block.nomineeId)}</strong> {seconded ? 'has a majority' : 'is on the block'} with{' '}
                  {block.votes} votes.
                </>
              ) : block.tied ? (
                'Tied vote: nobody is on the block.'
              ) : today.length === 0 ? (
                seconded ? 'No nominations yet: nominate a suspect below, get a second, then take the vote.' : 'No nominations yet: record them below.'
              ) : seconded && today.some((n) => !n.seconderId) ? (
                `Waiting for a second before the vote. Then ${needed} votes (a majority) lynch.`
              ) : plurality && !seconded ? (
                'Nobody has the most votes yet.'
              ) : (
                `Nobody has enough votes yet: ${needed} needed${seconded ? ' (a majority)' : ''}.`
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              {block.nomineeId && (
                <button type="button" onClick={() => execute(block.nomineeId)} className={primaryButtonClasses}>
                  {kill} {name(block.nomineeId)}
                </button>
              )}
              <button type="button" onClick={() => execute(null)} className={buttonClasses}>
                No {plurality ? 'lynching' : 'execution'} today
              </button>
            </div>
            <details className="text-sm">
              <summary className="cursor-pointer text-fg-muted">
                {plurality ? 'Lynch someone else' : 'Execute someone else (e.g. a nominator an ability executes)'}
              </summary>
              <div className="mt-2 flex gap-2">
                <label htmlFor="other-execution" className="sr-only">Player to {kill.toLowerCase()}</label>
                <select
                  id="other-execution"
                  value={otherId}
                  onChange={(e) => setOtherId(e.target.value)}
                  className={`${fieldClasses} min-h-10 flex-1`}
                >
                  <option value="">Choose a player…</option>
                  {players.filter((p) => !p.dead).map((p) => (
                    <option key={p.id} value={p.id}>{name(p.id)}</option>
                  ))}
                </select>
                <button type="button" disabled={!otherId} onClick={() => execute(otherId)} className={buttonClasses}>
                  {kill}
                </button>
              </div>
            </details>
          </div>
        )}
      </div>

      {/* The trial: those on trial, and one vote per living player. */}
      {trial && accused.length > 0 && !execution && (
        <div className="space-y-2 rounded-lg border border-accent p-3">
          <p className="font-bold">
            On trial: {accused.map(name).join(' and ')}
            {accused.length > 2 && <span className="font-normal text-fg-muted"> (tied for second)</span>}
          </p>
          <p className="text-sm text-fg-muted">Let each plead for their life, then take the vote: one vote per living player.</p>
          {accused.map((a) => (
            <div key={a} className="space-y-1">
              <p className="text-sm font-bold">
                Lynch {name(a)}? <span className="text-accent">{result.counts[a]} vote{result.counts[a] === 1 ? '' : 's'}</span>
              </p>
              <div role="group" aria-label={`Votes to lynch ${name(a)}`} className="flex flex-wrap gap-1.5">
                {players
                  .filter((p) => !p.dead)
                  .map((p) => {
                    const mine = todayTrialVotes.find((v) => v.voterId === p.id)?.nomineeId
                    const voted = mine === a
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={voted}
                        onClick={() => setTrialVote(p.id, voted ? null : a)}
                        className={`min-h-9 rounded-full border px-3 text-sm ${
                          voted ? 'border-accent bg-accent font-bold text-sunken' : mine ? 'border-line opacity-50' : 'border-line bg-raised hover:bg-token'
                        }`}
                      >
                        {voted && <span aria-hidden="true">✋ </span>}
                        {name(p.id)}
                      </button>
                    )
                  })}
              </div>
            </div>
          ))}
        </div>
      )}

      <GuideReminders script={script} moments={['execution']} />

      {/* A nominee's ability executed their nominator today. */}
      {deaths
        .filter((d) => d.phase.kind === 'day' && d.phase.number === day && d.cause.includes('(nominated the'))
        .map((d) => (
          <p key={d.playerId} className="rounded-lg border border-team-evil p-2 text-sm font-bold text-team-evil">
            ☠ {name(d.playerId)} {d.cause.replace(/^(Executed|Lynched)/, (w) => `was ${w.toLowerCase()}`)}: their nomination is over.
          </p>
        ))}

      <SlayerShot day={day} />
      <PublicGuesses day={day} />

      <GuideReminders script={script} moments={['nomination']} />

      {/* New nomination */}
      <form
        className="grid grid-cols-[1fr_1fr_auto] items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          nominate(nominator, nominee)
          setNominatorId('')
          setNomineeId('')
        }}
      >
        <div className="space-y-1">
          <label htmlFor="nominator" className={sectionLabelClasses}>Nominator</label>
          <select id="nominator" value={nominator} onChange={(e) => setNominatorId(e.target.value)} className={`${fieldClasses} min-h-10 w-full`}>
            <option value="">Who…</option>
            {canNominate.map((p) => <option key={p.id} value={p.id}>{name(p.id)}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="nominee" className={sectionLabelClasses}>Nominee</label>
          <select id="nominee" value={nominee} onChange={(e) => setNomineeId(e.target.value)} className={`${fieldClasses} min-h-10 w-full`}>
            <option value="">…nominates</option>
            {canBeNominated.map((p) => (
              <option key={p.id} value={p.id}>{name(p.id)}{p.dead ? ' ☠' : ''}</option>
            ))}
          </select>
        </div>
        <button type="submit" disabled={!nominator || !nominee} className={buttonClasses}>Nominate</button>
      </form>

      {/* Today's nominations, newest first */}
      {today.length === 0 ? (
        <p className="text-sm text-fg-muted">No nominations yet today.</p>
      ) : (
        <ol className="space-y-3">
          {[...today].reverse().map((n) => {
            const { counted, ignored } = countedVoters(n, players, script)
            const votes = weightedVotes(counted, mayorId)
            const mayorVoted = !!mayorId && counted.includes(mayorId)
            const enough = votes >= needed
            return (
              <li key={n.id} className="space-y-2 rounded-lg border border-line p-3">
                <div className="flex items-start justify-between gap-2">
                  <p>
                    <strong>{name(n.nominatorId)}</strong> nominated <strong>{name(n.nomineeId)}</strong>
                  </p>
                  <button
                    type="button"
                    onClick={() => removeNomination(n.id)}
                    aria-label={`Remove nomination of ${name(n.nomineeId)}`}
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-fg-muted hover:bg-raised"
                  >
                    ✕
                  </button>
                </div>
                {seconded && (
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    {n.seconderId ? (
                      <>
                        <span>
                          Seconded by <strong>{name(n.seconderId)}</strong>
                        </span>
                        <button type="button" onClick={() => secondNomination(n.id, null)} className="text-xs text-fg-muted underline">
                          undo
                        </button>
                      </>
                    ) : (
                      <>
                        <label htmlFor={`second-${n.id}`} className="font-bold text-accent">
                          Needs a second before the vote:
                        </label>
                        <select
                          id={`second-${n.id}`}
                          value=""
                          onChange={(e) => e.target.value && secondNomination(n.id, e.target.value)}
                          className={`${fieldClasses} min-h-9`}
                        >
                          <option value="">Who seconds…</option>
                          {players
                            .filter((p) => !p.dead && p.id !== n.nominatorId && p.id !== n.nomineeId)
                            .map((p) => (
                              <option key={p.id} value={p.id}>{name(p.id)}</option>
                            ))}
                        </select>
                      </>
                    )}
                  </div>
                )}
                <p className={`text-sm font-bold ${enough ? 'text-accent' : 'text-fg-muted'}`}>
                  {votes} {trial ? (votes === 1 ? 'nomination' : 'nominations') : votes === 1 ? 'vote' : 'votes'}
                  {seconded
                    ? ` · ${enough ? 'a majority: lynch now' : `${needed - votes} more for a majority`}`
                    : !plurality && ` · ${enough ? 'enough to execute' : `${needed - votes} more needed`}`}
                  {mayorVoted && <span className="font-normal"> (the Mayor's vote counts twice)</span>}
                </p>
                {/* Its own Lynch/Execute button, always there, greyed out with the reason until the rules allow it. */}
                {!trial && !execution && (() => {
                  const ready = seconded ? !!n.seconderId && enough : block.nomineeId === n.nomineeId
                  const why = seconded && !n.seconderId
                    ? 'needs a second first'
                    : !enough && (seconded || !plurality)
                      ? `${needed - votes} more ${needed - votes === 1 ? 'vote' : 'votes'} needed${seconded ? ' for a majority' : ''}`
                      : !seconded && block.tied
                        ? 'tied with another nominee'
                        : !seconded && !ready
                          ? 'another nominee has more votes'
                          : ''
                  return (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={!ready}
                        onClick={() => execute(n.nomineeId)}
                        className={`${ready ? primaryButtonClasses : buttonClasses} min-h-9 text-sm disabled:cursor-not-allowed disabled:opacity-50`}
                      >
                        {kill} {name(n.nomineeId)}
                      </button>
                      {!ready && why && <span className="text-xs text-fg-muted">{why}</span>}
                    </div>
                  )
                })()}
                {ignored.map((x) => (
                  <p key={x.voterId} className="text-xs text-accent">
                    ⚠ {name(x.voterId)}'s vote doesn't count: {x.reason.toLowerCase()}.
                  </p>
                ))}
                <div role="group" aria-label={`${trial ? 'Nominating' : 'Votes for'} ${name(n.nomineeId)}`} className="flex flex-wrap gap-1.5">
                  {players.map((p) => {
                    const voted = n.voterIds.includes(p.id)
                    const votedElsewhere = seconded && oneVotePerDay && !voted && today.some((o) => o.id !== n.id && o.voterIds.includes(p.id))
                    const allowed = canVote(p, n, ghostVotes) && (!seconded || !!n.seconderId) && !votedElsewhere
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={voted}
                        disabled={!allowed}
                        onClick={() => toggleVote(n.id, p.id)}
                        title={!allowed ? (p.dead ? 'Dead, no vote left' : seconded && !n.seconderId ? 'Needs a second first' : votedElsewhere ? 'Already voted today (one vote per day)' : '') : undefined}
                        className={`min-h-9 rounded-full border px-3 text-sm disabled:cursor-not-allowed disabled:opacity-40 ${
                          voted ? 'border-accent bg-accent font-bold text-sunken' : 'border-line bg-raised hover:bg-token'
                        }`}
                      >
                        {voted && <span aria-hidden="true">✋ </span>}
                        {name(p.id)}
                        {p.dead && <span aria-label=", dead"> ☠</span>}
                      </button>
                    )
                  })}
                </div>
              </li>
            )
          })}
        </ol>
      )}

      <GuideReminders script={script} moments={['dusk', 'gameEnd']} />
    </section>
  )
}

/** A public Slayer shot: anyone can claim it; only a real, sober Slayer kills the Demon. */
function SlayerShot({ day }: { day: number }) {
  const players = useGameStore((s) => s.players)
  const script = useGameStore((s) => findScript(s, s.scriptId))
  const shots = useGameStore((s) => s.shots)
  const slayerShoot = useGameStore((s) => s.slayerShoot)
  const [shooter, setShooter] = useState('')
  const [target, setTarget] = useState('')
  const slayerRole = script.roles.find((r) => r.dayKill)
  if (!slayerRole) return null
  const name = (id: string) => displayName(players, id)
  const today = shots.filter((x) => x.day === day)
  const alive = players.filter((p) => !p.dead)
  const shooterId = alive.some((p) => p.id === shooter) ? shooter : ''
  const targetId = alive.some((p) => p.id === target) ? target : ''

  return (
    <details className="rounded-lg border border-line p-2 text-sm">
      <summary className="cursor-pointer font-bold">{slayerRole.name} shot{today.length ? ` (${today.length} today)` : ''}</summary>
      <div className="mt-2 space-y-2">
        <p className="text-xs text-fg-muted">
          Anyone may claim to be the {slayerRole.name}. Only the real {slayerRole.name}, if sober and not used yet, kills the Demon (or a
          Recluse registering as the Demon).
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <select aria-label="Who shoots" value={shooterId} onChange={(e) => setShooter(e.target.value)} className={`${fieldClasses} min-h-9`}>
            <option value="">Who shoots…</option>
            {alive.map((p) => <option key={p.id} value={p.id}>{name(p.id)}</option>)}
          </select>
          <select aria-label="Who they shoot" value={targetId} onChange={(e) => setTarget(e.target.value)} className={`${fieldClasses} min-h-9`}>
            <option value="">…at whom</option>
            {alive.filter((p) => p.id !== shooterId).map((p) => <option key={p.id} value={p.id}>{name(p.id)}</option>)}
          </select>
          <button
            type="button"
            disabled={!shooterId || !targetId}
            onClick={() => {
              slayerShoot(shooterId, targetId)
              setShooter('')
              setTarget('')
            }}
            className={buttonClasses}
          >
            Shoot
          </button>
        </div>
        {today.map((x, i) => (
          <p key={i} className={x.killed ? 'font-bold text-team-evil' : 'text-fg-muted'}>
            {name(x.shooterId)} shot {name(x.targetId)}: {x.killed ? `☠ ${name(x.targetId)} dies.` : 'nothing happens.'}
          </p>
        ))}
      </div>
    </details>
  )
}

/** A public guess at a character, from its program (the Minions' one guess at a hidden Outsider):
 * anyone may say it; it counts only from a real guesser while unused, and a right one ends the game. */
function PublicGuesses({ day }: { day: number }) {
  const players = useGameStore((s) => s.players)
  const script = useGameStore((s) => findScript(s, s.scriptId))
  const guesses = useGameStore((s) => s.guesses)
  const guessCharacter = useGameStore((s) => s.guessCharacter)
  const [guesser, setGuesser] = useState('')
  const [target, setTarget] = useState('')
  const roles = guessable(script).filter((r) => players.some((p) => p.roleId === r.id))
  if (roles.length === 0) return null
  const name = (id: string) => displayName(players, id)
  const alive = players.filter((p) => !p.dead)
  const guesserId = alive.some((p) => p.id === guesser) ? guesser : ''
  const targetId = players.some((p) => p.id === target) ? target : ''

  return (
    <>
      {roles.map((role) => {
        const made = guesses.filter((g) => g.roleId === role.id)
        const used = made.some((g) => g.counts)
        return (
          <details key={role.id} className="rounded-lg border border-line p-2 text-sm">
            <summary className="cursor-pointer font-bold">{role.name} guess{used ? ' (used)' : ''}</summary>
            <div className="mt-2 space-y-2">
              <p className="text-xs text-fg-muted">
                Anyone may say they are guessing. It only counts from a real Minion, once between them: if they name the {role.name} (whose ability
                works), evil wins.
              </p>
              <div className="flex flex-wrap items-end gap-2">
                <select aria-label="Who guesses" value={guesserId} onChange={(e) => setGuesser(e.target.value)} className={`${fieldClasses} min-h-9`}>
                  <option value="">Who guesses…</option>
                  {alive.map((p) => <option key={p.id} value={p.id}>{name(p.id)}</option>)}
                </select>
                <select aria-label={`Who they name as the ${role.name}`} value={targetId} onChange={(e) => setTarget(e.target.value)} className={`${fieldClasses} min-h-9`}>
                  <option value="">…names whom</option>
                  {players.filter((p) => p.id !== guesserId).map((p) => <option key={p.id} value={p.id}>{name(p.id)}</option>)}
                </select>
                <button
                  type="button"
                  disabled={!guesserId || !targetId}
                  onClick={() => {
                    guessCharacter(role.id, guesserId, targetId)
                    setGuesser('')
                    setTarget('')
                  }}
                  className={buttonClasses}
                >
                  Guess
                </button>
              </div>
              {made.filter((g) => g.day === day).map((g, i) => (
                <p key={i} className={g.right ? 'font-bold text-team-evil' : 'text-fg-muted'}>
                  {name(g.guesserId)} named {name(g.targetId)}: {g.right ? `right, evil wins.` : g.counts ? 'wrong, the guess is used up.' : "it doesn't count."}
                </p>
              ))}
            </div>
          </details>
        )
      })}
    </>
  )
}
