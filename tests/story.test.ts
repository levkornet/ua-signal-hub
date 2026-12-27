import { strict as a } from 'node:assert'
import { test } from 'node:test'
import { ownerName, shift } from '../shared/domain'
import { calculateSignals, priorities, type Signal } from '../shared/engine'
import { getSnapshot } from '../shared/fixtures'
import { cpqe } from '../shared/metrics'
import { defaults, END, initial, type Case, type Filters, type Knobs } from '../shared/schema'
import {
  buildStory,
  businessRows,
  dayName,
  digest,
  nextEvent,
  partFor,
  reportLine,
  sourceHealth,
  teamBrief,
  typeLabel,
  usual,
  yourDay,
  type EvidenceTile,
  type Story,
} from '../shared/story'
import { changedValues, guided, outcome, told } from '../shared/whatif'

const meeting = getSnapshot(initial)
const history = (id: string) => meeting.histories.find((h) => h.scope.id === id)!
const story = (s: Signal) => buildStory(s, history(s.scope.id))
const signals = calculateSignals(meeting)
const byCase = (id: Case) => signals.find((s) => s.scope.id === id)!
const scoped = (f: Partial<Filters>) => calculateSignals(meeting, 8, { ...defaults, ...f })
const tile = (v: Story, id: string) => v.tiles.find((t) => t.id === id)!
const reading = (t: EvidenceTile) => [t.source, t.label, t.ref, t.now, t.delta, t.stance, t.tag]
// One case alone, the way the guided what-ifs and the demo read it: same engine, changed inputs only.
const see = (id: Case, knobs: Knobs = {}, clock = 8) => {
  const snap = getSnapshot({ ...initial, mode: id, focus: id, clock, tweaks: { [id]: knobs } })
  const h = snap.histories[0]
  return { h, list: calculateSignals(snap, clock, defaults).map((s) => ({ s, v: buildStory(s, h) })) }
}
const step = (id: string) => {
  const g = guided.find((x) => x.steps.some((s) => s.id === id))!
  const s = g.steps.find((x) => x.id === id)!
  const before = see(g.case)
  const after = see(g.case, s.knobs ?? {}, s.clock ?? 8)
  return { g, before, after, result: outcome(before.list, after.list) }
}

test('S01 · the digest is generated from the signals in scope and never invents an opportunity', () => {
  a.equal(
    digest(signals, story),
    'Spain Sports has a cross-channel discovery change to investigate before the upcoming event. UK Sports has a store conversion drop despite more visitors, and two reporting issues need to be resolved before using affected metrics.',
  )
  a.equal(
    digest(scoped({ role: 'Gaming' }), story),
    'Germany Gaming shows possible creative fatigue to check. Spain Gaming has a market estimate that moved without matching own traffic, and one reporting issue needs to be resolved before using affected metrics.',
  )
  a.equal(
    digest(scoped({ role: 'Measurement' }), story),
    'Spain Sports has rising exposure and branded search without matching outcomes. Two reporting issues need to be resolved before using affected metrics.',
  )
  a.notEqual(digest(scoped({ market: 'Spain' }), story), digest(signals, story))
  const baseline = calculateSignals(getSnapshot({ ...initial, mode: 'baseline' }))
  a.equal(baseline.length, 0)
  a.equal(
    digest(baseline, story),
    'No material changes detected in this scope. Nothing needs a decision today.',
  )
  a.match(digest([], story, false), /cannot be assessed yet\. Unknown is not a pass\.$/)
  a.deepEqual(
    priorities(signals, []).map((s) => s.scope.id),
    ['A', 'B', 'E'],
  )
})

