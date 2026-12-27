// Public surface of the V3 business-decision layer. The interface imports from here only.
import { formatDay, shift } from '../domain'
import { calculateSignals, scopedHistories } from '../engine'
import { getSnapshot } from '../fixtures'
import { metrics, trend, type Metric } from '../metrics'
import { END, type Case, type N, type Settings, type Snapshot } from '../schema'
import { decide, healthOf } from './business'
import { defaultConfig, type Config } from './config'
import { kpiOn, weekdayName } from './kpis'
import type { BriefModel, KpiKey, Lens } from './types'

export * from './records'
export * from './followup'
export * from './adapter'
export * from './types'
export * from './config'

export const lensOptions: { value: Lens; label: string; short: string }[] = [
  { value: 'All', label: 'Whole team', short: 'Whole team' },
  { value: 'Sports', label: 'Paid Social · Sports', short: 'Sports social' },
  { value: 'Gaming', label: 'Paid Social · Gaming', short: 'Gaming social' },
  { value: 'PPC', label: 'Paid Search · PPC', short: 'PPC' },
  { value: 'ASO', label: 'App Acquisition · ASO', short: 'ASO' },
  { value: 'Measurement', label: 'Measurement', short: 'Measurement' },
]
/** Operator default: Spain / Sports, read as Paid Social Sports. One click clears to the whole team. */
export const initial3: Settings = {
  mode: 'brief',
  clock: 8,
  tweaks: {},
  filters: { market: 'Spain', product: 'Sports', role: 'Sports', day: END },
  focus: 'ES1',
}
// The generated snapshot depends on the scenario, read clock, what-if inputs and report day only.
let last: { key: string; snapshot: Snapshot } | null = null
function snapshotFor(settings: Settings) {
  const key = JSON.stringify([settings.mode, settings.clock, settings.tweaks, settings.filters.day])
  if (last?.key !== key) last = { key, snapshot: getSnapshot(settings) }
  return last.snapshot
}
/** Everything Brief, Explore and the decision panel render. Pure and deterministic. */
export function buildBrief(settings: Settings, config: Config = defaultConfig): BriefModel {
  const snapshot = snapshotFor(settings)
  const { filters } = settings
  const day = filters.day
  // Observations are computed for the whole team; the lens only selects whose scopes and wording are shown.
  const signals = calculateSignals(snapshot, snapshot.asOf, { ...filters, role: 'All' })
  const results = scopedHistories(snapshot, filters).map((h) =>
    decide(
      h,
      signals.filter((s) => s.scope.id === h.scope.id),
      settings,
      config,
      filters.role,
      snapshot.asOf,
    ),
  )
  const led = (owner: string) => (filters.role !== 'All' && owner === filters.role ? 0 : 1)
  const ordered = results
    .filter((r) => r.decision)
    .sort(
      (a, b) =>
        // A role view lists the decisions that role leads first; the evidence and dispositions do not change.
        led(a.decision!.ownerRole) - led(b.decision!.ownerRole) ||
        a.rank[0] - b.rank[0] ||
        a.rank[1] - b.rank[1] ||
        a.rank[2] - b.rank[2] ||
        a.rank[3].localeCompare(b.rank[3]),
    )
  const decisions = ordered.map((r) => r.decision!)
  const scopes = results.map((r) => r.kpis)
  const focus =
    (decisions[0] && scopes.find((s) => s.scope.id === decisions[0].scope.id)) ?? scopes[0] ?? null
  const lens = filters.role
  const matched = focus?.cpa.provenance.baselineIds.length ?? 0
  return {
    settings,
    lens,
    lensLabel: lensOptions.find((o) => o.value === lens)!.label,
    reportDate: day,
    reportLabel: formatDay(day) + ' report',
    readLabel: formatDay(shift(day, 1)) + ', ' + String(settings.clock).padStart(2, '0') + ':00',
    periodLine: 'Mature cohort vs ' + (matched || 'no') + ' matched ' + weekdayName(day, true) + 's',
    health: healthOf(results.flatMap((r) => r.health)),
    focus,
    scopes,
    decisions,
    top: decisions.slice(0, 3),
    modified:
      Object.keys(settings.tweaks).some((k) => Object.keys(settings.tweaks[k as Case] ?? {}).length) ||
      settings.clock !== 8,
    snapshotId: snapshot.id,
    configVersion: config.version,
  }
}
/** Raw source rows behind evidence or a metric, by fact ID, for "source rows" views. */
export function factRows(settings: Settings, ids: string[]): Record<string, unknown>[] {
  const wanted = new Set(ids)
  const rows: Record<string, unknown>[] = []
  for (const h of snapshotFor(settings).histories) {
    for (const bundle of Object.values(h.days))
      for (const row of Object.values(bundle)) if (wanted.has(row.id)) rows.push(row)
    for (const row of Object.values(h.quality)) if (wanted.has(row.id)) rows.push(row)
  }
  return rows.sort((a, b) => String(b.report_date).localeCompare(String(a.report_date)))
}
const outcomeKeys: KpiKey[] = ['cpa', 'acquisitions', 'spend', 'quality']
/**
 * Daily series behind one metric of one scope, oldest first, ending on the report day.
 * `metric` is 'kpi:cpa', 'kpi:acquisitions', 'kpi:spend', 'kpi:quality' or an evidence metric key.
 * `matched` marks the report day and the same weekday in earlier weeks.
 */
export function trendFor(
  settings: Settings,
  scopeId: Case,
  metric: string,
  config: Config = defaultConfig,
): { day: string; value: N; matched: boolean }[] {
  const h = snapshotFor(settings).histories.find((x) => x.scope.id === scopeId)
  if (!h) return []
  const day = settings.filters.day
  const name = metric.replace(/^kpi:/, '')
  const outcome = metric.startsWith('kpi:') && outcomeKeys.includes(name as KpiKey)
  if (!outcome && !(metric in metrics)) return []
  return Array.from({ length: 29 }, (_, i) => shift(day, i - 28))
    .filter((d) => h.days[d])
    .map((d, i, all) => ({
      day: d,
      value: outcome
        ? kpiOn(h, d, name as KpiKey, config)
        : (trend(h, d, metric as Metric, 1)[0]?.value ?? null),
      matched: (all.length - 1 - i) % 7 === 0,
    }))
}
