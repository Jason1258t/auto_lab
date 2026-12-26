import * as T from 'three'
import { box, disc, group, oval, print, ring, shade, texture, type Palette } from './shapes'

export function robot(root: T.Object3D, p: Palette) {
  const bot = group(root, 3.92, 1.76, 0.01, 0.18)
  bot.scale.setScalar(1.13)
  shade(bot, p.glass, 2.38, 2.04, true)
  const suit = new T.MeshPhongMaterial({ color: p.shell, shininess: 28, specular: p.ink })
  const glow = new T.MeshBasicMaterial({ color: p.cyan })
  oval(bot, suit, 0, -0.24, 0.63, 0.76, 0.75, 0.66)
  for (const side of [-1, 1]) {
    oval(bot, p.ink, side * 0.75, -0.25, 0.59, 0.19, 0.25, 0.23)
    oval(bot, suit, side * 0.89, -0.44, 0.58, 0.22, 0.39, 0.24).rotation.z = side * 0.42
    box(bot, suit, side * 0.39, -0.92, 0.34, 0.61, 0.73, 0.61, 0.26)
    oval(bot, p.ink, side * 0.39, -1.253, 0.33, 0.208, 0.044, 0.18)
  }
  const badge = group(bot, 0, -0.844, 1)
  badge.rotation.x = 0.93
  disc(badge, p.blue, 0, 0, 0, 0.124, 0.034)
  disc(badge, glow, 0, 0, 0.02, 0.059, 0.02)

  const head = group(bot, 0, 0.17, 1.5)
  head.rotation.x = 0.6
  box(head, suit, 0, 0, 0, 2.17, 1.61, 1.37, 0.32)
  const glass = new T.MeshPhongMaterial({ color: p.glass, specular: p.ink, shininess: 29 })
  box(head, glass, 0, -0.03, 0.48, 1.91, 1.31, 0.56, 0.28)
  const face = group(head, 0, -0.05, 0.77)
  const eyes = [-1, 1].map((side) => {
    oval(head, p.blue, side * 1.069, 0, 0, 0.18, 0.39, 0.4)
    oval(head, suit, side * 1.183, 0, 0, 0.12, 0.29, 0.3)
    const halo = print(face, texture(64, 64, c => {
      const g = c.createRadialGradient(32, 32, 0, 32, 32, 32)
      g.addColorStop(0, p.cyan)
      g.addColorStop(1, p.cyan + '00')
      c.fillStyle = g
      c.fillRect(0, 0, 64, 64)
    }), side * 0.373, 0.08, 0.01, 0.51, 0.74, false)
    halo.material.opacity = 0.36
    return box(face, glow, side * 0.373, 0.08, 0.021, 0.152, 0.346, 0.152, 0.076)
  })
  const smile = ring(face, glow, 0, -0.034, 0.01, 0.138, 0.025, 2.28)
  smile.rotation.z = Math.PI * 1.5 - 1.14
  const antenna = group(head, 0.5, 0.65, 0, -0.24)
  disc(antenna, p.ink, 0, 0.26, 0, 0.045, 0.6).rotation.x = -Math.PI / 2
  oval(antenna, p.coral, 0, 0.58, 0, 0.15)

  const gaze = new T.Vector2()
  return (time: number, target: T.Vector2) => {
    gaze.lerp(target, 0.09)
    head.rotation.z = 0.1 + Math.sin(time * 0.88) * 0.062 + gaze.x * 0.13
    head.rotation.y = -0.13 + gaze.x * 0.22
    head.rotation.x = 0.97 + Math.sin(time * 1.46) * 0.036 - gaze.y * 0.18
    head.position.z = 1.5 + Math.sin(time * 1.46) * 0.035
    face.position.x = gaze.x * 0.077
    face.position.y = -0.05 + gaze.y * 0.065
    const blink = Math.min(1, Math.abs((time % 4.8) - 3.62) * 8)
    for (const eye of eyes) eye.scale.y = 0.12 + blink * 0.88
  }
}
