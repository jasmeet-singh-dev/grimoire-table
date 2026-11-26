import { useCallback, useEffect, useRef, useState } from 'react'
import { primaryButtonClasses } from '../components/ui'
import { phaseLabel } from '../game/phase'
import { findScript, useGameStore } from '../store/gameStore'
import { PATHS, saveSound, savedSound, type PathId } from './welcome'
import type { SceneEvent, SceneHandle } from './scenes/engine'
import type { Ambience } from './sound'
import { CLOCKTOWER_GAMES } from '../data/clocktower'

// The welcome screen. Words on the left (what this is, the two ways in, the games it runs), the
// Storyteller's Table in 3D on the right: reach for the grimoire to run a game, for the cards to
// join one. On phones, and where 3D can't be drawn, the two ways in are cards instead. Sound is
// off until switched on. three.js and the sound load only here, and only on demand.

const TITLE = 'Grimoire'
const GAMES: readonly (readonly [string, string])[] = [...CLOCKTOWER_GAMES, ['🐺', 'Werewolf'], ['🎩', 'Mafia'], ['✒️', 'Your own scripts']]

function JoinForm({ action, autoFocus }: { action: string; autoFocus?: boolean }) {
  const [code, setCode] = useState('')
  return (
    <form
      className="flex w-full flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        const room = code.trim().toUpperCase()
        location.hash = `#/play${room ? `?room=${encodeURIComponent(room)}` : ''}`
      }}
    >
      <label className="sr-only" htmlFor="entry-code">Session code</label>
      <input id="entry-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Session code" autoCapitalize="characters"
        autoFocus={autoFocus} className="entry-input" />
      <button type="submit" className={`${primaryButtonClasses} entry-button`}>{action}</button>
    </form>
  )
}

