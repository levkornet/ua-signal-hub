import {
  available,
  belongs,
  code,
  feedOwner,
  hash,
  iso,
  number,
  readTime,
  reasonFor,
  scopeRoles,
  shift,
  signed,
  sourceName,
} from './domain'
import {
  badMapping,
  compare,
  type Comparison,
  display,
  gap,
  type Metric,
  metrics,
  movement,
  sameCut,
} from './metrics'
import { type Definition, rankScore, rules } from './rules'
import {
  type Action,
  type Bundle,
  defaults,
  type Fact,
  type Feed,
  feeds,
  type Filters,
  type History,
  type N,
  type Role,
  type RuleID,
  type Scope,
  type Snapshot,
  VERSION,
  type Weight,
} from './schema'

export interface Signal extends Definition {
  id: string
  rule: RuleID
  source_id: string
  source_version: string
  data_kind: 'synthetic'
  coverage_state: Fact['coverage_state']
  observed_at: string
  report_date: string
  scope: Scope
  as_of: string
  evidence_ids: string[]
  baseline_ids: string[]
  priority: number | null
  components: { severity: Weight; evidenceStrength: Weight; urgency: Weight; readiness: Weight }
  expires: string
  proof: string
  blockedBy: string[]
  suppressed: string[]
  age: number
  signature: string
  comparisons: Partial<Record<Metric, Comparison>>
  hero: string
  heroLabel: string
}
type Triggered = Partial<Definition> & { proof?: string; blockedBy?: string[]; suppressed?: string[] }
const gte = (x: N, n: number) => x !== null && x >= n
const lte = (x: N, n: number) => x !== null && x <= n
const unique = <T>(a: T[]) => [...new Set(a)]
const suppressions: Record<Feed, RuleID[]> = {
  ppc: ['R01', 'R07'],
  app: ['R01', 'R02', 'R04'],
  android: ['R01'],
  estimate: ['R04'],
  observation: ['R04'],
  social: ['R01', 'R03', 'R07', 'R10'],
  bi: ['R07', 'R10'],
  calendar: ['R01'],
}
export function factsForSignal(s: Signal, h: History) {
  const ids = new Set([...s.evidence_ids, ...s.baseline_ids])
  return Object.values(h.days)
    .flatMap((b) => Object.values(b))
    .filter((r) => ids.has(r.id))
}
export function scopedHistories(snapshot: Snapshot, f: Filters) {
  return snapshot.histories.filter(
    (h) => belongs(h.scope, f) && (f.role === 'All' || scopeRoles(h.scope).includes(f.role)),
  )
}
export function byRole(s: Pick<Signal, 'lead' | 'support'>, role: Filters['role']) {
  return role === 'All' || s.lead === role || s.support.includes(role)
}
export function evidenceText(r: RuleID, c: (k: Metric) => Comparison, b: Bundle) {
  const v = (k: Metric) => display(k, c(k).now),
    base = (k: Metric) => display(k, c(k).ref),
    move = (k: Metric) => movement(c(k))
  switch (r) {
    case 'R01':
      return (
        'Search interest rose from ' +
        base('interest') +
        ' to ' +
        v('interest') +
        '. Store visitors rose ' +
        number(c('visitors').relative, 1) +
        '%.'
      )
    case 'R02':
      return (
        'Conversion fell from ' +
        base('conversion') +
        ' to ' +
        v('conversion') +
        ' despite ' +
        number(c('visitors').relative, 1) +
        '% more visitors.'
      )
    case 'R03':
      return (
        'Frequency rose from ' +
        base('frequency') +
        ' to ' +
        v('frequency') +
        '. CTR fell from ' +
        base('ctr') +
        ' to ' +
        v('ctr') +
        '.'
      )
    case 'R04':
      return (
        'The modeled range is ' +
        number(b.estimate.low) +
        '–' +
        number(b.estimate.high) +
        '. Own visitors moved ' +
        move('visitors') +
        '.'
      )
    case 'R05':
      return v('aligned') + ' events in the matched feed vs ' + v('canonical') + ' in BI. CPQE is withheld.'
    case 'R06':
      return 'The search feed is ' + v('age') + ' old. Current search metrics are unavailable.'
    case 'R07':
      return (
        'Exposure ' +
        move('exposure') +
        ', branded search ' +
        move('interest') +
        ', mature outcomes ' +
        move('canonical') +
        '.'
      )
    case 'R08':
      return (
        'Downloads moved from ' +
        base('downloads') +
        ' to ' +
        v('downloads') +
        ' on only ' +
        v('visitors') +
        ' eligible visitors.'
      )
    case 'R10':
      return (
        'CTR ' +
        signed(c('ctr').relative) +
        ' relative, while landing quality fell from ' +
        base('quality') +
        ' to ' +
        v('quality') +
        '.'
      )
    default:
      return 'No qualifying change.'
  }
}
function headline(r: RuleID, k: Metric, c: Comparison) {
  if (k === 'age' || k === 'gap') return [display(k, c.now), metrics[k].label]
  if ((k === 'ctr' && r === 'R03') || r === 'R10') return [signed(c.relative), 'CTR vs baseline']
  if (k === 'conversion') return [movement(c), 'Page conversion']
  return [movement(c), metrics[k].label]
}
export function evaluate(h: History, day: string, clock = 8): Signal[] {
  const b = h.days[day]
  if (!b) return []
  const s = h.scope,
    cache: Partial<Record<Metric, Comparison>> = {}
  const get = (k: Metric) => cache[k] ?? (cache[k] = compare(h, day, k))
  const d = (k: Metric) => get(k).relative,
    points = (k: Metric) => get(k).points
  const valid = (...ks: Metric[]) => ks.every((k) => get(k).valid)
  const results: Signal[] = []
  function add(rule: RuleID, override: Triggered = {}) {
    const def = rules[rule]
    const config = { ...def, ...override }
    const fields = config.fields,
      main = get(fields[0])
    const confidence = config.confidence
    const components = {
      severity: config.severity,
      evidenceStrength: (confidence === 'HIGH' ? 1 : confidence === 'MEDIUM' ? 0.5 : 0) as Weight,
      urgency: config.urgency,
      readiness: config.readiness,
    }
    const priority =
      config.queue === 'Review' && confidence !== 'BLOCKED'
        ? rankScore(
            components.severity,
            components.evidenceStrength,
            components.urgency,
            components.readiness,
          )
        : null
    const proof = override.proof ?? evidenceText(rule, get, b)
    const relevant = unique([...config.needs, ...fields.map((k) => metrics[k].feed)])
    const evidence_ids = relevant.map((f) => b[f].id)
    const baseline_ids = unique(fields.flatMap((k) => get(k).ids))
    const age = Math.max(...config.needs.map((k) => b[k].hours), 0)
    const comparisons = Object.fromEntries(fields.map((k) => [k, get(k)]))
    const [hero, heroLabel] = headline(rule, fields[0], main)
    const id = [rule, code[s.market], s.brand, s.product, s.theme, day].join(':')
    const support = unique(
      config.support.map((r) => (r === 'Gaming' || r === 'Sports' ? s.product : r)),
    ).filter((r) => r !== config.lead)
    const signature = hash(
      JSON.stringify([
        rule,
        fields.map((k) => [get(k).now, get(k).ref]),
        config.blockedBy,
        config.confidence,
        config.needs.map((k) => [b[k].qa, b[k].coverage_state, b[k].lineage, b[k].source_version]),
      ]),
    )
    results.push({
      ...config,
      id,
      rule,
      source_id: 'rules-' + rule,
      source_version: VERSION,
      data_kind: 'synthetic',
      observed_at: iso(readTime(day, s.market, clock)),
      coverage_state:
        config.needs.map((f) => b[f].coverage_state).find((t) => t !== 'complete') ?? 'complete',
      report_date: day,
      as_of: iso(readTime(day, s.market, clock)),
      scope: s,
      evidence_ids,
      baseline_ids,
      priority,
      components,
      expires: shift(day, 3),
      signature,
      age,
      support,
      proof,
      hero,
      heroLabel,
      comparisons,
      blockedBy: override.blockedBy ?? [],
      suppressed: override.suppressed ?? [],
    })
  }
  const demand = gte(d('interest'), 25) && gte(d('visitors'), 15)
  const store = gte(d('visitors'), 15) && lte(points('conversion'), -5)
  const fatigue = gte(d('frequency'), 25) && lte(d('ctr'), -20)
  const market = gte(d('midpoint'), 25) && d('visitors') !== null && d('visitors')! < 15
  const brand = b.ppc.branded && gte(d('interest'), 20) && gte(d('exposure'), 20)
  const funnel = gte(d('ctr'), 25) && b.bi.channel === b.social.creative_group
  const conflict = gte(d('interest'), 25) && lte(d('visitors'), -15)
  const calendarNeeded = s.family === 'event'
  const missing = feeds
    .filter((f) => f !== 'calendar' || calendarNeeded)
    .filter(
      (f) =>
        b[f].coverage_state !== 'complete' ||
        b[f].hours > (f === 'estimate' ? 72 : 36) ||
        (f === 'estimate' && !b.estimate.licensed),
    )
  if (brand || funnel || b.bi.coverage_state !== 'complete' || !b.bi.mature) {
    if (!b.bi.mature && !missing.includes('bi')) missing.push('bi')
  }
  const noEvent = calendarNeeded && (!b.calendar.start_utc || b.calendar.state !== 'Confirmed')
  if (noEvent && !missing.includes('calendar')) missing.push('calendar')
  const deny = new Set<RuleID>()
  const addDeny = (r: RuleID[]) => r.forEach((k) => deny.add(k))
  if (missing.length || (conflict && calendarNeeded)) {
    const primary: Feed = missing[0] ?? 'app'
    const issues = missing.map(
      (f) =>
        sourceName[f] +
        ': ' +
        (f === 'calendar' && noEvent ? 'kickoff ' + b.calendar.state : reasonFor(b[f]) || 'unknown evidence'),
    )
    if (conflict)
      issues.push(
        'Conflicting evidence: search ' +
          signed(d('interest')) +
          ' vs iOS visitors ' +
          signed(d('visitors')) +
          '. No extrapolation across OS.',
      )
    if (!missing.length) issues.push('No independent corroboration')
    const blocked = unique([
      ...missing.flatMap((f) => suppressions[f]),
      ...(conflict ? ['R01' as const] : []),
    ])
    addDeny(blocked)
    const fields: Record<Feed, Metric[]> = {
      ppc: ['age', 'interest', 'visitors', 'conversion', 'ctr'],
      bi: ['canonical', 'aligned', 'cpqe', 'visits'],
      app: ['visitors', 'interest', 'conversion'],
      social: ['exposure', 'ctr', 'interest'],
      android: ['androidVisitors', 'visitors', 'interest'],
      calendar: ['interest', 'visitors'],
      observation: ['observation', 'midpoint'],
      estimate: ['midpoint', 'observation', 'visitors'],
    }
    const route = feedOwner(primary, s)
    add('R06', {
      lead: route,
      needs: unique([...missing, primary]),
      support: unique([s.product, 'Measurement', 'PPC', 'ASO'] as Role[]),
      title: conflict
        ? 'Conflicting discovery signals'
        : noEvent
          ? 'Calendar needs review'
          : primary === 'bi'
            ? 'Incomplete cohort'
            : primary === 'ppc' && b.ppc.hours > 36
              ? 'Stale search feed'
              : sourceName[primary] + ' on hold',
      fields: conflict ? ['interest', 'visitors', 'androidVisitors', 'conversion'] : fields[primary],
      blockedBy: issues,
      suppressed: blocked,
      proof: conflict
        ? 'Search ' +
          signed(d('interest')) +
          ', iOS visitors ' +
          signed(d('visitors')) +
          '. Android ' +
          (available(b.android) ? 'available.' : 'unknown.')
        : primary === 'ppc' && b.ppc.hours > 36
          ? evidenceText('R06', get, b)
          : issues[0] + '. Dependent comparisons are held.',
      ...(conflict
        ? {
            hypothesis: 'The sources disagree. A search rise does not establish shared demand.',
            alternative: 'The iOS release or incomplete Android coverage may explain the difference.',
            next: 'Check release timing, Android coverage and measurement. Do not extrapolate between operating systems.',
          }
        : noEvent
          ? {
              hypothesis: 'The fixture is not confirmed with a usable local time.',
              next: 'Check fixture status and timezone with the calendar owner before assessing readiness.',
            }
          : {}),
    })
  }
  const mismatch = feeds.filter(
    (f) =>
      !missing.includes(f) &&
      (b[f].qa !== 'PASS' ||
        b[f].report_date !== day ||
        b[f].market !== s.market ||
        b[f].product !== s.product ||
        b[f].theme_key !== s.theme ||
        (b[f].brand !== null && b[f].brand !== s.brand) ||
        !b[f].definition ||
        b[f].definition === 'Unknown'),
  )
  const governed = b.social.policy !== 'PASS' || b.social.qa !== 'PASS'
  const mapFail = !missing.includes('bi') && badMapping(b.bi)
  const nonIndependent = demand && b.ppc.lineage === b.app.lineage
  if (mapFail || mismatch.length || governed || nonIndependent) {
    const affected = unique([
      ...mismatch,
      ...(governed ? ['social' as const] : []),
      ...(mapFail ? ['bi' as const] : []),
      ...(nonIndependent ? ['app' as const, 'ppc' as const] : []),
    ])
    const reasons = mismatch.map(
      (f) =>
        sourceName[f] +
        ': ' +
        (b[f].qa !== 'PASS' ? 'QA ' + b[f].qa : 'incompatible scope, day or definition'),
    )
    if (mapFail) {
      if (b.bi.mapping !== 'PASS') reasons.push('Event mapping: ' + b.bi.mapping)
      if (!b.bi.canonical_count) reasons.push('Zero canonical count: percentage not defined')
      else if (gap(b.bi))
        reasons.push(number(gap(b.bi)) + ' events apart (' + display('gap', get('gap').now) + ')')
      if (b.bi.attribution_model !== 'Verified last touch' || b.bi.window_days !== 7)
        reasons.push('Attribution model or maturity window mismatch')
    }
    if (b.social.policy !== 'PASS') reasons.push('Policy review: ' + b.social.policy)
    if (nonIndependent) reasons.push('Store discovery is derived from the PPC feed, not independent evidence')
    const blocked = governed
      ? (['R01', 'R02', 'R03', 'R04', 'R07', 'R10'] as RuleID[])
      : unique(affected.flatMap((f) => suppressions[f]))
    addDeny(blocked)
    add('R05', {
      needs: affected,
      blockedBy: reasons,
      suppressed: [...blocked, ...(mapFail ? ['CPQE'] : [])],
      lead: governed ? s.product : 'Measurement',
      support: unique([
        s.product,
        'Measurement',
        'PPC',
        ...(nonIndependent ? ['ASO' as const] : []),
      ] as Role[]),
      ...(mapFail
        ? {}
        : {
            title: governed
              ? 'Governance review required'
              : nonIndependent
                ? 'Evidence shares one source'
                : 'Scope mismatch',
            fields: ['interest', 'visitors', 'ctr', 'exposure'],
            proof: reasons.join('. ') + '.',
            hypothesis:
              'A mandatory evidence or approval check failed. No opportunity can be inferred from these data.',
            next: 'Verify the affected scope and obtain a documented review from the responsible owner.',
            change: 'Rerun only after a passing QA review and independently aligned definitions.',
            alternative:
              'An incomplete review or shared source can make separate observations look stronger than they are.',
          }),
    })
  }
  const weak: Metric[] = []
  function allow(rule: RuleID, condition: boolean, test: Metric[]) {
    if (!condition || deny.has(rule)) return false
    const invalid = test.filter((k) => !valid(k))
    if (invalid.length) weak.push(...invalid)
    return !invalid.length
  }
  if (allow('R01', demand && sameCut(b.ppc, b.app) && !conflict, ['interest', 'visitors', 'ctr'])) {
    const contradiction = store || lte(points('conversion'), -5)
    if (!contradiction)
      add('R01', {
        urgency: calendarNeeded ? 1 : 0.5,
        support: [s.product, 'ASO'],
        needs: calendarNeeded ? ['ppc', 'social', 'app', 'calendar'] : ['ppc', 'social', 'app'],
        ...(calendarNeeded
          ? {}
          : {
              hypothesis:
                'Independent search and store discovery rose in the same theme. Intent is not verified.',
              next: 'Check the theme mapping, source coverage and mix with the store team.',
            }),
      })
  }
  if (allow('R02', store, ['visitors', 'conversion']))
    add('R02', { support: ['PPC', s.product], suppressed: demand ? ['R01: falling page conversion'] : [] })
  if (allow('R03', fatigue, ['ctr', 'frequency'])) add('R03', { lead: s.product })
  if (allow('R04', market, ['midpoint', 'visitors'])) {
    const supports =
      gte(d('observation'), 10) && b.estimate.lineage !== b.observation.lineage && get('observation').valid
    add(
      'R04',
      supports
        ? {}
        : {
            confidence: 'LOW',
            queue: 'Watch',
            status: 'WATCH',
            confidenceNote: 'The estimate lacks independent directional support.',
          },
    )
  }
  if (
    allow('R07', brand && sameCut(b.ppc, b.social) && sameCut(b.bi, b.social), [
      'interest',
      'exposure',
      'canonical',
    ]) &&
    d('canonical') !== null &&
    Math.abs(d('canonical')!) <= 5
  ) {
    add('R07', { support: [s.product, 'PPC'] })
  }
  if (allow('R10', funnel && sameCut(b.bi, b.social), ['ctr', 'quality']) && lte(points('quality'), -5))
    add('R10', { lead: s.product })
  const small =
    (gte(d('downloads'), 25) || gte(d('visitors'), 15)) && !get('visitors').valid && !missing.includes('app')
  if ((weak.length || small) && !governed && mismatch.length === 0) {
    const primary = small ? 'downloads' : weak[0]
    const feed = metrics[primary].feed
    add(
      'R08',
      small
        ? {}
        : {
            lead: feedOwner(feed, s),
            fields: unique([...weak, 'exposure', 'visitors', 'canonical'] as Metric[]),
            needs: [feed],
            proof:
              metrics[primary].label +
              ': only ' +
              get(primary).sample +
              ' eligible reference days or an insufficient current sample.',
          },
    )
  }
  return results
}

