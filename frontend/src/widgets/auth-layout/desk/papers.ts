import type { Object3D } from 'three'
import { box, disc, group, print, randomSequence, ring, shade, texture, type Palette, type Pen } from './shapes'

function stroke(c: Pen, d: string, color: string, width = 4) {
  c.lineWidth = width
  c.strokeStyle = color
  c.lineCap = 'round'
  c.stroke(new Path2D(d))
}

function report(p: Palette, index: number) {
  return texture(600, 800, (c) => {
    const random = randomSequence(index + 54)
    const series = [p.blue, p.coral, p.leaf]
    c.fillStyle = p.paper
    c.fillRect(0, 0, 600, 800)
    c.fillStyle = series[index]
    c.fillRect(50, 54, 68, 11)
    c.fillStyle = p.ink
    c.fillRect(50, 91, 348, 18)
    for (let i = 0; i < 4; i++) c.fillRect(50, 135 + i * 19, 336 + random() * 164, 5)
    c.fillStyle = p.metal
    for (let i = 0; i < 6; i++) c.fillRect(50, 250 + i * 40, 490, 2)
    if (index === 0) {
      series.forEach((color, i) => {
        let path = 'M50 450'
        for (let x = 0; x < 495; x += 11) {
          const y = 425 - x * (0.32 - i * 0.095) + Math.sin(x / 32 + i) * 23 + random() * 28
          path += ' L' + (50 + x) + ' ' + y
          if (x % 55 === 0) {
            c.fillStyle = color
            c.fillRect(45 + x, y - 5, 10, 10)
          }
        }
        stroke(c, path, color, 5)
      })
    } else {
      for (let i = 0; i < 12; i++) {
        c.fillStyle = series[i % 3]
        c.fillRect(60 + i * 40, 450, 28, -40 - random() * 160)
      }
    }
    for (const x of [50, 312]) {
      c.fillStyle = p.ink
      c.fillRect(x, 512, 122, 11)
      for (let i = 0; i < 11; i++) c.fillRect(x, 550 + i * 19, 155 + random() * 75, 4)
    }
  })
}

function notes(p: Palette) {
  return texture(600, 760, (c) => {
    const random = randomSequence(98)
    c.fillStyle = p.paper
    c.fillRect(0, 0, 600, 760)
    c.fillStyle = p.metal
    for (let x = 30; x < 600; x += 20) {
      for (let y = 20; y < 760; y += 20) c.fillRect(x, y, 3, 3)
    }
    // Ink sketches and a highlighted line of handwriting.
    stroke(c, 'M82 103L303 98', p.gold, 22)
    for (const [x, y, length] of [[85, 97, 202], [88, 158, 390], [90, 202, 320],
      [337, 292, 165], [337, 337, 190], [85, 485, 330], [85, 537, 384], [85, 590, 226]]) {
      let d = 'M' + x + ' ' + y
      for (let i = 0; i < length; i += 13) {
        d += 'q' + (9 + random() * 20) + ' ' + (-10 - random() * 40) + ' 8 0l5 -1'
        if (random() < 0.12) d += 'm16 0'
      }
      stroke(c, d, p.ink, 4)
    }
    c.strokeStyle = p.blue
    c.lineWidth = 5
    for (const angle of [-1.04, 0.02, 1.07]) {
      c.beginPath()
      c.ellipse(185, 337, 104, 35, angle, 0, Math.PI * 2)
      c.stroke()
    }
    c.fillStyle = p.coral
    c.beginPath()
    c.arc(185, 337, 15, 0, Math.PI * 2)
    c.fill()
    stroke(c, 'M380 376q-28 38 -98 24l21 -15m-21 15l13 22 M453 86l19 18 42 -55', p.coral, 6)
  })
}

function pencil(parent: Object3D, p: Palette, color: string) {
  const pen = group(parent, 0, 0, 0.1)
  pen.rotation.x = Math.PI / 2
  disc(pen, color, 0, 0, 0, 0.096, 2.45)
  disc(pen, p.metal, 0, 0, -1.18, 0.102, 0.22)
  disc(pen, p.coral, 0, 0, -1.37, 0.094, 0.18)
  disc(pen, p.foam, 0, 0, 1.376, 0.028, 0.31, 0.096)
  disc(pen, p.ink, 0, 0, 1.58, 0.004, 0.12, 0.03)
}

export function stationery(root: Object3D, p: Palette) {
  const book = group(root, 3.73, -2.07, 0.015, 0.13)
  book.scale.setScalar(0.78)
  shade(book, p.glass, 3.68, 4.65)
  box(book, p.blue, 0, 0, 0.07, 3.68, 4.65, 0.13, 0.06)
  box(book, p.paper, 0, 0, 0.21, 3.5, 4.44, 0.2, 0.07)
  print(book, notes(p), 0, 0, 0.315, 3.46, 4.4)
  for (let i = -7; i <= 7; i++) {
    const y = i * 0.29
    disc(book, p.ink, -1.57, y, 0.313, 0.052, 0.012)
    ring(book, p.ink, -1.75, y, 0.24, 0.18, 0.028).rotation.x = Math.PI / 2
  }
  for (const [i, color] of [p.coral, p.gold, p.leaf].entries()) {
    box(book, color, 1.82, 1.68 - i * 0.46, 0.18, 0.32, 0.38, 0.05, 0.02)
  }
  pencil(group(book, 1.19, -0.12, 0.33, -0.17), p, p.blue)
  pencil(group(root, -2.98, -3.58, 0.02, 1.48), p, p.gold)

  return [[-6.06, -1.59, 0.16], [-6.19, -0.96, -0.21], [-6.44, -0.31, 0.14]].map(([x, y, angle], i) => {
    const sheet = group(root, x, y, 0.094 - i * 0.031, angle)
    sheet.scale.setScalar(0.87)
    const shadow = shade(sheet, p.glass, 3.22, 4.22)
    shadow.position.set(0.05, -0.05, 0.003)
    shadow.material.opacity = 0.5
    const paper = print(sheet, report(p, i), 0, 0, 0.01, 3.18, 4.24)
    paper.material.transparent = false
    if (i === 0) {
      const clip = texture(100, 220, c => {
        stroke(c, 'M19 97V46A32 32 0 0 1 83 46V172A25 25 0 0 1 33 172V61A16 16 0 0 1 65 61V154', p.coral, 13)
      })
      print(sheet, clip, 1.1, 1.935, 0.014, 0.246, 0.586).rotation.z = -0.19
    }
    return { sheet, paper, x, y, angle, vx: 0, vy: 0 }
  })
}
