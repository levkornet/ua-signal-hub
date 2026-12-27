import { useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  HelpCircle,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react'
import type { Role } from '@shared/schema'
import {
  auditTimeLabel,
  canMove,
  evidenceChanged,
  isFollowUpEvent,
  reportsFor,
  type DecisionRecord,
  type FollowUpReport,
  type MeasuredOutcome,
  type RecordState,
  type Tone,
  type Verdict,
} from '@shared/v3'
import { useV3 } from './ctx'
import { Button, Card, Chip, Empty, euro, num, pct } from './ui'
import './decisions.css'

const ROLE_LABELS: Record<Role, string> = {
  Sports: 'Sports social',
  Gaming: 'Gaming social',
  PPC: 'PPC',
  ASO: 'ASO',
  Measurement: 'Measurement',
}

const STATE_META: Record<RecordState, { label: string; tone: Tone }> = {
  draft: { label: 'Local draft', tone: 'warn' },
  open: { label: 'Open', tone: 'neutral' },
  reviewed: { label: 'Reviewed', tone: 'neutral' },
  dismissed: { label: 'Dismissed', tone: 'neutral' },
}

const VERDICT_META: Record<Verdict, { label: string; tone: Tone }> = {
  improved: { label: 'Improved', tone: 'good' },
  worsened: { label: 'Worsened', tone: 'bad' },
  inconclusive: { label: 'Inconclusive', tone: 'warn' },
  blocked: { label: 'Follow-up blocked', tone: 'neutral' },
}

const CRITERION_STATE_LABELS: Record<MeasuredOutcome['materiality']['state'], string> = {
  met: 'Met',
  not_met: 'Not met',
  not_assessable: 'Not assessable',
}

const QUALITY_STATE_LABELS: Record<MeasuredOutcome['qualityState'], string> = {
  held: 'Held steady',
  improved: 'Improved',
  declined: 'Declined',
  unknown: 'Unknown',
}

const CONFIDENCE_LABELS: Record<MeasuredOutcome['confidence'], string> = {
  high: 'High confidence',
  medium: 'Medium confidence',
  low: 'Low confidence',
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function fmtDay(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!m) return iso
  const day = Number(m[3])
  const month = MONTHS[Number(m[2]) - 1] ?? m[2]
  return `${day} ${month}`
}

function readDateIso(reportDate: string, firstAsOf?: string): string {
  if (firstAsOf && /^\d{4}-\d{2}-\d{2}/.test(firstAsOf)) {
    return firstAsOf.slice(0, 10)
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(reportDate)
  if (!m) return reportDate
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1))
  return d.toISOString().slice(0, 10)
}

function isOverdue(record: DecisionRecord, readDate: string): boolean {
  if (record.state !== 'draft' && record.state !== 'open') return false
  if (!/^\d{4}-\d{2}-\d{2}$/.test(record.due) || !/^\d{4}-\d{2}-\d{2}$/.test(readDate)) return false
  return record.due < readDate
}

function datasetLabel(record: DecisionRecord): string {
  if (record.origin === 'sample' || record.snapshotId.startsWith('SAMPLE-')) {
    return 'Example synthetic dataset'
  }
  return 'Synthetic brief dataset'
}

function RecordStatusIcon({ kind }: { kind: string }) {
  const props = { size: 13, strokeWidth: 2.1, 'aria-hidden': true as const }
  switch (kind) {
    case 'improved':
      return <CheckCircle2 {...props} />
    case 'worsened':
      return <AlertTriangle {...props} />
    case 'inconclusive':
      return <HelpCircle {...props} />
    case 'blocked':
      return <Ban {...props} />
    case 'dismissed':
      return <XCircle {...props} />
    case 'draft':
      return <FileText {...props} />
    case 'open':
      return <Clock {...props} />
    case 'reviewed':
      return <CheckCircle2 {...props} />
    default:
      return <Clock {...props} />
  }
}

