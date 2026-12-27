import type { Metric } from './metrics'
import { type Confidence, type Feed, type Queue, type Role, type RuleID, type Weight } from './schema'
export interface Definition {
  title: string
  status: string
  queue: Queue
  confidence: Confidence
  severity: Weight
  urgency: Weight
  readiness: Weight
  lead: Role
  support: Role[]
  fields: Metric[]
  needs: Feed[]
  trigger: string
  hypothesis: string
  alternative: string
  next: string
  change: string
  confidenceNote: string
}
export const rules: Record<RuleID, Definition> = {
  R01: {
    title: 'Shared demand spike',
    status: 'CROSS_CHANNEL_REVIEW',
    queue: 'Review',
    confidence: 'HIGH',
    severity: 1,
    urgency: 1,
    readiness: 1,
    lead: 'PPC',
    support: ['Sports', 'ASO'],
    fields: [
      'interest',
      'visitors',
      'conversion',
      'ctr',
      'paidImps',
      'paidClicks',
      'downloads',
      'exposure',
      'clicks',
    ],
    needs: ['ppc', 'app', 'social', 'calendar'],
    trigger:
      'Search interest ≥25% above baseline and independent iOS page visitors ≥15% above baseline. A linked event must have a confirmed start.',
    hypothesis:
      'Search and store discovery rose together. The timing is consistent with the event, but page traffic alone does not prove intent.',
    alternative:
      'Fixture news, a seasonal swing or a change in auction coverage could also explain the rise.',
    next: 'Check the event mapping, search coverage and store dates with ASO. Ask Sports to verify readiness.',
    change:
      'If the search proxy falls below +25%, store visitors fall below +15%, or both feeds have one origin, withdraw the shared-demand hypothesis.',
    confidenceNote:
      'Two independent, measured signals agree in a matched scope. The proxy is not total market volume.',
  },
  R02: {
    title: 'Store conversion drop',
    status: 'INVESTIGATE_ASO',
    queue: 'Review',
    confidence: 'MEDIUM',
    severity: 1,
    urgency: 0.5,
    readiness: 0.5,
    lead: 'ASO',
    support: ['PPC', 'Sports'],
    fields: ['conversion', 'visitors', 'downloads', 'interest', 'exposureCVR'],
    needs: ['app'],
    trigger:
      'Page visitors ≥15% above baseline and conversion down at least 5 pp. At least 200 eligible visitors per period.',
    hypothesis:
      'More visitors reached the page, but fewer converted. Check store eligibility or technical friction before interpreting demand.',
    alternative:
      'A release change is only a lead. Traffic mix, page assignment and delayed reporting could produce the same pattern.',
    next: 'Verify the iOS release, page eligibility and technical checks. Compare like-for-like visitors.',
    change:
      'If conversion returns to within 5 pp of its reference or visitor growth drops below 15%, close the bottleneck review.',
    confidenceNote:
      'Both measures come from the same store page. Search provides context, not an independent diagnosis.',
  },
  R03: {
    title: 'Creative fatigue risk',
    status: 'CREATIVE_QUALITY_REVIEW',
    queue: 'Review',
    confidence: 'MEDIUM',
    severity: 0.5,
    urgency: 0.5,
    readiness: 1,
    lead: 'Gaming',
    support: ['PPC'],
    fields: ['ctr', 'frequency', 'interest', 'exposure', 'reach', 'clicks', 'cpc'],
    needs: ['social'],
    trigger:
      'Same creative group: frequency up ≥25% and CTR down ≥20% relative. At least 1,000 impressions and 50 clicks.',
    hypothesis:
      'Repeated exposure and falling response are consistent with creative fatigue. This is a hypothesis, not a causal finding.',
    alternative:
      'A placement shift, reporting delay or a different audience mix could explain response. Search is a separate demand check.',
    next: 'Compare placement mix and the approved visual variants at the same reach grain.',
    change:
      'A CTR decline smaller than 20%, frequency growth below 25% or a placement explanation weakens this hypothesis.',
    confidenceNote:
      'Frequency and CTR share one delivery source. The market proxy helps check alternatives but cannot prove fatigue.',
  },
  R04: {
    title: 'Market estimate divergence',
    status: 'MARKET_REVIEW',
    queue: 'Review',
    confidence: 'MEDIUM',
    severity: 0.5,
    urgency: 0.5,
    readiness: 0.5,
    lead: 'ASO',
    support: ['Gaming', 'PPC'],
    fields: ['midpoint', 'visitors', 'observation'],
    needs: ['estimate', 'app', 'observation'],
    trigger:
      'A licensed estimate midpoint moved up ≥25% while own visitor growth stayed below 15%. Estimate age must be ≤72h.',
    hypothesis:
      'The modeled category range moved more than our own page traffic. Check the panel before drawing a market conclusion.',
    alternative:
      'Provider coverage, category remapping or rank volatility could explain the estimate. Actual competitor installs, spend and results are unknown.',
    next: 'Verify panel coverage, date and category mapping against the independent visibility observation.',
    change:
      'A revised interval below the threshold or matching movement in own visitors would remove the divergence.',
    confidenceNote:
      'An independent observation supports direction only. Estimates cannot be high confidence.',
  },
  R05: {
    title: 'Measurement mismatch',
    status: 'HOLD_MEASUREMENT',
    queue: 'Integrity',
    confidence: 'BLOCKED',
    severity: 1,
    urgency: 1,
    readiness: 0,
    lead: 'Measurement',
    support: ['Gaming'],
    fields: ['gap', 'canonical', 'aligned', 'cpqe', 'socialEvents'],
    needs: ['bi'],
    trigger:
      'Mapping, attribution or QA failure, or an absolute gap of at least 10 mature events and a discrepancy over 15%.',
    hypothesis:
      'Two feeds intended to count the same aggregate outcome do not reconcile. A business conclusion would be premature.',
    alternative:
      'Different windows, maturity, definition changes or an ID mismatch can affect reconciliation. Platform events may legitimately differ.',
    next: 'Check the mapping and attribution window. Reconcile the mature feeds before relying on CPQE.',
    change:
      'Confirm QA and matched definitions, then reconcile both counts. A zero canonical base needs investigation, not a percentage.',
    confidenceNote: 'A mandatory integrity check failed. The workflow does not assign an opportunity score.',
  },
  R06: {
    title: 'Delayed source data',
    status: 'HOLD_DATA',
    queue: 'Integrity',
    confidence: 'BLOCKED',
    severity: 1,
    urgency: 1,
    readiness: 0,
    lead: 'PPC',
    support: ['Measurement'],
    fields: ['age', 'interest', 'visitors'],
    needs: ['ppc'],
    trigger:
      'Required row missing, partial, suppressed or invalid, or older than 36h (72h for estimates). Block every dependent rule.',
    hypothesis: 'Coverage is incomplete. A missing row does not mean performance fell to zero.',
    alternative: 'A late handoff, a suppressed aggregate or source coverage may explain the gap.',
    next: 'Verify the last complete report and rerun with a fresh snapshot. Do not fill missing values with zero.',
    change:
      'A fresh, complete and valid replacement can clear the hold. The actual observed values must then qualify on their own.',
    confidenceNote: 'Required evidence is unavailable or outside its freshness window.',
  },
  R07: {
    title: 'Possible channel overlap',
    status: 'INVESTIGATE_OVERLAP',
    queue: 'Review',
    confidence: 'MEDIUM',
    severity: 0.5,
    urgency: 0.5,
    readiness: 1,
    lead: 'Measurement',
    support: ['Sports', 'PPC'],
    fields: ['exposure', 'interest', 'canonical', 'aligned', 'visitors'],
    needs: ['social', 'ppc', 'bi'],
    trigger:
      'Social impressions and branded search interest each rose ≥20%, but mature canonical events remained within ±5%.',
    hypothesis:
      'Exposure and branded search rose without a similar change in independent events. A coordinated measurement test may separate overlap from growth.',
    alternative:
      'Seasonality, existing brand demand or changes in organic traffic could generate this pattern. Correlation is not incrementality.',
    next: 'Draft a matched-period or permitted randomized aggregate test. Pre-register the metric and interference checks.',
    change:
      'A mature outcome movement outside ±5% removes this specific pattern. Only a controlled comparison addresses incremental effect.',
    confidenceNote:
      'Independent sources show a pattern, but there is no counterfactual. It is not a predicted lift.',
  },
  R08: {
    title: 'Small-sample spike',
    status: 'WATCH_INSUFFICIENT_SAMPLE',
    queue: 'Watch',
    confidence: 'LOW',
    severity: 0,
    urgency: 0,
    readiness: 0,
    lead: 'ASO',
    support: ['Measurement'],
    fields: ['downloads', 'visitors', 'conversion', 'exposure', 'clicks'],
    needs: ['app'],
    trigger: 'A visible percentage spike with insufficient observations or volume. No opportunity ranking.',
    hypothesis: 'The relative movement is large, but too few observations support it.',
    alternative: 'A few extra events can move the ratio sharply. Random variation has not been ruled out.',
    next: 'Collect more observations only. Recheck after the sample and baseline meet the minimums.',
    change:
      'Require at least 200 page visitors, or 1,000 impressions and 50 clicks for CTR, with three complete matching weekdays.',
    confidenceNote: 'The descriptive comparison is visible; its sample is not eligible for an opportunity.',
  },
  R09: {
    title: 'Stable',
    status: 'STABLE',
    queue: 'Watch',
    confidence: 'LOW',
    severity: 0,
    urgency: 0,
    readiness: 0,
    lead: 'Measurement',
    support: [],
    fields: [],
    needs: [],
    trigger: 'No rule or integrity gate fired.',
    hypothesis: 'No actionable change.',
    alternative: '',
    next: 'Review on the next complete day.',
    change: '',
    confidenceNote: '',
  },
  R10: {
    title: 'Funnel quality decline',
    status: 'INVESTIGATE_FUNNEL',
    queue: 'Review',
    confidence: 'MEDIUM',
    severity: 1,
    urgency: 0.5,
    readiness: 1,
    lead: 'Gaming',
    support: ['Measurement'],
    fields: ['ctr', 'quality', 'visits', 'canonical', 'clicks', 'exposure'],
    needs: ['social', 'bi'],
    trigger:
      'CTR up ≥25% relative and mature landing quality down ≥5 pp, with ≥200 eligible visits and ≥20 events in each period.',
    hypothesis:
      'More ad engagement coincided with weaker downstream quality. Treat this as a funnel investigation, not a win.',
    alternative:
      'Tracking changes, placement mix, landing friction or a cohort definition shift may be responsible.',
    next: 'Check tracking, placement mix and the landing page against the matched reporting cohort.',
    change:
      'The divergence clears if engagement growth drops below 25% or the mature quality loss is smaller than 5 pp.',
    confidenceNote:
      'Two scoped aggregates diverge. Eligible landing visits are not clicks or individual-level joins.',
  },
}
export const rankScore = (severity: Weight, evidence: Weight, urgency: Weight, readiness: Weight) =>
  Math.round(100 * (0.4 * severity + 0.3 * evidence + 0.2 * urgency + 0.1 * readiness))
