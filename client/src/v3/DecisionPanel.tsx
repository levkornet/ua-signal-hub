import { useId, useRef, useState } from 'react'
import { ChevronDown, Clock3, Copy, RotateCcw } from 'lucide-react'
import {
  LIMITS,
  factRows,
  lensOptions,
  trendFor,
  type BusinessDecision,
  type EvidenceItem,
  type Kpi,
} from '@shared/v3'
import { useV3, type SavePatch } from './ctx'
import { Button, Chip, Sheet } from './ui'
import './panel.css'

type DecisionProps = { decision: BusinessDecision }

const dayMonth = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const shortDay = (day: string) => (day ? dayMonth.format(new Date(day)) : 'Choose a date')

function sourceValue(value: unknown) {
  if (value == null) return 'Unknown'
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value)
  return text.replace(
    /(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}):\d{2}(?:\.\d+)?Z)?/g,
    (_, day: string, time?: string) =>
      shortDay(day) + ' ' + day.slice(0, 4) + (time ? ', ' + time + ' UTC' : ''),
  )
}

function NextStep({ decision: d }: DecisionProps) {
  const impact = d.observedBusinessImpact
  return (
    <section data-testid="panel-next-step" className="dp-step">
      <h3>Your next step</h3>
      <p className="dp-action">{d.myNextAction}</p>
      <div data-testid="panel-impact" className="dp-impact">
        <div className="dp-measure">
          <span>{impact.label}</span>
          <strong>{impact.value}</strong>
          <span>{impact.change}</span>
        </div>
        {impact.gapToTarget !== null && impact.gapToTarget > 0 && (
          <details>
            <summary aria-label={impact.gapLabel + '. Show formula'}>{impact.gapLabel}</summary>
            <p>{impact.formula}. This is an observed gap, not a savings forecast.</p>
          </details>
        )}
      </div>
      <p className="dp-due">
        <Clock3 size={15} aria-hidden />
        <span>
          <strong>{d.deadline.label}</strong> · {d.deadline.reason}
        </span>
      </p>
    </section>
  )
}

