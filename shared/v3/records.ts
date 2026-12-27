// Local decision records for V3. Browser-local only: nobody is notified and nothing is shared.
//
// One state path:  draft -> open -> reviewed,  plus  draft | open -> dismissed,
//                  and reviewed | dismissed -> open through 'reopen'.
// Every change appends one audit entry with the actor, the read time (asOf), the evidence version and the
// snapshot it was made against. Entries are never rewritten. One record per decision ID, never two.
// A record keeps the evidence version and outcome numbers (atSave) it was first saved against; a later save
// against changed evidence records the new version in its own audit entry.
// Reviewed means a person looked at it. It never implies improvement: only a measured outcome can say that.
import { z } from 'zod'
import { cases, daySchema, roles, settingsSchema, type Case, type Role, type Settings } from '../schema'
import { iso as isoTime, localDateTime, readTime, scopeFor } from '../domain'
import { scopeRef } from './business'
import { followUpReadTime, followUpReports, measure } from './followup'
import type {
  AuditEntry,
  BusinessDecision,
  DecisionRecord,
  Lens,
  MeasuredOutcome,
  OutcomeNumbers,
  Persisted3,
  RecordState,
} from './types'

export const storageKey3 = 'ua-signal-hub-v3'
export const RECORDS_VERSION = 3 as const
export interface RecordContext {
  snapshotId: string
  /** ISO read time of the brief the user is looking at. */
  asOf: string
  lens: Lens
  /** Wall-clock ISO time for the audit entry. Defaults to now; tests pass a fixed value. */
  now?: string
}
export type RecordPatch = Partial<Pick<DecisionRecord, 'nextStep' | 'due' | 'ownerRole' | 'note'>>

export const LIMITS = { nextStep: 200, note: 500, transitionNote: 300 } as const
export const actorFor = (lens: Lens, owner: Role): Role => (lens === 'All' ? owner : lens)

// ---- Schemas ----
const num = z.number().finite().nullable()
const iso = z.iso.datetime()
const text = (max: number) => z.string().max(max)
const roleSchema = z.enum(roles)
export const outcomeNumbersSchema = z
  .object({ cpa: num, acquisitions: num, spend: num, quality: num })
  .strict()
export const measuredOutcomeSchema = z
  .object({
    verdict: z.enum(['improved', 'worsened', 'inconclusive', 'blocked']),
    reason: text(200).min(1),
    reportId: z.string().min(1),
    reportLabel: z.string().min(1),
    reportDate: daySchema,
    basis: z.enum(['follow_up_report', 'test_result']),
    comparison: z.enum(['previous_state', 'comparable_control']),
    before: outcomeNumbersSchema,
    after: outcomeNumbersSchema,
    control: outcomeNumbersSchema.nullable(),
    volume: num,
    materiality: z
      .object({
        threshold: z.string().min(1),
        met: z.boolean(),
        state: z.enum(['met', 'not_met', 'not_assessable']),
        reason: z.string(),
      })
      .strict(),
    status: z.enum(['measured', 'not_readable', 'blocked']),
    statusLabel: z.string().min(1),
    qualityState: z.enum(['held', 'improved', 'declined', 'unknown']),
    confidence: z.enum(['low', 'medium', 'high']),
    limitations: z.array(z.string().min(1)).min(1),
    formula: z.string().min(1),
  })
  .strict()
  .superRefine((o, ctx) => {
    if ((o.verdict === 'blocked') !== (o.status === 'blocked'))
      ctx.addIssue({ code: 'custom', message: 'Blocked verdict and status disagree' })
    if (o.status === 'measured' && o.after.cpa === null)
      ctx.addIssue({ code: 'custom', message: 'A measured outcome needs a cost' })
    if (o.materiality.met !== (o.materiality.state === 'met'))
      ctx.addIssue({ code: 'custom', message: 'Criterion state disagrees' })
    if ((o.verdict === 'improved' || o.verdict === 'worsened') && o.status !== 'measured')
      ctx.addIssue({ code: 'custom', message: 'Only a measured outcome can improve or worsen' })
    if (o.verdict === 'blocked' && o.after.cpa !== null)
      ctx.addIssue({ code: 'custom', message: 'A blocked outcome cannot carry a cost' })
    if (o.verdict === 'improved' && o.qualityState === 'declined')
      ctx.addIssue({ code: 'custom', message: 'Quality decline cannot be improved' })
  })
