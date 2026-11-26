import type { Death, Execution, NightAction } from '../store/gameStore'
import type { Player, Script } from '../types'
import { tonightSteps } from './night'
import { tonightVictims } from './nightOutcome'
import { phaseLabel, type Phase } from './phase'
import { playerAlignment } from './alignment'
import { displayName } from './players'
import { lynches } from './voting'
import type { Nomination } from './voting'

export interface ReportInput {
  script: Script
  players: Player[]
  phase: Phase
  nominations: Nomination[]
  executions: Execution[]
  nightLog: NightAction[]
  deaths: Death[]
  demonBluffs: (string | null)[]
  winner: 'good' | 'evil' | null
  redHerringId?: string | null
  shots?: { day: number; shooterId: string; targetId: string; killed: boolean }[]
}

export interface CastRow {
  seat: number
  name: string
  character: string
  thought: string | null // what they were shown, e.g. the Drunk's Townsfolk
  alignment: string
  fate: string // "Alive" or "Died Night 2: Killed by the Demon"
  note: string
}

export interface TimelineSection {
  title: string
  kind: 'night' | 'day'
  lines: string[]
}

export interface Report {
  title: string
  winner: string | null
  cast: CastRow[]
  bluffs: string[]
  redHerring: string | null
  timeline: TimelineSection[]
}

