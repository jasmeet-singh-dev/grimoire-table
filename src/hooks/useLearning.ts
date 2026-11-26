import { useMemo, useSyncExternalStore } from 'react'
import { personalModel } from '../balance/characterValue'
import { funModel } from '../balance/funModel'
import { useGameStore } from '../store/gameStore'
import { historySnapshot, onHistoryChange } from '../store/history'
import { loadRatings, onRatingsChange } from '../store/ratings'
import type { Script } from '../types'

/** What the app has learned about this script from your ratings and games, kept up to date. */
export function useLearning(script: Script) {
  const history = useSyncExternalStore(onHistoryChange, historySnapshot)
  const ratings = useSyncExternalStore(onRatingsChange, loadRatings)
  const overrides = useGameStore((s) => s.labelOverrides)
  const personal = useMemo(() => personalModel(script, { ratings, history, overrides }), [script, ratings, history, overrides])
  const fun = useMemo(() => funModel(history), [history])
  return { personal, fun, history, ratings }
}
