import { strict as a } from 'node:assert'
import { test } from 'node:test'
import { calculateSignals, consolidate } from '../shared/engine'
import { getSnapshot } from '../shared/fixtures'
import { compatible, cpqe } from '../shared/metrics'
import { defaults, END, roles, type Case, type Knobs, type Settings } from '../shared/schema'
import {
  buildBrief,
  defaultConfig,
  initial3,
  trendFor,
  factRows,
  type BriefModel,
  type Config,
  type Kpi,
} from '../shared/v3'

// Exercise the same entry point as the interface, never the preset buttons or their copy.
const read = (mode: Settings['mode'], tweaks: Settings['tweaks'] = {}, config = defaultConfig, clock = 8) =>
  buildBrief({ ...initial3, mode, filters: defaults, tweaks, clock }, config)
const probe = (id: Case, knobs: Knobs = {}, clock = 8) => read(id, { [id]: knobs }, defaultConfig, clock)
const pack = (tweaks: Settings['tweaks'] = {}, changes: Partial<Config> = {}) =>
  read('brief', tweaks, { ...defaultConfig, ...changes })

function scope(model: BriefModel, id: string) {
  const found = model.scopes.filter((s) => s.scope.id === id)
  a.equal(found.length, 1, 'Expected one scope: ' + id)
  return found[0]
}
function decision(model: BriefModel, id: string) {
  const found = model.decisions.filter((d) => d.scope.id === id)
  a.equal(found.length, 1, 'Expected one decision: ' + id)
  a.equal(found[0].businessDisposition, scope(model, id).disposition)
  return found[0]
}
function near(actual: number | null, expected: number) {
  a.ok(actual !== null && Math.abs(actual - expected) < 0.0051, `Expected ${expected}, got ${actual}`)
}
function unavailable(kpi: Kpi) {
  a.equal(kpi.status, 'unavailable')
  a.equal(kpi.value, null)
  a.equal(kpi.change.rel, null)
  a.ok(kpi.reason.trim(), kpi.key + ' needs a reason')
}
function economics(
  model: BriefModel,
  id: string,
  spend: number,
  count: number,
  baseline: number,
  target: number,
) {
  const s = scope(model, id)
  const cost = spend / count
  a.equal(s.spend.value, spend)
  a.equal(s.acquisitions.value, count)
  a.equal(s.cpa.status, 'ok')
  near(s.cpa.value, cost)
  near(s.cpa.baseline, baseline)
  near(s.cpa.change.abs, cost - baseline)
  near(s.cpa.change.rel, (100 * (cost - baseline)) / baseline)
  a.equal(s.cpa.target, target)
  near(s.cpa.vsTarget.abs, cost - target)
  near(s.cpa.vsTarget.rel, (100 * (cost - target)) / target)
  const d = decision(model, id)
  a.equal(d.target.cpa, target)
  a.equal(d.baseline.cpa, baseline)
  near(d.observedBusinessImpact.gapToTarget, Math.max(0, spend - target * count))
  return d
}

test('P1 · I: doubling spend with flat verified outcomes requires a scoped efficiency check', () => {
  a.equal(scope(probe('I'), 'I').cpa.value, 40)
  const m = probe('I', { spend: 8000 })
  const s = scope(m, 'I')
  a.equal(s.acquisitions.value, 100)
  a.equal(s.cpa.value, 80)
  const d = decision(m, 'I')
  a.equal(d.businessDisposition, 'efficiency_risk')
  a.equal(d.riskKind, 'cost')
  a.equal(d.observedBusinessImpact.driver, 'spend')
  a.match(d.myNextAction, /spend|cost|budget|delivery|mix|price|traffic|placement/i)
})

test('P2 · I: equal cost shock from 50 verified acquisitions is outcome-driven', () => {
  const m = probe('I', { events: 50, aligned: 50 })
  const s = scope(m, 'I')
  a.equal(s.spend.value, 4000)
  a.equal(s.acquisitions.change.rel, -50)
  a.equal(s.cpa.value, 80)
  const d = decision(m, 'I')
  a.equal(d.businessDisposition, 'efficiency_risk')
  a.equal(d.riskKind, 'volume')
  a.equal(d.observedBusinessImpact.driver, 'outcomes')
})

test('P3 · A: identical demand at €20, €40 and €80 cannot always be an opportunity', () => {
  const readings = [20, 40, 80].map((cost) => {
    const m = probe('A', { spend: cost * 100 })
    a.equal(scope(m, 'A').cpa.value, cost)
    const d = decision(m, 'A')
    a.ok(d.observations.some((o) => o.rule === 'R01'))
    return d.businessDisposition
  })
  a.deepEqual(readings, ['opportunity', 'opportunity', 'efficiency_risk'])
})