test('S02 · case A shows the metric each channel actually contributes, with a stable metric as context', () => {
  const v = story(byCase('A'))
  a.equal(v.headline, 'Check readiness for the Solstice Cup')
  a.equal(v.where, 'Spain · Sports · BrandES · Solstice Cup')
  a.equal(v.urgency, 'Event confirmed for 17 Jan 2027, 19:00 CET')
  a.equal(v.strength.label, 'Strong evidence')
  a.deepEqual(
    v.chips.map((t) => t.id),
    ['interest', 'visitors', 'ctr'],
  )
  a.deepEqual(reading(tile(v, 'interest')), [
    'Paid Search',
    'Search interest index',
    '100',
    '145',
    '+45%',
    'supports',
    'Supports',
  ])
  a.deepEqual(reading(tile(v, 'visitors')), [
    'App Store (iOS)',
    'iOS store page visitors',
    '1,000',
    '1,260',
    '+26%',
    'supports',
    'Supports',
  ])
  a.deepEqual(reading(tile(v, 'ctr')), [
    'Paid Social',
    'Link click rate (CTR)',
    '1.4%',
    '1.4%',
    'no change',
    'context',
    'Context only',
  ])
  a.equal(tile(v, 'calendar').now, 'Confirmed · 17 Jan 2027, 19:00 CET')
  a.equal(tile(v, 'calendar').kind, 'Calendar')
  a.match(v.why, /consistent with the event timing\. That is not proof of incremental acquisition\.$/)
  a.deepEqual(
    v.parts.map((p) => [p.role, p.lead]),
    [
      ['PPC', true],
      ['Sports', false],
      ['ASO', false],
    ],
  )
  a.equal(v.parts[0].check, 'Verify the search theme and coverage behind the +45% rise.')
  a.match(v.parts[1].check, /approved creative, QA and measurement are ready\. No campaign change here\.$/)
  a.match(v.parts[2].check, /store page flow/)
  a.ok(!/increase spend|raise budget|scale/i.test(JSON.stringify(v)))
})

test('S03 · case B separates support, contrast and a possible explanation, with a labelled reference comparison', () => {
  const v = story(byCase('B'))
  a.equal(v.headline, 'Investigate why UK app visitors are not converting')
  a.deepEqual(reading(tile(v, 'conversion')).slice(2), [
    '32%',
    '20%',
    '−12 percentage points',
    'supports',
    'Supports',
  ])
  a.equal(tile(v, 'conversion').deltaShort, '−12 points')
  a.deepEqual(reading(tile(v, 'downloads')).slice(2), ['320', '250', '−21.9%', 'supports', 'Supports'])
  a.deepEqual(reading(tile(v, 'visitors')).slice(2), ['1,000', '1,250', '+25%', 'context', 'Contrast'])
  a.deepEqual(reading(tile(v, 'interest')).slice(2), ['100', '120', '+20%', 'context', 'Context only'])
  a.equal(tile(v, 'release').tag, 'Possible explanation')
  a.match(tile(v, 'release').note, /not a confirmed cause/)
  a.equal(
    v.illustration,
    'At the 32% reference rate, 1,250 visitors would be 400 downloads. The demo shows 250, 150 below that reference. This compares with the reference only. It is not proven lost downloads or a predicted recovery.',
  )
  a.deepEqual(
    v.parts.map((p) => p.role),
    ['ASO', 'PPC', 'Sports'],
  )
  a.ok(v.parts[0].lead && !v.parts[1].lead && !v.parts[2].lead)
})

test('S04 · case E is an explicit hold: counts, mapping check, withheld cost and separate platform events', () => {
  const v = story(byCase('E'))
  a.equal(v.headline, "Don't read the cost metric until the two reports reconcile")
  a.equal(v.strength.label, 'On hold')
  a.equal(v.hold, 'Event mapping: FAIL. 28 events apart (28%)')
  a.deepEqual(v.held, ['channel overlap review', 'funnel review', 'cost per verified acquisition'])
  a.equal(tile(v, 'canonical').now, '100')
  a.deepEqual(
    [tile(v, 'aligned').now, tile(v, 'aligned').delta, tile(v, 'aligned').tag],
    ['72', '28 events apart (28%)', 'Does not match'],
  )
  a.deepEqual([tile(v, 'mapping').now, tile(v, 'mapping').tag], ['FAIL', 'Check failed'])
  a.deepEqual(
    [tile(v, 'cost').label, tile(v, 'cost').now, tile(v, 'cost').stance],
    ['Cost per verified acquisition', 'Unavailable', 'missing'],
  )
  a.deepEqual([tile(v, 'platform').stance, tile(v, 'platform').tag], ['na', 'Kept separate'])
  a.equal(v.parts[0].role, 'Measurement')
  a.match(v.parts[0].check, /Do not move events to force a match\.$/)
  a.match(v.more, /Platform numbers may still differ for legitimate reasons\./)
  a.ok(!/CPQE/.test(JSON.stringify({ ...v, id: '' })))
})

