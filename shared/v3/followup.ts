// The "Verify" step: synthetic follow-up reports and the predefined measurement rules.
//
// Every report here is an invented, explicitly labelled fixture. Nothing is live.
//
// measure(record, report) is pure arithmetic with these rules, applied in order:
// 1. The report must follow the record: same scope and `follows` equal to the record's report day.
// 2. Blocked: outcome mapping is not PASS, or mature verified acquisitions do not equal the matched count.
//    No cost is read (after.cpa is null).
// 3. Inconclusive, no cost: the follow-up cohort is not mature, or there are no mature verified acquisitions.
// 4. Cost = matched spend ÷ mature verified acquisitions. Zero or missing denominators give null, never 0
//    or Infinity.
// 5. Reference: the record's numbers at save (previous state) or, for a test result, the comparable control
//    measured the same way. No readable reference cost is inconclusive.
// 6. Materiality: the cost change is at least 10% AND at least 50 mature verified acquisitions sit behind
//    the after value (and behind the control, when there is one). Otherwise inconclusive.
// 7. Quality rate = quality completed ÷ quality eligible, only when the quality cohort is mature and has at
//    least 50 eligible acquisitions. A change of 5 points or more is a decline or an improvement, otherwise
//    held; unreadable on either side is unknown.
// 8. Verdict: material cost fall with quality held or improved = improved. A quality decline or unknown
//    quality prevents improved (inconclusive, said in limitations). Material cost rise = worsened. Cost
//    within the threshold but a quality decline on enough volume = worsened. Otherwise inconclusive.
// 9. Confidence: blocked and inconclusive are low. Improved or worsened: high with a control and at least 100
//    acquisitions on each side, medium with at least 100 acquisitions or a control, low otherwise.
// 10. Limitations always say the data is synthetic; a before/after reading does not show the recorded step caused it.
// Status: 'measured' when a cost was read, 'not_readable' when it was not (immature, no denominator or no
// reference), 'blocked' while evidence is on hold. The criterion is met, not met or not assessable; for a
// blocked follow-up the criterion is the dependency (mapping passes and counts agree), not the cost change.
// A manual note or a reviewed state alone is never a measured improvement: only this function sets a verdict.
import { iso, readTime, scopeFor } from '../domain'
import type { Case, N } from '../schema'
import type { DecisionRecord, FollowUpReport, MeasuredOutcome, OutcomeNumbers, Verdict } from './types'

export const THRESHOLDS = {
  costChangePct: 10,
  minVolume: 50,
  qualityPoints: 5,
  minQualityCohort: 50,
} as const
export const MATERIALITY_TEXT = 'Cost change of at least 10% with at least 50 mature verified acquisitions'
/** The primary criterion while evidence is on hold: the dependency itself, not a cost change. */
export const DEPENDENCY_TEXT = 'Outcome mapping passes and verified equals matched counts'
export const STATUS_LABEL: Record<MeasuredOutcome['status'], string> = {
  measured: 'Outcome measured',
  not_readable: 'Follow-up read: outcome not readable yet',
  blocked: 'Follow-up blocked: evidence still on hold',
}
type Criterion = MeasuredOutcome['materiality']
const crit = (state: Criterion['state'], reason: string, threshold = MATERIALITY_TEXT): Criterion => ({
  threshold,
  met: state === 'met',
  state,
  reason,
})
const statusOf = (status: MeasuredOutcome['status']) => ({ status, statusLabel: STATUS_LABEL[status] })

export const REPORT_DAY = '2027-01-15'
export const FOLLOW_DAY = '2027-01-22'
const SAMPLE_DAY = '2027-01-08'

/** When a follow-up report is read on the demo timeline: the next day, 08:00 local to the scope's market. */
export const followUpReadTime = (reportDate: string, scopeId: Case) =>
  iso(readTime(reportDate, scopeFor(scopeId).market))
const short = (day: string) =>
  String(Number(day.slice(8, 10))) +
  ' ' +
  ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][
    Number(day.slice(5, 7)) - 1
  ]

type Fixture = Omit<FollowUpReport, 'id' | 'label' | 'data_kind' | 'comparison' | 'control' | 'reportDate'> &
  Partial<Pick<FollowUpReport, 'control' | 'reportDate'>>
