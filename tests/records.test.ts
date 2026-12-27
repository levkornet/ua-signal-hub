import { strict as a } from 'node:assert'
import { test } from 'node:test'
import { END } from '../shared/schema'
import {
  attachOutcome,
  blank3,
  buildBrief,
  canMove,
  decode3,
  draftFrom,
  evidenceChanged,
  followUpReports,
  initial3,
  measure,
  RecordError,
  partnersFor,
  followUpReadTime,
  recordReadTime,
  auditTimeLabel,
  reportsFor,
  sampleRecords,
  saveRecord,
  storageKey3,
  transition,
  type BusinessDecision,
  type DecisionRecord,
  type RecordContext,
} from '../shared/v3'

const brief = buildBrief(initial3)
const [d1, d2] = brief.decisions
let tick = 0
const ctx = (over: Partial<RecordContext> = {}): RecordContext => ({
  snapshotId: brief.snapshotId,
  asOf: d1.asOf,
  lens: brief.lens,
  now: new Date(Date.parse('2027-01-16T08:00:00.000Z') + 1000 * tick++).toISOString(),
  ...over,
})
const one = (rs: DecisionRecord[], id = d1.id) => rs.find((r) => r.id === id)!

test('R01 · one click saves the default draft from the decision', () => {
  const rs = saveRecord([], d1, {}, ctx())
  const r = one(rs)
  a.equal(rs.length, 1)
  a.equal(r.id, d1.id)
  a.equal(r.state, 'draft')
  a.equal(r.nextStep, d1.myNextAction)
  a.equal(r.due, d1.deadline.date)
  a.equal(r.ownerRole, d1.ownerRole)
  a.deepEqual(r.atSave, d1.current)
  a.equal(r.evidenceVersion, d1.evidenceVersion)
  a.equal(r.origin, 'local')
  a.equal(r.data_kind, 'synthetic')
  a.equal(r.history.length, 1)
  const e = r.history[0]
  a.equal(e.event, 'Draft saved')
  a.equal(e.actor, 'Sports', 'Sports lens acts as Sports')
  a.equal(e.asOf, d1.asOf)
  a.equal(e.evidenceVersion, d1.evidenceVersion)
  a.equal(e.snapshotId, brief.snapshotId)
  // Whole-team lens records the owner as actor.
  a.equal(saveRecord([], d1, {}, ctx({ lens: 'All' }))[0].history[0].actor, d1.ownerRole)
  // draftFrom is a preview: no audit entry until saved.
  a.equal(draftFrom(d1, ctx()).history.length, 0)
})

test('R02 · dedup by decision ID, no-op saves and one entry per change', () => {
  let rs = saveRecord([], d1, {}, ctx())
  rs = saveRecord(rs, d1, {}, ctx())
  a.equal(rs.length, 1)
  a.equal(one(rs).history.length, 1, 'identical save adds nothing')
  rs = saveRecord(rs, d1, { note: 'Asked ASO in the stand-up.' }, ctx())
  rs = saveRecord(rs, d1, { ownerRole: 'Measurement', due: '2027-01-18' }, ctx())
  a.equal(rs.length, 1)
  const r = one(rs)
  a.deepEqual(
    r.history.map((h) => h.event),
    ['Draft saved', 'Updated', 'Updated'],
  )
  a.match(r.history[2].note, /due date, owner/)
  a.equal(r.ownerRole, 'Measurement')
  a.equal(r.history[2].actor, 'Sports')
  a.equal(new Set(r.history.map((h) => h.id)).size, 3)
  rs = saveRecord(rs, d2, {}, ctx())
  a.equal(rs.length, 2)
  a.equal(rs[0].id, d2.id, 'newest first')
})