export function order(a: Signal, b: Signal) {
  const group = { Review: 0, Integrity: 1, Watch: 2 }
  return (
    group[a.queue] - group[b.queue] ||
    (a.queue === 'Integrity'
      ? b.severity - a.severity || b.observed_at.localeCompare(a.observed_at)
      : (b.priority ?? 0) - (a.priority ?? 0)) ||
    a.age - b.age ||
    a.id.localeCompare(b.id)
  )
}
export function consolidate(input: Signal[], previous: Signal[] = []) {
  const index = new Map<string, Signal>()
  for (const s of input) {
    const old = index.get(s.id)
    if (old) {
      const best = order(old, s) <= 0 ? old : s
      index.set(s.id, {
        ...best,
        evidence_ids: unique([...old.evidence_ids, ...s.evidence_ids]),
        baseline_ids: unique([...old.baseline_ids, ...s.baseline_ids]),
      })
    } else index.set(s.id, s)
  }
  return [...index.values()]
    .filter(
      (s) =>
        s.queue === 'Integrity' ||
        !previous.some(
          (p) =>
            p.rule === s.rule &&
            p.scope.id === s.scope.id &&
            p.report_date >= shift(s.report_date, -2) &&
            p.report_date < s.report_date &&
            p.severity >= s.severity &&
            p.signature === s.signature,
        ),
    )
    .sort(order)
}
const memo = new WeakMap<Bundle, { h: History; signals: Signal[] }>()
function cached(h: History, day: string, clock: number) {
  const row = h.days[day]
  if (!row) return []
  const hit = memo.get(row)
  // Cache only immutable generated bundles with identical reference objects.
  if (
    hit &&
    clock === 8 &&
    [7, 14, 21, 28].every((n) => hit.h.days[shift(day, -n)] === h.days[shift(day, -n)])
  )
    return hit.signals
  const signals = evaluate(h, day, clock)
  if (clock === 8 && Object.isFrozen(row)) memo.set(row, { h, signals })
  return signals
}
export function calculateSignals(
  snapshot: Snapshot,
  asOf = snapshot.asOf,
  filters: Filters = { ...defaults, day: snapshot.day },
  config = { cooldown: true },
) {
  const hs = scopedHistories(snapshot, filters)
  const d = filters.day
  if (d > snapshot.day || asOf !== snapshot.asOf)
    throw new Error('Choose a matching source snapshot before changing the read clock.')
  const raw = hs.flatMap((h) => cached(h, d, d === snapshot.day ? asOf : 8))
  const prior = config.cooldown ? [1, 2].flatMap((n) => hs.flatMap((h) => cached(h, shift(d, -n), 8))) : []
  return consolidate(raw, prior).filter((sig) => byRole(sig, filters.role))
}
export function activity(snapshot: Snapshot, f: Filters, span = 28) {
  const hs = scopedHistories(snapshot, f)
  return Array.from({ length: span }, (_, i) => shift(f.day, i - span + 1))
    .filter((d) => hs.some((h) => h.days[d]))
    .map((day) => {
      const signals = calculateSignals(snapshot, snapshot.asOf, { ...f, day })
      const enough = hs.some((h) => !!h.days[shift(day, -21)])
      const count = (q: Signal['queue']) => signals.filter((s) => s.queue === q).length
      return {
        day,
        review: enough ? count('Review') : null,
        hold: count('Integrity'),
        watch: enough ? count('Watch') : null,
        signals,
      }
    })
}
export function priorities(signals: Signal[], actions: Action[]) {
  const open = signals.filter(
    (s) =>
      !actions.some(
        (a) =>
          a.signal_id === s.id &&
          ['Rejected', 'Resolved', 'Expired'].includes(a.status) &&
          !evidenceChanged(a, s),
      ),
  )
  const top = open.filter((s) => s.queue === 'Review').slice(0, 2)
  const urgent = open
    .filter((s) => s.queue === 'Integrity')
    .sort((a, b) => a.rule.localeCompare(b.rule) || order(a, b))[0]
  return unique([...top, ...(urgent ? [urgent] : []), ...open]).slice(0, 3)
}
export function evidenceChanged(a: Action, s: Signal) {
  const last = a.history.at(-1)
  return (
    !last ||
    s.evidence_ids.length !== last.evidence_ids.length ||
    s.evidence_ids.some((id) => !last.evidence_ids.includes(id))
  )
}
// Recompute the former incident from released earlier rows only. The resolution
// uses the same logical ID, so the incident is never duplicated in the inbox.
export function supersededSignals(snapshot: Snapshot, f: Filters) {
  return scopedHistories(snapshot, f).flatMap((h) =>
    h.superseded.flatMap((r) => {
      const day = r.report_date
      if (day > f.day) return []
      const original = { ...h, days: { ...h.days, [day]: { ...h.days[day], [r.feed]: r } } }
      return evaluate(original, day, 8)
        .filter((s) => s.rule === 'R06' && s.evidence_ids.includes(r.id) && byRole(s, f.role))
        .filter((s) => !evaluate(h, day, snapshot.asOf).some((v) => v.id === s.id))
        .map((s) => ({
          ...s,
          status: 'SUPERSEDED',
          superseded_at: h.days[day][r.feed].observed_at,
          replacement_id: h.days[day][r.feed].id,
        }))
    }),
  )
}
