import { ArrowRight, ChevronDown, ChevronUp, Info, Search, X } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import {
  trendFor,
  type BusinessDecision,
  type Disposition,
  type FunnelStage,
  type Kpi,
  type ScopeKpis,
  type Tone,
} from '@shared/v3'
import type { Case, N } from '@shared/schema'
import { useV3 } from './ctx'
import { PageHeader } from './Shell'
import { Button, Chip, Empty, SectionTitle, Select, euro, num } from './ui'
import './explore.css'

type StatusFilter = 'all' | 'risks' | 'opportunities' | 'holds' | 'watch' | 'healthy'
type SortKey = 'priority' | 'cost' | 'due' | 'scope'

const STATUS_FILTERS: { key: StatusFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'risks', label: 'Risks' },
  { key: 'opportunities', label: 'Opportunities' },
  { key: 'holds', label: 'Holds' },
  { key: 'watch', label: 'Watch' },
  { key: 'healthy', label: 'Healthy' },
]

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'priority', label: 'Priority' },
  { key: 'cost', label: 'Cost' },
  { key: 'due', label: 'Due' },
  { key: 'scope', label: 'Scope' },
]

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function statusBucket(disposition: Disposition): Exclude<StatusFilter, 'all'> {
  if (disposition === 'efficiency_risk' || disposition === 'funnel_blocker') return 'risks'
  if (disposition === 'opportunity') return 'opportunities'
  if (disposition === 'measurement_hold') return 'holds'
  if (disposition === 'watch') return 'watch'
  return 'healthy'
}

/** Cost colour rule: red only when kpi.tone is 'bad', amber for N/A, otherwise normal ink (no green cost). */
function costTone(kpi: Kpi): Tone {
  if (kpi.status === 'unavailable' || kpi.value === null) return 'warn'
  return kpi.tone === 'bad' ? 'bad' : 'neutral'
}

function fmtMoney(value: N): string {
  if (value === null || !Number.isFinite(value)) return 'N/A'
  const isWhole = Math.abs(value - Math.round(value)) < 0.005
  return euro(value, isWhole ? 0 : 2)
}

function fmtWholeSigned(value: N, unit: '%' | 'pp'): string {
  if (value === null || !Number.isFinite(value)) return ''
  const rounded = Math.round(value)
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : ''
  return `${sign}${Math.abs(rounded)}${unit === 'pp' ? ' pp' : '%'}`
}

