const MAX_URL = 500

/**
 * A token picture link from a script or character file, or undefined. Only plain https
 * links are kept: no data:, javascript: or other schemes, and nothing too long.
 */
export function safeImageUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  if (text.length === 0 || text.length > MAX_URL) return undefined
  try {
    const url = new URL(text)
    return url.protocol === 'https:' ? url.href : undefined
  } catch {
    return undefined
  }
}

/**
 * The pictures in a script's "image" field: one link, or a list whose first link is the
 * character's own picture and whose second (if any) is its evil version.
 */
export function readImages(value: unknown): { image?: string; imageEvil?: string } {
  const list = Array.isArray(value) ? value : [value]
  const image = safeImageUrl(list[0])
  const imageEvil = safeImageUrl(list[1])
  return { ...(image && { image }), ...(image && imageEvil && { imageEvil }) }
}
