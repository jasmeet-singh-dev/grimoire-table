import { readCode } from './code'

const ON_THIS_COMPUTER = /^(localhost|127\.|\[::1\])/.test(location.hostname)

/** The page where players type the code; `site` is the address they can reach. */
export const joinPage = (site = location.origin) => `${site}${location.pathname}#/play`

/** The same page with the code already filled in (what the invite link and the QR code hold). */
export function joinLink(room: string, site?: string): string {
  return `${joinPage(site)}?room=${encodeURIComponent(room)}`
}

/**
 * The address players can open. "localhost" means something else on their phone, so the laptop's
 * game server is asked for its Wi-Fi address; null if there is none.
 */
export async function siteForPlayers(): Promise<string | null> {
  if (!ON_THIS_COMPUTER) return location.origin
  try {
    const { address } = (await (await fetch('/api/address')).json()) as { address?: unknown }
    return typeof address === 'string' && /^http:\/\/[\d.]+:\d+$/.test(address) ? address : null
  } catch {
    return null
  }
}

/** The room code in the address (#/play?room=EMBER-52-K7QM), if any. */
export function roomFromAddress(): string {
  const q = location.hash.split('?')[1] ?? ''
  return readCode(new URLSearchParams(q).get('room') ?? '')
}
