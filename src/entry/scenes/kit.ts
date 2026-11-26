import * as THREE from 'three'

// Small pieces for the welcome screen's table: a soft glow, drifting dust, the moon, the grimoire
// itself. Nothing here loads a file: textures are drawn on the fly.

/** A soft round glow (white in the middle, clear at the edge), for flames, moons and motes. */
export function softTexture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(0.35, 'rgba(255,255,255,0.45)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(c)
}

/** Points drifting slowly (dust, motes, fireflies, embers). `rise` > 0 drifts up. */
export function motes(count: number, box: [number, number, number], center: [number, number, number], color: number, size: number, rise: number, twinkle = false): { points: THREE.Points; update: (t: number, dt: number) => void } {
  const pos = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    pos[i * 3] = center[0] + (Math.random() - 0.5) * box[0]
    pos[i * 3 + 1] = center[1] + (Math.random() - 0.5) * box[1]
    pos[i * 3 + 2] = center[2] + (Math.random() - 0.5) * box[2]
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  const mat = new THREE.PointsMaterial({ color, size, map: softTexture(), transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending })
  const points = new THREE.Points(geo, mat)
  const top = center[1] + box[1] / 2
  const bottom = center[1] - box[1] / 2
  return {
    points,
    update: (t, dt) => {
      const p = geo.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < count; i++) {
        let y = p.getY(i) + rise * dt
        if (y > top) y = bottom
        if (y < bottom) y = top
        p.setY(i, y)
        p.setX(i, p.getX(i) + Math.sin(t * 0.4 + i) * 0.12 * dt) // (per second, not per frame)
      }
      p.needsUpdate = true
      if (twinkle) mat.opacity = 0.55 + Math.sin(t * 2.3) * 0.25
    },
  }
}

/** A moon: a pale disc with a wide halo. */
export function moon(radius: number, color = 0xa8afbf): THREE.Group {
  const g = new THREE.Group()
  const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 48), new THREE.MeshBasicMaterial({ color, fog: false }))
  // A flat panel facing the room: a sprite turns to the camera, and its top would tilt behind the sky.
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: softTexture(), color: 0x9fb4ff, transparent: true, opacity: 0.4, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }))
  halo.scale.set(radius * 7, radius * 7, 1)
  halo.position.z = -0.2 // just behind the disc, so the two never fight over which is in front
  g.add(halo, disc)
  return g
}

/** A book lying open or shut: `setOpen(0)` closed, `setOpen(1)` open with light rising off the pages. */
export function book(w: number, d: number, coverColor: number, glowColor = 0xffd9a0, coverMaterial?: THREE.Material): { group: THREE.Group; covers: [THREE.Mesh, THREE.Mesh]; setOpen: (v: number) => void } {
  const c = 0.03
  const p = 0.05
  const cover = coverMaterial ?? new THREE.MeshStandardMaterial({ color: coverColor, roughness: 0.6, metalness: 0.15 })
  const paper = new THREE.MeshStandardMaterial({ color: 0xeadfc4, roughness: 0.95 })
  const group = new THREE.Group()
  const leftCover = new THREE.Mesh(new THREE.BoxGeometry(w, c, d), cover)
  leftCover.position.set(-w / 2, c / 2, 0)
  const leftPages = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, p, d * 0.92), paper)
  leftPages.position.set(-w / 2, c + p / 2, 0)
  // The right half turns about the spine, at the height of the page tops, so it closes onto the left.
  const right = new THREE.Group()
  right.position.y = c + p
  const rightCover = new THREE.Mesh(new THREE.BoxGeometry(w, c, d), cover)
  rightCover.position.set(w / 2, -p - c / 2, 0)
  const rightPages = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, p, d * 0.92), paper)
  rightPages.position.set(w / 2, -p / 2, 0)
  right.add(rightCover, rightPages)
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTexture(), color: glowColor, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }))
  glow.position.y = 0.25
  glow.scale.set(w * 3, w * 1.6, 1)
  group.add(leftCover, leftPages, right, glow)
  return {
    group,
    covers: [leftCover, rightCover],
    setOpen: (v) => {
      right.rotation.z = (1 - v) * Math.PI * 0.995 + v * 0.06
      glow.material.opacity = v * 0.9
    },
  }
}

/** Ease a value toward a target, frame-rate independent. */
export const approach = (value: number, target: number, dt: number, speed = 4) => value + (target - value) * (1 - Math.exp(-dt * speed))