test('R03 · validation rejects bad input with a readable message', () => {
  const cases: [Parameters<typeof saveRecord>[2], RegExp][] = [
    [{ due: '2027-01-14' }, /on or after the report day/],
    [{ due: 'tomorrow' }, /./],
    [{ nextStep: '   ' }, /Write a next step/],
    [{ nextStep: 'x'.repeat(201) }, /under 200/],
    [{ note: 'x'.repeat(501) }, /under 500/],
    [{ ownerRole: 'Finance' as never }, /known owner/],
  ]
  for (const [patch, msg] of cases) a.throws(() => saveRecord([], d1, patch, ctx()), msg)
  a.throws(() => saveRecord([], d1, { extra: 1 } as never, ctx()))
  a.throws(() => saveRecord([], d1, {}, ctx({ asOf: 'not a time' })), RecordError)
  // The boundaries are accepted.
  a.equal(saveRecord([], d1, { due: END, nextStep: 'x'.repeat(200), note: 'y'.repeat(500) }, ctx()).length, 1)
})

test('R04 · state path, rejected moves and reopen', () => {
  let rs = saveRecord([], d1, {}, ctx())
  a.throws(() => transition(rs, d1.id, 'reviewed', ctx()), /draft; it can only move to open or dismissed/)
  a.throws(() => transition(rs, d1.id, 'reopen', ctx()), RecordError)
  a.throws(() => transition(rs, d1.id, 'draft', ctx()), RecordError)
  a.throws(() => transition(rs, 'BD:Z:2027-01-15', 'open', ctx()), /Save the decision/)
  rs = transition(rs, d1.id, 'open', ctx())
  a.throws(() => transition(rs, d1.id, 'open', ctx()), RecordError)
  a.throws(() => transition(rs, d1.id, 'draft', ctx()), RecordError)
  rs = transition(rs, d1.id, 'reviewed', ctx(), 'Page release checked.')
  a.equal(one(rs).state, 'reviewed')
  a.equal(one(rs).outcome, null, 'reviewed alone carries no outcome')
  a.throws(() => saveRecord(rs, d1, { note: 'edit' }, ctx()), /Reopen this record/)
  a.throws(() => transition(rs, d1.id, 'dismissed', ctx()), RecordError)
  rs = transition(rs, d1.id, 'reopen', ctx())
  a.equal(one(rs).state, 'open')
  rs = transition(rs, d1.id, 'dismissed', ctx())
  rs = transition(rs, d1.id, 'reopen', ctx())
  a.deepEqual(
    one(rs).history.map((h) => h.event),
    ['Draft saved', 'Opened', 'Reviewed', 'Reopened', 'Dismissed', 'Reopened'],
  )
  a.equal(one(rs).history[2].note, 'Page release checked.')
  a.ok(canMove('draft', 'open') && !canMove('draft', 'reviewed') && canMove('reviewed', 'reopen'))
  a.ok(!decode3(JSON.stringify({ ...blank3(initial3), records: rs }), initial3).corrupt)
})

test('R05 · evidence versions are kept and a later save records the new one', () => {
  let rs = saveRecord([], d1, {}, ctx())
  const changed: BusinessDecision = {
    ...d1,
    evidenceVersion: d1.evidenceVersion + '-b',
    current: { ...d1.current, cpa: 70 },
  }
  a.ok(evidenceChanged(one(rs), changed))
  a.ok(!evidenceChanged(one(rs), d1))
  rs = saveRecord(rs, changed, {}, ctx({ snapshotId: 'SNAP-2' }))
  const r = one(rs)
  a.equal(r.history.length, 2, 'evidence change alone is an update')
  a.equal(r.history[0].evidenceVersion, d1.evidenceVersion, 'old entry intact')
  a.equal(r.history[1].evidenceVersion, changed.evidenceVersion)
  a.equal(r.history[1].snapshotId, 'SNAP-2')
  a.match(r.history[1].note, /Evidence changed/)
  a.equal(r.evidenceVersion, d1.evidenceVersion, 'record keeps the version it was saved against')
  a.deepEqual(r.atSave, d1.current, 'atSave is not rewritten')
  a.ok(!evidenceChanged(r, changed))
  // No edits from a view that predates the last saved entry.
  a.throws(
    () => saveRecord(rs, d1, { note: 'old view' }, ctx({ asOf: '2027-01-15T07:00:00.000Z' })),
    /predates/,
  )
})

