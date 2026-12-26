import { Check, Clock3, OctagonAlert, Pencil, ScanLine, Search, Square } from 'lucide-react'
import { useEffect, useRef } from 'react'

import type { TaskStatus } from '@/entities/task'

import styles from './TaskDesk.module.css'

const marks = {
  draft: Pencil, queued: Clock3, running: ScanLine, in_review: Search,
  done: Check, failed: OctagonAlert, cancelled: Square,
}

type Props = { status: TaskStatus; step?: number; callId: number | null | undefined }

export function TaskDesk({ status, step, callId }: Props) {
  const Mark = marks[status]
  const sheet = useRef<SVGGElement>(null)
  const previous = useRef({ status, step, callId })
  useEffect(() => {
    const last = previous.current
    previous.current = { status, step, callId }
    // The first calls response can arrive after the task. It is not a new attempt.
    const callChanged = last.callId !== undefined && callId !== undefined && last.callId !== callId
    if (last.status === status && last.step === step && !callChanged) return
    if (!window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) return
    const motion = sheet.current?.animate?.([
      { transform: 'translate(-18px, 6px) rotate(-8deg)' },
      { transform: 'translate(2px, -4px) rotate(2deg)' },
      { transform: 'none' },
    ], { duration: 420, easing: 'ease-out' })
    return () => motion?.cancel()
  }, [status, step, callId])

  return (
    <svg aria-hidden="true" viewBox="0 0 240 140" className={styles.desk} data-status={status}
      fill="var(--shell)" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 124a97 97 0 0 1 194 0" fill="var(--sky)" stroke="none" />
      <path d="M9 124h222m-203 7h30m102 0h46" />
      <g transform="rotate(-24 36 50)">
        <circle cx="36" cy="50" r="13" fill="var(--sun)" />
        <path d="M23 45c-36 9 62 9 26 0" fill="none" />
      </g>
      <path d="M191 29h14m-7-7v14M57 18h8m-4-4v8" />
      <path d="M70 124v-17a31 31 0 0 1 62 0v17Z" />
      <circle cx="101" cy="103" r="6" fill="var(--sun)" />
      <g className={styles.head}>
        <path d="M118 36l7-21" strokeWidth="4" />
        <circle cx="125" cy="14" r="6" fill="var(--sun)" />
        <rect x="54" y="46" width="94" height="27" rx="11" fill="currentColor" />
        <rect x="61" y="30" width="80" height="58" rx="16" />
        <rect x="68" y="37" width="66" height="44" rx="12" fill="var(--scrim)" stroke="none" />
        <path d="M90 52v13m24-13v13" stroke="var(--light)" strokeWidth="6" className={styles.eyes} />
        {status === 'done' && <path d="M97 68q5 6 10 0" fill="none" stroke="var(--light)" />}
      </g>
      <path d="M19 106h59v18H19q-6-4 0-9-6-5 0-9Zm0 9h58M26 97h57v9H26Z" />
      <ellipse cx="70" cy="96" rx="15" ry="9" transform="rotate(-24 70 96)" />
      <g transform="rotate(10 160 105)">
        <g ref={sheet} className={styles.sheet}>
          <path d="M137 64h52v53h-52Z" fill="currentColor" />
          <path d="M130 57h42l11 11v45h-53Z" />
          <path d="M172 57v12h11" fill="var(--sun)" />
          <path d="M139 70h23m-23 10h32m-32 10h19m-19 10h12" />
          {status === 'running' && (
            <path key={step} d="M124 66h61" stroke="var(--sun)" strokeWidth="4" opacity="0" className={styles.scan} />
          )}
          <circle cx="178" cy="99" r="21" fill="var(--sun)" stroke="var(--scrim)" />
          <Mark x="165" y="86" size="26" color="var(--scrim)" strokeWidth="2.6" />
        </g>
      </g>
      <ellipse cx="132" cy="103" rx="10" ry="14" transform="rotate(28 132 103)" />
    </svg>
  )
}
