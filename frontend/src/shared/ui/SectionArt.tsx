import { useId } from 'react'

const paper = 'var(--card)'
const orange = 'var(--sun)'
const blue = 'var(--ink)'
const wash = 'var(--sky)'

function Observatory() {
  return (
    <>
      <circle cx="309" cy="57" r="44" stroke="none" fill={orange} />
      <path d="M37 110Q105 -20 301 32T419 95M87 31Q157 119 422 53" opacity=".58" strokeDasharray="4 5" strokeWidth="1" />
      <path d="M161 21v14m-7-7h14m190 1v10m-5-5h10M91 64v8m-4-4h8" />
      <circle cx="127" cy="40" r="4" fill={paper} />
      <circle cx="375" cy="73" r="3" fill={blue} />
      <path d="M3 109Q76 123 135 89T266 83Q297 99 330 87T432 81V128H0" fill={wash} stroke="none" />
      <path d="M6 115Q70 124 142 94T254 90M266 95Q293 107 342 91T436 92" opacity=".65" strokeWidth="1" />
      <g fill={paper}>
        <path d="M144 109V82h54v27M139 82v-6h60v6Z" />
        <path d="M293 108V91h43v17m-39-17v-6h34v6" />
        <path d="M191 108V73a51 51 0 0 1 102 0v35Z" />
        <path d="M242 22c35 0 51 31 51 51h-20c0-22-12-47-31-51Z" fill={wash} />
        <path d="M242 22c-16 7-25 31-25 51m25-51v51" strokeWidth="1.25" />
        <path d="M259 73Q255 42 233 23l-16 6Q230 45 234 73Z" fill={blue} />
        <g className="scope-tube">
          <g transform="rotate(29 234 48)">
            <path d="M190 40h58v16h-58Z" />
            <path d="M183 37h10v22h-10Z" fill={orange} />
            <path d="M201 40v16m7-16v16m29-16v16M193 51h55" strokeWidth="1.2" />
          </g>
        </g>
        <rect x="186" y="71" width="112" height="7" />
        <path d="M191 83h102v10H191Z" fill={blue} />
        <path d="M200 84v8m12-8v8m12-8v8m12-8v8m12-8v8m12-8v8m12-8v8m12-8v8" stroke={paper} />
        <path d="M150 87h30v8h-30Zm8 0v8m14-8v8m127 2h30m-30 5h30" fill={wash} />
      </g>
      <path d="M30 120q89 2 128-12t147-3q76 15 134 0v26H30" fill={wash} />
      <path d="M113 125q83-29 176-16t145 5m-233 8q18-10 48-20m-24 23 30-22m27 14 66 8" strokeWidth="1.2" />
    </>
  )
}

// The fore edge and the spine meet at the front corner of each volume.
function Volume({ color, mark }: { color: string; mark?: boolean }) {
  return (
    <>
      <path fill={color} d="m0 0 87-20 66 17v18L65 36 0 18Z" />
      <path fill={paper} d="m65 21 86-20v11L65 32Z" />
      <path d="m0 0 65 18 88-21M65 18v18M72 26l72-17" strokeWidth="1.2" />
      <path d="m9 6 36 10M9 10l21 6m23 2v9" stroke={color === blue ? paper : blue} />
      {mark && <path d="m89 20 14-3v26l-7-4-7 8Z" fill={orange} />}
    </>
  )
}

function Library() {
  return (
    <>
      <circle cx="202" cy="58" r="47" fill={orange} stroke="none" />
      <path d="M48 98 261 36l170 42M56 126l204-56 161 43M80 80l142 46M329 53l-183 60" opacity=".45" strokeWidth="1" />
      <path d="m111 102 96 24 165-24-99-31Z" fill={wash} stroke="none" />
      <g fill={paper}>
        <path d="m79 84 80-24 58 26-80 25Z" />
        <path d="m86 70 94-16 47 28-94 16Z" />
        <path d="m111 74 52-9m-45 13 40-7m-32 11 47-8m-40 12 23-4" strokeWidth="1.25" />
      </g>
      <g transform="translate(178 83)"><Volume color={blue} /></g>
      <g transform="translate(189 64)"><Volume color={wash} /></g>
      <g className="top-volume">
        <g transform="translate(175 44)"><Volume color={paper} mark /></g>
        <path d="m222 44 44-10 16 4-44 10Z" fill={wash} />
      </g>
      <path d="m135 119 63-17 8-7-11-1-63 17-3 5Z" fill={orange} />
      <path d="m139 109 4 8m51-23 4 8" />
      <path d="M345 35v16m-8-8h16m25 15v10m-5-5h10M117 36v8m-4-4h8" />
      <circle cx="357" cy="24" r="3" fill={blue} />
    </>
  )
}

export function SectionArt({ scene }: { scene: 'labs' | 'library' }) {
  const dots = useId()
  return (
    <svg aria-hidden="true" className="section-art" viewBox="0 0 432 128" fill="none"
      stroke={blue} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
      <defs>
        <pattern id={dots} width="12" height="12" patternUnits="userSpaceOnUse">
          <circle cx="6" cy="6" r="1" fill={blue} opacity=".2" stroke="none" />
        </pattern>
      </defs>
      <rect width="432" height="128" fill={`url(#${dots})`} stroke="none" />
      {scene === 'labs' ? <Observatory /> : <Library />}
    </svg>
  )
}
