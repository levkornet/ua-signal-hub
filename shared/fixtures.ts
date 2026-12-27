import {
  code,
  controls,
  days,
  definition,
  hash,
  hours,
  iso,
  localDateTime,
  profile,
  readTime,
  reasonFor,
  scopes,
  separateCounts,
  shift,
  zones,
} from './domain'
import {
  END,
  factSchema,
  feeds,
  SEED,
  settingsSchema,
  START,
  VERSION,
  type Bundle,
  type Case,
  type Fact,
  type Feed,
  type History,
  type Knobs,
  type LogIssue,
  type N,
  type QualityRow,
  type Scope,
  type Settings,
  type Snapshot,
} from './schema'

function rng(key: string) {
  let v = parseInt(hash(key), 36)
  return () => {
    v = (Math.imul(1664525, v) + 1013904223) >>> 0
    return v / 4294967296
  }
}
const weeksAgo = (day: string) => Math.round((Date.parse(END) - Date.parse(day)) / 86400000)
const spikes: Partial<Record<Case, number[]>> = {
  A: [25, 20, 17, 11, 10, 4],
  B: [26, 21, 18, 13, 10, 6, 3],
  C: [24, 20, 19, 17, 12, 9, 6, 2],
  D: [27, 24, 22, 17, 15, 12, 8, 5, 3],
  E: [25, 19, 18, 11, 8, 4],
  G: [26, 23, 20, 16, 13, 10, 9, 4, 2],
  H: [25, 18, 13, 11, 5, 2],
}
const hoursByFeed: Record<Feed, number> = {
  ppc: 8,
  social: 3,
  app: 5,
  android: 4,
  bi: 2,
  estimate: 20,
  observation: 12,
  calendar: 6,
}

