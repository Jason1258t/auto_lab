import { useEffect, useRef, useState, type CSSProperties } from 'react'

import { chooseDust, type Figure } from './figures'
import { mountParticles } from './particles'
import styles from './Dust.module.css'

function Drawing({ figure, style }: { figure: Figure; style: CSSProperties }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (window.ResizeObserver && window.IntersectionObserver) {
      return mountParticles(canvas.current!, figure)
    }
  }, [figure])
  return <canvas ref={canvas} style={style} />
}

export function Dust({ account = false }: { account?: boolean }) {
  const [drawings] = useState(chooseDust)
  if (!drawings.length) return null
  return (
    <div aria-hidden="true" className={account ? styles.account : styles.page}>
      {drawings.map(({ figure, left, x, y }) => (
        <Drawing key={String(left)} figure={figure} style={{
          '--x': x, '--y': y, [left ? 'left' : 'right']: 'var(--offset)',
        } as CSSProperties} />
      ))}
    </div>
  )
}
