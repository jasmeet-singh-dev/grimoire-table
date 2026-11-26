import * as THREE from 'three'
import type { PathId } from '../welcome'

// Runs the welcome screen's 3D table: the renderer, the camera (leaning gently with the pointer),
// resizing, pausing when the tab is hidden, and the two paths. Each path is a real object in
// the scene (hover it and it comes alive, click it to go) that belongs to an ordinary page
// button, so the paths also work with the keyboard and screen readers: hovering the button wakes
// the object, hovering the object lights the button. On wide screens the view shifts right, to
// leave the left side for the page's own words.

export type SceneEvent = 'cards-in' | 'cards-out'

export interface SceneParts {
  scene: THREE.Scene
  camera: { position: [number, number, number]; look: [number, number, number]; fov?: number }
  /** What you hover and click for each path. */
  targets: Record<PathId, THREE.Object3D>
  /** Resolves (never rejects) when every picture and model has arrived; the scene is not shown before. */
  ready: Promise<void>
  /** Anything that needs the renderer (such as soft reflections for metal). */
  setup?: (renderer: THREE.WebGLRenderer) => void
  update: (t: number, dt: number, hover: PathId | null, emit: (e: SceneEvent) => void) => void
}

export interface SceneHandle {
  setHover: (path: PathId | null) => void
  dispose: () => void
}

export interface SceneOptions {
  /** Reduced motion: draw one still frame (redrawn on hover and resize), no animation. */
  still: boolean
  /** The page buttons for the paths, tied to the objects; null when the objects aren't paths (cards shown). */
  labels: () => Partial<Record<PathId, HTMLElement | null>> | null
  onEvent?: (e: SceneEvent) => void
}

/**
 * The first time a thing is drawn, the graphics card has to prepare for it, which takes a second or
 * more for the whole table and would freeze the page. So each thing is drawn once by itself, a
 * frame apart, small and before the canvas is shown.
 */
async function warmUp(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
  await renderer.compileAsync(scene, camera) // (in the background, where the card can)
  // (Lights stay on: what is prepared depends on them.)
  const things = scene.children.filter((o) => o.visible && !(o as THREE.Light).isLight)
  for (const o of things) o.visible = false
  for (const o of things) {
    o.visible = true
    o.traverse((x) => { x.frustumCulled = false }) // wherever it stands
    renderer.render(scene, camera)
    o.traverse((x) => { x.frustumCulled = true })
    o.visible = false
    await new Promise((next) => requestAnimationFrame(next))
  }
  for (const o of things) o.visible = true
}

/** Start the table on the canvas; null if this device can't draw 3D (the page then shows cards). */
export async function startScene(canvas: HTMLCanvasElement, opts: SceneOptions): Promise<SceneHandle | null> {
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'low-power' })
  } catch {
    return null
  }
  const { buildTable } = await import('./table')
  const parts = buildTable()
  // Shown only when complete: a picture still on its way would be drawn black.
  await parts.ready
  const { scene } = parts
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  parts.setup?.(renderer)
  const camera = new THREE.PerspectiveCamera(parts.camera.fov ?? 50, 1, 0.1, 120)
  const home = new THREE.Vector3(...parts.camera.position)
  const look = new THREE.Vector3(...parts.camera.look)
  let distance = 1 // steps back on tall, narrow screens so both paths stay in view
  let shift = 0 // on wide screens, how far right the view moves (a share of the width)

  let hover: PathId | null = null
  let domHover: PathId | null = null
  let lean = { x: 0, y: 0 }
  const pointer = new THREE.Vector2(9, 9)
  const ray = new THREE.Raycaster()

  const onPointer = (e: PointerEvent) => {
    lean = { x: (e.clientX / window.innerWidth - 0.5), y: (e.clientY / window.innerHeight - 0.5) }
    const r = canvas.getBoundingClientRect()
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
    if (opts.still) draw()
  }
  const pick = (): PathId | null => {
    if (!opts.labels()) return null
    ray.setFromCamera(pointer, camera)
    for (const path of ['storyteller', 'player'] as const) {
      if (ray.intersectObject(parts.targets[path], true).length) return path
    }
    return null
  }
  const onClick = () => {
    const path = pick()
    if (path) opts.labels()?.[path]?.click()
  }
  window.addEventListener('pointermove', onPointer)
  canvas.addEventListener('click', onClick)

  const resize = () => {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    renderer.setSize(w, h, false)
    camera.aspect = w / Math.max(1, h)
    distance = camera.aspect < 1.2 ? 1 + (1.2 - camera.aspect) * 1.6 : 1
    shift = w >= 900 && camera.aspect >= 1.3 ? 0.2 : 0
    if (shift) camera.setViewOffset(w, h, -w * shift, 0, w, h)
    else camera.clearViewOffset()
    camera.updateProjectionMatrix()
    if (opts.still) draw()
  }

  const markLabels = () => {
    const labels = opts.labels()
    if (!labels) return
    for (const path of ['storyteller', 'player'] as const) labels[path]?.classList.toggle('is-hover', hover === path)
  }

  const emit = (e: SceneEvent) => opts.onEvent?.(e)
  const clock = new THREE.Clock()
  let t = opts.still ? 6 : 0
  let frame = 0
  function draw() {
    const dt = opts.still ? 1 : Math.min(0.05, clock.getDelta())
    if (!opts.still) t += dt
    hover = domHover ?? pick()
    canvas.style.cursor = hover ? 'pointer' : ''
    parts.update(t, dt, hover, opts.still ? () => {} : emit)
    const target = home.clone().sub(look).multiplyScalar(distance).add(look)
    target.x += lean.x * 0.7
    target.y -= lean.y * 0.35
    if (opts.still) camera.position.copy(target)
    else camera.position.lerp(target, 1 - Math.exp(-dt * 2)) // (the same glide at any frame rate)
    camera.lookAt(look)
    renderer.render(scene, camera)
    markLabels()
  }
  const loop = () => {
    draw()
    frame = requestAnimationFrame(loop)
  }
  await warmUp(renderer, scene, camera)
  resize()
  window.addEventListener('resize', resize)
  if (opts.still) draw()
  else {
    camera.position.copy(home.clone().sub(look).multiplyScalar(distance * 1.15).add(look)) // a slow push in
    loop()
  }
  canvas.classList.add('is-ready')
  const onVisibility = () => {
    cancelAnimationFrame(frame)
    if (!document.hidden && !opts.still) {
      clock.getDelta()
      loop()
    }
  }
  document.addEventListener('visibilitychange', onVisibility)

  return {
    setHover: (path) => {
      domHover = path
      if (opts.still) draw()
    },
    dispose: () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('resize', resize)
      canvas.removeEventListener('click', onClick)
      document.removeEventListener('visibilitychange', onVisibility)
      canvas.style.cursor = ''
      canvas.classList.remove('is-ready')
      scene.traverse((o) => {
        const m = o as THREE.Mesh
        m.geometry?.dispose()
        const mats = ([] as THREE.Material[]).concat((m.material as THREE.Material | THREE.Material[] | undefined) ?? [])
        for (const mat of mats) {
          ;(mat as THREE.MeshBasicMaterial).map?.dispose()
          mat.dispose()
        }
      })
      scene.environment?.dispose()
      renderer.dispose()
    },
  }
}