const events = [
  'Draft saved',
  'Opened',
  'Updated',
  'Outcome measured',
  'Follow-up read',
  'Follow-up blocked',
  'Reviewed',
  'Dismissed',
  'Reopened',
] as const
/** Audit events written by attachOutcome, by outcome status. Only 'measured' is an outcome measured. */
export const outcomeEvent: Record<MeasuredOutcome['status'], AuditEntry['event']> = {
  measured: 'Outcome measured',
  not_readable: 'Follow-up read',
  blocked: 'Follow-up blocked',
}
export const isFollowUpEvent = (e: AuditEntry['event']) =>
  e === 'Outcome measured' || e === 'Follow-up read' || e === 'Follow-up blocked'
export const auditEntrySchema = z
  .object({
    id: z.string().min(1),
    at: iso,
    asOf: iso,
    event: z.enum(events),
    actor: roleSchema,
    note: text(1000),
    evidenceVersion: z.string().min(1),
    snapshotId: z.string().min(1),
  })
  .strict()
const dispositions = [
  'efficiency_risk',
  'funnel_blocker',
  'opportunity',
  'measurement_hold',
  'watch',
  'healthy',
] as const
const states = ['draft', 'open', 'reviewed', 'dismissed'] as const
export const decisionRecordSchema = z
  .object({
    id: z.string().regex(/^BD:[A-Z0-9]+:\d{4}-\d{2}-\d{2}$/),
    data_kind: z.literal('synthetic'),
    scopeId: z.enum(cases),
    scopeLabel: z.string().min(1),
    reportDate: daySchema,
    title: z.string().min(1),
    label: z.string().min(1),
    disposition: z.enum(dispositions),
    ownerRole: roleSchema,
    partners: z.array(roleSchema),
    nextStep: z.string().trim().min(1).max(LIMITS.nextStep),
    due: daySchema,
    note: text(LIMITS.note),
    state: z.enum(states),
    measurementPlan: z.string(),
    successCriterion: z.string(),
    stopCondition: z.string(),
    atSave: outcomeNumbersSchema,
    evidenceVersion: z.string().min(1),
    snapshotId: z.string().min(1),
    outcome: measuredOutcomeSchema.nullable(),
    origin: z.enum(['local', 'sample']),
    history: z.array(auditEntrySchema).min(1),
  })
  .strict()
  .superRefine((r, ctx) => {
    if (r.id !== 'BD:' + r.scopeId + ':' + r.reportDate)
      ctx.addIssue({ code: 'custom', message: 'Record identity does not match its scope and report day' })
    if (r.due < r.reportDate) ctx.addIssue({ code: 'custom', message: 'Due date before the report day' })
    if (new Set(r.history.map((h) => h.id)).size !== r.history.length)
      ctx.addIssue({ code: 'custom', message: 'Repeated audit entry' })
    if (replayState(r.history) !== r.state)
      ctx.addIssue({ code: 'custom', message: 'State does not match the audit trail' })
    if (r.history[0].event !== 'Draft saved')
      ctx.addIssue({ code: 'custom', message: 'Audit trail must start with the saved draft' })
    if (r.history[0].evidenceVersion !== r.evidenceVersion)
      ctx.addIssue({ code: 'custom', message: 'Saved evidence version does not match the first entry' })
    if ((r.outcome !== null) !== r.history.some((h) => isFollowUpEvent(h.event)))
      ctx.addIssue({ code: 'custom', message: 'Outcome without an audit entry' })
    if (r.outcome && r.outcome.reportDate <= r.reportDate)
      ctx.addIssue({ code: 'custom', message: 'Outcome report must follow the decision report' })
  })
