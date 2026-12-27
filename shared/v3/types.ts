// V3 business-decision contract. Everything the interface shows comes from these shapes.
// The evidence engine (shared/engine.ts) stays the source of observations; this layer adds
// business outcomes (cost, volume, quality), a disposition and one consolidated decision per scope.
import type { Case, Feed, Filters, Market, N, Product, Role, RuleID, Settings } from '../schema'

/** The six business dispositions. A quality-driven risk is an `efficiency_risk` with `riskKind: 'quality'`. */
export type Disposition =
  | 'efficiency_risk'
  | 'funnel_blocker'
  | 'opportunity'
  | 'measurement_hold'
  | 'watch'
  | 'healthy'
export type RiskKind = 'cost' | 'volume' | 'cost_and_volume' | 'quality'
/** red = confirmed actionable risk or blocked metric, amber = uncertainty, good = healthy or validated positive, neutral = context. */
export type Tone = 'bad' | 'warn' | 'good' | 'neutral'
/** Lens = the remembered role view. 'All' is the whole team. */
export type Lens = Filters['role']

export interface ScopeRef {
  id: Case
  market: Market
  product: Product
  brand: string
  /** Cohort or path label, e.g. 'App path'. Totals across paths are never offered. */
  path: string
  /** Long cohort name for headers, e.g. 'App acquisition cohort'. */
  cohort: string
  /** Readable theme, e.g. 'Solstice Cup'. */
  theme: string
  /** 'Spain · Sports · App path' */
  label: string
}

/** Where a displayed number comes from. Required on every available metric. */
export interface Provenance {
  scopeId: Case
  scopeLabel: string
  reportDate: string
  /** e.g. 'Fri 15 Jan report, mature D+7 cohort' */
  period: string
  definition: string
  formula: string
  /** Fact row IDs behind the current value. */
  sourceIds: string[]
  /** Fact row IDs behind the baseline. */
  baselineIds: string[]
  /** e.g. 'Median of 4 matched Fridays' or 'Pooled over 4 matched Fridays' */
  baselineLabel: string
}

export type KpiKey = 'cpa' | 'acquisitions' | 'spend' | 'quality'
export interface Kpi {
  key: KpiKey
  label: string
  unit: '€' | '' | '%'
  /** null whenever status is 'unavailable'. Never 0 or Infinity for a missing denominator. */
  value: N
  baseline: N
  /** abs in the metric's unit; rel in %; points only for rates (percentage points). */
  change: { abs: N; rel: N; points: N }
  /** Configured prototype target (cost only). Not a company target. */
  target: N
  vsTarget: { abs: N; rel: N; state: 'above' | 'within' | 'below' | 'unknown' }
  status: 'ok' | 'unavailable'
  /** Short reason when unavailable, e.g. 'Verified and matched counts differ: 100 vs 95'. */
  reason: string
  tone: Tone
  /** Up to 8 matched-weekday points, oldest first, ending on the report day. */
  trend: { day: string; value: N }[]
  provenance: Provenance
}
export interface FunnelStage {
  key: 'eligible_visits' | 'store_visitors' | 'store_downloads' | 'verified' | 'quality'
  label: string
  value: N
  baseline: N
  /** Rate into this stage from its own denominator, in %. Stages are aggregates, never joined individuals. */
  rate: N
  baselineRate: N
  note: string
  feed: Feed | 'quality'
}
export interface ScopeKpis {
  scope: ScopeRef
  cpa: Kpi
  acquisitions: Kpi
  spend: Kpi
  quality: Kpi
  funnel: FunnelStage[]
  /** Disposition of this scope's decision, or 'healthy' when there is none. */
  disposition: Disposition
  decisionId: string | null
}

export type Stance = 'supports' | 'contrast' | 'context' | 'unknown'
export interface EvidenceItem {
  id: string
  source: Feed | 'quality'
  /** Chip label, e.g. 'PPC search interest', 'iOS page conversion', 'Verified CPA'. */
  label: string
  owner: Role
  /** Formatted current and baseline values and the movement, e.g. '135', '100', '+35%' or '−12 pp'. */
  value: string
  baseline: string
  change: string
  stance: Stance
  tone: Tone
  /** One short clause of context. Never a causal claim. */
  note: string
  factIds: string[]
  /** Metric key for a trend drill-down via trendFor(); null when there is no series. */
  metric: string | null
}

