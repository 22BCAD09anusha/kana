interface SteamMarkProps {
  className?: string
  animated?: boolean
  glow?: boolean
}

/**
 * KANA's signature mark: a bowl with three curling lines of steam rising off
 * it, rendered in a warm gold gradient. Used as the logo glyph everywhere —
 * the splash loader, the nav mark, and the brand panels.
 */
export default function SteamMark({ className = 'h-10 w-10', animated = false, glow = false }: SteamMarkProps) {
  const gradientId = 'kana-gold-grad'
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={glow ? { filter: 'drop-shadow(0 0 10px rgba(245,185,66,0.55))' } : undefined}
    >
      <defs>
        <linearGradient id={gradientId} x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FCD980" />
          <stop offset="100%" stopColor="#E2992A" />
        </linearGradient>
      </defs>
      <path
        d="M13 30c-2.5-3.2 1.6-5.4 1-9.6-.4-3.4-3-4.6-2-9"
        stroke={`url(#${gradientId})`}
        strokeWidth="2.6"
        strokeLinecap="round"
        className={animated ? 'origin-bottom animate-steam1' : undefined}
        opacity={animated ? undefined : 0.6}
      />
      <path
        d="M24 32c-2.9-3.6 1.8-6 1-10.4-.5-3.8-3.5-5.2-2.2-9.6"
        stroke={`url(#${gradientId})`}
        strokeWidth="3"
        strokeLinecap="round"
        className={animated ? 'origin-bottom animate-steam2' : undefined}
      />
      <path
        d="M35 30c-2.5-3.2 1.6-5.4 1-9.6-.4-3.4-3-4.6-2-9"
        stroke={`url(#${gradientId})`}
        strokeWidth="2.6"
        strokeLinecap="round"
        className={animated ? 'origin-bottom animate-steam3' : undefined}
        opacity={animated ? undefined : 0.6}
      />
      <path
        d="M8 33c1 5.6 7.4 9.4 16 9.4s15-3.8 16-9.4"
        stroke={`url(#${gradientId})`}
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <path
        d="M8 33c2.8-1.6 8.9-2.8 16-2.8s13.2 1.2 16 2.8"
        stroke={`url(#${gradientId})`}
        strokeWidth="2.8"
        strokeLinecap="round"
        opacity="0.55"
      />
    </svg>
  )
}
