// Closed paths in sand add shaded surfaces. Inner loops cut out highlights.
export type Tone = 'ink' | 'accent' | 'spark'
export type Figure = Record<Tone, string> & { sand?: Partial<Record<Tone, string>> }

function ring(x: number, y: number, r: number) {
  return `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`
}

function snowflake() {
  const arms = []
  for (let i = 0; i < 6; i++) {
    const angle = i * Math.PI / 3
    const point = (r: number, s = 0) =>
      `${50 + r * Math.sin(angle) + s * Math.cos(angle)} ${50 - r * Math.cos(angle) + s * Math.sin(angle)}`
    arms.push(`M50 50L${point(46)} M${point(39, -10)}L${point(29)} ${point(39, 10)}
      M${point(22, -9)}L${point(15)} ${point(22, 9)}`)
  }
  return arms.join(' ')
}

function helix() {
  // Rotate both strands and the ends of each rung together.
  function point(i: number, side: number) {
    const along = (i - 24) * 1.55
    const across = side * 11 * Math.cos(i * Math.PI / 24)
    return `${50 + along + across} ${50 - along + across}`
  }
  const strand = (side: number) => Array.from({ length: 49 }, (_, i) => point(i, side))
  const ribbon = (side: number) => 'M' + [...strand(side), ...strand(side * 1.45).reverse()].join(' ') + 'Z'
  const rungs = Array.from({ length: 13 }, (_, i) => `M${point(i * 4, 1)}L${point(i * 4, -1)}`)
  return {
    ink: 'M' + strand(1).join(' ') + 'M' + strand(-1).join(' '),
    accent: rungs.join(' '),
    spark: 'M15 25H31M23 17V33M70 77H80M75 72V82',
    sand: { ink: ribbon(1), accent: ribbon(-1) },
  }
}

export const figures = {
  frost: {
    ink: snowflake(),
    accent: 'M50 33 65 41 65 59 50 67 35 59 35 41Z',
    spark: ring(50, 50, 8),
    sand: {
      ink: 'M50 4 54 43 90 27 58 50 90 73 54 57 50 96 46 57 10 73 42 50 10 27 46 43Z' + ring(50, 50, 7),
      accent: 'M50 26 71 38 71 62 50 74 29 62 29 38Z M50 34 64 42 64 58 50 66 36 58 36 42Z',
    },
  },
  worker: {
    ink: `M28 25H72Q84 25 84 37V62Q84 74 72 74H28Q16 74 16 62V37Q16 25 28 25Z
      M16 41H10V57H16M84 41H90V57H84M63 25L68 13M25 92Q28 74 50 74T75 92Z`,
    accent: 'M36 40V51H39V40ZM61 40V51H64V40ZM43 59Q50 66 57 59',
    spark: ring(69, 9, 4) + ring(50, 84, 3),
    sand: {
      ink: `M28 25H72Q84 25 84 37V62Q84 74 72 74H28Q16 74 16 62V37Q16 25 28 25Z
        M34 32H66Q76 32 76 42V54Q76 66 65 66H35Q24 66 24 54V42Q24 32 34 32Z
        M25 92Q28 74 50 74T75 92Z`,
      accent: 'M35 39H40V53H35ZM60 39H65V53H60ZM10 41H16V57H10ZM84 41H90V57H84Z',
      spark: ring(69, 9, 4) + ring(50, 84, 3),
    },
  },
  atom: {
    ink: `M4 50a46 15 0 1 0 92 0a46 15 0 1 0 -92 0
      M27 10a46 15 60 1 0 46 80a46 15 60 1 0 -46 -80`,
    accent: 'M27 90a46 15 -60 1 0 46 -80a46 15 -60 1 0 -46 80',
    spark: ring(50, 50, 6) + ring(9, 57, 3) + ring(72, 10, 3) + ring(72, 90, 3),
    sand: {
      ink: 'M4 50a46 15 0 1 0 92 0a46 11 0 1 1 -92 0M27 10a46 15 60 1 0 46 80a46 10 60 1 1 -46 -80',
      accent: 'M27 90a46 15 -60 1 0 46 -80a46 10 -60 1 1 -46 80',
      spark: ring(50, 50, 11) + ring(47, 47, 3) + ring(9, 57, 4) + ring(72, 10, 4) + ring(72, 90, 4),
    },
  },
  report: {
    ink: `M24 7H60L78 25V86H24ZM60 7V25H78M17 16V93H70
      M35 25H48M35 35H65M35 43H55M35 75H67`,
    accent: 'M35 68L45 58 53 64 66 51M58 51H66V59',
    spark: 'M82 34H96M89 27V41M4 67H12M8 63V71',
    sand: {
      ink: 'M17 16H24V86H70V93H17ZM60 7V25H78ZM28 12H55L28 50Z',
      accent: 'M35 68L45 58 53 64 66 51V74H35Z',
    },
  },
  flask: {
    ink: `M37 18H63V23H37ZM41 23V43L15 81Q10 90 22 90H78Q90 90 85 81L59 43V23
      M31 60H40M25 69H34M19 78H28`,
    accent: 'M36 51C50 46 54 62 68 56M32 84H76L64 65' + ring(44, 69, 4) + ring(57, 77, 2),
    spark: ring(53, 38, 3) + ring(48, 9, 4) + ring(65, 6, 2),
    sand: {
      ink: 'M51 23H59V43L85 81Q90 90 78 90H30Q84 84 72 70L51 44Z',
      accent: 'M36 51C50 46 54 62 68 56L85 81Q90 90 78 90H22Q10 90 15 81Z' + ring(44, 69, 4) + ring(57, 77, 2),
      spark: ring(53, 38, 3) + ring(48, 9, 4),
    },
  },
  helix: helix(),
  inference: {
    ink: `M31 19H69Q81 19 81 31V69Q81 81 69 81H31Q19 81 19 69V31Q19 19 31 19Z
      M33 8V19M50 8V19M67 8V19M33 81V92M50 81V92M67 81V92
      M8 33H19M8 50H19M8 67H19M81 33H92M81 50H92M81 67H92`,
    accent: 'M48 30Q51 49 69 52Q51 55 48 73Q45 55 27 52Q45 49 48 30Z',
    spark: 'M65 27V41M58 34H72M31 63V71M27 67H35',
    sand: {
      ink: `M31 19H69Q81 19 81 31V69Q81 81 69 81H31Q19 81 19 69V31Q19 19 31 19Z
        M48 24Q52 46 75 52Q52 57 48 78Q44 57 22 52Q44 46 48 24Z`,
      accent: 'M48 30Q51 49 69 52Q51 55 48 73Q45 55 27 52Q45 49 48 30Z',
    },
  },
} satisfies Record<string, Figure>

export function chooseDust(random = Math.random) {
  const roll = random()
  if (roll < 0.5) return []
  const pool = Object.values(figures)
  const left = random() < 0.5
  return Array.from({ length: roll < 0.85 ? 1 : 2 }, (_, index) => ({
    figure: pool.splice(Math.floor(random() * pool.length), 1)[0],
    left: index === 0 ? left : !left,
    x: random(),
    y: random(),
  }))
}