export function EntryScreen() {
  const phase = useGameStore((s) => s.phase)
  const scriptName = useGameStore((s) => findScript(s, s.scriptId).name)
  const assigned = useGameStore((s) => s.players.some((p) => p.roleId))
  const inProgress = phase.kind !== 'setup' || assigned

  const narrow = typeof window !== 'undefined' && window.innerWidth < 700
  const [sound, setSound] = useState(savedSound)
  const [noScene, setNoScene] = useState(false) // no 3D on this device: cards only
  const [joining, setJoining] = useState(false)
  const cards = narrow || noScene

  const canvas = useRef<HTMLCanvasElement>(null)
  const labels = useRef<Partial<Record<PathId, HTMLElement | null>>>({})
  const cardsRef = useRef(cards)
  const handle = useRef<SceneHandle | null>(null)
  const ambience = useRef<Ambience | null>(null)
  useEffect(() => {
    cardsRef.current = cards
    handle.current?.setHover(null) // redraws a still frame
  }, [cards])

  // The scene.
  useEffect(() => {
    const el = canvas.current
    if (!el || typeof window.matchMedia !== 'function') return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let cancelled = false
    void import('./scenes/engine')
      .then(({ startScene }) => startScene(el, {
        still,
        labels: () => (cardsRef.current ? null : labels.current),
        onEvent: (e: SceneEvent) => ambience.current?.event(e),
      }))
      .then((h) => {
        if (cancelled) h?.dispose()
        else if (!h) setNoScene(true)
        else handle.current = h
      })
      .catch(() => setNoScene(true))
    return () => {
      cancelled = true
      handle.current?.dispose()
      handle.current = null
    }
  }, [])

  // The sound: on only when switched on.
  useEffect(() => {
    if (!sound) return
    let cancelled = false
    void import('./sound').then(({ startAmbience }) => {
      if (!cancelled) ambience.current = startAmbience()
    })
    return () => {
      cancelled = true
      ambience.current?.stop()
      ambience.current = null
    }
  }, [sound])

  const toggleSound = () => {
    setSound((on) => {
      saveSound(!on)
      return !on
    })
  }
  const hoverScene = useCallback((path: PathId | null) => handle.current?.setHover(path), [])
  const storytellerAction = inProgress ? 'Return to the Grimoire' : PATHS.storyteller.action
  const hoverProps = (path: PathId) => ({
    onMouseEnter: () => hoverScene(path), onMouseLeave: () => hoverScene(null),
    onFocus: () => hoverScene(path), onBlur: () => hoverScene(null),
  })

  return (
    <div className="entry-bg relative min-h-screen overflow-hidden">
      <canvas ref={canvas} aria-hidden="true" className="entry-scene absolute inset-0 h-full w-full" />
      <div aria-hidden="true" className="entry-vignette pointer-events-none absolute inset-0" />
      <div aria-hidden="true" className="entry-shade pointer-events-none absolute inset-0" />
      {(['tl', 'tr', 'bl', 'br'] as const).map((c) => <span key={c} aria-hidden="true" className={`entry-corner entry-corner-${c}`} />)}

      <div className="entry-topbar">
        <button type="button" aria-pressed={sound} onClick={toggleSound} className="entry-chip" title="Ambient sound">
          {sound ? '🔊 Sound on' : '🔇 Sound off'}
        </button>
      </div>

      <main className="entry-hero pointer-events-none relative z-10">
        <p className="entry-eyebrow">Plan · Host · Bring stories to life</p>
        <h1 className="entry-title text-6xl font-bold sm:text-7xl xl:text-8xl" aria-label={TITLE}>
          {TITLE.split('').map((ch, i) => (
            <span key={i} aria-hidden="true" className="entry-letter" style={{ animationDelay: `${0.15 + i * 0.12}s` }}>{ch}</span>
          ))}
        </h1>
        <p className="entry-subtitle">The Storyteller's companion for social deduction games</p>
        {inProgress && <p className="entry-mood text-sm text-accent">Your game: {scriptName}, {phaseLabel(phase)}</p>}

        {!cards ? (
          <>
            <div className="pointer-events-auto flex flex-wrap justify-center gap-3 min-[900px]:justify-start">
              <a ref={(el) => { labels.current.storyteller = el }} href="#/grimoire" className={`${primaryButtonClasses} entry-cta`} {...hoverProps('storyteller')}>
                {storytellerAction}
              </a>
              <button ref={(el) => { labels.current.player = el }} type="button" onClick={() => setJoining(true)} className="entry-outline" {...hoverProps('player')}>
                {PATHS.player.action}
              </button>
            </div>
            <p className="entry-mood text-sm text-fg-muted">Or reach for the grimoire or the cards.</p>
          </>
        ) : (
          <div className="pointer-events-auto grid w-full gap-4 sm:grid-cols-2">
            <section className="entry-card">
              <h2 className="entry-plaque">{PATHS.storyteller.title}</h2>
              <p className="text-fg-muted">{PATHS.storyteller.text}</p>
              <a href="#/grimoire" className={`${primaryButtonClasses} entry-button`}>{storytellerAction}</a>
            </section>
            <section className="entry-card">
              <h2 className="entry-plaque">{PATHS.player.title}</h2>
              <p className="text-fg-muted">{PATHS.player.text}</p>
              <JoinForm action={PATHS.player.action} />
            </section>
          </div>
        )}

        <ul aria-label="Games it runs" className="entry-games">
          {GAMES.map(([icon, name]) => (
            <li key={name}><span aria-hidden="true">{icon}</span> {name}</li>
          ))}
        </ul>
        <p className="entry-mood text-xs text-fg-muted">Fan-made. Not affiliated with any game's publisher.</p>
      </main>

      {joining && (
        <div className="fixed inset-0 z-30 grid place-items-center bg-black/60 p-4" onClick={(e) => e.target === e.currentTarget && setJoining(false)}>
          <section role="dialog" aria-modal="true" aria-label={PATHS.player.title} className="entry-card w-full max-w-sm"
            onKeyDown={(e) => e.key === 'Escape' && setJoining(false)}>
            <h2 className="entry-plaque">{PATHS.player.title}</h2>
            <p className="text-fg-muted">{PATHS.player.text}</p>
            <JoinForm action={PATHS.player.action} autoFocus />
            <button type="button" onClick={() => setJoining(false)} className="text-sm text-fg-muted underline">Not now</button>
          </section>
        </div>
      )}
    </div>
  )
}
