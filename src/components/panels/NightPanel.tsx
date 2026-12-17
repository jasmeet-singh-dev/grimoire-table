import { Moon, Search, Sparkles, Sun } from 'lucide-react'
import { useState } from 'react'
import { hasNightOrder, tonightSteps, type TonightStep } from '../../game/night'
import { displayName } from '../../game/players'
import { evilTeamId, isClocktower, isWerewolfStyle, teamWords } from '../../game/setup'
import { lastWords } from '../../game/voting'
import { useGameStore } from '../../store/gameStore'
import type { NightLine, Player, Role, Script } from '../../types'
import { isImpaired, noDashiiPoisoned, stepHint, usedBefore, vortoxInPlay } from '../../game/nightOutcome'
import { checkPair, suggestFalsePair, suggestPair } from '../../game/pairInfo'
import { useNightContext } from '../../hooks/useNightContext'
import { useWikiGuide } from '../../hooks/useWikiGuide'
import { cachedGuide } from '../../data/clocktower'
import { normalizeCharacterId } from '../../data/characters'
import { RedHerringPicker } from './RedHerringPicker'
import { GuideReminders } from './GuideReminders'
import { alsoLines, MOMENT_TITLES, nightLines, setupLines } from '../../game/guideMoments'
import { TokenReveal } from '../tokens/TokenReveal'
import { showsIn } from '../../game/shows'
import { pickHasNoEffect } from '../../game/effects'
import { useHostStore } from '../../net/hostStore'
import { GrimoireView } from '../layout/GrimoireView'
import { seesGrimoire } from '../../game/grimoireView'
import { TokenArt } from '../tokens/TokenArt'
import { iconClasses, buttonClasses, cardClasses, fieldClasses, sectionLabelClasses } from '../ui'

/** Show buttons for one written line, with their own full-screen pop-up. */
function LineShows({ text, script }: { text: string; script?: Script }) {
  const [open, setOpen] = useState<{ title: string; roles?: Role[] } | null>(null)
  const shows = showsIn(text, script)
  if (shows.length === 0) return null
  return (
    <span className="ml-1 inline-flex flex-wrap gap-1 not-italic">
      {shows.map((x) => (
        <button key={x.label} type="button" onClick={() => setOpen(x)} className="rounded border border-line px-1.5 py-0.5 text-xs font-bold text-fg hover:bg-raised">
          Show: {x.label}
        </button>
      ))}
      {open && script && (
        <TokenReveal title={open.title} roles={(open.roles ?? []).map((role) => ({ role, alignment: script.teams.find((t) => t.id === role.teamId)?.alignment ?? null }))} onClose={() => setOpen(null)} />
      )}
    </span>
  )
}

/** Lines to read aloud ("say") in quotes; instructions ("do") in italics. */
function ScriptLines({ lines, script }: { lines: NightLine[]; script?: Script }) {
  return (
    <ul className="space-y-1.5">
      {lines.map((line, i) =>
        line.kind === 'say' ? (
          <li key={i} className="text-fg">
            <span aria-hidden="true" className="text-accent">“</span>
            {line.text}
            <span aria-hidden="true" className="text-accent">”</span>
          </li>
        ) : (
          <li key={i} className="text-sm italic text-fg-muted">
            <span aria-hidden="true">▸ </span>
            {line.text}
            <LineShows text={line.text} script={script} />
          </li>
        ),
      )}
    </ul>
  )
}

/** Live facts for the storyteller info steps: who the Demon and Minions are, and the bluffs. */
function InfoForStep({ step, script, players }: { step: TonightStep; script: Script; players: Player[] }) {
  const bluffs = useGameStore((s) => s.demonBluffs)
  const [showingBluffs, setShowingBluffs] = useState(false)
  if (step.id !== 'minioninfo' && step.id !== 'demoninfo') return null
  const onTeam = (teamId: string) =>
    players.filter((p) => script.roles.find((r) => r.id === p.roleId)?.teamId === teamId)
  const names = (ps: Player[]) => ps.map((p) => displayName(players, p.id)).join(', ') || 'nobody yet'
  const bluffRoles = bluffs.map((id) => script.roles.find((r) => r.id === id)).filter((r): r is Role => r !== undefined)
  const bluffNames = bluffRoles.map((r) => r.name).join(', ')

  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 rounded-lg bg-sunken p-2 text-sm">
      {players.length < 7 && (
        <dd className="col-span-2 font-bold text-accent">Fewer than 7 players: skip this step.</dd>
      )}
      <dt className="text-fg-muted">Demon</dt>
      <dd>{names(onTeam('demons'))}</dd>
      <dt className="text-fg-muted">Minions</dt>
      <dd>{names(onTeam('minions'))}</dd>
      {step.id === 'demoninfo' && (
        <>
          <dt className="text-fg-muted">Bluffs</dt>
          <dd>{bluffNames || 'not picked yet (see Demon bluffs)'}</dd>
          {bluffRoles.length > 0 && (
            <dd className="col-span-2 mt-1">
              <button type="button" onClick={() => setShowingBluffs(true)} className={`${buttonClasses} text-sm`}>
                Show the Demon their bluffs
              </button>
            </dd>
          )}
        </>
      )}
      {showingBluffs && (
        <TokenReveal
          title="These characters are not in play"
          roles={bluffRoles.map((role) => ({ role, alignment: 'good' as const }))}
          onClose={() => setShowingBluffs(false)}
        />
      )}
    </dl>
  )
}

/**
 * What happened in this step, for the report and the dawn deaths: who the character
 * picked, a note (the answer you gave), the true answer, and saves for the Nurse/Witch.
 */
