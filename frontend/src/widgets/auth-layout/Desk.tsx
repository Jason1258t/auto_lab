import { useEffect, useRef } from 'react'

export function Desk() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const host = ref.current!
    const desktop = window.matchMedia?.('(min-width: 48rem)')
    if (!desktop || !window.WebGL2RenderingContext) return

    let dispose: (() => void) | undefined
    let cancelled = false
    const update = async () => {
      dispose?.()
      dispose = undefined
      if (!desktop.matches) return
      try {
        const { mountDesk } = await import('./desk/scene')
        if (!cancelled && desktop.matches && !dispose) dispose = mountDesk(host)
      } catch {
        // Keep the poster if the chunk is unavailable or WebGL cannot start.
      }
    }
    void update()
    desktop.addEventListener('change', update)
    return () => {
      cancelled = true
      desktop.removeEventListener('change', update)
      dispose?.()
    }
  }, [])

  return (
    <div ref={ref} aria-hidden="true"
      className="desk relative h-[clamp(9rem,33svh,21rem)] overflow-hidden bg-sky bg-cover bg-center md:sticky md:top-0 md:h-svh [&_canvas]:absolute [&_canvas]:inset-0" />
  )
}
