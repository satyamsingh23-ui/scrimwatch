import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Crosshair, Target, TrendingDown, TrendingUp } from 'lucide-react'
import { getPlayerDetail, getPlayerDetailSummary } from '../utils/api.js'
import BodyHitDiagram from '../components/BodyHitDiagram.jsx'

const PlayerDetailedCharts = lazy(() => import('../components/PlayerDetailedCharts.jsx'))
const GUILD_KEY = 'sw_guild_id'

function safeGuildId() {
  try {
    return localStorage.getItem(GUILD_KEY) || ''
  } catch {
    return ''
  }
}

function numberOrNull(value) {
  const parsed = Number(value)
  return value == null || !Number.isFinite(parsed) ? null : parsed
}

function pretty(value, digits = 1) {
  return value == null ? '—' : Number(value).toLocaleString(undefined, {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  })
}

function metricValue(value, unit = '') {
  return value == null ? '—' : `${pretty(value)}${unit}`
}

function BodyHitSection({ records, sample, onSampleChange, weapon, onWeaponChange }) {
  const weapons = [...new Set(records.map(record => record.weapon_name).filter(Boolean))]
  const weaponRecords = records.filter(record => weapon === 'all' || record.weapon_name === weapon)
  const sampleRecords = sample === 'last5' ? weaponRecords.slice(0, 5) : weaponRecords
  const hitRecordCount = sampleRecords.filter(record =>
    ['hits_head', 'hits_body', 'hits_arms_legs', 'hits_hands', 'hits_feet']
      .some(field => record[field] != null),
  ).length
  return (
    <section className="rounded-xl border border-[#1e2235] bg-[#10121e] p-4 sm:p-5">
      <header className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-400">Hit distribution</p>
        <h2 className="mt-1 text-base font-bold text-white">Body hit map</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Body diagram record window"
            value={sample}
            onChange={event => onSampleChange(event.target.value)}
            className="min-h-10 rounded-lg border border-[#29304a] bg-[#0b0d17] px-2 text-xs text-[#d8deef]"
          >
            <option value="all">All records</option>
            <option value="last5">Last 5</option>
          </select>
          <select
            aria-label="Filter body diagram by weapon"
            value={weapon}
            onChange={event => onWeaponChange(event.target.value)}
            className="min-h-10 max-w-40 rounded-lg border border-[#29304a] bg-[#0b0d17] px-2 text-xs text-[#d8deef]"
          >
            <option value="all">All weapons</option>
            {weapons.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </div>
      </header>
      {hitRecordCount < 3 && (
        <p className="mb-2 text-right text-[10px] font-bold uppercase tracking-wide text-amber-200">Low sample · {hitRecordCount} records</p>
      )}
      {sampleRecords.length ? (
        <BodyHitDiagram records={sampleRecords} />
      ) : (
        <p className="py-12 text-center text-xs text-[#737b9e]">No hit data for this selection.</p>
      )}
      <div className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-[10px] text-[#737b9e]">
        <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-[#414657]" />0 hits</span>
        <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-yellow-400" />under 15%</span>
        <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-orange-400" />15–40%</span>
        <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-orange-800" />over 40%</span>
      </div>
    </section>
  )
}

function Sparkline({ values, color = '#22d3ee' }) {
  const numbers = values.map(Number).filter(Number.isFinite)
  if (numbers.length < 2) return <span className="text-[10px] text-[#515a7a]">No trend</span>
  const low = Math.min(...numbers)
  const range = Math.max(...numbers) - low || 1
  const points = numbers.map((value, index) => {
    const x = 2 + index * 96 / (numbers.length - 1)
    const y = 22 - ((value - low) / range) * 18
    return `${x},${y}`
  }).join(' ')
  return <svg viewBox="0 0 100 24" aria-hidden="true" className="h-6 w-24"><polyline points={points} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
}

function AnalysisPanel({ records, aggregates, rosterPlayers }) {
  if (records.length < 3) {
    return (
      <section className="rounded-xl border border-[#1e2235] bg-[#10121e] p-4 sm:p-5">
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-400">Analysis</p>
        <p className="mt-3 text-sm text-[#aeb5d2]">Not enough data yet</p>
        <p className="mt-1 text-xs text-[#737b9e]">At least 3 records are needed before drawing conclusions.</p>
      </section>
    )
  }

  const rosterRates = rosterPlayers
    .map(candidate => numberOrNull(candidate.headshot_rate_pct))
    .filter(value => value != null)
  const rosterAverage = rosterRates.length
    ? rosterRates.reduce((sum, value) => sum + value, 0) / rosterRates.length
    : null
  const playerRate = numberOrNull(aggregates.weighted.headshot_rate_pct)
  const distances = Object.entries(aggregates.distance_hits)
    .map(([key, value]) => ({ key, ...value }))
  const distanceTotal = distances.reduce((sum, item) => sum + (Number(item.count) || 0), 0)
  const distanceRecordCount = records.filter(record =>
    ['dist_0_30', 'dist_30_80', 'dist_80_120', 'dist_120_1000']
      .some(field => record[field] != null),
  ).length
  const topDistance = [...distances].sort((a, b) => b.count - a.count)[0]
  const closeShare = distanceTotal
    ? (Number(aggregates.distance_hits.dist_0_30?.count || 0) / distanceTotal) * 100
    : null
  const damageSeries = aggregates.time_series.filter(item => item.damage != null)
  const firstDamage = damageSeries[0]?.damage
  const lastDamage = damageSeries.at(-1)?.damage
  const damageChange = firstDamage != null && lastDamage != null
    ? Number(lastDamage) - Number(firstDamage)
    : null
  const insights = []

  if (playerRate != null) {
    insights.push({
      title: 'Headshot rate',
      text: rosterAverage == null
        ? `${pretty(playerRate)}% weighted across ${aggregates.weighted.complete_record_count} complete records.`
        : `${pretty(playerRate)}% for this player vs ${pretty(rosterAverage)}% roster average across ${rosterRates.length} players.`,
      count: `${aggregates.weighted.complete_record_count} records`,
    })
  }
  if (topDistance && distanceTotal) {
    const label = {
      dist_0_30: '0–30 m',
      dist_30_80: '30–80 m',
      dist_80_120: '80–120 m',
      dist_120_1000: '120–1000 m',
    }[topDistance.key]
    insights.push({
      title: 'Engagement distance',
      text: closeShare != null && closeShare >= 99.5
        ? `Mostly close-range: ${pretty(closeShare)}% of hits within 30 m.`
        : `Most hits were at ${label} (${pretty(topDistance.share_pct)}% of distance hits).`,
      count: `${distanceRecordCount} records · ${distanceTotal.toLocaleString()} classified hits`,
    })
  }
  insights.push({
    title: 'Support per match',
    text: `${pretty(aggregates.averages.rescues, 2)} rescues and ${pretty(aggregates.averages.health_restored, 1)} health restored per record.`,
    count: `${aggregates.averages.rescues_count} rescue records · ${aggregates.averages.health_restored_count} health records`,
  })
  if (damageChange != null) {
    const increasing = damageChange >= 0
    insights.push({
      title: 'Damage trend',
      text: `${increasing ? 'Increased' : 'Decreased'} by ${pretty(Math.abs(damageChange), 0)} damage from the oldest to latest available record.`,
      count: `${damageSeries.length} records`,
      positive: increasing,
    })
  }

  return (
    <section className="rounded-xl border border-[#1e2235] bg-[#10121e] p-4 sm:p-5">
      <header className="mb-4">
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-400">Analysis</p>
        <h2 className="mt-1 text-base font-bold text-white">Recent performance insights</h2>
      </header>
      <div className="grid gap-3 sm:grid-cols-2">
        {insights.map(insight => (
          <article key={insight.title} className="rounded-lg border border-[#1e2235] bg-[#0b0d17] p-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-cyan-200">
              {insight.positive === true ? <TrendingUp size={14} /> : insight.positive === false ? <TrendingDown size={14} /> : <Target size={14} />}
              {insight.title}
            </div>
            <p className="mt-2 text-sm leading-relaxed text-[#d8deef]">{insight.text}</p>
            <p className="mt-2 text-[10px] font-mono text-[#737b9e]">Based on {insight.count}</p>
          </article>
        ))}
      </div>
    </section>
  )
}

export default function PlayerDetailPage() {
  const { uid: routeUid } = useParams()
  const uid = routeUid || ''
  const [guildId] = useState(safeGuildId)
  const [days, setDays] = useState('all')
  const [data, setData] = useState(null)
  const [rosterPlayers, setRosterPlayers] = useState([])
  const [rosterAverage, setRosterAverage] = useState(null)
  const [bodySample, setBodySample] = useState('all')
  const [bodyWeapon, setBodyWeapon] = useState('all')
  const [loading, setLoading] = useState(Boolean(guildId))
  const [error, setError] = useState('')

  const loadPlayer = useCallback(async () => {
    if (!guildId || !uid) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      const detailResponse = await getPlayerDetail(guildId, uid, days)
      setData(detailResponse.data)
      try {
        const rosterResponse = await getPlayerDetailSummary(guildId)
        setRosterPlayers(rosterResponse.data?.players || [])
        setRosterAverage(rosterResponse.data?.roster_average || null)
      } catch (summaryError) {
        console.error('Roster detail summary fetch failed:', summaryError)
        setRosterPlayers([])
        setRosterAverage(null)
      }
    } catch (requestError) {
      setData(null)
      setError(requestError.response?.data?.detail || requestError.message || 'Unable to load player detailed stats.')
    } finally {
      setLoading(false)
    }
  }, [guildId, uid, days])

  useEffect(() => {
    loadPlayer()
  }, [loadPlayer])

  const aggregates = data?.aggregates
  const records = data?.records || []
  const series = useMemo(
    () => (aggregates?.time_series || []).map((item, index) => ({
      ...item,
      label: `#${index + 1}`,
      uploaded_at: item.uploaded_at
        ? new Date(item.uploaded_at.replace(' ', 'T') + (item.uploaded_at.includes('Z') ? '' : 'Z')).toLocaleDateString()
        : `Record ${index + 1}`,
    })),
    [aggregates],
  )
  const kpis = [
    { label: 'Avg damage', value: aggregates?.averages.damage, count: aggregates?.averages.damage_count, roster: rosterAverage?.avg_damage, trend: 'damage' },
    { label: 'Avg eliminations', value: aggregates?.averages.eliminations, count: aggregates?.averages.eliminations_count, roster: rosterAverage?.avg_eliminations, trend: 'eliminations' },
    { label: 'Accuracy', value: aggregates?.weighted.accuracy_pct, unit: '%', count: aggregates?.weighted.complete_record_count, roster: rosterAverage?.accuracy_pct, trend: 'accuracy_pct' },
    { label: 'Headshot rate', value: aggregates?.weighted.headshot_rate_pct, unit: '%', count: aggregates?.weighted.complete_record_count, roster: rosterAverage?.headshot_rate_pct, trend: 'headshot_rate_pct' },
    { label: 'Avg support score', value: aggregates?.averages.support_score, count: aggregates?.averages.support_score_count, roster: rosterAverage?.avg_support_score, trend: 'support_score' },
    { label: 'Avg supplies score', value: aggregates?.averages.supplies_score, count: aggregates?.averages.supplies_score_count, roster: rosterAverage?.avg_supplies_score, trend: 'supplies_score' },
  ]

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/stats" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#29304a] bg-[#10121e] px-3 text-xs font-semibold text-[#c8cde8] transition hover:border-cyan-400/40 hover:text-cyan-200">
          <ArrowLeft size={15} /> Player stats
        </Link>
        <label className="flex items-center gap-2 text-xs text-[#8189a9]">
          Window
          <select value={days} onChange={event => setDays(event.target.value)} className="min-h-11 rounded-lg border border-[#29304a] bg-[#10121e] px-3 text-sm text-[#d8deef]">
            <option value="all">All time</option><option value="365">Last year</option><option value="90">90 days</option><option value="30">30 days</option><option value="7">7 days</option><option value="1">24 hours</option>
          </select>
        </label>
      </div>

      {loading ? (
        <div className="rounded-xl border border-[#1e2235] bg-[#10121e] px-4 py-12 text-center">
          <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-cyan-400/25 border-t-cyan-400" />
          <p className="mt-3 font-mono text-xs text-[#7f86a8]">Loading detailed player stats…</p>
        </div>
      ) : error ? (
        <div role="alert" className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-8 text-center text-sm text-rose-300">{error}</div>
      ) : !guildId ? (
        <div className="rounded-xl border border-[#1e2235] bg-[#10121e] px-4 py-12 text-center text-sm text-[#c8cde8]">Set a Server ID on Player Stats or Roster before viewing player details.</div>
      ) : !data || !data.record_count ? (
        <div className="rounded-xl border border-dashed border-[#29304a] bg-[#10121e] px-4 py-12 text-center">
          <Crosshair className="mx-auto text-[#515a7a]" size={28} />
          <p className="mt-3 text-sm font-semibold text-[#c8cde8]">No detailed stats yet. Post screenshots in this player's channel.</p>
        </div>
      ) : (
        <>
          <header className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-[#1e2235] bg-gradient-to-br from-[#111522] via-[#0c0e18] to-[#080a12] p-5 sm:p-7">
            <div className="flex min-w-0 items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-cyan-300/30 bg-cyan-400/10 text-xl font-black text-cyan-200">
                {data.player.ign.split(/[\s_-]/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase()).join('') || '?'}
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-400">Player detailed stats</p>
                <h1 className="mt-1 break-words text-[clamp(1.4rem,4vw,2rem)] font-black text-white">{data.player.ign}</h1>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  <span className="break-all font-mono text-[#c8cde8]">UID {data.player.uid}</span>
                  <span className={`rounded-full border px-2 py-1 text-[9px] font-bold uppercase ${
                    data.player.role === 'starter'
                      ? 'border-cyan-300/20 bg-cyan-300/10 text-cyan-200'
                      : 'border-violet-300/20 bg-violet-300/10 text-violet-200'
                  }`}>{data.player.role === 'starter' ? 'Starter' : 'Substitute'}</span>
                  <span className="text-[#737b9e]">{data.record_count} records</span>
                </div>
              </div>
            </div>
            {data.records_truncated && (
              <p className="text-[10px] text-amber-300">Showing the 500 most recent records; aggregates include all records.</p>
            )}
          </header>

          <section className="fluid-grid gap-3">
            {kpis.map(metric => {
              const difference = metric.value == null || metric.roster == null
                ? null
                : metric.value - metric.roster
              const differencePct = difference == null || !metric.roster
                ? null
                : difference / Math.abs(metric.roster) * 100
              const trend = metric.trend
                ? series.map(item => item[metric.trend]).filter(value => value != null)
                : []
              return (
                <article key={metric.label} className={`rounded-xl border border-[#1e2235] bg-[#10121e] p-4 ${metric.count < 3 ? 'opacity-75' : ''}`}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#737b9e]">{metric.label}</p>
                    <Sparkline values={trend} />
                  </div>
                  <p className="mt-1 font-mono text-[clamp(1.25rem,3vw,1.75rem)] font-black text-cyan-200">{metricValue(metric.value, metric.unit || '')}</p>
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[10px]">
                    <span className="text-[#646c8c]">{metric.count} of {data.record_count} records</span>
                    {metric.count < 3 && <span className="rounded-full bg-amber-400/10 px-2 py-0.5 font-bold text-amber-200">Low sample</span>}
                    {difference != null && (
                      <span className={difference >= 0 ? 'text-emerald-300' : 'text-orange-300'}>
                        {difference >= 0 ? '▲' : '▼'} {differencePct == null ? pretty(Math.abs(difference)) : `${Math.abs(differencePct).toFixed(1)}%`} vs roster
                      </span>
                    )}
                  </div>
                </article>
              )
            })}
          </section>

          <div className="grid min-w-0 gap-4 xl:grid-cols-2">
            <BodyHitSection
              records={records}
              sample={bodySample}
              onSampleChange={setBodySample}
              weapon={bodyWeapon}
              onWeaponChange={setBodyWeapon}
            />
            <section className="rounded-xl border border-[#1e2235] bg-[#10121e] p-4 sm:p-5">
              <header className="mb-4">
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-400">Engagements</p>
                <h2 className="mt-1 text-base font-bold text-white">Shooting distance</h2>
              </header>
              <div className="space-y-4">
                {[
                  ['dist_0_30', '0–30 m'],
                  ['dist_30_80', '30–80 m'],
                  ['dist_80_120', '80–120 m'],
                  ['dist_120_1000', '120–1000 m'],
                ].map(([key, label]) => {
                  const metric = aggregates.distance_hits[key]
                  const share = Number(metric.share_pct) || 0
                  return (
                    <div key={key}>
                      <div className="mb-1.5 flex justify-between gap-3 text-xs">
                        <span className="text-[#aeb5d2]">{label}</span>
                        <span className="font-mono text-white">{Number(metric.count).toLocaleString()} · {pretty(share)}%</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-[#20243a]">
                        <div className="h-full rounded-full bg-cyan-400" style={{ width: `${Math.min(share, 100)}%` }} />
                      </div>
                    </div>
                  )
                })}
              </div>
              <p className="mt-4 text-[10px] text-[#737b9e]">Based on {Object.values(aggregates.distance_hits).reduce((sum, item) => sum + item.count, 0).toLocaleString()} classified hits.</p>
            </section>
          </div>

          <AnalysisPanel
            records={records}
            aggregates={aggregates}
            rosterPlayers={rosterPlayers}
          />

          <section className="overflow-hidden rounded-xl border border-[#1e2235] bg-[#10121e]">
            <header className="p-4 sm:p-5">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-400">Loadout</p>
              <h2 className="mt-1 text-base font-bold text-white">Weapon performance</h2>
            </header>
            {aggregates.weapons.length ? (
              <div className="touch-scroll">
                <table className="w-full min-w-[560px] border-collapse text-left text-xs">
                  <thead className="border-y border-[#1e2235] bg-[#0b0d17] text-[10px] uppercase tracking-wider text-[#737b9e]">
                    <tr><th className="px-4 py-3">Weapon</th><th className="px-4 py-3">Records</th><th className="px-4 py-3">Time used</th><th className="px-4 py-3">Avg damage</th><th className="px-4 py-3">Avg eliminations</th></tr>
                  </thead>
                  <tbody>
                    {aggregates.weapons.map(weapon => (
                      <tr key={weapon.weapon_name} className="border-b border-[#1e2235] last:border-0">
                        <td className="px-4 py-3 font-semibold text-white">{weapon.weapon_name}</td>
                        <td className="px-4 py-3 font-mono text-[#c8cde8]">{weapon.record_count}</td>
                        <td className="px-4 py-3 font-mono text-[#c8cde8]">{pretty(weapon.total_time_seconds, 0)} sec <span className="text-[10px] text-[#737b9e]">({weapon.time_record_count} records)</span></td>
                        <td className="px-4 py-3 font-mono text-[#c8cde8]">{pretty(weapon.avg_damage, 0)}</td>
                        <td className="px-4 py-3 font-mono text-[#c8cde8]">{pretty(weapon.avg_eliminations, 1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="px-4 pb-5 text-xs text-[#737b9e]">No readable weapon names in these records.</p>}
          </section>

          <Suspense fallback={<div className="rounded-xl border border-[#1e2235] bg-[#10121e] p-8 text-center text-xs text-[#737b9e]">Loading charts…</div>}>
            <PlayerDetailedCharts
              series={series}
              records={records}
              aggregates={aggregates}
              rosterAverage={rosterAverage}
            />
          </Suspense>

          <section className="overflow-hidden rounded-xl border border-[#1e2235] bg-[#10121e]">
            <header className="p-4 sm:p-5">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-400">History</p>
              <h2 className="mt-1 text-base font-bold text-white">Recent records</h2>
            </header>
            <div className="space-y-2 px-4 pb-4 sm:hidden">
              {records.slice(0, 30).map(record => (
                <article key={record.id} className="rounded-lg border border-[#1e2235] bg-[#0b0d17] p-3">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="text-xs font-semibold text-white">{record.weapon_name || 'Unknown weapon'}</span>
                    <span className="font-mono text-[10px] text-[#737b9e]">{record.uploaded_at}</span>
                  </div>
                  <div className="responsive-detail-grid mt-3 gap-2">
                    {[
                      ['Damage', record.damage],
                      ['Eliminations', record.eliminations],
                      ['Accuracy', record.accuracy_pct == null ? null : `${record.accuracy_pct}%`],
                      ['Headshot', record.headshot_rate_pct == null ? null : `${record.headshot_rate_pct}%`],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded bg-[#10121e] p-2">
                        <p className="text-[9px] uppercase tracking-wide text-[#737b9e]">{label}</p>
                        <p className="mt-1 break-words font-mono text-xs text-[#d8deef]">{value ?? '—'}</p>
                      </div>
                    ))}
                  </div>
                </article>
              ))}
            </div>
            <div className="touch-scroll hidden sm:block">
              <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                <thead className="border-y border-[#1e2235] bg-[#0b0d17] text-[10px] uppercase tracking-wider text-[#737b9e]">
                  <tr>{['Date', 'Weapon', 'Damage', 'Eliminations', 'Knock outs', 'Accuracy', 'Headshot rate', 'Support'].map(title => <th key={title} className="px-4 py-3">{title}</th>)}</tr>
                </thead>
                <tbody>
                  {records.slice(0, 100).map(record => (
                    <tr key={record.id} className="border-b border-[#1e2235] last:border-0">
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[#737b9e]">{record.uploaded_at}</td>
                      <td className="px-4 py-3 font-semibold text-white">{record.weapon_name || '—'}</td>
                      <td className="px-4 py-3 font-mono text-[#c8cde8]">{record.damage ?? '—'}</td>
                      <td className="px-4 py-3 font-mono text-[#c8cde8]">{record.eliminations ?? '—'}</td>
                      <td className="px-4 py-3 font-mono text-[#c8cde8]">{record.knock_outs ?? '—'}</td>
                      <td className="px-4 py-3 font-mono text-[#c8cde8]">{record.accuracy_pct == null ? '—' : `${record.accuracy_pct}%`}</td>
                      <td className="px-4 py-3 font-mono text-[#c8cde8]">{record.headshot_rate_pct == null ? '—' : `${record.headshot_rate_pct}%`}</td>
                      <td className="px-4 py-3 font-mono text-[#c8cde8]">{record.support_score ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {records.length > 100 && <p className="px-4 py-3 text-[10px] text-[#737b9e]">Showing the 100 most recent records below.</p>}
          </section>
        </>
      )}
    </div>
  )
}
