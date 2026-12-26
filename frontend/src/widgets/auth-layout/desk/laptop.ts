import { MeshBasicMaterial } from 'three'
import type { Object3D } from 'three'
import { box, group, oval, print, randomSequence, shade, texture, type Palette } from './shapes'

// A surface plot echoes the home page.
function wallpaper(p: Palette) {
  return texture(1280, 740, (c) => {
    const random = randomSequence(42)
    const sky = c.createLinearGradient(0, 0, 0, 740)
    sky.addColorStop(0, p.glass)
    sky.addColorStop(1, p.blue)
    c.fillStyle = sky
    c.beginPath()
    c.roundRect(0, 0, 1280, 740, 22)
    c.clip()
    c.fillRect(0, 0, 1280, 740)
    c.fillStyle = p.shell
    for (let i = 0; i < 55; i++) {
      const x = random() * 1280, y = random() * 580, r = random() * 1.9
      c.globalAlpha = 0.25 + random() * 0.75
      c.fillRect(x, y, r, r)
      if (i % 25 === 0) {
        c.fillRect(x - 6, y, 14, 2)
        c.fillRect(x, y - 6, 2, 14)
      }
    }
    c.globalAlpha = 1
    c.strokeStyle = p.metal
    c.globalAlpha = 0.28
    c.lineWidth = 2
    for (let x = 0; x < 1280; x += 64) c.strokeRect(x, 0, 64, 740)
    for (let y = 0; y < 740; y += 64) c.strokeRect(0, y, 1280, 64)
    c.globalAlpha = 1
    for (let j = 0; j < 31; j++) {
      c.beginPath()
      for (let x = 0; x <= 1280; x += 8) {
        const peak = Math.exp(-(((x - 712 - j * 7) / 187) ** 2 + ((j - 9) / 11) ** 2))
        const y = 345 + 16 * j + 66 * Math.cos(x / 145 + j / 9) - 381 * peak
        c.lineTo(x, y)
      }
      c.lineTo(1280, 950)
      c.lineTo(0, 950)
      c.fillStyle = p.ink
      c.fill()
      c.strokeStyle = j % 4 === 0 ? p.cyan : p.metal
      c.lineWidth = 2
      c.stroke()
    }
  })
}

function keys(p: Palette) {
  return texture(1440, 540, (c) => {
    c.fillStyle = p.glass
    c.fillRect(0, 0, 1440, 540)
    c.font = '26px sans-serif'
    c.textAlign = 'center'
    const rows = ['◌☀☼▤⌕◉☾◀Ⅱ▶◁⊖⊕◍', '1234567890−+=⌫', '⇥QWERTYUIOP[]', '⇪ASDFGHJKL:↵', '⇧ZXCVBNM,./⇧', '◎⌃⌥⌘ ⌘⌥◀▲▶']
    rows.forEach((row, i) => {
      let x = 0
      const y = i * 90
      for (const [k, letter] of [...row].entries()) {
        const width = 102 + (i === 5 ? (letter === ' ' ? 420 : 0)
          : (k === 0 || k === row.length - 1) ? (1440 - row.length * 102) / 2 : 0)
        c.beginPath()
        c.roundRect(x + 5, y + 4, width - 10, 81, 13)
        c.fillStyle = p.ink
        c.fill()
        c.strokeStyle = p.metal
        c.globalAlpha = 0.34
        c.lineWidth = 2
        c.stroke()
        c.globalAlpha = 1
        c.fillStyle = p.shell
        c.fillText(letter, x + width / 2, y + 54)
        x += width
      }
    })
  })
}

export function laptop(root: Object3D, p: Palette) {
  const base = group(root, -1.03, -0.85, 0.01, -0.085)
  base.scale.setScalar(1.02)
  shade(base, p.glass, 6, 3.9)
  box(base, p.metal, 0, 0, 0.14, 5.94, 3.86, 0.24, 0.12)
  box(base, p.ink, 0, 1.84, 0.27, 5.4, 0.14, 0.13, 0.06)
  box(base, p.glass, 0, 0.59, 0.27, 5.32, 2.08, 0.05, 0.03)
  print(base, keys(p), 0, 0.59, 0.299, 5.27, 2.02)
  box(base, p.night, 0, -1.16, 0.252, 2.32, 1.21, 0.03, 0.02)
  box(base, p.metal, 0, -1.16, 0.26, 2.294, 1.184, 0.02, 0.01)
  const lid = group(base, 0, 1.86, 0.29)
  lid.rotation.x = 1.17
  box(lid, p.metal, 0, 1.78, 0, 5.94, 3.56, 0.15, 0.075)
  box(lid, p.glass, 0, 1.78, 0.07, 5.89, 3.51, 0.08, 0.04)
  print(lid, wallpaper(p), 0, 1.82, 0.115, 5.66, 3.18, false)
  oval(lid, new MeshBasicMaterial({ color: p.night }), 0, 3.474, 0.111, 0.028)
}
