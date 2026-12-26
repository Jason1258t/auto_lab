import type { Figure, Tone } from './figures'

type Point = { x: number; y: number }
type MovingPoint = Point & {
  dx: number
  dy: number
  phase: number
}
type Grain = MovingPoint & {
  radius: number
  alpha: number
  color: Tone
}

// The middle half of the canvas holds the drawing. Leave room for the burst.
function sample(figure: Figure, size: number) {
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  const grains: Grain[] = []
  const spacing = Math.min(3.4, Math.max(1.45, 205 / size))
  const radius = Math.max(69 / size, spacing * 0.41)
  const mask = document.createElement('canvas').getContext('2d')
  for (const color of ['ink', 'accent', 'spark'] as const) {
    const add = (x: number, y: number, scale: number, alpha: number) => {
      grains.push({
        x, y, dx: 0, dy: 0, color,
        phase: Math.random() * Math.PI * 2,
        radius: radius * scale * (0.65 + 0.65 * Math.random()),
        alpha: alpha * (0.6 + Math.random() * 0.4),
      })
    }

    // Jitter one grain per cell. Vary density and opacity across the surface
    // to leave a soft highlight at the upper left and shade the lower rim.
    const fill = figure.sand?.[color]
    if (fill && mask) {
      const area = new Path2D(fill)
      for (let row = 0; row < 100; row += spacing) {
        for (let col = 0; col < 100; col += spacing) {
          const x = col + Math.random() * spacing
          const y = row + Math.random() * spacing
          const shade = (0.4 * x + 0.6 * y) / 100
          if (Math.random() > 0.56 + shade * 0.55 || !mask.isPointInPath(area, x, y, 'evenodd')) continue
          add(x, y, 0.7 + shade * 0.58, 0.32 + shade * 0.5)
        }
      }
    }

    path.setAttribute('d', figure[color])
    const length = path.getTotalLength()
    for (let d = 0; d < length; d += spacing) {
      const { x, y } = path.getPointAtLength(d)
      add(x + Math.random() - 0.5, y + Math.random() - 0.5, color === 'spark' ? 1.4 : 1, color === 'ink' ? 0.68 : 0.9)
      if (Math.random() < 0.55) {
        const spread = 5 + Math.random() ** 3 * 24
        add(x + (Math.random() - 0.5) * spread, y + (Math.random() - 0.5) * spread, 0.84, 0.38)
      }
    }
  }
  return grains
}

export function displace(grain: MovingPoint, cursor: Point | null, seconds: number) {
  // Measure from the resting position so a still pointer keeps a stable gap.
  const x = cursor ? grain.x - cursor.x : 0
  const y = cursor ? grain.y - cursor.y : 0
  if (!cursor || x * x + y * y >= 48 ** 2) {
    if (!grain.dx && !grain.dy) return
    const decay = Math.exp(-seconds * 3.8)
    grain.dx *= decay
    grain.dy *= decay
    return
  }
  const distance = Math.hypot(x, y)
  const force = 1 - distance / 48
  const angle = Math.atan2(y, x) + Math.sin(grain.phase) * 0.8
  const push = force * (40 + 14 * Math.cos(grain.phase))
  const ease = 1 - Math.exp(-seconds * 19)
  grain.dx += (Math.cos(angle) * push - grain.dx) * ease
  grain.dy += (Math.sin(angle) * push - grain.dy) * ease
}

export function mountParticles(canvas: HTMLCanvasElement, figure: Figure) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  let grains: Grain[] = []
  let cursor: Point | null = null
  let visible = false
  let frame = 0
  let last = 0
  let time = 0
  let colors: Record<Tone, string>

  const draw = (seconds: number) => {
    const still = motion.matches
    ctx.clearRect(-50, -50, 200, 200)
    for (const grain of grains) {
      const { x, y, phase, color, radius, alpha } = grain
      displace(grain, cursor, seconds)
      const drift = still ? 0 : Math.sin(time + phase)
      const px = x + grain.dx + drift * 0.46
      const py = y + grain.dy + (still ? 0 : Math.sin(time * 0.7 + x / 30 + phase * 0.12) * 1.2)
      ctx.globalAlpha = alpha * (0.88 + drift * 0.12)
      ctx.fillStyle = colors[color]
      ctx.beginPath()
      ctx.arc(px, py, radius, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  function tick(now: number) {
    frame = requestAnimationFrame(tick)
    const elapsed = now - last
    if (elapsed < (cursor ? 15 : 48)) return
    last = now
    const seconds = Math.min(elapsed / 1000, 0.08)
    time += seconds
    draw(seconds)
  }

  function resetPointer() {
    cursor = null
  }

  function move(event: PointerEvent) {
    if (event.pointerType === 'touch') return
    const rect = canvas.getBoundingClientRect()
    const x = (event.clientX - rect.left) * 200 / rect.width - 50
    const y = (event.clientY - rect.top) * 200 / rect.height - 50
    cursor = x >= -40 && x <= 140 && y >= -40 && y <= 140 ? { x, y } : null
  }

  function stop() {
    cancelAnimationFrame(frame)
    window.removeEventListener('pointermove', move)
    window.removeEventListener('blur', resetPointer)
    window.removeEventListener('scroll', resetPointer)
    document.removeEventListener('pointerleave', resetPointer)
    resetPointer()
  }

  function sync() {
    stop()
    if (!visible || document.hidden) return
    if (motion.matches) {
      for (const grain of grains) grain.dx = grain.dy = 0
      draw(0)
      return
    }
    window.addEventListener('pointermove', move, { passive: true })
    window.addEventListener('blur', resetPointer)
    window.addEventListener('scroll', resetPointer, { passive: true })
    document.addEventListener('pointerleave', resetPointer)
    frame = requestAnimationFrame(tick)
  }

  function palette() {
    const css = getComputedStyle(canvas)
    colors = {
      ink: css.getPropertyValue('--ink'),
      accent: css.getPropertyValue('--chart-2'),
      spark: css.getPropertyValue('--sun'),
    }
    draw(0)
  }

  const sizeObserver = new ResizeObserver(([entry]) => {
    const size = entry.contentRect.width / 2
    const pixels = Math.round(size * 2 * Math.min(2, window.devicePixelRatio))
    canvas.width = canvas.height = pixels
    ctx.setTransform(pixels / 200, 0, 0, pixels / 200, pixels / 4, pixels / 4)
    grains = sample(figure, size)
    draw(0)
  })
  const themeObserver = new MutationObserver(palette)
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    sync()
  })
  palette()
  sizeObserver.observe(canvas)
  themeObserver.observe(document.documentElement, { attributeFilter: ['class'] })
  visibility.observe(canvas)
  motion.addEventListener('change', sync)
  document.addEventListener('visibilitychange', sync)
  return () => {
    stop()
    sizeObserver.disconnect()
    themeObserver.disconnect()
    visibility.disconnect()
    motion.removeEventListener('change', sync)
    document.removeEventListener('visibilitychange', sync)
  }
}
