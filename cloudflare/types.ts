import type { Db } from '../src/share/service'

// The few parts of Cloudflare's runtime used here (its own types replace the browser's, which the app needs).

/** A connection that outlives the program: while a room sleeps, Cloudflare holds it, with its attachment. */
export interface Socket {
  send(text: string): void
  close(code?: number, reason?: string): void
  serializeAttachment(value: unknown): void
  deserializeAttachment(): unknown
}

/** What one Durable Object is given. */
export interface RoomContext {
  storage: {
    kv: { get<T>(key: string): T | undefined; put(key: string, value: unknown): void }
    setAlarm(at: number): Promise<void>
    deleteAlarm(): Promise<void>
    deleteAll(): Promise<void>
  }
  acceptWebSocket(ws: Socket): void
  getWebSockets(): Socket[]
  setWebSocketAutoResponse(pair: unknown): void
}

interface Limit {
  limit(of: { key: string }): Promise<{ success: boolean }>
}

export interface Env {
  ROOMS: { idFromName(name: string): unknown; get(id: unknown): { fetch(request: Request): Promise<Response> } }
  CONNECTIONS: Limit
  NEW_ROOMS: Limit
  GAMES?: Db & { batch(statements: unknown[]): Promise<unknown> }
  SHARE_FROM?: string
}