test('S05 · every signal has a decision headline, two or three labelled chips, one lead and readable names', () => {
  a.deepEqual(
    signals.map((s) => [s.scope.id, s.rule, s.queue]),
    [
      ['A', 'R01', 'Review'],
      ['B', 'R02', 'Review'],
      ['C', 'R03', 'Review'],
      ['G', 'R07', 'Review'],
      ['D', 'R04', 'Review'],
      ['E', 'R05', 'Integrity'],
      ['F', 'R06', 'Integrity'],
      ['H', 'R08', 'Watch'],
    ],
  )
  for (const s of signals) {
    const v = story(s)
    a.ok(v.headline.length > 20 && !/R0\d|CPQE|_/.test(v.headline + v.where + v.why), v.headline)
    a.ok(v.chips.length >= 2 && v.chips.length <= 3, s.scope.id)
    for (const t of v.tiles) {
      a.ok(t.source && t.label && t.now && t.tag && t.rowId, s.scope.id + ' ' + t.id)
      a.ok(['supports', 'contradicts', 'context', 'missing', 'na'].includes(t.stance))
    }
    a.equal(v.parts.filter((p) => p.lead).length, 1)
    a.equal(v.parts[0].role, s.lead)
    a.ok(
      v.parts.every(
        (p) => p.check.length > 15 && p.why.length > 15 && p.check.startsWith(p.short.slice(0, 12)),
      ),
    )
    a.equal(v.why.split(/(?<=[.!?])\s+/).length <= 2, true)
    a.equal(v.due, shift(END, s.queue === 'Integrity' ? 1 : 2))
    a.equal(v.cta, s.queue === 'Watch' ? 'Log observation' : 'Create review draft')
  }
  const c = story(byCase('C'))
  a.deepEqual(reading(tile(c, 'frequency')).slice(2), ['2×', '3×', '+50%', 'supports', 'Supports'])
  a.deepEqual(reading(tile(c, 'ctr')).slice(2, 5), ['1.6%', '1%', '−37.5%'])
  const d = story(byCase('D'))
  a.equal(tile(d, 'range').kind, 'Modeled estimate')
  a.equal(tile(d, 'range').now, '2,800–3,600')
  a.equal(tile(d, 'observation').kind, 'Fictional observation')
  a.match(d.more, /Real competitor installs, spend and results are unknown\./)
  const g = story(byCase('G'))
  a.deepEqual(reading(tile(g, 'canonical')).slice(2), ['80', '82', '+2.5%', 'context', 'Contrast'])
  const f = story(byCase('F'))
  // An age against its limit is not a weekday comparison, so it has no reference value.
  a.deepEqual(
    [
      tile(f, 'source-ppc').ref,
      tile(f, 'source-ppc').now,
      tile(f, 'source-ppc').delta,
      tile(f, 'source-ppc').tag,
    ],
    [null, '60h old', 'limit 36h', 'Late data'],
  )
  a.match(tile(f, 'source-ppc').note, /unknown, not zero\.$/)
  a.equal(f.hold, 'Paid Search: 60h old, above the 36h limit')
  const h = story(byCase('H'))
  a.ok(h.chips.every((t) => t.stance === 'missing' && t.tag === 'Sample too small'))
  a.equal(h.strength.label, 'Weak evidence')
  a.deepEqual(['R01', 'R02', 'R05', 'R06', 'R08'].map(typeLabel), [
    'Shared demand',
    'Store conversion',
    'Reporting problem',
    'Late or missing data',
    'Small sample',
  ])
})

