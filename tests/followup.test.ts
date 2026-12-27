import { strict as a } from 'node:assert'
import { test } from 'node:test'
import { END, type Case } from '../shared/schema'
import {
  buildBrief,
  followUpReports,
  initial3,
  measure,
  measuredOutcomeSchema,
  qualityRate,
  ratio,
  reportsFor,
  saveRecord,
  type DecisionRecord,
  type FollowUpReport,
  type OutcomeNumbers,
} from '../shared/v3'

const d = buildBrief(initial3).decisions[0]
const base = saveRecord(
  [],
  d,
  {},
  {
    snapshotId: 'T',
    asOf: d.asOf,
    lens: 'All',
    now: '2027-01-16T08:00:00.000Z',
  },
)[0]
/** A saved record for a scope on the 15 Jan report with the report-day numbers of the scenario table. */
const rec = (scopeId: Case, atSave: OutcomeNumbers): DecisionRecord => ({
  ...base,
  id: 'BD:' + scopeId + ':' + END,
  scopeId,
  atSave,
})
const AT: Record<string, OutcomeNumbers> = {
  ES1: { cpa: 60, acquisitions: 80, spend: 4800, quality: 41 },
  ES2: { cpa: 37.5, acquisitions: 156, spend: 5850, quality: 41.33 },
  ES3: { cpa: null, acquisitions: null, spend: 3600, quality: 40 },
  UK1: { cpa: 80, acquisitions: 100, spend: 8000, quality: 40 },
  UK2: { cpa: null, acquisitions: null, spend: 4400, quality: null },
  UK3: { cpa: null, acquisitions: 14, spend: 700, quality: null },
  DE1: { cpa: 35, acquisitions: 120, spend: 4200, quality: 30 },
}
const live = (id: string) => {
  const reps = followUpReports().filter((r) => r.scopeId === id && r.follows === END)
  a.equal(reps.length, 1, id)
  return reps[0]
}
const run = (id: string, rep: FollowUpReport = live(id), at = AT[id]) => measure(rec(id as Case, at), rep)
const close = (x: number | null, y: number, eps = 0.01) =>
  a.ok(x !== null && Math.abs(x - y) < eps, `${x} ≈ ${y}`)

test('F01 · fixtures are labelled synthetic, dated the next matched weekday, deterministic', () => {
  const all = followUpReports()
  a.deepEqual(all, followUpReports())
  a.equal(new Set(all.map((r) => r.id)).size, all.length)
  for (const r of all) {
    a.equal(r.data_kind, 'synthetic')
    a.match(r.label, /^Synthetic (follow-up report|test result) · \d+ Jan$/)
    a.ok(r.reportDate > r.follows)
    a.equal(new Date(r.reportDate).getUTCDay(), new Date(r.follows).getUTCDay(), 'matched weekday')
    a.equal((Date.parse(r.reportDate) - Date.parse(r.follows)) / 864e5, 7)
    a.equal(r.comparison === 'comparable_control', r.basis === 'test_result')
    a.equal(r.control !== null, r.basis === 'test_result')
  }
  a.equal(live('ES1').label, 'Synthetic follow-up report · 22 Jan')
  a.equal(reportsFor(rec('ES1', AT.ES1)).length, 1)
  a.equal(reportsFor({ scopeId: 'ES1', reportDate: '2027-01-08' }).length, 0, 'matched by report day')
  a.equal(reportsFor(rec('ES4', AT.ES1)).length, 0, 'healthy scope has none')
  a.throws(() => measure(rec('ES1', AT.ES1), live('UK1')), /does not follow/)
  // The demo shows every verdict.
  const verdicts = new Set(Object.keys(AT).map((id) => run(id).verdict))
  a.deepEqual([...verdicts].sort(), ['blocked', 'improved', 'inconclusive', 'worsened'])
  for (const id of Object.keys(AT)) {
    const o = run(id)
    a.ok(measuredOutcomeSchema.safeParse(o).success, id)
    a.ok(o.reason.split(/\s+/).length <= 20, 'reason at most 20 words: ' + o.reason)
    a.ok(o.limitations.some((l) => /Synthetic/.test(l)))
  }
})

