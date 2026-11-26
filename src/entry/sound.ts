import type { SceneEvent } from './scenes/engine'

// The welcome screen's sound, made live in the browser: a quiet room with a low, slowly beating
// drone, wind moaning at the window and soft rain on the glass; now and then a floorboard
// creaks, a far-off bell tolls, a wolf howls in the distance or something whispers, and the
// candles flutter. Three short recorded card sounds (Kenney, CC0) play as the hand is picked up
// and put down. Quiet by design, and off unless switched on.

export interface Ambience {
  /** Something happened in the scene (the cards lifted or put down): play its sound. */
  event: (name: SceneEvent) => void
  stop: () => void
}

type Ctx = AudioContext

function noiseBuffer(ctx: Ctx, seconds = 3, brown = false): AudioBuffer {
  const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate)
  const d = buf.getChannelData(0)
  let last = 0
  for (let i = 0; i < d.length; i++) {
    const white = Math.random() * 2 - 1
    if (brown) {
      last = (last + 0.02 * white) / 1.02
      d[i] = last * 3.5
    } else d[i] = white
  }
  return buf
}

/** Looping noise through a filter, at a gain; optionally swaying (wind). */
function noise(ctx: Ctx, out: AudioNode, opts: { type: BiquadFilterType; freq: number; q?: number; gain: number; brown?: boolean; sway?: { rate: number; depth: number } }) {
  const src = ctx.createBufferSource()
  src.buffer = noiseBuffer(ctx, 3, opts.brown)
  src.loop = true
  const filter = ctx.createBiquadFilter()
  filter.type = opts.type
  filter.frequency.value = opts.freq
  filter.Q.value = opts.q ?? 0.7
  const gain = ctx.createGain()
  gain.gain.value = opts.gain
  src.connect(filter).connect(gain).connect(out)
  if (opts.sway) {
    const lfo = ctx.createOscillator()
    lfo.frequency.value = opts.sway.rate
    const depth = ctx.createGain()
    depth.gain.value = opts.sway.depth
    lfo.connect(depth).connect(filter.frequency)
    const swell = ctx.createGain()
    swell.gain.value = opts.gain * 0.6
    lfo.connect(swell).connect(gain.gain)
    lfo.start()
  }
  src.start()
}

/** A soft held tone (part of the drone). */
function tone(ctx: Ctx, out: AudioNode, freq: number, type: OscillatorType, gain: number, lowpass = 2000) {
  const osc = ctx.createOscillator()
  osc.type = type
  osc.frequency.value = freq
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = lowpass
  const g = ctx.createGain()
  g.gain.value = gain
  osc.connect(filter).connect(g).connect(out)
  osc.start()
}

/** A short burst of noise with a shape (a candle's flutter, a whisper). */
function burst(ctx: Ctx, out: AudioNode, at: number, opts: { type: BiquadFilterType; freq: number; q?: number; gain: number; attack: number; decay: number; sweepTo?: number }) {
  const src = ctx.createBufferSource()
  src.buffer = noiseBuffer(ctx, Math.max(0.1, opts.attack + opts.decay + 0.1))
  const filter = ctx.createBiquadFilter()
  filter.type = opts.type
  filter.Q.value = opts.q ?? 0.7
  filter.frequency.setValueAtTime(opts.freq, at)
  if (opts.sweepTo) filter.frequency.exponentialRampToValueAtTime(opts.sweepTo, at + opts.attack + opts.decay)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(opts.gain, at + opts.attack)
  g.gain.exponentialRampToValueAtTime(0.0001, at + opts.attack + opts.decay)
  src.connect(filter).connect(g).connect(out)
  src.start(at)
}

/** Something far away: a lowpass and a long, faint echo. */
function distance(ctx: Ctx, out: AudioNode, cutoff: number): AudioNode {
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = cutoff
  const delay = ctx.createDelay(2)
  delay.delayTime.value = 0.45
  const fb = ctx.createGain()
  fb.gain.value = 0.35
  filter.connect(out)
  filter.connect(delay).connect(fb).connect(delay)
  fb.connect(out)
  return filter
}

