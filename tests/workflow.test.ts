import { strict as a } from 'node:assert'
import { test } from 'node:test'
import { activeActions, blank, decode, draft, makePlan, record } from '../shared/decisions'
import { calculateSignals } from '../shared/engine'
import { getSnapshot } from '../shared/fixtures'
import { rehearsal } from '../shared/rehearsal'
import { END, initial } from '../shared/schema'
import { buildTables, csv, exportSnapshot } from '../shared/tables'
const s = getSnapshot(initial)
const list = calculateSignals(s)
test('T09 · reviews, required reasons, storage round trip, plan, status and one stable trail', () => {
  const signal = list.find((v) => v.rule === 'R07')!
  const d = draft(signal)
  a.throws(() => record([], signal, d, s))
  const plan = makePlan(signal)
  const first = { ...d, plan, reason: 'Pre-register a matched aggregate comparison.' }
  let records = record([], signal, first, s)
  records = record(records, signal, first, s)
  a.equal(records.length, 1)
  a.equal(records[0].history.length, 1)
  records = record(
    records,
    signal,
    { ...first, owner: 'PPC', status: 'Deferred', reason: 'Await coverage.' },
    s,
  )
  records = record(
    records,
    signal,
    { ...first, owner: 'ASO', status: 'Resolved', learning: 'No causal claim.', reason: 'Checked.' },
    s,
  )
  const restored = decode(JSON.stringify({ ...blank(), actions: records }))
  a.ok(!restored.corrupt)
  a.equal(restored.state.actions.length, 1)
  a.equal(restored.state.actions[0].history.length, 3)
  a.equal(restored.state.actions[0].history[1].old?.status, 'Draft')
  a.equal(restored.state.actions[0].owner, 'ASO')
  const t = buildTables(s, initial.filters, records)
  a.equal(t.activity_log.length, 3)
  a.equal(t.experiment_plans.length, 1)
  const held = list.find((i) => i.rule === 'R05')!
  a.throws(() => record([], held, { ...draft(held), plan, reason: 'Try planning' }, s))
})
test('T09 · late replay retains one logical action with its earlier view untouched', () => {
  const early = getSnapshot({ ...initial, mode: 'H2' }),
    late = getSnapshot({ ...initial, mode: 'H2', clock: 14 })
  const sig = calculateSignals(early)[0],
    d = { ...draft(sig), reason: 'Await mature feed.' }
  const first = record([], sig, d, early)
  const done = record(first, undefined, { ...d, status: 'Resolved', reason: 'Backfill complete.' }, late)
  a.equal(done.length, 1)
  a.equal(done[0].history.length, 2)
  a.equal(activeActions(done, early, initial.filters)[0].status, 'Draft')
  a.equal(activeActions(done, late, initial.filters)[0].status, 'Resolved')
  a.throws(() => record(done, sig, { ...d, status: 'Accepted' }, early))
  const log = buildTables(late, initial.filters, done)
  a.equal(log.signals.length, 1)
  a.equal(log.signals[0].id, sig.id)
  a.equal(log.signals[0].status, 'SUPERSEDED')
  a.equal(log.signals[0].replacement_id, late.histories[0].days[END].bi.id)
  a.equal(buildTables(early, initial.filters, done).superseded.length, 0)
})
test('T09 · sample board uses prior reports, never future decisions or duplicate suggestions', () => {
  const examples = rehearsal()
  a.equal(examples.length, 4)
  a.equal(examples.filter((r) => r.plan).length, 1)
  a.ok(examples.every((a) => a.source_id === 'sample-review' && a.report_date < END))
  a.ok(!decode(JSON.stringify({ ...blank(), actions: examples })).corrupt)
  const register = buildTables(s, initial.filters, examples).signal_history
  a.ok(register.some((row) => row.lifecycle === 'Expired'))
  a.equal(register.filter((row) => row.report_date === END).length, list.length)
  a.equal(new Set(register.map((row) => row.id)).size, register.length)
  const earlier = getSnapshot({ ...initial, filters: { ...initial.filters, day: '2027-01-09' } })
  a.equal(activeActions(examples, earlier, { ...initial.filters, day: earlier.day }).length, 0)
})
test('T10 · exported current scope, metadata, formulas, commas, newlines, UTF-8 and nulls', () => {
  const filter = { ...initial.filters, market: 'Germany', product: 'Sports' } as const
  const json = exportSnapshot(s, filter, [])
  a.equal(json.tables.ppc_daily.length, 56)
  a.ok(json.tables.ppc_daily.every((r) => r.market === 'Germany' && r.product === 'Sports'))
  a.equal(json.tables.ppc_daily.find((r) => r.report_date === END)?.clicks, null)
  a.equal(json.tables.signals.length, 1)
  a.equal(json.data_kind, 'synthetic')
  const text = csv([{ count: -3, reason: '=not_a_formula', value: null, label: 'A "line",\nnext €' }])
  a.ok(text.includes('"synthetic",-3,"\'=not_a_formula",,"A ""line"",\nnext €"'))
  a.equal(buildTables(s, { ...filter, role: 'PPC' }, []).app_daily.length, 0)
})
test('T13 · corrupt, invalid, unaudited or unknown versions fall back without an implicit write', () => {
  for (const r of [
    '{bad',
    '{}',
    'null',
    JSON.stringify({ ...blank(), version: 2 }),
    JSON.stringify({ ...blank(), settings: { ...initial, clock: 99 } }),
  ]) {
    a.ok(decode(r).corrupt)
  }
  a.ok(!decode(null).corrupt)
  const a1 = record([], list[0], { ...draft(list[0]), reason: 'Review scope.' }, s)[0]
  for (const actions of [[a1, a1], [{ ...a1, reason: 'History changed' }], [{ ...a1, owner: 'Other' }]]) {
    a.equal(decode(JSON.stringify({ ...blank(), actions })).corrupt, true)
  }
})
