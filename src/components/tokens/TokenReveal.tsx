import { useDialogFocus } from '../../hooks/useDialogFocus'
import { createPortal } from 'react-dom'
import type { Alignment, Role } from '../../types'
import { TokenArt } from './TokenArt'
import { buttonClasses } from '../ui'

interface TokenRevealProps {
  title: string
  roles: { role: Role; alignment: Alignment | null }[]
  /** Extra text under the tokens, e.g. the ability. */
  detail?: string
  onClose: () => void
  /** Hosting: send this to the player's own device instead of turning the screen. */
  onSend?: () => boolean
  sendLabel?: string
}

/** Full screen, big and plain, so you can turn the screen towards a player at night. */
export function TokenReveal({ title, roles, detail, onClose, onSend, sendLabel }: TokenRevealProps) {
  // Focus "Done", close on Escape, and put focus back where it was after.
  const done = useDialogFocus(onClose)

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="reveal-title"
      className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-8 overflow-y-auto night-dark bg-[#07080b] p-6 text-center"
    >
      <h2 id="reveal-title" className="text-2xl font-bold uppercase tracking-[0.2em] text-fg-muted sm:text-3xl">
        {title}
      </h2>
      {roles.length > 0 && (
      <ul className="flex flex-wrap justify-center gap-6">
        {roles.map(({ role, alignment }) => (
          <li key={role.id}>
            <TokenArt role={role} alignment={alignment} className="h-44 w-44 drop-shadow-2xl sm:h-56 sm:w-56" />
            <span className="sr-only">{role.name}</span>
          </li>
        ))}
      </ul>
      )}
      {detail && <p className="max-w-xl text-2xl font-bold text-fg">{detail}</p>}
      <div className="flex flex-wrap justify-center gap-3">
        {onSend && (
          <button type="button" onClick={() => onSend() && onClose()} className={buttonClasses}>
            📱 {sendLabel ?? 'Send to their phone'}
          </button>
        )}
        <button ref={done} type="button" onClick={onClose} className={buttonClasses}>
          Done
        </button>
      </div>
    </div>,
    document.body,
  )
}