export interface Check {
  text: string
  owner: Role
  kind: 'lead' | 'partner'
}
export interface WhatIfPreset {
  id: string
  label: string
  /** One sentence saying which single input changes. */
  about: string
  case: Case
  knobs: Record<string, unknown>
  clock?: number
}
export interface Impact {
  measure: 'cpa_vs_target' | 'cpa_vs_baseline' | 'volume_vs_baseline' | 'quality_vs_baseline' | 'none'
  /** e.g. 'Cost / acquisition' */
  label: string
  /** e.g. '€60 vs €45 target' */
  value: string
  /** e.g. '+50% vs baseline' */
  change: string
  tone: Tone
  /** max(0, spend − target × verified). Null when not meaningful. Not waste, savings or a forecast. */
  gapToTarget: N
  gapLabel: string
  formula: string
  /** Which arithmetic moved the cost: 'spend', 'outcomes', 'both' or 'none'. */
  driver: 'spend' | 'outcomes' | 'both' | 'none'
}

export interface BusinessDecision {
  /** Stable for scope and report day: 'BD:<case>:<day>'. One decision per scope. */
  id: string
  businessDisposition: Disposition
  riskKind: RiskKind | null
  /** Chip text: 'Efficiency risk', 'Quality risk', 'Funnel blocker', 'Opportunity to verify', 'Measurement hold', 'Watch'. */
  label: string
  tone: Tone
  scope: ScopeRef
  reportDate: string
  asOf: string
  /** One-sentence action title, at most about 9 words. */
  title: string
  /** Main observation for compact rows, at most 20 words. */
  summary: string
  observedBusinessImpact: Impact
  /** Report-day outcome numbers for this scope (null when unavailable). Saved as record.atSave. */
  current: OutcomeNumbers
  baseline: { cpa: N; acquisitions: N; spend: N; quality: N; label: string }
  target: { cpa: N; label: string; configured: true }
  /** At most three, for the Brief card. */
  chips: EvidenceItem[]
  evidence: EvidenceItem[]
  counterEvidence: EvidenceItem[]
  unknowns: string[]
  alternatives: string[]
  dependencies: { label: string; state: 'met' | 'unmet' | 'unknown'; owner: Role }[]
  /** Conclusions this decision cannot support yet, with the owner of the fix. */
  blocked: { conclusion: string; reason: string; owner: Role }[]
  ownerRole: Role
  partners: Role[]
  /** Next step per role, ordinary language, at most 20 words each. */
  actions: Record<Role, string>
  /** Next step for the current lens ('All' uses the owner's). */
  myNextAction: string
  partnerRequest: string
  /** One or two prioritised checks. */
  checks: Check[]
  deadline: { date: string; label: string; reason: string }
  /** Proposed, not approved: how success would be measured. */
  measurementPlan: string
  successCriterion: string
  stopCondition: string
  /** False for holds and watch items: only an evidence check can be recorded. */
  testAvailable: boolean
  whyNot: string
  /** Supporting observations from the evidence engine, consolidated into this decision. */
  observations: { rule: RuleID; signalId: string; title: string }[]
  priority: { tier: number; tierLabel: string; reasons: string[] }
  whatIfs: WhatIfPreset[]
  /** Hash of every fact and outcome value this decision used. */
  evidenceVersion: string
  /** One-decision handoff, 40 to 80 words, plain text. */
  handoff: string
}