test('S06 · a role view names lead and supporting work and never hides a failed source it depends on', () => {
  const sports = scoped({ role: 'Sports' })
  a.deepEqual(
    sports.map((s) => s.scope.id),
    ['A', 'B', 'G', 'F'],
  )
  a.equal(yourDay(sports, 'Sports'), 'As Paid Social · Sports you support four of the four signals in view.')
  a.equal(
    yourDay(scoped({ role: 'ASO' }), 'ASO'),
    'As App Acquisition · ASO you lead three and support two of the five signals in view.',
  )
  a.equal(yourDay(signals, 'All'), '')
  a.equal(yourDay([], 'Gaming'), 'No signal in this scope needs Paid Social · Gaming today.')
  const mine = partFor(story(byCase('A')), 'Sports')!
  a.equal(mine.lead, false)
  a.match(mine.why, /event your campaigns are planned around/)
  a.equal(partFor(story(byCase('A')), 'All'), undefined)
  a.equal(partFor(story(byCase('A')), 'Gaming'), undefined)
  // Sports does not own the search feed, but the late search source behind its signals stays visible.
  const shown = meeting.histories.filter((h) => sports.some((s) => s.scope.id === h.scope.id))
  const health = sourceHealth(shown, END, sports, 'Sports')
  const search = health.find((g) => g.name === 'Paid Search')!
  a.equal(search.problem, '1 late')
  a.equal(search.mine, false)
  a.equal(search.age, 60)
  a.equal(health.find((g) => g.name === 'Paid Social')!.mine, true)
  // A group marked as the role's own says which feed in it the role is responsible for.
  a.deepEqual(
    health.filter((g) => g.mine).map((g) => [g.name, g.owned]),
    [
      ['Paid Social', ['Paid Social']],
      ['Market context', ['Event calendar']],
    ],
  )
  a.deepEqual(search.owned, [])
  const all = sourceHealth(meeting.histories, END, signals, 'All')
  a.ok(all.every((g) => !g.mine && g.owned.length === 0))
  a.deepEqual(
    all.map((g) => [g.name, g.problem]),
    [
      ['Paid Search', '1 late'],
      ['Paid Social', ''],
      ['App stores', ''],
      ['Business reporting', '1 mismatch'],
      ['Market context', ''],
    ],
  )
  a.ok(all.every((g) => !g.mine))
})

test('S07 · business context stays per scope, with N/A for failed checks and no totals', () => {
  const rows = businessRows(meeting.histories, END)
  a.equal(rows.length, 9)
  const row = (id: string) => rows.find((r) => r.h.scope.id === id)!
  a.deepEqual([row('A').spend, row('A').events, row('A').cost, row('A').conversion], [4000, 100, 40, 30])
  a.deepEqual([row('E').cost, row('E').costNote], [null, 'Mapping FAIL'])
  a.equal(Math.round(row('G').cost! * 100) / 100, 48.78)
  a.equal(row('B').conversion, 20)
  a.equal(row('H').conversion, null)
  a.ok(rows.every((r) => !('total' in r)))
  const event = nextEvent(meeting.histories, END, 8)!
  a.deepEqual(
    [event.h.scope.id, event.row.label, event.row.local_start],
    ['F', 'Ridge Series', '16 Jan 2027, 19:00 CET'],
  )
})

test('S08 · report wording and the plain-text team brief', () => {
  a.equal(dayName(END), 'Fri 15 Jan')
  // One name for the comparison everywhere: the usual weekday of the report day.
  a.equal(usual(END), 'usual Friday')
  a.equal(usual(shift(END, -1)), 'usual Thursday')
  a.equal(reportLine(END, 8), 'Report: Fri 15 Jan · Data as of Sat 16 Jan, 08:00 local')
  a.equal(reportLine(END, 14, true), 'Report: Fri 15 Jan 2027 · Data as of Sat 16 Jan 2027, 14:00 local')
  for (const clock of [8, 14, 22]) {
    const snap = getSnapshot({ ...initial, clock })
    const list = calculateSignals(snap, clock, defaults)
    const tell = (s: Signal) => buildStory(s, snap.histories.find((h) => h.scope.id === s.scope.id)!)
    const text = teamBrief(list, tell, { day: END, clock, filters: defaults, status: () => 'No review yet' })
    const lines = text.split('\n')
    a.equal(lines[0], 'UA SIGNAL HUB · TEAM BRIEF · SYNTHETIC DATA · NOT CONNECTED')
    a.equal(lines[1], reportLine(END, clock, true))
    a.equal(lines[2], 'Scope: All markets · All products · Working as: Whole team')
    a.equal(lines.filter((l) => /^\d\. /.test(l)).length, 8)
    for (const title of ['WHAT MATTERS TODAY', 'NEEDS REVIEW', 'DATA ISSUES', 'WATCH ONLY'])
      a.ok(lines.includes(title))
    a.ok(
      lines.includes(
        '   Lead · Paid Search · PPC: Verify the search theme and coverage behind the +45% rise.',
      ),
    )
    a.ok(lines.includes('   - Paid Search · Search interest index: 100 → 145 (+45%) [Supports]'))
    a.ok(lines.includes('   On hold: Event mapping: FAIL. 28 events apart (28%).'))
    a.match(text, /Nothing was sent, assigned or changed outside this browser\./)
    a.ok(!/R0\d\b|CPQE|undefined|null|NaN/.test(text))
  }
  const role = teamBrief(scoped({ role: 'Sports', market: 'Spain' }), story, {
    day: END,
    clock: 8,
    filters: { ...defaults, role: 'Sports', market: 'Spain' },
    status: () => 'Draft',
  })
  a.match(role, /Scope: Spain · All products · Working as: Paid Social · Sports/)
  a.match(role, /Review status: Draft/)
  a.equal(ownerName.Sports, 'Paid Social · Sports')
})

