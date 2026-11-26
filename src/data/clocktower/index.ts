// The public copy's src/data/clocktower/index.ts (put there by tools/public_export.py): the same
// names as the private copy's, with no Clocktower content. No built-in scripts or characters,
// no stories, no lookups in anyone's data or wikis. Scripts you import still run: their
// characters come from the file, and their night steps are read from the ability text.
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Winner } from '../../balance/simulate'
import type { Bag, ShownTokens } from '../../game/setup'
import type { Rng } from '../../game/random'
import type { CharacterLibrary } from '../../scripts/characterLibrary'
import type { EditionCharacter, KnownCharacter } from '../characters'
import type { CharacterNight, CharacterRules } from '../clocktowerNight'
import type { CharacterTraits } from '../characterTraits'
import type { HowToRun, Progress, Role, Script, StorytellerAid } from '../../types'

type Found<T> = { ok: true } & T | { ok: false; error: string }
const NOT_HERE = 'Not in this copy of the grimoire.'

export const hasClocktower = false

export const officialScripts: Script[] = []
export const knownCharacters: ReadonlyMap<string, KnownCharacter> = new Map()
export const EDITION_CHARACTERS: Record<string, EditionCharacter> = {}
export const editionRole: (id: string, c: EditionCharacter) => Role = () => {
  throw new Error(NOT_HERE)
}
export const CLOCKTOWER_NIGHT: Record<string, CharacterNight> = {}
export const CLOCKTOWER_RULES: Record<string, CharacterRules> = {}
export const builtInEdition: (id: string) => string | undefined = () => undefined
export const builtInFirstNight: (id: string) => number | undefined = () => undefined
export const OFFICIAL_AIDS: Record<string, { name: string; kind: StorytellerAid['kind'] }> = {}

export const CLOCKTOWER_EXAMPLES: Record<string, string> = {}
export const clocktowerStory: (script: Script) => string[] | null = () => null
export const CLOCKTOWER_ICONS: Record<string, LucideIcon> = {}
export const CLOCKTOWER_BLUFFS: Record<string, number> = {}
export const CLOCKTOWER_INTERACTIONS: { ids: [string, string]; why: string }[] = []
export const CLOCKTOWER_LABELS: Record<string, 1 | 0 | -1> = {}
export const CLOCKTOWER_TRAITS: Record<string, CharacterTraits> = {}
export const KNOWN_LABELS: Record<string, 1 | 0 | -1> = {}
export const TESTED_CLOCKTOWER_IDS: ReadonlySet<string> = new Set()
export const simulateClocktower: (script: Script, bag: Bag, shown: ShownTokens, rng: Rng) => Winner = () => {
  throw new Error(`The setup simulator only plays Werewolf and Mafia here. ${NOT_HERE}`)
}
export const labNote: (scriptId: string, kind: string) => { text: string; rough?: boolean } | null = () => null
export const ClocktowerScriptHelp: () => ReactNode = () => null
export const BLUFF_EXAMPLES = { strong: '', weak: '' }
export const CLOCKTOWER_GAMES: readonly (readonly [string, string])[] = []

export const charactersToLookUp: (text: string, library: CharacterLibrary | null) => string[] = () => []
export const fetchOfficialData: () => Promise<Found<{ json: string }>> = async () => ({ ok: false, error: NOT_HERE })
export const OFFICIAL_SOURCE_NOTE = ''
export const withOfficial: (loaded: CharacterLibrary | null, official: CharacterLibrary) => CharacterLibrary = (loaded, official) => loaded ?? official
export const cachedGuide: (name: string) => HowToRun | null | undefined = () => undefined
export const fetchGuides: (names: string[], fetchFn?: typeof fetch, onProgress?: (done: number) => void) => Promise<Map<string, HowToRun | null>> =
  async () => new Map()
export const guidesVersion: () => number = () => 0
export const loadGuidesFile: (text: string) => Found<{ count: number; withSteps: number }> = () => ({ ok: false, error: NOT_HERE })
export const subscribeGuides: (listener: () => void) => () => void = () => () => {}
export const helperRunning: () => Promise<boolean> = async () => false
export const lookUpWithHelper: (characters: { id: string; name: string; ability?: string; team?: string }[], onProgress: (p: Progress) => void, cancelled?: () => boolean) => Promise<Found<{ json: string }>> =
  async () => ({ ok: false, error: NOT_HERE })
export const lookUpWithSite: (characters: { id: string; name: string; ability?: string }[], onProgress: (p: Progress) => void, cancelled?: () => boolean) => Promise<Found<{ json: string; found: number }>> =
  async () => ({ ok: false, error: NOT_HERE })
export const siteServiceAvailable: () => Promise<boolean> = async () => false
