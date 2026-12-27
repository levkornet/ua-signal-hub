// Business outcome metrics for one scope and report day: cost per verified acquisition, volume,
// matched spend and the D+7 quality rate, each with a like-for-like baseline and full provenance.
// Nothing here raises a decision; shared/v3/business.ts reads these numbers and decides.
import { available, formatDay, isStale, number, shift } from '../domain'
import { compatible, divide, gap, lookbacks, median, pct } from '../metrics'
import type { Bundle, History, N, QualityRow, SourceRow } from '../schema'
import type { Config } from './config'
import type { FunnelStage, Kpi, KpiKey, Provenance, ScopeRef, Tone } from './types'

export type CostKind =
  | 'ok'
  | 'pending'
  | 'immature'
  | 'mapping'
  | 'zero'
  | 'attribution'
  | 'gap'
  | 'small'
  | 'spend'
export interface CostState {
  ok: boolean
  kind: CostKind
  /** 'hold' blocks every conclusion that needs cost. 'watch' withholds the exact number only. */
  level: 'ok' | 'hold' | 'watch'
  reason: string
}
const weekday = (day: string, long = false) =>
  new Intl.DateTimeFormat('en-GB', { weekday: long ? 'long' : 'short', timeZone: 'UTC' }).format(
    new Date(day + 'T12:00:00Z'),
  )
export const weekdayName = weekday
/** Can cost be read from this outcome row, and if not, why. Order matters: the first failed check is reported. */
export function costState(b: SourceRow<'bi'>, cfg: Config): CostState {
  const fail = (kind: CostKind, level: 'hold' | 'watch', reason: string): CostState => ({
    ok: false,
    kind,
    level,
    reason,
  })
  if (!available(b)) {
    const row: SourceRow<'bi'> = b
    return fail(
      'pending',
      'hold',
      isStale(row)
        ? 'Outcome report is late'
        : row.coverage_state === 'invalid' || row.qa === 'FAIL'
          ? 'Outcome report failed validation'
          : 'Outcome report not complete yet',
    )
  }
  if (!b.mature) return fail('immature', 'hold', 'Cohort not mature yet')
  const counts =
    b.canonical_count !== null && b.aligned_count !== null && b.canonical_count !== b.aligned_count
      ? 'Verified and matched counts differ: ' + number(b.canonical_count) + ' vs ' + number(b.aligned_count)
      : ''
  if (b.mapping !== 'PASS')
    return fail(
      'mapping',
      'hold',
      b.mapping === 'FAIL'
        ? counts
          ? counts + ', mapping failed'
          : 'Mapping check failed'
        : 'Mapping check not confirmed',
    )
  // A paid cohort with outcomes and no spend is a reconciliation question, never a free acquisition.
  if (b.reconciled_spend === null || b.reconciled_spend <= 0)
    return fail(
      'spend',
      'hold',
      b.reconciled_spend === null
        ? 'Spend is not reconciled'
        : 'No matched spend recorded for this paid cohort',
    )
  if (!b.canonical_count) return fail('zero', 'hold', 'No verified acquisitions to divide by')
  if (b.attribution_model !== 'Verified last touch' || b.window_days !== 7)
    return fail('attribution', 'hold', 'Attribution window does not match')
  const diff = gap(b)
  if (diff === null) return fail('gap', 'hold', 'Matched count is missing')
  if (diff > 0) {
    const large = diff >= 10 && (100 * diff) / b.canonical_count > 15
    return fail('gap', large ? 'hold' : 'watch', counts)
  }
  if (b.canonical_count < cfg.minVerified)
    return fail('small', 'watch', 'Too few mature acquisitions (' + b.canonical_count + ')')

  return { ok: true, kind: 'ok', level: 'ok', reason: '' }
}
const acquisitionsOK = (s: CostState) =>
  s.ok || s.kind === 'small' || (s.kind === 'gap' && s.level === 'watch')
