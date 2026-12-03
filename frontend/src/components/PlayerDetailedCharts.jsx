import { useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import BodyHitDiagram from './BodyHitDiagram.jsx'

const tooltipStyle = {
  background: '#10121e',
  border: '1px solid #29304a',
  borderRadius: 8,
  color: '#e2e6f5',
  fontSize: 12,
}

const DISTANCE_LABELS = {
  dist_0_30: '0–30 m',
  dist_30_80: '30–80 m',
  dist_80_120: '80–120 m',
  dist_120_1000: '120–1000 m',
}

const RADAR_METRICS = [
  { name: 'Damage', player: 'damage', team: 'avg_damage' },
  { name: 'Accuracy', player: 'accuracy', team: 'accuracy_pct', pct: true },
  { name: 'Headshot', player: 'headshot', team: 'headshot_rate_pct', pct: true },
  { name: 'Support', player: 'support_score', team: 'avg_support_score' },
  { name: 'Supplies', player: 'supplies_score', team: 'avg_supplies_score' },
  { name: 'Rescues', player: 'rescues', team: 'avg_rescues' },
  { name: 'Survival', player: 'survival_time_seconds', team: 'avg_survival_time_seconds' },
]

function playerRaw(aggregates, key) {
  if (key === 'accuracy') return aggregates?.weighted?.accuracy_pct
  if (key === 'headshot') return aggregates?.weighted?.headshot_rate_pct
  return aggregates?.averages?.[key]
}

function rawLabel(value, pct = false) {
  if (value == null || !Number.isFinite(Number(value))) return '—'
  return `${Number(value).toLocaleString(undefined, { maximumFractionDigits: 1 })}${pct ? '%' : ''}`
}

function playerMetricCount(aggregates, key) {
  if (key === 'accuracy' || key === 'headshot') {
    return aggregates?.weighted?.complete_record_count || 0
  }
  return aggregates?.averages?.[`${key}_count`] || 0
}

function rosterMetricCount(rosterAverage, metric) {
  if (metric.player === 'accuracy') return rosterAverage?.accuracy_record_count || 0
  if (metric.player === 'headshot') return rosterAverage?.headshot_record_count || 0
  return rosterAverage?.[`${metric.team}_count`] || 0
}

function PlayerRadar({ aggregates, rosterAverage, title = 'Player vs roster average', compact = false, lowSample = false }) {
  const data = RADAR_METRICS.map(metric => {
    const playerValue = playerRaw(aggregates, metric.player)
    const rosterValue = rosterAverage?.[metric.team]
    const max = Math.max(Number(playerValue) || 0, Number(rosterValue) || 0)
    return {
      metric: metric.name,
      playerScore: max ? Number(playerValue || 0) * 100 / max : 0,
      rosterScore: max ? Number(rosterValue || 0) * 100 / max : 0,
      playerRaw: rawLabel(playerValue, metric.pct),
      rosterRaw: rawLabel(rosterValue, metric.pct),
      playerCount: playerMetricCount(aggregates, metric.player),
      rosterCount: rosterMetricCount(rosterAverage, metric),
    }
  })
  const tooltip = ({ active, payload, label }) => {
    if (!active || !payload?.length) return null
    const row = payload[0].payload
    return (
      <div className="rounded-lg border border-[#29304a] bg-[#10121e] p-3 text-xs shadow-xl">
        <p className="mb-2 font-semibold text-white">{label}</p>
        <p className="text-cyan-200">Player: {row.playerRaw}</p>
        <p className="text-[10px] text-[#737b9e]">{row.playerCount} records</p>
        <p className="mt-1 text-violet-200">Roster average: {row.rosterRaw}</p>
        <p className="text-[10px] text-[#737b9e]">{row.rosterCount} records</p>
      </div>
    )
  }
  return (
    <article className="min-w-0 rounded-xl border border-[#1e2235] bg-[#10121e] p-4 sm:p-5">
      {!compact && (
        <header className="mb-2">
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-400">Performance profile</p>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mt-1 text-base font-bold text-white">{title}</h2>
            {lowSample && <span className="rounded-full bg-amber-400/10 px-2 py-1 text-[9px] font-bold uppercase tracking-wide text-amber-200">Low sample</span>}
          </div>
        </header>
      )}
      <div className="fluid-chart">
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={data} outerRadius="72%">
            <PolarGrid stroke="#30354d" />
            <PolarAngleAxis dataKey="metric" tick={{ fill: '#aeb5d2', fontSize: 10 }} />
            <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
            <Tooltip content={tooltip} />
            <Radar name="Player" dataKey="playerScore" stroke="#22d3ee" fill="#22d3ee" fillOpacity={0.28} />
            <Radar name="Roster average" dataKey="rosterScore" stroke="#a78bfa" fill="#a78bfa" fillOpacity={0.14} />
          </RadarChart>
        </ResponsiveContainer>
      </div>
      <div className="flex flex-wrap justify-center gap-4 text-[10px] text-[#8e96b4]">
        <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-cyan-400" />Player</span>
        <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-violet-400" />Roster average</span>
      </div>
    </article>
  )
}

function ChartHeading({ kicker, title, lowSample }) {
  return (
    <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-400">{kicker}</p>
        <h2 className="mt-1 text-base font-bold text-white">{title}</h2>
      </div>
      {lowSample && <span className="rounded-full bg-amber-400/10 px-2 py-1 text-[9px] font-bold uppercase tracking-wide text-amber-200">Low sample</span>}
    </header>
  )
}

function Panel({ children, lowSample }) {
  return <article className={`min-w-0 rounded-xl border border-[#1e2235] bg-[#10121e] p-4 sm:p-5 ${lowSample ? 'opacity-75' : ''}`}>{children}</article>
}

function TrendChart({ series, lowSample }) {
  const [windowSize, setWindowSize] = useState('all')
  const data = windowSize === 'all' ? series : series.slice(-Number(windowSize))
  return (
    <Panel lowSample={lowSample}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <ChartHeading kicker="Match-by-match" title="Damage, accuracy & headshots" lowSample={lowSample} />
        <div className="flex gap-1">
          {['5', '10', 'all'].map(value => (
            <button key={value} type="button" onClick={() => setWindowSize(value)} className={`min-h-9 rounded-md px-2 text-[10px] font-semibold ${windowSize === value ? 'bg-cyan-400/15 text-cyan-200' : 'text-[#737b9e] hover:bg-white/5'}`}>
              {value === 'all' ? 'All' : `Last ${value}`}
            </button>
          ))}
        </div>
      </div>
      {data.length ? (
        <div className="fluid-chart">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -12 }}>
              <CartesianGrid stroke="#22263b" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" interval="preserveStartEnd" minTickGap={18} tick={{ fill: '#737b9e', fontSize: 9 }} axisLine={{ stroke: '#30354d' }} tickLine={false} />
              <YAxis yAxisId="damage" width={42} tick={{ fill: '#737b9e', fontSize: 9 }} axisLine={false} tickLine={false} />
              <YAxis yAxisId="rate" orientation="right" width={34} tick={{ fill: '#737b9e', fontSize: 9 }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={tooltipStyle}
                labelFormatter={(label, payload) => {
                  const row = payload?.[0]?.payload
                  return `${row?.uploaded_at || label}${row?.weapon_name ? ` · ${row.weapon_name}` : ''}`
                }}
                formatter={(value, name) => [`${Number(value).toFixed(name === 'Damage' ? 0 : 1)}${name === 'Damage' ? '' : '%'}`, name]}
              />
              <Bar yAxisId="damage" dataKey="damage" name="Damage" fill="#22d3ee" fillOpacity={0.75} radius={[3, 3, 0, 0]} />
              <Line yAxisId="rate" type="monotone" dataKey="accuracy_pct" name="Accuracy" stroke="#a78bfa" strokeWidth={2} dot={false} connectNulls />
              <Line yAxisId="rate" type="monotone" dataKey="headshot_rate_pct" name="Headshot rate" stroke="#fbbf24" strokeWidth={2} dot={false} connectNulls />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      ) : <p className="py-12 text-center text-xs text-[#737b9e]">No trend data available.</p>}
    </Panel>
  )
}