export const persisted3Schema = z
  .object({
    version: z.literal(RECORDS_VERSION),
    settings: settingsSchema,
    records: z.array(decisionRecordSchema),
    followUps: z.array(z.string().min(1)),
  })
  .strict()
  .superRefine(({ records, followUps }, ctx) => {
    if (new Set(records.map((r) => r.id)).size !== records.length)
      ctx.addIssue({ code: 'custom', message: 'Two records for one decision' })
    if (new Set(followUps).size !== followUps.length)
      ctx.addIssue({ code: 'custom', message: 'Repeated follow-up report' })
  })

/** The state an audit trail ends in. Used to reject stored records whose state was edited by hand. */
export function replayState(history: Pick<AuditEntry, 'event'>[]): RecordState | null {
  let s: RecordState | null = null
  for (const h of history) {
    if (h.event === 'Draft saved') s = s ?? 'draft'
    else if (h.event === 'Opened' || h.event === 'Reopened') s = 'open'
    else if (h.event === 'Reviewed') s = 'reviewed'
    else if (h.event === 'Dismissed') s = 'dismissed'
  }
  return s
}

export const blank3 = (settings: Settings): Persisted3 => ({
  version: 3,
  settings,
  records: [],
  followUps: [],
})
/** Decode the saved file. Null means nothing saved yet. Anything invalid falls back to blank with corrupt: true. */
export function decode3(raw: string | null, settings: Settings): { state: Persisted3; corrupt: boolean } {
  if (raw === null) return { state: blank3(settings), corrupt: false }
  try {
    return { state: persisted3Schema.parse(JSON.parse(raw)) as Persisted3, corrupt: false }
  } catch {
    return { state: blank3(settings), corrupt: true }
  }
}

// ---- Building and saving ----
const nums = (o: Partial<OutcomeNumbers> | undefined): OutcomeNumbers => {
  const v = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : null)
  return { cpa: v(o?.cpa), acquisitions: v(o?.acquisitions), spend: v(o?.spend), quality: v(o?.quality) }
}
/** Report-day outcome numbers of a decision (its `current` values). Missing values are null, never 0. */
export function currentOf(d: BusinessDecision): OutcomeNumbers {
  return nums(d.current)
}

/**
 * Partners of a saved record: every role with a check on the decision except the saved owner, with the
 * decision lead first whenever the owner is someone else. The owner is never listed as its own partner.
 */
export function partnersFor(d: Pick<BusinessDecision, 'ownerRole' | 'checks'>, owner: Role): Role[] {
  const all = [d.ownerRole, ...(d.checks ?? []).map((c) => c.owner)]
  return all.filter((r, i) => r !== owner && all.indexOf(r) === i)
}

/**
 * The default record a single click saves: the lens's next step, the decision deadline and owner.
 * Its history is empty: `saveRecord` adds the first audit entry. Useful as a form preview.
 */
export function draftFrom(d: BusinessDecision, ctx: RecordContext): DecisionRecord {
  return {
    id: d.id,
    data_kind: 'synthetic',
    scopeId: d.scope.id,
    scopeLabel: d.scope.label,
    reportDate: d.reportDate,
    title: d.title,
    label: d.label,
    disposition: d.businessDisposition,
    ownerRole: d.ownerRole,
    partners: partnersFor(d, d.ownerRole),
    nextStep: d.myNextAction.slice(0, LIMITS.nextStep),
    due: d.deadline.date < d.reportDate ? d.reportDate : d.deadline.date,
    note: '',
    state: 'draft',
    measurementPlan: d.measurementPlan,
    successCriterion: d.successCriterion,
    stopCondition: d.stopCondition,
    atSave: currentOf(d),
    evidenceVersion: d.evidenceVersion,
    snapshotId: ctx.snapshotId,
    outcome: null,
    origin: 'local',
    history: [],
  }
}