function report(f: Fixture): FollowUpReport {
  const reportDate = f.reportDate ?? (f.follows === SAMPLE_DAY ? REPORT_DAY : FOLLOW_DAY)
  const test = f.basis === 'test_result'
  return {
    id: (test ? 'TR:' : 'FU:') + f.scopeId + ':' + reportDate,
    label: (test ? 'Synthetic test result · ' : 'Synthetic follow-up report · ') + short(reportDate),
    data_kind: 'synthetic',
    scopeId: f.scopeId,
    follows: f.follows,
    reportDate,
    basis: f.basis,
    comparison: test ? 'comparable_control' : 'previous_state',
    spend: f.spend,
    verified: f.verified,
    matched: f.matched,
    mature: f.mature,
    mapping: f.mapping,
    qualityEligible: f.qualityEligible,
    qualityCompleted: f.qualityCompleted,
    qualityMature: f.qualityMature,
    control: test ? (f.control ?? null) : null,
  }
}
const base = {
  follows: REPORT_DAY,
  basis: 'follow_up_report' as const,
  mature: true,
  mapping: 'PASS' as const,
}
const FIXTURES: FollowUpReport[] = [
  // ES1 app funnel: cost back near target on mature volume, quality held. Improved.
  report({
    ...base,
    scopeId: 'ES1',
    spend: 4600,
    verified: 100,
    matched: 100,
    qualityEligible: 100,
    qualityCompleted: 41,
    qualityMature: true,
  }),
  // ES2 event theme: bounded validation test against a comparable control cell. Improved vs control.
  report({
    ...base,
    scopeId: 'ES2',
    basis: 'test_result',
    spend: 3000,
    verified: 90,
    matched: 90,
    qualityEligible: 90,
    qualityCompleted: 37,
    qualityMature: true,
    control: { spend: 2900, verified: 72, qualityEligible: 72, qualityCompleted: 29 },
  }),
  // ES3 web path: counts still differ and mapping still fails. Blocked.
  report({
    ...base,
    scopeId: 'ES3',
    spend: 3700,
    verified: 100,
    matched: 80,
    mapping: 'FAIL',
    qualityEligible: null,
    qualityCompleted: null,
    qualityMature: false,
  }),
  // UK1 gaming app: spend kept rising while outcomes fell. Worsened.
  report({
    ...base,
    scopeId: 'UK1',
    spend: 8400,
    verified: 84,
    matched: 84,
    qualityEligible: 84,
    qualityCompleted: 34,
    qualityMature: true,
  }),
  // UK2 sports web: counts now match but the cohort is not mature yet. Inconclusive, no cost read.
  report({
    ...base,
    scopeId: 'UK2',
    spend: 4500,
    verified: 102,
    matched: 102,
    mature: false,
    qualityEligible: 102,
    qualityCompleted: 30,
    qualityMature: false,
  }),
  // UK3 gaming web: too few acquisitions to read a change. Inconclusive.
  report({
    ...base,
    scopeId: 'UK3',
    spend: 700,
    verified: 16,
    matched: 16,
    qualityEligible: 16,
    qualityCompleted: 5,
    qualityMature: true,
  }),
  // DE1 gaming app: cost moved inside the materiality threshold, quality unchanged. Inconclusive.
  report({
    ...base,
    scopeId: 'DE1',
    spend: 4300,
    verified: 118,
    matched: 118,
    qualityEligible: 118,
    qualityCompleted: 36,
    qualityMature: true,
  }),
  // Sample: DE2 follow-up of the 8 Jan example record, read on the 15 Jan report. Improved.
  report({
    ...base,
    follows: SAMPLE_DAY,
    scopeId: 'DE2',
    spend: 3060,
    verified: 61,
    matched: 61,
    qualityEligible: 61,
    qualityCompleted: 23,
    qualityMature: true,
  }),
]

/** Every synthetic follow-up report or test result in the demo. Deterministic. */
export function followUpReports(): FollowUpReport[] {
  return structuredClone(FIXTURES)
}
/** Reports that follow this record: same scope, following its report day. */
export function reportsFor(record: Pick<DecisionRecord, 'scopeId' | 'reportDate'>): FollowUpReport[] {
  return followUpReports().filter((r) => r.scopeId === record.scopeId && r.follows === record.reportDate)
}

// ---- Arithmetic ----
const finite = (x: N | undefined): x is number => typeof x === 'number' && Number.isFinite(x)
/** a ÷ b, or null when either is missing or the denominator is zero or negative. */
export function ratio(a: N | undefined, b: N | undefined): N {
  if (!finite(a) || !finite(b) || b <= 0) return null
  return a / b
}
const round = (x: N, d = 2): N => (x === null ? null : Math.round(x * 10 ** d) / 10 ** d)
/** Quality rate in %, only for a mature cohort with enough eligible acquisitions. */
export function qualityRate(eligible: N, completed: N, mature: boolean): N {
  if (!mature || !finite(eligible) || eligible < THRESHOLDS.minQualityCohort) return null
  const r = ratio(completed, eligible)
  return r === null ? null : round(100 * r, 1)
}
const eur = (x: N) =>
  x === null ? 'N/A' : '€' + x.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const int = (x: N) => (x === null ? 'N/A' : x.toLocaleString('en-GB'))
const pct = (x: number) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(1) + '%'
const pts = (x: number) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(1) + ' points'

