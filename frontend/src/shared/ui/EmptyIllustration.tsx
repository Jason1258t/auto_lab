import styles from './EmptyIllustration.module.css'

const ink = 'var(--ink)'
const tint = 'var(--sky)'
const sun = 'var(--sun)'

const drawings = {
  checklist: (
    <>
      <rect x="44" y="21" width="56" height="59" rx="3" transform="rotate(8 72 50)" fill={tint} />
      <g className={styles.sheet}>
        <g transform="rotate(-8 70 50)">
          <rect x="42" y="16" width="56" height="64" rx="3" />
          <path d="M56 13h28v8H56z" fill={ink} />
          <path d="M52 32h7v7h-7zM52 47h7v7h-7zM52 62h7v7h-7z" fill={tint} />
          <path d="M66 35h21M66 50h15M66 65h18" />
        </g>
      </g>
      <g transform="rotate(27 113 55)">
        <path d="M108 71V26q0-4 5-4t5 4v45l-5 11Z" fill={sun} />
        <path d="M108 71h10l-5 11ZM108 31h10" />
        <path d="M113 38v26" strokeWidth="1.25" />
      </g>
    </>
  ),
  reports: (
    <>
      <g transform="rotate(-15 62 52)">
        <path d="M36 23h51v56H36z" fill={tint} />
        <path d="M44 34h25M44 41h15M45 69v-9m8 9V48m8 21V56" strokeWidth="4" />
      </g>
      <g className={styles.sheet}>
        <g transform="rotate(9 90 50)">
          <path d="M62 15h43l13 13v51H62Z" />
          <path d="M105 15v13h13Z" fill={tint} />
          <path d="M71 26h21M71 63h38M71 70h24" />
          <path d="M71 36v20h38" fill="none" strokeWidth="1.3" />
          <path d="M74 51q8-1 13-9t9 0 11-7" fill="none" />
          <circle cx="89" cy="40" r="4" fill={sun} />
        </g>
      </g>
    </>
  ),
  tray: (
    <>
      <path d="M31 58l14-25h70l14 25v15H31z" fill={ink} />
      <path d="M45 65V23h28l6 7h33v35Z" fill={tint} />
      <g className={styles.sheet}>
        <g transform="rotate(8 86 43)">
          <path d="M59 16h55v53H59z" />
          <path d="M68 29h21M68 37h37M68 45h28" />
          <path d="M99 16v9a4 4 0 0 0 8 0V15a6 6 0 0 0-12 0v1" fill="none" stroke={sun} strokeWidth="3" />
        </g>
      </g>
      <path d="M31 55h31l6 7h24l6-7h31v22q0 5-5 5H36q-5 0-5-5Z" fill={tint} />
      <rect x="70" y="69" width="20" height="5" rx="2.5" fill={ink} />
    </>
  ),
  journals: (
    <>
      <path d="M124 82H45a8 8 0 0 1 0-16h79q-4 8 0 16Z" fill={tint} />
      <path d="M50 66h74a7 7 0 0 0 0-14H50q4 7 0 14Z" />
      <path d="M46 74h67M61 59h60" strokeWidth="1.3" />
      <path d="M94 59v19l6-5 6 5V59Z" fill={sun} />
      <g className={styles.sheet}>
        <g transform="rotate(-10 41 52)">
          <path d="M41 52a7 7 0 0 1 0-14h76q-4 7 0 14Z" />
          <path d="M41 38l15-18h76l-15 18Z" fill={tint} />
          <path d="M45 45h60" strokeWidth="1.3" />
          <ellipse cx="87" cy="29" rx="10" ry="5" fill={ink} />
          <path d="M73 29c-15 9 44-1 28-4" fill="none" stroke={sun} strokeWidth="3" />
        </g>
      </g>
    </>
  ),
  lab: (
    <>
      <g className={styles.sheet}>
        <g transform="rotate(-10 64 54)">
          <rect x="39" y="28" width="51" height="52" rx="3" fill={tint} />
          <path d="M48 23v10m11-10v10m11-10v10m11-10v10M49 68h21" />
          <path d="M50 51l11-8 12 7-5 10-18-9" fill="none" strokeWidth="1.5" />
          <circle cx="50" cy="51" r="4" />
          <circle cx="61" cy="43" r="3" fill={ink} />
          <circle cx="68" cy="60" r="4" />
        </g>
      </g>
      <path d="M91 32v13L72 74q-5 8 5 8h46q10 0 5-8l-19-29V32Z" />
      <path d="M86 61q8-5 15 0t13 0l9 15H77Z" fill={sun} stroke="none" />
      <path d="M87 27h26v6H87z" fill={tint} />
      <path d="M109 45h-7m12 8h-6" />
      <circle cx="96" cy="18" r="3" fill={sun} />
      <circle cx="108" cy="10" r="4" fill={tint} />
    </>
  ),
}

export type Illustration = keyof typeof drawings

export function EmptyIllustration({ name }: { name: Illustration }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      data-illustration={name}
      className={`${styles.drawing} h-auto w-28 max-w-full sm:w-36`}
      viewBox="0 0 160 96"
      fill="var(--card)"
      stroke={ink}
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M16 84h7m6 0h102m6 0h7" opacity=".35" />
      {drawings[name]}
    </svg>
  )
}
