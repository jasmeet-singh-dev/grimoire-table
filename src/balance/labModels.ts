import { LEARNED_BALANCE } from '../data/learnedBalance'
import type { BalanceModel } from './train'

// Balance models trained in the simulation lab (lab.html), loaded from its results file.
// A loaded model replaces the built-in one for its script: the setup advisor and the
// character values then start from what your trained agents learned.

const LAB_MODELS_KEY = 'grimoire-lab-models'
export const LAB_FILE_MARK = 'grimoire-lab'

const finite = (v: unknown, max = 20): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max

function numberRecord(raw: unknown, max: number): Record<string, number> | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(raw).slice(0, 500)) {
    if (k.length > 60 || !finite(v, max)) return null
    out[k] = v
  }
  return out
}

/** Checks a model from a file; null if anything about it is off. */
export function readModel(raw: unknown): BalanceModel | null {
  if (typeof raw !== 'object' || raw === null) return null
  const m = raw as Record<string, unknown>
  const weights = numberRecord(m.weights, 5)
  const byPlayers = numberRecord(m.byPlayers, 20)
  if (typeof m.scriptId !== 'string' || m.scriptId.length > 100 || !weights || !byPlayers || !finite(m.bias)) return null
  const meta = (typeof m.meta === 'object' && m.meta) || {}
  // Pairs are optional (older files have none); a bad pair list is dropped, not the model.
  const rawPairs = m.pairs === undefined ? null : numberRecord(m.pairs, 5)
  const pairs = rawPairs && Object.keys(rawPairs).every((k) => k.length <= 130 && k.includes('+')) ? rawPairs : null
  const alone = pairs && m.alone !== undefined ? numberRecord(m.alone, 5) : null
  const games = (meta as { games?: unknown }).games
  return {
    scriptId: m.scriptId,
    bias: m.bias,
    perPlayer: finite(m.perPlayer) ? m.perPlayer : 0,
    byPlayers,
    weights,
    ...(pairs && Object.keys(pairs).length > 0 && { pairs }),
    ...(pairs && alone && { alone }),
    meta: { setups: 0, games: finite(games, 1e9) ? games : 0, brier: 0, baselineBrier: 0, goodWinRate: {} },
  }
}

function loadLabModels(): BalanceModel[] {
  try {
    const raw = JSON.parse(localStorage.getItem(LAB_MODELS_KEY) ?? '[]')
    return Array.isArray(raw) ? raw.map(readModel).filter((m): m is BalanceModel => m !== null) : []
  } catch {
    return []
  }
}

/**
 * Results files from before the lab played in Python carry the TypeScript engine's version:
 * these were its last (storyteller scripts 8; Werewolf and Mafia 101; the editions 801). Older ones are outdated.
 */
const LAST_TYPESCRIPT_ENGINES = [8, 101, 801]

/** Saves a lab results file's model; returns its script id, or an error. */
export function importLabResults(
  text: string,
): { ok: true; scriptId: string; scriptName: string; outdated: boolean } | { ok: false; error: string } {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { ok: false, error: 'This file is not valid JSON.' }
  }
  const d = data as { app?: unknown; model?: unknown; scriptName?: unknown; engine?: unknown; engineVersion?: unknown }
  if (d?.app !== LAB_FILE_MARK) return { ok: false, error: "This isn't a results file from the simulation lab." }
  const model = readModel(d.model)
  if (!model) return { ok: false, error: 'The results file has no usable balance model (build one in the lab first).' }
  const others = loadLabModels().filter((m) => m.scriptId !== model.scriptId)
  try {
    localStorage.setItem(LAB_MODELS_KEY, JSON.stringify([...others, model]))
  } catch {
    return { ok: false, error: "The browser wouldn't save it (storage full or blocked)." }
  }
  return {
    ok: true,
    scriptId: model.scriptId,
    scriptName: typeof d.scriptName === 'string' ? d.scriptName.slice(0, 60) : model.scriptId,
    outdated: d.engine !== 'python' && !LAST_TYPESCRIPT_ENGINES.includes(d.engineVersion as number),
  }
}

export function removeLabModel(scriptId: string): void {
  try {
    localStorage.setItem(LAB_MODELS_KEY, JSON.stringify(loadLabModels().filter((m) => m.scriptId !== scriptId)))
  } catch {
    // nothing to remove
  }
}

/** The balance model to start from for a script: yours from the lab, else the built-in one. */
export function simModelFor(scriptId: string): { model: BalanceModel; from: 'lab' | 'built-in' } | undefined {
  const lab = typeof localStorage === 'undefined' ? undefined : loadLabModels().find((m) => m.scriptId === scriptId)
  if (lab) return { model: lab, from: 'lab' }
  const built = LEARNED_BALANCE.find((m) => m.scriptId === scriptId)
  return built ? { model: built, from: 'built-in' } : undefined
}
