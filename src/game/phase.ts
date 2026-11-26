export type Phase = { kind: 'setup' } | { kind: 'night' | 'day'; number: number }

/** Setup → Night 1 → Day 1 → Night 2 → Day 2 → … */
export function nextPhase(phase: Phase): Phase {
  if (phase.kind === 'setup') return { kind: 'night', number: 1 }
  if (phase.kind === 'night') return { kind: 'day', number: phase.number }
  return { kind: 'night', number: phase.number + 1 }
}

/** One step back; Setup stays Setup. */
export function previousPhase(phase: Phase): Phase {
  if (phase.kind === 'setup') return phase
  if (phase.kind === 'day') return { kind: 'night', number: phase.number }
  return phase.number <= 1 ? { kind: 'setup' } : { kind: 'day', number: phase.number - 1 }
}

export function phaseLabel(phase: Phase): string {
  if (phase.kind === 'setup') return 'Setup'
  return `${phase.kind === 'night' ? 'Night' : 'Day'} ${phase.number}`
}