function loadLabel(report: FollowUpReport): string {
  const text = report.label.trim()
  if (!text) return 'Load synthetic follow-up report'
  return `Load ${text.charAt(0).toLowerCase() + text.slice(1)}`
}

function buildSummary(record: DecisionRecord): string {
  const stateLabel = STATE_META[record.state].label
  const verdictLabel = record.outcome ? ` · ${VERDICT_META[record.outcome.verdict].label}` : ''
  const lines = [
    `${record.title} (${record.scopeLabel})`,
    `From the ${fmtDay(record.reportDate)} report (${datasetLabel(record)}).`,
    `Status: ${stateLabel}${verdictLabel}. Owner: ${ROLE_LABELS[record.ownerRole]}. Due: ${fmtDay(record.due)}.`,
    `Next step: ${record.nextStep}`,
  ]
  if (record.note.trim()) lines.push(`Note: ${record.note.trim()}`)
  if (record.outcome) {
    const o = record.outcome
    const criterionState = CRITERION_STATE_LABELS[o.materiality.state]
    lines.push(
      `${o.statusLabel} (compared with the ${fmtDay(o.reportDate)} report): ${o.reason} ` +
        `Cost / acquisition ${euro(o.before.cpa)} -> ${euro(o.after.cpa)}; ` +
        `verified acquisitions ${num(o.before.acquisitions)} -> ${num(o.after.acquisitions)}; ` +
        `matched spend ${euro(o.before.spend)} -> ${euro(o.after.spend)}; ` +
        `quality ${pct(o.before.quality)} -> ${pct(o.after.quality)}. ` +
        `Criterion: ${o.materiality.threshold} (${criterionState}). ` +
        `Source: ${o.reportLabel}, ${CONFIDENCE_LABELS[o.confidence].toLowerCase()}.`,
    )
    lines.push('Compares two reports. It does not show the step was carried out or caused the change.')
  } else {
    lines.push('Follow-up: Not measured yet.')
  }
  lines.push('Saved in this browser only; nobody is notified.')
  return lines.join('\n')
}

function measuredSummary(records: DecisionRecord[]): string {
  const counts: Record<Verdict, number> = {
    improved: 0,
    worsened: 0,
    inconclusive: 0,
    blocked: 0,
  }
  let total = 0
  for (const r of records) {
    if (r.outcome) {
      counts[r.outcome.verdict] += 1
      total += 1
    }
  }
  if (total === 0) return 'Measured so far: none yet.'
  const parts: string[] = []
  if (counts.improved > 0) parts.push(`${counts.improved} improved`)
  if (counts.worsened > 0) parts.push(`${counts.worsened} worsened`)
  if (counts.inconclusive > 0) parts.push(`${counts.inconclusive} inconclusive`)
  if (counts.blocked > 0) parts.push(`${counts.blocked} follow-up blocked`)
  return `Measured so far: ${parts.join(' · ')}`
}

