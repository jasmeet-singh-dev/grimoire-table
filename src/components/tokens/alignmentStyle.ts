import type { Alignment } from '../../types'

// Colour AND shape, so the meaning never depends on colour alone.
export const ALIGNMENT_STYLE: Record<
  Alignment,
  { symbol: string; border: string; text: string; label: string }
> = {
  good: { symbol: '◯', border: 'border-team-good', text: 'text-team-good', label: 'Good' },
  evil: { symbol: '▲', border: 'border-team-evil', text: 'text-team-evil', label: 'Evil' },
  other: { symbol: '◆', border: 'border-team-other', text: 'text-team-other', label: 'Other' },
}
