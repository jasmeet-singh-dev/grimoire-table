import { useEffect, useState } from 'react'
import App from './App'
import { EntryScreen } from '../entry/EntryScreen'
import { PlayerApp } from '../player/PlayerApp'

/** Which screen: the welcome screen, the Storyteller's grimoire (#/grimoire) or a player's (#/play). */
function route(): 'entry' | 'grimoire' | 'play' {
  const h = location.hash
  return h.startsWith('#/grimoire') ? 'grimoire' : h.startsWith('#/play') ? 'play' : 'entry'
}

export function Root() {
  const [screen, setScreen] = useState(route)
  const [address, setAddress] = useState(location.hash)
  useEffect(() => {
    const onHash = () => {
      setScreen(route())
      setAddress(location.hash)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  return (
    <div key={screen} className="screen-in">
      {screen === 'grimoire' ? <App /> : screen === 'play' ? <PlayerApp key={address} /> : <EntryScreen />}
    </div>
  )
}
