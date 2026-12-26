import { MathUtils } from 'three'

export function lighting(hour: number) {
  const phase = hour * Math.PI / 12
  const elevation = Math.cos(phase - 13 * Math.PI / 12)
  const day = MathUtils.smoothstep(elevation, -0.36, 0.48)
  return {
    day,
    noon: Math.max(0, elevation),
    fill: 1.53 + 0.13 * day,
    sun: 1.41 + 0.55 * day,
    lamp: 7 + 49 * (1 - day),
    direction: 4 + 3 * Math.sin(phase),
  }
}

export function framing(ratio: number) {
  const width = MathUtils.clamp(22.6 * ratio, 21.8, 42)
  return { left: -width / 2, right: width / 2, top: width / ratio / 2 }
}

// A damped spring limits how far a fast swipe can move a sheet.
export function spring(offset: number, velocity: number, dt: number) {
  const speed = (velocity - offset * 22 * dt) * Math.exp(-7 * dt)
  const next = MathUtils.clamp(offset + speed * dt, -0.42, 0.42)
  return { offset: next, velocity: speed }
}