export interface SourceHealth {
  state: 'ok' | 'hold' | 'notice'
  holds: number
  notices: number
  /** e.g. '1 hold' or 'All sources current' */
  label: string
  items: { source: string; scope: string; state: 'ok' | 'hold' | 'notice'; reason: string; owner: Role }[]
}
export interface BriefModel {
  settings: Settings
  lens: Lens
  lensLabel: string
  reportDate: string
  /** '15 Jan report' */
  reportLabel: string
  /** '16 Jan, 08:00' */
  readLabel: string
  /** One short line saying what period the tiles cover. */
  periodLine: string
  health: SourceHealth
  /** The scope the three tiles describe. Null only when nothing is in scope. */
  focus: ScopeKpis | null
  /** Every scope in the current market and product filter, for Explore and the whole-team view. */
  scopes: ScopeKpis[]
  /** Every decision in scope, ordered. Healthy scopes produce none. */
  decisions: BusinessDecision[]
  /** At most three, for Brief. */
  top: BusinessDecision[]
  /** True when a what-if or a later read clock is applied. */
  modified: boolean
  snapshotId: string
  configVersion: string
}

// ---- Local decision records and measured follow-up ----
export type RecordState = 'draft' | 'open' | 'reviewed' | 'dismissed'
export type Verdict = 'improved' | 'worsened' | 'inconclusive' | 'blocked'
export interface OutcomeNumbers {
  cpa: N
  acquisitions: N
  spend: N
  quality: N
}
export interface MeasuredOutcome {
  verdict: Verdict
  /** At most 20 words. */
  reason: string
  reportId: string
  reportLabel: string
  reportDate: string
  basis: 'follow_up_report' | 'test_result'
  comparison: 'previous_state' | 'comparable_control'
  before: OutcomeNumbers
  after: OutcomeNumbers
  control: OutcomeNumbers | null
  /** Mature verified acquisitions behind the after value. */
  volume: N
  /** The primary criterion. For a blocked follow-up this is the dependency (mapping passes and counts agree). */
  materiality: { threshold: string; met: boolean; state: 'met' | 'not_met' | 'not_assessable'; reason: string }
  /** 'measured' only when cost was read; 'not_readable' = immature, no denominator or no reference; 'blocked' = evidence still on hold. */
  status: 'measured' | 'not_readable' | 'blocked'
  /** For example 'Outcome measured' or 'Follow-up blocked: evidence still on hold'. */
  statusLabel: string
  qualityState: 'held' | 'improved' | 'declined' | 'unknown'
  confidence: 'low' | 'medium' | 'high'
  limitations: string[]
  formula: string
}
export interface AuditEntry {
  id: string
  at: string
  asOf: string
  event:
    | 'Draft saved'
    | 'Opened'
    | 'Updated'
    | 'Outcome measured'
    | 'Follow-up blocked'
    | 'Follow-up read'
    | 'Reviewed'
    | 'Dismissed'
    | 'Reopened'
  actor: Role
  note: string
  evidenceVersion: string
  snapshotId: string
}
export interface DecisionRecord {
  /** Same as BusinessDecision.id: one record per decision, never a duplicate. */
  id: string
  data_kind: 'synthetic'
  scopeId: Case
  scopeLabel: string
  reportDate: string
  title: string
  label: string
  disposition: Disposition
  ownerRole: Role
  partners: Role[]
  nextStep: string
  due: string
  note: string
  state: RecordState
  measurementPlan: string
  successCriterion: string
  stopCondition: string
  /** Outcome numbers when the record was first saved. The follow-up compares against these. */
  atSave: OutcomeNumbers
  evidenceVersion: string
  snapshotId: string
  outcome: MeasuredOutcome | null
  /** 'sample' marks seeded example records from earlier reports. */
  origin: 'local' | 'sample'
  history: AuditEntry[]
}
export interface FollowUpReport {
  id: string
  /** Shown as is, e.g. 'Synthetic follow-up report · 22 Jan'. */
  label: string
  data_kind: 'synthetic'
  scopeId: Case
  /** The decision report day this follows. */
  follows: string
  reportDate: string
  basis: 'follow_up_report' | 'test_result'
  comparison: 'previous_state' | 'comparable_control'
  spend: N
  verified: N
  matched: N
  mature: boolean
  mapping: 'PASS' | 'FAIL' | 'UNKNOWN'
  qualityEligible: N
  qualityCompleted: N
  qualityMature: boolean
  control: { spend: N; verified: N; qualityEligible: N; qualityCompleted: N } | null
}
export interface Persisted3 {
  version: 3
  settings: Settings
  records: DecisionRecord[]
  /** IDs of follow-up reports the user has loaded. */
  followUps: string[]
}