const spendOK = (b: SourceRow<'bi'>) => available(b) && b.reconciled_spend !== null
export interface QualityState {
  ok: boolean
  reason: string
}
export function qualityState(q: QualityRow | undefined, cfg: Config): QualityState {
  if (!q) return { ok: false, reason: 'No quality cohort for this day' }
  if (!q.mature || q.eligible === null || q.completed === null)
    return { ok: false, reason: 'Quality cohort not mature yet' }
  if (q.eligible < cfg.minQualityCohort)
    return { ok: false, reason: 'Quality cohort too small to read (' + q.eligible + ')' }
  return { ok: true, reason: '' }
}

export interface Outcome {
  scope: ScopeRef
  day: string
  bundle: Bundle
  quality: QualityRow | undefined
  cost: CostState
  cpa: Kpi
  acquisitions: Kpi
  spend: Kpi
  qualityRate: Kpi
  funnel: FunnelStage[]
  /** Matched weekdays that qualified for the cost baseline. */
  matched: string[]
}
const definitions: Record<KpiKey, [string, string]> = {
  cpa: [
    'Matched spend ÷ mature verified acquisitions in the same scope, day and attribution window. A fictional acquisition event, not a deposit.',
    'spend ÷ verified acquisitions',
  ],
  acquisitions: [
    'Mature, independently verified acquisitions in one matched cohort. Platform-attributed events are never added.',
    'count',
  ],
  spend: ['Spend reconciled to the same scope and report day.', 'sum of reconciled spend'],
  quality: [
    'Quality-completed ÷ mature eligible acquired cohort. An approved onboarding check, available at D+7.',
    'completed ÷ eligible × 100',
  ],
}
const labels: Record<KpiKey, [string, Kpi['unit']]> = {
  cpa: ['Cost / acquisition', '€'],
  acquisitions: ['Verified acquisitions', ''],
  spend: ['Matched spend', '€'],
  quality: ['Quality rate', '%'],
}
const rel = (now: N, base: N) =>
  now === null || base === null || base <= 0 ? null : (100 * (now - base)) / base
const diffOf = (now: N, base: N) => (now === null || base === null ? null : now - base)

