import { Moon, Settings } from 'lucide-react'
import { setupCounts, type SetupCounts } from '../../game/setup'
import { useGameStore } from '../../store/gameStore'
import type { Script } from '../../types'
import { createElement, useMemo } from 'react'
import { loadLibrary, scriptHealth } from '../../scripts/characterLibrary'
import { countValue } from '../../balance/count'
import type { Role } from '../../types'
import { ALIGNMENT_STYLE } from '../tokens/alignmentStyle'
import { roleIcon } from '../tokens/roleIcons'
import { iconClasses } from '../ui'

/** The current script, grouped by team, showing which seats hold each character. */
export function ScriptSheet({ script }: { script: Script }) {
  const players = useGameStore((s) => s.players)
  const setup = setupCounts(script, players.length)

  return (
    <section
      aria-labelledby="script-sheet-title"
      className="space-y-4 rounded-2xl border border-line bg-panel/70 p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="script-sheet-title" className="text-xl font-bold">{script.name}</h2>
        {setup && (
          <p className="text-sm text-fg-muted">
            Standard setup for {players.length} players:{' '}
            {setup.townsfolk} Townsfolk · {setup.outsiders} Outsiders · {setup.minions} Minions ·{' '}
            {setup.demons} Demon
          </p>
        )}
      </div>

      <ScriptCheck script={script} />

      {script.aids && script.aids.length > 0 && (
        <div className="rounded-xl border-2 border-line bg-panel p-3">
          <h3 className="font-bold">Storyteller aids: Fabled & Loric</h3>
          <p className="text-sm text-fg-muted">Not characters anyone plays: they change how the game runs.</p>
          <ul className="mt-2 space-y-2">
            {script.aids.map((aid) => (
              <li key={aid.id}>
                <strong>{aid.name}</strong> <span className="text-xs uppercase text-fg-muted">{aid.kind}</span>
                {aid.ability && <p className="text-sm">{aid.ability}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(14rem,1fr))]">
        {script.teams.map((team) => {
          const look = ALIGNMENT_STYLE[team.alignment]
          const roles = script.roles.filter((r) => r.teamId === team.id)
          const inPlay = players.filter((p) => roles.some((r) => r.id === p.roleId)).length
          const target = setup?.[team.id as keyof SetupCounts]

          return (
            <div key={team.id} className={`rounded-xl border-2 ${look.border} bg-panel p-3`}>
              <h3 className={`flex items-baseline justify-between gap-2 font-bold ${look.text}`}>
                <span>
                  <span aria-hidden="true">{look.symbol} </span>
                  {team.label}
                </span>
                <span className="text-sm font-normal text-fg-muted">
                  {inPlay}
                  {target !== undefined && ` of ${target}`} in play
                </span>
              </h3>

              <ul className="mt-2 space-y-2">
                {roles.map((role) => {
                  const holders = players
                    .map((p, i) => ({ ...p, seat: i + 1 }))
                    .filter((p) => p.roleId === role.id)
                  return (
                    <li
                      key={role.id}
                      className={holders.length ? '' : 'text-fg-muted'}
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                        <span className={`flex items-center gap-1.5 ${holders.length ? 'font-bold' : ''}`}>
                          {createElement(roleIcon(role), {
                            className: `h-4 w-4 shrink-0 ${look.text}`,
                            'aria-hidden': true,
                            strokeWidth: 1.75,
                          })}
                          {role.name}
                        </span>
                        {holders.length > 0 && (
                          <span className="text-sm">
                            {holders
                              .map((p) => `${p.name ? `${p.name} (seat ${p.seat})` : `Seat ${p.seat}`}${p.dead ? ' ☠' : ''}`)
                              .join(', ')}
                          </span>
                        )}
                      </div>
                      {role.ability && <p className="text-sm text-fg-muted">{role.ability}</p>}
                      <CountChip script={script} role={role} />
                      {role.readFromAbility && <ReadRules role={role} />}
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}
      </div>
      <p className="border-t border-line pt-3 text-sm text-fg-muted">
        <strong className="text-fg">Count values</strong> work like card counting in blackjack: +1 helps good, 0 is
        neutral, −1 helps evil. A setup's count is their sum; above the fair count, good is favoured. Tap a value to
        change it for this script.
      </p>
      <NightOrder script={script} />
    </section>
  )
}

/** Who wakes when, for the whole script (not just characters in play). */
function NightOrder({ script }: { script: Script }) {
  const order = (first: boolean) =>
    [...(script.nightSteps ?? []), ...script.roles]
      .map((x) => ({ name: x.name, n: first ? x.firstNight : x.otherNight }))
      .filter((x): x is { name: string; n: number } => x.n !== undefined)
      .sort((a, b) => a.n - b.n)
  const lists = [
    { title: 'First night', items: order(true) },
    { title: 'Other nights', items: order(false) },
  ]
  if (lists.every((l) => l.items.length === 0)) return null

  return (
    <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
      {lists.map((l) => (
        <div key={l.title}>
          <h3 className="font-bold">
            <Moon className={`${iconClasses} text-team-good`} aria-hidden="true" />{' '}
            {l.title}
          </h3>
          <ol className="mt-1 list-decimal space-y-0.5 pl-6 text-sm">
            {l.items.map((x) => (
              <li key={x.name}>{x.name}</li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  )
}

/** A character's count value (+1 / 0 / −1), why, and a tap to change it. */
function CountChip({ script, role }: { script: Script; role: Role }) {
  const overrides = useGameStore((s) => s.labelOverrides)
  const setLabelOverride = useGameStore((s) => s.setLabelOverride)
  const value = countValue(role, script, overrides)
  const text = value.label > 0 ? '+1' : value.label < 0 ? '−1' : '0'
  const next = (value.label === 1 ? 0 : value.label === 0 ? -1 : 1) as 1 | 0 | -1
  const colour = value.label > 0 ? 'border-team-good text-team-good' : value.label < 0 ? 'border-team-evil text-team-evil' : 'border-line text-fg-muted'
  return (
    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-fg-muted">
      <button
        type="button"
        onClick={() => setLabelOverride(script.id, role.id, next)}
        aria-label={`Count value of the ${role.name}: ${text}. Tap to change.`}
        className={`min-w-8 rounded-full border px-1.5 font-bold ${colour} hover:bg-raised`}
      >
        {text}
      </button>
      <span>
        {value.reason}
        {value.source !== 'you' && <span className="opacity-70"> ({value.source})</span>}
      </span>
      {value.source === 'you' && (
        <button
          type="button"
          onClick={() => setLabelOverride(script.id, role.id, null)}
          aria-label={`Reset the ${role.name}'s count value`}
          className="rounded px-1 hover:bg-raised"
        >
          ↺
        </button>
      )}
    </p>
  )
}

/** What the app read from a new character's ability, so the storyteller can check it. */
function ReadRules({ role }: { role: Role }) {
  const parts = [
    role.firstNight !== undefined && role.otherNight !== undefined
      ? 'wakes every night'
      : role.firstNight !== undefined
        ? 'wakes on the first night'
        : role.otherNight !== undefined
          ? 'wakes each night except the first'
          : "doesn't wake",
    role.nightTargets ? `picks ${role.nightTargets} player${role.nightTargets > 1 ? 's' : ''}` : '',
    role.kills ? 'kills' : '',
    role.protects ? 'protects' : '',
    role.oncePerGame ? 'once per game' : '',
    role.targetToken ? `"${role.targetToken.label}" token` : '',
  ].filter(Boolean)
  return <p className="text-xs text-accent"><Settings className={iconClasses} aria-hidden="true" /> Rules read from the ability: {parts.join(', ')}. Check them.</p>
}

/** What might need a look before playing this script (only shown when there is something). */
function ScriptCheck({ script }: { script: Script }) {
  const issues = useMemo(() => scriptHealth(script, loadLibrary()), [script])
  if (issues.length === 0) return null
  const warnings = issues.filter((i) => i.level === 'warn').length
  return (
    <details className="rounded-lg border border-line bg-sunken p-2 text-sm" open={warnings > 0 && script.id.startsWith('imported-')}>
      <summary className="cursor-pointer font-bold">
        Script check{warnings > 0 ? `: ${warnings} thing${warnings === 1 ? '' : 's'} to check` : ': looks fine'}
      </summary>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {issues.map((i) => (
          <li key={i.text} className={i.level === 'warn' ? 'text-fg' : 'text-fg-muted'}>{i.text}</li>
        ))}
      </ul>
    </details>
  )
}