function fmtRate(value: N): string {
  if (value === null || !Number.isFinite(value)) return 'N/A'
  const rounded = Math.round(value * 10) / 10
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}%`
}

function fmtValue(value: N, unit: Kpi['unit']): string {
  if (value === null) return 'N/A'
  if (unit === '€') return fmtMoney(value)
  if (unit === '%') return fmtRate(value)
  return num(Math.round(value))
}

function fmtKpi(kpi: Kpi): string {
  if (kpi.status === 'unavailable' || kpi.value === null) return 'N/A'
  return fmtValue(kpi.value, kpi.unit)
}

function fmtDelta(kpi: Kpi): string {
  if (kpi.status === 'unavailable' || kpi.value === null) return ''
  if (kpi.unit === '%' && kpi.change.points !== null) {
    return fmtWholeSigned(kpi.change.points, 'pp')
  }
  if (kpi.change.rel !== null) {
    return fmtWholeSigned(kpi.change.rel, '%')
  }
  return ''
}

function fmtShortDay(iso: string): string {
  const parts = iso.split('-')
  if (parts.length !== 3) return iso
  const day = parseInt(parts[2], 10)
  const monthIdx = parseInt(parts[1], 10) - 1
  if (Number.isNaN(day) || monthIdx < 0 || monthIdx > 11) return iso
  return `${day} ${MONTHS[monthIdx]}`
}

function buildSearchHaystack(scope: ScopeKpis, decision: BusinessDecision | undefined): string {
  const parts: string[] = [
    scope.scope.market,
    scope.scope.product,
    scope.scope.brand,
    scope.scope.path,
    scope.scope.cohort,
    scope.scope.theme,
    scope.scope.label,
    scope.disposition === 'healthy' ? 'healthy no action needed' : scope.disposition,
  ]
  if (decision) {
    parts.push(decision.title, decision.summary, decision.label, decision.ownerRole, decision.deadline.label)
    for (const item of [...decision.chips, ...decision.evidence, ...decision.counterEvidence]) {
      parts.push(item.label, item.source)
    }
  }
  return parts.join(' ').toLowerCase()
}

interface TrendChartProps {
  label: string
  currentText: string
  baselineText: string
  deltaText?: string
  tone: Tone
  points: { day: string; value: N; matched?: boolean }[]
  baseline: N
  reason?: string
}

function TrendCard({
  label,
  currentText,
  baselineText,
  deltaText,
  tone,
  points,
  baseline,
  reason,
}: TrendChartProps) {
  const valid = points
    .map((p, idx) => ({ ...p, idx }))
    .filter((p): p is { day: string; value: number; matched?: boolean; idx: number } => p.value !== null)

  const width = 220
  const height = 64
  const padX = 8
  const padY = 10

  let pathD = ''
  let coords: { x: number; y: number; day: string; value: number; matched?: boolean }[] = []
  let baseY: number | null = null

  if (valid.length >= 2) {
    const values = valid.map((p) => p.value)
    if (baseline !== null) values.push(baseline)
    const min = Math.min(...values)
    const max = Math.max(...values)
    const span = max - min || Math.max(1, Math.abs(max) * 0.1)
    const minVal = min - span * 0.12
    const maxVal = max + span * 0.12
    const denom = maxVal - minVal || 1

    const mapX = (i: number) => padX + (i / Math.max(1, points.length - 1)) * (width - padX * 2)
    const mapY = (v: number) => height - padY - ((v - minVal) / denom) * (height - padY * 2)

    coords = valid.map((p) => ({
      x: mapX(p.idx),
      y: mapY(p.value),
      day: p.day,
      value: p.value,
      matched: p.matched,
    }))
    pathD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ')
    if (baseline !== null) {
      baseY = mapY(baseline)
    }
  }

  const firstDay = points.length > 0 ? fmtShortDay(points[0].day) : ''
  const lastDay = points.length > 0 ? fmtShortDay(points[points.length - 1].day) : ''

  return (
    <div className="ex-trend-card">
      <div className="ex-trend-head">
        <span className="ex-trend-label">{label}</span>
        {deltaText && <span className={`ex-delta ex-delta-${tone}`}>{deltaText}</span>}
      </div>
      <div className="ex-trend-vals">
        <span className={`ex-trend-current u-ink-${tone}`}>{currentText}</span>
        {baselineText && baselineText !== 'N/A' && <span className="ex-trend-base">Base {baselineText}</span>}
      </div>

      {valid.length >= 2 ? (
        <div className="ex-trend-chart-wrap">
          <svg
            className={`ex-spark ex-spark-${tone}`}
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={`${label} trend from ${firstDay} to ${lastDay}`}
          >
            {baseY !== null && (
              <line x1={padX} x2={width - padX} y1={baseY} y2={baseY} className="ex-spark-base" />
            )}
            <path d={pathD} className="ex-spark-line" />
            {coords.map((c, i) => {
              const isLast = i === coords.length - 1
              if (!isLast && c.matched === false) return null
              return (
                <circle
                  key={c.day}
                  cx={c.x}
                  cy={c.y}
                  r={isLast ? 3.5 : 2.3}
                  className={isLast ? 'ex-spark-dot-last' : 'ex-spark-dot'}
                />
              )
            })}
          </svg>
          <div className="ex-trend-axis">
            <span>{firstDay}</span>
            <span>{lastDay}</span>
          </div>
        </div>
      ) : (
        <p className="ex-trend-empty">{reason || 'No trend series available for this metric.'}</p>
      )}
    </div>
  )
}

function StageCheckRow({ stage }: { stage: FunnelStage }) {
  const hasValues = stage.value !== null && stage.baseline !== null
  const maxVal = hasValues ? Math.max(stage.value as number, stage.baseline as number, 1) : 1
  const currentPct = hasValues ? Math.min(100, ((stage.value as number) / maxVal) * 100) : 0
  const basePct = hasValues ? Math.min(100, ((stage.baseline as number) / maxVal) * 100) : 0

  const valueDrop15 =
    hasValues &&
    (stage.baseline as number) > 0 &&
    ((stage.value as number) - (stage.baseline as number)) / (stage.baseline as number) <= -0.15

  let rateDeltaText = ''
  let rateDrop5 = false
  let rateChipTone: Tone = 'neutral'
  if (stage.rate !== null && stage.baselineRate !== null) {
    const diff = stage.rate - stage.baselineRate
    rateDeltaText = fmtWholeSigned(diff, 'pp')
    rateDrop5 = diff <= -5
    rateChipTone = diff <= -5 ? 'bad' : diff >= 5 ? 'good' : 'neutral'
  }

  // Bar colour rule: risk colour only when >= 15% below baseline (or >= 5 pp for a rate), otherwise neutral.
  const barTone: 'bad' | 'neutral' = valueDrop15 || rateDrop5 ? 'bad' : 'neutral'

  return (
    <div className="ex-funnel-row">
      <div className="ex-funnel-top">
        <div className="ex-funnel-title-group">
          <span className="ex-funnel-label">{stage.label}</span>
          {stage.note && <span className="ex-funnel-note">{stage.note}</span>}
        </div>
        <div className="ex-funnel-numbers">
          <span className="ex-funnel-val">{stage.value === null ? 'N/A' : num(Math.round(stage.value))}</span>
          {stage.baseline !== null && (
            <span className="ex-funnel-base">vs {num(Math.round(stage.baseline))}</span>
          )}
        </div>
      </div>

      {hasValues && (
        <div className="ex-funnel-bar-track" aria-hidden="true">
          <div className="ex-funnel-bar-base" style={{ width: `${basePct}%` }} />
          <div className={`ex-funnel-bar-current ex-bar-${barTone}`} style={{ width: `${currentPct}%` }} />
        </div>
      )}

      {stage.rate !== null && (
        <div className="ex-funnel-rate-line">
          <span>
            Rate: <strong>{fmtRate(stage.rate)}</strong>
            {stage.baselineRate !== null && <> vs {fmtRate(stage.baselineRate)} baseline</>}
          </span>
          {rateDeltaText && <span className={`ex-delta ex-delta-${rateChipTone}`}>{rateDeltaText}</span>}
        </div>
      )}
    </div>
  )
}

export function Explore() {
  const { model, settings, setMarket, setProduct, openDecision } = useV3()
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [sortKey, setSortKey] = useState<SortKey>('priority')
  const [selectedScopeId, setSelectedScopeId] = useState<Case | null>(null)
  const [showProvenance, setShowProvenance] = useState(false)
  const investigationRef = useRef<HTMLElement | null>(null)

  const decisionById = useMemo(() => {
    const map = new Map<string, BusinessDecision>()
    for (const d of model.decisions) map.set(d.id, d)
    return map
  }, [model.decisions])

  const decisionOrder = useMemo(() => {
    const map = new Map<string, number>()
    model.decisions.forEach((d, idx) => map.set(d.id, idx))
    return map
  }, [model.decisions])

  const scopeById = useMemo(() => {
    const map = new Map<Case, ScopeKpis>()
    for (const s of model.scopes) map.set(s.scope.id, s)
    return map
  }, [model.scopes])

  const normalizedQuery = query.trim().toLowerCase()

  const statusCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      all: model.scopes.length,
      risks: 0,
      opportunities: 0,
      holds: 0,
      watch: 0,
      healthy: 0,
    }
    for (const s of model.scopes) {
      counts[statusBucket(s.disposition)] += 1
    }
    return counts
  }, [model.scopes])

  const filteredScopes = useMemo(() => {
    return model.scopes.filter((s) => {
      if (statusFilter !== 'all' && statusBucket(s.disposition) !== statusFilter) return false
      if (!normalizedQuery) return true
      const decision = s.decisionId ? decisionById.get(s.decisionId) : undefined
      return buildSearchHaystack(s, decision).includes(normalizedQuery)
    })
  }, [model.scopes, statusFilter, normalizedQuery, decisionById])

  const filteredDecisions = useMemo(() => {
    const matching = model.decisions.filter((d) => {
      if (statusFilter !== 'all' && statusBucket(d.businessDisposition) !== statusFilter) return false
      if (!normalizedQuery) return true
      const scope = scopeById.get(d.scope.id)
      if (scope) return buildSearchHaystack(scope, d).includes(normalizedQuery)
      return [
        d.scope.market,
        d.scope.product,
        d.scope.path,
        d.scope.theme,
        d.title,
        d.summary,
        d.label,
        ...d.evidence.map((e) => `${e.label} ${e.source}`),
      ]
        .join(' ')
        .toLowerCase()
        .includes(normalizedQuery)
    })

    return [...matching].sort((a, b) => {
      const idxA = decisionOrder.get(a.id) ?? 0
      const idxB = decisionOrder.get(b.id) ?? 0
      if (sortKey === 'priority') return idxA - idxB
      if (sortKey === 'cost') {
        const cpaA = scopeById.get(a.scope.id)?.cpa.value ?? null
        const cpaB = scopeById.get(b.scope.id)?.cpa.value ?? null
        if (cpaA === null && cpaB === null) return idxA - idxB
        if (cpaA === null) return 1
        if (cpaB === null) return -1
        if (cpaB !== cpaA) return cpaB - cpaA
        return idxA - idxB
      }
      if (sortKey === 'due') {
        const cmp = a.deadline.date.localeCompare(b.deadline.date)
        return cmp !== 0 ? cmp : idxA - idxB
      }
      const scopeCmp = a.scope.label.localeCompare(b.scope.label)
      return scopeCmp !== 0 ? scopeCmp : idxA - idxB
    })
  }, [model.decisions, statusFilter, normalizedQuery, sortKey, scopeById, decisionOrder])

  const activeScope: ScopeKpis | null = useMemo(() => {
    if (selectedScopeId) {
      const inFiltered = filteredScopes.find((s) => s.scope.id === selectedScopeId)
      if (inFiltered) return inFiltered
      const inAll = model.scopes.find((s) => s.scope.id === selectedScopeId)
      if (inAll && filteredScopes.length === 0) return inAll
    }
    if (model.focus) {
      const focusInFiltered = filteredScopes.find((s) => s.scope.id === model.focus?.scope.id)
      if (focusInFiltered) return focusInFiltered
    }
    return filteredScopes[0] ?? model.scopes[0] ?? null
  }, [selectedScopeId, filteredScopes, model.scopes, model.focus])

  const activeDecision = activeScope?.decisionId ? decisionById.get(activeScope.decisionId) : undefined

  const kpiTrends = useMemo(() => {
    if (!activeScope) return []
    const list = [activeScope.cpa, activeScope.acquisitions, activeScope.spend, activeScope.quality]
    return list.map((k) => {
      const daily = trendFor(settings, activeScope.scope.id, `kpi:${k.key}`)
      const points = daily.length >= 2 ? daily : k.trend
      const tone = k.key === 'cpa' ? costTone(k) : k.tone
      return { kpi: k, points, tone }
    })
  }, [activeScope, settings])

  const evidenceTrends = useMemo(() => {
    if (!activeScope || !activeDecision) return []
    const seen = new Set<string>()
    const result: {
      id: string
      label: string
      value: string
      baseline: string
      change: string
      tone: Tone
      points: { day: string; value: N; matched: boolean }[]
    }[] = []
    for (const item of [...activeDecision.evidence, ...activeDecision.counterEvidence]) {
      if (!item.metric || item.metric.startsWith('kpi:') || seen.has(item.metric)) continue
      seen.add(item.metric)
      const pts = trendFor(settings, activeScope.scope.id, item.metric)
      result.push({
        id: item.id,
        label: item.label,
        value: item.value,
        baseline: item.baseline,
        change: item.change,
        tone: item.tone,
        points: pts,
      })
    }
    return result
  }, [activeScope, activeDecision, settings])

  const pickerScopes = filteredScopes.length > 0 ? filteredScopes : model.scopes

  const isFilteredByHeader = settings.filters.market !== 'All' || settings.filters.product !== 'All'

  const scopeSummaryText = useMemo(() => {
    const count = model.scopes.length
    const noun = count === 1 ? 'scope' : 'scopes'
    if (!isFilteredByHeader) {
      if (model.lens !== 'All') {
        return `Showing ${count} ${noun} for ${model.lensLabel} across all markets.`
      }
      return `Showing ${count} ${noun} across all markets and products.`
    }
    const parts: string[] = []
    if (settings.filters.market !== 'All') parts.push(settings.filters.market)
    if (settings.filters.product !== 'All') parts.push(settings.filters.product)
    return `Showing ${count} ${noun} in ${parts.join(' · ')}.`
  }, [
    model.scopes.length,
    model.lens,
    model.lensLabel,
    isFilteredByHeader,
    settings.filters.market,
    settings.filters.product,
  ])

  function handleShowAllMarkets() {
    setMarket('All')
    setProduct('All')
  }

  function handleTileClick(scopeItem: ScopeKpis) {
    setSelectedScopeId(scopeItem.scope.id)
    if (scopeItem.decisionId) {
      openDecision(scopeItem.decisionId)
    } else {
      investigationRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  return (
    <>
      <PageHeader title="Explore" />
      <div className="ex-root">
        <div className="ex-top-band">
          <div className="ex-context-bar">
            <p className="ex-context-line">{scopeSummaryText}</p>
            {isFilteredByHeader && (
              <Button variant="ghost" size="sm" onClick={handleShowAllMarkets}>
                Show all markets
              </Button>
            )}
          </div>

          <section className="ex-controls" aria-label="Search and status filter">
            <div className="ex-search-wrap">
              <Search size={16} className="ex-search-icon" aria-hidden="true" />
              <input
                type="search"
                data-testid="explore-search"
                className="ex-search-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search scopes or decisions"
                aria-label="Search scopes and decisions"
              />
              {query && (
                <button
                  type="button"
                  className="ex-search-clear"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="ex-filter-group" role="group" aria-label="Filter by status">
              {STATUS_FILTERS.map((f) => {
                const active = statusFilter === f.key
                const count = statusCounts[f.key]
                return (
                  <button
                    key={f.key}
                    type="button"
                    className={`ex-filter-btn${active ? ' is-active' : ''}`}
                    aria-pressed={active}
                    onClick={() => setStatusFilter(f.key)}
                  >
                    <span>{f.label}</span>
                    <span className="ex-filter-count">{count}</span>
                  </button>
                )
              })}
            </div>
          </section>
        </div>

        <section className="ex-section" aria-labelledby="ex-scopes-heading">
          <SectionTitle
            id="ex-scopes-heading"
            title="Scope comparison"
            action={
              <span className="ex-section-meta">
                {filteredScopes.length} of {model.scopes.length}{' '}
                {model.scopes.length === 1 ? 'scope' : 'scopes'} · Measured separately
              </span>
            }
          />

          {filteredScopes.length === 0 ? (
            <Empty title="No matching scopes">
              <p className="ex-empty-text">
                Try a broader search term or switch the status filter back to All.
              </p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setQuery('')
                  setStatusFilter('all')
                }}
              >
                Clear search and filter
              </Button>
            </Empty>
          ) : (
            <div className="ex-tile-grid">
              {filteredScopes.map((item) => {
                const decision = item.decisionId ? decisionById.get(item.decisionId) : undefined
                const chipLabel = decision ? decision.label : 'No action needed'
                const chipTone: Tone = decision ? decision.tone : 'good'
                const isSelected = activeScope?.scope.id === item.scope.id
                const cpaTone = costTone(item.cpa)
                const cpaDelta = fmtDelta(item.cpa)
                const acqDelta = fmtDelta(item.acquisitions)
                const spendDelta = fmtDelta(item.spend)
                const qualDelta = fmtDelta(item.quality)

                return (
                  <button
                    key={item.scope.id}
                    type="button"
                    data-testid="scope-tile"
                    data-scope-id={item.scope.id}
                    className={`ex-tile ex-tile-accent-${chipTone}${isSelected ? ' is-selected' : ''}`}
                    onClick={() => handleTileClick(item)}
                  >
                    <div className="ex-tile-top">
                      <div className="ex-tile-scope">
                        <span className="ex-tile-label">{item.scope.label}</span>
                        <span className="ex-tile-theme">{item.scope.theme || '\u00A0'}</span>
                      </div>
                      <Chip tone={chipTone}>{chipLabel}</Chip>
                    </div>

                    <div className="ex-tile-cpa">
                      <div className="ex-tile-cpa-main">
                        <span className="ex-metric-kicker">Cost / acquisition</span>
                        <div className="ex-cpa-row">
                          <span className={`ex-cpa-value u-ink-${cpaTone}`}>{fmtKpi(item.cpa)}</span>
                          {item.cpa.status === 'ok' && item.cpa.target !== null && (
                            <span className="ex-cpa-target">vs {fmtMoney(item.cpa.target)} target</span>
                          )}
                        </div>
                      </div>
                      {item.cpa.status === 'ok' && cpaDelta && (
                        <span className={`ex-delta ex-delta-${cpaTone}`}>{cpaDelta} vs base</span>
                      )}
                      {item.cpa.status === 'unavailable' && item.cpa.reason && (
                        <span className="ex-unavail-reason">{item.cpa.reason}</span>
                      )}
                    </div>

                    <dl className="ex-tile-metrics">
                      <div className="ex-tile-metric">
                        <dt>Verified acquisitions</dt>
                        <dd>
                          <span className="ex-sub-val">{fmtKpi(item.acquisitions)}</span>
                          {item.acquisitions.status === 'ok' && acqDelta ? (
                            <span className={`ex-sub-delta u-ink-${item.acquisitions.tone}`}>{acqDelta}</span>
                          ) : item.acquisitions.status === 'unavailable' && item.acquisitions.reason ? (
                            <span className="ex-sub-reason">
                              {item.cpa.status === 'unavailable' &&
                              item.cpa.reason === item.acquisitions.reason
                                ? 'Held: outcome report not released'
                                : item.acquisitions.reason}
                            </span>
                          ) : null}
                        </dd>
                      </div>

                      <div className="ex-tile-metric">
                        <dt>Matched spend</dt>
                        <dd>
                          <span className="ex-sub-val">{fmtKpi(item.spend)}</span>
                          {item.spend.status === 'ok' && spendDelta ? (
                            <span className={`ex-sub-delta u-ink-${item.spend.tone}`}>{spendDelta}</span>
                          ) : item.spend.status === 'unavailable' && item.spend.reason ? (
                            <span className="ex-sub-reason">
                              {item.cpa.status === 'unavailable' && item.cpa.reason === item.spend.reason
                                ? 'Held: spend match pending'
                                : item.spend.reason}
                            </span>
                          ) : null}
                        </dd>
                      </div>

                      {item.quality.status === 'ok' && item.quality.value !== null && (
                        <div className="ex-tile-metric">
                          <dt>Quality rate</dt>
                          <dd>
                            <span className="ex-sub-val">{fmtKpi(item.quality)}</span>
                            {qualDelta && (
                              <span className={`ex-sub-delta u-ink-${item.quality.tone}`}>{qualDelta}</span>
                            )}
                          </dd>
                        </div>
                      )}
                    </dl>

                    <div className="ex-tile-foot">
                      <span className="ex-tile-action">
                        {item.decisionId ? 'Open decision' : 'Inspect stages & trends'}
                      </span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </section>

        <section className="ex-section" aria-labelledby="ex-signals-heading">
          <div className="ex-section-head ex-signals-head">
            <div className="ex-signals-title-wrap">
              <h2 id="ex-signals-heading" className="ex-section-title">
                Decisions in scope
              </h2>
              <span className="ex-section-meta">
                {filteredDecisions.length} {filteredDecisions.length === 1 ? 'decision' : 'decisions'}
              </span>
            </div>

            <div className="ex-sort-group" role="group" aria-label="Sort decisions">
              <span className="ex-sort-label">Sort by</span>
              {SORT_OPTIONS.map((opt) => {
                const active = sortKey === opt.key
                return (
                  <button
                    key={opt.key}
                    type="button"
                    data-testid={`sort-${opt.key}`}
                    className={`ex-sort-btn${active ? ' is-active' : ''}`}
                    aria-pressed={active}
                    onClick={() => setSortKey(opt.key)}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </div>

          {filteredDecisions.length === 0 ? (
            <Empty
              title={statusFilter === 'healthy' ? 'No decisions for healthy scopes' : 'No matching decisions'}
            >
              <p className="ex-empty-text">
                {statusFilter === 'healthy'
                  ? 'Healthy scopes need no action. Select a healthy tile above to inspect its stage checks and trends.'
                  : 'Adjust the search or status filter to view other decisions.'}
              </p>
            </Empty>
          ) : (
            <div className="ex-signal-list">
              {filteredDecisions.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  data-testid="signal-row"
                  data-decision-id={d.id}
                  className="ex-signal-row"
                  onClick={() => openDecision(d.id)}
                >
                  <div className="ex-signal-status">
                    <Chip tone={d.tone}>{d.label}</Chip>
                  </div>
                  <div className="ex-signal-body">
                    <div className="ex-signal-title-line">
                      <span className="ex-signal-title">{d.title}</span>
                      <span className="ex-signal-scope">{d.scope.label}</span>
                    </div>
                    <p className="ex-signal-summary">{d.summary}</p>
                  </div>
                  <div className="ex-signal-meta">
                    <span className="ex-signal-owner">{d.ownerRole}</span>
                    <span className="ex-signal-due">{d.deadline.label}</span>
                    <ArrowRight size={15} className="ex-signal-arrow" aria-hidden="true" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {activeScope && (
          <section
            ref={investigationRef}
            className="ex-section ex-investigate"
            aria-labelledby="ex-investigate-heading"
          >
            <div className="ex-inv-head">
              <div>
                <h2 id="ex-investigate-heading" className="ex-section-title">
                  Scope investigation
                </h2>
                <p className="ex-inv-subtitle">
                  {activeScope.scope.label} · {activeScope.scope.cohort}
                </p>
              </div>

              <div className="ex-inv-actions">
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Info size={14} aria-hidden="true" />}
                  iconRight={
                    showProvenance ? (
                      <ChevronUp size={14} aria-hidden="true" />
                    ) : (
                      <ChevronDown size={14} aria-hidden="true" />
                    )
                  }
                  aria-expanded={showProvenance}
                  onClick={() => setShowProvenance((prev) => !prev)}
                >
                  Definitions &amp; baseline
                </Button>
                {activeScope.decisionId && (
                  <Button variant="primary" size="sm" onClick={() => openDecision(activeScope.decisionId)}>
                    Open decision
                  </Button>
                )}
              </div>
            </div>

            {pickerScopes.length > 4 ? (
              <div className="ex-scope-select-wrap">
                <Select
                  label="Select scope to investigate"
                  value={activeScope.scope.id}
                  options={pickerScopes.map((s) => ({
                    value: s.scope.id,
                    label: s.scope.label,
                  }))}
                  onChange={(v) => setSelectedScopeId(v)}
                />
              </div>
            ) : pickerScopes.length > 1 ? (
              <div className="ex-scope-picker" role="group" aria-label="Select scope to investigate">
                {pickerScopes.map((s) => {
                  const isCurrent = s.scope.id === activeScope.scope.id
                  return (
                    <button
                      key={s.scope.id}
                      type="button"
                      className={`ex-picker-btn${isCurrent ? ' is-active' : ''}`}
                      aria-pressed={isCurrent}
                      onClick={() => setSelectedScopeId(s.scope.id)}
                    >
                      {s.scope.label}
                    </button>
                  )
                })}
              </div>
            ) : null}

            {showProvenance && (
              <div className="ex-provenance-box">
                <div className="ex-prov-summary">
                  <span>
                    <strong>Period:</strong> {activeScope.cpa.provenance.period}
                  </span>
                  <span>
                    <strong>Baseline:</strong> {activeScope.cpa.provenance.baselineLabel}
                  </span>
                </div>
                <dl className="ex-prov-list">
                  {[activeScope.cpa, activeScope.acquisitions, activeScope.spend, activeScope.quality].map(
                    (k) => (
                      <div key={k.key} className="ex-prov-item">
                        <dt>{k.label}</dt>
                        <dd>
                          {k.provenance.definition}{' '}
                          <span className="ex-prov-formula">({k.provenance.formula})</span>
                        </dd>
                      </div>
                    ),
                  )}
                </dl>
              </div>
            )}

            <div className="ex-inv-grid">
              <div className="ex-inv-card">
                <h3 className="ex-card-title">Stage checks</h3>
                <p className="ex-card-caption">
                  Each row is its own aggregate compared with its own baseline. Rows are not steps of one
                  funnel.
                </p>
                {activeScope.funnel.length === 0 ? (
                  <p className="ex-trend-empty">No stage checks available for this scope.</p>
                ) : (
                  <div className="ex-funnel-list">
                    {activeScope.funnel.map((stage) => (
                      <StageCheckRow key={stage.key} stage={stage} />
                    ))}
                  </div>
                )}
              </div>

              <div className="ex-inv-card">
                <h3 className="ex-card-title">Trends</h3>
                <p className="ex-card-caption">Dots mark matched Fridays.</p>
                <div className="ex-trend-grid">
                  {kpiTrends.map(({ kpi: k, points, tone }) => (
                    <TrendCard
                      key={k.key}
                      label={k.label}
                      currentText={fmtKpi(k)}
                      baselineText={fmtValue(k.baseline, k.unit)}
                      deltaText={fmtDelta(k)}
                      tone={tone}
                      points={points}
                      baseline={k.baseline}
                      reason={k.status === 'unavailable' ? k.reason : undefined}
                    />
                  ))}

                  {evidenceTrends.map((et) => (
                    <TrendCard
                      key={et.id}
                      label={et.label}
                      currentText={et.value}
                      baselineText={et.baseline}
                      deltaText={et.change}
                      tone={et.tone}
                      points={et.points}
                      baseline={null}
                    />
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}
      </div>
    </>
  )
}
