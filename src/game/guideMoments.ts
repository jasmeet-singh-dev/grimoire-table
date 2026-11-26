// Which How to Run lines a panel shows: a guide's lines for a moment of the game.
//
// Guides from the Python character reader carry every line with its moment (`moments`); older
// guides (read in the browser) only have setup, first night, other nights and "also", and are
// used as they are.
import type { HowToRun, Moment, Player, Role, Script } from '../types'

/** What each moment is called on screen. */
export const MOMENT_TITLES: Record<Moment, string> = {
  setup: 'Before the first night',
  firstNight: 'The first night',
  otherNights: 'Other nights',
  eachNight: 'Each night',
  dawn: 'At dawn',
  day: 'During the day',
  nomination: 'Nominations & votes',
  execution: 'Executions',
  death: 'When a player dies',
  dusk: 'At dusk',
  anyTime: 'Any time',
  gameEnd: 'When the game ends',
  other: 'Notes',
}

/** A guide's lines for these moments, in the page's order. */
export function linesAt(guide: HowToRun | null | undefined, moments: readonly Moment[]): string[] {
  return guide?.moments?.filter((l) => moments.includes(l.moment)).map((l) => l.text) ?? []
}

/** The lines for a character's step tonight: that night's and every night's, in the page's order. */
export function nightLines(guide: HowToRun | null | undefined, night: number): string[] {
  if (!guide) return []
  if (!guide.moments) return night === 1 ? guide.firstNight : guide.otherNights
  return linesAt(guide, [night === 1 ? 'firstNight' : 'otherNights', 'eachNight'])
}

/** The lines to prepare before the first night. */
export function setupLines(guide: HowToRun | null | undefined): string[] {
  if (!guide) return []
  return guide.moments ? linesAt(guide, ['setup']) : guide.setup
}

/** At night, besides the step: what to do if something happens, each with its moment. */
export function alsoLines(guide: HowToRun | null | undefined): { moment: Moment | null; text: string }[] {
  if (!guide) return []
  if (!guide.moments) return guide.also.map((text) => ({ moment: null, text }))
  return guide.moments.filter((l) => l.moment === 'death' || l.moment === 'anyTime' || l.moment === 'other')
}

/** The characters in play with lines for these moments (the guide found by the character's name). */
export function inPlayLines(
  script: Script,
  players: Player[],
  moments: readonly Moment[],
  guideOf: (name: string) => HowToRun | null | undefined,
): { role: Role; lines: string[] }[] {
  const inPlay = script.roles.filter((r) => players.some((p) => p.roleId === r.id))
  return inPlay.flatMap((role) => {
    const lines = linesAt(guideOf(role.name), moments)
    return lines.length ? [{ role, lines }] : []
  })
}