function DistanceChart({ aggregates, lowSample }) {
  const data = Object.entries(DISTANCE_LABELS).map(([key, band]) => ({
    band,
    count: aggregates?.distance_hits?.[key]?.count || 0,
    share: aggregates?.distance_hits?.[key]?.share_pct,
  }))
  return (
    <Panel lowSample={lowSample}>
      <ChartHeading kicker="Engagements" title="Shooting distance" lowSample={lowSample} />
      <div className="fluid-chart">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 2, right: 18, bottom: 2, left: 12 }}>
            <CartesianGrid stroke="#22263b" strokeDasharray="3 3" horizontal={false} />
            <XAxis type="number" tick={{ fill: '#737b9e', fontSize: 9 }} axisLine={{ stroke: '#30354d' }} tickLine={false} />
            <YAxis type="category" dataKey="band" width={70} tick={{ fill: '#aeb5d2', fontSize: 10 }} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={tooltipStyle} formatter={(value, name, item) => [name === 'Hits' ? `${value} hits · ${Number(item.payload.share || 0).toFixed(1)}%` : value, name]} />
            <Bar dataKey="count" name="Hits" fill="#22d3ee" radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  )
}

function WeaponChart({ aggregates, lowSample }) {
  const weapons = aggregates?.weapons || []
  return (
    <Panel lowSample={lowSample}>
      <ChartHeading kicker="Loadout" title="Weapon usage" lowSample={lowSample} />
      {weapons.length ? (
        <>
          <div className="fluid-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weapons.slice(0, 8)} margin={{ top: 4, right: 4, bottom: 12, left: -14 }}>
                <CartesianGrid stroke="#22263b" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="weapon_name" interval={0} angle={-20} textAnchor="end" height={48} tick={{ fill: '#aeb5d2', fontSize: 9 }} axisLine={{ stroke: '#30354d' }} tickLine={false} />
                <YAxis width={40} tick={{ fill: '#737b9e', fontSize: 9 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} formatter={value => [`${Math.round(value)} sec`, 'Usage time']} />
                <Bar dataKey="total_time_seconds" name="Usage time" fill="#a78bfa" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="touch-scroll mt-2">
            <table className="w-full min-w-[380px] text-left text-[10px]">
              <thead className="text-[#737b9e]"><tr><th className="py-2">Weapon</th><th className="py-2">Time used</th><th className="py-2">Records</th></tr></thead>
              <tbody>{weapons.map(item => <tr key={item.weapon_name} className="border-t border-[#1e2235] text-[#c8cde8]"><td className="py-2">{item.weapon_name}</td><td className="py-2 font-mono">{Math.round(item.total_time_seconds)} sec ({item.time_record_count} rec)</td><td className="py-2 font-mono">{item.record_count}</td></tr>)}</tbody>
            </table>
          </div>
        </>
      ) : <p className="py-12 text-center text-xs text-[#737b9e]">No weapon data available.</p>}
    </Panel>
  )
}

export default function PlayerDetailedCharts({ series, aggregates, rosterAverage }) {
  const radarLowSample = RADAR_METRICS.some(metric =>
    playerMetricCount(aggregates, metric.player) < 3
    || rosterMetricCount(rosterAverage, metric) < 3,
  )
  const trendSamples = series.filter(item =>
    item.damage != null || item.accuracy_pct != null || item.headshot_rate_pct != null,
  ).length
  const weaponSamples = (aggregates?.weapons || []).reduce((sum, weapon) => sum + weapon.record_count, 0)
  return (
    <section className="grid min-w-0 gap-4 xl:grid-cols-2">
      <PlayerRadar aggregates={aggregates} rosterAverage={rosterAverage} lowSample={radarLowSample} />
      <DistanceChart aggregates={aggregates} lowSample={(aggregates?.distance_record_count || 0) < 3} />
      <TrendChart series={series} lowSample={trendSamples < 3} />
      <WeaponChart aggregates={aggregates} lowSample={weaponSamples < 3} />
    </section>
  )
}

function SummaryRadar({ players }) {
  const data = RADAR_METRICS.map(metric => {
    const values = players.map(player => {
      if (metric.player === 'accuracy') return player.accuracy_pct
      if (metric.player === 'headshot') return player.headshot_rate_pct
      return player[`avg_${metric.player}`]
    })
    const max = Math.max(...values.map(value => Number(value) || 0))
    return {
      metric: metric.name,
      ...Object.fromEntries(players.map((player, index) => [
        `p${index}`,
        max ? Number(values[index] || 0) * 100 / max : 0,
      ])),
      raw: values,
    }
  })
  return (
    <div className="fluid-chart">
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={data} outerRadius="72%">
          <PolarGrid stroke="#30354d" />
          <PolarAngleAxis dataKey="metric" tick={{ fill: '#aeb5d2', fontSize: 9 }} />
          <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(value, name, item) => [
              rawLabel(item.payload.raw[Number(name.slice(1))]),
              players[Number(name.slice(1))]?.ign || name,
            ]}
          />
          {players.map((player, index) => (
            <Radar key={player.uid} name={player.ign} dataKey={`p${index}`} stroke={index ? '#a78bfa' : '#22d3ee'} fill={index ? '#a78bfa' : '#22d3ee'} fillOpacity={0.14} />
          ))}
        </RadarChart>
      </ResponsiveContainer>
    </div>
  )
}

