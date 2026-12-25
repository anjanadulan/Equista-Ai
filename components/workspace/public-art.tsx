// Flat line-art illustrations. Colours are fixed on purpose so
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

export type EmptyArtKind = "search" | "box" | "inbox" | "done"

/** Small spot illustrations for empty screens. */
export function EmptyArt({ kind, className }: ArtProps & { kind: EmptyArtKind }) {
  return (
    <svg className={className} viewBox="0 0 160 120" aria-hidden="true" focusable="false">
      <path d="M78 8c30-7 62 10 66 40 4 28-14 54-44 60-32 6-72-2-82-30C8 48 38 16 78 8z" fill={kind === "done" ? "#b9eddd" : lavender} />
      <path d="M22 106H140" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" opacity="0.55" />
      {kind === "search" && (
        <g stroke={navy} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M44 62 68 53l15 26-17 22-22-13Z" fill="#fff" />
          <circle cx="55" cy="70" r="3" fill="none" strokeWidth="3" />
          <path d="m106 84 16 16" strokeWidth="9" />
          <circle cx="92" cy="60" r="21" fill="#fff" strokeWidth="5" />
          <circle cx="92" cy="60" r="12" fill={blush} stroke="none" />
        </g>
      )}
      {kind === "box" && (
        <g stroke={navy} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
          <path d="M48 54h64v50H48z" fill="#fff" />
          <path d="M48 54 36 38h32l12 16 12-16h32l-12 16" fill={blush} />
          <path d="M68 74h24" />
        </g>
      )}
      {kind === "inbox" && (
        <g stroke={navy} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
          <rect x="40" y="40" width="80" height="58" rx="12" fill="#fff" />
          <path d="m44 48 36 28 36-28" fill={blush} />
          <circle cx="118" cy="40" r="8" fill={pink} strokeWidth="3" />
        </g>
      )}
      {kind === "done" && (
        <g stroke={navy} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
          <circle cx="80" cy="64" r="32" fill="#fff" />
          <path d="m66 65 10 10 20-22" fill="none" strokeWidth="6" />
        </g>
      )}
      <Sparkle x={136} y={26} size={14} fill={pink} />
      <Sparkle x={24} y={46} size={10} />
    </svg>
  )
}
