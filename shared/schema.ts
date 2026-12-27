import { z } from 'zod'

export const SEED = 2701
export const END = '2027-01-15'
export const START = '2026-11-21'
export const VERSION = '1.0.0'
export const daySchema = z.iso.date()
// A to H2 are the original regression scenarios. ES1 to DE2 are the V3 brief pack with varied economics.
export const cases = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'C2',
  'F2',
  'H2',
  'ES1',
  'ES2',
  'ES3',
  'ES4',
  'UK1',
  'UK2',
  'UK3',
  'DE1',
  'DE2',
] as const
export const markets = ['Spain', 'UK', 'Germany'] as const
export const products = ['Sports', 'Gaming'] as const
export const roles = ['Sports', 'Gaming', 'PPC', 'ASO', 'Measurement'] as const
export const feeds = ['ppc', 'social', 'app', 'android', 'bi', 'estimate', 'observation', 'calendar'] as const
export const ruleIDs = ['R01', 'R02', 'R03', 'R04', 'R05', 'R06', 'R07', 'R08', 'R09', 'R10'] as const
export const statuses = [
  'Draft',
  'Accepted',
  'Investigating',
  'Evidence requested',
  'Deferred',
  'Rejected',
  'Resolved',
  'Expired',
] as const
// 'brief' is the V3 default pack; 'brief_baseline' is the same pack with no story applied.
export const modeSchema = z.enum(['meeting', 'baseline', 'brief', 'brief_baseline', ...cases])
export const qualitySchema = z.enum(['PASS', 'FAIL', 'UNKNOWN'])
export const coverageSchema = z.enum(['complete', 'partial', 'missing', 'suppressed', 'invalid'])
export const eventState = z.enum(['Confirmed', 'TBD', 'Planned', 'Cancelled'])
export type Case = (typeof cases)[number]
/** The original twelve regression scenarios, in their fixed order. */
export const legacyCases = cases.slice(0, 12) as readonly Case[]
export type Mode = z.infer<typeof modeSchema>
export type Market = (typeof markets)[number]
export type Product = (typeof products)[number]
export type Role = (typeof roles)[number]
export type Feed = (typeof feeds)[number]
export type QA = z.infer<typeof qualitySchema>
export type Status = (typeof statuses)[number]
export type RuleID = (typeof ruleIDs)[number]
export type Coverage = z.infer<typeof coverageSchema>
export type N = number | null
export type Confidence = 'HIGH' | 'MEDIUM' | 'LOW' | 'BLOCKED'
export type Queue = 'Review' | 'Integrity' | 'Watch'
export type Weight = 0 | 0.5 | 1
export type Scope = {
  id: Case
  market: Market
  product: Product
  brand: string
  theme: string
  title: string
  family: 'event' | 'brand' | 'category' | 'store' | 'normal'
  /** V3 only: which scenario pack the scope belongs to, and its cohort or path label. */
  pack?: 'brief'
  path?: string
}
export const filtersSchema = z.object({
  market: z.enum(['All', ...markets]),
  product: z.enum(['All', ...products]),
  role: z.enum(['All', ...roles]),
  day: daySchema.refine((d) => d >= START && d <= END),
})
export type Filters = z.infer<typeof filtersSchema>
export const defaults: Filters = { market: 'All', product: 'All', role: 'All', day: END }
const count = z.number().int().min(0).max(1e9).nullable()
const amount = z.number().nonnegative().max(1e9).nullable()
const rate = z.number().min(0).max(100).nullable()
const key = z.string().trim().min(1).max(250)
const base = z.object({
  id: key,
  scenario_id: z.enum(cases),
  data_kind: z.literal('synthetic'),
  source_id: key,
  observed_at: z.iso.datetime(),
  report_date: daySchema,
  coverage_state: coverageSchema,
  source_version: key,
  market: z.enum(markets),
  product: z.enum(products),
  brand: key.nullable(),
  theme_key: key,
  currency: z.literal('EUR'),
  definition: key,
  lineage: key,
  qa: qualitySchema,
  last_complete_day: daySchema.nullable(),
  hours: z.number().nonnegative(),
  provenance: key,
})
const ad = { impressions: count, spend: amount, platform_event_count: count, attribution_label: key }
const store = {
  own_unique_impressions: count,
  eligible_visitors: count,
  first_time_downloads: count,
  page: key,
  release_version: key,
  page_quality: z.enum(['Verified', 'Unverified', 'Unknown']),
  denominator_label: key,
  os: z.enum(['iOS', 'Android']),
}
export const factSchema = z.discriminatedUnion('feed', [
  base.extend({
    feed: z.literal('ppc'),
    ...ad,
    estimated_eligible_impressions: count,
    clicks: count,
    search_interest_index: amount,
    lost_is_budget: rate,
    lost_is_rank: rate,
    auction_overlap: rate,
    branded: z.boolean(),
  }),
  base.extend({
    feed: z.literal('social'),
    ...ad,
    reach: count,
    link_clicks: count,
    creative_group: key,
    creative_format: key,
    frequency_grain: key,
    policy: qualitySchema,
    event_id: key.nullable(),
  }),
  base.extend({ feed: z.literal('app'), ...store }),
  base.extend({ feed: z.literal('android'), ...store }),
  base.extend({
    feed: z.literal('bi'),
    reconciled_spend: amount,
    canonical_count: count,
    aligned_count: count,
    eligible_visits: count,
    cohort: key,
    attribution_model: key,
    window_days: z.number().int().positive(),
    mature: z.boolean(),
    maturity_date: daySchema.nullable(),
    mapping: qualitySchema,
    channel: key,
  }),
  base.extend({
    feed: z.literal('estimate'),
    low: count,
    high: count,
    rank: count,
    method: key,
    licensed: z.boolean(),
    competitor: key,
    os: z.literal('iOS'),
    estimated: z.literal(true),
  }),
  base.extend({
    feed: z.literal('observation'),
    reliability: z.enum(['Directional', 'Verified']),
    event_id: key.nullable(),
    summary: key,
    category: key,
    observed_index: amount,
    method: key,
    actor: key,
    public_page: z.boolean(),
  }),
  base.extend({
    feed: z.literal('calendar'),
    event_id: key,
    start_utc: z.iso.datetime().nullable(),
    local_start: key.nullable(),
    state: eventState,
    timezone: key,
    label: key,
  }),
])
export type Fact = z.infer<typeof factSchema>
export type SourceRow<F extends Feed> = Extract<Fact, { feed: F }>
export type Bundle = { [K in Feed]: SourceRow<K> }
export type LogIssue = {
  id: string
  report_date: string
  scope: Case
  problem: string
  severity: 'Blocked' | 'Notice'
}
/** D+7 quality cohort for one scope and report day. A separate aggregate, never joined to individuals. */
export type QualityRow = {
  id: string
  scenario_id: Case
  data_kind: 'synthetic'
  source_id: string
  report_date: string
  /** The acquisition day of the cohort whose quality check matured on the report day. */
  cohort_date: string
  observed_at: string
  /** Mature eligible acquired cohort. */
  eligible: N
  /** Cohort members with the approved quality criterion completed. */
  completed: N
  mature: boolean
  qa: QA
  definition: string
  lineage: 'quality'
}
export type History = {
  scope: Scope
  days: Record<string, Bundle>
  superseded: Fact[]
  issues: LogIssue[]
  quality: Record<string, QualityRow>
}
const adjustable = z.number().int().min(0).max(200000)
export const knobsSchema = z
  .object({
    search: adjustable.max(250),
    visitors: adjustable,
    downloads: adjustable,
    clicks: adjustable,
    reach: adjustable,
    estimateAge: adjustable.max(160),
    estimateMid: adjustable,
    licensed: z.boolean(),
    aligned: adjustable,
    mapping: qualitySchema,
    stale: z.boolean(),
    mature: z.boolean(),
    policy: qualitySchema,
    socialImpressions: adjustable,
    events: adjustable,
    calendar: eventState,
    androidMissing: z.boolean(),
    independent: z.boolean(),
    sample: z.boolean(),
    quality: qualitySchema,
    ppcCoverage: coverageSchema,
    // V3 business inputs on the report day. Absent means the scenario's own value.
    spend: z.number().min(0).max(200000),
    qualityDone: adjustable,
    qualityBase: adjustable,
    qualityMature: z.boolean(),
  })
  .partial()
  .strict()
