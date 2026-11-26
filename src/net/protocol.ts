import type { PublicState } from '../game/publicState'

// Messages between the Storyteller's grimoire, the room server and players' devices.
//
// The Storyteller's device is in charge: it sends the public view of the game, and each
// player's own private view; the server only passes each player THEIR view. A player's device
// never receives another player's character, and receives nothing at all until the Storyteller
// lets that player in.

/** What one player may see about themselves. */
export interface PrivateView {
  seat: number | null // their seat, once the Storyteller has seated them
  character: { name: string; team: string; side: 'good' | 'evil' | 'other'; ability?: string; image?: string } | null
}

/** Something the Storyteller shows one player (a character token, an answer, "You are…"). */
export interface Reveal {
  title: string
  characters: { name: string; side: 'good' | 'evil' | 'other'; image?: string }[]
  detail?: string
}

export interface PlayerSummary {
  id: string
  name: string
  connected: boolean
  admitted: boolean // let in by the Storyteller; until then they are sent nothing about the game
}

export type ToServer =
  | { t: 'host'; room?: string; hostKey?: string } // create a room, or take an existing one back
  | { t: 'join'; room: string; name: string; playerKey?: string }
  | { t: 'state'; public: PublicState; private: Record<string, PrivateView> } // from the host
  | { t: 'reveal'; playerId: string; reveal: Reveal } // from the host
  | { t: 'admit'; playerId: string } // from the host: let them in
  | { t: 'remove'; playerId: string } // from the host: refuse them, or put them out
  | { t: 'lock'; on: boolean } // from the host: no new players
  | { t: 'end' } // from the host: the game is over, forget the room
  | { t: 'ping' }

export type ToClient =
  | { t: 'hosted'; room: string; hostKey: string }
  | { t: 'joined'; room: string; playerId: string; playerKey: string; admitted: boolean }
  | { t: 'removed'; why: 'refused' | 'put out' | 'ended' } // to a player ('ended': the Storyteller has closed the room)
  | { t: 'replaced' } // to a player's old connection: their seat was opened somewhere else
  | { t: 'players'; players: PlayerSummary[]; locked: boolean } // to the host
  | { t: 'view'; public: PublicState | null; me: PrivateView } // to a player
  | { t: 'reveal'; reveal: Reveal } // to a player
  | { t: 'error'; message: string }
  | { t: 'pong' }

export const MAX_MESSAGE_BYTES = 256_000
