import { chooseDust, figures } from './figures'
import { displace } from './particles'

it('leaves half of visits empty and never draws more than two figures', () => {
  const counts = [0, 0, 0]
  for (let i = 0; i < 100; i++) {
    const scene = chooseDust(() => i / 100)
    counts[scene.length]++
    if (scene.length === 2) {
      expect(scene[0].figure).not.toBe(scene[1].figure)
      expect(scene[0].left).not.toBe(scene[1].left)
    }
  }
  expect(counts).toEqual([50, 35, 15])
})

it('can pick every composition on either side', () => {
  const all = Object.values(figures)
  expect(all.length).toBeGreaterThanOrEqual(5)
  for (const [index, figure] of all.entries()) {
    for (const side of [0, 0.9]) {
      const rolls = [0.6, side, (index + 0.5) / all.length]
      const [drawing] = chooseDust(() => rolls.shift() ?? 0)
      expect(drawing.figure).toBe(figure)
      expect(drawing.left).toBe(side === 0)
    }
  }
})

it('scatters nearby particles, including a direct hit, then settles at the same origin', () => {
  const grain = { x: 30, y: 40, dx: 0, dy: 0, phase: 1 }
  displace(grain, { x: 80, y: 40 }, 0.05)
  expect(grain.dx).toBe(0)
  expect(grain.dy).toBe(0)
  displace(grain, { x: 30, y: 40 }, 0.05)
  expect(Math.hypot(grain.dx, grain.dy)).toBeGreaterThan(20)
  for (let i = 0; i < 40; i++) displace(grain, null, 0.05)
  expect(Math.hypot(grain.dx, grain.dy)).toBeLessThan(0.1)
  expect(grain).toMatchObject({ x: 30, y: 40 })
})
