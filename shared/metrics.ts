import { available, isStale, number, shift, signed } from './domain'
import { feeds, type Bundle, type Fact, type Feed, type History, type N, type SourceRow } from './schema'

const round = (x: number) => Math.round(x * 1e8) / 1e8
export function divide(x?: N, y?: N, scale = 1): N {
  return x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y) || y <= 0
    ? null
    : round((x / y) * scale)
}
export const pct = (x?: N, y?: N) => divide(x, y, 100)
export const delta = (x: N, y: N) => (x === null || y === null ? null : pct(x - y, y))
export const pp = (x: N, y: N) => (x === null || y === null ? null : round(x - y))
export const abs = (v: N) => (v === null ? null : Math.abs(v))
export const median = (series: N[]): N => {
  const vs = series.filter((v): v is number => v !== null && Number.isFinite(v)).sort((a, b) => a - b)
  const i = Math.floor(vs.length / 2)
  return vs.length < 3 ? null : vs.length % 2 ? vs[i] : round((vs[i - 1] + vs[i]) / 2)
}
export function weighted(pairs: [N, N][], scale = 100): N {
  if (pairs.length === 0 || pairs.some(([x, y]) => x === null || y === null || y <= 0)) return null
  return divide(
    pairs.reduce((a, b) => a + b[0]!, 0),
    pairs.reduce((a, b) => a + b[1]!, 0),
    scale,
  )
}
export function gap(b: SourceRow<'bi'>): N {
  return b.canonical_count === null || b.aligned_count === null
    ? null
    : Math.abs(b.canonical_count - b.aligned_count)
}
export function badMapping(b: SourceRow<'bi'>) {
  const diff = gap(b),
    ratio = pct(diff, b.canonical_count)
  return (
    b.mapping !== 'PASS' ||
    b.qa !== 'PASS' ||
    b.canonical_count === 0 ||
    b.attribution_model !== 'Verified last touch' ||
    b.window_days !== 7 ||
    b.definition === 'Unknown' ||
    (b.mature && diff !== null && diff >= 10 && ratio !== null && ratio > 15)
  )
}
export const reconciled = (b: SourceRow<'bi'>) =>
  available(b) &&
  !badMapping(b) &&
  gap(b) === 0 &&
  b.mature &&
  b.canonical_count !== null &&
  b.canonical_count >= 20
export const cpqe = (b: SourceRow<'bi'>) =>
  reconciled(b) ? divide(b.reconciled_spend, b.canonical_count) : null
export const deliveryOK = (r: SourceRow<'social'> | SourceRow<'ppc'>) =>
  available(r) &&
  (r.impressions ?? -1) >= 1000 &&
  ((r.feed === 'social' ? r.link_clicks : r.clicks) ?? -1) >= 50
export const storeOK = (r: SourceRow<'app'> | SourceRow<'android'>) =>
  available(r) && (r.eligible_visitors ?? -1) >= 200
export const landingOK = (r: SourceRow<'bi'>) => reconciled(r) && (r.eligible_visits ?? -1) >= 200

// Metrics have one owning feed and one explicit denominator. No cross-source event sums.
type Unit = '%' | '€' | '×' | 'h' | '' | 'idx'
type MetricDef = { feed: Feed; label: string; unit: Unit; meaning: string; get: (b: Bundle) => N }
function m(feed: Feed, label: string, unit: Unit, meaning: string, get: (b: Bundle) => N): MetricDef {
  return { feed, label, unit, meaning, get }
}
const ctrDef = 'Link clicks ÷ delivered impressions × 100. Interpret with ≥1,000 impressions and ≥50 clicks.'
const cpcDef = 'Spend ÷ link clicks for this theme and day. Fictional constant FX.'
const cpmDef = 'Spend ÷ impressions × 1,000. Fictional constant FX.'
const storeDef =
  'First-time downloads from this page ÷ eligible unique page visitors × 100. Requires ≥200 visitors for interpretation.'
