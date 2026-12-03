import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

const tooltipStyle = {
  background: '#10121e',
  border: '1px solid #29304a',
  borderRadius: 8,
  color: '#e2e6f5',
  fontSize: 12,
}

const CHARTS = [
  { key: 'damage', label: 'Damage over time', color: '#22d3ee', suffix: '' },
  { key: 'accuracy_pct', label: 'Accuracy over time', color: '#a78bfa', suffix: '%' },
  { key: 'headshot_rate_pct', label: 'Headshot rate over time', color: '#fbbf24', suffix: '%' },
]

export default function PlayerDetailedCharts({ series }) {
  return (
    <section className="space-y-4">
      {CHARTS.map(chart => (
        <article key={chart.key} className="rounded-xl border border-[#1e2235] bg-[#10121e] p-4 sm:p-5">
          <div className="mb-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-400">Trend</p>
            <h2 className="mt-1 text-base font-bold text-white">{chart.label}</h2>
          </div>
          <div className="fluid-chart">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={series} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
                <CartesianGrid stroke="#22263b" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  interval="preserveStartEnd"
                  minTickGap={20}
                  tick={{ fill: '#737b9e', fontSize: 10 }}
                  axisLine={{ stroke: '#30354d' }}
                  tickLine={false}
                />
                <YAxis
                  width={42}
                  tick={{ fill: '#737b9e', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  labelStyle={{ color: '#737b9e' }}
                  formatter={value => [
                    `${Number(value).toFixed(chart.key === 'damage' ? 0 : 1)}${chart.suffix}`,
                    chart.label,
                  ]}
                  labelFormatter={(label, payload) => payload?.[0]?.payload?.uploaded_at || label}
                />
                <Line
                  type="monotone"
                  dataKey={chart.key}
                  stroke={chart.color}
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: chart.color, strokeWidth: 0 }}
                  activeDot={{ r: 5 }}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </article>
      ))}
    </section>
  )
}