// Explicit overrides alter observations only. There is no alert, confidence or priority field here.
function facts(s: Scope, day: string, normal: boolean, knobs: Knobs, clock: number): Fact[] {
  const d = weeksAgo(day),
    match = d % 7 === 0,
    rand = rng(s.id + ':' + day)
  // The stable scope has no story of its own, but an explicit what-if input still changes its report day.
  const probed = s.id === 'I' && Object.keys(knobs).length > 0
  const enabled = !normal && s.id !== 'I',
    story = enabled ? s.id : 'I',
    now = (enabled || probed) && d === 0
  const surge = enabled && !match && !!spikes[story]?.includes(d)
  const c = controls(story, knobs)
  // Matched-weekday levels. The original scenarios all share the standard row, so their output is unchanged.
  const p = profile(s.id)
  const weekend = [6, 0].includes(new Date(day + 'T12:00Z').getUTCDay())
  const factor = match
    ? 1
    : 1 + (weekend ? (enabled ? 0.055 : 0.012) : 0) + (rand() - 0.5) * (enabled ? 0.12 : 0.042)
  const count = (base: number, noise = 0.025) =>
    Math.round(base * factor * (match ? 1 : 1 + (rand() - 0.5) * noise))
  const searchBase = match ? 100 : Math.round(100 * factor + (rand() - 0.5) * (enabled ? 10 : 2))
  const market = s.market
  const asOf = readTime(day, market, clock)
  const cut = readTime(day, market)
  const event_id = 'EV-' + code[market] + '-' + s.theme + '-' + day
  const knownEvent = s.family === 'event'
  const latest = now && story === 'H2' && clock >= 14
  const stale = now && c.stale
  const gapDay = story === 'F' && (d === 1 || d === 2)
  const otherGap = enabled && ((story === 'B' && d === 42) || (story === 'D' && d === 23))
  const ppcLost = gapDay || otherGap || (story === 'F' && stale)
  const pageLost = now && c.androidMissing
  const pending = now && story === 'H2' && !latest
  const obs = (feed: Feed) => {
    let age = hoursByFeed[feed] + (match ? 0 : Math.round((rand() - 0.5) * 2))
    let coverage: Fact['coverage_state'] = 'complete',
      last: string | null = day
    if (feed === 'ppc') {
      if (now) coverage = c.ppcCoverage
      if (stale || gapDay) {
        age = 60 - 24 * d
        last = shift(END, -3)
      }
      if (ppcLost) coverage = otherGap ? 'suppressed' : 'missing'
      if (!ppcLost && now && stale) coverage = 'partial'
    }
    if (feed === 'android' && pageLost) coverage = 'missing'
    if (feed === 'bi' && pending) coverage = 'partial'
    if (feed === 'estimate' && now) age = c.estimateAge
    if (feed === 'bi' && latest) age = -6
    if (coverage !== 'complete' && last === day) last = shift(day, -1)
    const at = iso(cut - hours(age))
    // A delayed feed may report an aged last snapshot. A complete release cannot precede its publication.
    const external = feed === 'observation' || feed === 'estimate' || feed === 'calendar'
    const source_id = feed.toUpperCase() + '-' + code[market] + '-' + s.theme
    return {
      data_kind: 'synthetic' as const,
      scenario_id: s.id,
      source_id,
      observed_at: at,
      report_date: day,
      source_version: 'v1',
      coverage_state: coverage,
      last_complete_day: last,
      market,
      product: s.product,
      brand: external ? null : s.brand,
      theme_key: s.theme,
      currency: 'EUR' as const,
      definition: definition[feed],
      lineage: feed === 'app' && now && !c.independent ? 'ppc' : feed,
      qa:
        coverage !== 'complete'
          ? ('UNKNOWN' as const)
          : now && feed === 'social'
            ? c.quality
            : ('PASS' as const),
      hours: (asOf - Date.parse(at)) / 3600000,
      provenance: 'Fixture adapter · seed ' + SEED,
    }
  }
  const all: Fact[] = []
  const put = (entry: Omit<Fact, 'id'> & Record<string, unknown>) => {
    if (Date.parse(entry.observed_at) > asOf) return
    const { hours: _, ...stable } = entry
    const id = entry.scenario_id + '-' + entry.feed + '-' + day + '-' + hash(JSON.stringify(stable))
    all.push(Object.freeze({ ...entry, id }) as Fact)
  }

  const interest = now
    ? c.search
    : surge && (story === 'A' || story === 'G')
      ? 128 + Math.round(rand() * 18)
      : story === 'A' && d < 5 && d > 0
        ? 119 - d * 3
        : story === 'B' && surge
          ? 115
          : searchBase
  const pimps = count(10000) * (now && story === 'A' ? 1.3 : 1)
  const pi = Math.round(pimps),
    pc = Math.round(pi * 0.06)
  const eligible = Math.round(pi / 0.625)
  const ppc = obs('ppc')
  const pv = (v: number): N =>
    ppc.coverage_state === 'missing' ||
    ppc.coverage_state === 'suppressed' ||
    ppc.coverage_state === 'invalid'
      ? null
      : v
  put({
    ...ppc,
    feed: 'ppc',
    impressions: pv(pi),
    estimated_eligible_impressions: pv(eligible),
    clicks: pv(pc),
    spend: pv(Math.round(pc * 1.85)),
    search_interest_index: pv(interest),
    lost_is_budget: pv(12.5),
    lost_is_rank: pv(25),
    auction_overlap: pv(18 + Math.round(rand() * 5)),
    platform_event_count: pv(Math.round(pc * 0.105)),
    attribution_label: 'Platform · 7d click',
    branded: s.family === 'brand',
  })

  const tiny = (story === 'H' || !!p.tiny) && !(now && c.sample)
  const baseImps = story === 'C' ? 100000 : story === 'G' ? 80000 : tiny ? 300 : 50000
  const baseRate = story === 'C' ? 0.016 : story === 'C2' ? 0.01 : tiny ? 0.02 : 0.014
  let si = count(baseImps),
    reach = Math.round(si / (match ? 2 : 1.9 + rand() * 0.21)),
    sc = Math.round(si * baseRate * (match ? 1 : 0.98 + rand() * 0.04))
  if (surge && story === 'G') {
    si = Math.round(si * (1.26 + rand() * 0.3))
    reach = Math.round(si / 2)
    sc = Math.round(si * baseRate)
  }
  if (surge && story === 'C') {
    reach = Math.round(si / (2.65 + rand() * 0.45))
    sc = Math.round(si * (0.009 + rand() * 0.002))
  }
  if (now) {
    si = c.socialImpressions
    reach = c.reach
    sc = c.clicks
    if (story === 'G') reach = Math.round(si / 2)
    if (story === 'H' && c.sample) {
      si = 50000
      reach = 25000
      sc = 700
    }
    if (story === 'A') reach = 28000
  }
  put({
    ...obs('social'),
    feed: 'social',
    impressions: si,
    reach,
    link_clicks: sc,
    spend: Math.round(si * 0.035),
    platform_event_count: Math.round(sc * 0.13),
    attribution_label: 'Platform · 7d click / 1d view',
    creative_group: 'Group ' + s.id,
    creative_format: s.product === 'Sports' ? 'Static · landscape' : 'Static · square',
    frequency_grain: 'Creative group × local day',
    policy: now ? c.policy : 'PASS',
    event_id: knownEvent ? event_id : null,
  })

  let vis = count(tiny ? 20 : 1000)
  const storeRate = story === 'B' ? 0.32 : tiny ? 0.15 : p.storeRate
  let dl = Math.round(vis * storeRate * (match ? 1 : 0.982 + 0.036 * rand()))
  if (surge) {
    if (story === 'A' || story === 'B') {
      vis = Math.round(1180 + rand() * 190)
      dl = Math.round(vis * (story === 'A' ? 0.3 : 0.221 + rand() * 0.045))
    }
    if (story === 'H') {
      vis = 25 + Math.round(rand() * 5)
      dl = 6
    }
  }
  if (story === 'B' && d > 0 && !match && !surge)
    dl = Math.round(vis * (d < 5 ? 0.221 + 0.016 * d : 0.284 + rand() * 0.054))
  if (story === 'A' && d > 0 && d < 4) {
    vis = Math.round(1160 - d * 28 + rand() * 18)
    dl = Math.round(vis * 0.3)
  }
  if (now) {
    vis = c.visitors
    dl = c.downloads
  }
  const release = (story === 'B' || story === 'F2' || !!p.release) && now
  for (const feed of ['app', 'android'] as const) {
    const ios = feed === 'app',
      missing = !ios && pageLost
    const v = ios ? vis : count(850),
      downloads = ios ? dl : Math.round(v * 0.29)
    put({
      ...obs(feed),
      feed,
      os: ios ? 'iOS' : 'Android',
      page: 'Page ' + s.id,
      eligible_visitors: missing ? null : v,
      first_time_downloads: missing ? null : downloads,
      own_unique_impressions: missing ? null : v * 3,
      release_version: missing ? 'Unknown' : release && ios ? 'v2' : 'v1',
      page_quality: missing ? 'Unknown' : release && ios ? 'Unverified' : 'Verified',
      denominator_label: 'Eligible unique page visitors',
    })
  }
  const baseEvents = story === 'G' ? 80 : story === 'C2' ? 60 : story === 'H2' ? 84 : p.events
  const events = now ? c.events : count(baseEvents)
  const aligned = now
    ? knobs.events !== undefined && knobs.aligned === undefined && !separateCounts.includes(story)
      ? events
      : c.aligned
    : surge && story === 'E'
      ? Math.round(events * (0.76 + rand() * 0.075))
      : story === 'E' && !match && d > 0 && d < 14
        ? events - Math.round(rand() * 6 + (d <= 3 ? 9 : 1))
        : events
  const b = obs('bi')
  const mature = !pending && (!now || c.mature)
  put({
    ...b,
    feed: 'bi',
    reconciled_spend: pending ? null : now && c.spend !== undefined ? c.spend : count(p.spend),
    canonical_count: pending ? null : events,
    aligned_count: pending ? null : aligned,
    eligible_visits: pending ? null : story === 'C2' ? (now ? 400 : count(300)) : count(p.visits),
    attribution_model: 'Verified last touch',
    window_days: 7,
    cohort: 'Mature · D+7',
    channel: story === 'C2' ? 'Group ' + s.id : 'Scope total',
    mapping: now ? c.mapping : 'PASS',
    mature,
    maturity_date: mature ? day : null,
  })

  const mid = now ? c.estimateMid : surge && story === 'D' ? 2800 + Math.round(rand() * 330) : count(2000)
  const width = now && story === 'D' ? 400 : 200
  put({
    ...obs('estimate'),
    feed: 'estimate',
    low: mid - width,
    high: mid + width,
    os: 'iOS',
    rank: mid > 2600 ? 3 : 6,
    method: 'Fictional panel · modeled interval',
    competitor: 'Vela ' + s.id,
    licensed: !now || c.licensed,
    estimated: true,
  })
  const state = knownEvent
    ? now
      ? c.calendar
      : 'Confirmed'
    : s.id === 'B'
      ? 'TBD'
      : s.id === 'D'
        ? 'Planned'
        : 'Cancelled'
  const offset: Partial<Record<Case, number>> = {
    A: 35,
    C: 42,
    D: 52,
    E: 32,
    F: 11,
    F2: 11,
    G: 59,
    H: 64,
    H2: 64,
    I: 73,
  }
  const start = state === 'TBD' ? null : iso(readTime(day, market, 8) + hours(offset[s.id] ?? 35))
  const label =
    s.id === 'A'
      ? 'Solstice Cup'
      : s.id === 'F' || s.id === 'F2'
        ? 'Ridge Series'
        : s.id === 'B'
          ? 'Harbour Invitational'
          : s.id === 'ES2'
            ? 'Tidewater Cup'
            : s.id === 'DE2'
              ? 'Alpine Series'
              : 'Orbit Showcase ' + s.id
  put({
    ...obs('calendar'),
    feed: 'calendar',
    event_id,
    state,
    start_utc: start,
    local_start: start ? localDateTime(start, market) : null,
    timezone: zones[market],
    label,
  })
  put({
    ...obs('observation'),
    feed: 'observation',
    event_id: knownEvent || s.id === 'B' ? event_id : null,
    actor: 'Vela ' + s.id,
    category: s.product,
    observed_index: (now || surge) && story === 'D' ? 125 : searchBase,
    reliability: 'Directional',
    summary: knownEvent
      ? 'The calendar and theme appear in the same fictional event registry. Check local start and taxonomy.'
      : s.id === 'B'
        ? 'The release log and page eligibility need separate checks. No confirmed fixture time.'
        : 'Panel records count visible placements, not spend or outcomes. Coverage may change.',
    method: 'Synthetic visibility survey',
    public_page: true,
  })
  return all
}

