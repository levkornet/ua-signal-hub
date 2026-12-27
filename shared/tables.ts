import { activeActions } from './decisions'
import {
  activeFeed,
  code,
  days,
  definition,
  feedOwner,
  iso,
  limitHours,
  readTime,
  reasonFor,
  shift,
  sourceName,
  zones,
} from './domain'
import { calculateSignals, scopedHistories, supersededSignals, type Signal } from './engine'
import { compare, keys, metrics, rawValue } from './metrics'
import {
  feeds,
  VERSION,
  type Action,
  type Fact,
  type Feed,
  type Filters,
  type History,
  type Scope,
  type Snapshot,
} from './schema'

export type Row = Record<string, unknown>
export const tableNames = [
  'ppc_daily',
  'social_daily',
  'app_daily',
  'bi_daily',
  'market_estimates',
  'observations',
  'event_calendar',
  'markets',
  'brand_map',
  'source_health',
  'signals',
  'signal_history',
  'actions',
  'experiment_plans',
  'activity_log',
  'superseded',
] as const
export type TableName = (typeof tableNames)[number]
export const forFeed: Record<Feed, TableName> = {
  ppc: 'ppc_daily',
  social: 'social_daily',
  app: 'app_daily',
  android: 'app_daily',
  bi: 'bi_daily',
  estimate: 'market_estimates',
  observation: 'observations',
  calendar: 'event_calendar',
}
export const dictionary: Record<TableName, string> = {
  ppc_daily: definition.ppc,
  social_daily: definition.social,
  app_daily: definition.app + ' Android is a separate page and OS.',
  bi_daily: definition.bi,
  market_estimates: definition.estimate,
  observations: definition.observation,
  event_calendar: definition.calendar,
  markets:
    'One fictional demonstration market entry per timezone. Currency is EUR-equivalent at fictional constant FX.',
  brand_map: 'One permitted brand and product mapping per market. No real brand records.',
  source_health:
    'Adapter health by scoped source and report day. Freshness is relative to the simulated read time. No live retrieval.',
  signals:
    'One deterministic rule × market × brand × product × theme × day. Confidence measures evidence quality, never a probability.',
  signal_history:
    'Earlier daily cuts, with the original signal ID and current review state. Expired signals stay here. Switch to History for the complete register.',
  actions: 'Local human review drafts and decisions, keyed by logical signal. Never submitted externally.',
  experiment_plans: 'Local descriptions of hypothetical aggregate tests and guardrails. No execution.',
  activity_log:
    'Append-only simulated transitions including the prior and new decision, actor role, reason and evidence IDs.',
  superseded:
    'Earlier versions released by the selected observation time. These are excluded from current calculations.',
}
export function health(r: Fact, s: Scope) {
  const note = reasonFor(r)
  return {
    id: 'HEALTH:' + r.id,
    scenario_id: s.id,
    data_kind: r.data_kind,
    source_id: r.source_id,
    observed_at: r.observed_at,
    report_date: r.report_date,
    coverage_state: r.coverage_state,
    source_version: r.source_version,
    market: r.market,
    product: r.product,
    theme: r.theme_key,
    source: sourceName[r.feed],
    owner: feedOwner(r.feed, s),
    age_hours: r.hours,
    expected_delay_hours: limitHours(r.feed),
    last_complete_day: r.last_complete_day,
    retrieved_at: r.observed_at,
    completeness: r.coverage_state === 'complete' ? 'Complete' : 'Incomplete',
    reason: note,
    check: note ? 'HOLD' : 'PASS',
    snapshot_row: r.id,
  }
}
export function derived(row: Fact, h: History) {
  return {
    ...row,
    ...Object.fromEntries(
      keys
        .filter((k) => metrics[k].feed === row.feed)
        .map((k) => ['metric_' + k, rawValue(h.days[row.report_date], k)]),
    ),
  }
}
export function signalExport(s: Signal) {
  const primary = s.comparisons[s.fields[0]]
  return {
    id: s.id,
    report_date: s.report_date,
    scenario_id: s.scope.id,
    market: s.scope.market,
    brand: s.scope.brand,
    product: s.scope.product,
    theme_key: s.scope.theme,
    rule: s.rule,
    title: s.title,
    status: s.status,
    queue: s.queue,
    confidence: s.confidence,
    priority: s.priority,
    lead: s.lead,
    support: s.support,
    primary_metric: s.heroLabel,
    current: primary?.now,
    reference: primary?.ref,
    relative_change: primary?.relative,
    change_pp: primary?.points,
    comparison_qualified: primary?.valid,
    evidence: s.proof,
    investigation: s.next,
    components: s.components,
    hypothesis: s.hypothesis,
    alternatives: s.alternative,
    change_criteria: s.change,
    expires: s.expires,
    blocked_by: s.blockedBy,
    suppressed: s.suppressed,
    observed_at: s.observed_at,
    as_of: s.as_of,
    coverage_state: s.coverage_state,
    source_id: s.source_id,
    source_version: s.source_version,
    data_kind: s.data_kind,
    evidence_ids: s.evidence_ids,
    baseline_ids: s.baseline_ids,
  }
}
function provenance(s: Scope, day: string, tag: string) {
  return {
    scenario_id: s.id,
    source_id: tag,
    source_version: VERSION,
    observed_at: iso(readTime(day, s.market, 8)),
    report_date: day,
    data_kind: 'synthetic',
    coverage_state: 'complete',
    market: s.market,
  }
}
export function buildTables(snap: Snapshot, f: Filters, actions: Action[]) {
  const tables = Object.fromEntries(tableNames.map((t) => [t, [] as Row[]])) as Record<TableName, Row[]>
  const visibleActions = activeActions(actions, snap, f)
  const histories = scopedHistories(snap, f)
  const included = new Set<string>()
  for (const h of histories) {
    const scope = h.scope,
      m = scope.market,
      b = scope.brand
    const good: Partial<Record<Feed, string>> = {}
    for (const bundle of Object.values(h.days))
      for (const feed of feeds) {
        if (!activeFeed(feed, scope, f.role)) continue
        const r = bundle[feed]
        tables[forFeed[feed]].push(
          r.feed === 'bi' ? { ...r, cpqe_eur: compare(h, r.report_date, 'cpqe').now } : { ...r },
        )
        if (!reasonFor(r)) good[feed] = r.id
        tables.source_health.push({ ...health(r, scope), last_good_snapshot: good[feed] ?? null })
      }
    for (const r of h.superseded) if (activeFeed(r.feed, scope, f.role)) tables.superseded.push({ ...r })
    if (!included.has(m)) {
      tables.markets.push({
        ...provenance(scope, f.day, 'market-registry'),
        id: 'MARKET:' + code[m],
        market_id: code[m],
        label: m,
        timezone: zones[m],
        currency: 'EUR',
        allowed_product_scopes: ['Sports', 'Gaming'],
      })
      included.add(m)
    }
    const key = m + ':' + b + ':' + scope.product
    if (!included.has(key)) {
      tables.brand_map.push({
        ...provenance(scope, f.day, 'brand-registry'),
        id: 'BRAND:' + key,
        market_id: code[m],
        brand_key: b,
        label: b,
        product: scope.product,
      })
      included.add(key)
    }
  }
  tables.signals = calculateSignals(snap, snap.asOf, f).map(signalExport)
  for (const prior of supersededSignals(snap, f)) {
    tables.signals.push({
      ...signalExport(prior),
      superseded_at: prior.superseded_at,
      replacement_id: prior.replacement_id,
    })
  }
  for (const day of days.filter((d) => d <= f.day)) {
    const records =
      day === f.day ? tables.signals : calculateSignals(snap, snap.asOf, { ...f, day }).map(signalExport)
    for (const r of records) {
      const review = visibleActions.find((a) => a.signal_id === r.id)
      const expired = String(r.expires) <= shift(f.day, 1)
      const lifecycle =
        r.status === 'SUPERSEDED' ? 'Superseded' : (review?.status ?? (expired ? 'Expired' : 'Open'))
      tables.signal_history.push({ ...r, lifecycle, decision_id: review?.action_id ?? null })
    }
  }
  for (const a of visibleActions) {
    const common = {
      data_kind: 'synthetic',
      report_date: a.report_date,
      scenario_id: a.scenario_id,
      observed_at: a.observed_at,
      source_id: a.source_id,
      source_version: a.source_version,
      coverage_state: a.coverage_state,
      market: a.market,
      product: a.product,
      signal_id: a.signal_id,
    }
    tables.actions.push({ ...a, id: a.action_id })
    if (a.plan) tables.experiment_plans.push({ ...common, ...a.plan, id: a.plan.experiment_id })
    tables.activity_log.push(...a.history.map((e) => ({ ...common, ...e, observed_at: e.time })))
  }
  return tables
}
export function exportSnapshot(s: Snapshot, f: Filters, actions: Action[]) {
  return {
    data_kind: 'synthetic',
    version: VERSION,
    snapshot_id: s.id,
    seed: s.seed,
    report_day: s.day,
    observation_clock: s.asOf,
    mode: s.mode,
    filters: f,
    currency: 'EUR · fictional constant FX',
    tables: buildTables(s, f, actions),
  }
}
const cell = (v: unknown) => {
  if (v === null || v === undefined) return ''
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : ''
  let x = typeof v === 'object' ? JSON.stringify(v) : String(v)
  if (/^[\s]*[=+\-@\t\r]/.test(x)) x = "'" + x
  return '"' + x.replaceAll('"', '""') + '"'
}
export function csv(rows: Row[]) {
  const columns = [...new Set(['data_kind', ...rows.flatMap(Object.keys)])]
  return (
    '\ufeff' +
    [
      columns.map(cell).join(','),
      ...rows.map((row) =>
        columns.map((key) => cell(key === 'data_kind' ? 'synthetic' : row[key])).join(','),
      ),
    ].join('\r\n')
  )
}
export const stringify = (x: unknown) =>
  x == null ? 'N/A' : typeof x === 'object' ? JSON.stringify(x) : String(x)
export function sorted<T>(data: T[], pick: (v: T) => unknown, asc: boolean) {
  return data.slice().sort((a, b) => {
    const p = pick(a),
      q = pick(b)
    if (p == null || q == null) return p == null ? (q == null ? 0 : 1) : -1
    return (
      (asc ? 1 : -1) *
      (typeof p === 'number' && typeof q === 'number'
        ? p - q
        : String(p).localeCompare(String(q), 'en', { numeric: true }))
    )
  })
}
