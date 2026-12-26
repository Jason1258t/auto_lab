import * as T from 'three'
import { box, disc, group, print, randomSequence, ring, shade, texture, type Palette } from './shapes'

export function table(root: T.Object3D, p: Palette) {
  const rand = randomSequence(86)
  const grain = texture(1024, 512, c => {
    c.fillStyle = p.shell
    c.fillRect(0, 0, 1024, 512)
    c.fillStyle = p.wood
    for (let i = 0; i < 2500; i++) {
      c.globalAlpha = rand() * 0.12
      c.fillRect(rand() * 1524 - 500, rand() * 512, rand() * 512, rand() * 2)
    }
    c.globalAlpha = 1
    c.globalCompositeOperation = 'destination-in'
    c.beginPath()
    c.roundRect(0, 0, 1024, 512, 10)
    c.fill()
  })
  const desk = print(root, grain, 0, 0, 0, 16.68, 8.94)
  desk.material.transparent = false
  desk.material.alphaTest = 0.5
  desk.material.color.set(p.surface)
  const stack = group(root, -5.95, 2.78, 0.01, -0.08)
  shade(stack, p.glass, 3.55, 2.51)
  for (const [i, color] of [p.ink, p.coral, p.chair].entries()) {
    const book = group(stack, 0.09 * i, 0, i * 0.41, i === 1 ? 0.21 : 0)
    box(book, color, 0, 0, 0.21, 3.35, 2.24, 0.405, 0.09)
    box(book, p.paper, 0, 0.13, 0.21, 3.19, 2.04, 0.29, 0.045)
    for (const x of [-1.25, 1.25]) box(book, p.gold, x, -1.12, 0.22, 0.084, 0.02, 0.29, 0.01)
  }
  box(stack, p.foam, 0, 0.12, 1.242, 1.43, 0.44, 0.02, 0.01)
  return desk
}

export function coffee(root: T.Object3D, p: Palette) {
  const cup = group(root, 6.72, -1.67, 0.01, -0.5)
  shade(cup, p.glass, 2.32, 2.32, true)
  disc(cup, p.ink, 0, 0, 0.08, 1.14, 0.12)
  ring(cup, p.ink, 0, 0, 0.098, 1.11, 0.049)
  ring(cup, p.paper, 0.96, 0, 0.77, 0.395, 0.126).rotation.x = 0.92
  disc(cup, p.paper, 0, 0, 0.78, 0.936, 1.27, 0.79)
  ring(cup, p.shell, 0, 0, 1.41, 0.874, 0.072)
  const foam = texture(512, 512, c => {
    const g = c.createRadialGradient(232, 260, 100, 256, 256, 253)
    g.addColorStop(0, p.coffee)
    g.addColorStop(0.82, p.coffee)
    g.addColorStop(0.94, p.dusk)
    g.addColorStop(1, p.coffee)
    c.fillStyle = g
    c.fillRect(0, 0, 512, 512)
    const random = randomSequence(8)
    c.fillStyle = p.foam
    for (let i = 0; i < 240; i++) {
      const t = random() * Math.PI * 2, r = 220 + random() * 26
      c.beginPath()
      c.arc(256 + Math.sin(t) * r, 256 + Math.cos(t) * r, 1 + random() * 4, 0, 7)
      c.fill()
    }
  })
  const liquid = disc(cup, new T.MeshPhongMaterial({ map: foam }), 0, 0, 1.419, 0.818, 0.01)
  liquid.castShadow = false
  const mist = texture(64, 128, c => {
    c.filter = 'blur(6px)'
    c.strokeStyle = p.shell
    c.lineWidth = 9
    c.stroke(new Path2D('M32 111C60 73 4 68 33 16'))
  })
  const trails = [-1, 0, 1].map(i => {
    const trail = print(cup, mist, i * 0.32, 0.3, 1.55, 0.69, 1.8, false)
    trail.material.depthWrite = false
    trail.rotation.x = 0.78
    return trail
  })
  return (time: number) => trails.forEach((trail, i) => {
    const phase = (time * 0.33 + i / 3) % 1
    trail.position.set((i - 1) * 0.31 + Math.sin(time * 2 + i) * 0.09, 0.36 + phase * 0.43, 1.81 + phase)
    trail.material.opacity = Math.sin(phase * Math.PI) * 0.59
  })
}

export function dust(root: T.Object3D, p: Palette) {
  const rand = randomSequence(93)
  const points = Array.from({ length: 48 }, () =>
    new T.Vector3((rand() - 0.5) * 18, (rand() - 0.5) * 12, 0.5 + rand() * 6))
  const material = new T.PointsMaterial({
    color: p.foam, size: 2, transparent: true, opacity: 0.42, depthWrite: false,
  })
  const geometry = new T.BufferGeometry().setFromPoints(points)
  const motes = new T.Points(geometry, material)
  root.add(motes)
  return (time: number) => {
    motes.position.x = Math.sin(time * 0.41) * 0.38
    motes.position.z = Math.cos(time * 0.52) * 0.33
    motes.rotation.y = Math.sin(time * 0.24) * 0.12
  }
}