test('R06 · outcomes attach with an audit entry and never change the state', () => {
  let rs = saveRecord([], d1, {}, ctx())
  const rep = reportsFor(one(rs))[0]
  a.ok(rep, 'ES1 has a follow-up')
  const o = measure(one(rs), rep)
  a.throws(
    () => attachOutcome(rs, d1.id, o, ctx()),
    /^RecordError: Mark this decision as open before comparing it with a later report\.$/,
  )
  rs = transition(rs, d1.id, 'open', ctx())
  rs = attachOutcome(rs, d1.id, o, ctx())
  a.equal(one(rs).state, 'open')
  // Demo timeline: the outcome sits on the follow-up read time (23 Jan, 08:00 Madrid); later steps follow it.
  const measured = one(rs).history.at(-1)!
  a.equal(measured.asOf, followUpReadTime(rep.reportDate, 'ES1'))
  a.equal(measured.asOf, '2027-01-23T07:00:00.000Z')
  a.equal(one(rs).history[0].asOf, d1.asOf)
  rs = transition(rs, d1.id, 'reviewed', ctx())
  a.equal(one(rs).history.at(-1)!.asOf, measured.asOf, 'reviewed after reading the report')
  a.ok(
    one(rs).history.every((h, i, l) => i === 0 || h.asOf >= l[i - 1].asOf),
    'timeline in order',
  )
  rs = transition(rs, d1.id, 'reopen', ctx())
  a.equal(one(rs).outcome?.verdict, o.verdict)
  a.equal(one(rs).history.at(-1)!.event, 'Reopened')
  a.ok(one(rs).history.some((h) => h.event === 'Outcome measured'))
  a.equal(saveRecord(rs, d1, { note: 'Edited from the 16 Jan view.' }, ctx()).length, 1, 'still editable')
  a.equal(attachOutcome(rs, d1.id, o, ctx()), rs, 'same outcome twice is a no-op')
  a.throws(() => attachOutcome(rs, d1.id, { ...o, reportDate: '2027-01-15' }, ctx()), /later report/)
  a.throws(() => attachOutcome(rs, d1.id, { ...o, verdict: 'great' as never }, ctx()), /valid measurement/)
  a.throws(
    () => attachOutcome(rs, d1.id, { ...o, verdict: 'blocked' }, ctx()),
    /valid measurement/,
    'blocked with a cost',
  )
  rs = transition(rs, d1.id, 'dismissed', ctx())
  a.throws(() => attachOutcome(rs, d1.id, o, ctx()), /Reopen/)
})

test('R07 · a manual note or review alone is not a measured improvement', () => {
  let rs = saveRecord([], d1, { note: 'Cost is better now, fixed it.' }, ctx())
  rs = transition(rs, d1.id, 'open', ctx())
  rs = transition(rs, d1.id, 'reviewed', ctx(), 'Improved after the page fix.')
  const r = one(rs)
  a.equal(r.outcome, null)
  a.ok(!r.history.some((h) => h.event === 'Outcome measured'))
  // Hand-adding an outcome without the audit entry is rejected on load.
  const forged = { ...r, outcome: measure(r, reportsFor(r)[0]) }
  a.ok(decode3(JSON.stringify({ ...blank3(initial3), records: [forged] }), initial3).corrupt)
})

