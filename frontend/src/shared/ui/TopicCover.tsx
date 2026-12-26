import { coverTopic, type CoverTopic } from '../lib/coverTopic'

// A small set of spot illustrations for articles and work cards.
// All scenes share a 240 × 140 drawing area and a common baseline.
const paper = 'var(--card)'
const tint = 'var(--wash)'
const ink = 'currentColor'
const pop = 'var(--sun)'

const art = {
  clock: (
    <>
      <g transform="rotate(-8 105 74)">
        <rect x="54" y="33" width="111" height="85" rx="8" fill={ink} />
        <rect x="51" y="29" width="111" height="85" rx="7" />
        <path d="M51 53H162M75 21V39M106 21V39M137 21V39" strokeWidth="5" />
        <path d="M68 69h8m10 0h8m10 0h8m10 0h8M68 83h8m10 0h8m10 0h8M68 97h8m10 0h8m10 0h8" strokeWidth="6" />
        <path d="M86 83h8" stroke={pop} strokeWidth="9" />
      </g>
      <circle cx="158" cy="88" r="37" fill={ink} />
      <circle cx="155" cy="85" r="34" />
      <path d="M155 56v4m0 50v4M126 85h4m50 0h4M155 67v18l15 8" strokeWidth="4" />
      <circle cx="155" cy="85" r="4" fill={pop} />
    </>
  ),
  books: (
    <>
      <path d="M58 90h119v28H58c-19 0-19-28 0-28Z" fill={ink} />
      <path d="M174 95H60c-12 0-12 18 0 18h114q-4-9 0-18Z" />
      <path d="M73 62h108c18 0 18 28 0 28H73Z" fill={tint} />
      <path d="M78 67h99c12 0 12 18 0 18H78q4-9 0-18Z" />
      <path d="M89 76h55M65 104h51" strokeWidth="1.5" />
      <g transform="rotate(-12 60 62)">
        <path d="M64 34h113v28H64c-18 0-18-28 0-28Z" fill={ink}/>
        <path d="M173 39H65c-12 0-12 18 0 18h108q-3-9 0-18Z" />
        <path d="M76 48h78" strokeWidth="1.5" />
        <path d="M104 48v30l10-8 10 8V48Z" fill={pop}/>
      </g>
    </>
  ),
  telescope: (
    <>
      <path d="M120 67 86 119m34-52 34 52m-34-52v46M102 97h36" strokeWidth="5" />
      <circle cx="120" cy="67" r="9" fill={tint} />
      <g transform="rotate(-23 120 54)">
        <path d="M38 49h48v12H38ZM38 45v20" strokeWidth="4" />
        <rect x="60" y="42" width="61" height="26" rx="4" fill={ink} />
        <path d="M86 37h93v35H86z" />
        <path d="M94 37v35m66-35v35" strokeWidth="5" />
        <rect x="168" y="33" width="16" height="43" rx="3" fill={pop} />
        <path d="M102 44h44M69 49h9" stroke={tint} />
      </g>
      <g transform="rotate(-25 57 32)">
        <circle cx="57" cy="32" r="13" fill={pop} stroke="none" />
        <path d="M43 29c-39 11 67 11 28 0" fill="none" strokeWidth="2" />
      </g>
      <path d="M184 79h16m-8-8v16M92 17v9m-4-4h8" />
    </>
  ),
  workshop: (
    <>
      <g transform="rotate(32 139 70)">
        <rect x="130" y="19" width="20" height="88" rx="8" fill={tint}/>
        <path d="M130 40h8m-8 12h5m-5 12h8m-8 12h5m-5 12h8" />
      </g>
      <g transform="rotate(-28 101 73)">
        <rect x="89" y="31" width="17" height="82" rx="7" fill={pop}/>
        <path d="M63 16h52q19 0 25 21l-28-5-7 10H87l-7-8H63Z" />
        <path d="M72 16v18" strokeWidth="5"/>
      </g>
      <path d="M51 68h138v42q0 8-8 8H59q-8 0-8-8Z" fill={ink}/>
      <path d="M47 64h146v24H47Z" />
      <path d="M73 78h14v20H73Zm80 0h14v20h-14Z" fill={pop}/>
      <path d="M110 101h20" stroke={paper} strokeWidth="5"/>
    </>
  ),
  bicycle: (
    <>
      {[65,175].map((x) => (
        <g key={x} transform={`translate(${x} 85)`}>
          <circle r="34" strokeWidth="5" />
          <path d="M-26 0h52M0-26v52m-18-44 36 36m0-36-36 36" opacity=".3" strokeWidth="1.4" />
          <circle r="4" fill={ink} />
        </g>
      ))}
      <path d="M65 85l32-39h56l-39 39H65Zm49 0L91 31M175 85 146 22h23" strokeWidth="5" fill="none"/>
      <path d="M82 30h21m55-8h14" strokeWidth="8"/>
      <path d="M114 85l8 14h10" strokeWidth="4" />
      <circle cx="114" cy="85" r="9" fill={pop} />
      <path d="M31 39h28m-15-9h25m-13-9h12" strokeWidth="2"/>
    </>
  ),
  camera: (
    <>
      <g transform="rotate(10 160 60)">
        <path d="M132 20h60v72h-60Z" />
        <path d="M139 27h46v44h-46Z" fill={tint} />
        <circle cx="174" cy="39" r="6" fill={pop} stroke="none" />
        <path d="m140 58 13-14 17 17 8-8 7 9v9h-45Z" fill={ink} />
      </g>
      <g transform="rotate(-6 110 78)">
        <rect x="60" y="35" width="20" height="13" rx="3" fill={pop} />
        <path d="M55 44h35l8-14h32l8 14h21q10 0 10 10v50q0 10-10 10H55q-10 0-10-10V54q0-10 10-10Z" />
        <path d="M45 62h124v40H45Z" fill={ink}/>
        <path d="M56 54h17m73 0h9" strokeWidth="4" />
        <circle cx="112" cy="78" r="32" />
        <circle cx="112" cy="78" r="24" fill={tint}/>
        <circle cx="112" cy="78" r="15" fill={ink}/>
        <circle cx="119" cy="71" r="6" stroke="none" />
        <circle cx="65" cy="75" r="5" fill={pop} stroke="none" />
      </g>
    </>
  ),
  robot: (
    <>
      <path d="M120 42V20" strokeWidth="4"/>
      <circle cx="120" cy="19" r="7" fill={pop} />
      <rect x="51" y="52" width="138" height="29" rx="7" fill={tint}/>
      <path d="M75 119v-6q0-21 45-21t45 21v6Z" fill={tint}/>
      <rect x="65" y="34" width="110" height="65" rx="21" />
      <rect x="77" y="46" width="86" height="38" rx="17" fill={ink} />
      <path d="M99 60v10m42-10v10" stroke={paper} strokeWidth="8"/>
      <path d="M114 70q6 7 12 0" stroke={paper} fill="none" />
      <path d="M106 110h28M35 32h14m-7-7v14m146-11h13m-6-7v14" />
      <circle cx="148" cy="110" r="4" fill={pop} stroke="none"/>
    </>
  ),
  computer: (
    <>
      <rect x="55" y="22" width="130" height="85" rx="8" fill={tint} />
      <rect x="64" y="30" width="112" height="69" rx="4" fill={ink} />
      <path d="M76 41h1m8 0h1m8 0h1" stroke={pop} strokeWidth="4"/>
      <path d="M102 55 88 67l14 12m36-24 14 12-14 12m-12-29-12 34" stroke={paper} strokeWidth="5" fill="none"/>
      <path d="M39 106h162q-1 13-16 13H55q-15 0-16-13Z"/>
      <path d="M104 107h32" strokeWidth="6"/>
      <path d="M30 46h13m-6-7v14m163 20h11m-6-6v12" />
    </>
  ),
  data: (
    <>
      <rect x="48" y="24" width="147" height="88" rx="8" fill={ink} />
      <rect x="44" y="20" width="147" height="88" rx="8" />
      <path d="M56 35h15m8 0h3m8 0h3" strokeWidth="4" />
      <path d="M60 92h116" />
      <path d="M66 92V74h16v18m13 0V60h16v32m13 0V70h16v22m13 0V48h16v44" fill={tint}/>
      <path d="m74 60 29-16 29 10 29-22" fill="none" strokeWidth="4" />
      {[ [74,60], [103,44], [132,54], [161,32] ].map(([x,y]) =>
        <circle key={x} cx={x} cy={y} r="5" fill={pop} />)}
      <path d="M120 111v8m-23 0h46" strokeWidth="5" />
    </>
  ),
  plant: (
    <>
      <path d="M119 82Q115 33 60 35q2 46 59 47Z" fill={tint}/>
      <path d="M120 66q-2-49 57-49-2 47-57 49Z" fill={ink}/>
      <path d="M122 62q15-24 36-32" stroke={paper} fill="none" />
      <path d="M85 50q23 14 35 32V62" fill="none" />
      <path d="M87 85h66l-8 33H95Z" />
      <rect x="81" y="80" width="78" height="13" rx="3" fill={pop}/>
      <path d="M101 101l2 9m7-9 1 9" />
      <circle cx="87" cy="21" r="9" stroke="none" fill={pop} />
      <path d="M168 66h11m-5-6v12" />
    </>
  ),
  flask: (
    <>
      <path d="M81 28h30v30l27 46q7 14-9 14H63q-16 0-9-14l27-46Z"/>
      <path d="M72 75q13 6 24 0t24 0l17 30q6 12-9 12H63q-14 0-8-12Z" fill={tint}/>
      <rect x="75" y="20" width="42" height="10" rx="4" fill={pop}/>
      <path d="M82 42h10m-10 9h6m-7 9h11" />
      <path d="M149 49h32v54a16 16 0 0 1-32 0Z" />
      <path d="M149 75q16-10 32 0v28a16 16 0 0 1-32 0Z" fill={pop} />
      <rect x="144" y="42" width="42" height="9" rx="4"/>
      <circle cx="81" cy="98" r="6"/>
      <circle cx="105" cy="88" r="4"/>
      <circle cx="142" cy="25" r="7" fill={tint}/>
      <circle cx="174" cy="17" r="4" />
    </>
  ),
  microscope: (
    <>
      <path d="M125 39a36 36 0 0 1 0 72" strokeWidth="22" fill="none"/>
      <path d="M125 39a36 36 0 0 1 0 72" stroke={tint} strokeWidth="15" fill="none"/>
      <g transform="rotate(32 109 45)">
        <path d="M101 5h16v74h-16Z" fill={ink}/>
        <rect x="94" y="18" width="30" height="51" rx="5"/>
        <path d="M97 6h24M95 57h28" strokeWidth="5"/>
      </g>
      <circle cx="125" cy="43" r="13" fill={pop} />
      <circle cx="125" cy="43" r="5" />
      <path d="M64 87h64v8H64ZM93 96h14v18H93Z" fill={tint}/>
      <path d="M59 120q0-12 13-12h92q13 0 13 12Z"/>
      <path d="M70 39h12m-6-6v12m102 33h12m-6-6v12"/>
    </>
  ),
  globe: (
    <>
      <path d="m85 14 70 86m-36 1v15m-27 2h54" strokeWidth="5" />
      <circle cx="120" cy="57" r="43" />
      <path d="M85 33l20 3 6 10-13 12 13 5 7 11-11 19q-28-10-30-36 0-14 8-24Zm35-19 18 14-9 13-8 12 12 12 2 17 13-8 14-21q-4-36-42-39Z" fill={tint}/>
      <path d="M88 17a51 51 0 1 0 65 79" fill="none" strokeWidth="4" />
      <path d="M159 58q-20-20-15-30a16 16 0 1 1 30 0q1 8-15 30Z" fill={pop}/>
      <circle cx="159" cy="23" r="5" />
    </>
  ),
  news: (
    <g transform="rotate(-6 120 70)">
      <path d="M161 44h34v58q0 12-12 12h-22Z" fill={tint}/>
      <path d="M50 24h122v78q0 12 11 12H63q-13 0-13-12Z"/>
      <path d="M64 39h94" strokeWidth="9" />
      <path d="M63 51h96M64 96h39m-39 8h26m24-43h44m-44 9h44m-44 9h44m-44 9h44m-44 9h28" strokeWidth="2.5"/>
      <path d="M63 60h40v28H63Z" fill={tint} />
      <circle cx="94" cy="69" r="5" fill={pop} stroke="none"/>
      <path d="m64 82 12-13 12 13 7-5 8 8v3H64Z" fill={ink}/>
    </g>
  ),
  report: (
    <>
      <g transform="rotate(-9 102 70)">
        <path d="M70 22h76v97H70Z" fill={ink}/>
        <path d="M64 17h76v97H64Z"/>
        <path d="M78 32h33" strokeWidth="6"/>
        <path d="M78 45h48m-48 9h48m-48 9h33M78 82h36M78 92h28" strokeWidth="2.4" />
      </g>
      <path d="m157 88 26 25" strokeWidth="13" />
      <path d="m160 91 23 22" stroke={pop} strokeWidth="6" />
      <circle cx="135" cy="67" r="34" fill={tint} />
      <circle cx="135" cy="67" r="26"/>
      <path d="M119 58h31m-31 10h31m-31 10h18" strokeWidth="4" />
    </>
  ),
  document: (
    <>
      <path d="M59 31 135 21l17 84-76 15Z" fill={tint} />
      <path d="M78 18h63l20 20v79H78Z" />
      <path d="M141 18v20h20Z" fill={tint} />
      <path d="M91 36h31" strokeWidth="7" />
      <path d="M91 54h54m-54 10h54m-54 10h38M91 94h22" />
      <g transform="rotate(34 164 76)">
        <path d="M156 33h16v69l-8 15-8-15Z" fill={pop}/>
        <path d="M156 45h16m-16 57h16l-8 15Z" />
      </g>
    </>
  ),
}

const tones: Record<CoverTopic, number> = {
  clock: 0, books: 1, telescope: 2, workshop: 3, bicycle: 1, camera: 4, robot: 0, computer: 1,
  data: 2, plant: 1, flask: 2, microscope: 4, globe: 0, news: 3, report: 0, document: 0,
}

export function TopicCover({ title, description, className = '' }: {
  title: string
  description?: string | null
  className?: string
}) {
  const topic = coverTopic(title, description)
  return (
    <div aria-hidden="true" data-topic={topic} data-tone={tones[topic]} className={'cover tone ' + className}>
      <svg viewBox="0 0 240 140" className="size-full" stroke={ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill={paper}>
        <ellipse cx="120" cy="120" rx="87" ry="5" fill={ink} stroke="none" opacity=".14" />
        {art[topic]}
      </svg>
    </div>
  )
}
