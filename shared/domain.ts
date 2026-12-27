import {
  END,
  SEED,
  START,
  type Case,
  type Fact,
  type Feed,
  type Filters,
  type Knobs,
  type Market,
  type N,
  type Role,
  type Scope,
} from './schema'

export const zones: Record<Market, string> = {
  Spain: 'Europe/Madrid',
  UK: 'Europe/London',
  Germany: 'Europe/Berlin',
}
export const brand: Record<Market, string> = { Spain: 'Atlas', UK: 'Northstar', Germany: 'Meridian' }
export const code: Record<Market, string> = { Spain: 'ES', UK: 'UK', Germany: 'DE' }
export const ownerName: Record<Role, string> = {
  Sports: 'Paid Social · Sports',
  Gaming: 'Paid Social · Gaming',
  PPC: 'Paid Search · PPC',
  ASO: 'App Acquisition · ASO',
  Measurement: 'Measurement',
}
export const sourceName: Record<Feed, string> = {
  ppc: 'Paid Search',
  social: 'Paid Social',
  app: 'App Store · iOS',
  android: 'Store · Android',
  bi: 'Business BI',
  estimate: 'Market estimates',
  observation: 'Observations',
  calendar: 'Event calendar',
}
export const definition: Record<Feed, string> = {
  ppc: 'Theme-level search proxy; delivered impressions depend on eligibility and auction coverage.',
  social:
    'One creative group per local day. Reach is unique within this row only. Platform events are attributed, not deduplicated.',
  app: 'First-time iOS page downloads / eligible unique iOS page visitors. Not opens or installs.',
  android:
    'First-time Android page downloads / eligible unique Android page visitors. Separate coverage from iOS.',
  bi: 'Mature, independently verified aggregate quality events for one matched cohort. Not a deposit or platform conversion.',
  estimate: 'Estimated category downloads, range and rank. Modeled, not actual installs, spend or results.',
  observation:
    'Synthetic public observations. Visible activity cannot establish budget, performance or incremental effect.',
  calendar:
    'Fictional fixture calendar, with local time derived from its IANA zone. Only a confirmed time supports readiness.',
}
const list: [Case, Market, Scope['product'], string, Scope['family'], string][] = [
  ['A', 'Spain', 'Sports', 'EVENT_A', 'event', 'Shared demand'],
  ['B', 'UK', 'Sports', 'STORE_PAGE_A', 'store', 'Store bottleneck'],
  ['C', 'Germany', 'Gaming', 'CATEGORY_B', 'category', 'Creative fatigue'],
  ['D', 'Spain', 'Gaming', 'CATEGORY_D', 'category', 'Market divergence'],
  ['E', 'UK', 'Gaming', 'CATEGORY_E', 'category', 'Measurement gap'],
  ['F', 'Germany', 'Sports', 'EVENT_F', 'event', 'Delayed search'],
  ['G', 'Spain', 'Sports', 'BRAND_A', 'brand', 'Channel overlap'],
  ['H', 'UK', 'Gaming', 'PAGE_H', 'store', 'Small sample'],
  ['I', 'Germany', 'Gaming', 'CATEGORY_I', 'normal', 'Normal operation'],
  ['C2', 'Germany', 'Gaming', 'GROUP_C2', 'category', 'Funnel divergence'],
  ['F2', 'Germany', 'Sports', 'EVENT_F2', 'event', 'Conflicting sources'],
  ['H2', 'UK', 'Gaming', 'COHORT_H2', 'store', 'Late backfill'],
]
export const scopes = list.map(
  ([id, market, product, theme, family, title]): Scope => ({
    id,
    market,
    product,
    theme,
    family,
    title,
    brand: brand[market],
  }),
)
export const scopeFor = (id: Case) => scopes.find((s) => s.id === id)!
export const T = {
  search: 145,
  visitors: 1260,
  downloads: 378,
  clicks: 784,
  reach: 35000,
  estimateAge: 20,
  estimateMid: 2000,
  licensed: true,
  aligned: 100,
  mapping: 'PASS',
  stale: false,
  mature: true,
  policy: 'PASS',
  socialImpressions: 56000,
  events: 100,
  calendar: 'Confirmed',
  androidMissing: false,
  independent: true,
  sample: false,
  quality: 'PASS',
  ppcCoverage: 'complete',
} as const
export const changes: Record<Case, Knobs> = {
  A: { search: 145, visitors: 1260, downloads: 378, clicks: 784, socialImpressions: 56000 },
  B: { search: 120, visitors: 1250, downloads: 250 },
  C: { search: 103, socialImpressions: 126000, reach: 42000, clicks: 1260 },
  D: { estimateMid: 3200, visitors: 1020, downloads: 306, estimateAge: 20 },
  E: { aligned: 72, mapping: 'FAIL' },
  F: { stale: true, search: 100 },
  G: { socialImpressions: 112000, clicks: 1568, search: 130, events: 82, aligned: 82 },
  H: { visitors: 25, downloads: 6, socialImpressions: 300, reach: 150, clicks: 6 },
  I: {},
  C2: { socialImpressions: 50000, clicks: 750, events: 40, aligned: 40 },
  F2: { search: 130, visitors: 800, downloads: 240, androidMissing: true },
  H2: { events: 84, aligned: 84 },
}
export const controls = (id: Case, tweaks: Knobs = {}) => ({
  ...T,
  search: 100,
  visitors: 1000,
  downloads: 300,
  clicks: 700,
  reach: 25000,
  socialImpressions: 50000,
  ...changes[id],
  ...tweaks,
})
export const dayMs = 86400000
export const shift = (day: string, n: number) =>
  new Date(Date.parse(day + 'T00:00:00Z') + n * dayMs).toISOString().slice(0, 10)
