/**
 * Lightweight, zero-dependency SVG charts for the User Dashboard and Admin Telemetry.
 */

interface BarDatum {
  label: string
  value: number
  secondary?: number
  hint?: string
}

export function BarSeriesChart({
  data,
  height = 130,
  barColor = 'var(--color-primary, #3b82f6)',
  secondaryColor = 'var(--color-danger, #ef4444)',
  unit = '',
}: {
  data: BarDatum[]
  height?: number
  barColor?: string
  secondaryColor?: string
  unit?: string
}) {
  if (!data.length) {
    return <div className="text-xs text-muted" style={{ padding: '16px 0' }}>No data recorded yet.</div>
  }
  const maxVal = Math.max(1, ...data.map(d => d.value))
  const w = Math.max(280, data.length * 36)
  const chartH = height - 26
  const barW = Math.max(10, Math.min(26, Math.floor(w / data.length) - 8))

  return (
    <div style={{ width: '100%', overflowX: 'auto' }}>
      <svg viewBox={`0 0 ${w} ${height}`} style={{ width: '100%', minWidth: Math.min(w, 260), height, display: 'block' }}>
        {data.map((d, i) => {
          const x = i * (w / data.length) + ((w / data.length) - barW) / 2
          const h = Math.max(d.value > 0 ? 4 : 1, Math.round((d.value / maxVal) * (chartH - 12)))
          const y = chartH - h
          const errH = d.secondary && d.secondary > 0 ? Math.max(3, Math.round((d.secondary / maxVal) * (chartH - 12))) : 0
          return (
            <g key={d.label}>
              <title>{`${d.label}: ${d.value}${unit}${d.hint ? ` (${d.hint})` : ''}`}</title>
              <rect x={x} y={y} width={barW} height={h} rx={4} fill={barColor} opacity={d.value > 0 ? 0.9 : 0.2} />
              {errH > 0 && (
                <rect x={x} y={chartH - errH} width={barW} height={errH} rx={2} fill={secondaryColor} opacity={0.9} />
              )}
              <text
                x={x + barW / 2}
                y={height - 6}
                textAnchor="middle"
                fontSize="10"
                fill="var(--text-muted, #94a3b8)"
              >
                {d.label}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

export function HorizontalMeterList({
  items,
}: {
  items: Array<{ label: string; count: number; total: number; color?: string }>
}) {
  return (
    <div className="flex flex-col gap-10">
      {items.map(it => {
        const pct = it.total > 0 ? Math.round((it.count / it.total) * 100) : 0
        return (
          <div key={it.label}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: 4 }}>
              <span className="text-secondary">{it.label}</span>
              <span style={{ fontWeight: 600 }}>
                {it.count} <span className="text-muted" style={{ fontWeight: 400 }}>({pct}%)</span>
              </span>
            </div>
            <div style={{ height: 7, borderRadius: 999, background: 'var(--color-muted, rgba(148,163,184,0.18))', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${pct}%`,
                  height: '100%',
                  borderRadius: 999,
                  background: it.color || 'var(--color-primary, #3b82f6)',
                  transition: 'width 0.3s ease',
                }}
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}
