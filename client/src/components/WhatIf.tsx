import { Btn, Flag, Note } from '@/components/Common'
import { KindTag, queueTone, Strength } from '@/components/Story'
import { useHub } from '@/state/hub'
import { formatDay, ownerName, scopeFor } from '@shared/domain'
import { calculateSignals, type Signal } from '@shared/engine'
import { getSnapshot } from '@shared/fixtures'
import { type Metric } from '@shared/metrics'
import { defaults, END, initial, type Case, type History } from '@shared/schema'
import { buildStory, partFor, themeLabel, usual, type Story } from '@shared/story'
import { changedValues, guidedFor, outcome, told, type WhatIf } from '@shared/whatif'
import { ArrowRight, CircleCheck, RotateCcw, Search, Wand2 } from 'lucide-react'
import { useEffect, useMemo, useRef, type ReactNode } from 'react'

// "Before" is the original fixture at 08:00. "After" is the same case with the current inputs.
// Both sides are produced by the same rule engine. Nothing here is a stored or scripted result.
export function useCase(id: Case) {
  const { cfg, filters } = useHub()
  const day = filters.day
  const scoped = useMemo(() => ({ ...defaults, day }), [day])
  const before = useMemo(
    () => getSnapshot({ ...initial, mode: id, focus: id, filters: scoped }),
    [id, scoped],
  )
  const after = useMemo(
    () => getSnapshot({ ...cfg, mode: id, focus: id, filters: scoped }),
    [cfg.tweaks, cfg.clock, id, scoped],
  )
  const original = before.histories[0],
    h = after.histories[0]
  const seen = (list: Signal[], hist: History) => list.map((s) => ({ s, v: buildStory(s, hist) }))
  const old = useMemo(() => seen(calculateSignals(before, 8, scoped), original), [before])
  const current = useMemo(() => seen(calculateSignals(after, cfg.clock, scoped), h), [after])
  const changed =
    day === END && (Object.keys(cfg.tweaks[id] ?? {}).length > 0 || (id === 'H2' && cfg.clock !== 8))
  return { day, original, h, old, current, changed }
}
export const isActive = (step: WhatIf, id: Case, cfg: { tweaks: Record<string, unknown>; clock: number }) =>
  JSON.stringify(cfg.tweaks[id] ?? {}) === JSON.stringify(step.knobs ?? {}) &&
  (step.clock ? cfg.clock === step.clock : true) &&
  (step.knobs || step.clock ? true : false)
