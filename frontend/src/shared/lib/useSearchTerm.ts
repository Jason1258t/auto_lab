import { useEffect, useState } from 'react'

/** Keep typing immediate and avoid a request per keystroke. */
export function useSearchTerm(value: string) {
  const term = value.trim()
  const [settled, setSettled] = useState(term)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(term), 200)
    return () => clearTimeout(timer)
  }, [term])
  return term ? settled : ''
}