function StepChoices({ step, script, night }: { step: TonightStep; script: Script; night: number }) {
  const players = useGameStore((s) => s.players)
  const nightLog = useGameStore((s) => s.nightLog)
  const action = nightLog.find((a) => a.night === night && a.stepId === step.id)
  const setNightTargets = useGameStore((s) => s.setNightTargets)
  const setNightNote = useGameStore((s) => s.setNightNote)
  const setNightShown = useGameStore((s) => s.setNightShown)
  const toggleSave = useGameStore((s) => s.toggleSave)
  // Hosting: a reveal can go to the player's own device.
  const seatedIds = Object.values(useHostStore((s) => s.seats))
  const sendReveal = useHostStore((s) => s.sendReveal)
  const swapCharacters = useGameStore((s) => s.swapCharacters)
  const setPlayerRole = useGameStore((s) => s.setPlayerRole)
  const keepOrLoseGained = useGameStore((s) => s.keepOrLoseGained)
  const gainChosenAbility = useGameStore((s) => s.gainChosenAbility)
  const [chosenRole, setChosenRole] = useState('')
  const { executedToday, victims } = useNightContext(script, night)
  const redHerringId = useGameStore((s) => s.redHerringId)
  const [reveal, setReveal] = useState<Reveal | null>(null)
  // Which box each pick is in, so filling "player 2" first doesn't move it into box 1.
  const [slotIds, setSlotIds] = useState<string[]>([])
  const [showGrimoire, setShowGrimoire] = useState(false)
  const role = script.roles.find((r) => r.id === step.roleId)
  if (!role) return null

  // Only characters that pick players get pickers (characters that only learn something just get the note).
  // The Lunatic picks as many players as the Demon they think they are.
  const lunaticAs = role.nightInfo === 'lunatic' ? script.roles.find((r) => r.id === players.find((p) => step.holders.some((h) => h.playerId === p.id))?.shownRoleId) : undefined
  const slots = role.nightInfo === 'lunatic' ? Math.max(1, lunaticAs?.nightTargets ?? 1) : (role.nightTargets ?? 0)
  const targets = action?.targetIds ?? []
  const base = `night-${night}-${step.id}`
  const name = (id: string) => displayName(players, id)
  const holder = players.find((p) => step.holders.some((h) => h.playerId === p.id && !h.dead))
  const impaired = step.holders.some((h) => h.shown) || (holder !== undefined && isImpaired(holder, role.id, { script, players }))
  const hint = stepHint(script, players, role, holder, { log: nightLog, night, executedToday, redHerringId })
  // Poisoned by where they sit (no token needed): next to a Demon whose poison spreads to its neighbours.
  const byDashii = holder !== undefined && noDashiiPoisoned(script, players).has(holder.id)
  // A Demon that makes info false: a Townsfolk's information is false, poisoned or not (their ability still works).
  const vortox = role.teamId === 'townsfolk' && (!!hint || role.nightInfo === 'shows-pair') && vortoxInPlay(script, players)
  const falseInfo = impaired || vortox
  const killsUsed = role.killLimit !== undefined && usedBefore(nightLog, role.id, night, 'kills') >= role.killLimit
  const noKillYet = role.kills && night < (role.killsFrom ?? 1)
  // "Not yourself" characters don't get their own seat in the list.
  const choosable = players.filter((p) => !(role.notSelf && step.holders.some((h) => h.playerId === p.id)))
    .filter((p) => !(role.notTravellers && script.roles.find((r) => r.id === p.roleId)?.teamId === 'travellers'))
  const savesUsed = role.saves && usedBefore(nightLog, role.id, night, 'saves') >= (role.saveLimit ?? Infinity)

  // The boxes as shown: our own positions while they still match what's saved, otherwise
  // (after "Suggest", a reload…) the saved picks in order.
  const saved = targets.join('|')
  const shown = slotIds.filter(Boolean).join('|') === saved ? slotIds : targets
  const boxes = Array.from({ length: slots }, (_, i) => shown[i] ?? '')

  /** Show a false answer, and note it (unless a note is already written). */
  function giveFalse(r: Reveal, what: string) {
    setReveal(r)
    if (!action?.note) setNightNote(step.id, `Told them false info: ${what}`)
  }

  /** Pair-info characters: a token and two players, neither of whom has it. */
  function falsePair() {
    const pick = suggestFalsePair(script, players, role!, step.holders.map((h) => h.playerId))
    if (!pick) return
    setSlotIds(pick.targetIds)
    setNightTargets(step.id, pick.targetIds)
    setNightShown(step.id, pick.shownRoleId)
    const shownName = script.roles.find((r) => r.id === pick.shownRoleId)?.name
    if (!action?.note) setNightNote(step.id, `Told them false info: the ${shownName}, ${pick.targetIds.map(name).join(' or ')}`)
  }

  function setSlot(i: number, playerId: string) {
    const next = [...boxes]
    next[i] = playerId
    setSlotIds(next)
    setNightTargets(step.id, next.filter(Boolean))
  }

  // A character with once-a-game potions (the Witch, the Nurse): where each stands tonight.
  const limited = role.saveLimit !== undefined || role.killLimit !== undefined
  const saveName = role.id === 'witch' ? 'Healing potion' : (role.usedLabels?.save?.replace(' used', '') ?? 'Save')
  const killName = role.id === 'witch' ? 'Poison' : (role.usedLabels?.kill?.replace(' used', '') ?? 'Kill')
  const usedOn = (kind: 'saves' | 'kills') =>
    nightLog.find((a) => a.stepId === role.id && a.night < night && (kind === 'saves' ? (a.savedIds?.length ?? 0) > 0 : a.targetIds.length > 0))?.night

  return (
    <div className="space-y-2 rounded-lg bg-sunken p-2">
      {limited && (savesUsed || killsUsed) && (
        <div role="note" className="space-y-1 rounded-md border border-accent p-2 text-sm">
          <p className="font-bold text-accent">
            ⚠{' '}
            {[
              role.saveLimit !== undefined && (savesUsed ? `${saveName} used${usedOn('saves') ? ` on night ${usedOn('saves')}` : ''}` : `${saveName} still unused`),
              role.killLimit !== undefined && (killsUsed ? `${killName} used${usedOn('kills') ? ` on night ${usedOn('kills')}` : ''}` : `${killName} still unused`),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <p className="text-fg-muted">
            Say the lines exactly as usual, so nobody can tell. If they try a used one, give your silent "it's gone" sign and carry on.
          </p>
        </div>
      )}
      {role.teamId === 'demons' && <LunaticForDemon script={script} night={night} />}
      {role.madness === 'pick' && !role.pickLabels && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label htmlFor={`${base}-mad`}>Their pick must be mad about being:</label>
          <select id={`${base}-mad`} value={action?.shownRoleId ?? ''} onChange={(e) => setNightShown(step.id, e.target.value || null)} className={fieldClasses}>
            <option value="">(choose the character)</option>
            {script.roles.filter((r) => r.teamId !== 'travellers').map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </div>
      )}
      {role.gainsChosenCharacter && holder && (() => {
        const gained = holder.tokens.find((t) => t.label === 'Gained ability')
        if (gained) {
          return <p className="text-sm">Has the <strong>{script.roles.find((r) => r.id === gained.roleId)?.name}</strong> ability (wakes in its step).</p>
        }
        if (holder.tokens.some((t) => t.label === 'Ability used')) return null
        const goodTeams = new Set(script.teams.filter((t) => t.alignment === 'good').map((t) => t.id))
        const choices = script.roles.filter((r) => r.id !== role.id && r.teamId !== 'travellers' && (role.gainsChosenCharacter === 'any' || goodTeams.has(r.teamId)))
        const inPlay = players.find((p) => p.roleId === chosenRole && p.id !== holder.id)
        return (
          <div className="space-y-1 rounded-md border border-line p-2 text-sm">
            <label htmlFor={`${base}-gain`}>They shake their head, or point at a character on their sheet:</label>
            <div className="flex flex-wrap items-center gap-2">
              <select id={`${base}-gain`} value={chosenRole} onChange={(e) => setChosenRole(e.target.value)} className={fieldClasses}>
                <option value="">No choice tonight</option>
                {choices.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
              <button type="button" disabled={!chosenRole} onClick={() => gainChosenAbility(holder.id, chosenRole)} className={`${buttonClasses} text-sm`}>
                Gain this ability
              </button>
            </div>
            {inPlay && <p className="text-accent">The {script.roles.find((r) => r.id === chosenRole)?.name} is in play ({name(inPlay.id)}): they become drunk.</p>}
          </div>
        )
      })()}
      {role.mightLose && holder && (() => {
        const gained = holder.tokens.find((t) => t.label === 'Gained ability')
        const name = script.roles.find((r) => r.id === gained?.roleId)?.name
        if (!gained) return null
        return (
          <div className="space-y-1 rounded-md border border-line p-2 text-sm">
            <p>They have the <strong>{name}</strong> ability. Do they keep it tonight?</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => keepOrLoseGained(holder.id, true)} className={`${buttonClasses} text-sm`}>Keep it</button>
              <button type="button" onClick={() => keepOrLoseGained(holder.id, false)} className={`${buttonClasses} text-sm`}>Lose it</button>
            </div>
          </div>
        )
      })()}
      {impaired && role.targetToken && pickHasNoEffect(role.targetToken.label) && (
        <p className="text-sm text-fg-muted">Drunk or poisoned: their pick has no effect, so no {role.targetToken.label} token goes on it.</p>
      )}
      <p className={sectionLabelClasses}>What happened</p>

      {noKillYet ? (
        <p className="text-sm text-fg-muted">
          {isWerewolfStyle(script) ? "No kill tonight: the first night's victim is the moderator." : 'No kill on the first night: they only get their information.'}
        </p>
      ) : killsUsed && targets.length === 0 ? (
        <p className="text-sm text-fg-muted">
          Their {role.name === 'Witch' ? 'death potion' : 'kill'} is already used. Ask the same question anyway, so nobody can tell. If they
          point at someone, give your silent "it's gone" sign: nobody dies.
        </p>
      ) : (
        slots > 0 && (
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: slots }, (_, i) => (
              <div key={i}>
                <label htmlFor={`${base}-t${i}`} className="sr-only">
                  {role.name} chose{slots > 1 ? ` (player ${i + 1})` : ''}
                </label>
                <select
                  id={`${base}-t${i}`}
                  value={boxes[i]}
                  onChange={(e) => setSlot(i, e.target.value)}
                  className={`${fieldClasses} min-h-9 text-sm`}
                >
                  <option value="">{role.kills ? 'Kill…' : slots > 1 ? `Chose player ${i + 1}…` : 'Chose…'}</option>
                  {/* Two different players: someone picked in another box isn't offered again. */}
                  {choosable
                    .filter((p) => !boxes.some((b, j) => j !== i && b === p.id))
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {name(p.id)} (seat {players.indexOf(p) + 1}){p.dead ? ' ☠' : ''}
                      </option>
                    ))}
                </select>
              </div>
            ))}
          </div>
        )
      )}

      {role.nightInfo === 'any-demon' && <RedHerringPicker script={script} compact />}

      {role.nightInfo === 'shows-pair' && (
        <PairInfo step={step} role={role} script={script} night={night} onShow={setReveal} impaired={falseInfo} />
      )}

      {/* Killers: who dies at dawn, or why they survive. */}
      {role.kills &&
        victims
          .filter((v) => v.killerId === role.id)
          .map((v) => (
            <p key={v.playerId} className={`text-sm font-bold ${v.survives ? 'text-team-good' : 'text-team-evil'}`}>
              {v.survives ? `🛡 ${name(v.playerId)} survives: ${v.survives}.` : `☠ ${name(v.playerId)} dies at dawn.`}
            </p>
          ))}
      {role.kills && <KillExtras role={role} script={script} night={night} targets={targets} />}

      {/* A token that goes on whoever they pick, and the Butler's "keep the same Master". */}
      {role.targetToken && <TokenNote role={role} stepId={step.id} targets={targets} />}

      {/* Savers: tonight's victims, with a save button (once per game for the Nurse). */}
      {role.saves && (
        <div className="space-y-1">
          {victims.length === 0 ? (
            <p className="text-sm text-fg-muted">Nobody has been attacked yet tonight.</p>
          ) : (
            victims.map((v) => {
              const saved = action?.savedIds?.includes(v.playerId) ?? false
              return (
                <button
                  key={v.playerId}
                  type="button"
                  aria-pressed={saved}
                  disabled={!saved && (savesUsed || v.survives !== null)}
                  onClick={() => toggleSave(role.id, v.playerId)}
                  className={`mr-2 min-h-9 rounded-lg border px-3 text-sm font-bold disabled:opacity-50 ${
                    saved ? 'border-team-good bg-team-good text-sunken' : 'border-line bg-raised hover:bg-token'
                  }`}
                >
                  {saved ? `✓ Saved ${name(v.playerId)}` : `Save ${name(v.playerId)}`}
                </button>
              )
            })
          )}
          {savesUsed && !action?.savedIds?.length && (
            <p className="text-sm text-fg-muted">
              Their save is already used. Ask the same question anyway, so nobody can tell. If they give a thumbs-up, give your silent "it's
              gone" sign and carry on.
            </p>
          )}
        </div>
      )}

      {/* Characters who see the grimoire (those whose ability allows it): show it, plain and clear. */}
      {seesGrimoire(role) && (
        <button type="button" onClick={() => setShowGrimoire(true)} className={`${buttonClasses} text-sm`}>
          <Search className={iconClasses} aria-hidden="true" /> Show them the Grimoire
        </button>
      )}
      {showGrimoire && <GrimoireView script={script} onClose={() => setShowGrimoire(false)} />}

      {/* The true answer, and showing it (a character's token, or any answer on screen). */}
      {hint && (
        <div className="space-y-1 rounded-md border border-line p-2 text-sm">
          <p>
            <span className="text-fg-muted">True answer: </span>
            <strong>{hint.text}</strong>
          </p>
          {!falseInfo && (
            <div className="flex flex-wrap gap-2">
              {hint.reveal && (
                <button type="button" onClick={() => setReveal(hint.reveal!)} className={`${buttonClasses} text-sm`}>
                  Show to player: the {hint.reveal.role.name}
                </button>
              )}
              {hint.secondReveal && (
                <button type="button" onClick={() => setReveal(hint.secondReveal!)} className={`${buttonClasses} text-sm`}>
                  Then show {hint.secondReveal.to}: the {hint.secondReveal.role.name}
                </button>
              )}
              {hint.becomes && (
                <button type="button" onClick={() => setPlayerRole(hint.becomes!.playerId, hint.becomes!.roleId)} className={`${buttonClasses} text-sm`}>
                  Make them the {script.roles.find((r) => r.id === hint.becomes!.roleId)?.name}
                </button>
              )}
              {hint.swap && (
                <button type="button" onClick={() => swapCharacters(hint.swap!.charmerId, hint.swap!.demonId)} className={`${buttonClasses} text-sm`}>
                  Swap them in the grimoire
                </button>
              )}
              {hint.answer && (
                <button
                  type="button"
                  onClick={() => setReveal({ title: `${role.name}: your information`, detail: hint.answer })}
                  className={`${buttonClasses} text-sm`}
                >
                  Show answer to player: {hint.answer}
                </button>
              )}
            </div>
          )}
          {!falseInfo && hint.shows && hint.shows.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {hint.shows.map((x) => (
                <button key={x.label} type="button" onClick={() => setReveal({ title: x.title, roles: x.roles, detail: x.detail })} className={`${buttonClasses} text-sm`}>
                  Show: {x.label}
                </button>
              ))}
            </div>
          )}
          <RegistrationWarning script={script} players={players} ids={[...targets, ...(hint.text ? step.holders.map((h) => h.playerId) : [])]} />
        </div>
      )}

      {/* Drunk or poisoned: help give them wrong information. */}
      {falseInfo && (
        <div className="space-y-2 rounded-md border-2 border-accent p-2 text-sm" aria-label="Give false information">
          <p className="font-bold text-accent">🍺 Give false information</p>
          <p>
            {vortox
              ? `The ${roleNamed(script, 'vortox')} is alive: every Townsfolk's information must be false (even if drunk or poisoned).`
              : step.holders.some((h) => h.shown)
                ? `This is the Drunk: they only think they are the ${role.name}, so their information is wrong.`
                : byDashii
                  ? `The ${role.name} is poisoned by the ${roleNamed(script, 'nodashii')} (one of its two nearest Townsfolk): their ability doesn't work, so you may tell them something wrong.`
                  : `The ${role.name} is poisoned or drunk tonight: their ability doesn't work, so tell them something wrong.`}
            {hint?.falseText && (
              <>
                {' '}Suggestion: <strong>{hint.falseText}</strong>
              </>
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            {hint?.falseAnswer && (
              <button
                type="button"
                onClick={() => giveFalse({ title: `${role.name}: your information`, detail: hint.falseAnswer }, hint.falseAnswer!)}
                className={`${buttonClasses} text-sm`}
              >
                Show false answer: {hint.falseAnswer}
              </button>
            )}
            {hint?.falseReveal && (
              <button type="button" onClick={() => giveFalse(hint.falseReveal!, `the ${hint.falseReveal!.role.name}`)} className={`${buttonClasses} text-sm`}>
                Show false: the {hint.falseReveal.role.name}
              </button>
            )}
            {hint?.falseShows?.map((x) => (
              <button key={x.label} type="button" onClick={() => giveFalse({ title: x.title, roles: x.roles, detail: x.detail }, x.label)} className={`${buttonClasses} text-sm`}>
                Show false: {x.label}
              </button>
            ))}
            {role.nightInfo === 'shows-pair' && (
              <button type="button" onClick={falsePair} className={`${buttonClasses} text-sm`}>
                <Sparkles className={iconClasses} aria-hidden="true" /> Suggest a false pair
              </button>
            )}
          </div>
          <ShowAnyToken script={script} label="Or show any token…" />
        </div>
      )}

      <label htmlFor={`${base}-note`} className="sr-only">Note for {role.name}</label>
      <input
        id={`${base}-note`}
        value={action?.note ?? ''}
        onChange={(e) => setNightNote(step.id, e.target.value)}
        placeholder="Note, e.g. the answer you gave"
        className={`${fieldClasses} min-h-9 w-full text-sm`}
      />

      {reveal && (
        <TokenReveal
          title={reveal.title}
          roles={revealRoles(script, reveal)}
          detail={reveal.detail}
          onClose={() => setReveal(null)}
          {...(holder && seatedIds.includes(holder.id) && {
            sendLabel: `Send to ${name(holder.id)}'s phone`,
            onSend: () => sendReveal(holder.id, {
              title: reveal.title,
              characters: revealRoles(script, reveal).map((r) => ({ name: r.role.name, side: r.alignment ?? 'other', ...(r.role.image && { image: r.role.image }) })),
              ...(reveal.detail && { detail: reveal.detail }),
            }),
          })}
        />
      )}
    </div>
  )
}