test('R08 · decode: corrupt, unknown version, duplicates and edited state fall back to blank', () => {
  a.deepEqual(decode3(null, initial3), { state: blank3(initial3), corrupt: false })
  const good = saveRecord([], d1, {}, ctx())
  const ok = JSON.stringify({ ...blank3(initial3), records: good, followUps: ['FU:A:2027-01-22'] })
  const back = decode3(ok, initial3)
  a.ok(!back.corrupt)
  a.deepEqual(back.state.records, good)
  const r = good[0]
  for (const raw of [
    '{bad',
    'null',
    '{}',
    '[]',
    JSON.stringify({ ...blank3(initial3), version: 2 }),
    JSON.stringify({ ...blank3(initial3), version: 4 }),
    JSON.stringify({ ...blank3(initial3), settings: { ...initial3, clock: 99 } }),
    JSON.stringify({ ...blank3(initial3), records: [r, r] }),
    JSON.stringify({ ...blank3(initial3), records: [{ ...r, state: 'reviewed' }] }),
    JSON.stringify({ ...blank3(initial3), records: [{ ...r, history: [] }] }),
    JSON.stringify({ ...blank3(initial3), records: [{ ...r, id: 'BD:B:' + END }] }),
    JSON.stringify({ ...blank3(initial3), records: [{ ...r, due: '2027-01-01' }] }),
    JSON.stringify({ ...blank3(initial3), records: [{ ...r, atSave: { ...r.atSave, cpa: 'x' } }] }),
    JSON.stringify({ ...blank3(initial3), followUps: ['x', 'x'] }),
  ]) {
    const out = decode3(raw, initial3)
    a.ok(out.corrupt, raw.slice(0, 60))
    a.deepEqual(out.state, blank3(initial3))
  }
  a.equal(storageKey3, 'ua-signal-hub-v3')
})

test('R09 · sample records are earlier-day examples, valid, measured by the rules', () => {
  const s = sampleRecords()
  a.ok(s.length >= 2 && s.length <= 3)
  const live = new Set(brief.decisions.map((d) => d.id))
  for (const r of s) {
    a.equal(r.origin, 'sample')
    a.ok(r.reportDate < END, 'never the report day')
    a.ok(!live.has(r.id), 'never a live decision ID')
    a.ok(r.history.every((h) => h.asOf < '2027-01-16T07:00:01.000Z'))
  }
  const reviewed = s.filter((r) => r.state === 'reviewed' && r.outcome)
  a.ok(reviewed.length >= 1)
  for (const r of reviewed) {
    const rep = followUpReports().find((f) => f.id === r.outcome!.reportId)!
    a.deepEqual(r.outcome, measure(r, rep), 'outcome is computed by measure, not hand-written')
  }
  const labels = Object.fromEntries(
    buildBrief({
      ...initial3,
      filters: { ...initial3.filters, market: 'All', product: 'All', role: 'All' },
    }).scopes.map((k) => [k.scope.id, k.scope.label]),
  )
  for (const r of s) a.equal(r.scopeLabel, labels[r.scopeId], 'label from the engine')
  a.ok(s.some((r) => r.scopeLabel === 'UK · Gaming · New app page'))
  for (const r of s)
    for (const h of r.history.filter((x) => x.event === 'Outcome measured'))
      a.equal(h.asOf, followUpReadTime(r.outcome!.reportDate, r.scopeId))
  for (const r of s) a.equal(r.history[0].asOf, recordReadTime(r), 'saved at its own report read time')
  const uk = s.find((r) => r.scopeId === 'UK3')!
  a.equal(auditTimeLabel(uk, uk.history[0]), '9 Jan, 08:00 GMT')
  a.equal(
    auditTimeLabel(s.find((r) => r.scopeId === 'DE2')!, { asOf: '2027-01-16T07:00:00.000Z' }),
    '16 Jan, 08:00 CET',
  )
  a.ok(!decode3(JSON.stringify({ ...blank3(initial3), records: s }), initial3).corrupt)
  // Samples do not block saving today's decisions.
  a.equal(saveRecord(s, d1, {}, ctx()).length, s.length + 1)
  a.deepEqual(sampleRecords(), s, 'deterministic')
})