const SYNTHETIC = 'Synthetic data and fixed rules; not a real campaign result.'
const BEFORE_AFTER =
  'Before and after comparison only: it does not show that the recorded step caused the change.'
const CONTROL =
  'Compared with a comparable control cell; the cells may still differ, so it does not prove the recorded step caused the difference.'

/** Classify a record against a later matured report using predefined measurements. Pure arithmetic. */
export function measure(record: DecisionRecord, report: FollowUpReport): MeasuredOutcome {
  if (
    report.scopeId !== record.scopeId ||
    report.follows !== record.reportDate ||
    report.reportDate <= record.reportDate
  )
    throw new Error('This report does not follow this decision.')
  const before: OutcomeNumbers = { ...record.atSave }
  const controlled = report.comparison === 'comparable_control'
  const limitations = [SYNTHETIC, controlled ? CONTROL : BEFORE_AFTER]
  const head = {
    reportId: report.id,
    reportLabel: report.label,
    reportDate: report.reportDate,
    basis: report.basis,
    comparison: report.comparison,
    before,
  }
  const unread = (
    verdict: Verdict,
    reason: string,
    formula: string,
    extra: string[],
    materiality: Criterion,
    control: OutcomeNumbers | null = null,
  ): MeasuredOutcome => ({
    ...head,
    ...statusOf(verdict === 'blocked' ? 'blocked' : 'not_readable'),
    materiality,
    verdict,
    reason,
    after: {
      cpa: null,
      acquisitions: null,
      spend: finite(report.spend) ? report.spend : null,
      quality: null,
    },
    control,
    volume: null,
    qualityState: 'unknown',
    confidence: 'low',
    limitations: [...limitations, ...extra],
    formula,
  })

  // 2. Reconciliation and mapping.
  const counts = finite(report.verified) && finite(report.matched)
  if (report.mapping !== 'PASS' || !counts || report.verified !== report.matched) {
    const parts: string[] = []
    if (report.mapping !== 'PASS')
      parts.push(report.mapping === 'FAIL' ? 'outcome mapping failed' : 'outcome mapping is unknown')
    if (!counts) parts.push('outcome counts are missing')
    else if (report.verified !== report.matched)
      parts.push('counts differ: ' + int(report.verified) + ' vs ' + int(report.matched))
    const reason = 'Cost not read: ' + parts.join(' and ') + '.'
    return unread(
      'blocked',
      reason,
      'Cost needs mapping PASS and verified = matched; neither condition can be skipped.',
      ['Fix reconciliation before reading any change in cost or volume.'],
      crit('not_met', parts.join('; '), DEPENDENCY_TEXT),
    )
  }
  // 3. Maturity and denominators.
  if (!report.mature)
    return unread(
      'inconclusive',
      'The follow-up cohort is not mature yet, so cost is not read.',
      'Cost is read only on a mature cohort.',
      ['Immature outcomes are unknown, not poor performance.'],
      crit('not_assessable', 'cost not readable: cohort not mature'),
    )
  const cost = round(ratio(report.spend, report.verified))
  if (cost === null)
    return unread(
      'inconclusive',
      'No mature verified acquisitions, so cost cannot be read.',
      'Cost = spend ÷ mature verified acquisitions; the denominator is zero or missing.',
      [],
      crit('not_assessable', 'cost not readable: no mature verified acquisitions'),
    )
  const volume = report.verified as number
  const quality = qualityRate(report.qualityEligible, report.qualityCompleted, report.qualityMature)
  const after: OutcomeNumbers = { cpa: cost, acquisitions: volume, spend: report.spend, quality }

  // 5. Reference.
  let control: OutcomeNumbers | null = null
  let refCost: N, refQuality: N, refVolume: N
  if (controlled) {
    const c = report.control
    if (!c)
      return {
        ...unread(
          'inconclusive',
          'No comparable control was supplied.',
          'A test needs a control.',
          [],
          crit('not_assessable', 'no comparable control'),
        ),
        after,
      }
    control = {
      cpa: round(ratio(c.spend, c.verified)),
      acquisitions: c.verified,
      spend: c.spend,
      quality: qualityRate(c.qualityEligible, c.qualityCompleted, report.qualityMature),
    }
    refCost = control.cpa
    refQuality = control.quality
    refVolume = c.verified
  } else {
    refCost = before.cpa
    refQuality = before.quality
    refVolume = null
  }
  const refName = controlled ? 'control' : 'at save'
  const costFormula =
    'Cost = ' +
    eur(report.spend) +
    ' ÷ ' +
    int(volume) +
    ' mature verified = ' +
    eur(cost) +
    '; ' +
    refName +
    ' ' +
    eur(refCost)
  if (volume < THRESHOLDS.minVolume)
    return {
      ...head,
      ...statusOf('measured'),
      materiality: crit('not_met', 'only ' + int(volume) + ' of 50 mature verified acquisitions'),
      verdict: 'inconclusive',
      reason: 'Too few mature acquisitions to read a change: ' + int(volume) + ' of 50 needed.',
      after,
      control,
      volume,
      qualityState: 'unknown',
      confidence: 'low',
      limitations: [...limitations, 'Volume is below the agreed minimum of 50 mature verified acquisitions.'],
      formula: costFormula + '.',
    }
  if (!finite(refCost) || refCost <= 0)
    return {
      ...head,
      ...statusOf('not_readable'),
      materiality: crit(
        'not_assessable',
        controlled ? 'control cost not readable' : 'no readable cost at save to compare against',
      ),
      verdict: 'inconclusive',
      reason: 'No readable cost ' + (controlled ? 'in the control' : 'at save') + ' to compare against.',
      after,
      control,
      volume,
      qualityState: 'unknown',
      confidence: 'low',
      limitations: [...limitations, 'Without a readable reference cost no change can be measured.'],
      formula: costFormula + '.',
    }

  // 6. Materiality.
  const change = (100 * (cost - refCost)) / refCost
  const volumeOk =
    volume >= THRESHOLDS.minVolume &&
    (!controlled || (finite(refVolume) && refVolume >= THRESHOLDS.minVolume))
  const material = Math.abs(change) >= THRESHOLDS.costChangePct && volumeOk
  // 7. Quality.
  const qDelta = finite(quality) && finite(refQuality) ? round(quality - refQuality, 1)! : null
  const qualityState: MeasuredOutcome['qualityState'] =
    qDelta === null
      ? 'unknown'
      : qDelta <= -THRESHOLDS.qualityPoints
        ? 'declined'
        : qDelta >= THRESHOLDS.qualityPoints
          ? 'improved'
          : 'held'
  const extra: string[] = []
  // 8. Verdict.
  let verdict: Verdict = 'inconclusive'
  let reason: string
  const moved = 'Cost ' + (change < 0 ? 'fell ' : 'rose ') + pct(Math.abs(change)).replace('+', '')
  const vs = controlled ? ' vs control' : ''
  if (!volumeOk) {
    reason =
      'Too few mature acquisitions to read a change: ' +
      int(volume) +
      (controlled ? ' test, ' + int(refVolume) + ' control.' : ' of 50 needed.')
    extra.push('Volume is below the agreed minimum of 50 mature verified acquisitions.')
  } else if (material && change < 0) {
    if (qualityState === 'declined') {
      reason = moved + vs + ' but quality fell ' + pts(Math.abs(qDelta!)).replace('+', '') + '.'
      extra.push('Quality fell 5 points or more, which prevents an improved verdict.')
    } else if (qualityState === 'unknown') {
      reason = moved + vs + ' but quality is not readable, so no improvement is claimed.'
      extra.push('Quality is unknown, which prevents an improved verdict.')
    } else {
      verdict = 'improved'
      reason = moved + vs + ' on ' + int(volume) + ' mature acquisitions; quality ' + qualityState + '.'
    }
  } else if (material && change > 0) {
    verdict = 'worsened'
    reason = moved + vs + ' on ' + int(volume) + ' mature acquisitions.'
  } else if (qualityState === 'declined') {
    verdict = 'worsened'
    reason =
      'Cost held within 10%' + vs + ' but quality fell ' + pts(Math.abs(qDelta!)).replace('+', '') + '.'
  } else {
    reason = 'Cost moved ' + pct(change) + vs + ', inside the 10% threshold.'
    extra.push('The change is inside the agreed materiality threshold.')
  }
  if (qualityState === 'unknown' && verdict !== 'inconclusive')
    extra.push('Quality is not readable for this cohort.')
  // 9. Confidence.
  const big = volume >= 100 && (!controlled || (finite(refVolume) && refVolume >= 100))
  const confidence: MeasuredOutcome['confidence'] =
    verdict === 'inconclusive' ? 'low' : controlled && big ? 'high' : big || controlled ? 'medium' : 'low'
  const qText =
    qDelta === null
      ? 'quality unknown'
      : 'quality ' + quality!.toFixed(1) + '% vs ' + refQuality!.toFixed(1) + '% (' + pts(qDelta) + ')'
  return {
    ...head,
    verdict,
    reason,
    after,
    control,
    volume,
    ...statusOf('measured'),
    materiality: material
      ? crit('met', '')
      : crit(
          'not_met',
          !volumeOk
            ? 'too few mature verified acquisitions' + (controlled ? ' in the test or control' : '')
            : 'cost change of ' + pct(change) + ' is under 10%',
        ),
    qualityState,
    confidence,
    limitations: [...limitations, ...extra],
    formula: costFormula + '; change ' + pct(change) + '; ' + qText + '.',
  }
}
