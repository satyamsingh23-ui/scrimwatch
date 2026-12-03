const HIT_ZONES = [
  { key: 'hits_head', label: 'Head', side: 'left', y: 62 },
  { key: 'hits_body', label: 'Body', side: 'left', y: 154 },
  { key: 'hits_arms_legs', label: 'Arms / legs', side: 'left', y: 246 },
  { key: 'hits_hands', label: 'Hands', side: 'right', y: 108 },
  { key: 'hits_feet', label: 'Feet', side: 'right', y: 246 },
]

function zoneColor(count, share) {
  if (!count) return '#414657'
  if (share < 15) return '#facc15'
  if (share < 40) return '#fb923c'
  return '#c2410c'
}

function formatShare(value) {
  return value == null ? '—' : `${value.toFixed(1)}%`
}

export default function BodyHitDiagram({ records, compact = false }) {
  const counts = Object.fromEntries(
    HIT_ZONES.map(({ key }) => [
      key,
      records.reduce((sum, record) => sum + (Number(record[key]) || 0), 0),
    ]),
  )
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0)
  const shares = Object.fromEntries(
    HIT_ZONES.map(({ key }) => [key, total ? counts[key] * 100 / total : 0]),
  )
  const fill = key => zoneColor(counts[key], shares[key])

  return (
    <div className="min-w-0">
      <div className="w-full overflow-hidden">
        <svg
          viewBox="0 0 560 320"
          role="img"
          aria-label={`Player hit distribution over ${total.toLocaleString()} body-part hits`}
          className={`mx-auto block w-full ${compact ? 'max-w-[420px]' : 'max-w-[650px]'}`}
        >
          <g fill="none" stroke="#7f879f" strokeWidth="1.5">
            <path d="M151 62 H222 M338 108 H407 M151 154 H228 M151 246 H222 M338 246 H407" />
          </g>
          <g fill="#aeb5d2" fontFamily="ui-monospace, monospace" fontSize="12">
            {HIT_ZONES.map(zone => {
              const x = zone.side === 'left' ? 16 : 414
              const anchor = zone.side === 'left' ? 'start' : 'start'
              return (
                <text key={zone.key} x={x} y={zone.y} textAnchor={anchor}>
                  {zone.label} {counts[zone.key].toLocaleString()} / {formatShare(total ? shares[zone.key] : null)}
                </text>
              )
            })}
          </g>
          <g stroke="#cbd5e1" strokeWidth="2">
            <circle cx="280" cy="48" r="25" fill={fill('hits_head')}>
              <title>Head: {counts.hits_head} hits, {formatShare(shares.hits_head)}</title>
            </circle>
            <path d="M251 82 Q280 70 309 82 L322 165 L310 186 L250 186 L238 165 Z" fill={fill('hits_body')}>
              <title>Body: {counts.hits_body} hits, {formatShare(shares.hits_body)}</title>
            </path>
            <path d="M244 91 L213 151 L225 158 L258 113 Z" fill={fill('hits_arms_legs')}>
              <title>Arms and legs: {counts.hits_arms_legs} combined hits, {formatShare(shares.hits_arms_legs)}</title>
            </path>
            <path d="M316 91 L347 151 L335 158 L302 113 Z" fill={fill('hits_arms_legs')}>
              <title>Arms and legs: {counts.hits_arms_legs} combined hits, {formatShare(shares.hits_arms_legs)}</title>
            </path>
            <ellipse cx="215" cy="171" rx="9" ry="13" fill={fill('hits_hands')}>
              <title>Hands: {counts.hits_hands} hits, {formatShare(shares.hits_hands)}</title>
            </ellipse>
            <ellipse cx="345" cy="171" rx="9" ry="13" fill={fill('hits_hands')}>
              <title>Hands: {counts.hits_hands} hits, {formatShare(shares.hits_hands)}</title>
            </ellipse>
            <path d="M252 185 L247 266 L266 268 L280 205 L294 268 L313 266 L308 185 Z" fill={fill('hits_arms_legs')}>
              <title>Arms and legs: {counts.hits_arms_legs} combined hits, {formatShare(shares.hits_arms_legs)}</title>
            </path>
            <path d="M247 266 L237 279 Q235 286 244 287 H273 L270 269 Z" fill={fill('hits_feet')}>
              <title>Feet: {counts.hits_feet} hits, {formatShare(shares.hits_feet)}</title>
            </path>
            <path d="M313 266 L323 279 Q325 286 316 287 H287 L290 269 Z" fill={fill('hits_feet')}>
              <title>Feet: {counts.hits_feet} hits, {formatShare(shares.hits_feet)}</title>
            </path>
          </g>
          <g transform="translate(22 302)" fontFamily="ui-sans-serif, sans-serif" fontSize="10">
            <rect width="10" height="10" rx="2" fill="#414657" />
            <text x="15" y="9" fill="#aeb5d2">0 hits</text>
            <rect x="80" width="10" height="10" rx="2" fill="#facc15" />
            <text x="95" y="9" fill="#aeb5d2">&lt;15%</text>
            <rect x="155" width="10" height="10" rx="2" fill="#fb923c" />
            <text x="170" y="9" fill="#aeb5d2">15–&lt;40%</text>
            <rect x="245" width="10" height="10" rx="2" fill="#c2410c" />
            <text x="260" y="9" fill="#aeb5d2">40–100%</text>
          </g>
        </svg>
      </div>
      <p className="mt-1 text-center text-[10px] text-[#737b9e]">
        {total.toLocaleString()} hits total · arms and legs are combined in the source stats
      </p>
    </div>
  )
}
