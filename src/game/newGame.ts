import { useGameStore } from '../store/gameStore'

/** Starts over, after asking. */
export function askNewGame(): void {
  if (window.confirm('Start a new game? This clears names, characters, the bag, the night and day records and the report. Your saved scripts stay, and players who joined keep their seats.')) {
    useGameStore.getState().resetGame()
  }
}
