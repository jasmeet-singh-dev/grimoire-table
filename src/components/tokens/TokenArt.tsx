import { createElement, useId, useState } from 'react'
import { nameFontSize } from '../../utils/tokenText'
import type { Alignment, Role } from '../../types'
import { roleIcon } from './roleIcons'

interface TokenArtProps {
  role?: Role
  alignment?: Alignment | null
  /** Show the name curved along the bottom edge (hide it on very small tokens). */
  showName?: boolean
  /** Text for an empty token, e.g. "Character". */
  emptyLabel?: string
  dead?: boolean
  className?: string
}

const RING: Record<Alignment, string> = {
  good: 'var(--color-team-good)',
  evil: 'var(--color-team-evil)',
  other: 'var(--color-team-other)',
}

/**
 * A round character token drawn in SVG: an icon in the middle and the name
 * curved along the bottom edge, so long names stay inside the circle.
 * When the character has a picture (from the script or character data), the picture
 * fills the middle instead; if it can't load, the icon comes back.
 * It is decoration only (aria-hidden); the button around it carries the label.
 */
export function TokenArt({ role, alignment, showName = true, emptyLabel = 'Character', dead, className }: TokenArtProps) {
  const pathId = useId()
  const ring = alignment ? RING[alignment] : 'var(--color-line)'
  const label = (role?.name ?? emptyLabel).toUpperCase()
  const fontSize = nameFontSize(label)
  const picture = (alignment === 'evil' && role?.imageEvil) || role?.image
  const [broken, setBroken] = useState<string | null>(null)
  const showPicture = !!picture && broken !== picture

  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className={className}>
      <defs>
        <radialGradient id={`${pathId}-shine`} cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.14)" />
          <stop offset="60%" stopColor="rgba(255,255,255,0)" />
        </radialGradient>
        {/* Bottom arc, drawn left to right so the text sits upright inside the rim. */}
        <path id={pathId} d="M 13 50 A 37 37 0 0 0 87 50" fill="none" />
        <clipPath id={`${pathId}-clip`}>
          <circle cx="50" cy="50" r="44" />
        </clipPath>
      </defs>

      <circle cx="50" cy="50" r="47" fill={dead ? 'var(--color-sunken)' : 'var(--color-token)'} stroke={ring} strokeWidth="3" />
      <circle cx="50" cy="50" r="47" fill={`url(#${pathId}-shine)`} />

      {role && showPicture ? (
        <image
          href={picture}
          x={showName ? 14 : 6}
          y={showName ? 4 : 6}
          width={showName ? 72 : 88}
          height={showName ? 72 : 88}
          preserveAspectRatio="xMidYMid meet"
          clipPath={`url(#${pathId}-clip)`}
          opacity={dead ? 0.45 : 1}
          onError={() => setBroken(picture)}
        />
      ) : role ? (
        createElement(roleIcon(role), {
          // Without a name the icon can fill more of the token.
          x: showName ? 31 : 22,
          y: showName ? 17 : 22,
          width: showName ? 38 : 56,
          height: showName ? 38 : 56,
          strokeWidth: 1.6,
          color: alignment ? ring : 'var(--color-fg)',
          opacity: dead ? 0.55 : 1,
        })
      ) : (
        <text x="50" y={showName ? 46 : 60} textAnchor="middle" fontSize="26" fill="var(--color-fg-muted)">
          +
        </text>
      )}

      {showName && (
        <text
          fontSize={fontSize}
          fontWeight="700"
          letterSpacing="0.4"
          fill={role ? (dead ? 'var(--color-fg-muted)' : 'var(--color-fg)') : 'var(--color-fg-muted)'}
        >
          <textPath href={`#${pathId}`} startOffset="50%" textAnchor="middle">
            {label}
          </textPath>
        </text>
      )}
    </svg>
  )
}