interface Reveal {
  title: string
  roles?: Role[] // several tokens at once (bluffs, the Outsiders in play…)
  role?: Role
  extra?: Role // a second token (the Dreamer's good & evil pair, two bluffs…)
  detail?: string
}

const revealRoles = (script: Script, r: Reveal) =>
  [...(r.roles ?? []), r.role, r.extra]
    .filter((x): x is Role => !!x)
    .map((role) => ({ role, alignment: script.teams.find((t) => t.id === role.teamId)?.alignment ?? null }))

/**
 * Pair-info characters: pick the token and the two players (or let the
 * app suggest a true pair), see if it's true, and show it full screen.
 */
function PairInfo({ step, role, script, night, onShow, impaired }: { step: TonightStep; role: Role; script: Script; night: number; onShow: (r: Reveal) => void; impaired: boolean }) {
  const players = useGameStore((s) => s.players)
  const action = useGameStore((s) => s.nightLog.find((a) => a.night === night && a.stepId === step.id))
  const setNightTargets = useGameStore((s) => s.setNightTargets)
  const setNightShown = useGameStore((s) => s.setNightShown)
  const holderIds = step.holders.map((h) => h.playerId)
  const targets = action?.targetIds ?? []
  const check = checkPair(script, players, role, holderIds, targets, action?.shownRoleId)
  const team = script.teams.find((t) => t.id === role.pairTeam)
  // In-play characters first: they are the ones normally shown.
  const inPlay = (r: Role) => check.candidates.some((p) => p.roleId === r.id)
  const teamRoles = script.roles.filter((r) => r.teamId === role.pairTeam).sort((a, b) => Number(inPlay(b)) - Number(inPlay(a)))
  const shown = script.roles.find((r) => r.id === action?.shownRoleId)
  const name = (id: string) => `${displayName(players, id)} (seat ${players.findIndex((p) => p.id === id) + 1})`

  function suggest() {
    const pick = suggestPair(script, players, role, holderIds)
    if (!pick) return
    setNightTargets(step.id, pick.targetIds)
    setNightShown(step.id, pick.shownRoleId)
  }

  if (check.none) {
    return (
      <div className="space-y-1 rounded-md border border-line p-2 text-sm">
        <p>
          <strong>No {team?.label ?? 'such characters'} are in play.</strong>{' '}
          <span className="text-fg-muted">Show them zero (unless they're drunk or poisoned).</span>
        </p>
        <button type="button" onClick={() => onShow({ title: `The ${role.name} learns`, detail: `No ${team?.label ?? ''} are in play.` })} className={`${buttonClasses} text-sm`}>
          Show to player: none in play
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-2 rounded-md border border-line p-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`pair-${night}-${step.id}`} className="font-bold">Token to show</label>
        <select
          id={`pair-${night}-${step.id}`}
          value={action?.shownRoleId ?? ''}
          onChange={(e) => setNightShown(step.id, e.target.value || null)}
          className={`${fieldClasses} min-h-9`}
        >
          <option value="">Choose…</option>
          {teamRoles.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
              {check.candidates.some((p) => p.roleId === r.id) ? ' (in play)' : ''}
            </option>
          ))}
        </select>
        <button type="button" onClick={suggest} className={`${buttonClasses} text-sm`}>
          <Sparkles className={iconClasses} aria-hidden="true" /> Suggest a true pair
        </button>
      </div>
      <p className="text-fg-muted">
        In play: {check.candidates.map((p) => `${displayName(players, p.id)} (${script.roles.find((r) => r.id === p.roleId)?.name})`).join(', ')}.
        Point at the two players chosen above.
      </p>
      {check.correct !== null && (
        <p className={check.correct === !impaired ? 'text-team-good' : 'text-accent'}>
          {impaired
            ? check.correct
              ? `⚠ This is TRUE: one of them is the ${shown?.name}. They are drunk or poisoned, so give false info instead.`
              : `✓ False information, as planned: neither is the ${shown?.name}.`
            : check.correct
              ? `✓ True: one of them is the ${shown?.name}.`
              : `⚠ False: neither is the ${shown?.name}. Only do this if the ${role.name} is drunk or poisoned.`}
        </p>
      )}
      {shown && targets.length === 2 && (
        <button
          type="button"
          onClick={() => onShow({ title: 'One of these two players is the', role: shown, detail: `${name(targets[0])} or ${name(targets[1])}` })}
          className={`${buttonClasses} text-sm`}
        >
          Show to player: the {shown.name}, {displayName(players, targets[0])} or {displayName(players, targets[1])}
        </button>
      )}
    </div>
  )
}

