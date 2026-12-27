// Optional guided replay, started only from Data & rules. Four short steps that drive the real rules
// through the same controls a person uses. It saves nothing; the provider restores settings on exit.
import type { Knobs } from '@shared/schema'
import { lensOptions, type BriefModel, type BusinessDecision, type WhatIfPreset } from '@shared/v3'
import { X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useV3, type V3 } from './ctx'
import { Button, IconButton } from './ui'

const STEPS = 4
const lensName = (v: string) => lensOptions.find((l) => l.value === v)?.short ?? v

function resetToDefault(v: V3) {
  v.openDecision(null)
  v.setScenario('brief')
  v.resetWhatIfs()
  v.setClock(8)
  v.setMarket('Spain')
  v.setProduct('Sports')
  v.setLens('Sports')
}
const holdOf = (m: BriefModel) =>
  m.decisions.find((d) => d.businessDisposition === 'measurement_hold') ?? null
const scopeOf = (m: BriefModel, id: string) => m.scopes.find((s) => s.scope.id === id) ?? null
const decisionFor = (m: BriefModel, scopeId: string) =>
  m.decisions.find((d) => d.scope.id === scopeId) ?? null
const without = (k: Record<string, unknown>, key: string) =>
  Object.fromEntries(Object.entries(k).filter(([x]) => x !== key)) as Knobs

function stateLine(m: BriefModel, scopeId: string) {
  const s = scopeOf(m, scopeId)
  const d = decisionFor(m, scopeId)
  const label = d ? d.label : 'Healthy, no decision'
  if (!s) return label
  const cost =
    s.cpa.status === 'ok' && s.cpa.value != null
      ? 'cost €' + (Number.isInteger(s.cpa.value) ? s.cpa.value : s.cpa.value.toFixed(2))
      : 'cost N/A' + (s.cpa.reason ? ' (' + s.cpa.reason + ')' : '')
  return label + ', ' + cost
}

