// One business decision per scope. Observations from the evidence engine (shared/engine.ts) and the
// outcome metrics (kpis.ts) are consolidated here in a fixed order of precedence:
//   1 outcome metric on hold   2 cost, volume or quality risk   3 evidence on hold
//   4 funnel blocker           5 opportunity to verify          6 watch            7 healthy (no decision)
// Nothing here changes a platform or a budget. Every text is a proposal for a named role.
import {
  available,
  feedOwner,
  formatDay,
  hash,
  iso,
  number,
  readTime,
  reasonFor,
  scopeRoles,
  shift,
  sourceName,
} from '../domain'
import type { Signal } from '../engine'
import { compareAll, type Comparison, type Metric } from '../metrics'
import type { Feed, History, N, Role, Scope, Settings } from '../schema'
import type { Config } from './config'
import { THRESHOLDS } from './followup'
import { outcomeFor, weekdayName, type Outcome } from './kpis'
import type {
  BusinessDecision,
  Check,
  Disposition,
  EvidenceItem,
  Impact,
  Lens,
  RiskKind,
  ScopeKpis,
  ScopeRef,
  SourceHealth,
  Stance,
  Tone,
  WhatIfPreset,
} from './types'

// ---- formatting ----
export const eur = (v: N) =>
  v === null
    ? 'N/A'
    : '€' +
      (Number.isInteger(v)
        ? v.toLocaleString('en-US')
        : v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
const int = (v: N) => (v === null ? 'N/A' : Math.round(v).toLocaleString('en-US'))
const pc = (v: N) => (v === null ? 'N/A' : Math.round(v) + '%')
const rel = (v: N) =>
  v === null ? 'N/A' : Math.round(v) === 0 ? '0%' : (v > 0 ? '+' : '−') + Math.abs(Math.round(v)) + '%'
const moveWord = (v: N) => (v !== null && Math.round(v) === 0 ? 'unchanged' : rel(v))
const pts = (v: N) =>
  v === null ? 'N/A' : Math.round(v) === 0 ? '0 pp' : (v > 0 ? '+' : '−') + Math.abs(Math.round(v)) + ' pp'
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
const EPS = 1e-9

// ---- scope naming ----
const themes: Partial<Record<Scope['id'], string>> = {
  ES1: 'Harbour app page',
  ES2: 'Tidewater Cup',
  ES3: 'Category landing',
  ES4: 'Gaming category',
  UK1: 'Gaming category',
  UK2: 'Sports category',
  UK3: 'New app page',
  DE1: 'Gaming category',
  DE2: 'Alpine Series',
}
const cohorts: Record<string, string> = {
  'App path': 'App acquisition cohort',
  'Web path': 'Web acquisition cohort',
  'Tidewater Cup event': 'Event cohort',
  'New app page': 'New app page cohort',
}
export function scopeRef(s: Scope): ScopeRef {
  const path = s.path ?? s.title
  return {
    id: s.id,
    market: s.market,
    product: s.product,
    brand: s.brand,
    path,
    cohort: cohorts[path] ?? 'Earlier example: ' + s.title.toLowerCase(),
    theme: themes[s.id] ?? s.title,
    label: [s.market, s.product, path].join(' · '),
  }
}
const short: Record<Role, string> = {
  Sports: 'Sports social',
  Gaming: 'Gaming social',
  PPC: 'PPC',
  ASO: 'ASO',
  Measurement: 'Measurement',
}

// ---- classification ----
type Kind =
  | 'risk_funnel'
  | 'risk_landing'
  | 'risk_spend'
  | 'risk_volume'
  | 'risk_both'
  | 'risk_target'
  | 'risk_quality'
  | 'hold_outcome'
  | 'hold_governance'
  | 'hold_shared'
  | 'hold_scope'
  | 'hold_conflict'
  | 'hold_calendar'
  | 'hold_feed'
  | 'funnel_store'
  | 'funnel_landing'
  | 'opp_event'
  | 'opp_demand'
  | 'opp_overlap'
  | 'watch_demand'
  | 'watch_gap'
  | 'watch_small'
  | 'watch_fatigue'
  | 'watch_estimate'
  | 'watch_sample'
interface Call {
  disposition: Disposition
  kind: Kind
  riskKind: RiskKind | null
  owner: Role
  partner: Role
  label: string
  tone: Tone
  /** The feed on hold, for evidence holds. */
  feed?: Feed
  issue?: string
}
interface Read {
  h: History
  scope: ScopeRef
  o: Outcome
  c: Record<Metric, Comparison>
  signals: Signal[]
  cfg: Config
  /** Hours from the read time to a confirmed event start, when the scope has one. */
  eventIn: N
  costRisk: boolean
  volumeRisk: boolean
  qualityRisk: boolean
  driver: Impact['driver']
}
const softFeeds: Feed[] = ['estimate', 'observation']
const feedWords: Record<Feed, string> = {
  ppc: 'search data',
  social: 'social data',
  app: 'iOS store data',
  android: 'Android store data',
  bi: 'the outcome report',
  estimate: 'market estimates',
  observation: 'observations',
  calendar: 'the event calendar',
}
const find = (r: Read, ...rules: Signal['rule'][]) => r.signals.find((s) => rules.includes(s.rule))

function classify(r: Read): Call | null {
  const { o, h } = r
  const product = h.scope.product
  const call = (
    disposition: Disposition,
    kind: Kind,
    owner: Role,
    partner: Role,
    extra: Partial<Call> = {},
  ): Call => ({
    disposition,
    kind,
    riskKind: null,
    owner,
    partner: partner === owner ? 'Measurement' : partner,
    label: {
      efficiency_risk: 'Efficiency risk',
      funnel_blocker: 'Funnel blocker',
      opportunity: 'Opportunity to verify',
      measurement_hold: 'Measurement hold',
      watch: 'Watch',
      healthy: 'Healthy',
    }[disposition],
    tone: (
      {
        efficiency_risk: 'bad',
        funnel_blocker: 'bad',
        opportunity: 'good',
        measurement_hold: 'warn',
        watch: 'neutral',
        healthy: 'good',
      } as const
    )[disposition],
    ...extra,
  })
  // 1. The outcome metric itself cannot be read: nothing else may be concluded about cost.
  if (o.cost.level === 'hold') return call('measurement_hold', 'hold_outcome', 'Measurement', product)
  const integrity = find(r, 'R05')
  const governed = o.bundle.social.policy !== 'PASS' || o.bundle.social.qa !== 'PASS'
  if (integrity && governed)
    return call('measurement_hold', 'hold_governance', product, 'Measurement', {
      label: 'Evidence hold',
      issue: integrity.blockedBy[0],
    })
  // 2. Readable outcomes that crossed a trigger. Funnel and demand observations become evidence here.
  if (r.costRisk || r.volumeRisk || r.qualityRisk) {
    const store = find(r, 'R02')
    const landing = find(r, 'R10')
    const riskKind: RiskKind =
      r.costRisk && r.volumeRisk
        ? r.driver === 'outcomes'
          ? 'volume'
          : 'cost_and_volume'
        : r.costRisk
          ? 'cost'
          : r.volumeRisk
            ? 'volume'
            : 'quality'
    const base = { riskKind }
    if (riskKind === 'quality')
      return call('efficiency_risk', 'risk_quality', product, 'Measurement', {
        ...base,
        label: 'Quality risk',
      })
    if (store) return call('efficiency_risk', 'risk_funnel', 'ASO', product, base)
    if (landing) return call('efficiency_risk', 'risk_landing', product, 'Measurement', base)
    const kind: Kind =
      riskKind === 'volume'
        ? 'risk_volume'
        : r.driver === 'spend'
          ? 'risk_spend'
          : r.driver === 'both' || r.driver === 'outcomes'
            ? 'risk_both'
            : 'risk_target'
    return call('efficiency_risk', kind, product, kind === 'risk_volume' ? 'ASO' : 'Measurement', base)
  }
  // 3. Evidence on hold. A late optional estimate is a notice only and never reaches this point.
  if (integrity) {
    const shared = integrity.title === 'Evidence shares one source'
    return call(
      'measurement_hold',
      shared ? 'hold_shared' : 'hold_scope',
      shared ? 'Measurement' : integrity.lead,
      product,
      {
        label: 'Evidence hold',
        issue: integrity.blockedBy[0],
      },
    )
  }
  const source = find(r, 'R06')
  if (source) {
    const hard = source.needs.filter((f) => !softFeeds.includes(f))
    if (source.title === 'Conflicting discovery signals')
      return call('measurement_hold', 'hold_conflict', 'ASO', 'PPC', {
        label: 'Evidence hold',
        issue: source.blockedBy.find((x) => x.startsWith('Conflicting')) ?? source.blockedBy[0],
      })
    if (hard.includes('calendar') && source.title === 'Calendar needs review')
      return call('measurement_hold', 'hold_calendar', product, 'PPC', {
        label: 'Evidence hold',
        feed: 'calendar',
        issue: 'Event is ' + lower(o.bundle.calendar.state),
      })
    if (hard.length) {
      const feed = hard[0]
      return call('measurement_hold', 'hold_feed', feedOwner(feed, h.scope), product, {
        label: 'Evidence hold',
        feed,
        issue: sourceName[feed] + ': ' + (reasonFor(o.bundle[feed]) ?? 'not current'),
      })
    }
  }
  // 4. A funnel stage moved while cost is still inside its triggers.
  if (find(r, 'R02')) return call('funnel_blocker', 'funnel_store', 'ASO', product)
  if (find(r, 'R10')) return call('funnel_blocker', 'funnel_landing', product, 'Measurement')
  // 5. Demand or overlap worth a bounded test, only when cost and quality are readable.
  const proven = o.cost.ok && o.qualityRate.status === 'ok'
  if (find(r, 'R01'))
    return proven
      ? call('opportunity', h.scope.family === 'event' ? 'opp_event' : 'opp_demand', 'PPC', product)
      : call('watch', 'watch_demand', 'PPC', 'Measurement')
  if (find(r, 'R07') && proven) return call('opportunity', 'opp_overlap', 'Measurement', 'PPC')
  // 6. Not enough to act on.
  if (o.cost.kind === 'gap') return call('watch', 'watch_gap', 'Measurement', product)
  // A scope that is always small is not news; it becomes a watch only when something appears to move.
  if (o.cost.kind === 'small' && find(r, 'R08')) return call('watch', 'watch_small', 'Measurement', product)
  if (find(r, 'R03')) return call('watch', 'watch_fatigue', product, 'Measurement')
  if (find(r, 'R04')) return call('watch', 'watch_estimate', 'ASO', product)
  const thin = find(r, 'R08', 'R07')
  if (thin) return call('watch', 'watch_sample', thin.lead, product)
  return null
}

// ---- evidence ----
function evidencePool(r: Read) {
  const { o, c, h } = r
  const b = o.bundle
  const product = h.scope.product
  const pool: Record<string, EvidenceItem> = {}
  const add = (
    id: string,
    source: EvidenceItem['source'],
    label: string,
    owner: Role,
    value: string,
    baseline: string,
    change: string,
    stance: Stance,
    tone: Tone,
    note: string,
    factIds: string[],
    metric: string | null,
  ) => {
    pool[id] = {
      id: id + ':' + o.scope.id,
      source,
      label,
      owner,
      value,
      baseline,
      change,
      stance,
      tone,
      note,
      factIds,
      metric,
    }
  }
  const moved = (v: N, by: number) => v !== null && Math.abs(v) >= by
  const unknown = (id: string, feed: Feed, label: string) =>
    add(
      id,
      feed,
      label,
      feedOwner(feed, h.scope),
      'N/A',
      'N/A',
      '',
      'unknown',
      'warn',
      reasonFor(b[feed]) ?? 'Not available for this report',
      [b[feed].id],
      null,
    )
  // Outcome metrics
  const { cpa, acquisitions, spend, qualityRate } = o
  if (cpa.status === 'ok')
    add(
      'cost',
      'bi',
      'Cost / acquisition',
      'Measurement',
      eur(cpa.value),
      eur(cpa.baseline),
      rel(cpa.change.rel),
      r.costRisk ? 'supports' : 'context',
      cpa.tone,
      r.costRisk
        ? 'Spend ' +
            moveWord(spend.change.rel) +
            ', verified acquisitions ' +
            moveWord(acquisitions.change.rel) +
            '.'
        : cpa.vsTarget.state === 'below'
          ? 'At or below target.'
          : 'Inside the trigger.',
      cpa.provenance.sourceIds,
      'kpi:cpa',
    )
  else
    add(
      'cost',
      'bi',
      'Cost / acquisition',
      'Measurement',
      'N/A',
      eur(cpa.baseline),
      '',
      'unknown',
      'warn',
      cpa.reason,
      [b.bi.id],
      null,
    )
  if (spend.status === 'ok')
    add(
      'spend',
      'bi',
      'Matched spend',
      product,
      eur(spend.value),
      eur(spend.baseline),
      rel(spend.change.rel),
      moved(spend.change.rel, r.cfg.spendFlatPct) ? 'supports' : 'context',
      spend.tone,
      moved(spend.change.rel, r.cfg.spendFlatPct) ? 'Spend moved against baseline.' : 'Spend is steady.',
      spend.provenance.sourceIds,
      'kpi:spend',
    )
  if (acquisitions.status === 'ok')
    add(
      'acquisitions',
      'bi',
      'Verified acquisitions',
      'Measurement',
      int(acquisitions.value),
      int(acquisitions.baseline),
      rel(acquisitions.change.rel),
      r.volumeRisk ? 'supports' : moved(acquisitions.change.rel, 10) ? 'context' : 'contrast',
      acquisitions.tone,
      r.volumeRisk ? 'Fewer mature outcomes.' : 'Mature outcomes are steady.',
      acquisitions.provenance.sourceIds,
      'kpi:acquisitions',
    )
  if (qualityRate.status === 'ok')
    add(
      'quality',
      'quality',
      'Quality rate',
      'Measurement',
      pc(qualityRate.value),
      pc(qualityRate.baseline),
      pts(qualityRate.change.points),
      r.qualityRisk ? 'supports' : 'contrast',
      qualityRate.tone,
      r.qualityRisk ? 'Fewer acquired users completed the quality check.' : 'Quality held.',
      qualityRate.provenance.sourceIds,
      'kpi:quality',
    )
  else if (o.quality)
    add(
      'quality',
      'quality',
      'Quality rate',
      'Measurement',
      'N/A',
      pc(qualityRate.baseline),
      '',
      'unknown',
      'warn',
      qualityRate.reason,
      [o.quality.id],
      null,
    )
  if (b.bi.canonical_count !== null && b.bi.aligned_count !== null && available(b.bi)) {
    const same = b.bi.canonical_count === b.bi.aligned_count
    add(
      'counts',
      'bi',
      'Outcome counts',
      'Measurement',
      int(b.bi.canonical_count) + ' verified vs ' + int(b.bi.aligned_count) + ' matched',
      'Equal',
      int(b.bi.canonical_count) + ' vs ' + int(b.bi.aligned_count),
      same ? 'context' : 'supports',
      same ? 'neutral' : 'warn',
      same
        ? 'The outcome report and the reconciliation feed agree.'
        : 'The outcome report says ' +
            int(b.bi.canonical_count) +
            '; the reconciliation feed matched ' +
            int(b.bi.aligned_count) +
            '.',
      [b.bi.id],
      null,
    )
    add(
      'mapping',
      'bi',
      'Event mapping',
      'Measurement',
      b.bi.mapping === 'PASS' ? 'Passed' : b.bi.mapping === 'FAIL' ? 'Failed' : 'Not confirmed',
      'Passed',
      b.bi.mapping === 'PASS' ? 'Passed' : b.bi.mapping === 'FAIL' ? 'Failed' : 'Not confirmed',
      b.bi.mapping === 'PASS' ? 'context' : 'supports',
      b.bi.mapping === 'PASS' ? 'neutral' : 'bad',
      b.bi.mapping === 'PASS' ? 'Mapping check passed.' : 'Cost cannot be trusted until this passes.',
      [b.bi.id],
      null,
    )
  }
  // Demand, store and delivery context
  if (c.interest.now !== null)
    add(
      'search',
      'ppc',
      'PPC search interest',
      'PPC',
      int(c.interest.now),
      int(c.interest.ref),
      rel(c.interest.relative),
      moved(c.interest.relative, 20) ? 'supports' : 'context',
      (c.interest.relative ?? 0) >= 25 ? 'good' : 'neutral',
      (c.interest.relative ?? 0) >= 25 ? 'Demand proxy is up.' : 'Demand proxy is steady.',
      [b.ppc.id],
      'interest',
    )
  else unknown('search', 'ppc', 'PPC search interest')
  if (c.visitors.now !== null) {
    add(
      'visitors',
      'app',
      'iOS page visitors',
      'ASO',
      int(c.visitors.now),
      int(c.visitors.ref),
      rel(c.visitors.relative),
      moved(c.visitors.relative, 15) ? 'supports' : 'context',
      (c.visitors.relative ?? 0) >= 15 ? 'good' : 'neutral',
      c.visitors.valid ? 'Eligible unique visitors, iOS only.' : 'Sample too small to compare.',
      [b.app.id],
      'visitors',
    )
    const down = (c.conversion.points ?? 0) <= -5
    add(
      'conversion',
      'app',
      'iOS page conversion',
      'ASO',
      pc(c.conversion.now),
      pc(c.conversion.ref),
      pts(c.conversion.points),
      down ? 'supports' : 'contrast',
      down ? 'bad' : 'neutral',
      down ? 'More visitors, fewer downloads per visitor.' : 'Page conversion held.',
      [b.app.id],
      'conversion',
    )
  } else unknown('visitors', 'app', 'iOS page visitors')
  if (h.scope.family === 'event') {
    const state = b.calendar.state
    const confirmed = state === 'Confirmed' && r.eventIn !== null
    add(
      'event',
      'calendar',
      b.calendar.label ?? 'Event',
      product,
      confirmed
        ? 'Confirmed, ' + (r.eventIn! >= 0 ? 'starts in ' + Math.round(r.eventIn!) + ' h' : 'started')
        : state,
      'n/a',
      confirmed ? (r.eventIn! >= 0 ? 'in ' + Math.round(r.eventIn!) + ' h' : 'started') : 'Not confirmed',
      confirmed ? 'supports' : 'unknown',
      confirmed ? 'good' : 'warn',
      confirmed ? 'A confirmed start supports readiness checks.' : 'No confirmed start time.',
      [b.calendar.id],
      null,
    )
  }
  if (c.ctr.now !== null) {
    const steady = !moved(c.ctr.relative, 20)
    add(
      'ctr',
      'social',
      'Social click rate',
      product,
      number(c.ctr.now, 2) + '%',
      number(c.ctr.ref, 2) + '%',
      rel(c.ctr.relative),
      steady ? 'contrast' : 'supports',
      (c.ctr.relative ?? 0) <= -20 ? 'bad' : 'neutral',
      steady ? 'Delivery response is unchanged.' : 'Delivery response moved.',
      [b.social.id],
      'ctr',
    )
    if (moved(c.frequency.relative, 25))
      add(
        'frequency',
        'social',
        'Social frequency',
        product,
        number(c.frequency.now, 2),
        number(c.frequency.ref, 2),
        rel(c.frequency.relative),
        'supports',
        'warn',
        'The same people saw the ads more often.',
        [b.social.id],
        'frequency',
      )
    if (moved(c.exposure.relative, 20))
      add(
        'exposure',
        'social',
        'Social impressions',
        product,
        int(c.exposure.now),
        int(c.exposure.ref),
        rel(c.exposure.relative),
        'supports',
        'neutral',
        'Paid social exposure moved.',
        [b.social.id],
        'exposure',
      )
  } else unknown('ctr', 'social', 'Social click rate')
  if (moved(c.midpoint.relative, 25) && c.midpoint.now !== null)
    add(
      'estimate',
      'estimate',
      'Market estimate',
      'ASO',
      int(c.midpoint.now),
      int(c.midpoint.ref),
      rel(c.midpoint.relative),
      'context',
      'neutral',
      'Modelled estimate, not first-party data.',
      [b.estimate.id],
      'midpoint',
    )
  return pool
}
const chipOrder: Record<Kind, string[]> = {
  risk_funnel: ['search', 'conversion', 'cost'],
  risk_landing: ['ctr', 'acquisitions', 'cost'],
  risk_spend: ['spend', 'acquisitions', 'cost'],
  risk_volume: ['acquisitions', 'spend', 'cost'],
  risk_both: ['spend', 'acquisitions', 'cost'],
  risk_target: ['cost', 'spend', 'acquisitions'],
  risk_quality: ['quality', 'cost', 'acquisitions'],
  hold_outcome: ['counts', 'mapping', 'cost', 'spend'],
  hold_governance: ['ctr', 'cost', 'spend'],
  hold_shared: ['search', 'visitors', 'cost'],
  hold_scope: ['search', 'visitors', 'cost'],
  hold_conflict: ['search', 'visitors', 'cost'],
  hold_calendar: ['event', 'search', 'cost'],
  hold_feed: ['search', 'visitors', 'cost'],
  funnel_store: ['conversion', 'visitors', 'cost'],
  funnel_landing: ['ctr', 'acquisitions', 'cost'],
  opp_event: ['search', 'visitors', 'event'],
  opp_demand: ['search', 'visitors', 'cost'],
  opp_overlap: ['search', 'exposure', 'acquisitions'],
  watch_demand: ['search', 'visitors', 'cost'],
  watch_gap: ['counts', 'mapping', 'spend'],
  watch_small: ['acquisitions', 'visitors', 'spend'],
  watch_fatigue: ['frequency', 'ctr', 'cost'],
  watch_estimate: ['estimate', 'visitors', 'cost'],
  watch_sample: ['visitors', 'acquisitions', 'cost'],
}

// ---- wording ----
interface Copy {
  title: string
  summary: string
  /** Next step for the product team, PPC, ASO and Measurement, in this order. */
  actions: [string, string, string, string]
  plan: string
  success: string
  stop: string
  whyNot: string
  unknowns: string[]
  alternatives: string[]
}
function copyFor(call: Call, r: Read): Copy {
  const { o, c, cfg } = r
  const cost = o.cost.ok ? eur(o.cpa.value) : 'not readable'
  const target = eur(o.cpa.target)
  const spendRel = moveWord(o.spend.change.rel)
  const volRel = moveWord(o.acquisitions.change.rel)
  const searchRel = rel(c.interest.relative)
  const visitorRel = rel(c.visitors.relative)
  const day = weekdayName(o.day, true)
  const readable = 'Stop reading the comparison if reconciliation, maturity or quality checks fail.'
  const riskPlan =
    'Compare cost and verified acquisitions on the next matched ' + day + ' cohort after the check.'
  const riskSuccess =
    'Cost within ' +
    cfg.cpaAboveTargetPct +
    '% of the ' +
    target +
    ' target on at least ' +
    THRESHOLDS.minVolume +
    ' mature verified acquisitions.'
  const noTest = 'The evidence is too thin for a readable test.'
  const nextRead = 'Read the next matched ' + day + ' report. No test is proposed.'
  const trigger = 'It becomes a decision only if a trigger listed in Data & rules is met.'
  const measurementConfirm = 'Confirm the mature verified count and cost baseline.'
  switch (call.kind) {
    case 'risk_funnel':
      return {
        title: 'Check the app funnel before changing spend',
        summary:
          'Cost is ' +
          cost +
          ' against a ' +
          target +
          ' target while iOS page conversion fell from ' +
          pc(c.conversion.ref) +
          ' to ' +
          pc(c.conversion.now) +
          '.',
        actions: [
          'Check the traffic path to the app page; change no spend yet.',
          'Check search coverage and query mix; share changes with ASO.',
          'Verify the iOS page release and that the page is live.',
          measurementConfirm,
        ],
        plan: riskPlan,
        success: riskSuccess,
        stop: readable,
        whyNot: '',
        unknowns: [
          'Whether the page release caused the conversion drop.',
          'Android page coverage for this theme.',
        ],
        alternatives: ['Traffic mix or page assignment changed.', 'Store reporting arrived late.'],
      }
    case 'risk_landing':
      return {
        title: 'Check landing quality before changing spend',
        summary:
          'Cost is ' + cost + ' against a ' + target + ' target after a click rise that did not convert.',
        actions: [
          'Check the creative promise against the landing path; change no spend yet.',
          'Check whether search traffic to this landing path changed.',
          'Confirm the store page is unchanged for this path.',
          measurementConfirm,
        ],
        plan: riskPlan,
        success: riskSuccess,
        stop: readable,
        whyNot: '',
        unknowns: ['Whether the extra clicks came from a different audience.'],
        alternatives: ['Placement or audience mix shifted toward lower intent.'],
      }
    case 'risk_spend':
      return {
        title: 'Review the spend increase before it continues',
        summary:
          'Cost is ' +
          cost +
          ' against a ' +
          target +
          ' target: spend ' +
          eur(o.spend.value) +
          ' (' +
          spendRel +
          '), verified acquisitions ' +
          int(o.acquisitions.value) +
          ' (' +
          volRel +
          ').',
        actions: [
          'Find what drove the extra spend; propose a correction for approval.',
          'Check whether search spend or prices rose in this scope.',
          'Confirm store page conversion is unchanged for this path.',
          'Confirm spend reconciliation and the verified count.',
        ],
        plan: riskPlan,
        success: riskSuccess,
        stop: readable,
        whyNot: '',
        unknowns: ['Which channel carried the extra spend.', 'Whether later cohorts will mature higher.'],
        alternatives: [
          'A planned budget step that has not produced outcomes yet.',
          'Auction prices rose market-wide.',
        ],
      }
    case 'risk_volume':
      return {
        title: 'Find why verified acquisitions fell',
        summary:
          'Verified acquisitions ' +
          volRel +
          ' with spend ' +
          spendRel +
          (o.cost.ok
            ? '; cost is ' + cost + ' against a ' + target + ' target.'
            : '; cost is not readable at this volume.'),
        actions: [
          'Check delivery, audience and landing path for the lost acquisitions.',
          'Check search coverage and query mix for lost volume.',
          'Check store page availability and conversion for this path.',
          'Confirm the verified count is complete and mature.',
        ],
        plan: riskPlan,
        success:
          'Verified acquisitions within ' +
          cfg.volumeDropPct +
          '% of baseline and cost within ' +
          cfg.cpaAboveTargetPct +
          '% of the ' +
          target +
          ' target.',
        stop: readable,
        whyNot: '',
        unknowns: ['Which funnel stage lost the volume.'],
        alternatives: ['A tracking or onboarding change reduced counted outcomes.', 'Seasonal demand fell.'],
      }
    case 'risk_both':
      return {
        title: 'Check rising cost and falling volume together',
        summary:
          'Cost is ' +
          cost +
          ' against a ' +
          target +
          ' target: spend ' +
          eur(o.spend.value) +
          ' (' +
          spendRel +
          '), verified acquisitions ' +
          int(o.acquisitions.value) +
          ' (' +
          volRel +
          ').',
        actions: [
          'Review spend drivers and delivery together; propose a correction for approval.',
          'Check search prices, coverage and query mix in this scope.',
          'Check store page conversion for this path.',
          measurementConfirm,
        ],
        plan: riskPlan,
        success: riskSuccess,
        stop: readable,
        whyNot: '',
        unknowns: ['Whether spend and volume moved for the same reason.'],
        alternatives: ['Mix shifted toward a more expensive audience.'],
      }
    case 'risk_target':
      return {
        title: 'Review cost above the configured target',
        summary:
          'Cost is ' +
          cost +
          ', ' +
          rel(o.cpa.vsTarget.rel) +
          ' against the ' +
          target +
          ' target, with spend and volume near baseline.',
        actions: [
          'Review whether this scope can reach target; propose a change.',
          'Share search cost per click and coverage for this scope.',
          'Confirm store conversion is steady for this path.',
          'Confirm the target and baseline apply to this cohort.',
        ],
        plan: riskPlan,
        success: riskSuccess,
        stop: readable,
        whyNot: '',
        unknowns: ['Whether the configured target still fits this scope.'],
        alternatives: ['The baseline itself sits above target.'],
      }
    case 'risk_quality':
      return {
        title: 'Check acquisition quality before adding spend',
        summary:
          'Quality rate fell from ' +
          pc(o.qualityRate.baseline) +
          ' to ' +
          pc(o.qualityRate.value) +
          (o.cost.ok
            ? ' while cost is ' + cost + '; low cost alone is not enough.'
            : '; cost is not readable for this report.'),
        actions: [
          'Review audience, offer and creative mix behind the weaker quality cohort.',
          'Check whether query mix shifted toward lower-intent terms.',
          'Check whether onboarding or page changes coincide with the drop.',
          'Confirm the quality cohort is mature and defined as before.',
        ],
        plan: 'Compare the D+7 quality rate of the next matched ' + day + ' cohort with the same baseline.',
        success:
          'Quality rate within ' +
          cfg.qualityDropPoints +
          ' points of baseline on a mature cohort of at least ' +
          cfg.minQualityCohort +
          '.',
        stop: readable,
        whyNot: '',
        unknowns: ['Which audience or placement brought the weaker cohort.'],
        alternatives: ['An onboarding change, not acquisition mix, lowered completion.'],
      }
    case 'hold_outcome': {
      const k = o.cost.kind
      return {
        title:
          k === 'pending'
            ? 'Wait for the outcome report before reading cost'
            : k === 'immature'
              ? 'Wait for the cohort to mature'
              : k === 'mapping'
                ? 'Fix outcome mapping before reading cost'
                : k === 'zero'
                  ? 'Confirm the zero verified count first'
                  : k === 'spend'
                    ? 'Confirm matched spend before reading cost'
                    : 'Reconcile outcome counts before reading cost',
        summary: 'Cost cannot be read. ' + o.cost.reason + '. A data gap, not performance.',
        actions: [
          'Hold cost-based changes here until Measurement clears the report.',
          'Do not read search efficiency here until the hold clears.',
          'Read store data only; the funnel end waits for the hold.',
          k === 'pending'
            ? 'Chase the outcome report; confirm when it will be complete.'
            : k === 'immature'
              ? 'Confirm the date this cohort matures.'
              : k === 'mapping'
                ? 'Fix the event mapping, then re-run reconciliation; both must pass.'
                : k === 'zero'
                  ? 'Confirm whether zero verified acquisitions is real or a reporting gap.'
                  : k === 'spend'
                    ? 'Confirm whether the missing spend is real or a reconciliation gap.'
                    : 'Reconcile the two outcome counts; confirm which is correct.',
        ],
        plan: 'Re-read this scope once the hold clears. No performance comparison before that.',
        success:
          k === 'mapping'
            ? 'Mapping passes and both counts match on a mature cohort.'
            : 'The outcome report is complete, mature and reconciled.',
        stop: 'Do not act on cost for this scope while the hold stands.',
        whyNot: 'A test cannot be read while the outcome metric is on hold.',
        unknowns: ['Cost per verified acquisition for this report.', 'Whether performance changed at all.'],
        alternatives: ['Performance may be unchanged; the report simply cannot show it yet.'],
      }
    }
    case 'hold_governance':
    case 'hold_shared':
    case 'hold_scope':
    case 'hold_conflict':
    case 'hold_calendar':
    case 'hold_feed': {
      const name = call.feed ? feedWords[call.feed] : 'the evidence'
      const title = {
        hold_governance: 'Complete the governance review first',
        hold_shared: 'Find an independent second source first',
        hold_scope: 'Fix the scope mismatch before comparing',
        hold_conflict: 'Resolve conflicting discovery signals first',
        hold_calendar: 'Confirm the event before reading demand',
        hold_feed: 'Restore ' + name + ' before reading demand',
      }[call.kind]
      const ownerStep = {
        hold_governance: 'Get the documented policy review for this creative group.',
        hold_shared: 'Confirm whether store discovery derives from search; find an independent source.',
        hold_scope: 'Correct the scope, day or definition mismatch; re-run the check.',
        hold_conflict: 'Check release timing and Android coverage; do not extrapolate across systems.',
        hold_calendar: 'Confirm the event status and local start time.',
        hold_feed: 'Restore ' + name + ' or confirm when it will be current.',
      }[call.kind]
      const wait = 'Hold demand conclusions here until the evidence hold clears.'
      const by = (role: Role, other: string) => (call.owner === role ? ownerStep : other)
      return {
        title,
        summary:
          (call.issue ?? 'Evidence is on hold') +
          '. ' +
          (o.cost.ok ? 'Cost stays readable at ' + cost + '; ' : '') +
          'demand conclusions wait.',
        actions: [
          by(r.h.scope.product, wait),
          by('PPC', 'Propose no search changes on this evidence yet.'),
          by('ASO', 'Keep store readings separate until the hold clears.'),
          by('Measurement', 'Confirm cost stays readable; note the evidence hold.'),
        ],
        plan: 'Re-read this scope once the evidence is current and independent.',
        success: 'Every required source is current, independent and matched to this scope.',
        stop: 'Do not infer demand or an opportunity while the hold stands.',
        whyNot: 'A test needs current, independent evidence first.',
        unknowns: ['Whether demand moved at all in this scope.'],
        alternatives: ['The movement may come from one source counted twice or from late data.'],
      }
    }
    case 'funnel_store':
      return {
        title: 'Check the iOS page conversion drop',
        summary:
          'iOS page conversion fell from ' +
          pc(c.conversion.ref) +
          ' to ' +
          pc(c.conversion.now) +
          ' with visitors ' +
          visitorRel +
          '; cost is ' +
          (o.cost.ok ? cost + ', inside its triggers.' : 'not readable.'),
        actions: [
          'Check the traffic path into the app page; change nothing yet.',
          'Check search coverage and query mix; share changes with ASO.',
          'Verify the iOS page release and that the page is live.',
          measurementConfirm,
        ],
        plan: 'Compare iOS page conversion on the next matched ' + day + ' after the page check.',
        success:
          'Page conversion back within 5 points of the ' +
          pc(c.conversion.ref) +
          ' baseline with cost inside target.',
        stop: readable,
        whyNot: '',
        unknowns: ['Whether a page release caused the drop.', 'Android page coverage for this theme.'],
        alternatives: ['Traffic mix changed.', 'Store reporting arrived late.'],
      }
    case 'funnel_landing':
      return {
        title: 'Check landing quality after the click rise',
        summary:
          'Social click rate ' +
          rel(c.ctr.relative) +
          ' while verified landing conversion fell; cost is ' +
          (o.cost.ok ? cost + ', inside its triggers.' : 'not readable.'),
        actions: [
          'Check the creative promise against the landing path before adding spend.',
          'Check whether search traffic to this landing path changed.',
          'Confirm the store page is unchanged for this path.',
          measurementConfirm,
        ],
        plan: riskPlan,
        success: 'Verified landing conversion back within 5 points of baseline with cost inside target.',
        stop: readable,
        whyNot: '',
        unknowns: ['Whether the extra clicks came from a different audience.'],
        alternatives: ['Placement or audience mix shifted toward lower intent.'],
      }
    case 'opp_event':
    case 'opp_demand': {
      const event = call.kind === 'opp_event'
      return {
        title: event ? 'Verify event demand with a bounded test' : 'Verify shared demand with a bounded test',
        summary:
          'Search interest ' +
          searchRel +
          ' and iOS visitors ' +
          visitorRel +
          (event
            ? ' before ' +
              (o.bundle.calendar.label ?? 'the event') +
              ' (confirmed, in ' +
              Math.round(r.eventIn ?? 0) +
              ' h)'
            : ' in the same theme') +
          '; cost ' +
          cost +
          ' is within target.',
        actions: [
          event
            ? 'Confirm creative and offer readiness; agree a bounded test with PPC.'
            : 'Confirm creative readiness; agree a bounded test with PPC.',
          'Confirm theme coverage; propose a bounded validation test for approval.',
          'Confirm the theme page is live and eligible on iOS.',
          'Set the comparison cohort; confirm cost and quality stay readable.',
        ],
        plan: 'Proposed, not approved: a bounded test in this scope against a comparable control, read on mature verified acquisitions.',
        success:
          'Cost stays within ' +
          cfg.cpaAboveTargetPct +
          '% of the ' +
          target +
          ' target and quality within ' +
          cfg.qualityDropPoints +
          ' points of baseline.',
        stop: 'Stop if cost passes the target trigger, quality falls 5 points or a source goes on hold.',
        whyNot: '',
        unknowns: [
          'Whether the extra demand converts at the same cost.',
          'Total market volume: search interest is a proxy.',
        ],
        alternatives: ['News or a seasonal swing lifted interest.', 'Auction coverage changed.'],
      }
    }
    case 'opp_overlap':
      return {
        title: 'Test for channel overlap before changing budgets',
        summary:
          'Branded search ' +
          searchRel +
          ' and social impressions ' +
          rel(c.exposure.relative) +
          ' rose together while verified acquisitions barely moved; a holdout test would tell.',
        actions: [
          'Agree a holdout test with PPC before changing either channel.',
          'Propose a branded-search holdout test for approval; change nothing yet.',
          'Confirm page traffic is steady; nothing else is needed.',
          'Design the holdout comparison; confirm verified outcomes stay readable.',
        ],
        plan: 'Proposed, not approved: a holdout comparison between matched cohorts, read on mature verified acquisitions.',
        success: 'The holdout shows whether verified acquisitions change when one channel pauses.',
        stop: 'Stop if cost passes the target trigger or a source goes on hold.',
        whyNot: '',
        unknowns: [
          'Whether the two channels reach the same people.',
          'Incremental effect of either channel.',
        ],
        alternatives: ['Both channels responded to the same outside demand.'],
      }
    case 'watch_demand':
      return {
        title: 'Demand is up; efficiency is not verified',
        summary:
          'Search interest ' +
          searchRel +
          ' and iOS visitors ' +
          visitorRel +
          ', but ' +
          lower(o.cost.ok ? o.qualityRate.reason : o.cost.reason) +
          '. No opportunity is claimed.',
        actions: [
          'Note the demand signal; propose nothing until cost and quality are readable.',
          'Confirm theme coverage; hold test proposals until cost and quality are readable.',
          'Confirm the theme page is live and eligible on iOS.',
          'Say when cost and quality will be readable for this cohort.',
        ],
        plan: nextRead,
        success: 'Cost and quality are both readable and inside their triggers.',
        stop: trigger,
        whyNot: 'An opportunity needs readable cost and quality first.',
        unknowns: ['Cost or quality for this cohort.'],
        alternatives: ['The extra demand may convert at a worse cost.'],
      }
    case 'watch_gap':
      return {
        title: 'Explain the small count gap',
        summary: 'Cost is withheld. ' + o.cost.reason + '. Mapping passes, so only the exact cost waits.',
        actions: [
          'Nothing needed from you; cost returns once the counts match.',
          'Nothing needed from you; search readings are unaffected.',
          'Nothing needed from you; store readings are unaffected.',
          'Reconcile the two counts; cost is published once they match.',
        ],
        plan: nextRead,
        success: 'Both outcome counts match on a mature cohort.',
        stop: 'It becomes a hold if the gap reaches 10 events and 15% of the count.',
        whyNot: noTest,
        unknowns: ['Exact cost for this report.'],
        alternatives: ['A timing difference between the two reports.'],
      }
    case 'watch_small':
      return {
        title: 'Wait for a larger sample',
        summary:
          'Only ' +
          int(o.bundle.bi.canonical_count) +
          ' mature verified acquisitions (minimum ' +
          cfg.minVerified +
          '); cost and other movements are too small to read.',
        actions: [
          'Keep the scope running as planned until the sample is readable.',
          'Nothing needed from you; search volume here is too small to compare.',
          'Nothing needed from you; page visitors are too few to compare.',
          'Flag when this scope reaches ' + cfg.minVerified + ' mature verified acquisitions.',
        ],
        plan: nextRead,
        success: 'At least ' + cfg.minVerified + ' mature verified acquisitions in one matched cohort.',
        stop: trigger,
        whyNot: noTest,
        unknowns: ['Cost and conversion for this scope.'],
        alternatives: ['Movements this small are usually noise.'],
      }
    case 'watch_fatigue':
      return {
        title: 'Watch creative fatigue signs',
        summary:
          'Frequency ' +
          rel(c.frequency.relative) +
          ' and click rate ' +
          rel(c.ctr.relative) +
          '; verified cost is ' +
          cost +
          ', so outcomes are steady so far.',
        actions: [
          'Plan a creative refresh check; outcomes are steady so far.',
          'Nothing needed from you; search readings are unaffected.',
          'Nothing needed from you; store readings are unaffected.',
          'Keep cost and quality for this cohort in the next report.',
        ],
        plan: nextRead,
        success: 'Click rate recovers or cost stays inside its triggers.',
        stop: trigger,
        whyNot: 'Outcomes have not moved, so there is nothing to test yet.',
        unknowns: ['Whether the same audience is saturated.'],
        alternatives: ['Audience size shrank, raising frequency.'],
      }
    case 'watch_estimate':
      return {
        title: 'Treat the market estimate as context',
        summary:
          'A market estimate moved ' +
          rel(c.midpoint.relative) +
          ' without matching first-party movement; cost is ' +
          cost +
          '.',
        actions: [
          'Do not plan on a modelled estimate alone.',
          'Nothing needed from you; search interest here is steady.',
          'Compare the estimate with first-party store data first.',
          'Nothing needed from you; verified outcomes are steady.',
        ],
        plan: nextRead,
        success: 'First-party store or search data confirms or rejects the estimate.',
        stop: trigger,
        whyNot: 'A modelled estimate alone cannot support a test.',
        unknowns: ['Whether the category really moved.'],
        alternatives: ['The estimate model changed.'],
      }
    default:
      return {
        title: 'Wait for a readable sample',
        summary:
          'A movement in this scope rests on too small a sample to read; cost is ' +
          (o.cost.ok ? cost : 'not readable') +
          '.',
        actions: [
          'Keep the scope running as planned.',
          'Nothing needed from you; search readings are unaffected.',
          'Check the store sample is large enough before comparing.',
          'Flag when the sample becomes readable.',
        ],
        plan: nextRead,
        success: 'A matched sample large enough to compare.',
        stop: trigger,
        whyNot: noTest,
        unknowns: ['Whether the movement is real.'],
        alternatives: ['Movements this small are usually noise.'],
      }
  }
}

// ---- impact, priority, deadline ----
function impactOf(call: Call, r: Read): Impact {
  const { o } = r
  const cpa = o.cpa
  const spend = o.spend.value
  const count = o.acquisitions.value
  const gap =
    cpa.status === 'ok' && cpa.target !== null && spend !== null && count !== null
      ? Math.max(0, spend - cpa.target * count)
      : null
  const base = {
    gapToTarget: gap,
    gapLabel:
      gap === null
        ? 'Not calculated: cost is not readable'
        : gap > 0
          ? eur(Math.round(gap)) + ' above target cost at observed volume'
          : 'At or below target cost at observed volume',
    formula:
      gap === null
        ? 'max(0, spend − target × verified acquisitions)'
        : 'max(0, ' + eur(spend) + ' − ' + eur(cpa.target) + ' × ' + int(count) + ')',
    driver: r.driver,
  }
  if (call.riskKind === 'quality')
    return {
      measure: 'quality_vs_baseline',
      label: 'Quality rate',
      value: pc(o.qualityRate.value) + ' vs ' + pc(o.qualityRate.baseline) + ' baseline',
      change: pts(o.qualityRate.change.points) + ' vs baseline',
      tone: 'bad',
      ...base,
    }
  if (call.riskKind === 'volume' && (!r.costRisk || cpa.status !== 'ok'))
    return {
      measure: 'volume_vs_baseline',
      label: 'Verified acquisitions',
      value: int(count) + ' vs ' + int(o.acquisitions.baseline) + ' baseline',
      change: rel(o.acquisitions.change.rel) + ' vs baseline',
      tone: 'bad',
      ...base,
    }
  if (cpa.status !== 'ok')
    return {
      measure: 'none',
      label: 'Cost / acquisition',
      value: 'N/A',
      change: cpa.reason,
      tone: 'warn',
      ...base,
      driver: 'none',
    }
  const overTarget = (cpa.vsTarget.rel ?? 0) > 0
  return {
    measure: overTarget || !r.costRisk ? 'cpa_vs_target' : 'cpa_vs_baseline',
    label: 'Cost / acquisition',
    value: eur(cpa.value) + ' vs ' + eur(cpa.target) + ' target',
    change: rel(cpa.change.rel) + ' vs baseline',
    tone: cpa.tone,
    ...base,
  }
}
const tierNames = ['Critical hold', 'Validated risk', 'Hold or opportunity', 'Watch']

// ---- assembly ----
export interface ScopeResult {
  kpis: ScopeKpis
  decision: BusinessDecision | null
  health: SourceHealth['items']
  /** Sort key, lower first. */
  rank: [number, number, number, string]
}
export function decide(
  h: History,
  signals: Signal[],
  settings: Settings,
  cfg: Config,
  lens: Lens,
  snapshotClock: number,
): ScopeResult {
  const day = settings.filters.day
  const scope = scopeRef(h.scope)
  const o = outcomeFor(h, day, scope, cfg)
  const c = compareAll(h, day)
  const b = o.bundle
  const readAt = readTime(day, h.scope.market, snapshotClock)
  const eventIn =
    h.scope.family === 'event' && b.calendar.state === 'Confirmed' && b.calendar.start_utc
      ? (Date.parse(b.calendar.start_utc) - readAt) / 3600000
      : null
  const s = o.spend.change.rel
  const v = o.acquisitions.change.rel
  const costRisk =
    o.cpa.value !== null &&
    ((o.cpa.change.rel !== null && o.cpa.change.rel >= cfg.cpaAboveBaselinePct - EPS) ||
      (o.cpa.vsTarget.rel !== null && o.cpa.vsTarget.rel >= cfg.cpaAboveTargetPct - EPS))
  const volumeRisk =
    o.cost.level !== 'hold' &&
    // A count can only be said to have fallen against a baseline that is itself large enough to read.
    (o.acquisitions.baseline ?? 0) >= cfg.minVerified &&
    v !== null &&
    v <= -cfg.volumeDropPct + EPS &&
    s !== null &&
    s > -cfg.spendFlatPct
  const qualityRisk =
    o.cost.level !== 'hold' &&
    o.qualityRate.change.points !== null &&
    o.qualityRate.change.points <= -cfg.qualityDropPoints + EPS
  const up = s !== null && s > 1
  const down = v !== null && v < -1
  const driver: Impact['driver'] =
    up && down
      ? s! >= 3 * Math.abs(v!)
        ? 'spend'
        : Math.abs(v!) >= 3 * s!
          ? 'outcomes'
          : 'both'
      : up
        ? 'spend'
        : down
          ? 'outcomes'
          : 'none'
  const read: Read = { h, scope, o, c, signals, cfg, eventIn, costRisk, volumeRisk, qualityRisk, driver }
  const call = classify(read)

  // Source health for this scope. A late optional estimate is a notice and never a hold.
  const health: SourceHealth['items'] = []
  const note = (source: string, state: 'hold' | 'notice', reason: string, owner: Role) =>
    health.push({ source, scope: scope.label, state, reason, owner })
  if (o.cost.level === 'hold') note('Outcome report', 'hold', o.cost.reason, 'Measurement')
  else if (o.cost.kind === 'gap') note('Outcome report', 'notice', o.cost.reason, 'Measurement')
  if (o.quality && !o.quality.mature && o.cost.level !== 'hold')
    note('Quality cohort', 'notice', o.qualityRate.reason, 'Measurement')
  for (const sig of signals) {
    if (sig.rule === 'R06')
      for (const f of sig.needs) {
        if (f === 'bi') continue
        const reason =
          sig.blockedBy.find((x) => x.startsWith(sourceName[f]))?.slice(sourceName[f].length + 2) ??
          reasonFor(b[f]) ??
          sig.title
        note(
          sourceName[f],
          softFeeds.includes(f) ? 'notice' : 'hold',
          reason.charAt(0).toUpperCase() + reason.slice(1),
          feedOwner(f, h.scope),
        )
      }
    if (sig.rule === 'R05' && o.cost.level !== 'hold')
      note(sig.title, 'hold', sig.blockedBy[0] ?? sig.title, sig.lead)
  }

  const kpis: ScopeKpis = {
    scope,
    cpa: o.cpa,
    acquisitions: o.acquisitions,
    spend: o.spend,
    quality: o.qualityRate,
    funnel: o.funnel,
    disposition: call?.disposition ?? 'healthy',
    decisionId: call ? 'BD:' + scope.id + ':' + day : null,
  }
  if (!call) return { kpis, decision: null, health, rank: [9, 0, 0, scope.id] }

  const copy = copyFor(call, read)
  const impact = impactOf(call, read)
  const product = h.scope.product
  const actions: Record<Role, string> = {
    Sports: copy.actions[0],
    Gaming: copy.actions[0],
    PPC: copy.actions[1],
    ASO: copy.actions[2],
    Measurement: copy.actions[3],
  }
  const partners = scopeRoles(h.scope).filter((x) => x !== call.owner)
  const pool = evidencePool(read)
  const picked = chipOrder[call.kind].map((k) => pool[k]).filter(Boolean)
  const rest = Object.values(pool).filter((e) => !picked.includes(e))
  const chips = [
    ...picked,
    ...rest.filter((e) => e.stance === 'supports'),
    ...rest.filter((e) => e.stance !== 'supports'),
  ].slice(0, 3)
  const evidence = [...picked, ...rest.filter((e) => e.stance === 'supports' || e.stance === 'context')]
  const counterEvidence = rest.filter((e) => e.stance === 'contrast')
  const unknownItems = rest.filter((e) => e.stance === 'unknown')

  // Deadline, read on the morning after the report day.
  const readDay = shift(day, 1)
  const soon = eventIn !== null && eventIn >= 0 && eventIn <= 72
  const outcomeBlocked = o.cost.level === 'hold'
  const tier =
    call.disposition === 'measurement_hold'
      ? outcomeBlocked && soon
        ? 0
        : 2
      : call.disposition === 'efficiency_risk' || call.disposition === 'funnel_blocker'
        ? 1
        : call.disposition === 'opportunity'
          ? 2
          : 3
  const urgent =
    tier === 0 ||
    (tier === 1 && ((impact.gapToTarget ?? 0) > 0 || soon || call.disposition === 'funnel_blocker')) ||
    (call.disposition === 'opportunity' && soon)
  const deadline =
    tier === 3
      ? {
          date: shift(day, 7),
          label: 'Next ' + weekdayName(day, true) + ' report',
          reason: 'Nothing to act on before the next matched report.',
        }
      : urgent
        ? {
            date: readDay,
            label: 'Today',
            reason: soon
              ? 'A confirmed event starts in ' + Math.round(eventIn!) + ' hours.'
              : tier === 1 && (impact.gapToTarget ?? 0) > 0
                ? 'Cost is above target on the latest mature cohort.'
                : 'The funnel stage is losing volume now.',
          }
        : {
            date: shift(readDay, 1),
            label: 'Tomorrow',
            reason:
              call.disposition === 'measurement_hold'
                ? outcomeBlocked
                  ? 'Cost stays unreadable until the hold clears.'
                  : 'Demand conclusions wait until the evidence hold clears.'
                : 'No spend is above target today; check before the next report.',
          }
  const reasons = [
    tier === 0 ? 'Outcome metric blocked ahead of a confirmed event' : '',
    tier === 1 && (impact.gapToTarget ?? 0) > 0 ? impact.gapLabel : '',
    call.riskKind === 'quality' ? 'Quality rate ' + pts(o.qualityRate.change.points) + ' vs baseline' : '',
    volumeRisk ? 'Verified acquisitions ' + rel(v) + ' vs baseline' : '',
    soon ? 'Confirmed event in ' + Math.round(eventIn!) + ' hours' : '',
    tier === 2 && outcomeBlocked ? 'Cost cannot be read for this scope' : '',
    tier === 3 ? 'No trigger met' : '',
  ].filter(Boolean)

  // A test is read on cost, so it is offered only when cost is readable for this cohort.
  const testAvailable =
    o.cost.ok &&
    (call.disposition === 'efficiency_risk' ||
      call.disposition === 'funnel_blocker' ||
      call.disposition === 'opportunity')
  const report = available(b.bi)
  const dependencies: BusinessDecision['dependencies'] = o.cost.ok
    ? [
        {
          label: 'Outcome report complete, mature, mapped and reconciled',
          state: 'met',
          owner: 'Measurement',
        },
      ]
    : [
        { label: 'Outcome report complete', state: report ? 'met' : 'unmet', owner: 'Measurement' },
        {
          label: 'Outcome cohort mature',
          state: !report ? 'unknown' : b.bi.mature ? 'met' : 'unmet',
          owner: 'Measurement',
        },
        {
          label: 'Event mapping passed',
          state: !report
            ? 'unknown'
            : b.bi.mapping === 'PASS'
              ? 'met'
              : b.bi.mapping === 'FAIL'
                ? 'unmet'
                : 'unknown',
          owner: 'Measurement',
        },
        {
          label: 'Verified and matched counts agree',
          state: !report ? 'unknown' : b.bi.canonical_count === b.bi.aligned_count ? 'met' : 'unmet',
          owner: 'Measurement',
        },
        ...(o.cost.kind === 'small'
          ? [
              {
                label: 'At least ' + cfg.minVerified + ' mature verified acquisitions',
                state: 'unmet' as const,
                owner: 'Measurement' as const,
              },
            ]
          : []),
      ]
  dependencies.push({
    label: 'Quality cohort mature',
    state: o.qualityRate.status === 'ok' ? 'met' : 'unknown',
    owner: 'Measurement',
  })
  if (h.scope.family === 'event')
    dependencies.push({ label: 'Event confirmed', state: eventIn !== null ? 'met' : 'unmet', owner: product })
  if (call.kind === 'risk_funnel' || call.kind === 'funnel_store')
    dependencies.push({
      label: 'iOS page release verified',
      state: b.app.page_quality === 'Verified' ? 'met' : 'unmet',
      owner: 'ASO',
    })
  if (call.kind === 'opp_event' || call.kind === 'opp_demand')
    dependencies.push({
      label: 'Independent search and store sources',
      state: b.ppc.lineage !== b.app.lineage ? 'met' : 'unmet',
      owner: 'Measurement',
    })
  for (const item of health)
    if (item.state === 'notice' && item.source !== 'Outcome report' && item.source !== 'Quality cohort')
      dependencies.push({ label: item.source + ' current', state: 'unknown', owner: item.owner })
  const blocked: BusinessDecision['blocked'] = outcomeBlocked
    ? [
        { conclusion: 'Cost per verified acquisition', reason: o.cost.reason, owner: 'Measurement' },
        {
          conclusion: 'Any efficiency, scaling or test result',
          reason: 'Needs a readable cost first',
          owner: 'Measurement',
        },
      ]
    : call.disposition === 'measurement_hold'
      ? [
          {
            conclusion: 'Demand or opportunity in this scope',
            reason: call.issue ?? 'Evidence on hold',
            owner: call.owner,
          },
        ]
      : o.cost.level === 'watch'
        ? [{ conclusion: 'Exact cost for this report', reason: o.cost.reason, owner: 'Measurement' }]
        : []
  // A risk outranks an evidence hold, but the hold still blocks any demand conclusion in the same scope.
  if (call.disposition !== 'measurement_hold')
    for (const item of health)
      if (item.state === 'hold' && item.source !== 'Outcome report')
        blocked.push({
          conclusion: 'Demand or opportunity in this scope',
          reason: item.source + ': ' + lower(item.reason),
          owner: item.owner,
        })
  const role: Role = lens === 'All' ? call.owner : lens
  const asked = role === call.owner ? call.partner : call.owner
  const checks: Check[] = [
    { text: actions[call.owner], owner: call.owner, kind: 'lead' },
    { text: actions[call.partner], owner: call.partner, kind: 'partner' },
  ]
  // The role reading the brief always finds its own check in the list.
  if (role !== call.owner && role !== call.partner)
    checks.push({ text: actions[role], owner: role, kind: 'partner' })
  const whatIfs = presets(call, read)
  const evidenceVersion = hash(
    JSON.stringify([
      cfg.version,
      o.cpa.target,
      b,
      o.quality,
      [o.cpa.baseline, o.acquisitions.baseline, o.spend.baseline, o.qualityRate.baseline],
      call.kind,
      signals.map((x) => [x.rule, x.signature]),
    ]),
  )
  // Handoff: one decision, 40 to 80 words, plain text.
  const due =
    deadline.label === 'Today' || deadline.label === 'Tomorrow'
      ? 'Due ' + lower(deadline.label)
      : 'Review with the ' + lower(deadline.label)
  const third = partners.find((x) => x !== call.partner && x !== call.owner)
  // A pasted note outlives the screen: name the target and give the event a clock time, not a countdown.
  const pasted = copy.summary
    .replace(' is within target.', ' is within the ' + eur(o.cpa.target) + ' target.')
    .replace(/\(confirmed, in -?\d+ h\)/, () =>
      b.calendar.local_start ? '(confirmed, starts ' + b.calendar.local_start.replace(/ \d{4},/, ',') + ')' : '(confirmed)',
    )
  const parts = [
    scope.label + ', ' + formatDay(day) + ' report (' + call.label.toLowerCase() + '): ' + pasted,
    short[call.owner] + ' leads: ' + copy.actions[indexOf(call.owner)],
    short[call.partner] +
      ': ' +
      copy.actions[indexOf(call.partner)].replace('Nothing needed from you; ', 'No action; '),
    due + ' (' + formatDay(deadline.date) + ').',
    'Demo on synthetic data, not a live alert. Nothing was changed in any platform.',
  ]
  let handoff = parts.join(' ')
  if (words(handoff) < 40 && third)
    handoff = [
      ...parts.slice(0, 3),
      short[third] + ': ' + copy.actions[indexOf(third)],
      ...parts.slice(3),
    ].join(' ')
  if (words(handoff) < 40) handoff += ' Measure: ' + copy.plan
  if (words(handoff) > 80) handoff = [parts[0], parts[1], parts[3], parts[4]].join(' ')
  if (words(handoff) > 80) handoff = handoff.split(/\s+/).slice(0, 80).join(' ')

  const decision: BusinessDecision = {
    id: 'BD:' + scope.id + ':' + day,
    businessDisposition: call.disposition,
    riskKind: call.riskKind,
    label: call.label,
    tone: call.tone,
    scope,
    reportDate: day,
    asOf: iso(readAt),
    title: copy.title,
    summary: copy.summary,
    observedBusinessImpact: impact,
    current: {
      cpa: o.cpa.value,
      acquisitions: o.acquisitions.value,
      spend: o.spend.value,
      quality: o.qualityRate.value,
    },
    baseline: {
      cpa: o.cpa.baseline,
      acquisitions: o.acquisitions.baseline,
      spend: o.spend.baseline,
      quality: o.qualityRate.baseline,
      label: o.cpa.provenance.baselineLabel,
    },
    target: { cpa: o.cpa.target, label: 'Configured prototype target', configured: true },
    chips,
    evidence,
    counterEvidence,
    unknowns: [...copy.unknowns, ...unknownItems.map((e) => e.label + ': ' + lower(e.note) + '.')].slice(
      0,
      4,
    ),
    alternatives: copy.alternatives,
    dependencies,
    blocked,
    ownerRole: call.owner,
    partners,
    actions,
    myNextAction: actions[role],
    partnerRequest: short[asked] + ': ' + actions[asked],
    checks,
    deadline,
    measurementPlan: copy.plan,
    successCriterion: copy.success,
    stopCondition: copy.stop,
    testAvailable,
    whyNot: testAvailable
      ? ''
      : copy.whyNot || 'Cost is not readable for this cohort, so a test could not be read.',
    observations: signals.map((x) => ({ rule: x.rule, signalId: x.id, title: x.title })),
    priority: { tier, tierLabel: tierNames[tier], reasons },
    whatIfs,
    evidenceVersion,
    handoff,
  }
  function indexOf(roleName: Role) {
    return roleName === 'PPC' ? 1 : roleName === 'ASO' ? 2 : roleName === 'Measurement' ? 3 : 0
  }
  return {
    kpis,
    decision,
    health,
    rank: [
      tier,
      tier === 1 ? -(impact.gapToTarget ?? 0) : Date.parse(deadline.date) / 86400000,
      tier === 1 ? (v ?? 0) : call.disposition === 'opportunity' ? 0 : 1,
      scope.id,
    ],
  }
}

// ---- what-if presets: each changes one input (or one pair that only makes sense together) ----
function presets(call: Call, r: Read): WhatIfPreset[] {
  const { o, c } = r
  const id = o.scope.id
  const b = o.bundle.bi
  const count = b.canonical_count ?? 0
  const make = (
    key: string,
    label: string,
    about: string,
    knobs: Record<string, unknown>,
    clock?: number,
  ): WhatIfPreset => ({ id: id + '-' + key, label, about, case: id, knobs, ...(clock ? { clock } : {}) })
  const baseSpend = o.spend.baseline
  const baseCount = o.acquisitions.baseline
  const out: WhatIfPreset[] = []
  switch (call.kind) {
    case 'risk_funnel':
    case 'funnel_store': {
      const visitors = c.visitors.now ?? 0
      const restored = Math.round((visitors * (c.conversion.ref ?? 0)) / 100)
      out.push(
        make(
          'downloads',
          'Restore iOS downloads to ' + int(restored),
          'Changes one input: first-time downloads on the same page visitors. Verified outcomes stay as reported.',
          { downloads: restored },
        ),
      )
      if (baseSpend !== null)
        out.push(
          make(
            'spend',
            'Spend back at ' + eur(baseSpend),
            'Changes one input: matched spend. Outcomes stay as reported.',
            { spend: baseSpend },
          ),
        )
      break
    }
    case 'risk_spend':
    case 'risk_both':
    case 'risk_target':
    case 'risk_landing':
    case 'risk_volume':
      if (baseSpend !== null && Math.abs(o.spend.change.rel ?? 0) > 1)
        out.push(
          make(
            'spend',
            'Spend back at ' + eur(baseSpend),
            'Changes one input: matched spend. Outcomes stay as reported.',
            { spend: baseSpend },
          ),
        )
      if (baseCount !== null && Math.abs(o.acquisitions.change.rel ?? 0) > 1)
        out.push(
          make(
            'volume',
            'Verified acquisitions back at ' + int(baseCount),
            'Changes one input: the mature verified count, with both counts matching.',
            { events: baseCount, aligned: baseCount },
          ),
        )
      out.push(
        make(
          'immature',
          'Same numbers, cohort not mature',
          'Changes one input: maturity. The same counts can no longer prove anything.',
          { mature: false },
        ),
      )
      break
    case 'risk_quality': {
      const eligible = o.quality?.eligible ?? 0
      const restored = Math.round((eligible * (o.qualityRate.baseline ?? 0)) / 100)
      out.push(
        make(
          'quality',
          'Quality back at baseline (' + int(restored) + ' of ' + int(eligible) + ')',
          'Changes one input: quality-completed users in the same cohort.',
          { qualityDone: restored },
        ),
        make(
          'pending',
          'Quality cohort not mature yet',
          'Changes one input: maturity of the quality cohort. Unknown is not a loss.',
          { qualityMature: false },
        ),
      )
      break
    }
    case 'opp_event':
    case 'opp_demand':
    case 'watch_demand':
      out.push(
        make(
          'cost',
          'Same demand at €80 cost',
          'Changes one input: matched spend, so cost is €80 at the same volume.',
          { spend: 80 * count },
        ),
        make(
          'stale',
          'Search data arrives late',
          'Changes one input: the search feed is older than its limit.',
          { stale: true },
        ),
      )
      if (call.kind === 'opp_event')
        out.push(
          make('cancelled', 'Event cancelled', 'Changes one input: the calendar state.', {
            calendar: 'Cancelled',
          }),
        )
      break
    case 'hold_outcome':
      if (o.cost.kind === 'pending') {
        if (id !== 'H2') break
        out.push(
          make(
            'later',
            'Read at 14:00 instead of 08:00',
            'Changes the read time only. Data that arrives later is not used earlier.',
            {},
            14,
          ),
        )
      } else if (o.cost.kind === 'immature')
        out.push(
          make('mature', 'Cohort matures', 'Changes one input: maturity of the outcome cohort.', {
            mature: true,
          }),
        )
      else if (o.cost.kind === 'zero' && baseCount !== null)
        out.push(
          make(
            'volume',
            'Verified acquisitions back at ' + int(baseCount),
            'Changes one input: the mature verified count, with both counts matching.',
            { events: baseCount, aligned: baseCount },
          ),
        )
      else if (o.cost.kind === 'spend' && baseSpend !== null)
        out.push(
          make('spend', 'Spend back at ' + eur(baseSpend), 'Changes one input: matched spend.', {
            spend: baseSpend,
          }),
        )
      else if (o.cost.kind === 'mapping' || o.cost.kind === 'gap')
        out.push(
          make(
            'counts',
            'Counts match, mapping unchanged',
            'Changes one input: the reconciliation count. Mapping is left as reported.',
            { aligned: count },
          ),
          make('fixed', 'Counts match and mapping passes', 'Changes the two inputs the hold depends on.', {
            aligned: count,
            mapping: 'PASS',
          }),
        )
      break
    case 'watch_gap':
      out.push(
        make('counts', 'Counts match', 'Changes one input: the reconciliation count.', { aligned: count }),
        make(
          'wider',
          'Gap widens to 20',
          'Changes one input: the reconciliation count. A large gap becomes a hold.',
          { aligned: Math.max(0, count - 20) },
        ),
      )
      break
    case 'watch_small':
      out.push(
        make(
          'sample',
          'Sample reaches 40 acquisitions',
          'Changes the verified count and spend together so cost stays the same.',
          { events: 40, aligned: 40, spend: Math.round(((o.spend.value ?? 0) / Math.max(1, count)) * 40) },
        ),
      )
      break
    case 'hold_calendar':
      out.push(
        make('confirmed', 'Event confirmed', 'Changes one input: the calendar state.', {
          calendar: 'Confirmed',
        }),
      )
      break
    case 'hold_feed':
      if (call.feed === 'ppc')
        out.push(
          make('fresh', 'Search data current', 'Changes one input: the search feed is on time.', {
            stale: false,
            ppcCoverage: 'complete',
          }),
        )
      break
    default:
      break
  }
  return out.slice(0, 3)
}

/** Source health across the scopes in view. */
export function healthOf(items: SourceHealth['items']): SourceHealth {
  const holds = items.filter((i) => i.state === 'hold').length
  const notices = items.filter((i) => i.state === 'notice').length
  const n = (count: number, word: string) => count + ' ' + word + (count === 1 ? '' : 's')
  return {
    state: holds ? 'hold' : notices ? 'notice' : 'ok',
    holds,
    notices,
    label: holds ? n(holds, 'data hold') : notices ? n(notices, 'data notice') : 'All sources current',
    items,
  }
}