function OutcomeBlock({
  outcome,
  successCriterion,
  recordReportDate,
}: {
  outcome: MeasuredOutcome
  successCriterion: string
  recordReportDate: string
}) {
  const v = VERDICT_META[outcome.verdict]
  const tone: Tone = outcome.status === 'blocked' ? 'neutral' : v.tone
  const showControl = outcome.comparison === 'comparable_control' && outcome.control !== null
  const criterionState = outcome.materiality.state
  const criterionStateLabel = CRITERION_STATE_LABELS[criterionState]
  const rows: { label: string; before: string; after: string; control: string }[] = [
    {
      label: 'Cost / acquisition',
      before: euro(outcome.before.cpa),
      after: euro(outcome.after.cpa),
      control: outcome.control ? euro(outcome.control.cpa) : 'N/A',
    },
    {
      label: 'Verified acquisitions',
      before: num(outcome.before.acquisitions),
      after: num(outcome.after.acquisitions),
      control: outcome.control ? num(outcome.control.acquisitions) : 'N/A',
    },
    {
      label: 'Matched spend',
      before: euro(outcome.before.spend),
      after: euro(outcome.after.spend),
      control: outcome.control ? euro(outcome.control.spend) : 'N/A',
    },
    {
      label: 'Quality rate',
      before: pct(outcome.before.quality),
      after: pct(outcome.after.quality),
      control: outcome.control ? pct(outcome.control.quality) : 'N/A',
    },
  ]

  const comparisonLabel =
    outcome.comparison === 'comparable_control' ? 'comparable control' : 'vs previous state'
  const basisLabel = outcome.basis === 'test_result' ? 'Test result' : 'Follow-up report'

  return (
    <div className={`dc-outcome dc-outcome--${tone}`} data-testid="outcome-verdict">
      <div className="dc-outcome-status-row">
        <span className="dc-outcome-status">{outcome.statusLabel}</span>
        <span className="dc-outcome-compare">
          From the {fmtDay(recordReportDate)} report · Compared with the {fmtDay(outcome.reportDate)} report
        </span>
      </div>

      <div className="dc-outcome-head">
        <span className={`dc-verdict dc-verdict--${tone}`}>
          <RecordStatusIcon kind={outcome.verdict} />
          <span>{v.label}</span>
        </span>
        <p className="dc-outcome-reason">{outcome.reason}</p>
      </div>

      <p className="dc-comparison-limit">
        Compares two reports. It does not show the step was carried out or caused the change.
      </p>

      <div className="dc-table-wrap">
        <table className="dc-table">
          <thead>
            <tr>
              <th scope="col">Metric</th>
              <th scope="col">Before ({fmtDay(recordReportDate)})</th>
              <th scope="col">After ({fmtDay(outcome.reportDate)})</th>
              {showControl && <th scope="col">Control</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <th scope="row">{row.label}</th>
                <td>{row.before}</td>
                <td className="dc-table-after">{row.after}</td>
                {showControl && <td>{row.control}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <dl className="dc-facts">
        <div>
          <dt>{outcome.status === 'blocked' ? 'Dependency check' : 'Materiality threshold'}</dt>
          <dd>
            {outcome.materiality.threshold}{' '}
            <span className="dc-criterion-state">({criterionStateLabel})</span>
            {outcome.materiality.reason && criterionState !== 'met' ? ` · ${outcome.materiality.reason}` : ''}
          </dd>
        </div>
        <div>
          <dt>Saved success criterion</dt>
          <dd>{successCriterion}</dd>
        </div>
        <div>
          <dt>Volume</dt>
          <dd>{num(outcome.volume)} mature verified acquisitions</dd>
        </div>
        <div>
          <dt>Quality</dt>
          <dd>{QUALITY_STATE_LABELS[outcome.qualityState]}</dd>
        </div>
        <div>
          <dt>Confidence</dt>
          <dd>{CONFIDENCE_LABELS[outcome.confidence]}</dd>
        </div>
        <div>
          <dt>Source report</dt>
          <dd>
            {outcome.reportLabel.includes(fmtDay(outcome.reportDate))
              ? outcome.reportLabel
              : `${outcome.reportLabel} (${fmtDay(outcome.reportDate)})`}{' '}
            · {basisLabel}, {comparisonLabel}
          </dd>
        </div>
        <div className="dc-fact-wide">
          <dt>Formula</dt>
          <dd className="dc-formula">{outcome.formula}</dd>
        </div>
      </dl>

      {outcome.limitations.length > 0 && (
        <div className="dc-limitations">
          <span className="dc-sublabel">Limitations</span>
          <ul>
            {outcome.limitations.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

interface RecordCardProps {
  record: DecisionRecord
  readDate: string
  expanded: boolean
  onToggle: () => void
  availableReports: FollowUpReport[]
  inCurrentBrief: boolean
  staleEvidence: boolean
  onLoadFollowUp: (reportId: string) => void
  onTransition: (to: DecisionRecord['state'] | 'reopen') => void
  onOpenDecision: () => void
  onCopySummary: () => void
}

function RecordCard({
  record,
  readDate,
  expanded,
  onToggle,
  availableReports,
  inCurrentBrief,
  staleEvidence,
  onLoadFollowUp,
  onTransition,
  onOpenDecision,
  onCopySummary,
}: RecordCardProps) {
  const stateMeta = STATE_META[record.state]
  const verdictMeta = record.outcome ? VERDICT_META[record.outcome.verdict] : null
  const verdictTone: Tone =
    record.outcome?.status === 'blocked' ? 'neutral' : (verdictMeta?.tone ?? 'neutral')
  const overdue = isOverdue(record, readDate)
  const hasFollowUp = availableReports.length > 0
  const allowOpen = canMove(record.state, 'open')
  const allowReviewed = canMove(record.state, 'reviewed')
  const allowDismissed = canMove(record.state, 'dismissed')
  const allowReopen = canMove(record.state, 'reopen')

  const reviewedPrimary = allowReviewed && (Boolean(record.outcome) || !hasFollowUp)
  const openPrimary = allowOpen

  const followUpHeading =
    record.outcome && record.outcome.status !== 'measured' ? 'Follow-up check' : 'Measured follow-up'

  return (
    <Card
      as="article"
      className={`dc-card${expanded ? ' dc-card--open' : ''}`}
      testid="record-row"
      data-record-id={record.id}
    >
      <button type="button" className="dc-row-toggle" aria-expanded={expanded} onClick={onToggle}>
        <span className="dc-row-chevron" aria-hidden="true">
          {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </span>

        <span className="dc-row-main">
          <span className="dc-row-top">
            <span className="dc-row-title">{record.title}</span>
            {record.origin === 'sample' && <span className="dc-example">Example</span>}
          </span>
          <span className="dc-row-meta">
            <span>{record.scopeLabel}</span>
            <span className="dc-dot" aria-hidden="true">
              ·
            </span>
            <span>From the {fmtDay(record.reportDate)} report</span>
            <span className="dc-dot" aria-hidden="true">
              ·
            </span>
            <span>{ROLE_LABELS[record.ownerRole]}</span>
            <span className="dc-dot" aria-hidden="true">
              ·
            </span>
            <span className={overdue ? 'dc-overdue' : undefined}>
              {overdue ? `Overdue · due ${fmtDay(record.due)}` : `Due ${fmtDay(record.due)}`}
            </span>
          </span>
          <span className="dc-row-step">{record.nextStep}</span>
        </span>

        <span className="dc-row-status">
          <Chip tone={stateMeta.tone} icon={<RecordStatusIcon kind={record.state} />}>
            {stateMeta.label}
          </Chip>
          {verdictMeta && record.outcome && (
            <Chip tone={verdictTone} icon={<RecordStatusIcon kind={record.outcome.verdict} />}>
              {verdictMeta.label}
            </Chip>
          )}
        </span>
      </button>

      {hasFollowUp && !expanded && (
        <div className="dc-followup-strip">
          {availableReports.map((rep) => (
            <Button
              key={rep.id}
              variant={record.outcome ? 'secondary' : 'primary'}
              size="sm"
              icon={<Sparkles size={14} aria-hidden="true" />}
              data-testid="load-followup"
              onClick={() => onLoadFollowUp(rep.id)}
            >
              {loadLabel(rep)}
            </Button>
          ))}
        </div>
      )}

      {expanded && (
        <div className="dc-detail">
          <div className="dc-section">
            <h3 className="dc-section-title">Next step</h3>
            <p className="dc-text">{record.nextStep}</p>
            <p className="dc-muted-line">
              From the {fmtDay(record.reportDate)} report · {datasetLabel(record)} ({record.snapshotId})
            </p>
            {staleEvidence && <p className="dc-stale">Evidence changed since this record was saved.</p>}
            {record.partners.length > 0 && (
              <p className="dc-muted-line">
                Partners: {record.partners.map((p) => ROLE_LABELS[p]).join(', ')}
              </p>
            )}
            {record.note.trim().length > 0 && (
              <div className="dc-note">
                <span className="dc-sublabel">Saved note</span>
                <p className="dc-text">{record.note}</p>
              </div>
            )}
          </div>

          <div className="dc-section">
            <div className="dc-section-head">
              <h3 className="dc-section-title">Measurement plan</h3>
              <span className="dc-proposed">Proposed</span>
            </div>
            <dl className="dc-plan">
              <div>
                <dt>Plan</dt>
                <dd>{record.measurementPlan}</dd>
              </div>
              <div>
                <dt>Success criterion</dt>
                <dd>{record.successCriterion}</dd>
              </div>
              <div>
                <dt>Stop condition</dt>
                <dd>{record.stopCondition}</dd>
              </div>
            </dl>
          </div>

          <div className="dc-section">
            <h3 className="dc-section-title">{followUpHeading}</h3>
            {record.outcome ? (
              <OutcomeBlock
                outcome={record.outcome}
                successCriterion={record.successCriterion}
                recordReportDate={record.reportDate}
              />
            ) : record.state === 'draft' ? (
              <p className="dc-unmeasured">Mark as open to compare it with a later follow-up report.</p>
            ) : (
              <p className="dc-unmeasured">
                Not measured yet. A manual note alone is not a measured improvement.
              </p>
            )}

            {hasFollowUp && (
              <div className="dc-followup-actions">
                {availableReports.map((rep) => (
                  <Button
                    key={rep.id}
                    variant={record.outcome ? 'secondary' : 'primary'}
                    size="sm"
                    icon={<Sparkles size={14} aria-hidden="true" />}
                    data-testid="load-followup"
                    onClick={() => onLoadFollowUp(rep.id)}
                  >
                    {loadLabel(rep)}
                  </Button>
                ))}
              </div>
            )}
          </div>

          {record.history.length > 0 && (
            <div className="dc-section">
              <h3 className="dc-section-title">Audit trail</h3>
              <div className="dc-table-wrap">
                <table className="dc-history-table">
                  <thead>
                    <tr>
                      <th scope="col">Event</th>
                      <th scope="col">Demo time</th>
                      <th scope="col">Actor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {record.history.map((entry) => {
                      const timeText = auditTimeLabel(record, entry)
                      const demoTime =
                        isFollowUpEvent(entry.event) && record.outcome
                          ? `${fmtDay(record.outcome.reportDate)} report · ${timeText}`
                          : timeText
                      return (
                        <tr key={entry.id}>
                          <td>
                            <span className="dc-history-event">{entry.event}</span>
                            {entry.note.trim().length > 0 && (
                              <span className="dc-history-note">{entry.note}</span>
                            )}
                          </td>
                          <td className="dc-history-time">{demoTime}</td>
                          <td className="dc-history-actor">{ROLE_LABELS[entry.actor]}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="dc-actions">
            {allowOpen && (
              <Button
                variant={openPrimary ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => onTransition('open')}
              >
                Mark as open
              </Button>
            )}
            {allowReviewed && (
              <Button
                variant={reviewedPrimary ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => onTransition('reviewed')}
              >
                Mark reviewed
              </Button>
            )}
            {allowDismissed && (
              <Button variant="secondary" size="sm" onClick={() => onTransition('dismissed')}>
                Dismiss
              </Button>
            )}
            {allowReopen && (
              <Button
                variant="secondary"
                size="sm"
                icon={<RotateCcw size={14} aria-hidden="true" />}
                onClick={() => onTransition('reopen')}
              >
                Reopen
              </Button>
            )}
            {inCurrentBrief && (
              <Button
                variant="secondary"
                size="sm"
                icon={<ExternalLink size={14} aria-hidden="true" />}
                onClick={onOpenDecision}
              >
                Open decision
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              icon={<Copy size={14} aria-hidden="true" />}
              onClick={onCopySummary}
            >
              Copy summary
            </Button>
          </div>
        </div>
      )}
    </Card>
  )
}

export function Decisions() {
  const { model, records, transition, loadFollowUp, followUps, openDecision, copy, go } = useV3()
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})

  const readDate = readDateIso(model.reportDate, model.decisions[0]?.asOf)
  const currentDecisions = new Map(model.decisions.map((d) => [d.id, d]))

  const openRecords = records.filter((r) => r.state === 'draft' || r.state === 'open')
  const reviewedRecords = records.filter((r) => r.state === 'reviewed' || r.state === 'dismissed')

  const toggle = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const handleLoadFollowUp = async (recordId: string, reportId: string) => {
    await loadFollowUp(reportId)
    setExpanded((prev) => ({ ...prev, [recordId]: true }))
  }

  const header = (
    <header className="v3-head dc-head">
      <div className="v3-head-title">
        <h1>Decisions</h1>
        <p className="v3-head-scope">
          Saved in this browser only; nobody is notified. All scopes, not filtered by the brief filters. Each
          record carries its own report date and dataset.
        </p>
      </div>
    </header>
  )

  if (records.length === 0) {
    return (
      <div className="dc-page">
        {header}
        <Empty
          title="No decisions saved yet"
          icon={<FileText size={22} aria-hidden="true" className="dc-empty-icon" />}
          testid="empty-decisions"
        >
          <p className="dc-empty-text">Open a decision on Brief to record your next step.</p>
          <div className="dc-empty-action">
            <Button
              variant="primary"
              icon={<ArrowLeft size={15} aria-hidden="true" />}
              onClick={() => go('/')}
            >
              Back to Brief
            </Button>
          </div>
        </Empty>
      </div>
    )
  }

  const renderRecord = (record: DecisionRecord) => {
    const available =
      record.state === 'open'
        ? reportsFor(record).filter(
            (rep) => !followUps.includes(rep.id) && record.outcome?.reportId !== rep.id,
          )
        : []
    const live = currentDecisions.get(record.id)
    return (
      <RecordCard
        key={record.id}
        record={record}
        readDate={readDate}
        expanded={Boolean(expanded[record.id])}
        onToggle={() => toggle(record.id)}
        availableReports={available}
        inCurrentBrief={Boolean(live)}
        staleEvidence={Boolean(live && evidenceChanged(record, live))}
        onLoadFollowUp={(repId) => void handleLoadFollowUp(record.id, repId)}
        onTransition={(to) => void transition(record.id, to)}
        onOpenDecision={() => openDecision(record.id)}
        onCopySummary={() => void copy(buildSummary(record), 'decision summary')}
      />
    )
  }

  return (
    <div className="dc-page">
      {header}

      <p className="dc-learning" data-testid="measured-summary">
        {measuredSummary(records)}
      </p>

      <section className="dc-group" data-testid="group-open" aria-labelledby="dc-open-heading">
        <div className="dc-group-head">
          <h2 id="dc-open-heading" className="dc-group-title">
            Open
          </h2>
          <span className="dc-group-count">{openRecords.length}</span>
        </div>
        {openRecords.length > 0 ? (
          <div className="dc-list">{openRecords.map(renderRecord)}</div>
        ) : (
          <p className="dc-group-empty">No open decisions.</p>
        )}
      </section>

      <section className="dc-group" data-testid="group-reviewed" aria-labelledby="dc-reviewed-heading">
        <div className="dc-group-head">
          <h2 id="dc-reviewed-heading" className="dc-group-title">
            Reviewed
          </h2>
          <span className="dc-group-count">{reviewedRecords.length}</span>
        </div>
        {reviewedRecords.length > 0 ? (
          <div className="dc-list">{reviewedRecords.map(renderRecord)}</div>
        ) : (
          <p className="dc-group-empty">No reviewed decisions yet.</p>
        )}
      </section>
    </div>
  )
}