function Mini({ s, v, h }: { s: Signal; v: Story; h: History }) {
  const { signals, inspect, open, filters } = useHub()
  const mine = partFor(v, filters.role)
  return (
    <div className={'mini-card ' + queueTone(s)} data-testid={'mini-' + s.rule}>
      <div className="flexwrap">
        <KindTag signal={s} />
        <Strength story={v} />
      </div>
      <b>{v.headline}</b>
      {v.hold && <span className="mini-hold">On hold: {v.hold}.</span>}
      {v.held.length > 0 && <span className="mini-hold">Paused until resolved: {v.held.join(', ')}.</span>}
      <span className="mini-lead" data-testid="mini-lead">
        Lead: {ownerName[v.parts.find((p) => p.lead)?.role ?? s.lead]}
      </span>
      {mine && (
        <span className="mini-part" data-testid="mini-part">
          <b>Your part ({mine.lead ? 'lead' : 'support'}):</b> {mine.short}
        </span>
      )}
      <button
        className="textlink compact"
        onClick={() => {
          const live = signals.find((x) => x.id === s.id && x.signature === s.signature)
          live ? inspect(live) : open({ type: 'signal', signal: s, history: h })
        }}
      >
        <Search size={13} />
        See evidence
      </button>
    </div>
  )
}
// `children` are placed directly under the outcome, so a next step is in view together with the result.
export function BeforeAfter({
  id,
  watch,
  reveal = false,
  children,
}: {
  id: Case
  watch: Metric[]
  reveal?: boolean
  children?: ReactNode
}) {
  const { day, original, h, old, current, changed } = useCase(id)
  const { cfg } = useHub()
  const values = changedValues(original, h, day, watch)
  // The explanation names the value behind the outcome. It is read from the recomputed comparison,
  // and only uses a guided step's wording while exactly that step is applied.
  const step = guidedFor(id)?.steps.find((x) => isActive(x, id, cfg))
  const fact = step
    ? told(changedValues(original, h, day, [step.tell])[0], day, step.plain)
    : told(
        values.find((r) => r.changed),
        day,
      )
  const result = outcome(old, current, fact, step?.needs)
  const name = usual(day)
  // After a change is applied, bring the computed outcome into view if it is below the fold.
  const out = useRef<HTMLDivElement>(null)
  const applied = JSON.stringify(cfg.tweaks[id] ?? null) + '|' + cfg.clock
  const seen = useRef(reveal ? '' : applied)
  useEffect(() => {
    if (seen.current === applied) return
    seen.current = applied
    if (!changed) return
    out.current?.scrollIntoView({
      block: 'nearest',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    })
  }, [applied, changed])
  const none = (
    <div className="mini-card none">
      <CircleCheck size={16} />
      <b>Nothing requires attention</b>
    </div>
  )
  return (
    <div className="before-after v2" aria-live="polite" data-testid="lab-result">
      <div className="ba-cols">
        <section data-testid="ba-before">
          <h4>Before: what required attention</h4>
          <small>Original evidence · read at 08:00</small>
          {old.length ? old.map(({ s, v }) => <Mini key={s.id} s={s} v={v} h={original} />) : none}
        </section>
        <ArrowRight size={18} className="ba-arrow" aria-hidden="true" />
        <section data-testid="ba-after">
          <h4>After: what requires attention now</h4>
          <small>
            {changed ? 'With your change' : 'No change applied yet'} · read at{' '}
            {String(cfg.clock).padStart(2, '0')}
            :00
          </small>
          {current.length ? current.map(({ s, v }) => <Mini key={s.id} s={s} v={v} h={h} />) : none}
        </section>
      </div>
      {changed && (
        <div ref={out} className="ba-result">
          <Note kind={result.tone}>
            <b data-testid="ba-outcome">{result.title}</b>
            {result.text && <p>{result.text}</p>}
          </Note>
          {children}
        </div>
      )}
      <div className="table-wrap plain" tabIndex={0} role="region" aria-label="Evidence before and after">
        <table className="changes-table v2">
          <thead>
            <tr>
              <th>Evidence</th>
              <th className="right">{name[0].toUpperCase() + name.slice(1)}</th>
              <th className="right">Before</th>
              <th className="right">After</th>
            </tr>
          </thead>
          <tbody>
            {values.map((r) => (
              <tr key={r.k} data-testid={'ba-row-' + r.k}>
                <td>{r.label}</td>
                <td className="right">{r.reference}</td>
                <td className="right">{r.before}</td>
                <td className={'right ' + (r.changed ? 'highlight' : '')}>
                  {r.after}
                  {r.changed && <span className="sr-only"> (changed)</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="subtle">
        The {name} is the median of the last four matching weekdays. A calculated metric, such as cost, shows
        its usual value once one of the readings can calculate it. Before and after are two readings of report
        day {formatDay(day, false, true)} by the same rules.
      </p>
    </div>
  )
}
export function CaseTitle({ id }: { id: Case }) {
  const { h, day } = useCase(id)
  const scope = scopeFor(id)
  return (
    <span className="story-scope">
      <Flag market={scope.market} />
      <span>
        {scope.market} · {scope.product} · {scope.brand} · {themeLabel(scope, h.days[day])}
      </span>
    </span>
  )
}
export function Undo({ id }: { id: Case }) {
  const { whatIf } = useHub()
  const { changed } = useCase(id)
  if (!changed) return null
  return (
    <Btn icon={RotateCcw} kind="ghost" id="whatif-undo" onClick={() => whatIf(id, null)}>
      Undo: back to the original evidence
    </Btn>
  )
}
export function Steps({
  id,
  steps,
  compact = false,
  undo = true,
}: {
  id: Case
  steps: WhatIf[]
  compact?: boolean
  undo?: boolean
}) {
  const { cfg, whatIf, filters } = useHub()
  const off = filters.day !== END
  return (
    <div className={'whatif-steps' + (compact ? ' compact' : '')} data-testid="whatif-steps">
      {steps.map((step) => (
        <div key={step.id} className="whatif-step">
          <Btn
            kind={isActive(step, id, cfg) ? 'default' : 'outline'}
            icon={Wand2}
            id={'whatif-' + step.id}
            aria-pressed={isActive(step, id, cfg)}
            disabled={off}
            onClick={() => whatIf(id, step.knobs ?? null, step.clock)}
          >
            {step.label}
          </Btn>
          <small>{step.about}</small>
        </div>
      ))}
      {undo && <Undo id={id} />}
    </div>
  )
}
