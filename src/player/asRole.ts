import type { Role } from '../types'

/** A character as the Storyteller sent it (a name, perhaps a team and picture), for drawing its token. */
export const asRole = (c: { name: string; team?: string; image?: string }): Role =>
  ({ id: c.name.toLowerCase().replace(/[^a-z0-9]/g, ''), name: c.name, teamId: (c.team ?? '').toLowerCase(), ...(c.image && { image: c.image }) })