test('P4 · I: PASS and a 100 vs 95 mismatch surface a reason, not a critical hold', () => {
  const m = probe('I', { events: 100, aligned: 95, mapping: 'PASS' })
  const { cpa } = scope(m, 'I')
  unavailable(cpa)
  a.match(cpa.reason, /count|reconcil|match|95/i)
  a.equal(decision(m, 'I').businessDisposition, 'watch')
  a.equal(m.health.holds, 0)
})

test('P5 · A: a stale optional estimate is a local notice, not a blocked demand review', () => {
  const m = probe('A', { estimateAge: 96 })
  const d = decision(m, 'A')
  a.equal(d.businessDisposition, 'opportunity')
  a.equal(d.testAvailable, true)
  a.equal(m.health.holds, 0)
  a.ok(m.health.items.some((i) => i.state === 'notice' && /estimate|market/i.test(i.source)))
})

test('P6 · G: overlap remains a testable hypothesis while cost improves €50 to €48.78', () => {
  const m = probe('G')
  const s = scope(m, 'G')
  a.equal(s.acquisitions.baseline, 80)
  a.equal(s.acquisitions.value, 82)
  a.equal(s.cpa.baseline, 50)
  near(s.cpa.value, 4000 / 82)
  near(s.cpa.change.rel, (-100 * 2) / 82)
  const d = decision(m, 'G')
  a.ok(d.observations.some((o) => o.rule === 'R07'))
  a.notEqual(d.businessDisposition, 'efficiency_risk')
  a.match([d.myNextAction, d.measurementPlan, d.handoff].join(' '), /test|holdout|control|compar/i)
  a.doesNotMatch(
    [d.title, d.summary, d.handoff].join(' '),
    /\b(is|shows?|proves?) waste|wasted spend|(?:cost|CPA) (?:rose|worsened|increased)/i,
  )
})

test('A · UK1: €3,500 above target from spend alone with stable delivery', () => {
  const m = pack()
  const d = economics(m, 'UK1', 8000, 100, 40, 45)
  a.equal(d.baseline.spend, 4000)
  a.equal(d.baseline.acquisitions, 100)
  a.equal(d.businessDisposition, 'efficiency_risk')
  a.equal(d.riskKind, 'cost')
  a.equal(d.observedBusinessImpact.driver, 'spend')
})

const fewer = { spend: 4000, events: 50, aligned: 50 }
test('A · UK1: €1,750 above target from mature acquisition loss, not spend growth', () => {
  const d = economics(pack({ UK1: fewer }), 'UK1', 4000, 50, 40, 45)
  a.equal(d.businessDisposition, 'efficiency_risk')
  a.equal(d.riskKind, 'volume')
  a.equal(d.observedBusinessImpact.driver, 'outcomes')
})

test('A · UK1: the very same 50 outcomes before maturity cannot prove deterioration', () => {
  const m = pack({ UK1: { ...fewer, mature: false } })
  const d = decision(m, 'UK1')
  unavailable(scope(m, 'UK1').cpa)
  unavailable(scope(m, 'UK1').acquisitions)
  a.equal(d.businessDisposition, 'measurement_hold')
  a.equal(d.riskKind, null)
  a.equal(d.observedBusinessImpact.gapToTarget, null)
  a.equal(d.testAvailable, false)
})

test('B · ES1: one mixed cost and funnel investigation, not three commands', () => {
  const m = buildBrief(initial3)
  const d = economics(m, 'ES1', 4800, 80, 40, 45)
  a.equal(d.baseline.acquisitions, 100)
  a.equal(d.baseline.spend, 4000)
  a.equal(d.businessDisposition, 'efficiency_risk')
  a.equal(d.observedBusinessImpact.driver, 'both')
  a.ok(d.chips.some((c) => c.source === 'ppc' && c.change.includes('+35%')))
  a.ok(
    d.chips.some(
      (c) =>
        c.source === 'app' && /iOS/i.test(c.label) && c.baseline.includes('32%') && c.value.includes('20%'),
    ),
  )
  const funnel = scope(m, 'ES1').funnel
  a.equal(funnel.find((f) => f.key === 'verified')?.value, 80)
  const visits = funnel.find((f) => f.key === 'store_visitors')
  a.ok(visits?.baseline)
  near(visits.value, visits.baseline * 1.25)
})

