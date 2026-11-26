// @vitest-environment happy-dom
// The welcome screen's 3D table, built without a GPU: that every file it loads exists, that its
// lights are on and reach the table, and that nothing is left invisible (the table top, or the
// props after they fade in). Whether the GPU then compiles the shaders is checked in a real
// browser: npm run check:scene.
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { buildTable } from '../../src/entry/scenes/table'

// The props file's objects, by the names the scene looks up (each a small box standing on y = 0).
const PROPS = ['candles_triple', 'candlestick', 'books', 'scroll', 'chalice', 'coins', 'key', 'wolf', 'marionette', 'ragdoll',
  'wand', 'potion_red', 'potion_green', 'coin', 'candle_a', 'candle_b']
const fakeProps = () => {
  const scene = new THREE.Group()
  for (const name of PROPS) {
    const geometry = new THREE.BoxGeometry(0.2, 0.4, 0.2).translate(0, 0.2, 0)
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x806040 }))
    mesh.name = name
    scene.add(mesh)
  }
  return scene
}

let requested: string[] = []
let pictures: Promise<boolean> // resolves when the pictures arrive; false: they are missing
beforeEach(() => {
  requested = []
  pictures = Promise.resolve(true)
  // happy-dom has no 2D canvas: the scene's drawn textures (glows, dice) get a do-nothing one.
  const ctx = new Proxy({}, { get: (_, k) => (k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}) })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never)
  vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation((url, onLoad, _, onError) => {
    requested.push(url)
    const t = new THREE.Texture<HTMLImageElement>()
    void pictures.then((ok) => (ok ? onLoad?.(t) : onError?.(new Error('404'))))
    return t
  })
  vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(async (url: string) => {
    requested.push(url)
    if (url.includes('private/')) throw new Error('not in this copy')
    return { scene: fakeProps() } as never
  })
})

/** Plays the scene for `seconds`, in frames as the browser would. */
const play = (parts: ReturnType<typeof buildTable>, seconds: number, from = 0) => {
  for (let t = from; t < from + seconds; t += 0.05) parts.update(t, 0.05, null, () => {})
}
const materials = (root: THREE.Object3D) => {
  const out: { name: string; mat: THREE.Material }[] = []
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined
    for (const mat of ([] as THREE.Material[]).concat(m ?? [])) out.push({ name: o.name || o.type, mat })
  })
  return out
}

describe('the welcome table', () => {
  it('loads only files that are in public/entry', async () => {
    const parts = buildTable()
    await parts.ready
    const missing = requested
      .map((url) => url.replace(import.meta.env.BASE_URL, ''))
      .filter((file) => !file.includes('private/') && !existsSync(resolve('public', file)))
    expect(requested.length).toBeGreaterThan(3)
    expect(missing).toEqual([])
  })

  it('the table top is drawn: visible, opaque, wood on top, receiving shadows', () => {
    const { scene } = buildTable()
    const top = scene.children.find((o) => (o as THREE.Mesh).geometry instanceof THREE.CylinderGeometry) as THREE.Mesh
    expect(top).toBeDefined()
    const [side, face] = top.material as THREE.MeshStandardMaterial[]
    for (const m of [side, face]) {
      expect(m.visible).toBe(true)
      expect(m.opacity).toBe(1)
      expect(m.transparent).toBe(false)
    }
    expect(face.map).not.toBeNull()
    expect(face.color.getHex()).not.toBe(0x000000)
    expect(top.receiveShadow).toBe(true)
  })

  it('its lights are on, and the warm key light reaches the table', () => {
    const parts = buildTable()
    play(parts, 1)
    const lights = parts.scene.children.filter((o): o is THREE.Light => (o as THREE.Light).isLight)
    const on = (type: string) => lights.filter((l) => l.type === type && l.intensity > 0)
    expect(on('HemisphereLight')).toHaveLength(1)
    expect(on('DirectionalLight')).toHaveLength(1)
    expect(on('PointLight').length).toBeGreaterThanOrEqual(2) // the candles (the hover lights wait for a hover)
    const [key] = on('SpotLight') as THREE.SpotLight[]
    expect(key?.castShadow).toBe(true)
    expect(key.position.distanceTo(key.target.position)).toBeLessThan(key.distance)
    expect(parts.scene.children).toContain(key.target)
  })

  it('nothing starts invisible but the click targets and the shut book\'s glow', () => {
    const { scene, targets } = buildTable()
    const hidden: THREE.Object3D[] = []
    scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined
      if (([] as THREE.Material[]).concat(m ?? []).some((mat) => !mat.visible || mat.opacity === 0)) hidden.push(o)
    })
    const glows = hidden.filter((o) => (o as THREE.Sprite).isSprite) // light off the pages, while the book is shut
    expect(hidden.filter((o) => !glows.includes(o))).toEqual([targets.storyteller, targets.player])
    expect(glows).toHaveLength(1)
  })

  it('is ready only when the pictures have arrived too (without them the table is drawn black)', async () => {
    let arrive: (ok: boolean) => void = () => {}
    pictures = new Promise((done) => { arrive = done })
    let ready = false
    const parts = buildTable()
    void parts.ready.then(() => { ready = true })
    await new Promise((r) => setTimeout(r, 20))
    expect(ready).toBe(false)
    arrive(true)
    await parts.ready
    const props = materials(parts.scene).filter(({ name }) => PROPS.includes(name))
    expect(props).toHaveLength(PROPS.length)
    expect(props.filter(({ mat }) => mat.opacity !== 1 || mat.transparent)).toEqual([])
  })

  it('missing files still leave the table, the book and the lights in place', async () => {
    vi.mocked(GLTFLoader.prototype.loadAsync).mockRejectedValue(new Error('404'))
    pictures = Promise.resolve(false)
    const parts = buildTable()
    await parts.ready
    play(parts, 1)
    expect(parts.scene.children.some((o) => (o as THREE.Mesh).geometry instanceof THREE.CylinderGeometry)).toBe(true)
    expect(parts.scene.children.filter((o) => (o as THREE.Light).isLight && (o as THREE.Light).intensity > 0).length).toBeGreaterThanOrEqual(5)
  })
})
