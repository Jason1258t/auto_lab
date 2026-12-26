import { framing, lighting, spring } from './dynamics'

test('daylight wraps at midnight and the lamp gets brighter at night', () => {
  const night = lighting(0)
  const day = lighting(13)
  expect(lighting(24).direction).toBeCloseTo(night.direction)
  expect(day.sun).toBeGreaterThan(night.sun)
  expect(day.lamp).toBeLessThan(night.lamp)
  expect(lighting(7).day).toBeGreaterThan(night.day)
  expect(lighting(7).day).toBeLessThan(day.day)
})

test.each([0.38, 0.75, 1, 1.55])('frames the desk and chair at aspect ratio %s', ratio => {
  const { left, right, top } = framing(ratio)
  expect((right - left) / (top * 2)).toBeCloseTo(ratio)
  expect(left).toBeLessThan(-10)
  expect(right).toBeGreaterThan(10)
  expect(top).toBeGreaterThan(11)
})

test.each([15, 30, 60])('a paper stays near its place and settles at %s fps', fps => {
  let state = spring(0, 12, 1 / fps)
  expect(state.offset).toBeGreaterThan(0)
  for (let i = 0; i < fps * 3; i++) {
    state = spring(state.offset, state.velocity, 1 / fps)
    expect(Math.abs(state.offset)).toBeLessThanOrEqual(0.42)
  }
  expect(state.offset).toBeCloseTo(0, 3)
})