export class RecordError extends Error {
  override name = 'RecordError'
}
const fail = (message: string): never => {
  throw new RecordError(message)
}
const patchSchema = z
  .object({
    nextStep: z
      .string()
      .trim()
      .min(1, 'Write a next step.')
      .max(LIMITS.nextStep, `Keep the next step under ${LIMITS.nextStep} characters.`),
    due: daySchema,
    ownerRole: z.enum(roles, 'Choose a known owner.'),
    note: z.string().trim().max(LIMITS.note, `Keep the note under ${LIMITS.note} characters.`),
  })
  .partial()
  .strict()
function checkClock(prev: DecisionRecord | undefined, ctx: RecordContext) {
  if (!iso.safeParse(ctx.asOf).success) fail('The read time is not a valid date and time.')
  if (!ctx.snapshotId) fail('A snapshot is required.')
  // Outcome entries sit on the follow-up report's read time, and steps taken after reading a report inherit
  // it. Only the user's own read times before any follow-up set the clock that an edit may not predate.
  const firstOutcome = prev?.history.find((h) => isFollowUpEvent(h.event))?.asOf
  const last = prev?.history
    .filter((h) => !isFollowUpEvent(h.event) && (!firstOutcome || h.asOf < firstOutcome))
    .at(-1)
  if (last && ctx.asOf < last.asOf)
    fail('This view predates a saved decision. Move to the latest read time to edit it.')
}
function entry(
  r: DecisionRecord,
  event: AuditEntry['event'],
  note: string,
  ctx: RecordContext,
  evidenceVersion: string,
  asOf?: string,
): AuditEntry {
  // Demo timeline: the view's read time, or later when a follow-up report was already read.
  const latest = r.history.reduce((m, h) => (h.asOf > m ? h.asOf : m), ctx.asOf)
  return {
    id: 'LOG:' + r.id + ':' + (r.history.length + 1),
    at: ctx.now ?? new Date().toISOString(),
    asOf: asOf ?? latest,
    event,
    actor: actorFor(ctx.lens, r.ownerRole),
    note,
    evidenceVersion,
    snapshotId: ctx.snapshotId,
  }
}
/** The evidence version of the latest audit entry. Compare with a decision to see if evidence moved. */
export const latestEvidence = (r: DecisionRecord) => r.history.at(-1)?.evidenceVersion ?? r.evidenceVersion
export const evidenceChanged = (r: DecisionRecord, d: BusinessDecision) =>
  latestEvidence(r) !== d.evidenceVersion
const put = (records: DecisionRecord[], r: DecisionRecord) => [r, ...records.filter((x) => x.id !== r.id)]
const fieldLabels: Record<keyof RecordPatch, string> = {
  nextStep: 'next step',
  due: 'due date',
  ownerRole: 'owner',
  note: 'note',
}

