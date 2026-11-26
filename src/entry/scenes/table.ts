import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import type { PathId } from '../welcome'
import type { SceneParts } from './engine'
import { approach, book, moon, motes, softTexture } from './kit'

// The Storyteller's Table: no one game's scene, but a games night. A round table in candlelight
// with a leather grimoire in the middle (the Storyteller's path: it opens as you reach for it), a
// fanned hand of face-down cards and the players' pawns (the players' path: the cards lift and
// spread), and around them things from many games and stories: a crown, a bronze wolf, a
// marionette, a rag doll, a wand, potions, dice, a chalice, coins, a key,
// a scroll, old books, and a moon through the window.
//
// The light: one warm key from the candelabra's side that casts soft shadows, the candles' own
// flickering glow, a cool rim of moonlight from the window behind, and a dim warm fill so the
// shadows never go flat black.
//
// The pictures and models load in the background (table-props.glb is about 1 MB); `ready` says when
// all are there, and the table is shown only then (engine.ts). The crown is a private extra: when its file
// isn't there (as in the public copy), the table simply has no crown.

const ASSETS = `${import.meta.env.BASE_URL}entry/`

/** Scale a loaded prop so its height (or its largest side) is `size`. Props sit on y = 0. */
function fit(obj: THREE.Object3D, size: number, by: 'height' | 'max' = 'height'): THREE.Object3D {
  const box = new THREE.Box3().setFromObject(obj)
  const s = box.getSize(new THREE.Vector3())
  obj.scale.multiplyScalar(size / (by === 'height' ? s.y : Math.max(s.x, s.y, s.z)))
  return obj
}

/** The tops of the candles on a candlestick: the highest points, at least `gap` apart. */
function candleTips(obj: THREE.Object3D, count: number): THREE.Vector3[] {
  obj.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(obj)
  const size = box.getSize(new THREE.Vector3())
  const cell = Math.max(size.x, size.z) * 0.06
  const tops = new Map<string, THREE.Vector3>()
  const v = new THREE.Vector3()
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const pos = mesh.geometry.attributes.position
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
      const key = `${Math.round(v.x / cell)},${Math.round(v.z / cell)}`
      const top = tops.get(key)
      if (!top || v.y > top.y) tops.set(key, v.clone())
    }
  })
  const picked: THREE.Vector3[] = []
  for (const p of [...tops.values()].sort((a, b) => b.y - a.y)) {
    if (picked.every((q) => Math.hypot(p.x - q.x, p.z - q.z) > Math.max(size.x, size.z) * 0.2)) picked.push(p)
    if (picked.length === count) break
  }
  return picked
}

function flame(): THREE.Sprite {
  const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: 0xffc46b, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
  f.scale.set(0.09, 0.2, 1)
  return f
}

/** A game pawn: a turned body with a round head. */
function pawn(color: number): THREE.Mesh {
  const profile = [[0, 0], [0.085, 0], [0.085, 0.025], [0.06, 0.04], [0.035, 0.13], [0.05, 0.15], [0, 0.15]].map(([x, y]) => new THREE.Vector2(x, y))
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.05 })
  const body = new THREE.Mesh(new THREE.LatheGeometry(profile, 20), mat)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), mat)
  head.position.y = 0.19
  body.add(head)
  return body
}

