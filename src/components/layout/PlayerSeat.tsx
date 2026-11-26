import { createElement, type CSSProperties } from 'react'
import { playerAlignment } from '../../game/alignment'
import { COMPACT_BELOW_REM, TOKEN_SIZE_REM } from '../../utils/layout'
import type { Player, Role, Script } from '../../types'
import { ALIGNMENT_STYLE } from '../tokens/alignmentStyle'
import { TokenArt } from '../tokens/TokenArt'
import { roleIcon } from '../tokens/roleIcons'

interface PlayerSeatProps {
  player: Player
  seatNumber: number
  script: Script
  style: CSSProperties // position and width, set by the circle
  open: boolean
  onToggle: (token: HTMLButtonElement) => void
  dyingTonight?: boolean // picked by a killer tonight and not protected
  tokenRem?: number // token size: smaller in big groups so every seat fits on screen
  mayor?: boolean // Werewolf option: the elected Mayor
}

/** One seat: the player's name above a round character token, reminders below. */
export function PlayerSeat({
  player, seatNumber, script, style, open, onToggle, dyingTonight, tokenRem = TOKEN_SIZE_REM, mayor,
}: PlayerSeatProps) {
  const compact = tokenRem < COMPACT_BELOW_REM
  const maxDiscs = compact ? 3 : MAX_DISCS // fewer reminder discs under a small token
  const role = script.roles.find((r) => r.id === player.roleId)
  const alignment = playerAlignment(player, script)
  const look = alignment ? ALIGNMENT_STYLE[alignment] : null
  const displayName = player.name || `Player ${seatNumber}`

  const description = [
    `Seat ${seatNumber}`,
    displayName,
    mayor && 'the elected Mayor',
    role ? role.name : 'no character',
    player.shownRoleId && `thinks they are the ${script.roles.find((r) => r.id === player.shownRoleId)?.name}`,
    look?.label,
    player.dead && 'dead',
    dyingTonight && 'dies at dawn',
    player.tokens.length > 0 && `${player.tokens.length} reminders`,
  ]
    .filter(Boolean)
    .join(', ')

  return (
    <div
      style={style}
      className={`absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center ${compact ? 'gap-0.5' : 'gap-1'}`}
    >
      <span title={mayor ? `${displayName}, the elected Mayor` : displayName} className={`w-full truncate text-center font-bold ${compact ? 'text-xs' : 'text-sm'}`}>
        {mayor && <span aria-hidden="true">🎖 </span>}
        {displayName}
      </span>

      <button
        type="button"
        onClick={(e) => onToggle(e.currentTarget)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={description}
        style={{ width: `${tokenRem}rem`, height: `${tokenRem}rem` }}
        className={`relative rounded-full shadow-md transition-[transform,box-shadow] duration-200 ease-out hover:scale-105 active:scale-95 ${
          open ? 'ring-4 ring-focus/50' : ''
        }`}
      >
        <TokenArt role={role} alignment={alignment} dead={player.dead} className="h-full w-full" />

        {/* Shape as well as colour, so good/evil never depends on colour alone. */}
        {look && role && (
          <span
            aria-hidden="true"
            className={`absolute -right-1 top-0 grid h-5 w-5 place-items-center rounded-full border border-line bg-panel text-[0.6rem] ${look.text}`}
          >
            {look.symbol}
          </span>
        )}

        {dyingTonight && !player.dead && (
          <span
            aria-hidden="true"
            className="absolute -top-2 rounded-md bg-team-evil px-1.5 text-[0.6rem] font-bold uppercase tracking-wider text-sunken"
          >
            ☠ at dawn
          </span>
        )}
        {player.dead && (
          <span
            aria-hidden="true"
            className="absolute -top-2 rounded-md bg-fg px-1.5 text-[0.6rem] font-bold uppercase tracking-wider text-panel"
          >
            ☠ Dead{script.ghostVotes && !player.ghostVoteUsed && ' · vote'}
          </span>
        )}
      </button>

      <ul className={`flex ${compact ? 'h-5 -space-x-1' : 'flex-wrap gap-0.5'} max-w-full justify-center`} aria-label={`Reminders on player ${seatNumber}`}>
        {player.shownRoleId && (
          <ReminderDisc
            small={compact}
            label={`Thinks they are the ${script.roles.find((r) => r.id === player.shownRoleId)?.name}`}
            role={script.roles.find((r) => r.id === player.shownRoleId)}
            ring="border-accent"
            // The Drunk thinks they're a Townsfolk; the Lunatic thinks they're the Demon.
            text={role?.seesAs === 'demons' ? '🌀' : '🍺'}
          />
        )}
        {player.tokens.slice(0, maxDiscs - (player.shownRoleId ? 1 : 0)).map((t) => {
          const source = script.roles.find((r) => r.id === t.roleId)
          const side = script.teams.find((x) => x.id === source?.teamId)?.alignment
          return (
            <ReminderDisc
              small={compact}
              key={t.id}
              label={source ? `${t.label} (${source.name})` : t.label}
              role={source}
              ring={side === 'evil' ? 'border-team-evil' : side === 'good' ? 'border-team-good' : 'border-line'}
              text={source ? undefined : t.label.slice(0, 2)}
              word={compact ? undefined : t.label}
            />
          )
        })}
        {player.tokens.length > maxDiscs - (player.shownRoleId ? 1 : 0) && (
          <ReminderDisc
            small={compact}
            label={`${player.tokens.length - (maxDiscs - (player.shownRoleId ? 1 : 0))} more reminders`}
            ring="border-line"
            text={`+${player.tokens.length - (maxDiscs - (player.shownRoleId ? 1 : 0))}`}
          />
        )}
        {player.note && <ReminderDisc small={compact} label="Has a note" ring="border-line" text="✎" />}
      </ul>
    </div>
  )
}

const MAX_DISCS = 3

/** A small round reminder token: the source character's icon (or short text), name on hover. */
function ReminderDisc({ label, role, ring, text, small, word }: { label: string; role?: Role; ring: string; text?: string; small?: boolean; word?: string }) {
  const icon = text ?? (role && createElement(roleIcon(role), { className: small ? 'h-3 w-3' : 'h-3.5 w-3.5', 'aria-hidden': true, strokeWidth: 2 }))
  // With room, the token's word is written on it, like a real reminder token ("Safe", "Chosen").
  if (word) {
    return (
      <li title={label} aria-label={label} className={`flex h-6 max-w-[5.5rem] items-center gap-0.5 rounded-full border-2 bg-panel pl-0.5 pr-1.5 text-[0.6rem] font-bold shadow ${ring}`}>
        <span className="grid h-4 w-4 shrink-0 place-items-center">{icon}</span>
        <span className="truncate">{word}</span>
      </li>
    )
  }
  return (
    <li
      title={label}
      aria-label={label}
      className={`grid ${small ? 'h-5 w-5' : 'h-6 w-6'} place-items-center rounded-full border-2 bg-panel text-[0.6rem] font-bold shadow ${ring}`}
    >
      {icon}
    </li>
  )
}
