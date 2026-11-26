import {
  Ban,
  CircleHelp,
  DraftingCompass,
  Crosshair,
  Crown,
  Drama,
  Eye,
  Flame,
  FlaskConical,
  Footprints,
  Frame,
  Hammer,
  Heart,
  HeartPulse,
  House,
  Laugh,
  PawPrint,
  Search,
  Shield,
  Skull,
  Sparkle,
  Stethoscope,
  User,
  UserMinus,
  WandSparkles,
  type LucideIcon,
} from 'lucide-react'
import { CLOCKTOWER_ICONS } from '../../data/clocktower'
import { normalizeCharacterId } from '../../data/characters'
import type { Role } from '../../types'

// Simple line icons for each character, loosely after its token art.
// Keys are official-style ids (lowercase, no spaces). Anything not listed
// falls back to an icon for its team, so every script gets some art.
const BY_CHARACTER: Record<string, LucideIcon> = {
  ...CLOCKTOWER_ICONS,
  // Werewolf
  villager: House,
  werewolf: PawPrint,
  seer: Eye,
  witch: FlaskConical,
  cupid: Heart,
  defender: Shield,
  bodyguard: Shield,
  mason: DraftingCompass,
  nurse: HeartPulse,
  scapegoat: Drama,
  hunter: Crosshair,
  tanner: Hammer,
  // Mafia
  townsperson: House,
  detective: Search,
  doctor: Stethoscope,
  vigilante: Crosshair,
  mafioso: Skull,
  godfather: Crown,
  roleblocker: Ban,
  framer: Frame,
  jester: Laugh,
}

const BY_TEAM: Record<string, LucideIcon> = {
  townsfolk: User,
  outsiders: UserMinus,
  minions: Skull,
  demons: Flame,
  travellers: Footprints,
  villagers: House,
  werewolves: PawPrint,
  solo: Sparkle,
}

export function roleIcon(role: Role | undefined): LucideIcon {
  if (!role) return CircleHelp
  return BY_CHARACTER[normalizeCharacterId(role.id)] ?? BY_TEAM[role.teamId] ?? WandSparkles
}