/** Create the draft or update it. One record per decision ID, with an audit entry per change. */
export function saveRecord(
  records: DecisionRecord[],
  d: BusinessDecision,
  patch: RecordPatch,
  ctx: RecordContext,
): DecisionRecord[] {
  const parsed = patchSchema.safeParse(patch)
  if (!parsed.success) fail(parsed.error.issues[0]?.message ?? 'Check the record fields.')
  const p = parsed.data!
  const prev = records.find((r) => r.id === d.id)
  checkClock(prev, ctx)
  if (prev && (prev.state === 'reviewed' || prev.state === 'dismissed'))
    fail('Reopen this record before editing it.')
  if (prev && (prev.scopeId !== d.scope.id || prev.reportDate !== d.reportDate))
    fail('Record identity changed.')
  const base = prev ?? draftFrom(d, ctx)
  const merged: DecisionRecord = { ...base, ...p }
  const next: DecisionRecord = { ...merged, partners: partnersFor(d, merged.ownerRole) }
  if (next.due < next.reportDate) fail('Choose a due date on or after the report day.')
  if (!prev) {
    const first = { ...next, history: [] }
    const e = entry(
      first,
      'Draft saved',
      next.note ? 'Note: ' + next.note : 'Default next step saved.',
      ctx,
      d.evidenceVersion,
    )
    return put(records, decisionRecordSchema.parse({ ...first, history: [e] }) as DecisionRecord)
  }
  const changed = (Object.keys(fieldLabels) as (keyof RecordPatch)[]).filter((k) => next[k] !== prev[k])
  const moved = evidenceChanged(prev, d)
  if (!changed.length && !moved) return records
  const parts: string[] = []
  if (changed.length) parts.push('Changed ' + changed.map((k) => fieldLabels[k]).join(', ') + '.')
  if (moved) parts.push('Evidence changed from ' + latestEvidence(prev) + ' to ' + d.evidenceVersion + '.')
  const e = entry(next, 'Updated', parts.join(' '), ctx, d.evidenceVersion)
  return put(
    records,
    decisionRecordSchema.parse({ ...next, history: [...prev.history, e] }) as DecisionRecord,
  )
}

/** Allowed moves. Anything else is rejected with a clear message. */
export const moves: Record<RecordState, Partial<Record<RecordState | 'reopen', AuditEntry['event']>>> = {
  draft: { open: 'Opened', dismissed: 'Dismissed' },
  open: { reviewed: 'Reviewed', dismissed: 'Dismissed' },
  reviewed: { reopen: 'Reopened' },
  dismissed: { reopen: 'Reopened' },
}
export const canMove = (from: RecordState, to: RecordState | 'reopen') => !!moves[from][to]
const stateWords: Record<RecordState, string> = {
  draft: 'a draft',
  open: 'open',
  reviewed: 'reviewed',
  dismissed: 'dismissed',
}
export function transition(
  records: DecisionRecord[],
  id: string,
  to: RecordState | 'reopen',
  ctx: RecordContext,
  note = '',
): DecisionRecord[] {
  const prev = records.find((r) => r.id === id) ?? fail('Save the decision before changing its state.')
  checkClock(prev, ctx)
  const event = moves[prev.state][to]
  if (!event) {
    const allowed = Object.keys(moves[prev.state]).join(' or ')
    fail(`This record is ${stateWords[prev.state]}; it can only move to ${allowed}.`)
  }
  const clean = note.trim()
  if (clean.length > LIMITS.transitionNote) fail(`Keep the note under ${LIMITS.transitionNote} characters.`)
  const state: RecordState = to === 'reopen' ? 'open' : to
  const next = { ...prev, state }
  const e = entry(next, event!, clean, ctx, latestEvidence(prev))
  return put(
    records,
    decisionRecordSchema.parse({ ...next, history: [...prev.history, e] }) as DecisionRecord,
  )
}

/**
 * Store a measured outcome on an open or reviewed record. The state does not change: a person still decides
 * whether it is reviewed. The audit entry sits on the follow-up report's read time.
 */