// ---- Browser store, with a fake origin-private file system and window ----
type Files = Map<string, string>
function fakeBrowser(files: Files, opts: { embedded?: boolean; noStorage?: boolean } = {}) {
  const dir = {
    async getFileHandle(name: string, o?: { create?: boolean }) {
      if (!files.has(name) && !o?.create) throw new DOMException('missing', 'NotFoundError')
      return {
        getFile: async () => ({ text: async () => files.get(name) ?? '' }),
        createWritable: async () => {
          let buf = ''
          return {
            write: async (s: string) => void (buf += s),
            close: async () => void files.set(name, buf),
            abort: async () => {},
          }
        },
      }
    },
  }
  const win: Record<string, unknown> = { history: { state: null, replaceState() {} } }
  win.self = win
  win.top = opts.embedded ? {} : win
  Object.assign(globalThis, { window: win })
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      storage: {
        getDirectory: async () => {
          if (opts.noStorage) throw new Error('blocked')
          return dir
        },
      },
    },
  })
}
const FILE = storageKey3 + '.json'

test('R10 · store: first open seeds samples, saves, detects another tab, keeps V2 untouched', async () => {
  const { openStore3 } = await import('../client/src/v3/store')
  const files: Files = new Map([['ua-signal-hub-demo-v1.json', 'V2 copy']])
  fakeBrowser(files)
  const s = await openStore3(initial3)
  a.equal(s.kind, 'browser')
  a.ok(!s.corrupt)
  a.deepEqual(s.state.records, sampleRecords())
  a.ok(!files.has(FILE), 'opening writes nothing')
  const next = { ...s.state, records: saveRecord(s.state.records, d1, {}, ctx()) }
  await s.save(next)
  a.deepEqual(decode3(files.get(FILE)!, initial3).state, next)
  // Writes are serialized; the last state wins.
  const later = { ...next, followUps: ['FU:ES1:2027-01-22'] }
  await Promise.all([s.save(next), s.save(later)])
  a.deepEqual(JSON.parse(files.get(FILE)!).followUps, ['FU:ES1:2027-01-22'])
  // Another tab writes: this tab refuses to overwrite it.
  files.set(FILE, JSON.stringify(blank3(initial3)))
  a.ok(await s.changedElsewhere())
  await a.rejects(s.save(next), /Another tab/)
  a.equal(files.get(FILE), JSON.stringify(blank3(initial3)))
  a.equal(files.get('ua-signal-hub-demo-v1.json'), 'V2 copy')
  const reopened = await openStore3(initial3)
  a.deepEqual(reopened.state, blank3(initial3), 'saved copy, not samples, on later opens')
})

test('R11 · store: corrupt copy is never overwritten silently; embedded and blocked fall back', async () => {
  const { openStore3 } = await import('../client/src/v3/store')
  const files: Files = new Map([[FILE, '{broken']])
  fakeBrowser(files)
  const s = await openStore3(initial3)
  a.ok(s.corrupt)
  a.deepEqual(s.state, blank3(initial3), 'no samples over a corrupt copy')
  await a.rejects(s.save(blank3(initial3)), /Nothing was written/)
  a.equal(files.get(FILE), '{broken')
  await s.save(blank3(initial3), { recover: true })
  a.ok(!decode3(files.get(FILE)!, initial3).corrupt)
  a.ok([...files.entries()].some(([k, v]) => k.startsWith(storageKey3 + '-recovery-') && v === '{broken'))
  await s.save({ ...blank3(initial3), followUps: ['x'] })
  a.deepEqual(JSON.parse(files.get(FILE)!).followUps, ['x'], 'normal saves resume after recovery')
  fakeBrowser(new Map(), { embedded: true })
  const m = await openStore3(initial3)
  a.equal(m.kind, 'memory')
  await m.save(m.state)
  fakeBrowser(new Map(), { noStorage: true })
  a.equal((await openStore3(initial3)).kind, 'tab')
})