/** A bell tolling far off: three strokes, each a cluster of slightly out-of-tune partials. */
function bell(ctx: Ctx, out: AudioNode) {
  const far = distance(ctx, out, 1400)
  for (let stroke = 0; stroke < 3; stroke++) {
    const at = ctx.currentTime + 0.1 + stroke * 3.2
    for (const [ratio, level, decay] of [[0.5, 0.6, 7], [1, 1, 5], [1.19, 0.5, 4], [1.5, 0.35, 3.5], [2.01, 0.3, 3], [2.74, 0.15, 2]] as const) {
      const osc = ctx.createOscillator()
      osc.frequency.value = 174 * ratio
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, at)
      g.gain.exponentialRampToValueAtTime(0.022 * level, at + 0.01)
      g.gain.exponentialRampToValueAtTime(0.0001, at + decay)
      osc.connect(g).connect(far)
      osc.start(at)
      osc.stop(at + decay + 0.1)
    }
  }
}

/** A floorboard (or the old chair) creaking: a rough, wavering tone. */
function creak(ctx: Ctx, out: AudioNode) {
  const at = ctx.currentTime + 0.05
  const len = 0.6 + Math.random() * 0.6
  const osc = ctx.createOscillator()
  osc.type = 'sawtooth'
  osc.frequency.setValueAtTime(70 + Math.random() * 40, at)
  osc.frequency.linearRampToValueAtTime(110 + Math.random() * 60, at + len)
  const wobble = ctx.createOscillator()
  wobble.frequency.value = 25 + Math.random() * 20
  const wobbleDepth = ctx.createGain()
  wobbleDepth.gain.value = 30
  wobble.connect(wobbleDepth).connect(osc.frequency)
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = 650
  filter.Q.value = 4
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(0.03, at + 0.08)
  g.gain.setValueAtTime(0.03, at + len * 0.7)
  g.gain.exponentialRampToValueAtTime(0.0001, at + len)
  osc.connect(filter).connect(g).connect(out)
  osc.start(at)
  wobble.start(at)
  osc.stop(at + len + 0.05)
  wobble.stop(at + len + 0.05)
}

/** A wolf, far off. */
function howl(ctx: Ctx, out: AudioNode) {
  const at = ctx.currentTime + 0.1
  const osc = ctx.createOscillator()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(320, at)
  osc.frequency.linearRampToValueAtTime(520, at + 0.9)
  osc.frequency.linearRampToValueAtTime(480, at + 2.4)
  osc.frequency.linearRampToValueAtTime(300, at + 3.4)
  const vibrato = ctx.createOscillator()
  vibrato.frequency.value = 5
  const vDepth = ctx.createGain()
  vDepth.gain.value = 6
  vibrato.connect(vDepth).connect(osc.frequency)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(0.035, at + 0.6)
  g.gain.setValueAtTime(0.035, at + 2.4)
  g.gain.exponentialRampToValueAtTime(0.0001, at + 3.6)
  osc.connect(g).connect(distance(ctx, out, 900))
  osc.start(at)
  vibrato.start(at)
  osc.stop(at + 4)
  vibrato.stop(at + 4)
}

/** A whisper you can't quite make out: breathy noise, rising and falling. */
function whisper(ctx: Ctx, out: AudioNode) {
  let at = ctx.currentTime + 0.05
  for (let i = 0; i < 3 + Math.floor(Math.random() * 3); i++) {
    const len = 0.15 + Math.random() * 0.35
    burst(ctx, out, at, { type: 'bandpass', freq: 1800 + Math.random() * 1500, q: 3, gain: 0.008 + Math.random() * 0.008, attack: len * 0.4, decay: len * 0.6, sweepTo: 1200 + Math.random() * 2500 })
    at += len + Math.random() * 0.15
  }
}

