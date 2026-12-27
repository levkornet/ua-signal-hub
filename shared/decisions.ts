import { belongs, iso, readTime, shift } from './domain'
import type { Signal } from './engine'
import {
  type Action,
  type Decision,
  type Entry,
  type Experiment,
  type Filters,
  type Persisted,
  type Settings,
  type Snapshot,
  actionSchema,
  decisionSchema,
  initial,
  persistedSchema,
  VERSION,
} from './schema'

export const storageKey = 'ua-signal-hub-demo-v1'
export const blank = (): Persisted => ({ version: 1, settings: structuredClone(initial), actions: [] })
export function decode(raw: string | null): { state: Persisted; corrupt: boolean } {
  if (raw === null) return { state: blank(), corrupt: false }
  try {
    return { state: persistedSchema.parse(JSON.parse(raw)), corrupt: false }
  } catch {
    return { state: blank(), corrupt: true }
  }
}
export function withSettings(value: Persisted, settings: Settings) {
  return { ...value, settings }
}
export const terminal = (a: Pick<Action, 'status'>) => ['Rejected', 'Expired', 'Resolved'].includes(a.status)
export function makePlan(s: Pick<Signal, 'id' | 'hypothesis' | 'scope' | 'rule'>): Experiment {
  const overlap = s.rule === 'R07'
  return {
    experiment_id: 'PLAN:' + s.id,
    hypothesis: s.hypothesis,
    eligibility:
      s.scope.market +
      ' · ' +
      s.scope.product +
      ' · ' +
      s.scope.theme +
      '. Only permitted aggregate units with QA pass and mature definitions.',
    design: overlap
      ? 'Pre-register matched time blocks or permitted randomized market units. Check spillover, overlap and seasonality before interpretation.'
      : 'Pre-register comparable aggregate periods. Hold page, placement and measurement definitions constant; check for interference.',
    primary_metric: overlap
      ? 'Difference in mature verified event counts between comparable units'
      : 'Verified quality-event rate per eligible landing visit',
    guardrails:
      'No individual joins. Pause interpretation if QA, eligibility, maturity or baseline checks fail.',
    success_rule:
      'Only interpret the pre-registered comparison after the agreed sample and maturity checks. Record uncertainty.',
    stop_rule:
      'Stop for conflicting scope, a missing source, unexpected interference or a failed policy check.',
    status: 'Proposed',
    hypothetical_result: '',
  }
}
export function draft(s: Signal): Decision {
  return {
    action_id: 'REVIEW:' + s.id,
    signal_id: s.id,
    owner: s.lead,
    status: 'Draft',
    due: shift(s.report_date, s.queue === 'Integrity' ? 1 : 2),
    reason: '',
    next_step: s.next,
    measure: s.change,
    learning: '',
    plan: null,
  }
}
export function record(
  actions: Action[],
  signal: Signal | undefined,
  decision: Decision,
  snapshot: Snapshot,
): Action[] {
  const next = decisionSchema.parse(decision)
  const prev = actions.find((a) => a.signal_id === next.signal_id)
  if (!signal && !prev) throw Error('Review needs an existing signal.')
  if ((signal && signal.id !== next.signal_id) || next.action_id !== 'REVIEW:' + next.signal_id)
    throw Error('Review identity changed.')
  const scope = signal?.scope
  const market = scope?.market ?? prev!.market
  const day = signal?.report_date ?? prev!.report_date
  if (next.due < day) throw Error('Choose a due date on or after the report date.')
  const rule = signal?.rule ?? prev!.rule
  if (
    next.plan &&
    (['R05', 'R06', 'R08'].includes(rule) || (!signal && next.plan.status === 'Proposed' && !prev?.plan))
  )
    throw Error('This signal is not eligible for an experiment.')
  if (rule === 'R08' && signal && next.next_step !== signal.next)
    throw Error('Only evidence collection is allowed for small samples.')
  if (next.plan && next.plan.status === 'Concluded' && !next.plan.hypothetical_result.trim())
    throw Error('Record a hypothetical result to conclude this plan.')
  const old = prev ? decisionSchema.parse(prev) : null
  if (old && JSON.stringify(old) === JSON.stringify(next)) return actions
  const as_of = iso(readTime(snapshot.day, market, snapshot.asOf))
  const prior = prev?.history.at(-1)
  if (prior && as_of < prior.as_of)
    throw Error('This replay predates a saved decision. Move to the latest observation clock to edit.')
  const stamp = iso(Date.parse(as_of) + (prev?.history.filter((e) => e.as_of === as_of).length ?? 0) * 1000)
  const event: Entry = {
    id: 'LOG:' + next.signal_id + ':' + ((prev?.history.length ?? 0) + 1),
    actor: next.owner,
    event: !prev
      ? 'Review created'
      : old?.status !== next.status
        ? 'Status changed'
        : old?.owner !== next.owner
          ? 'Owner changed'
          : 'Review updated',
    time: stamp,
    as_of,
    old,
    next,
    reason: next.reason,
    snapshot: snapshot.id,
    evidence_ids: signal?.evidence_ids ?? prior?.evidence_ids ?? [],
  }
  const action = actionSchema.parse({
    ...next,
    market,
    rule,
    data_kind: 'synthetic',
    report_date: day,
    title: signal?.title ?? prev?.title,
    scenario_id: scope?.id ?? prev?.scenario_id,
    product: scope?.product ?? prev?.product,
    theme_key: scope?.theme ?? prev?.theme_key,
    lead: signal?.lead ?? prev?.lead,
    partners: signal?.support ?? prev?.partners,
    hypothesis: signal?.hypothesis ?? prev?.hypothesis,
    excerpt: signal?.proof ?? prev?.excerpt,
    source_id: prev?.source_id ?? 'review-log',
    source_version: VERSION,
    coverage_state: 'complete',
    observed_at: stamp,
    history: [...(prev?.history ?? []), event],
  })
  return [action, ...actions.filter((a) => a.signal_id !== next.signal_id)]
}
export function activeActions(records: Action[], snap: Snapshot, f: Filters, allModes = false) {
  return records.flatMap((a) => {
    if (!allModes && a.source_id === 'sample-review' && snap.mode !== 'meeting') return []
    if (
      !belongs(a, f) ||
      a.report_date > f.day ||
      (!allModes && !snap.histories.some((h) => h.scope.id === a.scenario_id))
    )
      return []
    const instant = iso(readTime(f.day, a.market, snap.asOf))
    const history = a.history.filter((e) => e.as_of <= instant),
      latest = history.at(-1)
    if (
      !latest ||
      (f.role !== 'All' && f.role !== latest.next.owner && f.role !== a.lead && !a.partners.includes(f.role))
    )
      return []
    // Reconstruct only the saved decision visible to this replay. No future state in an earlier export.
    return [{ ...a, ...latest.next, history, observed_at: latest.time }]
  })
}