test('S09 · guided what-ifs change inputs only and the same rules recompute every outcome', () => {
  a.deepEqual(
    guided.map((g) => [g.id, g.case, g.steps.map((s) => s.id)]),
    [
      ['demand', 'A', ['A-search', 'A-stale']],
      ['store', 'B', ['B-downloads']],
      ['reports', 'E', ['E-counts', 'E-fix']],
      ['late', 'H2', ['H2-publish']],
    ],
  )
  // A: search interest at 110 is below the level that qualifies, so nothing is suggested.
  const search = step('A-search')
  a.equal(search.before.list[0].v.headline, 'Check readiness for the Solstice Cup')
  a.equal(search.after.list.length, 0)
  a.equal(search.result.title, 'Nothing requires attention now')
  const values = changedValues(search.before.h, search.after.h, END, search.g.watch)
  a.deepEqual(
    values.map((r) => [r.k, r.reference, r.before, r.after, r.changed]),
    [
      ['interest', '100', '145', '110', true],
      ['visitors', '1,000', '1,260', '1,260', false],
      ['ctr', '1.4%', '1.4%', '1.4%', false],
    ],
  )
  // A: late search data replaces the review with a hold. Missing is shown as N/A, never zero.
  const stale = step('A-stale')
  a.deepEqual(
    stale.after.list.map((x) => [x.s.rule, x.s.queue]),
    [['R06', 'Integrity']],
  )
  a.equal(stale.after.list[0].v.headline, 'Search data is late: do not read it as zero demand')
  a.deepEqual(stale.after.list[0].v.held, ['shared demand review', 'channel overlap review'])
  a.equal(stale.result.title, 'The review is replaced by a data issue')
  a.match(stale.result.text, /^No recommendation is made from unavailable data\./)
  a.equal(changedValues(stale.before.h, stale.after.h, END, ['interest'])[0].after, 'N/A')
  // B: the same visitors with 400 downloads convert at the reference rate, so the review clears.
  const store = step('B-downloads')
  a.equal(store.after.list.length, 0)
  a.deepEqual(
    changedValues(store.before.h, store.after.h, END, ['downloads', 'conversion']).map((r) => [
      r.before,
      r.after,
    ]),
    [
      ['250', '400'],
      ['20%', '32%'],
    ],
  )
})

