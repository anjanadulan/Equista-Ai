// Flat line-art illustrations for public pages. Colours are fixed on purpose so
// the art reads the same in light and dark mode. Decorative only.

const navy = "#16142b"
const lavender = "#dfdafb"
const pink = "#ff8ad8"
const blush = "#ffc4ec"

type ArtProps = { className?: string }

function Sparkle({ x, y, size, fill = navy }: { x: number; y: number; size: number; fill?: string }) {
  const r = size / 2
  const k = size * 0.14
  return (
    <path
      d={`M${x} ${y - r} Q${x + k} ${y - k} ${x + r} ${y} Q${x + k} ${y + k} ${x} ${y + r} Q${x - k} ${y + k} ${x - r} ${y} Q${x - k} ${y - k} ${x} ${y - r}Z`}
      fill={fill}
    />
  )
}

export function CampusBackpackArt({ className }: ArtProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 440 360"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M222 40c62-22 140 14 162 84 18 58-6 122-62 150-44 22-120 22-166-6-44-26-62-82-44-132 14-40 52-84 110-96z"
        fill={blush}
        opacity="0.75"
      />
      <path d="M52 318H384" stroke={navy} strokeWidth="3" strokeLinecap="round" />

      {/* Tag, behind the backpack */}
      <path d="M86 214 L72 228" stroke={navy} strokeWidth="3" strokeLinecap="round" />
      <path
        d="M104 196 L150 178 L182 236 L146 290 L104 262 Z"
        fill="#fff"
        stroke={navy}
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <circle cx="126" cy="222" r="7" fill="none" stroke={navy} strokeWidth="4" />
      <path d="M124 246 H158" stroke={pink} strokeWidth="5" strokeLinecap="round" />

      {/* Backpack */}
      <path d="M186 124 C186 90 226 90 226 124" fill="none" stroke={navy} strokeWidth="6" strokeLinecap="round" />
      <rect x="150" y="120" width="136" height="180" rx="36" fill="#fff" stroke={navy} strokeWidth="5" />
      <rect x="162" y="134" width="112" height="50" rx="18" fill={lavender} stroke={navy} strokeWidth="5" />
      <rect x="208" y="150" width="34" height="14" rx="7" fill={pink} stroke={navy} strokeWidth="4" />
      <rect x="172" y="210" width="90" height="74" rx="20" fill={lavender} stroke={navy} strokeWidth="5" />
      <path d="M217 220 V274" stroke={navy} strokeWidth="4" strokeLinecap="round" />

      {/* Magnifier */}
      <path d="M326 190 L366 232" stroke={navy} strokeWidth="16" strokeLinecap="round" />
      <circle cx="296" cy="154" r="46" fill="#fff" stroke={navy} strokeWidth="9" />
      <circle cx="296" cy="154" r="32" fill={lavender} opacity="0.7" />
      <path d="M276 138 A24 24 0 0 1 292 128" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />

      {/* Check card */}
      <g transform="rotate(-12 84 72)">
        <rect x="62" y="56" width="44" height="36" rx="9" fill="#fff" stroke={navy} strokeWidth="4" />
        <path d="M74 74 L81 81 L95 65" fill="none" stroke={pink} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      </g>

      {/* Heart and trend line */}
      <path
        d="M342 92 C326 72 300 84 310 104 L342 130 L374 104 C384 84 358 72 342 92Z"
        fill={pink}
        stroke={navy}
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path d="M332 176 L360 150 L380 162 L412 128" fill="none" stroke={navy} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="360" cy="150" r="5" fill="#fff" stroke={navy} strokeWidth="3" />
      <circle cx="412" cy="128" r="5" fill="#fff" stroke={navy} strokeWidth="3" />

      <Sparkle x={36} y={150} size={22} />
      <Sparkle x={404} y={250} size={18} fill={pink} />
      <Sparkle x={226} y={40} size={14} />
      <path d="M396 300 H412 M404 292 V308" stroke={navy} strokeWidth="3" strokeLinecap="round" />
      <path d="M38 262 H52 M45 255 V269" stroke={navy} strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

export function LostFoundArt({ className }: ArtProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 300 230"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M150 14c44-10 98 18 106 66 7 44-18 86-60 100-38 12-86-2-104-36C74 110 84 26 150 14z" fill="#fff" opacity="0.45" />
      <path d="M36 206H270" stroke={navy} strokeWidth="3" strokeLinecap="round" />

      {/* Tag */}
      <path
        d="M58 98 L108 80 L134 132 L100 176 L58 150 Z"
        fill="#fff"
        stroke={navy}
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <circle cx="82" cy="122" r="6" fill="none" stroke={navy} strokeWidth="4" />
      <path d="M78 150 H112" stroke={pink} strokeWidth="5" strokeLinecap="round" />

      {/* Magnifier */}
      <path d="M212 168 L244 198" stroke={navy} strokeWidth="13" strokeLinecap="round" />
      <circle cx="184" cy="120" r="40" fill="#fff" stroke={navy} strokeWidth="8" />
      <circle cx="184" cy="120" r="27" fill={pink} opacity="0.55" />
      <path d="M168 110 A20 20 0 0 1 182 100" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" />

      <Sparkle x={254} y={52} size={24} />
      <Sparkle x={48} y={40} size={16} fill={pink} />
      <path d="M268 112 H282 M275 105 V119" stroke={navy} strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}
