import { TokenArt } from '../components/tokens/TokenArt'
import { buttonClasses } from '../components/ui'
import type { PrivateView } from '../net/protocol'
import type { Alignment } from '../types'
import { asRole } from './asRole'

/** The player's own character: a card lying face down until they turn it, so nobody reads it over their shoulder. */
export function CharacterCard({ character: c, looking, onLook }: {
  character: NonNullable<PrivateView['character']>
  looking: boolean
  onLook: (on: boolean) => void
}) {
  if (!looking) {
    return (
      <button type="button" onClick={() => onLook(true)} className="role-card-back">
        <img src={`${import.meta.env.BASE_URL}entry/card-back.webp`} alt="" />
        <span>
          <strong>Show my character</strong>
          <small>Check that nobody is looking, then tap the card.</small>
        </span>
      </button>
    )
  }
  return (
    <div className={`role-card ${c.side === 'evil' ? 'role-card-evil' : c.side === 'good' ? 'role-card-good' : ''}`}>
      <TokenArt role={asRole(c)} alignment={c.side as Alignment} showName={false} className="mx-auto h-32 w-32" />
      <p className="font-display text-3xl font-bold">{c.name}</p>
      <p className={`text-sm font-bold uppercase tracking-widest ${c.side === 'evil' ? 'text-team-evil' : c.side === 'good' ? 'text-team-good' : 'text-team-other'}`}>{c.team} · {c.side}</p>
      {c.ability && <p className="mx-auto max-w-sm">{c.ability}</p>}
      <button type="button" onClick={() => onLook(false)} className={`${buttonClasses} text-sm`}>Hide</button>
    </div>
  )
}