export function Tour3() {
  const v = useV3()
  const { tour, setTour, model } = v
  const step = tour ?? 0
  const ref = useRef<HTMLDivElement>(null)
  const vRef = useRef(v)
  vRef.current = v
  // Captured on entering a step, so the card can show before and after from the same engine.
  const [before, setBefore] = useState<{ scopeId: string; text: string } | null>(null)
  const [tried, setTried] = useState<string[]>([])
  const first = useRef<BusinessDecision | null>(null)

  useEffect(() => {
    const c = vRef.current
    setTried([])
    setBefore(null)
    if (step === 0) {
      resetToDefault(c)
      c.go('/')
    } else if (step === 1) {
      c.openDecision(null)
      c.resetWhatIfs()
      c.setLens('Sports')
    } else if (step === 2) {
      c.openDecision(null)
      c.resetWhatIfs()
      c.setLens('ASO')
    } else if (step === 3) {
      c.openDecision(null)
      c.resetWhatIfs()
      c.setLens('Sports')
    }
    ref.current?.focus()
  }, [step])

  const top = model.top[0] ?? null
  if (step === 0 && top) first.current = top
  const lead = first.current ?? top
  // Prefer a what-if that moves the cost itself, so the change is visible in the numbers.
  const preset: WhatIfPreset | null =
    lead?.whatIfs.find((w) => w.id.endsWith('spend')) ?? lead?.whatIfs[0] ?? null
  // Pinned while on the step, so the card still shows the scope after a fix clears the hold.
  const holdRef = useRef<BusinessDecision | null>(null)
  if (step !== 3) holdRef.current = null
  else if (!holdRef.current) holdRef.current = holdOf(model)
  const hold = holdRef.current
  const asoFirst = step === 2 && model.lens === 'ASO' ? (model.decisions[0] ?? null) : null
  const countsPreset = hold?.whatIfs.find((w) => w.id.endsWith('counts')) ?? null
  const holdPreset = hold?.whatIfs.find((w) => w.id.endsWith('fixed')) ?? hold?.whatIfs[0] ?? null

  const exit = () => {
    setTour(null)
    v.announce('Replay closed. Your settings are back as they were. Nothing was saved.')
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      const inCard = !!ref.current && e.target instanceof Node && ref.current.contains(e.target)
      // With the decision panel open, Escape closes the panel unless focus is in this card.
      if (inCard || !document.querySelector('.u-sheet-root')) exit()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  let title = ''
  let body: ReactNode = null
  if (step === 0) {
    title = 'Read the top decision'
    body = top ? (
      <>
        <p>The brief puts the most urgent decision first. Open it to see your next step and the evidence.</p>
        <div className="dr-tour-result" data-testid="tour-top">
          <b>{top.title}</b>
          <span>
            {top.label} · {top.observedBusinessImpact.label}: {top.observedBusinessImpact.value}
          </span>
        </div>
        <div>
          <Button size="sm" data-testid="tour-open" onClick={() => v.openDecision(top.id)}>
            Open it
          </Button>
        </div>
      </>
    ) : (
      <p>There is no decision in this view.</p>
    )
  } else if (step === 1) {
    title = 'Change one input'
    const now = preset ? stateLine(model, preset.case) : ''
    body = preset ? (
      <>
        <p>{preset.about} The same rules recompute; nothing is saved.</p>
        <div className="dr-tour-result" data-testid="tour-whatif">
          {before?.scopeId === preset.case && <span>Before: {before.text}</span>}
          <span>
            {before ? 'Now' : 'Current'}: {now}
          </span>
        </div>
        <div>
          <Button
            size="sm"
            data-testid="tour-apply"
            disabled={tried.includes(preset.id)}
            onClick={() => {
              setBefore({ scopeId: preset.case, text: now })
              v.whatIf(preset.case, preset.knobs as Knobs, preset.clock)
              setTried([preset.id])
            }}
          >
            Apply: {preset.label}
          </Button>
        </div>
      </>
    ) : (
      <p>This decision has no prepared what-if.</p>
    )
  } else if (step === 2) {
    title = "See another role's next step"
    body = lead ? (
      <>
        <p>
          The view is now {lensName('ASO')}. The same decision gives each role its own next step, and the list
          starts with the decisions this role leads.
        </p>
        <div className="dr-tour-result" data-testid="tour-lens">
          <span>
            <b>{lensName('Sports')}:</b> {lead.actions.Sports}
          </span>
          <span>
            <b>{lensName('ASO')}:</b> {lead.actions.ASO}
          </span>
        </div>
        {asoFirst && (
          <p className="dr-muted" data-testid="tour-lens-first">
            First in this view: {asoFirst.title} ({asoFirst.scope.label}
            {asoFirst.ownerRole === 'ASO' ? ', led by ASO' : ''}).
          </p>
        )}
      </>
    ) : (
      <p>There is no decision in this view.</p>
    )
  } else {
    title = 'A hold clears only when every check passes'
    const now = hold ? stateLine(model, hold.scope.id) : ''
    const scopeId = hold?.scope.id
    body =
      hold && holdPreset && scopeId ? (
        <>
          <p>
            {hold.scope.label} starts on hold. Fixing the count alone is not enough; the mapping check must
            pass too.
          </p>
          <div className="dr-tour-result" data-testid="tour-hold">
            {before?.scopeId === scopeId && <span>Before: {before.text}</span>}
            <span>
              {before ? 'Now' : 'Current'}: {now}
            </span>
          </div>
          <div className="dr-actions">
            {(countsPreset || 'mapping' in holdPreset.knobs) && (
              <Button
                size="sm"
                data-testid="tour-count-only"
                onClick={() => {
                  if (!before) setBefore({ scopeId, text: now })
                  if (countsPreset)
                    v.whatIf(countsPreset.case, countsPreset.knobs as Knobs, countsPreset.clock)
                  else v.whatIf(holdPreset.case, without(holdPreset.knobs, 'mapping'))
                  setTried(['count'])
                }}
              >
                Fix the count only
              </Button>
            )}
            <Button
              size="sm"
              data-testid="tour-full-fix"
              onClick={() => {
                if (!before) setBefore({ scopeId, text: now })
                v.whatIf(holdPreset.case, holdPreset.knobs as Knobs)
                setTried(['full'])
              }}
            >
              Fix count and mapping
            </Button>
          </div>
        </>
      ) : (
        <p>No scope is on hold in this view.</p>
      )
  }

  return (
    <div
      className="dr-tour"
      role="dialog"
      aria-modal="false"
      aria-labelledby="dr-tour-title"
      data-testid="tour-card"
      data-sheet-companion=""
      ref={ref}
      tabIndex={-1}
    >
      <div className="dr-tour-head">
        <span>
          Guided replay · step {step + 1} of {STEPS} · saves nothing
        </span>
        <IconButton label="Exit replay" icon={<X size={16} />} onClick={exit} data-testid="tour-exit" />
      </div>
      <h2 id="dr-tour-title">{title}</h2>
      {body}
      <div className="dr-tour-nav">
        <Button size="sm" variant="ghost" onClick={exit}>
          Exit
        </Button>
        <div>
          <Button size="sm" data-testid="tour-back" disabled={step === 0} onClick={() => setTour(step - 1)}>
            Back
          </Button>
          {step < STEPS - 1 ? (
            <Button size="sm" variant="primary" data-testid="tour-next" onClick={() => setTour(step + 1)}>
              Next
            </Button>
          ) : (
            <Button size="sm" variant="primary" data-testid="tour-finish" onClick={exit}>
              Finish
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
