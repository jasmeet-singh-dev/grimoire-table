import { readCode } from './code'

const ON_THIS_COMPUTER = /^(localhost|127\.|\[::1\])/.test(location.hostname)

/** The page where players type the code; `site` is the address they can reach. */
export const joinPage = (site = location.origin) => `${site}${location.pathname}#/play`

/** The same page with the code already filled in (what the invite link and the QR code hold). */
export function joinLink(room: string, site?: string): string {
  return `${joinPage(site)}?room=${encodeURIComponent(room)}`
}

/** Why phones can't reach this page: 'public' (a network that keeps devices apart, like eduroam), 'none' (no network), 'no-server' (npm run play isn't serving it). */
export type Unreachable = 'public' | 'none' | 'no-server'

/**
 * The address players can open. "localhost" means something else on their phone, so the laptop's
 * game server is asked for its Wi-Fi address; without one, why not.
 */
export async function siteForPlayers(): Promise<{ site: string } | { site: null; why: Unreachable }> {
  if (!ON_THIS_COMPUTER) return { site: location.origin }
  try {
    const { address, why } = (await (await fetch('/api/address')).json()) as { address?: unknown; why?: unknown }
    if (typeof address === 'string' && /^http:\/\/[\d.]+:\d+$/.test(address)) return { site: address }
    return { site: null, why: why === 'public' || why === 'none' ? why : 'no-server' }
  } catch {
    return { site: null, why: 'no-server' }
  }
}

/** The room code in the address (#/play?room=HERON-38-K7QMZ), if any. */
export function roomFromAddress(): string {
  const q = location.hash.split('?')[1] ?? ''
  return readCode(new URLSearchParams(q).get('room') ?? '')
}