test('F02 · ES1 improved: €4,600 ÷ 100 = €46 vs €60, −23.3%, quality held', () => {
  const o = run('ES1')
  a.equal(o.verdict, 'improved')
  a.equal(o.after.cpa, 46)
  a.equal(o.after.acquisitions, 100)
  a.equal(o.volume, 100)
  a.equal(o.after.quality, 41)
  a.equal(o.qualityState, 'held')
  a.ok(o.materiality.met)
  a.equal(o.comparison, 'previous_state')
  a.equal(o.confidence, 'medium')
  a.ok(o.limitations.some((l) => /does not show that the recorded step caused/.test(l)))
  a.match(o.formula, /€4,600\.00 ÷ 100 mature verified = €46\.00; at save €60\.00; change −23\.3%/)
  // Changed inputs change the verdict: same cost fall on 49 acquisitions is too small.
  const small = { ...live('ES1'), spend: 2254, verified: 49, matched: 49, qualityEligible: 49 }
  a.equal(run('ES1', small).verdict, 'inconclusive')
  a.equal(run('ES1', small).after.cpa, 46)
  // A 9% fall is inside the threshold; 10% is material.
  a.equal(run('ES1', { ...live('ES1'), spend: 5460 }).verdict, 'inconclusive')
  a.equal(run('ES1', { ...live('ES1'), spend: 5390 }).verdict, 'improved')
  // A cost above the save state worsens.
  a.equal(run('ES1', { ...live('ES1'), spend: 6700 }).verdict, 'worsened')
})

test('F03 · quality guard: a 5-point decline or unknown quality prevents improved', () => {
  const rep = live('ES1')
  const declined = run('ES1', { ...rep, qualityCompleted: 36 })
  a.equal(declined.after.quality, 36)
  a.equal(declined.qualityState, 'declined')
  a.equal(declined.verdict, 'inconclusive')
  a.ok(declined.limitations.some((l) => /prevents an improved verdict/.test(l)))
  a.equal(run('ES1', { ...rep, qualityCompleted: 37 }).verdict, 'improved', '4 points is held')
  const unknown = run('ES1', { ...rep, qualityMature: false })
  a.equal(unknown.after.quality, null)
  a.equal(unknown.qualityState, 'unknown')
  a.equal(unknown.verdict, 'inconclusive')
  a.equal(run('ES1', rep, { ...AT.ES1, quality: null }).verdict, 'inconclusive', 'no quality at save')
  a.equal(run('ES1', { ...rep, qualityEligible: 49, qualityCompleted: 20 }).qualityState, 'unknown')
  a.equal(run('ES1', { ...rep, qualityCompleted: 47 }).qualityState, 'improved')
  // Cost within threshold but quality falls on enough volume: worsened.
  const q = run('DE1', { ...live('DE1'), qualityCompleted: 29 })
  a.equal(q.qualityState, 'declined')
  a.equal(q.verdict, 'worsened')
})

test('F04 · UK1 worsened: €8,400 ÷ 84 = €100 vs €80, +25%', () => {
  const o = run('UK1')
  a.equal(o.verdict, 'worsened')
  a.equal(o.after.cpa, 100)
  close((100 * (100 - 80)) / 80, 25)
  a.match(o.formula, /change \+25\.0%/)
  a.ok(o.materiality.met)
  a.equal(o.confidence, 'low', 'under 100 acquisitions, no control')
  a.equal(o.after.quality, 40.5)
  a.equal(o.qualityState, 'held')
  a.equal(run('UK1', { ...live('UK1'), spend: 8000, verified: 100, matched: 100 }).verdict, 'inconclusive')
})