const qualityDefinition =
  'Quality-completed ÷ mature eligible acquired cohort. An approved onboarding check, available at D+7.'
// The quality cohort has its own generator and seed, so the eight source feeds are untouched by it.
function qualityRow(s: Scope, day: string, normal: boolean, knobs: Knobs, clock: number): QualityRow {
  const d = weeksAgo(day),
    match = d % 7 === 0,
    enabled = !normal && s.id !== 'I',
    now = (enabled || (s.id === 'I' && Object.keys(knobs).length > 0)) && d === 0
  const rand = rng(s.id + ':quality:' + day)
  const p = profile(s.id)
  const c = controls(enabled ? s.id : 'I', knobs)
  const wobble = match ? 1 : 1 + (rand() - 0.5) * 0.06
  const eligible = now && c.qualityBase !== undefined ? c.qualityBase : Math.round(p.events * wobble)
  const completed =
    now && c.qualityDone !== undefined
      ? c.qualityDone
      : Math.round(eligible * p.quality * (match ? 1 : 1 + (rand() - 0.5) * 0.04))
  const mature = !(now && c.qualityMature === false)
  const observed_at = iso(readTime(day, s.market) - hours(3))
  const stable = {
    scenario_id: s.id,
    data_kind: 'synthetic' as const,
    source_id: 'QUALITY-' + code[s.market] + '-' + s.theme,
    report_date: day,
    cohort_date: shift(day, -7),
    observed_at,
    eligible: mature ? eligible : null,
    completed: mature ? Math.min(completed, eligible) : null,
    mature,
    qa: 'PASS' as const,
    definition: qualityDefinition,
    lineage: 'quality' as const,
  }
  void clock
  return Object.freeze({ ...stable, id: s.id + '-quality-' + day + '-' + hash(JSON.stringify(stable)) })
}