/** Show any token full screen: "You are…", "This player is…", or a token with players. */
function ShowAnyToken({ script, label = 'Show a token…' }: { script: Script; label?: string }) {
  const players = useGameStore((s) => s.players)
  const [roleId, setRoleId] = useState('')
  const [roleId2, setRoleId2] = useState('')
  const [title, setTitle] = useState('You are')
  const [who, setWho] = useState('')
  const [reveal, setReveal] = useState<Reveal | null>(null)
  const role = script.roles.find((r) => r.id === roleId)
  const role2 = script.roles.find((r) => r.id === roleId2)
  // The info tokens (storyteller scripts) or the moderator's words (Werewolf).
  const werewolf = isWerewolfStyle(script)
  const words = teamWords(script)
  const titles = werewolf
    ? [
        'You are',
        'This player is',
        evilTeamId(script) === 'werewolves' ? 'These are the other Werewolves' : `These are ${words.evilMany}`,
        "Tonight's victim is",
        `Thumbs up: ${words.evilA}`,
        `Thumbs down: not ${words.evilA}`,
        'Use your potion?',
      ]
    : [
    'You are',
    'This player is',
    'This is the Demon',
    'These are your Minions',
    'These characters are not in play',
    'This character selected you',
    'You are good',
    'You are evil',
    'Did you vote today?',
    'Did you nominate today?',
    'Use your ability?',
  ]

  return (
    <details className="rounded-lg border border-line p-2 text-sm">
      <summary className="cursor-pointer font-bold">{label}</summary>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label className="space-y-1">
          <span className="block text-fg-muted">Words</span>
          <select value={title} onChange={(e) => setTitle(e.target.value)} className={`${fieldClasses} min-h-9`}>
            {titles.map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>
        <label className="space-y-1">
          <span className="block text-fg-muted">Token</span>
          <select value={roleId} onChange={(e) => setRoleId(e.target.value)} className={`${fieldClasses} min-h-9`}>
            <option value="">None</option>
            {script.teams.map((t) => (
              <optgroup key={t.id} label={t.label}>
                {script.roles.filter((r) => r.teamId === t.id).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="block text-fg-muted">2nd token (optional)</span>
          <select value={roleId2} onChange={(e) => setRoleId2(e.target.value)} className={`${fieldClasses} min-h-9`}>
            <option value="">None</option>
            {script.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
        <label className="space-y-1">
          <span className="block text-fg-muted">Point at (optional)</span>
          <select value={who} onChange={(e) => setWho(e.target.value)} className={`${fieldClasses} min-h-9`}>
            <option value="">Nobody</option>
            {players.map((p, i) => <option key={p.id} value={p.id}>{displayName(players, p.id)} (seat {i + 1})</option>)}
          </select>
        </label>
        <button
          type="button"
          disabled={!role && !role2 && !who && !/good|evil|thumbs|\?/i.test(title)}
          onClick={() =>
            setReveal({
              title,
              role,
              extra: role2,
              detail: who ? `${displayName(players, who)} (seat ${players.findIndex((p) => p.id === who) + 1})` : undefined,
            })
          }
          className={`${buttonClasses} text-sm`}
        >
          Show
        </button>
      </div>
      {reveal && (
        <TokenReveal
          title={reveal.title}
          roles={revealRoles(script, reveal)}
          detail={reveal.detail}
          onClose={() => setReveal(null)}
        />
      )}
    </details>
  )
}

/** Tonight's storyteller script, in wake order, with a checklist. */
export function NightPanel({ script, night }: { script: Script; night: number }) {
  const players = useGameStore((s) => s.players)
  const [done, setDone] = useState<Set<string>>(() => new Set())
  const { executedToday, diedToday, killedAt } = useNightContext(script, night)
  const steps = tonightSteps(script, players, night, { executedToday, diedToday, killedAt })
  const active = steps.filter((s) => !s.skip)
  const nextId = active.find((s) => !done.has(s.id))?.id

  function toggle(id: string) {
    setDone((now) => {
      const copy = new Set(now)
      if (copy.has(id)) copy.delete(id)
      else copy.add(id)
      return copy
    })
  }

  return (
    <section aria-labelledby="night-title" className={cardClasses}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="night-title" className="text-lg font-bold">
          <Moon className={`${iconClasses} text-team-good`} aria-hidden="true" />{' '}
          {night === 1 ? 'First night' : `Night ${night}`} script
        </h2>
        <span className="text-sm text-fg-muted">
          {active.filter((s) => done.has(s.id)).length} of {active.length} done
        </span>
      </div>

      <ShowAnyToken script={script} />
      {night === 1 && isClocktower(script) && <BeforeFirstNight script={script} />}

      {!hasNightOrder(script) && (
        <p className="text-sm text-fg-muted">
          This script has no night order, so only the fixed steps are shown. Add <code>firstNight</code> and{' '}
          <code>otherNight</code> numbers to its JSON to fill it in.
        </p>
      )}

      <ol className="space-y-2">
        {steps.map((step) => {
          const isDone = done.has(step.id)
          const isNext = step.id === nextId
          const role = script.roles.find((r) => r.id === step.roleId)
          const team = script.teams.find((t) => t.id === role?.teamId)
          if (step.skip) {
            return (
              <li key={step.id} className="flex items-center gap-3 rounded-lg border border-dashed border-line px-3 py-2 text-sm text-fg-muted">
                {role && <TokenArt role={role} alignment={team?.alignment} showName={false} className="h-7 w-7 shrink-0 opacity-60" />}
                <span>
                  <span className="line-through">{step.name}</span> · skip: {step.skip}
                </span>
              </li>
            )
          }
          return (
            <li
              key={step.id}
              aria-current={isNext ? 'step' : undefined}
              className={`rounded-lg border p-3 ${
                isNext ? 'border-accent bg-raised' : 'border-line'
              } ${isDone ? 'opacity-60' : ''}`}
            >
              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={isDone}
                  onChange={() => toggle(step.id)}
                  aria-label={`${step.name} done`}
                  className="h-5 w-5 shrink-0 accent-accent"
                />
                {role ? (
                  <TokenArt role={role} alignment={team?.alignment} showName={false} className="h-9 w-9 shrink-0" />
                ) : (
                  <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center text-xl text-fg-muted">
                    {step.order >= 100 ? <Sun size={22} /> : <Moon size={22} />}
                  </span>
                )}
                <div className="min-w-0">
                  <p className={`font-bold ${isDone ? 'line-through' : ''}`}>{step.name}</p>
                  {step.callOnly && (
                    <p className="text-sm font-bold text-accent">
                      {step.callOnly}: call it anyway. Say the lines, wait a few seconds as if someone woke, then "close your eyes", so nobody can
                      tell who is in the game.
                    </p>
                  )}
                  {!step.callOnly && step.holders.length > 0 && (
                    <p className="text-sm text-fg-muted">
                      Wake:{' '}
                      {step.holders.map((h, i) => (
                        <span key={h.playerId}>
                          {i > 0 && ', '}
                          {displayName(players, h.playerId)} (seat {h.seat})
                          {h.dead && <strong className="text-team-evil"> ☠ dead</strong>}
                          {h.gained && <strong className="text-accent"> <Sparkles className={iconClasses} aria-hidden="true" /> gained this ability</strong>}
                          {h.shown && (
                            <strong className="text-accent"> 🍺 Drunk: wake them, but their info can be wrong</strong>
                          )}
                        </span>
                      ))}
                    </p>
                  )}
                </div>
              </div>
              {!isDone && (
                <div className="mt-2 space-y-2 pl-8">
                  {!step.callOnly && <InfoForStep step={step} script={script} players={players} />}
                  {step.order >= 100 && <DiedTonight night={night} script={script} />}
                  {step.id === 'minioninfo' && <MinionsLearn script={script} />}
                  {role && isClocktower(script) ? <StepLines name={role.name} night={night} lines={step.lines} script={script} /> : <ScriptLines lines={step.lines} script={script} />}
                  {!step.callOnly && <StepChoices step={step} script={script} night={night} />}
                </div>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

/** Minion info: characters every Minion learns are in play (a hidden Outsider). */
function MinionsLearn({ script }: { script: Script }) {
  const players = useGameStore((s) => s.players)
  const [open, setOpen] = useState<Role | null>(null)
  const known = script.roles.filter((r) => r.minionsLearn && players.some((p) => p.roleId === r.id))
  if (known.length === 0) return null
  return (
    <div role="note" className="space-y-1 rounded-md border border-accent p-2 text-sm">
      {known.map((r) => (
        <p key={r.id}>
          Also show each Minion the <strong>{r.name}</strong> token: they learn a {r.name} is in play (not who).{' '}
          <button type="button" onClick={() => setOpen(r)} className={`${buttonClasses} text-sm`}>Show: {r.name} token</button>
        </p>
      ))}
      {open && <TokenReveal title="In play" roles={[{ role: open, alignment: script.teams.find((t) => t.id === open.teamId)?.alignment ?? null }]} onClose={() => setOpen(null)} />}
    </div>
  )
}

/** In the real Demon's step: who the Lunatic is, and (after the first night) whom they chose. */
function LunaticForDemon({ script, night }: { script: Script; night: number }) {
  const players = useGameStore((s) => s.players)
  const nightLog = useGameStore((s) => s.nightLog)
  const [open, setOpen] = useState(false)
  const lunatics = script.roles.filter((r) => r.nightInfo === 'lunatic')
  const lunatic = players.find((p) => !p.dead && lunatics.some((r) => r.id === p.roleId))
  if (!lunatic) return null
  const role = lunatics.find((r) => r.id === lunatic.roleId)!
  const picks = nightLog.find((a) => a.night === night && a.stepId === role.id)?.targetIds ?? []
  const who = displayName(players, lunatic.id)
  const outsiders = script.teams.find((t) => t.id === role.teamId)?.alignment ?? null
  return (
    <div role="note" className="space-y-1 rounded-md border border-accent p-2 text-sm">
      <button type="button" onClick={() => setOpen(true)} className={`${buttonClasses} text-sm`}>Show: THIS PLAYER IS + the {role.name}</button>
      {open && <TokenReveal title="This player is" roles={[{ role, alignment: outsiders }]} onClose={() => setOpen(false)} />}
      {night === 1
        ? <>Show the Demon THIS PLAYER IS, the {role.name} token, then point to <strong>{who}</strong>.</>
        : <>Point at the {role.name} (<strong>{who}</strong>), show the {role.name} token, then point at the players they chose: <strong>{picks.length ? picks.map((id) => displayName(players, id)).join(', ') : 'nobody yet (do their step first)'}</strong>. Then the Demon acts as normal.</>}
    </div>
  )
}

/**
 * A character's steps tonight: the wiki's How to Run when this browser has it (the
 * grimoire's short version folded under it), otherwise the grimoire's own lines.
 */
function StepLines({ name, night, lines, script }: { name: string; night: number; lines: NightLine[]; script: Script }) {
  const guide = useWikiGuide(name)
  const tonight = nightLines(guide, night)
  const also = alsoLines(guide)
  return (
    <>
      {tonight.length > 0 ? (
        <div className="text-sm">
          <ol className="list-decimal space-y-1 pl-5">
            {tonight.map((line, i) => <li key={i}>{line}<LineShows text={line} script={script} /></li>)}
          </ol>
          <p className="mt-1 text-xs text-fg-muted">
            From {guide?.url ? <a href={guide.url} target="_blank" rel="noopener noreferrer" className="underline">{guide.source ?? 'the wiki'}</a> : (guide?.source ?? 'the wiki')}: How to Run.
          </p>
          {lines.length > 0 && (
            <details className="mt-1">
              <summary className="cursor-pointer text-fg-muted">Short version</summary>
              <div className="mt-1"><ScriptLines lines={lines} script={script} /></div>
            </details>
          )}
        </div>
      ) : (
        <ScriptLines lines={lines} script={script} />
      )}
      {guide?.examples && guide.examples.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-fg-muted">Examples ({guide.examples.length})</summary>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {guide.examples.map((line, i) => <li key={i}>{line}</li>)}
          </ul>
        </details>
      )}
      {also.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-fg-muted">Also: when something happens ({also.length})</summary>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {also.map((line, i) => (
              <li key={i}>
                {line.moment && <span className="font-bold">{MOMENT_TITLES[line.moment]}: </span>}
                {line.text}
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  )
}

/**
 * Before the first night: what the wiki says to prepare for the characters in play, and
 * the tokens that must already be on a player (the Grandmother's GRANDCHILD…).
 */
function BeforeFirstNight({ script }: { script: Script }) {
  const players = useGameStore((s) => s.players)
  useWikiGuide(undefined) // re-render when guides arrive
  const inPlay = script.roles.filter((r) => players.some((p) => p.roleId === r.id))
  const items = inPlay.flatMap((role) => {
    const guide = cachedGuide(role.name)
    const lines = setupLines(guide)
    if (!guide || lines.length === 0) return []
    const missing = guide.setupTokens.filter((t) => !players.some((p) => p.tokens.some((k) => k.label.toLowerCase() === t.toLowerCase())))
    return [{ role, lines, missing }]
  })
  const aids = script.aids ?? []
  if (items.length === 0 && aids.length === 0) return null
  return (
    <div className="space-y-2 rounded-lg border border-accent p-3 text-sm">
      <p className="font-bold">Before the first night</p>
      {aids.map((aid) => {
        const guide = cachedGuide(aid.name)
        const lines = guide ? [...guide.setup, ...guide.firstNight, ...guide.also] : []
        return (
          <div key={aid.id}>
            <p className="font-bold">{aid.name} <span className="text-xs uppercase text-fg-muted">({aid.kind}, in play)</span></p>
            {aid.ability && <p className="italic">{aid.ability}</p>}
            {lines.length > 0 && <ul className="list-disc space-y-1 pl-5">{lines.map((line, i) => <li key={i}>{line}</li>)}</ul>}
          </div>
        )
      })}
      {items.map(({ role, lines, missing }) => (
        <div key={role.id}>
          <p className="font-bold">{role.name}</p>
          <ul className="list-disc space-y-1 pl-5">
            {lines.map((line, i) => <li key={i}>{line}</li>)}
          </ul>
          {missing.length > 0 && (
            <p role="alert" className="mt-1 font-bold text-accent">
              ⚠ Not placed yet: {missing.join(', ')}. Put it on a player{role.targetToken ? ` in the ${role.name}'s step below` : ' with the seat\'s token menu'}.
            </p>
          )}
        </div>
      ))}
    </div>
  )
}

/** Read-aloud introduction, shown during setup if the script has one. */
/** At dawn: who dies tonight (applied when you start the day), to announce. */
function DiedTonight({ night, script }: { night: number; script: Script }) {
  const players = useGameStore((s) => s.players)
  const deaths = useGameStore((s) => s.deaths)
  const { victims } = useNightContext(script, night)
  const already = deaths
    .filter((d) => d.phase.kind === 'night' && d.phase.number === night)
    .map((d) => `${displayName(players, d.playerId)} (${d.cause})`)
  const dying = victims.filter((v) => !v.survives).map((v) => `${displayName(players, v.playerId)} (${v.cause})`)
  const all = [...already, ...dying]
  // Werewolf: the same last words to everyone who died (so a Hunter can act unnoticed).
  const dead = [...new Set([...deaths.filter((d) => d.phase.kind === 'night' && d.phase.number === night).map((d) => d.playerId), ...victims.filter((v) => !v.survives).map((v) => v.playerId)])]
  const sayToEach = isWerewolfStyle(script) && dead.length > 0
  return (
    <div className="rounded-lg bg-sunken p-2 text-sm">
      <p>
        <strong>Dies tonight: </strong>
        {all.length ? all.join(', ') : 'nobody'}
      </p>
      {dying.length > 0 && <p className="text-fg-muted">They are marked dead when you press "Start Day {night}".</p>}
      <GuideReminders script={script} moments={['dawn']} className="mt-2" />
      {sayToEach && (
        <div className="mt-2 space-y-1">
          <p className="font-bold">Then say to each of them, the same words whatever they were:</p>
          {dead.map((id) => (
            <p key={id} className="italic">"{lastWords(displayName(players, id))}"</p>
          ))}
          <p className="text-fg-muted">Wait a few seconds after each. If one points at someone (the Hunter), record it in the panel that appears.</p>
        </div>
      )}
    </div>
  )
}

/** A kill bouncing to someone else and a Demon passing itself on, for this killer tonight. */
function KillExtras({ role, script, night, targets }: { role: Role; script: Script; night: number; targets: string[] }) {
  const players = useGameStore((s) => s.players)
  const action = useGameStore((s) => s.nightLog.find((a) => a.night === night && a.stepId === role.id))
  const setBounce = useGameStore((s) => s.setBounce)
  const setPassTo = useGameStore((s) => s.setPassTo)
  const targetPlayers = targets.map((id) => players.find((p) => p.id === id)).filter((p): p is NonNullable<typeof p> => !!p)
  const deflector = targetPlayers.find((p) => {
    const r = script.roles.find((x) => x.id === p.roleId)
    return r?.deflects && !isImpaired(p, r.id, { script, players })
  })
  const selfTarget = role.passesOn && targetPlayers.find((p) => p.roleId === role.id)
  const minions = players.filter((p) => !p.dead && script.roles.find((r) => r.id === p.roleId)?.teamId === 'minions')
  if (!deflector && !selfTarget) return null
  return (
    <div className="space-y-2 rounded-md border border-accent/60 p-2 text-sm">
      {deflector && (
        <label className="block space-y-1">
          <span>
            <strong>{displayName(players, deflector.id)}</strong> is the {script.roles.find((r) => r.id === deflector.roleId)?.name}: another player
            might die instead.
          </span>
          <select
            value={action?.bounceTo ?? ''}
            onChange={(e) => setBounce(role.id, e.target.value || null)}
            className={`${fieldClasses} min-h-9 w-full`}
          >
            <option value="">No: they die</option>
            {players.filter((p) => !p.dead && p.id !== deflector.id).map((p) => (
              <option key={p.id} value={p.id}>{displayName(players, p.id)} dies instead</option>
            ))}
          </select>
        </label>
      )}
      {selfTarget && (
        <label className="block space-y-1">
          <span>
            The {role.name} chose themselves: they die, and a Minion becomes the {role.name}. Wake them and show YOU ARE and the {role.name}.
          </span>
          <select
            value={action?.passTo ?? ''}
            onChange={(e) => setPassTo(role.id, e.target.value || null)}
            className={`${fieldClasses} min-h-9 w-full`}
          >
            <option value="">Choose the new {role.name}…</option>
            {minions.map((p) => (
              <option key={p.id} value={p.id}>
                {displayName(players, p.id)} ({script.roles.find((r) => r.id === p.roleId)?.name})
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  )
}

/** Where this character's token is, and (for the Butler) keeping the same Master. */
function TokenNote({ role, stepId, targets }: { role: Role; stepId: string; targets: string[] }) {
  const players = useGameStore((s) => s.players)
  const setNightTargets = useGameStore((s) => s.setNightTargets)
  const { label, until } = role.targetToken!
  const current = players.filter((p) => p.tokens.some((t) => t.label === label && t.roleId === role.id))
  const lasts = until === 'dawn' ? 'until dawn' : until === 'dusk' ? 'until dusk tomorrow' : 'until they choose again'
  return (
    <p className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
      <span>
        "{label}" goes on who they choose ({lasts})
        {current.length > 0 && `: now on ${current.map((p) => displayName(players, p.id)).join(', ')}`}.
      </span>
      {until === 'replaced' && targets.length === 0 && current.length > 0 && (
        <button
          type="button"
          onClick={() => setNightTargets(stepId, current.map((p) => p.id))}
          className="rounded-md border border-line px-2 py-0.5 font-bold text-fg hover:bg-raised"
        >
          Keep {current.map((p) => displayName(players, p.id)).join(', ')}
        </button>
      )}
    </p>
  )
}

/** A Recluse or Spy is involved: remind the storyteller to decide how they register. */
function RegistrationWarning({ script, players, ids }: { script: Script; players: Player[]; ids: string[] }) {
  const involved = players.filter((p) => ids.includes(p.id) && script.roles.find((r) => r.id === p.roleId)?.registers)
  const roles = (p: Player) => script.roles.find((r) => r.id === p.roleId)
  if (involved.length === 0) return null
  return (
    <p className="text-xs text-accent">
      {involved.map((p) => (
        <span key={p.id}>
          ⚖ The {roles(p)?.name} ({displayName(players, p.id)}) is involved: they register as{' '}
          <strong>{p.registersAs ? (p.registersAs === 'good' ? 'good' : `a ${p.registersAs}`) : 'their real side'}</strong>. Change it in
          their seat panel.{' '}
        </span>
      ))}
    </p>
  )
}

/** A character's name on this script, by its id ("nodashii" → its name here). */
function roleNamed(script: Script, id: string): string {
  return script.roles.find((r) => normalizeCharacterId(r.id) === id)?.name ?? 'Demon'
}