function SourceDetails({ decision, item }: DecisionProps & { item: EvidenceItem }) {
  const { settings, copy } = useV3()
  const series = item.metric ? trendFor(settings, decision.scope.id, item.metric) : []
  const [daily, setDaily] = useState(false)
  const points = daily ? series : series.filter((point) => point.matched)
  const rows = factRows(settings, item.factIds)
  const max = Math.max(0, ...points.map((point) => Math.abs(point.value ?? 0)))
  const unit = item.value + item.baseline
  return (
    <div className="dp-source-details">
      <p>
        <strong>{item.owner}</strong> · {item.note}
      </p>
      <div className="dp-heading">
        <h4>Trend{series.length > 0 && (daily ? ' · daily' : ' · matched weekdays')}</h4>
        {series.length > points.length || daily ? (
          <Button variant="ghost" size="sm" onClick={() => setDaily(!daily)}>
            {daily ? 'Matched only' : 'All ' + series.length + ' days'}
          </Button>
        ) : null}
      </div>
      {series.length ? (
        <div className="dp-trend">
          {points.map(({ day, value, matched }) => (
            <div key={day} data-matched={matched}>
              <span>
                {shortDay(day)}
                {day === decision.reportDate ? ' · report' : daily && matched ? ' · matched' : ''}
              </span>
              <span aria-hidden>
                <i style={{ width: (max ? (Math.abs(value ?? 0) / max) * 100 : 0) + '%' }} />
              </span>
              <strong>
                {value === null
                  ? 'N/A'
                  : (unit.includes('€') ? '€' : '') +
                    value.toLocaleString('en-IE', { maximumFractionDigits: 2 }) +
                    (unit.includes('%') ? '%' : '')}
              </strong>
            </div>
          ))}
        </div>
      ) : (
        <p>No trend available for this source.</p>
      )}
      <h4>Source rows{rows.length > 0 && ' (' + rows.length + ')'}</h4>
      {rows.length ? (
        rows.map((row, i) => (
          <details key={i} open={rows.length === 1}>
            <summary>
              Row {i + 1} · {sourceValue(row.source_id ?? item.label)}
            </summary>
            <dl>
              {Object.entries(row).map(([name, value]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>
                    {name === 'id' ? (
                      <Button size="sm" variant="ghost" onClick={() => void copy(String(value), 'Row ID')}>
                        Copy row ID
                      </Button>
                    ) : (
                      sourceValue(value)
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        ))
      ) : (
        <p>No source rows available.</p>
      )}
    </div>
  )
}

function Source({ decision, item }: DecisionProps & { item: EvidenceItem }) {
  const [expanded, setExpanded] = useState(false)
  const id = useId()
  const standalone = /^(n\/a|equal|passed)$/i.test(item.baseline)
  return (
    <div className="dp-source">
      <button
        type="button"
        className="dp-row"
        data-testid="evidence-source"
        aria-expanded={expanded}
        aria-controls={id}
        onClick={() => setExpanded(!expanded)}
      >
        <span className="dp-label">{item.label}</span>
        <span className={standalone ? 'dp-reading dp-standalone' : 'dp-reading'}>
          {!standalone && item.baseline + ' → '}
          <strong>{item.value}</strong>
        </span>
        {!standalone && <strong className="dp-change">{item.change}</strong>}
        <span className={'dp-stance dp-' + item.stance}>{item.stance}</span>
        <ChevronDown aria-hidden size={15} />
      </button>
      <div id={id} hidden={!expanded}>
        {expanded && <SourceDetails decision={decision} item={item} />}
      </div>
    </div>
  )
}

function Evidence({ decision: d }: DecisionProps) {
  const items = [...d.evidence, ...d.counterEvidence]
  const extra = items.slice(3)
  const contrasts = extra.filter((e) => e.stance === 'contrast').length
  return (
    <section data-testid="panel-evidence">
      <div className="dp-heading">
        <h3>Evidence</h3>
        <span>
          {d.baseline.label} → {shortDay(d.reportDate)}
        </span>
      </div>
      {items.length ? (
        items.slice(0, 3).map((item) => <Source key={item.id} decision={d} item={item} />)
      ) : (
        <p>No comparable evidence available.</p>
      )}
      {extra.length > 0 && (
        <details className="dp-extra">
          <summary>
            {extra.length} more {extra.length === 1 ? 'signal' : 'signals'}
            {contrasts > 0 && ' · ' + contrasts + (contrasts === 1 ? ' contrast' : ' contrasts')}
          </summary>
          {extra.map((item) => (
            <Source key={item.id} decision={d} item={item} />
          ))}
        </details>
      )}
      {!!d.alternatives.length && (
        <p className="dp-alternatives">
          <strong>Other explanations:</strong> {d.alternatives.join(' ')}
        </p>
      )}
    </section>
  )
}

function Checks({ decision: d }: DecisionProps) {
  return (
    <section data-testid="panel-checks">
      <h3>What must be verified</h3>
      {d.checks.map(({ owner, kind, text }) => (
        <p key={text} className="dp-check">
          <span>
            <strong>{owner}</strong> · {kind}
          </span>
          <span>{text}</span>
        </p>
      ))}
      <div className="dp-dependencies">
        {d.dependencies.map(({ label, state, owner }) => (
          <span key={label}>
            <strong className={'dp-' + state}>{state}</strong> · {label} ({owner})
          </span>
        ))}
      </div>
      {d.blocked.map(({ conclusion, reason, owner }) => (
        <p className="dp-blocked" key={conclusion}>
          <strong>Blocked: {conclusion}</strong> · {reason} ({owner})
        </p>
      ))}
      <p className="dp-test">
        {d.testAvailable
          ? 'You can propose a test for human approval.'
          : d.whyNot || 'No test can be proposed yet.'}
      </p>
    </section>
  )
}

function formatKpi(kpi: Kpi, value: number | null) {
  if (value === null) return 'N/A'
  return (
    (kpi.unit === '€' ? '€' : '') +
    value.toLocaleString('en-IE', { maximumFractionDigits: 2 }) +
    (kpi.unit === '%' ? '%' : '')
  )
}

function MoreEvidence({ decision: d }: DecisionProps) {
  const { model } = useV3()
  const scope =
    model.focus?.scope.id === d.scope.id ? model.focus : model.scopes.find((s) => s.scope.id === d.scope.id)
  return (
    <details className="dp-more">
      <summary data-testid="more-evidence">More evidence</summary>
      <div className="dp-more-body">
        {d.unknowns.length > 0 && (
          <p>
            <strong>Unknowns:</strong> {d.unknowns.join(' ')}
          </p>
        )}
        <h4>Proposed measurement plan</h4>
        <p>{d.measurementPlan}</p>
        <p>
          <strong>Success:</strong> {d.successCriterion}
        </p>
        <p>
          <strong>Stop condition:</strong> {d.stopCondition}
        </p>
        <h4>Comparison and definitions</h4>
        <p>
          {d.scope.brand} · {d.scope.cohort} · {d.scope.theme}
        </p>
        <p>
          {shortDay(d.reportDate)} vs {d.baseline.label} · As of {model.readLabel}
        </p>
        {scope &&
          [scope.cpa, scope.acquisitions, scope.spend, scope.quality].map((k) => (
            <details key={k.key}>
              <summary>
                {k.label}: {formatKpi(k, k.baseline)} → {formatKpi(k, k.value)}
              </summary>
              {k.reason && <p>{k.reason}</p>}
              <p>{k.provenance.definition}</p>
              <p>{k.provenance.formula}</p>
              <p>
                {k.provenance.period} · {k.provenance.baselineLabel}
              </p>
            </details>
          ))}
        {[...d.evidence, ...d.counterEvidence].map((item) => (
          <p key={item.id}>
            <strong>{item.label}:</strong> {item.note}
          </p>
        ))}
        {!!d.observations.length && <h4>Supporting observations</h4>}
        {d.observations.map((o) => (
          <p key={o.signalId}>
            {o.rule} · {o.title}
          </p>
        ))}
        <h4>Why this priority</h4>
        <p>
          {d.priority.tierLabel} · {d.priority.reasons.join(' ')}
        </p>
        <p>Evidence version: {d.evidenceVersion}</p>
      </div>
    </details>
  )
}

function Actions({ decision: d }: DecisionProps) {
  const { save, copy, recordFor, storage, announce } = useV3()
  const record = recordFor(d.id)
  const closed = record?.state === 'reviewed' || record?.state === 'dismissed'
  const [editing, setEditing] = useState(false)
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [patch, setPatch] = useState<SavePatch>({})
  const editId = useId()
  const handoffId = useId()
  const error = closed
    ? 'Reopen this record in Decisions before editing it.'
    : (patch.due ?? record?.due ?? d.deadline.date) < d.reportDate
      ? 'Choose a due date on or after the report date.'
      : patch.nextStep?.trim() === ''
        ? 'Enter a next step in Edit details.'
        : ''
  const submit = async () => {
    if (busy || error) return
    setBusy(true)
    try {
      if (Object.keys(patch).length) await save(d, patch)
      else await save(d)
      setPatch({})
      setEditing(false)
    } catch (e) {
      announce(e instanceof Error ? e.message : 'Could not save this decision.')
    } finally {
      setBusy(false)
    }
  }
  const where =
    storage === 'memory'
      ? 'In memory only until reload'
      : storage === 'tab'
        ? 'Saved in this tab only'
        : 'Saved in this browser only'
  return (
    <form
      className="dp-footer"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <div className="dp-meta">
        <span>
          {record && <strong>{record.state} · </strong>}
          {patch.ownerRole ?? record?.ownerRole ?? d.ownerRole} · Due{' '}
          {shortDay(patch.due ?? record?.due ?? d.deadline.date)}
        </span>
        <Button
          variant="ghost"
          size="sm"
          type="button"
          disabled={closed}
          aria-expanded={editing}
          aria-controls={editId}
          onClick={() => {
            setEditing(!editing)
            setPreview(false)
          }}
        >
          Edit details <ChevronDown size={14} aria-hidden />
        </Button>
      </div>
      <div id={editId} hidden={!editing}>
        {editing && (
          <div className="dp-edit">
            <label>
              Owner
              <select
                value={patch.ownerRole ?? record?.ownerRole ?? d.ownerRole}
                onChange={(e) => setPatch({ ...patch, ownerRole: e.target.value as SavePatch['ownerRole'] })}
              >
                {lensOptions
                  .filter((l) => l.value !== 'All')
                  .map((l) => (
                    <option key={l.value} value={l.value}>
                      {l.short}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Due date
              <input
                type="date"
                required
                min={d.reportDate}
                max="9999-12-31"
                value={patch.due ?? record?.due ?? d.deadline.date}
                onChange={(e) => setPatch({ ...patch, due: e.target.value })}
              />
            </label>
            <label>
              Next step
              <textarea
                required
                maxLength={LIMITS.nextStep}
                rows={2}
                value={patch.nextStep ?? record?.nextStep ?? d.myNextAction}
                onChange={(e) => setPatch({ ...patch, nextStep: e.target.value })}
              />
            </label>
            <label>
              Note (optional)
              <textarea
                maxLength={LIMITS.note}
                rows={2}
                value={patch.note ?? record?.note ?? ''}
                onChange={(e) => setPatch({ ...patch, note: e.target.value })}
              />
            </label>
          </div>
        )}
      </div>
      <div id={handoffId} hidden={!preview}>
        {preview && (
          <div className="dp-preview" role="region" aria-label="Handoff preview">
            <h4>Handoff preview</h4>
            <p data-testid="handoff-preview">{d.handoff}</p>
            <Button autoFocus type="button" onClick={() => void copy(d.handoff, 'Handoff')}>
              <Copy size={14} aria-hidden /> Copy text
            </Button>
          </div>
        )}
      </div>
      {error && (
        <p role="status" className="dp-error">
          {error}
        </p>
      )}
      <div className="dp-actions">
        <Button
          variant="primary"
          type="submit"
          className="dp-primary"
          data-testid="save-decision"
          disabled={busy || !!error}
        >
          {record ? 'Update' : 'Save local decision'}
        </Button>
        <Button
          type="button"
          data-testid="copy-handoff"
          aria-controls={handoffId}
          aria-expanded={preview}
          onClick={() => {
            setPreview(!preview)
            setEditing(false)
          }}
        >
          <Copy size={15} aria-hidden /> Copy handoff
        </Button>
      </div>
      <p>{where}. Nothing is sent and nobody is notified.</p>
    </form>
  )
}

function Comparison({ before, after }: { before: BusinessDecision; after?: BusinessDecision }) {
  const { model } = useV3()
  const scope = model.scopes.find((s) => s.scope.id === before.scope.id)
  if (!scope) return null
  const items = after ? [...after.evidence, ...after.counterEvidence] : []
  const change = [...before.evidence, ...before.counterEvidence].find((item) =>
    items.some((other) => item.id === other.id && other.value !== item.value),
  )
  const next = items.find((item) => item.id === change?.id)
  const metric = before.riskKind === 'quality' ? scope.quality : scope.cpa
  const value = before.riskKind === 'quality' ? before.current.quality : before.current.cpa
  return (
    <p className="dp-comparison">
      <strong>Before → now</strong> ·{' '}
      {change && next
        ? change.label + ': ' + change.value + ' → ' + next.value
        : metric.label + ': ' + formatKpi(metric, value) + ' → ' + formatKpi(metric, metric.value)}
      {!after && metric.reason && ' · ' + metric.reason}
    </p>
  )
}

function Panel({ id }: { id: string }) {
  const { model, openDecision, whatIf, resetWhatIfs } = useV3()
  const d = model.decisions.find((decision) => decision.id === id)
  const [applied, setApplied] = useState<BusinessDecision | null>(null)
  const start = useRef<HTMLDivElement>(null)
  if (!d && !applied) return null
  const backToStart = () => {
    if (start.current) {
      start.current.scrollIntoView({ block: 'start' })
      start.current.focus({ preventScroll: true })
    }
  }
  const title = d?.title ?? 'No decision needed with this input'
  const result = model.scopes.find((s) => s.scope.id === applied?.scope.id)
  return (
    <Sheet
      open
      label={title}
      onClose={() => openDecision(null)}
      testid="decision-panel"
      className="dp-panel"
      header={
        <>
          <div className="dp-scope">
            {d && <Chip tone={d.tone}>{d.label}</Chip>}
            {d?.scope.label ?? applied?.scope.label}
          </div>
          <h2>{title}</h2>
        </>
      }
      footer={d && <Actions decision={d} key={d.evidenceVersion} />}
    >
      <div className="dp-scroll" ref={start} tabIndex={-1}>
        {model.modified && (
          <div className="dp-banner" role="status" data-testid="whatif-banner">
            <div>
              What-if applied: inputs changed, same rules recomputed
              {applied && <Comparison before={applied} after={d} />}
            </div>
            <Button
              type="button"
              data-testid="whatif-reset"
              onClick={() => {
                resetWhatIfs()
                setApplied(null)
                backToStart()
              }}
            >
              <RotateCcw size={14} aria-hidden /> Reset
            </Button>
          </div>
        )}
        {!d && result && (
          <section data-testid="panel-impact">
            <h3>
              {result.cpa.label}: {formatKpi(result.cpa, result.cpa.value)}
            </h3>
            <p>{result.cpa.reason || result.cpa.provenance.period}</p>
          </section>
        )}
        {d && (
          <div key={d.evidenceVersion}>
            <NextStep decision={d} />
            <Evidence decision={d} />
            <Checks decision={d} />
            {!!d.whatIfs.length && (
              <section>
                <h3>Try a what-if</h3>
                <div className="dp-presets">
                  {d.whatIfs.map((p) => (
                    <Button
                      key={p.id}
                      type="button"
                      title={p.about}
                      data-testid={'whatif-' + p.id}
                      onClick={() => {
                        setApplied(applied ?? d)
                        whatIf(p.case, p.knobs, p.clock)
                        backToStart()
                      }}
                    >
                      {p.label}
                    </Button>
                  ))}
                </div>
              </section>
            )}
            <MoreEvidence decision={d} />
          </div>
        )}
      </div>
    </Sheet>
  )
}

export function DecisionPanel() {
  const { openId } = useV3()
  return openId ? <Panel key={openId} id={openId} /> : null
}