test('B · paid platform events are present but never counted as verified acquisitions', () => {
  const m = pack()
  const row = getSnapshot(m.settings).histories.find((h) => h.scope.id === 'ES1')!.days[END]
  a.ok((row.ppc.platform_event_count ?? 0) > 0 && (row.social.platform_event_count ?? 0) > 0)
  a.equal(row.bi.canonical_count, 80)
  const s = scope(m, 'ES1')
  a.equal(s.acquisitions.value, row.bi.canonical_count)
  a.equal(s.cpa.value, cpqe(row.bi))
  a.ok(!s.acquisitions.provenance.sourceIds.some((id) => [row.ppc.id, row.social.id].includes(id)))
})

test('C · ES2: independent discovery and confirmed event with healthy outcomes', () => {
  const m = pack()
  const d = economics(m, 'ES2', 5850, 156, 38, 45)
  a.equal(d.businessDisposition, 'opportunity')
  a.equal(scope(m, 'ES2').quality.status, 'ok')
  a.ok(d.chips.some((c) => c.source === 'ppc' && c.change.includes('+45%')))
  a.ok(d.chips.some((c) => c.source === 'app' && c.change.includes('+26%')))
  a.ok(d.chips.some((c) => c.source === 'calendar' && /confirmed/i.test(c.value)))
  a.equal(d.testAvailable, true)
})

test('C · ES2: at €80 the corroborated demand survives as context, not a competing command', () => {
  const m = pack({ ES2: { spend: 80 * 156 } })
  const d = economics(m, 'ES2', 12480, 156, 38, 45)
  a.equal(d.businessDisposition, 'efficiency_risk')
  a.ok(d.observations.some((o) => o.rule === 'R01'))
})

test('C · ES2: materially worse mature quality reverses the opportunity at unchanged cost', () => {
  const m = pack({ ES2: { qualityBase: 100, qualityDone: 10, qualityMature: true } })
  const d = decision(m, 'ES2')
  a.equal(scope(m, 'ES2').quality.value, 10)
  a.equal(scope(m, 'ES2').cpa.value, 37.5)
  a.equal(d.businessDisposition, 'efficiency_risk')
  a.equal(d.riskKind, 'quality')
})

for (const [dependency, knobs] of Object.entries({
  freshness: { stale: true },
  lineage: { independent: false },
  readiness: { calendar: 'Cancelled' },
  coverage: { ppcCoverage: 'missing' },
  quality: { qualityMature: false },
  maturity: { mature: false },
  reconciliation: { aligned: 151 },
} as const)) {
  test('C · ES2: no healthy opportunity without ' + dependency, () => {
    const m = pack({ ES2: knobs })
    a.notEqual(scope(m, 'ES2').disposition, 'opportunity')
    a.ok(!m.decisions.some((d) => d.scope.id === 'ES2' && d.businessDisposition === 'opportunity'))
  })
}

test('D · DE1: cheap acquisitions cannot outweigh a 44% to 30% quality decline', () => {
  const m = pack()
  const d = economics(m, 'DE1', 4200, 120, 36, 45)
  const q = scope(m, 'DE1').quality
  const prior = getSnapshot(m.settings).histories.find((h) => h.scope.id === 'DE1')!.quality['2027-01-08']
  const baseline = (100 * prior.completed!) / prior.eligible!
  a.equal(Math.round(baseline), 44)
  near(q.baseline, baseline)
  a.equal(q.value, 30)
  near(q.change.points, 30 - baseline)
  a.equal(d.businessDisposition, 'efficiency_risk')
  a.equal(d.riskKind, 'quality')
  a.equal(d.observedBusinessImpact.measure, 'quality_vs_baseline')
})

test('D · DE1: pending quality is unknown, not a healthy result or measured loss', () => {
  const m = pack({ DE1: { qualityMature: false } })
  const s = scope(m, 'DE1')
  unavailable(s.quality)
  a.equal(s.cpa.value, 35)
  a.notEqual(s.quality.tone, 'good')
  a.ok(
    !m.decisions.some(
      (d) => d.scope.id === 'DE1' && (d.riskKind === 'quality' || d.businessDisposition === 'opportunity'),
    ),
  )
})

test('E · ES3: matching counts alone cannot clear failed mapping; matching plus PASS restores €36', () => {
  const original = pack()
  const row = getSnapshot(original.settings).histories.find((h) => h.scope.id === 'ES3')!.days[END].bi
  a.deepEqual([row.canonical_count, row.aligned_count, row.mapping], [100, 72, 'FAIL'])
  for (const m of [original, pack({ ES3: { aligned: 100 } }), pack({ ES3: { mapping: 'PASS' } })]) {
    unavailable(scope(m, 'ES3').cpa)
    a.equal(decision(m, 'ES3').businessDisposition, 'measurement_hold')
  }
  const fixed = scope(pack({ ES3: { aligned: 100, mapping: 'PASS' } }), 'ES3')
  a.equal(fixed.cpa.value, 36)
  a.equal(fixed.disposition, 'healthy')
})

