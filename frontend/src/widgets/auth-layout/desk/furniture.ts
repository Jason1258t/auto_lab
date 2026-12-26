import * as T from 'three'
import { box, disc, group, oval, print, randomSequence, ring, shade, texture, type Palette } from './shapes'

const floorZ = -7.5

function floor(root: T.Object3D, p: Palette) {
  const rand = randomSequence(128)
  const map = texture(1024, 1024, c => {
    c.fillStyle = p.shell
    c.fillRect(0, 0, 1024, 1024)
    for (let i = 0; i < 10; i++) {
      const y = i * 102.4
      c.fillStyle = p.ink
      c.globalAlpha = rand() * 0.09
      c.fillRect(0, y, 1024, 103)
      c.globalAlpha = 0.22
      c.fillRect(0, y, 1024, 2)
      c.fillRect(rand() * 1024, y, 2, 102)
      c.fillStyle = p.shell
      c.fillRect(0, y + 2, 1024, 2)
      c.fillStyle = p.ink
      for (let j = 0; j < 72; j++) {
        c.globalAlpha = rand() * 0.04
        c.fillRect(rand() * 1224 - 200, y + rand() * 102, rand() * 500, rand() * 3)
      }
    }
  })
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.set(10, 10)
  const floor = print(root, map, 0, 0, floorZ, 200, 200)
  floor.material.transparent = false
  floor.material.color.set(p.floor)

  const rug = group(root, -0.75, -4.7, floorZ + 0.01)
  shade(rug, p.glass, 20, 15).material.opacity = 0.25
  const fabric = texture(1024, 768, c => {
    c.beginPath()
    c.roundRect(0, 0, 1024, 768, 48)
    c.clip()
    c.fillStyle = p.shell
    c.fillRect(0, 0, 1024, 768)
    c.strokeStyle = p.ink
    c.globalAlpha = 0.2
    for (const i of [25, 36]) {
      c.lineWidth = i === 25 ? 4 : 2
      c.beginPath()
      c.roundRect(i, i, 1024 - i * 2, 768 - i * 2, 32)
      c.stroke()
    }
    for (let i = 0; i < 90000; i++) {
      c.globalAlpha = rand() * 0.12
      c.fillStyle = i % 2 ? p.glass : p.shell
      c.fillRect(rand() * 1024, rand() * 768, 1, 3)
    }
  })
  const mat = print(rug, fabric, 0, 0, 0.045, 20, 15)
  mat.material.alphaTest = 0.5
  mat.material.transparent = false
  return { floor, mat }
}

function chair(root: T.Object3D, p: Palette) {
  const seat = group(root, 0.55, -8.08, floorZ + 0.08, -1.34)
  shade(seat, p.glass, 5.8, 5.7, true).material.opacity = 0.38
  for (let i = 0; i < 5; i++) {
    const spoke = group(seat, 0, 0, 0, i * Math.PI * 0.4)
    box(spoke, p.ink, 0, 1.48, 0.89, 0.38, 3.2, 0.31, 0.14).rotation.x = -0.12
    disc(spoke, p.ink, 0, 2.92, 0.6, 0.16, 0.48)
    disc(spoke, p.glass, 0, 2.92, 0.36, 0.36, 0.49).rotation.y = Math.PI / 2
    disc(spoke, p.metal, 0, 2.92, 0.36, 0.16, 0.51).rotation.y = Math.PI / 2
  }
  disc(seat, p.ink, 0, 0, 1.44, 0.44, 1.24)
  disc(seat, p.metal, 0, 0, 2.46, 0.29, 1.1)
  box(seat, p.ink, 0, 0, 3.09, 4.92, 4.5, 0.74, 0.36)
  box(seat, p.chair, 0, 0.13, 3.66, 5.08, 4.88, 1.04, 0.32)
  for (const side of [-1, 1]) {
    const arm = group(seat, side * 2.73, 0, 3.04)
    box(arm, p.ink, -side * 0.46, 0, 0, 1.28, 0.78, 0.36, 0.17)
    box(arm, p.ink, 0, 0, 1.08, 0.36, 0.78, 2.4, 0.17)
    box(arm, p.ink, 0, 0, 2.33, 0.69, 3.24, 0.49, 0.24)
  }
  const back = group(seat, 0, -2.29, 3.25)
  back.rotation.x = 0.14
  box(back, p.ink, 0, -0.11, 1.24, 1.35, 0.58, 3.63, 0.28)
  box(back, p.ink, 0, -0.08, 3.75, 4.99, 0.82, 5.82, 0.4)
  box(back, p.chair, 0, 0.23, 3.76, 5.13, 1.11, 5.87, 0.32)
  box(back, p.chair, 0, 0.67, 2.33, 4.76, 1.04, 1.61, 0.32)
  for (const x of [-1.22, 0, 1.22]) {
    box(back, p.ink, x, 0.794, 4.41, 0.05, 0.05, 2.78, 0.014)
  }
}

