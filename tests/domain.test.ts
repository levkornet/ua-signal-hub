import { strict as a } from 'node:assert'
import { test } from 'node:test'
import { days, iso, localDate, readTime, shift } from '../shared/domain'
import { activity, calculateSignals, consolidate, factsForSignal, priorities } from '../shared/engine'
import { asPublished, getSnapshot, validateFact } from '../shared/fixtures'
import {
  badMapping,
  compare,
  compatible,
  cpqe,
  delta,
  divide,
  gap,
  median,
  pct,
  pp,
  rawValue,
  sameCut,
  weighted,
} from '../shared/metrics'
import { rankScore } from '../shared/rules'
import { END, initial, legacyCases, START, type Case, type History, type Knobs } from '../shared/schema'
const snap = (mode: Case, tweak: Knobs = {}, clock = 8) =>
  getSnapshot({ ...initial, mode, clock, tweaks: { [mode]: tweak } })
const run = (mode: Case, tweak: Knobs = {}, clock = 8) => calculateSignals(snap(mode, tweak, clock))
const data = (id: Case, k: Knobs = {}) => snap(id, k).histories[0]
const row = (id: Case, k: Knobs = {}) => data(id, k).days[END]
const meeting = getSnapshot(initial)
const signals = calculateSignals(meeting)
test('T01 · deterministic seed, required eight signals and distinct typed sources', () => {
  a.equal(days.length, 56)
  a.equal(days[0], START)
  a.equal(days[55], END)
  a.equal(meeting.seed, 2701)
  a.equal(meeting.id, getSnapshot(initial).id)
  const all = meeting.histories.flatMap((h) => Object.values(h.days).flatMap((b) => Object.values(b)))
  a.equal(all.length, 9 * 56 * 8)
  a.equal(new Set(all.map((r) => r.id)).size, all.length)
  a.ok(
    all.every(
      (r) => r.data_kind === 'synthetic' && r.currency === 'EUR' && r.observed_at && r.source_version,
    ),
  )
  a.deepEqual(signals, calculateSignals(getSnapshot(initial)))
})
test('T02 · missing is not zero, pp is not relative, only weighted compatible counts', () => {
  for (const bad of [0, null, NaN, undefined, -2]) a.equal(divide(3, bad), null)
  a.equal(divide(null, 10), null)
  a.equal(pct(0, 10), 0)
  a.equal(delta(15, 12), 25)
  a.equal(delta(1, 0), null)
  a.equal(pp(15, 12), 3)
  a.equal(
    weighted([
      [3, 10],
      [1, 30],
    ]),
    10,
  )
  a.equal(
    weighted([
      [3, 10],
      [null, 1],
    ]),
    null,
  )
  a.equal(rawValue(row('A'), 'paidCTR'), 6)
  a.equal(rawValue(row('A'), 'share'), 62.5)
  a.equal(rawValue(row('A'), 'ctr'), 1.4)
  a.equal(rawValue(row('A'), 'conversion'), 30)
  a.equal(rawValue(row('A'), 'cpm'), 35)
  a.equal(rawValue(row('A'), 'cpc'), 2.5)
  a.equal(rawValue(row('C'), 'frequency'), 3)
  a.equal(rawValue(row('C'), 'ctr'), 1)
  a.equal(rawValue(row('F'), 'interest'), null)
  a.equal(rawValue(row('H'), 'downloads'), 6)
  a.equal(rawValue(row('H'), 'conversion'), 24)
  a.equal(sameCut(row('A').ppc, row('G').social), false)
})
test('T02 · exact case values from counts and denominators, not platform totals', () => {
  const check = (
    id: Case,
    k: Parameters<typeof compare>[2],
    base: number,
    now: number,
    rel?: number,
    p?: number,
  ) => {
    const c = compare(data(id), END, k)
    a.equal(c.ref, base)
    a.equal(c.now, now)
    if (rel != null) a.equal(c.relative, rel)
    if (p != null) a.equal(c.points, p)
  }
  check('A', 'interest', 100, 145, 45)
  check('A', 'visitors', 1000, 1260, 26)
  check('A', 'paidImps', 10000, 13000)
  check('A', 'paidClicks', 600, 780)
  check('A', 'downloads', 300, 378)
  check('A', 'exposure', 50000, 56000)
  check('A', 'clicks', 700, 784)
  check('A', 'ctr', 1.4, 1.4, 0, 0)
  check('B', 'conversion', 32, 20, -37.5, -12)
  check('B', 'visitors', 1000, 1250, 25)
  check('C', 'frequency', 2, 3, 50)
  check('C', 'ctr', 1.6, 1, -37.5)
  check('C', 'interest', 100, 103, 3)
  check('D', 'midpoint', 2000, 3200, 60)
  check('D', 'observation', 100, 125, 25)
  a.deepEqual([row('D').estimate.low, row('D').estimate.high], [2800, 3600])
  a.equal(gap(row('E').bi), 28)
  a.equal(rawValue(row('E'), 'gap'), 28)
  a.equal(row('E').bi.reconciled_spend, 4000)
  a.equal(row('F').ppc.last_complete_day, shift(END, -3))
  a.equal(row('F').ppc.hours, 60)
  check('G', 'interest', 100, 130, 30)
  check('G', 'exposure', 80000, 112000, 40)
  check('G', 'canonical', 80, 82, 2.5)
  check('H', 'downloads', 3, 6, 100)
  check('H', 'visitors', 20, 25, 25)
  a.equal(compare(data('H'), END, 'visitors').valid, false)
  check('C2', 'ctr', 1, 1.5, 50)
  check('C2', 'quality', 20, 10, -50, -10)
  a.equal(row('C2').bi.eligible_visits, 400)
})
test('T03 · matching weekday median, insufficient and partial baselines, DST cuts', () => {
  a.equal(median([3, 5, null, 1]), 3)
  a.equal(median([null, 4, 7]), null)
  const h = structuredClone(data('A')) as History
  const dates = [7, 14, 21, 28].map((n) => shift(END, -n))
  a.deepEqual(compare(h, END, 'interest').dates, dates)
  h.days[dates[0]].ppc.coverage_state = 'partial'
  a.equal(compare(h, END, 'interest').sample, 3)
  a.equal(compare(h, END, 'interest').ref, 100)
  h.days[dates[1]].ppc.source_version = 'v2'
  a.equal(compare(h, END, 'interest').ref, null)
  h.days[END].ppc.coverage_state = 'partial'
  a.equal(compare(h, END, 'interest').now, null)
  a.equal(iso(readTime(END, 'Spain')), '2027-01-16T07:00:00.000Z')
  a.equal(iso(readTime('2027-06-01', 'Spain')), '2027-06-02T06:00:00.000Z')
  a.equal(localDate('2027-01-15T23:15:00Z', 'Spain'), shift(END, 1))
  a.equal(localDate(row('A').calendar.start_utc!, 'Spain'), shift(END, 2))
  a.equal(compatible(row('A').app, row('A').android), false)
})
test('T04 · all independent stories, no alert in normal scope or baseline', () => {
  const rules = ['R01', 'R02', 'R03', 'R04', 'R05', 'R06', 'R07', 'R08', null, 'R10', 'R06', 'R06']
  // The rule list covers the original twelve scenarios. The V3 brief pack has its own tests.
  legacyCases.forEach((id, i) =>
    a.deepEqual(
      run(id).map((s) => s.rule),
      rules[i] ? [rules[i]] : [],
      id,
    ),
  )
  a.deepEqual(
    signals.map((s) => s.scope.id),
    ['A', 'B', 'C', 'G', 'D', 'E', 'F', 'H'],
  )
  a.deepEqual(
    priorities(signals, []).map((s) => s.scope.id),
    ['A', 'B', 'E'],
  )
  a.equal(signals[0].priority, 100)
  a.equal(signals[0].confidence, 'HIGH')
  a.equal(run('D')[0].confidence, 'MEDIUM')
  a.ok(signals.filter((s) => s.queue !== 'Review').every((s) => s.priority === null))
  const baseline = getSnapshot({ ...initial, mode: 'baseline' })
  a.equal(calculateSignals(baseline).length, 0)
  a.ok(activity(baseline, initial.filters).every((r) => r.signals.length === 0))
})
test('T04 · conflict refuses shared demand; late cohort supersedes without look-ahead', () => {
  const f = run('F2')[0]
  a.ok(f.suppressed.includes('R01'))
  a.match(f.proof, /unknown/)
  a.equal(row('F2').android.eligible_visitors, null)
  const past = snap('H2', {}, 13),
    future = snap('H2', {}, 14)
  const h = future.histories[0]
  const current = h.days[END].bi
  a.equal(past.histories[0].days[END].bi.canonical_count, null)
  a.equal(past.histories[0].superseded.length, 0)
  a.equal(current.mature, true)
  a.equal(current.canonical_count, 84)
  a.equal(h.superseded.length, 1)
  a.equal(asPublished([...h.superseded, current], readTime(END, 'UK', 13))[0].id, h.superseded[0].id)
  a.equal(calculateSignals(future).length, 0)
  a.equal(calculateSignals(past)[0].id, run('H2')[0].id)
})
test('T04 · one rule per scope; unchanged repeats cool down, never integrity or changed evidence', () => {
  const s = signals[0],
    e = run('E')[0]
  a.equal(consolidate([s, s]).length, 1)
  a.equal(consolidate([s], [{ ...s, report_date: shift(END, -2) }]).length, 0)
  a.equal(consolidate([s], [{ ...s, report_date: shift(END, -1), signature: 'changed' }]).length, 1)
  a.equal(consolidate([s], [{ ...s, report_date: shift(END, -1), severity: 0.5 }]).length, 1)
  a.equal(consolidate([e], [{ ...e, report_date: shift(END, -1) }]).length, 1)
})
test('T05 · source, policy, mapping and independence gates do not average away', () => {
  for (const tweak of [
    { stale: true },
    { quality: 'UNKNOWN' },
    { policy: 'UNKNOWN' },
    { policy: 'FAIL' },
    { calendar: 'TBD' },
    { calendar: 'Cancelled' },
    { ppcCoverage: 'suppressed' },
    { independent: false },
  ] as Knobs[]) {
    const r = run('A', tweak)
    a.ok(r.every((s) => s.rule !== 'R01'))
    a.ok(r.some((s) => s.confidence === 'BLOCKED' && s.suppressed.includes('R01') && s.blockedBy.length > 0))
  }
  a.equal(run('D', { estimateAge: 72 })[0].rule, 'R04')
  a.equal(run('D', { estimateAge: 73 })[0].rule, 'R06')
  a.equal(run('D', { licensed: false })[0].rule, 'R06')
  a.equal(run('G', { mature: false })[0].rule, 'R06')
  a.equal(run('F', { stale: false }).length, 0)
  const b = row('E').bi
  a.equal(cpqe(b), null)
  a.equal(badMapping({ ...b, mapping: 'PASS', aligned_count: 85 }), false)
  a.equal(badMapping({ ...b, mapping: 'PASS', aligned_count: 84 }), true)
  a.equal(badMapping({ ...b, mapping: 'PASS', canonical_count: 0 }), true)
  a.equal(cpqe({ ...b, mapping: 'PASS', canonical_count: 19, aligned_count: 19 }), null)
  a.equal(cpqe({ ...b, mapping: 'PASS', window_days: 30, aligned_count: 100 }), null)
  a.equal(run('E', { aligned: 100 }).length, 1)
  a.equal(run('E', { aligned: 100, mapping: 'PASS' }).length, 0)
  a.equal(cpqe(row('E', { mapping: 'PASS', aligned: 100 }).bi), 40)
})
test('T06 · thresholds actually recompute; reset is deterministic', () => {
  a.equal(run('A', { search: 110 }).length, 0)
  a.equal(run('A', { search: 125 })[0].rule, 'R01')
  a.equal(run('B', { downloads: 400 }).length, 0)
  a.equal(run('C', { clicks: 2016 }).length, 0)
  a.equal(run('D', { estimateMid: 2200 }).length, 0)
  a.equal(run('G', { events: 90 }).length, 0)
  a.equal(run('H', { sample: true, visitors: 1000, downloads: 300 }).length, 0)
  a.equal(run('C2', { events: 80 }).length, 0)
  a.equal(run('A')[0].priority, 100)
})
test('T07 · role / market / product / date scope and history', () => {
  const f = { ...initial.filters, market: 'Spain', product: 'Sports', role: 'ASO' } as const
  a.deepEqual(
    calculateSignals(meeting, 8, f).map((s) => s.scope.id),
    ['A'],
  )
  a.equal(activity(meeting, f).at(-1)!.signals.length, 1)
  const earlier = getSnapshot({ ...initial, filters: { ...f, day: shift(END, -7) } })
  a.equal(earlier.histories[0].days[END], undefined)
  a.notEqual(earlier.id, meeting.id)
})
test('T08 · IDs, definitions, scoring and alternatives trace to the selected snapshot', () => {
  for (const s of signals) {
    const rows = factsForSignal(s, meeting.histories.find((h) => h.scope.id === s.scope.id)!)
    a.equal(rows.length, s.evidence_ids.length + s.baseline_ids.length)
    a.ok(rows.every((r) => r.definition && r.source_id && r.id))
    a.ok(s.alternative && s.change && s.trigger && s.next)
    const c = s.components
    if (s.priority !== null)
      a.equal(s.priority, rankScore(c.severity, c.evidenceStrength, c.urgency, c.readiness))
  }
})
test('T13 · bad schema, impossible counts and duplicate keys are rejected', () => {
  const r = row('A').ppc,
    seen = new Set<string>()
  a.equal(validateFact({ ...r, clicks: -1 }).row, null)
  a.equal(validateFact({ ...r, currency: 'USD' }).row, null)
  a.equal(validateFact({ ...r, clicks: 999999 }).reasons.length, 1)
  a.equal(validateFact(r, seen).reasons.length, 0)
  a.ok(validateFact({ ...r, id: 'different' }, seen).reasons.length > 0)
  a.ok(run('B', { downloads: 1500 })[0].queue === 'Integrity')
})