test('E · UK2: the small discrepancy is explained where cost would be shown', () => {
  const m = pack()
  const cpa = scope(m, 'UK2').cpa
  unavailable(cpa)
  a.match(cpa.reason, /100/)
  a.match(cpa.reason, /95/)
  a.equal(decision(m, 'UK2').businessDisposition, 'watch')
})

test('E · an unrelated stale input cannot change other scopes or block event review', () => {
  const before = pack()
  const after = pack({ ES4: { estimateAge: 96 } })
  for (const id of ['ES1', 'ES2', 'UK1', 'DE1']) {
    const original = decision(before, id)
    const current = decision(after, id)
    a.equal(current.businessDisposition, original.businessDisposition)
    a.equal(current.evidenceVersion, original.evidenceVersion)
  }
  a.equal(scope(after, 'ES4').disposition, 'healthy')
})

test('F · H2: missing at 08:00, available at 14:00, replay never borrows the backfill', () => {
  const early = probe('H2')
  const late = probe('H2', {}, 14)
  unavailable(scope(early, 'H2').cpa)
  unavailable(scope(early, 'H2').acquisitions)
  a.equal(decision(early, 'H2').businessDisposition, 'measurement_hold')
  const s = scope(late, 'H2')
  a.equal(s.acquisitions.value, 84)
  near(s.cpa.value, 4000 / 84)
  a.notEqual(s.disposition, 'measurement_hold')
  a.deepEqual(probe('H2'), early)
})

test('F · UK3: sparse cost and store samples only warrant a watch', () => {
  const m = pack()
  const s = scope(m, 'UK3')
  unavailable(s.cpa)
  a.equal(s.funnel.find((f) => f.key === 'store_visitors')?.value, 25)
  const d = decision(m, 'UK3')
  a.equal(d.businessDisposition, 'watch')
  a.equal(d.testAvailable, false)
})

for (const mode of ['baseline', 'brief_baseline'] as const) {
  test('F · ' + mode + ': nine scopes but no filler decisions', () => {
    const m = read(mode)
    a.equal(m.scopes.length, 9)
    a.deepEqual(m.decisions, [])
    a.deepEqual(m.top, [])
    a.ok(m.scopes.every((s) => s.disposition === 'healthy' && s.decisionId === null))
  })
}

test('Denominators · zero verified acquisitions or eligible cohort never becomes zero cost or rate', () => {
  const m = pack({ UK1: { events: 0, aligned: 0 }, DE1: { qualityBase: 0, qualityDone: 0 } })
  unavailable(scope(m, 'UK1').cpa)
  unavailable(scope(m, 'DE1').quality)
})

test('Grain · no cross-scope KPI, pooled counts or averages in a multi-scope view', () => {
  const m = pack()
  a.equal(m.scopes.length, 9)
  a.ok(m.focus)
  a.deepEqual(m.focus, scope(m, m.focus.scope.id))
  for (const key of ['totals', 'total', 'kpis', 'cpa', 'acquisitions', 'spend', 'quality'])
    a.ok(!(key in m), key)
  const rows = getSnapshot(m.settings).histories.map((h) => h.days[END].bi)
  for (const row of rows) {
    const s = scope(m, row.scenario_id)
    if (s.spend.status === 'ok') a.equal(s.spend.value, row.reconciled_spend)
    if (s.acquisitions.status === 'ok') a.equal(s.acquisitions.value, row.canonical_count)
    if (s.cpa.status === 'ok') near(s.cpa.value, row.reconciled_spend! / row.canonical_count!)
  }
  a.equal(compatible(rows[0], { ...rows[0], window_days: 1 }), false)
  a.equal(compatible(rows[0], { ...rows[0], theme_key: 'unrelated' }), false)
})

test('Priority · validated material cost risk precedes positive demand; healthy scopes stay out', () => {
  const m = pack()
  const ids = m.decisions.map((d) => d.scope.id)
  a.equal(new Set(ids).size, ids.length)
  a.deepEqual([...ids].sort(), ['DE1', 'ES1', 'ES2', 'ES3', 'UK1', 'UK2', 'UK3'])
  for (const id of ['ES1', 'UK1'] as const) a.ok(ids.indexOf(id) < ids.indexOf('ES2'))
  a.deepEqual(m.top, m.decisions.slice(0, 3))
  const home = buildBrief(initial3)
  a.deepEqual(
    home.top.map((d) => d.scope.id),
    ['ES1', 'ES2', 'ES3'],
  )
  a.equal(home.focus?.scope.id, 'ES1')
})