test('F05 · DE1 inconclusive inside threshold: €4,300 ÷ 118 = €36.44 vs €35, +4.1%', () => {
  const o = run('DE1')
  a.equal(o.verdict, 'inconclusive')
  a.equal(o.after.cpa, 36.44)
  a.ok(!o.materiality.met)
  a.equal(o.after.quality, 30.5)
  a.equal(o.qualityState, 'held')
  a.equal(o.confidence, 'low')
  a.match(o.reason, /inside the 10% threshold/)
  a.equal(run('DE1', { ...live('DE1'), spend: 4700 }).verdict, 'worsened', '€39.83 is +13.8%')
})

test('F06 · small volume and immature cohorts are inconclusive; immature never reads a cost', () => {
  const small = run('UK3')
  a.equal(small.verdict, 'inconclusive')
  a.equal(small.confidence, 'low')
  const smallWithCost = run('UK3', live('UK3'), { ...AT.UK3, cpa: 50 })
  a.equal(smallWithCost.verdict, 'inconclusive')
  a.match(smallWithCost.reason, /Too few mature acquisitions to read a change: 16 of 50 needed/)
  a.equal(smallWithCost.after.cpa, 43.75)
  const imm = run('UK2')
  a.equal(imm.verdict, 'inconclusive')
  a.equal(imm.after.cpa, null)
  a.equal(imm.after.acquisitions, null)
  a.equal(imm.volume, null)
  a.ok(imm.limitations.some((l) => /unknown, not poor performance/.test(l)))
  // Mature version with a readable save cost becomes measurable.
  const mature = run('UK2', { ...live('UK2'), mature: true }, { ...AT.UK2, cpa: 44 })
  a.equal(mature.after.cpa, 44.12)
  a.equal(mature.verdict, 'inconclusive', 'within threshold')
})

test('F07 · ES3 blocked: counts differ and mapping fails, never a cost number', () => {
  const o = run('ES3')
  a.equal(o.verdict, 'blocked')
  a.equal(o.after.cpa, null)
  a.equal(o.volume, null)
  a.equal(o.after.spend, 3700)
  a.match(o.reason, /mapping failed and counts differ: 100 vs 80/)
  const countOnly = run('ES3', { ...live('ES3'), matched: 100 })
  a.equal(countOnly.verdict, 'blocked', 'count fix alone stays blocked')
  a.equal(countOnly.after.cpa, null)
  const mapOnly = run('ES3', { ...live('ES3'), mapping: 'PASS' })
  a.equal(mapOnly.verdict, 'blocked')
  a.equal(run('ES3', { ...live('ES3'), mapping: 'UNKNOWN', matched: 100 }).verdict, 'blocked')
  const fixed = run('ES3', { ...live('ES3'), matched: 100, mapping: 'PASS' }, { ...AT.ES3, cpa: 36 })
  a.equal(fixed.after.cpa, 37)
  a.equal(fixed.verdict, 'inconclusive', '€37 vs €36 inside threshold')
  const noSave = run('ES3', { ...live('ES3'), matched: 100, mapping: 'PASS' })
  a.equal(noSave.verdict, 'inconclusive', 'no readable cost at save')
  a.match(noSave.reason, /No readable cost at save/)
  for (const id of Object.keys(AT)) {
    const out = run(id)
    if (out.verdict === 'blocked' || out.volume === null) a.equal(out.after.cpa, null, id)
  }
})