export function attachOutcome(
  records: DecisionRecord[],
  id: string,
  outcome: MeasuredOutcome,
  ctx: RecordContext,
): DecisionRecord[] {
  const prev = records.find((r) => r.id === id) ?? fail('Save the decision before measuring it.')
  checkClock(prev, ctx)
  if (prev.state === 'dismissed') fail('Reopen this record before measuring it.')
  if (prev.state === 'draft') fail('Mark this decision as open before comparing it with a later report.')
  const o = measuredOutcomeSchema.safeParse(outcome)
  if (!o.success) fail('This outcome is not a valid measurement.')
  if (outcome.reportDate <= prev.reportDate) fail('A follow-up must come from a later report.')
  if (prev.outcome && JSON.stringify(prev.outcome) === JSON.stringify(o.data)) return records
  const next = { ...prev, outcome: o.data as MeasuredOutcome }
  const e = entry(
    next,
    outcomeEvent[o.data!.status],
    outcome.reportLabel +
      ': ' +
      (o.data!.status === 'measured' ? outcome.verdict : o.data!.statusLabel.toLowerCase()) +
      '. ' +
      outcome.reason,
    ctx,
    latestEvidence(prev),
    followUpReadTime(outcome.reportDate, prev.scopeId),
  )
  return put(
    records,
    decisionRecordSchema.parse({ ...next, history: [...prev.history, e] }) as DecisionRecord,
  )
}

// ---- Demo timeline helpers for the interface ----
/** The read time to act on a record from: its report's next morning at the given clock, local to its market. */
export const recordReadTime = (r: Pick<DecisionRecord, 'scopeId' | 'reportDate'>, clock = 8) =>
  isoTime(readTime(r.reportDate, scopeFor(r.scopeId).market, clock))
/** Demo-time label for an audit entry, local to the record's market, e.g. '16 Jan, 08:00 CET'. */
export const auditTimeLabel = (r: Pick<DecisionRecord, 'scopeId'>, e: Pick<AuditEntry, 'asOf'>) =>
  localDateTime(e.asOf, scopeFor(r.scopeId).market).replace(/ \d{4},/, ',')