export type Knobs = z.infer<typeof knobsSchema>
export const settingsSchema = z.object({
  mode: modeSchema,
  clock: z.number().int().min(8).max(22),
  tweaks: z.partialRecord(z.enum(cases), knobsSchema),
  filters: filtersSchema,
  focus: z.enum(cases),
})
export type Settings = z.infer<typeof settingsSchema>
export const initial: Settings = { mode: 'meeting', clock: 8, tweaks: {}, filters: defaults, focus: 'A' }
export type Snapshot = {
  histories: History[]
  mode: Mode
  asOf: number
  seed: number
  id: string
  day: string
}
export const experimentSchema = z.object({
  experiment_id: key,
  hypothesis: z.string().min(1),
  eligibility: z.string().min(1),
  design: z.string().min(1),
  primary_metric: z.string().min(1),
  guardrails: z.string().min(1),
  success_rule: z.string().min(1),
  stop_rule: z.string().min(1),
  status: z.enum(['Proposed', 'In review', 'Concluded', 'Stopped']),
  hypothetical_result: z.string().max(1200),
})
export type Experiment = z.infer<typeof experimentSchema>
export const decisionSchema = z.object({
  signal_id: key,
  action_id: key,
  owner: z.enum(roles),
  due: daySchema,
  status: z.enum(statuses),
  reason: z.string().trim().min(1).max(800),
  next_step: z.string().trim().min(1).max(1200),
  measure: z.string().min(1).max(1200),
  learning: z.string().max(1200),
  plan: experimentSchema.nullable(),
})
export type Decision = z.infer<typeof decisionSchema>
export const logSchema = z.object({
  id: key,
  actor: z.enum(roles),
  event: key,
  time: z.iso.datetime(),
  as_of: z.iso.datetime(),
  reason: z.string().min(1),
  old: decisionSchema.nullable(),
  next: decisionSchema,
  evidence_ids: z.array(key),
  snapshot: key,
})
export type Entry = z.infer<typeof logSchema>
export const actionSchema = decisionSchema.extend({
  data_kind: z.literal('synthetic'),
  title: key,
  scenario_id: z.enum(cases),
  report_date: daySchema,
  market: z.enum(markets),
  product: z.enum(products),
  theme_key: key,
  lead: z.enum(roles),
  partners: z.array(z.enum(roles)),
  rule: z.enum(ruleIDs),
  history: z.array(logSchema).nonempty(),
  excerpt: z.string(),
  source_id: key,
  source_version: key,
  coverage_state: coverageSchema,
  observed_at: z.iso.datetime(),
  hypothesis: z.string(),
})
export type Action = z.infer<typeof actionSchema>
export const persistedSchema = z
  .object({ version: z.literal(1), settings: settingsSchema, actions: z.array(actionSchema) })
  .superRefine(({ actions }, ctx) => {
    if (new Set(actions.map((a) => a.signal_id)).size !== actions.length)
      ctx.addIssue({ code: 'custom', message: 'Repeated action key' })
    actions.forEach((a, i) => {
      const final = a.history.at(-1)!.next
      if (
        a.history.some((h) => h.next.signal_id !== a.signal_id || h.next.action_id !== a.action_id) ||
        JSON.stringify(final) !== JSON.stringify(decisionSchema.parse(a))
      )
        ctx.addIssue({ code: 'custom', path: ['actions', i], message: 'Audit does not match decision' })
    })
  })
export type Persisted = z.infer<typeof persistedSchema>
