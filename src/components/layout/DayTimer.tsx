import { useEffect, useRef, useState } from 'react'
import { buttonClasses } from '../ui'

const PRESETS = [
  { label: 'Discussion', seconds: 5 * 60 },
  { label: 'Nominations', seconds: 2 * 60 },
  { label: 'Defence', seconds: 60 },
]

const format = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** A short beep when time is up (quietly does nothing where audio isn't available). */
function beep() {
  try {
    const AudioContextClass = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioContextClass) return
    const ctx = new AudioContextClass()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.frequency.value = 880
    gain.gain.value = 0.15
    osc.connect(gain).connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.6)
    osc.onended = () => void ctx.close()
  } catch {
    // no sound available
  }
}

/** A countdown for discussion and nominations, so the day keeps moving. */
export function DayTimer() {
  const [total, setTotal] = useState(PRESETS[0].seconds)
  const [left, setLeft] = useState(PRESETS[0].seconds)
  const [running, setRunning] = useState(false)
  const ended = useRef(false)

  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000)
    return () => window.clearInterval(id)
  }, [running])

  useEffect(() => {
    if (left === 0 && running && !ended.current) {
      ended.current = true
      setRunning(false)
      beep()
    }
  }, [left, running])

  function start(seconds: number) {
    ended.current = false
    setTotal(seconds)
    setLeft(seconds)
    setRunning(true)
  }

  const up = left === 0
  return (
    <div className={`flex flex-wrap items-center gap-2 rounded-xl border bg-panel px-3 py-2 ${up ? 'animate-pulse border-team-evil' : 'border-line'}`}>
      <span
        role="timer"
        aria-live={up ? 'assertive' : 'off'}
        aria-label={up ? "Time's up" : `${format(left)} left`}
        className={`min-w-[4.5ch] text-2xl font-bold tabular-nums ${up ? 'text-team-evil' : running ? 'text-accent' : 'text-fg'}`}
      >
        {up ? "Time's up" : format(left)}
      </span>
      <button type="button" onClick={() => (up ? start(total) : setRunning((r) => !r))} className={`${buttonClasses} min-h-9 text-sm`}>
        {running ? 'Pause' : up ? 'Restart' : 'Start'}
      </button>
      <button type="button" onClick={() => setLeft((s) => s + 60)} aria-label="Add a minute" className={`${buttonClasses} min-h-9 text-sm`}>
        +1m
      </button>
      <button type="button" onClick={() => setLeft((s) => Math.max(0, s - 60))} aria-label="Take off a minute" className={`${buttonClasses} min-h-9 text-sm`}>
        −1m
      </button>
      <span className="flex flex-wrap gap-1">
        {PRESETS.map((p) => (
          <button key={p.label} type="button" onClick={() => start(p.seconds)} className="min-h-9 rounded-md px-2 text-xs font-bold text-fg-muted hover:bg-raised">
            {p.label} {format(p.seconds)}
          </button>
        ))}
      </span>
    </div>
  )
}