test('Provenance · each available KPI traces to actual rows for this scope and reporting day', () => {
  for (const m of [pack(), read('meeting'), probe('H2', {}, 14)]) {
    const histories = getSnapshot(m.settings).histories
    a.equal(m.scopes.length, histories.length)
    for (const s of m.scopes) {
      const h = histories.find((x) => x.scope.id === s.scope.id)!
      const ids = new Set(Object.values(h.days[END]).map((row) => row.id))
      ids.add(h.quality[END].id)
      for (const k of [s.cpa, s.acquisitions, s.spend, s.quality]) {
        if (k.status !== 'ok') continue
        const p = k.provenance
        a.equal(p.scopeId, s.scope.id)
        a.equal(p.reportDate, END)
        a.ok(p.definition.trim() && p.scopeLabel.trim())
        a.ok(p.sourceIds.length && p.sourceIds.every((id) => ids.has(id)), s.scope.id + ' ' + k.key)
        a.ok(p.sourceIds.includes(k.key === 'quality' ? h.quality[END].id : h.days[END].bi.id))
        a.ok(Number.isFinite(k.value))
      }
    }
  }
})

test('Handoff · every decision has role-specific checks, ownership, deadline and a 40 to 80 word brief', () => {
  for (const m of [pack(), read('meeting'), probe('H2'), probe('F2'), probe('C2')]) {
    for (const d of m.decisions) {
      a.ok(roles.includes(d.ownerRole))
      for (const role of roles) a.ok(d.actions[role].trim(), d.id + ' ' + role)
      a.equal(d.myNextAction, d.actions[d.ownerRole])
      a.match(d.deadline.date, /^\d{4}-\d\d-\d\d$/)
      a.ok(d.deadline.label.trim())
      a.ok(d.evidenceVersion.trim())
      const words = d.handoff.trim().split(/\s+/).length
      a.ok(words >= 40 && words <= 80, d.id + ': ' + words + ' words')
    }
  }
})

test('Lens · ownership guidance changes without altering the evidence or disposition', () => {
  const social = decision(buildBrief(initial3), 'ES1')
  const aso = decision(buildBrief({ ...initial3, filters: { ...initial3.filters, role: 'ASO' } }), 'ES1')
  a.equal(social.myNextAction, social.actions.Sports)
  a.equal(aso.myNextAction, aso.actions.ASO)
  a.notEqual(social.myNextAction, aso.myNextAction)
  a.equal(social.evidenceVersion, aso.evidenceVersion)
  a.equal(social.businessDisposition, aso.businessDisposition)
})

test('Evidence · a small spend change versions the same decision, and undo restores the original', () => {
  const original = decision(pack(), 'UK1')
  const changed = decision(pack({ UK1: { spend: 8001 } }), 'UK1')
  a.equal(changed.id, original.id)
  a.notEqual(changed.evidenceVersion, original.evidenceVersion)
  a.equal(decision(pack(), 'UK1').evidenceVersion, original.evidenceVersion)
})

test('Cooldown · unchanged demand rests, changed evidence and integrity issues remain visible', () => {
  const [demand] = calculateSignals(getSnapshot({ ...initial3, filters: defaults, mode: 'A' }))
  const [hold] = calculateSignals(getSnapshot({ ...initial3, filters: defaults, mode: 'E' }))
  const yesterday = '2027-01-14'
  a.equal(consolidate([demand], [{ ...demand, report_date: yesterday }]).length, 0)
  a.equal(consolidate([demand], [{ ...demand, report_date: yesterday, signature: 'different' }]).length, 1)
  a.equal(consolidate([hold], [{ ...hold, report_date: yesterday }]).length, 1)
})

// Isolate each trigger: unrelated rules cannot keep the same alert alive after a bypass.
test('Threshold · exactly +20% against baseline fires even below the target trigger', () => {
  const inputs = { UK1: { spend: 4800 } }
  a.equal(scope(pack(inputs), 'UK1').disposition, 'efficiency_risk')
  a.equal(scope(pack(inputs, { cpaAboveBaselinePct: 21 }), 'UK1').disposition, 'healthy')
  a.equal(scope(pack({ UK1: { spend: 4799 } }), 'UK1').disposition, 'healthy')
})

