import { useSyncExternalStore } from 'react'
import { cachedGuide, guidesVersion, subscribeGuides } from '../data/clocktower'
import type { HowToRun } from '../types'

/** A character's How to Run from the wiki, if fetched (updates when guides arrive). */
export function useWikiGuide(name: string | undefined): HowToRun | null | undefined {
  useSyncExternalStore(subscribeGuides, guidesVersion)
  return name ? cachedGuide(name) : undefined
}