test('S10 · a hold clears only when every check passes, and a late report is never read early', () => {
  // E: matching the counts alone leaves the mapping check failing, so cost stays unavailable.
  const counts = step('E-counts')
  a.deepEqual(
    counts.after.list.map((x) => x.s.rule),
    ['R05'],
  )
  a.equal(counts.after.list[0].v.hold, 'Event mapping: FAIL')
  a.equal(counts.result.title, 'Still on hold')
  a.equal(cpqe(counts.after.h.days[END].bi), null)
  a.equal(businessRows([counts.after.h], END)[0].costNote, 'Mapping FAIL')
  a.equal(changedValues(counts.before.h, counts.after.h, END, ['cpqe'])[0].after, 'N/A')
  // E: with the counts matched and the check passed, the hold clears and the cost is readable.
  const fix = step('E-fix')
  a.equal(fix.after.list.length, 0)
  a.equal(cpqe(fix.after.h.days[END].bi), 40)
  a.equal(changedValues(fix.before.h, fix.after.h, END, ['cpqe'])[0].after, '€40')
  // H2: at 08:00 the report is partial and held. The 14:00 report clears it for the same report day.
  const late = step('H2-publish')
  a.deepEqual(
    late.before.list.map((x) => [x.s.rule, x.v.headline, x.v.hold]),
    [['R06', 'Wait for the complete verified-outcome report', 'Business reporting: partial coverage']],
  )
  a.equal(late.before.list[0].v.chips[0].now, 'Partial coverage')
  a.equal(cpqe(late.before.h.days[END].bi), null)
  a.equal(late.after.list.length, 0)
  a.equal(Math.round(cpqe(late.after.h.days[END].bi)! * 100) / 100, 47.62)
  a.deepEqual(
    changedValues(late.before.h, late.after.h, END, late.g.watch).map((r) => [r.before, r.after]),
    [
      ['N/A', '84'],
      ['N/A', '84'],
      ['N/A', '€47.62'],
    ],
  )
  // No look-ahead: stories for an earlier report day do not change when the latest day is edited.
  const edited = getSnapshot({ ...initial, tweaks: { A: { search: 200 }, B: { downloads: 400 } } })
  const told = (snap: typeof meeting, day: string) =>
    JSON.stringify(
      calculateSignals(snap, 8, { ...defaults, day }).map((s) =>
        buildStory(s, snap.histories.find((h) => h.scope.id === s.scope.id)!),
      ),
    )
  for (const back of [1, 2, 7]) a.equal(told(edited, shift(END, -back)), told(meeting, shift(END, -back)))
  a.notEqual(told(edited, END), told(meeting, END))
})

test('S11 · each card shows the metrics that explain its own rule, from the right source, never a generic substitute', () => {
  const chips = (id: Case) =>
    story(byCase(id)).chips.map((c) => [c.source, c.label, c.ref, c.now, c.delta, c.tag].join(' | '))
  a.deepEqual(chips('A'), [
    'Paid Search | Search interest index | 100 | 145 | +45% | Supports',
    'App Store (iOS) | iOS store page visitors | 1,000 | 1,260 | +26% | Supports',
    'Paid Social | Link click rate (CTR) | 1.4% | 1.4% | no change | Context only',
  ])
  // Store conversion is a rate: it moves in percentage points and comes from the store feed alone.
  a.deepEqual(chips('B'), [
    'App Store (iOS) | Store page conversion | 32% | 20% | −12 percentage points | Supports',
    'App Store (iOS) | First-time downloads | 320 | 250 | −21.9% | Supports',
    'App Store (iOS) | iOS store page visitors | 1,000 | 1,250 | +25% | Contrast',
  ])
  // Channel overlap is read from social impressions and branded search against the verified outcome.
  a.deepEqual(chips('G'), [
    'Paid Social | Social impressions | 80,000 | 112,000 | +40% | Supports',
    'Paid Search | Branded search index | 100 | 130 | +30% | Supports',
    'Business reporting | Verified acquisition events | 80 | 82 | +2.5% | Contrast',
  ])
  // A market estimate is a modeled range, not an actual count.
  a.deepEqual(chips('D'), [
    'Market estimate | Estimated downloads, modeled range | 1,800–2,200 | 2,800–3,600 | midpoint +60% | Supports',
    'Visibility survey | Visibility index | 100 | 125 | +25% | Supports direction',
    'App Store (iOS) | iOS store page visitors | 1,000 | 1,020 | +2% | Contrast',
  ])
  // The reporting hold shows the independent count as the reference, never a platform total.
  a.deepEqual(chips('E'), [
    'Business reporting | Verified acquisition events, independent report |  | 100 |  | Reference count',
    'Business reporting | Matched feed, same definition |  | 72 | 28 events apart (28%) | Does not match',
    'Business reporting | Event mapping check |  | FAIL |  | Check failed',
  ])
  for (const id of ['B', 'G', 'D', 'E'] as Case[])
    a.ok(!chips(id).some((c) => /click rate|CTR/i.test(c)), id + ' has no generic CTR chip')
  // Sources are never chained into one total: every chip names exactly one source group.
  for (const s of signals)
    for (const c of story(s).chips)
      a.ok(c.source && !/total|combined|blended/i.test(c.source + c.label), s.scope.id)
})

