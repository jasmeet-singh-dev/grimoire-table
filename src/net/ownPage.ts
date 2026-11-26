/** Only the server's own pages may open a room connection (no Origin: a program, not a web page). */
export function ownPage(origin: string | null | undefined, host: string | null | undefined): boolean {
  if (!origin) return true
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}