// ---- Seeded examples from an earlier report day ----
export const SAMPLE_DAY = '2027-01-08'
const label = (id: Case) => scopeRef(scopeFor(id)).label
type Seed = Omit<DecisionRecord, 'history' | 'outcome' | 'state' | 'data_kind' | 'origin' | 'snapshotId'>
const seeds: Seed[] = [
  {
    id: 'BD:DE2:' + SAMPLE_DAY,
    scopeId: 'DE2',
    scopeLabel: label('DE2'),
    reportDate: SAMPLE_DAY,
    title: 'Check why cost rose on the app path',
    label: 'Efficiency risk',
    disposition: 'efficiency_risk',
    ownerRole: 'Sports',
    partners: ['Measurement'],
    nextStep: 'Check the matched traffic path and pause nothing until outcomes mature.',
    due: '2027-01-11',
    note: '',
    measurementPlan: 'Compare cost and verified acquisitions on the next matched Friday cohort.',
    successCriterion: 'Cost falls at least 10% with at least 50 mature acquisitions and quality held.',
    stopCondition: 'Stop reading the comparison if reconciliation, maturity or quality checks fail.',
    atSave: { cpa: 60, acquisitions: 50, spend: 3000, quality: 39 },
    evidenceVersion: 'sample-8jan-DE2',
  },
  {
    id: 'BD:ES4:' + SAMPLE_DAY,
    scopeId: 'ES4',
    scopeLabel: label('ES4'),
    reportDate: SAMPLE_DAY,
    title: 'Confirm the store page before the weekend',
    label: 'Watch',
    disposition: 'watch',
    ownerRole: 'ASO',
    partners: ['Gaming'],
    nextStep: 'Confirm the eligible store page is live on iOS and Android.',
    due: '2027-01-12',
    note: '',
    measurementPlan: 'Recheck store conversion on the next matched Friday.',
    successCriterion: 'Store conversion stays within 2 points of its baseline.',
    stopCondition: 'Stop if the store page source is stale.',
    atSave: { cpa: 45, acquisitions: 140, spend: 6300, quality: 38 },
    evidenceVersion: 'sample-8jan-ES4',
  },
  {
    id: 'BD:UK3:' + SAMPLE_DAY,
    scopeId: 'UK3',
    scopeLabel: label('UK3'),
    reportDate: SAMPLE_DAY,
    title: 'Collect more outcomes before judging cost',
    label: 'Watch',
    disposition: 'watch',
    ownerRole: 'Measurement',
    partners: ['Gaming'],
    nextStep: 'Collect another week of mature outcomes before reading cost.',
    due: '2027-01-15',
    note: 'Too few acquisitions to read. Recheck next week.',
    measurementPlan: 'Read cost only once at least 50 mature acquisitions exist.',
    successCriterion: 'At least 50 mature verified acquisitions.',
    stopCondition: 'Stop if the web path changes.',
    atSave: { cpa: 50, acquisitions: 12, spend: 600, quality: null },
    evidenceVersion: 'sample-8jan-UK3',
  },
]
const sampleCtx = (lens: Lens, asOf: string, now: string): RecordContext => ({
  snapshotId: 'SAMPLE-' + SAMPLE_DAY,
  asOf,
  lens,
  now,
})
/** The synthetic decision a seed was saved from. Only used to build sample records through saveRecord. */
function seedDecision(s: Seed): BusinessDecision {
  return {
    id: s.id,
    businessDisposition: s.disposition,
    scope: { id: s.scopeId, label: s.scopeLabel },
    reportDate: s.reportDate,
    title: s.title,
    label: s.label,
    ownerRole: s.ownerRole,
    partners: s.partners,
    myNextAction: s.nextStep,
    deadline: { date: s.due, label: '', reason: '' },
    measurementPlan: s.measurementPlan,
    successCriterion: s.successCriterion,
    stopCondition: s.stopCondition,
    evidenceVersion: s.evidenceVersion,
    current: s.atSave,
    checks: s.partners.map((owner) => ({ owner, kind: 'partner', text: '' })),
  } as unknown as BusinessDecision
}
/** Seeded examples from earlier reports, marked origin 'sample'. Never decisions on the report day. */
export function sampleRecords(): DecisionRecord[] {
  const [g, c, h] = seeds
  const read8 = (x: Seed) => recordReadTime(x)
  const read15 = (x: Seed) => recordReadTime({ scopeId: x.scopeId, reportDate: '2027-01-15' })
  let rs: DecisionRecord[] = []
  // Germany Sports: saved, opened, measured against the 15 Jan follow-up, then reviewed.
  rs = saveRecord(rs, seedDecision(g), {}, sampleCtx('Sports', read8(g), '2027-01-09T08:05:00.000Z'))
  rs = transition(rs, g.id, 'open', sampleCtx('Sports', read8(g), '2027-01-09T08:06:00.000Z'))
  const draftG = rs.find((r) => r.id === g.id)!
  const report = followUpReports().find((f) => f.scopeId === 'DE2' && f.follows === SAMPLE_DAY)!
  rs = attachOutcome(
    rs,
    g.id,
    measure(draftG, report),
    sampleCtx('Sports', read15(g), '2027-01-16T08:02:00.000Z'),
  )
  rs = transition(
    rs,
    g.id,
    'reviewed',
    sampleCtx('Sports', read15(g), '2027-01-16T08:04:00.000Z'),
    'Cost back under target on mature volume.',
  )
  // Spain Gaming: saved and opened, not measured yet.
  rs = saveRecord(rs, seedDecision(c), {}, sampleCtx('ASO', read8(c), '2027-01-09T08:12:00.000Z'))
  rs = transition(rs, c.id, 'open', sampleCtx('ASO', read8(c), '2027-01-09T08:13:00.000Z'))
  // UK Gaming new app page: dismissed as too small to read.
  rs = saveRecord(
    rs,
    seedDecision(h),
    { note: h.note },
    sampleCtx('Measurement', read8(h), '2027-01-09T08:20:00.000Z'),
  )
  rs = transition(
    rs,
    h.id,
    'dismissed',
    sampleCtx('Measurement', read8(h), '2027-01-09T08:21:00.000Z'),
    'Sample too small to act on.',
  )
  return rs.map((r) => ({ ...r, origin: 'sample' as const }))
}
