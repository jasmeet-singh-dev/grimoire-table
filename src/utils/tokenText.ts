// Room for text along a token's bottom arc, in viewBox units (the token is 100 wide).
const ARC_ROOM = 92
const PER_CHAR = 0.66 // average width of a bold capital, as a share of the font size
export const MAX_NAME_FONT = 12
const MIN_NAME_FONT = 6.5

/** Font size that fits a name on the arc: short names are bigger, long ones shrink. */
export function nameFontSize(name: string): number {
  return Math.min(MAX_NAME_FONT, Math.max(MIN_NAME_FONT, ARC_ROOM / (name.length * PER_CHAR)))
}

/** Rough width of the name in viewBox units, to check it fits. */
export function nameWidth(name: string): number {
  return name.length * PER_CHAR * nameFontSize(name)
}