/** Every business number for one scope and day. Baselines use the four previous matched weekdays only. */
export function outcomeFor(h: History, day: string, scope: ScopeRef, cfg: Config): Outcome {
  const bundle = h.days[day]
  const b = bundle.bi
  const q = h.quality[day]
  const cost = costState(b, cfg)
  const target = cfg.targets[scope.id] ?? cfg.defaultTarget
  const refs = lookbacks
    .map((n) => shift(day, -n))
    .filter((d) => h.days[d] && compatible(h.days[d].bi, b))
    .map((d) => ({ d, row: h.days[d].bi, state: costState(h.days[d].bi, cfg), q: h.quality[d] }))
  const costRefs = refs.filter((r) => r.state.ok)
  const acqRefs = refs.filter((r) => acquisitionsOK(r.state))
  const spendRefs = refs.filter((r) => spendOK(r.row))
  const qRefs = refs.filter((r) => r.q && r.q.mature && r.q.eligible !== null && r.q.completed !== null)
  const enough = <T>(a: T[]) => a.length >= 3
  const sum = (xs: N[]) => xs.reduce<number>((a, x) => a + (x ?? 0), 0)
  const dayName = weekday(day, true)
  const plural = (n: number) => n + ' matched ' + dayName + 's'
  const period = weekday(day) + ' ' + formatDay(day) + ' report, mature D+7 cohort'
  const prov = (key: KpiKey, sourceIds: string[], baselineIds: string[], pooled: boolean): Provenance => ({
    scopeId: scope.id,
    scopeLabel: scope.label,
    reportDate: day,
    period,
    definition: definitions[key][0],
    formula: definitions[key][1],
    sourceIds,
    baselineIds,
    baselineLabel: baselineIds.length
      ? (pooled ? 'Pooled over ' : 'Median of ') + plural(baselineIds.length)
      : 'No comparable matched ' + dayName + 's',
  })
  const series = (pick: (d: string) => N) =>
    Array.from({ length: 8 }, (_, i) => shift(day, -7 * (7 - i)))
      .filter((d) => h.days[d])
      .map((d) => ({ day: d, value: pick(d) }))
  function make(
    key: KpiKey,
    value: N,
    baseline: N,
    reason: string,
    tone: Tone,
    provenance: Provenance,
    trend: Kpi['trend'],
  ): Kpi {
    const [label, unit] = labels[key]
    const abs = diffOf(value, baseline)
    const tAbs = key === 'cpa' ? diffOf(value, target) : null
    const tRel = key === 'cpa' ? rel(value, target) : null
    return {
      key,
      label,
      unit,
      value,
      baseline,
      change: { abs, rel: rel(value, baseline), points: unit === '%' ? abs : null },
      target: key === 'cpa' ? target : null,
      vsTarget: {
        abs: tAbs,
        rel: tRel,
        state:
          tRel === null ? 'unknown' : tRel >= cfg.cpaAboveTargetPct ? 'above' : tRel > 0 ? 'within' : 'below',
      },
      status: value === null ? 'unavailable' : 'ok',
      reason: value === null ? reason : '',
      tone,
      trend,
      provenance,
    }
  }
  const cpaOn = (row: SourceRow<'bi'>) =>
    costState(row, cfg).ok ? divide(row.reconciled_spend, row.canonical_count) : null
  const cpaValue = cpaOn(b)
  const cpaBase = enough(costRefs)
    ? divide(
        sum(costRefs.map((r) => r.row.reconciled_spend)),
        sum(costRefs.map((r) => r.row.canonical_count)),
      )
    : null
  const cpaRel = rel(cpaValue, cpaBase)
  const cpaTargetRel = rel(cpaValue, target)
  const cpaTone: Tone =
    cpaValue === null
      ? 'warn'
      : (cpaRel !== null && cpaRel >= cfg.cpaAboveBaselinePct) ||
          (cpaTargetRel !== null && cpaTargetRel >= cfg.cpaAboveTargetPct)
        ? 'bad'
        : cpaTargetRel !== null && cpaTargetRel > 0
          ? 'warn'
          : cpaTargetRel !== null
            ? 'good'
            : 'neutral'
  const cpa = make(
    'cpa',
    cpaValue,
    cpaBase,
    cost.reason,
    cpaTone,
    prov(
      'cpa',
      [b.id],
      costRefs.map((r) => r.row.id),
      true,
    ),
    series((d) => cpaOn(h.days[d].bi)),
  )
  const acqOn = (row: SourceRow<'bi'>) => (acquisitionsOK(costState(row, cfg)) ? row.canonical_count : null)
  const acqValue = acqOn(b)
  const acqBase = enough(acqRefs) ? median(acqRefs.map((r) => r.row.canonical_count)) : null
  const acqRel = rel(acqValue, acqBase)
  const acquisitions = make(
    'acquisitions',
    acqValue,
    acqBase,
    cost.reason,
    acqRel !== null && acqRel <= -cfg.volumeDropPct ? 'bad' : 'neutral',
    prov(
      'acquisitions',
      [b.id],
      acqRefs.map((r) => r.row.id),
      false,
    ),
    series((d) => acqOn(h.days[d].bi)),
  )
  const spendOn = (row: SourceRow<'bi'>) => (spendOK(row) ? row.reconciled_spend : null)
  const spendValue = spendOn(b)
  const spendBase = enough(spendRefs) ? median(spendRefs.map((r) => r.row.reconciled_spend)) : null
  const spendRel = rel(spendValue, spendBase)
  const spend = make(
    'spend',
    spendValue,
    spendBase,
    available(b) ? 'Spend is not reconciled' : cost.reason,
    spendRel !== null && spendRel >= cfg.spendFlatPct ? 'warn' : 'neutral',
    prov(
      'spend',
      [b.id],
      spendRefs.map((r) => r.row.id),
      false,
    ),
    series((d) => spendOn(h.days[d].bi)),
  )
  const qs = qualityState(q, cfg)
  const rateOf = (row: QualityRow | undefined) =>
    row && qualityState(row, cfg).ok ? pct(row.completed, row.eligible) : null
  const qValue = qs.ok ? rateOf(q) : null
  const qEligible = sum(qRefs.map((r) => r.q!.eligible))
  const qBase =
    enough(qRefs) && qEligible >= cfg.minQualityCohort
      ? pct(sum(qRefs.map((r) => r.q!.completed)), qEligible)
      : null
  const qPoints = diffOf(qValue, qBase)
  const qualityRate = make(
    'quality',
    qValue,
    qBase,
    qs.reason,
    qPoints !== null && qPoints <= -cfg.qualityDropPoints ? 'bad' : 'neutral',
    prov(
      'quality',
      q ? [q.id] : [],
      qRefs.map((r) => r.q!.id),
      true,
    ),
    series((d) => rateOf(h.quality[d])),
  )
  // Funnel stages are separate aggregates with their own denominators. They are shown side by side, never joined.
  const prior = lookbacks.map((n) => h.days[shift(day, -n)]).filter(Boolean)
  const med = (pick: (x: Bundle) => N) => median(prior.map(pick))
  const storeNow = available(bundle.app)
  const stage = (
    key: FunnelStage['key'],
    label: string,
    value: N,
    baseline: N,
    rate: N,
    baselineRate: N,
    note: string,
    feed: FunnelStage['feed'],
  ): FunnelStage => ({ key, label, value, baseline, rate, baselineRate, note, feed })
  const funnel: FunnelStage[] = [
    stage(
      'eligible_visits',
      'Eligible landing visits',
      available(b) && b.mature ? b.eligible_visits : null,
      med((x) => x.bi.eligible_visits),
      null,
      null,
      'Matched mature aggregate, not clicks',
      'bi',
    ),
    stage(
      'store_visitors',
      'iOS page visitors',
      storeNow ? bundle.app.eligible_visitors : null,
      med((x) => x.app.eligible_visitors),
      null,
      null,
      'Eligible unique visitors, iOS only',
      'app',
    ),
    stage(
      'store_downloads',
      'First-time downloads',
      storeNow ? bundle.app.first_time_downloads : null,
      med((x) => x.app.first_time_downloads),
      storeNow ? pct(bundle.app.first_time_downloads, bundle.app.eligible_visitors) : null,
      med((x) => pct(x.app.first_time_downloads, x.app.eligible_visitors)),
      'Downloads ÷ page visitors',
      'app',
    ),
    stage(
      'verified',
      'Verified acquisitions',
      acqValue,
      acqBase,
      null,
      null,
      cost.ok ? 'Mature matched cohort' : cost.reason,
      'bi',
    ),
    stage(
      'quality',
      'Quality-completed (earlier cohort)',
      qs.ok ? q!.completed : null,
      enough(qRefs) ? median(qRefs.map((r) => r.q!.completed)) : null,
      qValue,
      qBase,
      qs.ok
        ? number(q!.completed) + ' of ' + number(q!.eligible) + ' eligible, acquired 7 days earlier'
        : qs.reason,
      'quality',
    ),
  ]
  // Each row is its own aggregate. A web path has no store stages; an app path has no web landing stage.
  const path = h.scope.path
  const stages = !path
    ? funnel
    : path === 'Web path'
      ? funnel.filter((f) => f.feed !== 'app')
      : funnel.filter((f) => f.key !== 'eligible_visits')
  return {
    scope,
    day,
    bundle,
    quality: q,
    cost,
    cpa,
    acquisitions,
    spend,
    qualityRate,
    funnel: stages,
    matched: costRefs.map((r) => r.d),
  }
}

/** One outcome metric on one day, with the same readability rules as the tiles. Used for daily trends. */
export function kpiOn(h: History, day: string, key: KpiKey, cfg: Config): N {
  const b = h.days[day]?.bi
  if (!b) return null
  const state = costState(b, cfg)
  if (key === 'cpa') return state.ok ? divide(b.reconciled_spend, b.canonical_count) : null
  if (key === 'acquisitions') return acquisitionsOK(state) ? b.canonical_count : null
  if (key === 'spend') return spendOK(b) ? b.reconciled_spend : null
  const q = h.quality[day]
  return qualityState(q, cfg).ok ? pct(q.completed, q.eligible) : null
}