function lamp(root: T.Object3D, p: Palette) {
  const base = group(root, 6.89, 3.07, 0.01)
  shade(base, p.glass, 2.26, 1.87)
  box(base, p.ink, 0, 0, 0.105, 2.19, 1.84, 0.2, 0.08)
  disc(base, p.metal, 0.53, -0.41, 0.22, 0.14, 0.06)
  box(base, p.ink, 0, 0.18, 2.96, 0.22, 0.32, 5.76, 0.04)
  const head = group(base, 0, 0.18, 5.85, 0.29)
  box(head, p.ink, -2.13, 0, 0, 4.54, 0.59, 0.26, 0.07)
  box(head, new T.MeshBasicMaterial({ color: p.foam }), -2.25, 0, -0.13, 4.05, 0.49, 0.08, 0.03)
  const bulb = new T.PointLight(p.dusk, 0, 13)
  bulb.position.set(-2.45, -0.18, -0.46)
  head.add(bulb)
  return bulb
}

export function furniture(root: T.Object3D, p: Palette) {
  const { floor: boards, mat } = floor(root, p)
  chair(root, p)
  const base = group(root, 0, 0, floorZ + 0.08)
  shade(base, p.glass, 16, 8).material.opacity = 0.24
  for (const y of [-3.34, 3.34]) {
    box(base, p.ink, -7.22, y, 3.39, 0.52, 0.52, 6.76, 0.1)
  }
  box(base, p.ink, -7.22, 0, 0.28, 0.53, 7.19, 0.52, 0.11)
  const unit = group(base, 5.83, 0, 0)
  shade(unit, p.glass, 4.51, 7.9)
  box(unit, p.ink, 0, 0, 0.4, 3.86, 7.33, 0.78, 0.1)
  box(unit, p.shell, 0, 0, 3.6, 4.28, 7.7, 6.24, 0.14)
  for (const z of [1.62, 3.61, 5.6]) {
    box(unit, p.paper, 0, -3.88, z, 4.04, 0.24, 1.88, 0.1)
    box(unit, p.ink, 0, -4.05, z + 0.27, 1.44, 0.18, 0.18, 0.085)
  }
  box(root, p.wood, 0, 0, -0.42, 16.9, 9.16, 0.64, 0.22)
  box(root, p.foam, 0, 0, -0.144, 16.93, 9.19, 0.28, 0.15)
  return { boards, mat, lamp: lamp(root, p) }
}

export function plant(root: T.Object3D, p: Palette) {
  const pot = group(root, -10.92, 3.47, floorZ + 0.08)
  shade(pot, p.glass, 4.7, 4.7, true)
  disc(pot, p.paper, 0, 0, 1.98, 2.02, 3.94, 1.56)
  ring(pot, p.shell, 0, 0, 3.9, 1.98, 0.13)
  disc(pot, p.coffee, 0, 0, 3.957, 1.95, 0.05)
  for (let i = 0; i < 19; i++) {
    const leaf = group(pot, 0, 0, 3.91, i * 2.4)
    // Keep the leaves on the desk side upright.
    leaf.rotation.order = 'ZXY'
    leaf.rotation.x = Math.max(0.58 + i * 0.042, -Math.sin(leaf.rotation.z) > 0.45 ? 1.31 : 0)
    const length = 4.8 + i * 0.122
    oval(leaf, i % 3 === 0 ? p.pine : p.leaf, 0, length * 0.63, 0, 0.95, length * 0.41, 0.21)
    oval(leaf, p.pine, 0, length * 0.43, 0.17, 0.052, length * 0.46, 0.052)
  }
}