/** Puts everything that happened into one readable report: who was who, and who did what. */
export function buildReport(input: ReportInput): Report {
  const { script, players } = input
  const name = (id: string) => displayName(players, id)
  const roleName = (id: string | null) => script.roles.find((r) => r.id === id)?.name ?? 'No character'
  const kill = lynches(script.voting) ? 'lynched' : 'executed'
  // "Ben (Seer)"; the Drunk shows what they thought they were: "Fay (Drunk, thought Seer)".
  const who = (id: string) => {
    const p = players.find((x) => x.id === id)
    if (!p?.roleId) return name(id)
    const thought = p.shownRoleId ? `, thought ${roleName(p.shownRoleId)}` : ''
    return `${name(id)} (${roleName(p.roleId)}${thought})`
  }

  const cast: CastRow[] = players.map((p, i) => {
    const death = [...input.deaths].reverse().find((d) => d.playerId === p.id)
    const alignment = playerAlignment(p, script)
    return {
      seat: i + 1,
      name: name(p.id),
      character: roleName(p.roleId),
      thought: p.shownRoleId ? roleName(p.shownRoleId) : null,
      alignment: alignment ? alignment[0].toUpperCase() + alignment.slice(1) : '—',
      fate: p.dead ? `Died ${death ? `${phaseLabel(death.phase)}: ${death.cause}` : ''}`.trim() : 'Alive',
      note: p.note,
    }
  })

  // How far the game got: every night and day up to now.
  const lastNight = input.phase.kind === 'setup' ? 0 : input.phase.number
  const lastDay = input.phase.kind === 'day' ? input.phase.number : input.phase.kind === 'night' ? input.phase.number - 1 : 0
  const timeline: TimelineSection[] = []

  const deathLines = (phase: Phase) =>
    input.deaths
      .filter((d) => d.phase.kind === phase.kind && 'number' in d.phase && 'number' in phase && d.phase.number === phase.number)
      .filter((d) => d.cause !== 'Executed' && d.cause !== 'Lynched') // shown with the vote
      .map((d) => `☠ ${who(d.playerId)} died (${d.cause}).`)

  for (let n = 1; n <= Math.max(lastNight, lastDay); n++) {
    if (n <= lastNight) {
      const lines: string[] = []
      const order = tonightSteps(script, players, n)
      const actions = input.nightLog
        .filter((a) => a.night === n && (a.targetIds.length > 0 || a.note || a.shownRoleId))
        .sort((a, b) => (order.find((s) => s.id === a.stepId)?.order ?? 99) - (order.find((s) => s.id === b.stepId)?.order ?? 99))
      for (const a of actions) {
        const step = order.find((s) => s.id === a.stepId)
        const stepName = step?.name ?? roleName(a.stepId)
        // The step is the character, so its players just need their name (and the truth, if Drunk).
        const actors = step?.holders
          .map((h) => {
            const real = players.find((p) => p.id === h.playerId)?.roleId ?? null
            return h.shown ? `${name(h.playerId)}, really the ${roleName(real)}` : name(h.playerId)
          })
          .join(', ')
        const targets = a.targetIds.map(who).join(' & ')
        const saved = a.savedIds?.length ? ` · saved ${a.savedIds.map(who).join(' & ')}` : ''
        const token = a.shownRoleId ? ` · shown the ${roleName(a.shownRoleId)}` : ''
        lines.push(
          `${stepName}${actors ? ` (${actors})` : ''}${targets ? ` → ${targets}` : ''}${token}${saved}${a.note ? `: ${a.note}` : ''}`,
        )
      }
      // Judge each past night as it was: players who died later were alive then.
      const asThen = players.map((p) => ({ ...p, dead: false }))
      for (const v of tonightVictims(script, asThen, input.nightLog, n)) {
        if (v.survives) lines.push(`🛡 ${who(v.playerId)} survived the ${roleName(v.killerId)} (${v.survives}).`)
      }
      lines.push(...deathLines({ kind: 'night', number: n }))
      timeline.push({ title: `Night ${n}`, kind: 'night', lines: lines.length ? lines : ['Nothing recorded.'] })
    }
    if (n <= lastDay) {
      const lines: string[] = []
      for (const nom of input.nominations.filter((x) => x.day === n)) {
        const voters = nom.voterIds.map(who).join(', ')
        lines.push(
          `${who(nom.nominatorId)} nominated ${who(nom.nomineeId)}: ${nom.voterIds.length} vote${nom.voterIds.length === 1 ? '' : 's'}${voters ? ` (${voters})` : ''}.`,
        )
      }
      for (const x of (input.shots ?? []).filter((x) => x.day === n)) {
        lines.push(`${who(x.shooterId)} shot ${who(x.targetId)}: ${x.killed ? 'they died' : 'nothing happened'}.`)
      }
      const execution = input.executions.find((e) => e.day === n)
      if (execution) lines.push(execution.playerId ? `☠ ${who(execution.playerId)} was ${kill}.` : `Nobody was ${kill}.`)
      lines.push(...deathLines({ kind: 'day', number: n }))
      timeline.push({ title: `Day ${n}`, kind: 'day', lines: lines.length ? lines : ['Nothing recorded.'] })
    }
  }

  return {
    title: script.name,
    winner: input.winner ? `${input.winner === 'good' ? 'Good' : 'Evil'} won` : null,
    cast,
    bluffs: input.demonBluffs.filter((b): b is string => b !== null).map(roleName),
    redHerring: input.redHerringId && players.some((p) => p.id === input.redHerringId) ? who(input.redHerringId) : null,
    timeline,
  }
}

/** The report as plain text, for copying into a chat or notes. */
export function reportText(report: Report): string {
  const out: string[] = [`${report.title}${report.winner ? ` · ${report.winner}` : ''}`, '', 'WHO WAS WHO']
  for (const c of report.cast) {
    out.push(
      `${c.seat}. ${c.name}: ${c.character}${c.thought ? ` (thought they were the ${c.thought})` : ''} · ${c.alignment} · ${c.fate}`,
    )
    if (c.note) out.push(`   Note: ${c.note}`)
  }
  if (report.bluffs.length) out.push('', `Demon bluffs: ${report.bluffs.join(', ')}`)
  if (report.redHerring) out.push(`Red herring: ${report.redHerring}`)
  out.push('', 'WHAT HAPPENED')
  for (const s of report.timeline) {
    out.push(`${s.title}:`)
    for (const line of s.lines) out.push(`  - ${line}`)
  }
  return out.join('\n')
}