export const iso = (n: number) => new Date(n).toISOString()
export const days = Array.from({ length: 56 }, (_, i) => shift(START, i))
const cache = new Map<string, Intl.DateTimeFormat>()
function formatter(zone: string, opts: Intl.DateTimeFormatOptions, locale = 'en-GB') {
  const id = locale + zone + JSON.stringify(opts)
  if (!cache.has(id)) cache.set(id, new Intl.DateTimeFormat(locale, { timeZone: zone, ...opts }))
  return cache.get(id)!
}
export function formatDay(d: string, long = false, year = false) {
  return formatter('UTC', {
    weekday: long ? 'long' : undefined,
    day: 'numeric',
    month: long ? 'long' : 'short',
    year: year || long ? 'numeric' : undefined,
  }).format(new Date(d + 'T12:00:00Z'))
}
// Use IANA civil parts, not runtime-specific time-zone abbreviations ("GMT" versus "GMT+0").
// IDs derived from these rows must agree across Node, Chromium and the offline build.
export function localDateTime(utc: string, market: Market) {
  const instant = new Date(utc)
  const parts = formatter(zones[market], {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant)
  const part = (name: string) => parts.find((v) => v.type === name)!.value
  const month = +part('month'),
    date = +part('day'),
    year = +part('year')
  const off = Math.round(
    (Date.UTC(year, month - 1, date, +part('hour'), +part('minute')) - instant.getTime()) / 3600000,
  )
  const label = market === 'UK' ? (off === 0 ? 'GMT' : 'BST') : off === 1 ? 'CET' : 'CEST'
  return (
    date +
    ' ' +
    ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][month - 1] +
    ' ' +
    year +
    ', ' +
    part('hour') +
    ':' +
    part('minute') +
    ' ' +
    label
  )
}
export const localDate = (utc: string, market: Market) =>
  formatter(zones[market], { year: 'numeric', month: '2-digit', day: '2-digit' }, 'sv-SE').format(
    new Date(utc),
  )
const times = new Map<string, number>()
// Market cut is on the morning AFTER the complete report day, never the user's system time.
export function readTime(day: string, market: Market, clock = 8) {
  const id = day + market + clock
  const stored = times.get(id)
  if (stored !== undefined) return stored
  const noon = Date.parse(shift(day, 1) + 'T12:00:00Z')
  const localNoon = Number(formatter(zones[market], { hour: 'numeric', hourCycle: 'h23' }).format(noon))
  const result = noon + (clock - localNoon) * 3600000
  times.set(id, result)
  return result
}
export const hours = (h: number) => h * 3600000
export const deadline = (day: string, n = 1) => shift(day, n + 1)
export function belongs(s: Pick<Scope, 'market' | 'product'>, f: Filters) {
  return (f.market === 'All' || f.market === s.market) && (f.product === 'All' || f.product === s.product)
}
export const scopeRoles = (s: Scope): Role[] => [s.product, 'PPC', 'ASO', 'Measurement']
export function feedOwner(f: Feed, scope: Scope): Role {
  return f === 'social' || f === 'calendar'
    ? scope.product
    : f === 'ppc'
      ? 'PPC'
      : f === 'bi'
        ? 'Measurement'
        : 'ASO'
}
export function activeFeed(f: Feed, scope: Scope, role: Filters['role']) {
  return role === 'All' || feedOwner(f, scope) === role
}
export const limitHours = (f: Feed) => (f === 'estimate' ? 72 : 36)
export const isStale = (r: Fact) => r.hours > limitHours(r.feed)
export const available = (r: Fact | undefined): r is Fact =>
  !!r && r.coverage_state === 'complete' && !isStale(r) && r.qa === 'PASS'
export function reasonFor(r: Fact) {
  if (isStale(r)) return r.hours + 'h old, above the ' + limitHours(r.feed) + 'h limit'
  if (r.coverage_state !== 'complete') return r.coverage_state + ' coverage'
  if (r.qa !== 'PASS') return 'QA ' + r.qa
  if (r.feed === 'social' && r.policy !== 'PASS') return 'Policy ' + r.policy
  if (r.feed === 'estimate' && !r.licensed) return 'Estimate not licensed'
  if (r.feed === 'bi') {
    if (!r.mature) return 'Cohort is not mature'
    if (r.mapping !== 'PASS') return 'Mapping ' + r.mapping
    if (!r.canonical_count || r.aligned_count === null) return 'Missing or zero canonical base'
    const gap = Math.abs(r.canonical_count - r.aligned_count)
    if (gap >= 10 && (100 * gap) / r.canonical_count > 15) return 'Mature event mismatch'
    if (r.attribution_model !== 'Verified last touch' || r.window_days !== 7) return 'Attribution mismatch'
  }
  return null
}
export const number = (v: N, digits = 2) =>
  v == null || !Number.isFinite(v) ? 'N/A' : v.toLocaleString('en-US', { maximumFractionDigits: digits })
export const signed = (v: N, suffix = '%', digits = 1) =>
  v == null ? 'N/A' : (v > 0 ? '+' : '') + number(v, digits).replace('-', '−') + suffix
export const isDemoDay = (d: string) => d === END
export function hash(str: string) {
  let h = SEED
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619) >>> 0
  return h.toString(36)
}
