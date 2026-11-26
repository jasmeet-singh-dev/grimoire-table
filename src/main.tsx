import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/index.css'
import { Root } from './app/Root'
import { startRecordingGames } from './store/history'
import '@fontsource/atkinson-hyperlegible/400.css'
import '@fontsource/atkinson-hyperlegible/700.css'
import '@fontsource/cinzel/600.css'
import '@fontsource/cinzel/700.css'

// Finished games go into the history as soon as a winner is set.
startRecordingGames()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
)
