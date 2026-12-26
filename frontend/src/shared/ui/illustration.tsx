import { memo, useId } from 'react'

// Sample a surface in strips, starting with the far edge. Each strip
// hides the mesh behind it. The plot is decorative, never research data.
function point(i: number, j: number) {
  const x = i * 10 + j * 2.8
  const peak = (cx: number, cy: number, width: number, depth: number) =>
    Math.exp(-(((i - cx) / width) ** 2 + ((j - cy) / depth) ** 2))
  const y =
    206 +
    j * 3.2 -
    201 * peak(39, 19, 9.5, 15) -
    107 * peak(17, 36, 11, 14) -
    154 * peak(60, 33, 12, 15) +
    12 * Math.sin(i / 5 + j / 6)
  return [x.toFixed(1), y.toFixed(1)].join(',')
}

const strips = Array.from({ length: 60 }, (_, j) => {
  const row = Array.from({ length: 89 }, (_, i) => point(i - 17, j))
  const mesh = row.map((xy, i) => 'M' + xy + 'L' + point(i - 17, j + 1)).join('')
  return { line: 'M' + row.join('L'), mesh }
})

export const Landscape = memo(function Landscape({ className }: { className?: string }) {
  const grid = useId()
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 700 330"
      preserveAspectRatio="xMaxYMid slice"
      className={className}
      fill="none"
      stroke="var(--ink)"
    >
      <defs>
        <pattern id={grid} width="36" height="36" patternUnits="userSpaceOnUse">
          <path d="M36 0H0V36" opacity=".21" />
          <circle r="1.8" fill="var(--ink)" stroke="none" />
        </pattern>
      </defs>
      <rect width="700" height="330" fill={'url(#' + grid + ')'} stroke="none" />
      <circle cx="558" cy="112" r="67" stroke="none" fill="var(--sun)" />
      <path d="M150 140H700M325 0V330M610 0V330" opacity=".5" strokeDasharray="3 5" />
      <g strokeWidth=".95" strokeLinejoin="round">
        {strips.map(({ line, mesh }, i) => (
          <g key={i}>
            <path d={line + 'V430H-200Z'} fill="var(--sky)" />
            <path d={mesh} opacity=".68" />
          </g>
        ))}
      </g>
      {[
        [325, 140],
        [610, 52],
        [252, 72],
        [610, 216],
      ].map(([x, y]) => (
        <path key={x + '-' + y} transform={`translate(${x} ${y})`} d="M-5 0H5M0 -5V5" strokeWidth="1.6" />
      ))}
    </svg>
  )
})