const attributed = 'Platform-reported only. Do not sum with another source or compare to canonical totals.'
export const metrics = {
  interest: m(
    'ppc',
    'Search interest',
    'idx',
    'Source-normalized proxy, reference 100. Not absolute market volume.',
    (b) => b.ppc.search_interest_index,
  ),
  paidImps: m(
    'ppc',
    'Search impressions',
    '',
    'Eligible impressions delivered at this grain.',
    (b) => b.ppc.impressions,
  ),
  paidClicks: m(
    'ppc',
    'Search clicks',
    '',
    'Eligible link clicks on this search theme.',
    (b) => b.ppc.clicks,
  ),
  paidSpend: m(
    'ppc',
    'Search spend',
    '€',
    'One theme and local day. Fictional constant FX.',
    (b) => b.ppc.spend,
  ),
  paidCTR: m('ppc', 'Search CTR', '%', ctrDef, (b) => pct(b.ppc.clicks, b.ppc.impressions)),
  paidCPC: m('ppc', 'Search CPC', '€', cpcDef, (b) => divide(b.ppc.spend, b.ppc.clicks)),
  paidCPM: m('ppc', 'Search CPM', '€', cpmDef, (b) => divide(b.ppc.spend, b.ppc.impressions, 1000)),
  share: m(
    'ppc',
    'Impression share',
    '%',
    'Delivered ÷ estimated eligible impressions × 100. Not social exposure.',
    (b) => pct(b.ppc.impressions, b.ppc.estimated_eligible_impressions),
  ),
  budget: m(
    'ppc',
    'Lost IS · budget',
    '%',
    'Share of eligible search impressions lost to budget conditions.',
    (b) => b.ppc.lost_is_budget,
  ),
  rank: m(
    'ppc',
    'Lost IS · rank',
    '%',
    'Share of eligible search impressions lost to rank conditions.',
    (b) => b.ppc.lost_is_rank,
  ),
  auction: m(
    'ppc',
    'Auction overlap',
    '%',
    'Simultaneous visibility in overlapping eligible auctions. Not competitor spend.',
    (b) => b.ppc.auction_overlap,
  ),
  paidEvents: m('ppc', 'Search events', '', attributed, (b) => b.ppc.platform_event_count),
  age: m(
    'ppc',
    'Search feed age',
    'h',
    'Hours since the last usable delivery. Missing metrics are not zero.',
    (b) => b.ppc.hours,
  ),
  exposure: m(
    'social',
    'Social impressions',
    '',
    'Delivered impressions for this creative group only.',
    (b) => b.social.impressions,
  ),
  clicks: m(
    'social',
    'Social link clicks',
    '',
    'Link clicks in the same creative group.',
    (b) => b.social.link_clicks,
  ),
  ctr: m('social', 'Social CTR', '%', ctrDef, (b) => pct(b.social.link_clicks, b.social.impressions)),
  reach: m(
    'social',
    'Unique reach',
    '',
    'Unique at creative group × local day grain. Never sum across groups or time.',
    (b) => b.social.reach,
  ),
  frequency: m(
    'social',
    'Frequency',
    '×',
    'Impressions ÷ unique reach in this creative group and day only.',
    (b) => divide(b.social.impressions, b.social.reach),
  ),
  socialSpend: m(
    'social',
    'Social spend',
    '€',
    'Creative group and local day. Fictional constant FX.',
    (b) => b.social.spend,
  ),
  cpc: m('social', 'Social CPC', '€', cpcDef, (b) => divide(b.social.spend, b.social.link_clicks)),
  cpm: m('social', 'Social CPM', '€', cpmDef, (b) => divide(b.social.spend, b.social.impressions, 1000)),
  socialEvents: m('social', 'Social events', '', attributed, (b) => b.social.platform_event_count),
  visitors: m(
    'app',
    'iOS page visitors',
    '',
    'Eligible unique visitors to this iOS product page. Not a measure of intent.',
    (b) => b.app.eligible_visitors,
  ),
  conversion: m('app', 'Page conversion', '%', storeDef, (b) =>
    pct(b.app.first_time_downloads, b.app.eligible_visitors),
  ),
  downloads: m(
    'app',
    'First-time downloads',
    '',
    'First-time downloads attributed to this iOS product page, not app opens.',
    (b) => b.app.first_time_downloads,
  ),
  storeImps: m(
    'app',
    'Store impressions',
    '',
    'Unique exposures in this iOS page row. Not eligible visitors.',
    (b) => b.app.own_unique_impressions,
  ),
  exposureCVR: m(
    'app',
    'Exposure conversion',
    '%',
    'First-time page downloads ÷ unique store impressions. Distinct from page conversion.',
    (b) => pct(b.app.first_time_downloads, b.app.own_unique_impressions),
  ),
  androidVisitors: m(
    'android',
    'Android visitors',
    '',
    'Unique eligible Android page visitors. Do not extrapolate to iOS.',
    (b) => b.android.eligible_visitors,
  ),
  androidDownloads: m(
    'android',
    'Android downloads',
    '',
    'Attributed first-time downloads on this Android page only.',
    (b) => b.android.first_time_downloads,
  ),
  androidCVR: m('android', 'Android conversion', '%', storeDef, (b) =>
    pct(b.android.first_time_downloads, b.android.eligible_visitors),
  ),
  midpoint: m(
    'estimate',
    'Estimated midpoint',
    '',
    '(Estimated low + high) ÷ 2. Modeled category only, not observed installs.',
    (b) =>
      b.estimate.low == null || b.estimate.high == null ? null : (b.estimate.low + b.estimate.high) / 2,
  ),
  observation: m(
    'observation',
    'Observation index',
    'idx',
    'Count index from a separate fictional visibility survey. Not spend or results.',
    (b) => b.observation.observed_index,
  ),
  canonical: m(
    'bi',
    'Verified events',
    '',
    'Mature canonical quality events in one matched aggregate cohort.',
    (b) => (b.bi.mature ? b.bi.canonical_count : null),
  ),
  aligned: m(
    'bi',
    'Reconciliation feed',
    '',
    'Same-definition cross-check, not platform-attributed events.',
    (b) => (b.bi.mature ? b.bi.aligned_count : null),
  ),
  gap: m(
    'bi',
    'Event discrepancy',
    '%',
    'Absolute difference ÷ canonical count. Zero canonical count requires a mapping check.',
    (b) => (b.bi.mature ? pct(gap(b.bi), b.bi.canonical_count) : null),
  ),
  visits: m(
    'bi',
    'Eligible visits',
    '',
    'Matched mature landing visits; an independent aggregate, not individual click joins.',
    (b) => (b.bi.mature ? b.bi.eligible_visits : null),
  ),
  quality: m(
    'bi',
    'Landing quality rate',
    '%',
    'Mature canonical quality events ÷ eligible landing visits. Minimum 200 visits and 20 events per period.',
    (b) => (landingOK(b.bi) ? pct(b.bi.canonical_count, b.bi.eligible_visits) : null),
  ),
  cpqe: m(
    'bi',
    'CPQE',
    '€',
    'Reconciled spend ÷ verified events. Same scope, window, QA pass, exact reconciliation and ≥20 mature events in both periods.',
    (b) => cpqe(b.bi),
  ),
}
export type Metric = keyof typeof metrics
export const keys = Object.keys(metrics) as Metric[]
export function display(k: Metric, value: N, digits?: number) {
  if (value == null || !Number.isFinite(value)) return 'N/A'
  const u = metrics[k].unit
  return (u === '€' ? '€' : '') + number(value, digits ?? 2) + (['idx', '€'].includes(u) ? '' : u)
}
export function rawValue(b: Bundle | undefined, k: Metric): N {
  if (!b) return null
  const def = metrics[k],
    row = b[def.feed]
  if (!row) return null
  if (k === 'age') return row.hours
  if (row.coverage_state !== 'complete' || isStale(row)) return null
  return def.get(b)
}
export function compatible(a: Fact, b: Fact) {
  if (
    !a ||
    !b ||
    a.feed !== b.feed ||
    a.source_version !== b.source_version ||
    a.product !== b.product ||
    a.theme_key !== b.theme_key ||
    a.source_id !== b.source_id ||
    a.market !== b.market ||
    a.brand !== b.brand ||
    !a.definition ||
    a.definition === 'Unknown' ||
    a.definition !== b.definition ||
    a.currency !== b.currency
  )
    return false
  if (a.feed === 'social' && b.feed === 'social')
    return (
      a.creative_group === b.creative_group &&
      a.frequency_grain === b.frequency_grain &&
      a.attribution_label === b.attribution_label
    )
  if (a.feed === 'ppc' && b.feed === 'ppc')
    return a.attribution_label === b.attribution_label && a.branded === b.branded
  if (a.feed === 'bi' && b.feed === 'bi')
    return (
      a.channel === b.channel &&
      a.window_days === b.window_days &&
      a.attribution_model === b.attribution_model &&
      a.cohort === b.cohort
    )
  if ((a.feed === 'app' || a.feed === 'android') && (b.feed === 'app' || b.feed === 'android'))
    return a.os === b.os && a.page === b.page && a.denominator_label === b.denominator_label
  if (a.feed === 'estimate' && b.feed === 'estimate')
    return a.method === b.method && a.competitor === b.competitor && a.os === b.os
  return true
}
export const lookbacks = [7, 14, 21, 28]
export type Comparison = {
  k: Metric
  now: N
  ref: N
  relative: N
  points: N
  ids: string[]
  dates: string[]
  sample: number
  valid: boolean
}
export function sufficient(b: Bundle, k: Metric) {
  const r = b[metrics[k].feed]
  if (!available(r)) return false
  switch (r.feed) {
    case 'ppc':
    case 'social':
      return deliveryOK(r)
    case 'app':
    case 'android':
      return storeOK(r)
    case 'bi':
      return k === 'quality' ? landingOK(r) : reconciled(r)
    case 'estimate':
      return r.licensed
    default:
      return true
  }
}
// A descriptive low-volume reference remains visible. Eligibility is checked separately.
export function compare(h: History, day: string, k: Metric, previous = false): Comparison {
  const row = h.days[day],
    feed = metrics[k].feed
  const candidates = (previous ? [1] : lookbacks)
    .map((n) => h.days[shift(day, -n)])
    .filter(
      (b) =>
        b &&
        row &&
        available(b[feed]) &&
        compatible(b[feed], row[feed]) &&
        rawValue(b, k) !== null &&
        (feed !== 'bi' || (!badMapping(b.bi) && b.bi.mature)) &&
        (feed !== 'estimate' || b.estimate.licensed),
    )
  const qualified = candidates.filter((b) => sufficient(b, k))
  const minimum = previous ? 1 : 3
  const base = qualified.length >= minimum ? qualified : candidates
  const vals = base.map((b) => rawValue(b, k))
  let now = rawValue(row, k),
    ref = previous ? (vals[0] ?? null) : median(vals)
  const valid = !!row && sufficient(row, k) && qualified.length >= minimum && ref !== null && now !== null
  if (k === 'cpqe' && !valid) {
    now = null
    ref = null
  }
  return {
    k,
    now,
    ref,
    relative: delta(now, ref),
    points: metrics[k].unit === '%' ? pp(now, ref) : null,
    ids: base.map((b) => b[feed].id),
    dates: base.map((b) => b[feed].report_date),
    sample: qualified.length,
    valid,
  }
}
export function movement(c: Comparison, relative = false) {
  return c.points !== null && !relative ? signed(c.points, ' pp', 2) : signed(c.relative)
}
export function compareAll(h: History, day: string, previous = false) {
  return Object.fromEntries(keys.map((k) => [k, compare(h, day, k, previous)])) as Record<Metric, Comparison>
}
export function trend(h: History, day: string, k: Metric, span = 28) {
  return Array.from({ length: span }, (_, i) => shift(day, i - span + 1))
    .filter((d) => h.days[d])
    .map((d) => ({
      day: d,
      value: rawValue(h.days[d], k),
      row: h.days[d][metrics[k].feed].id,
    }))
}
export function sameCut(a: Fact, b: Fact) {
  return (
    available(a) &&
    available(b) &&
    a.market === b.market &&
    a.product === b.product &&
    a.report_date === b.report_date &&
    a.theme_key === b.theme_key &&
    (!a.brand || !b.brand || a.brand === b.brand) &&
    a.definition !== 'Unknown' &&
    b.definition !== 'Unknown'
  )
}
export const records = (b: Bundle) => feeds.map((f) => b[f])