// The outcome as the lab and the demo show it: the compared value behind it, then the applied step's condition.
const explained = (id: string) => {
  const g = guided.find((x) => x.steps.some((s) => s.id === id))!
  const s = g.steps.find((x) => x.id === id)!
  const before = see(g.case)
  const after = see(g.case, s.knobs ?? {}, s.clock ?? 8)
  const fact = told(changedValues(before.h, after.h, END, [s.tell])[0], END, s.plain)
  const { title, text } = outcome(before.list, after.list, fact, s.needs)
  return [title, text]
}
test('S12 · an outcome names the value that changed, and the condition it quotes is the rule’s own threshold', () => {
  a.deepEqual(explained('A-search'), [
    'Nothing requires attention now',
    'Search interest index: now 110, +10% against the usual Friday (100). It was 145, +45%. This review needs search interest at least 25% above the usual level, so the two sources no longer agree.',
  ])
  a.deepEqual(explained('B-downloads'), [
    'Nothing requires attention now',
    'Store page conversion: now 32%, level with the usual Friday (32%). It was 20%, −12 percentage points. This review needs conversion at least 5 percentage points below the usual level, so the store page no longer stands out.',
  ])
  // Late data: no value is quoted as if it were known, and the role that can fix it is named.
  a.deepEqual(explained('A-stale'), [
    'The review is replaced by a data issue',
    'No recommendation is made from unavailable data. Paid Search: 60h old, above the 36h limit. Paid Search · PPC leads the fix.',
  ])
  // A hold that stays says what still blocks it. The gap is read on its own, not against a weekday.
  a.deepEqual(explained('E-counts'), [
    'Still on hold',
    'Gap between the two reports: now 0%. It was 28%. Still blocked by: Event mapping: FAIL. A hold clears only when every check passes.',
  ])
  a.deepEqual(explained('E-fix'), [
    'Nothing requires attention now',
    'Cost per verified acquisition: now readable at €40, level with the usual Friday. It was withheld. Both reports count the same events and the mapping check passes, so the hold is lifted.',
  ])
  a.deepEqual(explained('H2-publish'), [
    'Nothing requires attention now',
    'Cost per verified acquisition: now readable at €47.62, level with the usual Friday. It was withheld. The complete report replaces the hold, and its values qualify on their own.',
  ])
  // The quoted conditions are the engine's thresholds, tested one unit either side.
  const rules = (id: Case, knobs: Knobs) => see(id, knobs).list.map((x) => x.s.rule)
  a.deepEqual(rules('A', { search: 124 }), [], 'search 24% above the usual level does not qualify')
  a.deepEqual(rules('A', { search: 125 }), ['R01'], 'search 25% above the usual level qualifies')
  a.deepEqual(rules('B', { downloads: 338 }), [], 'conversion 4.96 points down does not qualify')
  a.deepEqual(rules('B', { downloads: 337 }), ['R02'], 'conversion 5.04 points down qualifies')
  // An outcome reached without a guided step still gets a truthful, more general sentence.
  const free = (id: Case, knobs: Knobs, k: 'interest' | 'conversion') => {
    const before = see(id),
      after = see(id, knobs)
    return outcome(before.list, after.list, told(changedValues(before.h, after.h, END, [k])[0], END)).text
  }
  a.equal(
    free('A', { search: 125 }, 'interest'),
    'Search interest index: now 125, +25% against the usual Friday (100). It was 145, +45%. The changed input does not cross a condition of this review.',
  )
  a.equal(
    free('B', { downloads: 338 }, 'conversion'),
    'Store page conversion: now 27.04%, −4.96 percentage points against the usual Friday (32%). It was 20%, −12 percentage points. The earlier item no longer meets its conditions.',
  )
  // Unknown is never worded as a number, and an unchanged value produces no sentence at all.
  const stale = see('A', { stale: true })
  a.equal(
    told(changedValues(see('A').h, stale.h, END, ['interest'])[0], END),
    'Search interest index: now unavailable. It was 145.',
  )
  a.equal(told(changedValues(see('A').h, see('A').h, END, ['interest'])[0], END), '')
})