export function constraints(r: Fact) {
  const reasons: string[] = []
  const check = (a: N, b: N, name: string) => {
    if (a != null && b != null && a > b) reasons.push(name)
  }
  if (r.coverage_state === 'complete' && Object.values(r).some((v) => v === undefined))
    reasons.push('Undefined value')
  if (r.coverage_state === 'complete' && r.last_complete_day !== r.report_date)
    reasons.push('No complete local day')
  if (r.feed === 'ppc') {
    check(r.clicks, r.impressions, 'Clicks exceed impressions')
    check(r.impressions, r.estimated_eligible_impressions, 'More deliveries than eligible impressions')
  }
  if (r.feed === 'social') {
    check(r.link_clicks, r.impressions, 'Clicks exceed impressions')
    check(r.reach, r.impressions, 'Reach exceeds impressions')
  }
  if (r.feed === 'app' || r.feed === 'android') {
    check(r.first_time_downloads, r.eligible_visitors, 'Downloads exceed eligible page visitors')
    check(r.eligible_visitors, r.own_unique_impressions, 'Visitors exceed eligible exposures')
    if ((r.feed === 'app') !== (r.os === 'iOS')) reasons.push('OS and feed do not match')
  }
  if (r.feed === 'bi') {
    check(r.canonical_count, r.eligible_visits, 'Events exceed eligible landing visits')
    if (r.mature && (!r.maturity_date || r.maturity_date > r.report_date))
      reasons.push('Future or missing maturity date')
  }
  if (r.feed === 'estimate') check(r.low, r.high, 'Reversed estimate bounds')
  if (
    r.coverage_state === 'complete' &&
    Object.entries(r).some(
      ([key, v]) =>
        v === null && !['brand', 'event_id', 'start_utc', 'local_start', 'maturity_date'].includes(key),
    )
  )
    reasons.push('Missing required amount on complete row')
  return reasons
}
export function validateFact(raw: unknown, seen = new Set<string>()) {
  const parsed = factSchema.safeParse(raw)
  if (!parsed.success)
    return { row: null, reasons: parsed.error.issues.map((i) => i.path.join('.') + ': ' + i.message) }
  const row = parsed.data
  const grain = [row.feed, row.market, row.product, row.brand, row.theme_key, row.report_date].join('|')
  const reasons = constraints(row)
  if (seen.has(row.id) || seen.has(grain)) reasons.push('Duplicate ID or grain')
  seen.add(row.id)
  seen.add(grain)
  return { row, reasons }
}
export function asPublished(rows: Fact[], at: number) {
  const byKey = new Map<string, Fact>()
  for (const r of rows) {
    const k = r.source_id + '|' + r.report_date,
      t = Date.parse(r.observed_at)
    if (t > at) continue
    if (!byKey.has(k) || Date.parse(byKey.get(k)!.observed_at) < t) byKey.set(k, r)
  }
  return Array.from(byKey.values())
}
function bundle(
  s: Scope,
  day: string,
  normal: boolean,
  tweaks: Knobs,
  clock: number,
  issues: LogIssue[],
  superseded: Fact[],
): Bundle {
  let batch = facts(s, day, normal, tweaks, clock)
  if (s.id === 'H2' && day === END && clock >= 14 && !normal) {
    const partial = facts(s, day, false, tweaks, 8).find((r) => r.feed === 'bi')!
    superseded.push(partial)
    batch = [partial, ...batch]
  }
  const rows = asPublished(batch, readTime(day, s.market, clock)),
    seen = new Set<string>()
  const grouped: Partial<Record<Feed, Fact>> = {}
  for (const raw of rows) {
    const { row, reasons } = validateFact(raw, seen)
    // There is no external importer. Unparseable fixture values fail closed; valid-shaped bad rows are quarantined.
    const problem = reasons.join('; ')
    if (!row) throw new Error('Invalid fixture: ' + problem)
    const value = problem ? { ...row, coverage_state: 'invalid' as const, qa: 'FAIL' as const } : raw
    const note = problem || reasonFor(value)
    if (note) issues.push({ scope: s.id, report_date: day, id: raw.id, problem: note, severity: 'Blocked' })
    if (raw.feed === 'app' && raw.page_quality === 'Unverified')
      issues.push({
        scope: s.id,
        report_date: day,
        id: raw.id,
        problem: 'Release effect not verified',
        severity: 'Notice',
      })
    grouped[value.feed] = Object.freeze(value)
  }
  if (!feeds.every((k) => grouped[k]))
    throw new Error('Adapter omitted a feed instead of publishing a missing row')
  return Object.freeze(grouped) as Bundle
}
const historyCache = new Map<string, History>()
function history(s: Scope, cfg: Settings, normal: boolean) {
  const seedKey = s.id + (normal ? 'normal' : 'meeting')
  let seed = historyCache.get(seedKey)
  if (!seed) {
    seed = { scope: s, days: {}, issues: [], superseded: [], quality: {} }
    for (const day of days) {
      seed.days[day] = bundle(s, day, normal, {}, 8, seed.issues, seed.superseded)
      seed.quality[day] = qualityRow(s, day, normal, {}, 8)
    }
    historyCache.set(seedKey, seed)
  }
  const day = cfg.filters.day
  const result: History = {
    ...seed,
    days: { ...seed.days },
    issues: seed.issues.filter((i) => i.report_date <= day),
    superseded: [],
    quality: { ...seed.quality },
  }
  for (const d of days)
    if (d > day) {
      delete result.days[d]
      delete result.quality[d]
    }
  const tweak = (normal && cfg.mode !== 'I') || day !== END ? {} : (cfg.tweaks[s.id] ?? {})
  // A volume counterfactual requires its own adequately sized references, not just a bigger current row.
  if (s.id === 'H' && tweak.sample) {
    for (const n of [7, 14, 21, 28]) {
      const date = shift(day, -n)
      result.days[date] = bundle(s, date, true, {}, 8, result.issues, result.superseded)
    }
  }
  if (Object.keys(tweak).length || cfg.clock !== 8) {
    result.issues = result.issues.filter((i) => i.report_date !== day)
    result.days[day] = bundle(s, day, normal, tweak, cfg.clock, result.issues, result.superseded)
    result.quality[day] = qualityRow(s, day, normal, tweak, cfg.clock)
  }
  return result
}
export function getSnapshot(input: Settings): Snapshot {
  const cfg = settingsSchema.parse(input)
  const normal = cfg.mode === 'baseline' || cfg.mode === 'I' || cfg.mode === 'brief_baseline'
  const selected =
    cfg.mode === 'meeting' || cfg.mode === 'baseline'
      ? scopes.slice(0, 9)
      : cfg.mode === 'brief' || cfg.mode === 'brief_baseline'
        ? scopes.filter((s) => s.pack === 'brief')
        : scopes.filter((s) => s.id === cfg.mode)
  const histories = selected.map((s) => history(s, cfg, normal))
  const day = cfg.filters.day
  const id =
    'SYN-' +
    SEED +
    '-' +
    day +
    '-' +
    hash(cfg.mode + cfg.clock + histories.flatMap((h) => feeds.map((k) => h.days[day][k].id)).join('|'))
  return { histories, mode: cfg.mode, day, asOf: cfg.clock, seed: SEED, id }
}
export const mockAdapter = {
  label: 'Local seed 2701',
  version: VERSION,
  first: START,
  last: END,
  getSnapshot,
}