test('Threshold · isolate the configured target and its inclusive 10% buffer', () => {
  const inputs = { UK1: { spend: 4950 } }
  const noTrend = { cpaAboveBaselinePct: 1000 }
  a.equal(scope(pack(inputs, noTrend), 'UK1').disposition, 'efficiency_risk')
  a.equal(scope(pack(inputs, { ...noTrend, cpaAboveTargetPct: 11 }), 'UK1').disposition, 'healthy')
  const raised = scope(pack(inputs, { ...noTrend, targets: { ...defaultConfig.targets, UK1: 50 } }), 'UK1')
  a.equal(raised.cpa.target, 50)
  a.equal(raised.disposition, 'healthy')
})

test('Threshold · 15% fewer verified at flat spend fires unless volume or spend gate changes', () => {
  const inputs = { UK1: { spend: 4000, events: 85, aligned: 85 } }
  a.equal(decision(pack(inputs), 'UK1').riskKind, 'volume')
  a.equal(scope(pack(inputs, { volumeDropPct: 16 }), 'UK1').disposition, 'healthy')
  const lowerSpend = { UK1: { ...inputs.UK1, spend: 3560 } }
  a.equal(scope(pack(lowerSpend), 'UK1').disposition, 'healthy')
  a.equal(decision(pack(lowerSpend, { spendFlatPct: 12 }), 'UK1').riskKind, 'volume')
})

test('Threshold · quality trigger compares points, not relative change, at five points', () => {
  const inputs = { UK1: { spend: 4000, qualityBase: 100, qualityDone: 35, qualityMature: true } }
  a.equal(decision(pack(inputs), 'UK1').riskKind, 'quality')
  a.equal(scope(pack(inputs, { qualityDropPoints: 6 }), 'UK1').disposition, 'healthy')
})

test('Threshold · eligible cohort gates quality independently of cost', () => {
  const inputs = { DE1: { qualityBase: 50, qualityDone: 15, qualityMature: true } }
  a.equal(decision(pack(inputs), 'DE1').riskKind, 'quality')
  const stricter = scope(pack(inputs, { minQualityCohort: 51 }), 'DE1')
  unavailable(stricter.quality)
  a.equal(stricter.cpa.value, 35)
  a.notEqual(stricter.disposition, 'efficiency_risk')
})

test('Threshold · minimum verified count gates cost even when mapping passes', () => {
  const inputs = { UK1: { events: 20, aligned: 20, spend: 1600 } }
  a.equal(scope(pack(inputs), 'UK1').cpa.value, 80)
  const stricter = scope(pack(inputs, { minVerified: 21 }), 'UK1')
  unavailable(stricter.cpa)
  a.notEqual(stricter.disposition, 'efficiency_risk')
})

test('Priority · a blocked outcome before a confirmed event outranks the largest cash gap', () => {
  const m = pack({ ES2: { mapping: 'FAIL', spend: 12480, qualityDone: 3 } })
  const d = decision(m, 'ES2')
  a.equal(d.businessDisposition, 'measurement_hold')
  a.equal(d.ownerRole, 'Measurement')
  a.equal(d.priority.tier, 0)
  a.equal(d.deadline.date, '2027-01-16')
  a.deepEqual(
    m.top.map((x) => x.scope.id),
    ['ES2', 'UK1', 'ES1'],
  )
  a.equal(d.riskKind, null)
  unavailable(scope(m, 'ES2').cpa)
})

test('Priority · observed gap orders risks; the event, routine fix and watches have distinct deadlines', () => {
  const m = pack()
  a.deepEqual(
    m.decisions.map((d) => [d.scope.id, d.priority.tier, d.deadline.date]),
    [
      ['UK1', 1, '2027-01-16'],
      ['ES1', 1, '2027-01-16'],
      ['DE1', 1, '2027-01-17'],
      ['ES2', 2, '2027-01-16'],
      ['ES3', 2, '2027-01-17'],
      ['UK2', 3, '2027-01-22'],
      ['UK3', 3, '2027-01-22'],
    ],
  )
  const smaller = pack({ UK1: { spend: 5100 } })
  a.equal(smaller.top[0].scope.id, 'ES1')
  a.equal(smaller.top[1].scope.id, 'UK1')
})