export function buildTable(): SceneParts {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x0b0809)
  scene.fog = new THREE.FogExp2(0x0b0809, 0.04)
  // A dim warm fill: shadows stay readable, never flat black.
  scene.add(new THREE.HemisphereLight(0x5a4030, 0x080505, 0.45))
  // The key: warm light from the candelabra's side, the only light that casts shadows.
  const key = new THREE.SpotLight(0xffb46a, 28, 14, 0.8, 0.9, 1.6)
  key.position.set(-1.9, 3.4, 0.9)
  key.target.position.set(0.5, 0, 0.1)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.bias = -0.0004
  key.shadow.normalBias = 0.02
  key.shadow.radius = 5
  key.shadow.camera.near = 1
  key.shadow.camera.far = 9
  // Moonlight from the window behind: a cool rim along the backs of things.
  const moonlight = new THREE.DirectionalLight(0x8fa8ff, 0.22)
  moonlight.position.set(1.6, 3, -8)
  scene.add(key, key.target, moonlight)
  const pictures: Promise<void>[] = []
  const texture = (file: string, srgb = true) => {
    let arrived = () => {}
    pictures.push(new Promise<void>((done) => { arrived = done }))
    const t = new THREE.TextureLoader().load(ASSETS + file, arrived, undefined, arrived) // (missing: plain colour)
    if (srgb) t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 4
    return t
  }

  // The table: a round top of worn wood with a rim.
  const wood = texture('wood.webp')
  wood.wrapS = wood.wrapT = THREE.RepeatWrapping
  wood.repeat.set(2, 2)
  const top = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.3, 0.12, 72), [
    new THREE.MeshStandardMaterial({ color: 0x3a2212, roughness: 0.7 }),
    new THREE.MeshStandardMaterial({ map: wood, color: 0xd0a080, roughness: 0.55, metalness: 0.05 }),
    new THREE.MeshStandardMaterial({ color: 0x2a180c }),
  ])
  top.position.y = -0.06
  top.receiveShadow = true
  scene.add(top)

  // The window behind, with the moon in it.
  const frame = new THREE.MeshStandardMaterial({ color: 0x1a120e, roughness: 0.9 })
  const wx = 1.4 // the window's middle
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3.2), new THREE.MeshBasicMaterial({ color: 0x141d33, fog: false }))
  sky.position.set(wx, 1.7, -8.3) // behind the moon's glow
  const fullMoon = moon(0.32)
  fullMoon.position.set(wx + 0.35, 1.35, -8.03) // in front of the sky panel
  const bars = [[0, 1.7, 0.08, 3.2], [0, 1.7, 2.4, 0.08], [-1.2, 1.7, 0.14, 3.3], [1.2, 1.7, 0.14, 3.3], [0, 3.3, 2.5, 0.14], [0, 0.1, 2.5, 0.14]] as const
  scene.add(sky, fullMoon, ...bars.map(([x, y, w, h]) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.12), frame)
    bar.position.set(wx + x, y, -8)
    return bar
  }))

  // The Storyteller's path: the grimoire, red leather with brass corners and a brass seal.
  const leather = new THREE.MeshStandardMaterial({ map: texture('leather.webp'), color: 0xc07070, roughness: 0.6, metalness: 0.05 })
  const brass = new THREE.MeshStandardMaterial({ color: 0xc89a48, metalness: 1, roughness: 0.3 })
  const w = 0.72
  const d = 1
  const grimoire = book(w, d, 0x5a1622, 0xffd9a0, leather)
  const outer = grimoire.covers[1]
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    const corner = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.012, 0.08), brass)
    corner.position.set(x * (w / 2 - 0.035), -0.018, z * (d / 2 - 0.035))
    outer.add(corner)
  }
  const seal = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.014, 8, 40), brass)
  seal.rotation.x = Math.PI / 2
  seal.position.y = -0.02
  outer.add(seal)
  grimoire.group.position.set(-0.45, 0.005, 0.35)
  grimoire.group.rotation.y = 0.18
  const bookLight = new THREE.PointLight(0xffc98a, 0, 3, 2)
  bookLight.position.set(-0.8, 0.8, 0.5)
  const bookTarget = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.4, 1.2), new THREE.MeshBasicMaterial({ visible: false }))
  bookTarget.position.set(-0.8, 0.15, 0.35)
  scene.add(grimoire.group, bookLight, bookTarget)

  // The players' path: a fanned hand of face-down cards, and the pawns.
  const back = texture('card-back.webp')
  const cardMats = [
    new THREE.MeshStandardMaterial({ color: 0xe8dcc0 }), new THREE.MeshStandardMaterial({ color: 0xe8dcc0 }),
    new THREE.MeshStandardMaterial({ map: back, roughness: 0.5 }), new THREE.MeshStandardMaterial({ color: 0xf0e6d0, roughness: 0.8 }),
    new THREE.MeshStandardMaterial({ color: 0xe8dcc0 }), new THREE.MeshStandardMaterial({ color: 0xe8dcc0 }),
  ]
  const hand = new THREE.Group()
  const cards = Array.from({ length: 5 }, (_, k) => {
    const pivot = new THREE.Group()
    const card = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.006, 0.72), cardMats)
    card.position.set(0, k * 0.007, -0.3)
    pivot.add(card)
    hand.add(pivot)
    return pivot
  })
  hand.position.set(1.15, 0.01, 0.95)
  hand.rotation.y = -0.15
  const pawns = new THREE.Group()
  ;[0x8a2a3a, 0x2a6a6a, 0xb8913f, 0xd8ccb0, 0x5a3a6a, 0x3a5a2a].forEach((c, i) => {
    const p = pawn(c)
    const a = -0.9 + i * 0.36
    p.position.set(Math.sin(a) * 0.95, 0, -Math.cos(a) * 0.6)
    pawns.add(p)
  })
  pawns.position.set(1.05, 0, 0.55)
  const handLight = new THREE.PointLight(0xffe0b0, 0, 2.5, 2)
  handLight.position.set(1.05, 0.9, 0.9)
  const handTarget = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.5, 1.4), new THREE.MeshBasicMaterial({ visible: false }))
  handTarget.position.set(1.1, 0.2, 0.35)
  scene.add(hand, pawns, handLight, handTarget)

  // Candlelight: lights straight away; the flames sit on the candlesticks once they arrive.
  const candleLights = [new THREE.PointLight(0xff9a40, 3.5, 7, 1.6), new THREE.PointLight(0xff9a40, 1.8, 5, 1.7)]
  candleLights[0].position.set(-2, 1.3, -1.1)
  candleLights[1].position.set(2.3, 0.65, -0.6)
  scene.add(...candleLights)
  const flames: THREE.Sprite[] = []
  const smallLights: THREE.PointLight[] = []
  const shadows = (root: THREE.Object3D) => root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).material && ((o as THREE.Mesh).material as THREE.Material).visible !== false) o.castShadow = true
  })

  // Two dice, ivory with dark pips.
  const pips = (n: number) => {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')
    if (g) {
      g.fillStyle = '#e8dcc0'
      g.fillRect(0, 0, 64, 64)
      g.fillStyle = '#2a1410'
      const spots: Record<number, [number, number][]> = {
        1: [[32, 32]], 2: [[18, 18], [46, 46]], 3: [[16, 16], [32, 32], [48, 48]],
        4: [[18, 18], [46, 18], [18, 46], [46, 46]], 5: [[16, 16], [48, 16], [32, 32], [16, 48], [48, 48]],
        6: [[18, 14], [46, 14], [18, 32], [46, 32], [18, 50], [46, 50]],
      }
      for (const [x, y] of spots[n]) { g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill() }
    }
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.35 })
  }
  const dieFaces = [1, 6, 2, 5, 3, 4].map(pips)
  for (const [x, z, turn] of [[0.3, 1.05, 0.4], [0.52, 1.22, 1.1]] as const) {
    const die = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.13), dieFaces)
    die.position.set(x, 0.065, z)
    die.rotation.y = turn
    scene.add(die)
  }
  const dust = motes(160, [6, 2.4, 4], [0, 1.2, -0.4], 0xffd9a0, 0.025, 0.05)
  scene.add(dust.points)

  const loader = new GLTFLoader()
  const place = (obj: THREE.Object3D, x: number, z: number, turn = 0) => {
    obj.position.set(x, 0, z)
    obj.rotation.y = turn
    scene.add(obj)
    return obj
  }
  const props = loader.loadAsync(ASSETS + 'table-props.glb').then((gltf) => {
    const get = (name: string) => gltf.scene.getObjectByName(name)!
    const triple = place(fit(get('candles_triple'), 1.1), -2, -1.15, 0.3)
    const single = place(fit(get('candlestick'), 0.5), 2.05, -0.75)
    place(fit(get('books'), 0.42), -2.45, 0.35, 0.5)
    place(fit(get('scroll'), 0.75, 'max'), 0.15, 1.35, 0.35)
    place(fit(get('chalice'), 0.4), 0.8, -0.6)
    place(fit(get('coins'), 0.4, 'max'), 1.25, 1.75, 0.4)
    place(fit(get('key'), 0.32, 'max'), -0.55, 1.3, 0.9)
    place(fit(get('wolf'), 0.5), 0.3, -1.3, -0.7)
    place(fit(get('marionette'), 0.8), -1.05, -1.45, 0.35)
    place(fit(get('ragdoll'), 0.5, 'max'), -1.85, 1.0, 2.2) // lying where someone left it
    const wand = place(fit(get('wand'), 0.45, 'max'), -1.3, 1.45, 1.1)
    wand.rotation.z = Math.PI / 2 // lying on the table
    wand.position.y = 0.025
    place(fit(get('potion_red'), 0.3), -2.6, -0.45, 0.2)
    place(fit(get('potion_green'), 0.24), -2.3, -0.7, -0.4)
    place(fit(get('coin'), 0.14, 'max'), 0.65, 1.55, 0.3)
    const loose = [place(fit(get('candle_a'), 0.3), -0.15, -0.8), place(fit(get('candle_b'), 0.22), -1.75, -0.15)]
    for (const c of loose) {
      const tip = candleTips(c, 1)[0]
      const f = flame()
      f.scale.multiplyScalar(0.8)
      f.position.copy(tip).add(new THREE.Vector3(0, 0.06, 0))
      const glow = new THREE.PointLight(0xff9a40, 0.8, 2.5, 2)
      glow.position.copy(tip).add(new THREE.Vector3(0, 0.15, 0))
      flames.push(f)
      smallLights.push(glow)
      scene.add(f, glow)
    }
    shadows(scene)
    for (const [stick, n, light] of [[triple, 3, candleLights[0]], [single, 1, candleLights[1]]] as const) {
      const tips = candleTips(stick, n)
      for (const tip of tips) {
        const f = flame()
        f.position.copy(tip).add(new THREE.Vector3(0, 0.08, 0))
        flames.push(f)
        scene.add(f)
      }
      const mid = tips.reduce((a, b) => a.add(b), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, tips.length))
      light.position.copy(mid).add(new THREE.Vector3(0, 0.25, 0))
    }
  })
  const crown = loader.loadAsync(ASSETS + 'private/crown.glb').then(
    (gltf) => {
      place(fit(gltf.scene, 0.36), 1.3, -1.3, 0.4)
      shadows(gltf.scene)
    },
    () => {}, // not in this copy: no crown
  )

  shadows(grimoire.group)
  shadows(hand)
  shadows(pawns)
  shadows(scene) // the dice, and anything else already on the table
  top.castShadow = false

  let open = 0
  let lift = 0
  let lastHover: PathId | null = null
  return {
    scene,
    camera: { position: [0, 2.8, 5.3], look: [0, 0.35, -0.6], fov: 42 },
    targets: { storyteller: bookTarget, player: handTarget },
    // (A file that can't be had leaves the table without it.)
    ready: Promise.allSettled([...pictures, props, crown]).then(() => {}),
    setup: (renderer) => {
      const pmrem = new THREE.PMREMGenerator(renderer)
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
      scene.environmentIntensity = 0.18
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = THREE.PCFSoftShadowMap
      renderer.toneMappingExposure = 1.15
      pmrem.dispose()
    },
    update: (t, dt, hover, emit) => {
      // The cards are picked up and put down (the sound follows).
      if (hover !== lastHover) {
        if (hover === 'player') emit('cards-in')
        else if (lastHover === 'player') emit('cards-out')
        lastHover = hover
      }
      open = approach(open, hover === 'storyteller' ? 1 : 0, dt, 3)
      lift = approach(lift, hover === 'player' ? 1 : 0, dt, 3)
      grimoire.setOpen(open)
      bookLight.intensity = open * 2.5
      cards.forEach((c, k) => {
        c.rotation.y = (k - 2) * (0.2 + lift * 0.14)
        c.position.y = lift * (0.06 + k * 0.012)
        c.rotation.x = lift * 0.45 // the far ends rise towards you
      })
      pawns.children.forEach((p, i) => { p.position.y = lift * Math.max(0, Math.sin(t * 5 + i * 0.9)) * 0.05 })
      handLight.intensity = lift * 2
      const flicker = (k: number) => 0.92 + Math.sin(t * (8 + k) + k * 2) * 0.05 + Math.sin(t * (21 + k) + k) * 0.03
      candleLights[0].intensity = (3.5 + open * 1.5) * flicker(0)
      candleLights[1].intensity = (1.8 + lift * 1.2) * flicker(1)
      smallLights.forEach((l, i) => { l.intensity = 0.8 * flicker(i + 2) })
      key.intensity = 28 * (0.97 + Math.sin(t * 7) * 0.02 + Math.sin(t * 17) * 0.01) // the candelabra's glow, steadier
      flames.forEach((fl, i) => fl.scale.set(0.09, 0.2 * (0.9 + Math.sin(t * (9 + i) + i * 2) * 0.1), 1))
      dust.update(t, dt)
    },
  }
}