test('R12 · a blocked follow-up is logged as blocked, never as an outcome measured', () => {
  const hold = buildBrief({ ...initial3, filters: { ...initial3.filters, role: 'All' } }).decisions.find(
    (x) => x.scope.id === 'ES3',
  )!
  let rs = saveRecord([], hold, {}, ctx({ asOf: hold.asOf }))
  rs = transition(rs, hold.id, 'open', ctx({ asOf: hold.asOf }))
  const r = one(rs, hold.id)
  const o = measure(r, reportsFor(r)[0])
  rs = attachOutcome(rs, hold.id, o, ctx({ asOf: hold.asOf }))
  const last = one(rs, hold.id).history.at(-1)!
  a.equal(last.event, 'Follow-up blocked')
  a.match(last.note, /follow-up blocked: evidence still on hold\. Cost not read/)
  a.ok(!one(rs, hold.id).history.some((h) => h.event === 'Outcome measured'))
  a.equal(one(rs, hold.id).outcome?.status, 'blocked')
  // Forged: a blocked verdict with a measured status, or a measured status without a cost, is rejected.
  a.throws(() => attachOutcome(rs, hold.id, { ...o, status: 'measured' }, ctx()), /valid measurement/)
  a.throws(
    () => attachOutcome(rs, hold.id, { ...o, verdict: 'improved', status: 'not_readable' }, ctx()),
    /valid measurement/,
  )
  a.ok(!decode3(JSON.stringify({ ...blank3(initial3), records: rs }), initial3).corrupt)
  // Immature: 'Follow-up read'. Measured: 'Outcome measured'.
  const uk2 = buildBrief({
    ...initial3,
    filters: { ...initial3.filters, market: 'All', product: 'All', role: 'All' },
  }).decisions.find((x) => x.scope.id === 'UK2')!
  let r2 = saveRecord([], uk2, {}, ctx({ asOf: uk2.asOf }))
  r2 = transition(r2, uk2.id, 'open', ctx({ asOf: uk2.asOf }))
  r2 = attachOutcome(r2, uk2.id, measure(r2[0], reportsFor(r2[0])[0]), ctx({ asOf: uk2.asOf }))
  a.equal(r2[0].history.at(-1)!.event, 'Follow-up read')
  let r3 = transition(saveRecord([], d1, {}, ctx()), d1.id, 'open', ctx())
  r3 = attachOutcome(r3, d1.id, measure(r3[0], reportsFor(r3[0])[0]), ctx())
  a.equal(r3[0].history.at(-1)!.event, 'Outcome measured')
})

test('R13 · partners: every role with a check except the owner, with the decision lead when owner differs', () => {
  a.equal(d1.ownerRole, 'ASO')
  const checkOwners = d1.checks.map((c) => c.owner)
  // Saved with the default owner (the lead): never lists itself.
  const asLead = saveRecord([], d1, {}, ctx())[0]
  a.ok(!asLead.partners.includes(asLead.ownerRole))
  a.deepEqual(
    asLead.partners,
    [...new Set(checkOwners)].filter((r) => r !== 'ASO'),
  )
  // Saved with Sports as owner: Sports is not its own partner and ASO (the lead) is included, first.
  const asSports = saveRecord([], d1, { ownerRole: 'Sports' }, ctx())[0]
  a.equal(asSports.ownerRole, 'Sports')
  a.ok(!asSports.partners.includes('Sports'))
  a.equal(asSports.partners[0], 'ASO')
  for (const r of checkOwners) if (r !== 'Sports') a.ok(asSports.partners.includes(r), r)
  // Changing the owner later recomputes the list.
  let rs = saveRecord([], d1, {}, ctx())
  rs = saveRecord(rs, d1, { ownerRole: 'Measurement' }, ctx())
  a.deepEqual(rs[0].partners, partnersFor(d1, 'Measurement'))
  a.ok(rs[0].partners.includes('ASO') && !rs[0].partners.includes('Measurement'))
  // Pure rule on a constructed decision.
  const fake = {
    ownerRole: 'ASO' as const,
    checks: [
      { owner: 'ASO' as const, kind: 'lead' as const, text: '' },
      { owner: 'Sports' as const, kind: 'partner' as const, text: '' },
      { owner: 'PPC' as const, kind: 'partner' as const, text: '' },
    ],
  }
  a.deepEqual(partnersFor(fake, 'ASO'), ['Sports', 'PPC'])
  a.deepEqual(partnersFor(fake, 'Sports'), ['ASO', 'PPC'])
  a.deepEqual(partnersFor(fake, 'Measurement'), ['ASO', 'Sports', 'PPC'])
})