test('Lens · filter to owned scopes, never change the underlying decisions or leak another product', () => {
  const all = pack()
  for (const role of roles) {
    const m = buildBrief({ ...initial3, filters: { ...defaults, role } })
    const expected = all.scopes.filter(
      (s) => !['Sports', 'Gaming'].includes(role) || s.scope.product === role,
    )
    a.deepEqual(m.scopes, expected)
    const retained = all.decisions.filter((d) => expected.some((s) => s.scope.id === d.scope.id))
    // A role view lists what that role leads first; otherwise the whole-team order is kept.
    const led = retained.filter((d) => d.ownerRole === role)
    const rest = retained.filter((d) => d.ownerRole !== role)
    a.deepEqual(
      m.decisions.map((d) => d.id),
      [...led, ...rest].map((d) => d.id),
    )
    for (const d of m.decisions) a.equal(d.myNextAction, d.actions[role])
    a.ok(m.health.items.every((i) => expected.some((s) => s.scope.label === i.scope)))
  }
  const empty = buildBrief({ ...initial3, filters: { ...initial3.filters, role: 'Gaming' } })
  a.deepEqual(empty.scopes, [])
  a.deepEqual(empty.decisions, [])
  a.equal(empty.focus, null)
  a.deepEqual(empty.health.items, [])
})

test('Precedence · policy failure blocks a test despite high independently readable cost', () => {
  const m = pack({ ES2: { policy: 'FAIL', spend: 12480 } })
  const d = decision(m, 'ES2')
  a.equal(d.businessDisposition, 'measurement_hold')
  a.equal(d.label, 'Evidence hold')
  a.equal(d.testAvailable, false)
  a.equal(scope(m, 'ES2').cpa.value, 80)
  a.match(d.summary, /policy/i)
})

test('Precedence · evidence-only holds do not contradict readable cost in the deadline', () => {
  for (const knobs of [{ stale: true }, { independent: false }, { calendar: 'Cancelled' }] as const) {
    const m = pack({ ES2: knobs })
    const d = decision(m, 'ES2')
    a.equal(d.businessDisposition, 'measurement_hold')
    a.equal(d.label, 'Evidence hold')
    a.equal(scope(m, 'ES2').cpa.value, 37.5)
    a.ok(d.blocked.some((b) => /demand|opportunity/i.test(b.conclusion)))
    a.doesNotMatch(d.deadline.reason, /cost.*(?:unreadable|unavailable|cannot be read)/i)
  }
})

test('Precedence · independent cost risk wins but the failed demand dependency stays visible', () => {
  for (const knobs of [{ stale: true }, { independent: false }]) {
    const m = pack({ ES2: { ...knobs, spend: 12480 } })
    const d = decision(m, 'ES2')
    a.equal(d.businessDisposition, 'efficiency_risk')
    a.equal(d.riskKind, 'cost')
    a.equal(d.observedBusinessImpact.gapToTarget, 5460)
    a.ok(
      d.blocked.some((b) => /demand|opportunity|discovery/i.test(b.conclusion)),
      JSON.stringify(knobs),
    )
  }
})

test('Precedence · verified quality loss remains measurable during a small reconciliation gap', () => {
  const m = pack({ ES2: { qualityDone: 3, aligned: 151 } })
  const d = decision(m, 'ES2')
  unavailable(scope(m, 'ES2').cpa)
  a.equal(scope(m, 'ES2').quality.value, 2)
  a.equal(d.riskKind, 'quality')
  a.equal(d.observedBusinessImpact.measure, 'quality_vs_baseline')
  a.equal(d.observedBusinessImpact.gapToTarget, null)
  a.doesNotMatch(d.summary, /low cost/i)
})

test('Demand · watch instead of opportunity when cost or mature quality cannot be confirmed', () => {
  for (const knobs of [{ qualityMature: false }, { aligned: 151 }, { qualityBase: 20 }]) {
    const d = decision(pack({ ES2: knobs }), 'ES2')
    a.equal(d.businessDisposition, 'watch')
    a.equal(d.testAvailable, false)
    a.match(d.title, /demand/i)
    a.match(d.title + ' ' + d.summary, /not verified|unverified/i)
    a.ok(d.observations.some((o) => o.rule === 'R01'))
    a.ok(d.dependencies.some((x) => x.state !== 'met'))
  }
})

test('Trend · thin quality cohorts cannot leak a percentage through the sparkline or drill-down', () => {
  const m = pack({ ES2: { qualityBase: 20 } })
  for (const id of ['ES2', 'UK3'] as const) {
    const s = scope(m, id)
    unavailable(s.quality)
    a.equal(s.funnel.find((f) => f.key === 'quality')?.rate, null)
    const daily = trendFor(m.settings, id, 'kpi:quality')
    a.equal(daily.at(-1)?.value, null)
    a.equal(s.quality.trend.at(-1)?.value, null)
    a.deepEqual(
      s.quality.trend.slice(-5),
      daily.filter((p) => p.matched).map(({ day, value }) => ({ day, value })),
    )
  }
})