test('F08 · ES2 test result against a comparable control', () => {
  const o = run('ES2')
  a.equal(o.basis, 'test_result')
  a.equal(o.comparison, 'comparable_control')
  a.equal(o.after.cpa, 33.33)
  a.equal(o.control?.cpa, 40.28)
  a.match(o.formula, /control €40\.28; change −17\.3%/)
  a.equal(o.verdict, 'improved')
  a.equal(o.after.quality, 41.1)
  a.equal(o.control?.quality, 40.3)
  a.equal(o.qualityState, 'held')
  a.equal(o.confidence, 'medium', 'control, but under 100 per side')
  a.ok(o.limitations.some((l) => /control cell/.test(l)))
  a.ok(!o.limitations.some((l) => /Before and after/.test(l)))
  a.ok(o.limitations.some((l) => /does not prove the recorded step caused/.test(l)))
  const rep = live('ES2')
  // The control decides, not the save state: a control as cheap as the test is inconclusive.
  a.equal(run('ES2', { ...rep, control: { ...rep.control!, spend: 2448 } }).verdict, 'inconclusive')
  // A small control blocks a reading.
  a.equal(
    run('ES2', { ...rep, control: { ...rep.control!, verified: 40, spend: 1611 } }).verdict,
    'inconclusive',
  )
  // Bigger cells give high confidence.
  const big = run('ES2', {
    ...rep,
    spend: 6000,
    verified: 180,
    matched: 180,
    qualityEligible: 180,
    qualityCompleted: 74,
    control: { spend: 5800, verified: 144, qualityEligible: 144, qualityCompleted: 58 },
  })
  a.equal(big.verdict, 'improved')
  a.equal(big.confidence, 'high')
  a.equal(run('ES2', { ...rep, control: null }).verdict, 'inconclusive')
  a.equal(run('ES2', { ...rep, control: { ...rep.control!, verified: 0 } }).control?.cpa, null)
})

test('F09 · zero and missing denominators give null, never 0 or Infinity', () => {
  a.equal(ratio(100, 0), null)
  a.equal(ratio(100, null), null)
  a.equal(ratio(null, 10), null)
  a.equal(ratio(0, 10), 0)
  a.equal(qualityRate(0, 0, true), null)
  a.equal(qualityRate(null, 5, true), null)
  a.equal(qualityRate(100, 40, false), null)
  a.equal(qualityRate(100, 40, true), 40)
  const zero = run('ES1', {
    ...live('ES1'),
    verified: 0,
    matched: 0,
    qualityEligible: 0,
    qualityCompleted: 0,
  })
  a.equal(zero.verdict, 'inconclusive')
  a.equal(zero.after.cpa, null)
  a.equal(zero.after.quality, null)
  const missing = run('ES1', { ...live('ES1'), verified: null, matched: null })
  a.equal(missing.verdict, 'blocked')
  a.equal(missing.after.cpa, null)
  a.equal(run('ES1', live('ES1'), { ...AT.ES1, cpa: 0 }).verdict, 'inconclusive', 'zero reference cost')
  for (const r of followUpReports().filter((f) => f.follows === END)) {
    const o = measure(rec(r.scopeId, AT[r.scopeId]), r)
    for (const v of [o.after.cpa, o.after.quality, o.control?.cpa ?? null])
      a.ok(v === null || Number.isFinite(v))
  }
})