export function PlayerCompareVisuals({ players }) {
  const selected = players.filter(Boolean).slice(0, 2)
  const differences = [
    ['Damage', 'avg_damage'],
    ['Eliminations', 'avg_eliminations'],
    ['Knock outs', 'avg_knock_outs'],
    ['Accuracy', 'accuracy_pct'],
    ['Headshot rate', 'headshot_rate_pct'],
    ['Support', 'avg_support_score'],
    ['Supplies', 'avg_supplies_score'],
    ['Rescues', 'avg_rescues'],
    ['Assists', 'avg_assists'],
    ['Health restored', 'avg_health_restored'],
    ['Survival time', 'avg_survival_time_seconds'],
  ]
  if (selected.length !== 2) return null
  return (
    <section className="space-y-4 rounded-xl border border-[#1e2235] bg-[#0b0d17] p-4">
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <Panel>
          <ChartHeading kicker="Compare" title="Overlaid player profiles" />
          <SummaryRadar players={selected} />
          <div className="mt-2 flex flex-wrap justify-center gap-4 text-[10px] text-[#aeb5d2]">
            {selected.map((player, index) => <span key={player.uid}><i className={`mr-1 inline-block h-2 w-2 rounded-full ${index ? 'bg-violet-400' : 'bg-cyan-400'}`} />{player.ign}</span>)}
          </div>
        </Panel>
        <Panel>
          <ChartHeading kicker="Comparison" title="Average stat differences" />
          <div className="space-y-3">
            {differences.map(([label, key]) => {
              const a = selected[0][key] == null ? null : Number(selected[0][key])
              const b = selected[1][key] == null ? null : Number(selected[1][key])
              const delta = Number.isFinite(a) && Number.isFinite(b) ? a - b : null
              const countFor = player => key === 'accuracy_pct'
                ? player.accuracy_record_count || 0
                : key === 'headshot_rate_pct'
                  ? player.headshot_record_count || 0
                  : player[`${key}_count`] || 0
              return (
                <div key={key} className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1e2235] pb-2 text-xs last:border-0">
                  <span className="text-[#aeb5d2]">{label}</span>
                  <span className="font-mono text-cyan-200">{rawLabel(selected[0][key], key.includes('pct'))} <small className="text-[#737b9e]">({countFor(selected[0])} rec)</small></span>
                  <span className="font-mono text-violet-200">{rawLabel(selected[1][key], key.includes('pct'))} <small className="text-[#737b9e]">({countFor(selected[1])} rec)</small></span>
                  <span className="basis-full text-right text-[10px] text-[#737b9e]">Difference: {delta == null ? '—' : rawLabel(delta, key.includes('pct'))}</span>
                </div>
              )
            })}
          </div>
        </Panel>
      </div>
      <div className="grid min-w-0 gap-4 md:grid-cols-2">
        {selected.map(player => (
          <Panel key={player.uid} lowSample={player.record_count < 3}>
            <ChartHeading kicker={player.ign} title="Body hit map" lowSample={player.record_count < 3} />
            <BodyHitDiagram
              compact
              records={[Object.fromEntries(
                ['hits_head', 'hits_body', 'hits_arms_legs', 'hits_hands', 'hits_feet']
                  .map(key => [key, player.body_part_hits?.[key]?.count || 0]),
              )]}
            />
          </Panel>
        ))}
      </div>
    </section>
  )
}