test('Provenance · baseline rows use four prior Fridays, same scope and the correct cohort', () => {
  const m = pack()
  const expected = ['2027-01-08', '2027-01-01', '2026-12-25', '2026-12-18']
  const s = scope(m, 'ES1')
  for (const k of [s.cpa, s.acquisitions, s.spend, s.quality]) {
    const rows = factRows(m.settings, k.provenance.baselineIds)
    a.deepEqual(
      rows.map((x) => x.report_date),
      expected,
    )
    a.ok(rows.every((x) => x.scenario_id === 'ES1'))
    if (k.key === 'quality') {
      a.equal(rows[0].cohort_date, '2027-01-01')
      a.ok(rows.every((x) => x.lineage === 'quality' && x.mature === true))
    } else a.ok(rows.every((x) => x.feed === 'bi'))
  }
})

test('Spend · a paid cohort with no recorded spend is not a free acquisition opportunity', () => {
  const m = pack({ ES2: { spend: 0 } })
  const d = decision(m, 'ES2')
  unavailable(scope(m, 'ES2').cpa)
  a.match(scope(m, 'ES2').cpa.reason, /spend/i)
  a.equal(d.businessDisposition, 'measurement_hold')
  a.equal(d.observedBusinessImpact.gapToTarget, null)
  a.equal(d.testAvailable, false)
  a.ok(d.summary.trim().split(/\s+/).length <= 20, d.summary)
  a.ok(!d.whatIfs.some((p) => /mapping/i.test(p.label)))
})

test('Volume · a fall from 150 to 15 mature acquisitions can warn on volume, not exact cost', () => {
  const m = pack({ ES2: { events: 15, aligned: 15 } })
  const d = decision(m, 'ES2')
  unavailable(scope(m, 'ES2').cpa)
  a.equal(d.baseline.acquisitions, 150)
  a.equal(d.current.acquisitions, 15)
  a.equal(d.riskKind, 'volume')
  a.equal(d.observedBusinessImpact.measure, 'volume_vs_baseline')
  a.equal(d.observedBusinessImpact.gapToTarget, null)
  a.equal(d.testAvailable, false)
})

test('Volume · 12 to 10 on an already sparse baseline is not a validated loss', () => {
  const m = pack({ UK3: { events: 10, aligned: 10 } })
  const d = decision(m, 'UK3')
  a.equal(d.baseline.acquisitions, 12)
  a.equal(d.current.acquisitions, 10)
  a.equal(d.businessDisposition, 'watch')
  a.equal(d.riskKind, null)
  a.equal(d.testAvailable, false)
})

test('Narrative · higher spend with a 20% acquisition gain is not flat volume', () => {
  const d = decision(pack({ ES2: { spend: 12480, events: 180, aligned: 180 } }), 'ES2')
  a.equal(d.observedBusinessImpact.driver, 'spend')
  const cost = d.evidence.find((e) => e.metric === 'kpi:cpa')
  a.ok(cost)
  a.doesNotMatch(cost.note, /outcomes did not|outcomes fell|flat (volume|outcomes)/i)
})

test('Narrative · if both spend and volume fall, neither is steady', () => {
  const d = decision(pack({ ES2: { spend: 4500, events: 75, aligned: 75 } }), 'ES2')
  a.equal(d.observedBusinessImpact.driver, 'outcomes')
  const cost = d.evidence.find((e) => e.metric === 'kpi:cpa')
  a.ok(cost)
  a.doesNotMatch([cost.note, d.title, d.handoff].join(' '), /steady spend|spend (?:rose|up)|flat spend/i)
})

test('Copy · three chips and word limits hold for every scenario and offered what-if', () => {
  const count = (s: string) => s.trim().split(/\s+/).filter(Boolean).length
  for (const m of [pack(), read('meeting'), probe('C2'), probe('F2'), probe('H2')]) {
    for (const base of m.decisions) {
      const variants = base.whatIfs.flatMap((p) => {
        const simulated = read(m.settings.mode, { [p.case]: p.knobs }, defaultConfig, p.clock ?? 8)
        return simulated.decisions.filter((d) => d.scope.id === p.case)
      })
      for (const d of [base, ...variants]) {
        a.equal(d.chips.length, 3, d.id)
        a.equal(new Set(d.chips.map((c) => c.id)).size, 3)
        a.ok(count(d.title) > 0 && count(d.title) <= 9, d.title)
        a.ok(count(d.summary) > 0 && count(d.summary) <= 20, d.summary)
        for (const action of Object.values(d.actions)) a.ok(count(action) > 0 && count(action) <= 20, action)
        a.ok(count(d.handoff) >= 40 && count(d.handoff) <= 80, d.handoff)
      }
    }
  }
})