test('F10 · computed decisions: atSave from decision.current, expected verdicts, what-if moves evidence', async () => {
  const { evidenceChanged } = await import('../shared/v3')
  const all = buildBrief({
    ...initial3,
    filters: { ...initial3.filters, market: 'All', product: 'All', role: 'All' },
  })
  const want: Record<string, string> = {
    ES1: 'improved',
    ES2: 'improved',
    ES3: 'blocked',
    UK1: 'worsened',
    UK2: 'inconclusive',
    UK3: 'inconclusive',
    DE1: 'inconclusive',
  }
  let rs: DecisionRecord[] = []
  const seen: Record<string, string> = {}
  for (const dec of all.decisions) {
    rs = saveRecord(rs, dec, {}, { snapshotId: all.snapshotId, asOf: dec.asOf, lens: 'All' })
    const r = rs.find((x) => x.id === dec.id)!
    a.deepEqual(r.atSave, dec.current)
    for (const rep of reportsFor(r)) seen[r.scopeId] = measure(r, rep).verdict
  }
  a.deepEqual(seen, want)
  a.equal(
    measure(rs.find((r) => r.scopeId === 'UK3')!, live('UK3')).reason,
    'Too few mature acquisitions to read a change: 16 of 50 needed.',
  )
  const d1 = buildBrief(initial3).decisions[0]
  const r1 = saveRecord([], d1, {}, { snapshotId: 'T', asOf: d1.asOf, lens: 'Sports' })[0]
  const tweaked = buildBrief({ ...initial3, tweaks: { ES1: { downloads: 400 } } }).decisions.find(
    (x) => x.id === d1.id,
  )
  a.ok(tweaked, 'ES1 still a decision after the what-if')
  a.notEqual(tweaked!.evidenceVersion, d1.evidenceVersion)
  a.ok(evidenceChanged(r1, tweaked!))
  a.ok(!evidenceChanged(r1, d1))
})

test('F11 · criterion is met, not met or not assessable; blocked uses the dependency, not cost', async () => {
  const { DEPENDENCY_TEXT, MATERIALITY_TEXT } = await import('../shared/v3')
  const blocked = run('ES3')
  a.equal(blocked.status, 'blocked')
  a.equal(blocked.statusLabel, 'Follow-up blocked: evidence still on hold')
  a.equal(blocked.materiality.threshold, DEPENDENCY_TEXT)
  a.equal(blocked.materiality.state, 'not_met')
  a.equal(blocked.materiality.met, false)
  a.equal(blocked.materiality.reason, 'outcome mapping failed; counts differ: 100 vs 80')
  a.ok(!/Cost change/.test(blocked.materiality.threshold), 'never the cost criterion while held')
  const imm = run('UK2')
  a.equal(imm.status, 'not_readable')
  a.equal(imm.statusLabel, 'Follow-up read: outcome not readable yet')
  a.equal(imm.materiality.threshold, MATERIALITY_TEXT)
  a.equal(imm.materiality.state, 'not_assessable')
  a.equal(imm.materiality.reason, 'cost not readable: cohort not mature')
  const zero = run('ES1', { ...live('ES1'), verified: 0, matched: 0 })
  a.equal(zero.materiality.state, 'not_assessable')
  a.match(zero.materiality.reason, /no mature verified acquisitions/)
  const noRef = run('ES3', { ...live('ES3'), matched: 100, mapping: 'PASS' })
  a.equal(noRef.status, 'not_readable')
  a.equal(noRef.materiality.state, 'not_assessable')
  a.match(noRef.materiality.reason, /no readable cost at save/)
  const ok = run('ES1')
  a.equal(ok.status, 'measured')
  a.equal(ok.statusLabel, 'Outcome measured')
  a.deepEqual(ok.materiality, { threshold: MATERIALITY_TEXT, met: true, state: 'met', reason: '' })
  const inside = run('DE1')
  a.equal(inside.status, 'measured')
  a.equal(inside.materiality.state, 'not_met')
  a.equal(inside.materiality.reason, 'cost change of +4.1% is under 10%')
  const small = run('UK3', live('UK3'), { ...AT.UK3, cpa: 50 })
  a.equal(small.materiality.state, 'not_met')
  a.equal(small.materiality.reason, 'only 16 of 50 mature verified acquisitions')
  // Changing only the blocking input changes the status.
  a.equal(
    run('ES3', { ...live('ES3'), matched: 100, mapping: 'PASS' }, { ...AT.ES3, cpa: 36 }).status,
    'measured',
  )
  for (const id of Object.keys(AT)) {
    const o = run(id)
    a.equal(o.materiality.met, o.materiality.state === 'met', id)
    a.equal(o.status === 'measured', o.after.cpa !== null, id)
    a.equal(o.status === 'blocked', o.verdict === 'blocked', id)
  }
})