/** The room: always there, quiet. Returns what stops its timers. */
function room(ctx: Ctx, out: AudioNode): () => void {
  noise(ctx, out, { type: 'lowpass', freq: 220, gain: 0.04, brown: true }) // the room itself
  tone(ctx, out, 55, 'sine', 0.03, 300) // a low drone, two tones beating slowly against each other
  tone(ctx, out, 55.6, 'sine', 0.03, 300)
  tone(ctx, out, 82.4, 'triangle', 0.008, 400)
  noise(ctx, out, { type: 'bandpass', freq: 480, q: 3, gain: 0.025, sway: { rate: 0.05, depth: 220 } }) // wind moaning at the window
  noise(ctx, out, { type: 'bandpass', freq: 3000, q: 0.4, gain: 0.012 }) // soft rain on the glass
  const flutter = window.setInterval(() => {
    if (Math.random() < 0.35) burst(ctx, out, ctx.currentTime + Math.random() * 0.4, { type: 'bandpass', freq: 900 + Math.random() * 600, gain: 0.02 + Math.random() * 0.02, attack: 0.01, decay: 0.08 })
  }, 900) // the candles, now and then
  // Now and then, something else: never two at once, never too often.
  const sounds: [number, (ctx: Ctx, out: AudioNode) => void][] = [[0.35, creak], [0.2, bell], [0.2, howl], [0.25, whisper]]
  let next = 0
  const schedule = (first = false) => {
    next = window.setTimeout(() => {
      let r = Math.random()
      const play = sounds.find(([p]) => (r -= p) < 0)?.[1] ?? creak
      play(ctx, out)
      schedule()
    }, (first ? 6 : 14 + Math.random() * 18) * 1000)
  }
  schedule(true)
  return () => {
    window.clearInterval(flutter)
    window.clearTimeout(next)
  }
}

const CARD_SOUNDS = ['card-slide-1', 'card-slide-2', 'card-place'] as const

/** The card sounds, fetched and decoded; any that fail are simply silent. */
function loadCardSounds(ctx: Ctx): Map<string, AudioBuffer> {
  const buffers = new Map<string, AudioBuffer>()
  for (const name of CARD_SOUNDS) {
    fetch(`${import.meta.env.BASE_URL}entry/${name}.mp3`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.statusText))))
      .then((data) => ctx.decodeAudioData(data))
      .then((buf) => void buffers.set(name, buf))
      .catch(() => {})
  }
  return buffers
}

function play(ctx: Ctx, out: AudioNode, buf: AudioBuffer | undefined, gain: number) {
  if (!buf) return
  const src = ctx.createBufferSource()
  src.buffer = buf
  src.playbackRate.value = 0.95 + Math.random() * 0.1
  const g = ctx.createGain()
  g.gain.value = gain
  src.connect(g).connect(out)
  src.start()
}

/** Start the sound, fading in. Null if this browser has no WebAudio. */
export function startAmbience(): Ambience | null {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AC) return null
  const ctx = new AC()
  const master = ctx.createGain()
  master.gain.setValueAtTime(0.0001, ctx.currentTime)
  master.gain.exponentialRampToValueAtTime(0.9, ctx.currentTime + 2)
  master.connect(ctx.destination)
  const cleanup = room(ctx, master)
  const cards = loadCardSounds(ctx)
  // Browsers start sound only after a click or key: if it was switched on last visit, wait for one.
  const resume = () => void ctx.resume()
  window.addEventListener('pointerdown', resume, { once: true })
  window.addEventListener('keydown', resume, { once: true })
  let stopped = false
  return {
    event: (name) => {
      if (stopped || ctx.state !== 'running') return
      if (name === 'cards-in') play(ctx, master, cards.get(Math.random() < 0.5 ? 'card-slide-1' : 'card-slide-2'), 0.5)
      else play(ctx, master, cards.get('card-place'), 0.3)
    },
    stop: () => {
      if (stopped) return
      stopped = true
      cleanup()
      window.removeEventListener('pointerdown', resume)
      window.removeEventListener('keydown', resume)
      master.gain.cancelScheduledValues(ctx.currentTime)
      master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), ctx.currentTime)
      master.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6)
      window.setTimeout(() => void ctx.close(), 700)
    },
  }
}
