import {
  Btn,
  ConfidenceMark,
  Drawer,
  Empty,
  Hint,
  KeyValue,
  LinkButton,
  Note,
  Person,
  Pick,
  Quality,
  QueueMark,
  Segments,
  Tabs,
  tone,
  Where,
} from '@/components/Common'
import { metricSeries, Plot } from '@/components/Plots'
import { jsonFile, useHub, type Detail } from '@/state/hub'
import { formatDay, localDateTime, number, reasonFor, signed, sourceName } from '@shared/domain'
import { evidenceChanged, factsForSignal, type Signal } from '@shared/engine'
import { compare, display, keys, metrics, movement, rawValue, type Metric } from '@shared/metrics'
import { type Case, type Fact, type History, type Status } from '@shared/schema'
import { forFeed } from '@shared/tables'
import {
  ArrowUpRight,
  CalendarClock,
  ChevronRight,
  Database,
  Download,
  FileCheck2,
  FlaskConical,
  History as HistoryIcon,
  UserPlus,
} from 'lucide-react'
import { useState } from 'react'
import { Audit, ReviewForm } from './Actions'

const tabs = ['Overview', 'Raw evidence', 'Scoring', 'History'] as const
function QualityLine({ r }: { r: Fact }) {
  return (
    <div className="quality-line">
      <Quality r={r} />
      <span>{sourceName[r.feed]}</span>
      <span>QA {r.qa}</span>
      <span>{r.coverage_state}</span>
    </div>
  )
}
function Related({ signal: s }: { signal: Signal }) {
  const { open } = useHub()
  return (
    <button
      className="related"
      data-testid={'linked-' + s.scope.id}
      onClick={() => open({ type: 'signal', signal: s })}
    >
      <QueueMark signal={s} />
      <b>{s.title}</b>
      <ChevronRight size={16} />
    </button>
  )
}
function Sample({ r }: { r: Fact }) {
  const text =
    r.feed === 'app' || r.feed === 'android'
      ? number(r.eligible_visitors) + ' eligible visitors · ' + number(r.first_time_downloads) + ' downloads'
      : r.feed === 'ppc'
        ? number(r.impressions) + ' impressions · ' + number(r.clicks) + ' clicks'
        : r.feed === 'social'
          ? number(r.impressions) +
            ' impressions · ' +
            number(r.link_clicks) +
            ' clicks · ' +
            number(r.reach) +
            ' reach'
          : r.feed === 'bi'
            ? number(r.eligible_visits) +
              ' eligible visits · ' +
              number(r.canonical_count) +
              ' events · ' +
              (r.mature ? 'Mature' : 'Not mature')
            : r.feed === 'estimate'
              ? 'Estimate ' + number(r.low) + '–' + number(r.high) + ' · ' + r.method
              : r.feed === 'calendar'
                ? r.state + ' · ' + (r.local_start ?? 'Time unknown')
                : r.method + ' · ' + r.reliability
  return <div className="subtle">{text}</div>
}
function Raw({ row: r }: { row: Fact }) {
  return (
    <div className="raw-record flow">
      <QualityLine r={r} />
      <p>{r.definition}</p>
      <Sample r={r} />
      {reasonFor(r) && (
        <Note kind="red">
          {reasonFor(r)}. Last complete day: {r.last_complete_day ?? 'Unknown'}.
        </Note>
      )}
      <KeyValue row={{ ...r }} />
    </div>
  )
}
function Facts({ s, h, selected }: { s: Signal; h: History; selected?: string }) {
  const rows = factsForSignal(s, h).sort(
    (a, b) => b.report_date.localeCompare(a.report_date) || a.feed.localeCompare(b.feed),
  )
  const comparisonOnly =
    selected && !rows.some((r) => r.id === selected)
      ? Object.values(h.days)
          .flatMap((b) => Object.values(b))
          .find((r) => r.id === selected)
      : undefined
  if (comparisonOnly) rows.unshift(comparisonOnly)
  const [active, setActive] = useState<string>(selected ?? rows[0].id)
  const [filter, setFilter] = useState('All')
  const visible = rows.filter((r) => filter === 'All' || r.feed === filter)
  const chosen = visible.find((r) => r.id === active) ?? visible[0]
  return (
    <div className="flow">
      <div className="split">
        <h3>Source snapshots</h3>
        <Pick
          label="Source"
          options={[
            { value: 'All', label: 'All sources' },
            ...[...new Set(rows.map((r) => r.feed))].map((f) => ({ value: f, label: sourceName[f] })),
          ]}
          value={filter}
          onPick={setFilter}
        />
      </div>
      <p className="subtle">
        The rule used {s.evidence_ids.length} current and {s.baseline_ids.length} reference rows. Choose an ID
        to inspect the original counts.
      </p>
      <div className="raw-grid">
        <div className="row-index">
          {visible.map((r) => (
            <button
              key={r.id}
              aria-pressed={chosen.id === r.id}
              onClick={() => setActive(r.id)}
              data-testid={'evidence-' + r.id}
            >
              <b>
                {sourceName[r.feed]} · {formatDay(r.report_date)}
              </b>
              <small>
                {s.evidence_ids.includes(r.id)
                  ? 'Current'
                  : comparisonOnly === r
                    ? 'Comparison only'
                    : 'Reference'}
              </small>
              <span>{r.id}</span>
            </button>
          ))}
        </div>
        <Raw row={chosen} />
      </div>
      <Btn icon={Download} onClick={() => jsonFile(s.id + '-evidence', { signal: s, rows })}>
        Download evidence JSON
      </Btn>
    </div>
  )
}
function Scoring({ s }: { s: Signal }) {
  const c = s.components
  const vals: [string, number, string, string][] = [
    ['Severity', c.severity, '40%', 'Integrity or large deviation 1; moderate review 0.5; noise 0.'],
    ['Evidence strength', c.evidenceStrength, '30%', 'High 1; medium 0.5; low or blocked 0.'],
    ['Urgency', c.urgency, '20%', 'Active incident or confirmed event 1; this week 0.5; otherwise 0.'],
    ['Readiness', c.readiness, '10%', 'Ready for review 1; needs context 0.5; failed or unknown gate 0.'],
  ]
  return (
    <div className="flow roomy">
      <div>
        <h3>{s.rule} · Rule logic</h3>
        <p>{s.trigger}</p>
      </div>
      <Note kind={s.confidence === 'BLOCKED' ? 'red' : 'blue'}>
        <b>{s.confidence} evidence.</b> {s.confidenceNote} Confidence is evidence quality, not a probability.
      </Note>
      <div className="score-details">
        {vals.map(([name, v, w, def]) => (
          <div key={name}>
            <div className="split">
              <b>
                {name} · {w}
              </b>
              <strong>{v}</strong>
            </div>
            <span className="subtle">{def}</span>
          </div>
        ))}
      </div>
      {s.priority === null ? (
        <Note kind="amber">
          No opportunity score.{' '}
          {s.queue === 'Watch'
            ? 'Collect more evidence only.'
            : 'Resolve the mandatory integrity check first.'}
        </Note>
      ) : (
        <div className="formula">
          <b>Priority {s.priority} / 100</b>
          <p>
            round(100 × (0.40 × {c.severity} + 0.30 × {c.evidenceStrength} + 0.20 × {c.urgency} + 0.10 ×{' '}
            {c.readiness}))
          </p>
        </div>
      )}
      <p className="subtle">
        The score orders work, not expected revenue. Integrity issues stay in a separate queue. Equal scores
        use freshness and a stable rule ID. Version {s.source_version}.
      </p>
    </div>
  )
}
function Overview({
  s,
  h,
  onRow,
  score,
}: {
  s: Signal
  h: History
  onRow: (id: string) => void
  score: () => void
}) {
  const [period, setPeriod] = useState<'Weekdays' | 'Previous day'>('Weekdays')
  const [cursor, setCursor] = useState<number | null>(null)
  const b = h.days[s.report_date]
  const cards = s.fields.map((k) => compare(h, s.report_date, k, period === 'Previous day'))
  const chosen = s.suppressed.includes('CPQE') ? (['canonical', 'aligned'] as Metric[]) : s.fields.slice(0, 2)
  return (
    <div className="flow roomy">
      {s.blockedBy.length > 0 && (
        <Note kind="red">
          <b>{s.status.replaceAll('_', ' ')}</b>
          <ul>
            {s.blockedBy.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
          {s.suppressed.length > 0 && <p>Suppressed: {s.suppressed.join(', ')}.</p>}
        </Note>
      )}
      <div className="lead-proof">
        <h3>{s.proof}</h3>
        <p>{s.hypothesis}</p>
      </div>
      <div>
        <div className="split">
          <h3>Evidence trend</h3>
          <Segments
            name="Comparison"
            values={['Weekdays', 'Previous day'] as const}
            value={period}
            onPick={setPeriod}
          />
        </div>
        <p className="subtle compare-caption">
          {period === 'Weekdays'
            ? '28-day view · Reference: median of the last four complete matching weekdays.'
            : 'Descriptive comparison only. The rule still uses its matching-weekday baseline.'}
        </p>
        <div className="evidence-plots">
          {chosen.map((k, i) => {
            const c = cards.find((c) => c.k === k)!,
              r = b[metrics[k].feed]
            const series = metricSeries(h, s.report_date, k, 28, i ? 'blue' : tone(s))
            return (
              <section key={k}>
                <div className="split">
                  <b>{metrics[k].label}</b>
                  <Hint text={metrics[k].meaning} />
                </div>
                <div className="evidence-value">
                  <strong>{display(k, c.now)}</strong>
                  <span>{c.ref === 0 && c.now !== 0 ? 'No relative base' : movement(c)}</span>
                </div>
                <Plot
                  height={132}
                  small
                  reference={c.ref}
                  name={metrics[k].label}
                  series={[series]}
                  hover={setCursor}
                  cursor={cursor}
                  labels={false}
                />
                <div className="chart-caption">
                  <i />
                  Reference {display(k, c.ref)} · {c.ids.length} {c.ids.length === 1 ? 'day' : 'days'}
                </div>
                <button className="evidence-link" data-testid={'see-row-' + k} onClick={() => onRow(r.id)}>
                  {sourceName[r.feed]} · {r.hours}h <ArrowUpRight size={13} />
                </button>
              </section>
            )
          })}
        </div>
      </div>
      <div className="next-box">
        <div className="next-head">
          <FileCheck2 size={17} />
          <b>Next investigation</b>
        </div>
        <p>{s.next}</p>
        <div className="people">
          <Person role={s.lead} />
          <span className="subtle">Lead</span>
          {s.support.length > 0 && (
            <>
              <span className="dot-separator" />
              <span className="subtle">Supporting</span>
              {s.support.map((p) => (
                <Person key={p} role={p} />
              ))}
            </>
          )}
        </div>
      </div>
      {s.needs.includes('calendar') && (
        <div className="event-line">
          <CalendarClock size={18} />
          <div>
            <strong>
              {b.calendar.label} · {b.calendar.state}
            </strong>
            <p>
              {b.calendar.local_start ?? 'Local start unknown'} · {b.calendar.timezone}
            </p>
          </div>
          <LinkButton onClick={() => onRow(b.calendar.id)}>Calendar</LinkButton>
        </div>
      )}
      {s.rule === 'R02' && (
        <Note kind="amber">
          iOS {b.app.release_version} · Page quality: {b.app.page_quality}. A release change does not prove
          causation. {s.suppressed.length > 0 ? 'Held: ' + s.suppressed.join(', ') : ''}
        </Note>
      )}
      {s.rule === 'R03' && (
        <div className="swatches">
          <div>
            <span />
            <span />
            <span />
          </div>
          <p>
            <b>
              {b.social.creative_group} · {b.social.creative_format}
            </b>
            <br />
            Synthetic swatches only. Check the placement mix before interpreting fatigue.
          </p>
        </div>
      )}
      {s.rule === 'R04' && (
        <Note kind="amber">
          {b.estimate.method} · iOS · Estimated range {number(b.estimate.low)}–{number(b.estimate.high)}, rank{' '}
          {b.estimate.rank}. Own traffic is a separate population.
        </Note>
      )}
      <div className="flow compact-gap">
        <div className="split">
          <h3>Signals and denominators</h3>
          <button className="textlink" onClick={score}>
            Why this confidence?
          </button>
        </div>
        {cards.map((c) => {
          const def = metrics[c.k],
            row = b[def.feed]
          return (
            <details className="metric-row" key={c.k}>
              <summary>
                <span>
                  <ChevronRight size={14} />
                  {def.label}
                </span>
                <strong>
                  {display(c.k, c.ref)} → {display(c.k, c.now)}
                </strong>
                <span>{movement(c)}</span>
              </summary>
              <div className="metric-body flow">
                <p>{def.meaning}</p>
                <QualityLine r={row} />
                <Sample r={row} />
                <div className="subtle">
                  {c.points !== null ? 'Relative ' + signed(c.relative) + ' · ' : ''}
                  {c.sample} qualified reference days. {!c.valid ? 'Not eligible as independent proof.' : ''}
                </div>
                <button className="textlink wrap" onClick={() => onRow(row.id)}>
                  {row.id}
                  <ArrowUpRight size={14} />
                </button>
                <div className="flexwrap">
                  {c.dates.map((d, i) => (
                    <button key={d} className="small-ref" title={c.ids[i]} onClick={() => onRow(c.ids[i])}>
                      {formatDay(d)} · {display(c.k, rawValue(h.days[d], c.k))}
                    </button>
                  ))}
                </div>
              </div>
            </details>
          )
        })}
      </div>
      <div>
        <h3>Other explanations</h3>
        <p>{s.alternative}</p>
      </div>
      <div>
        <h3>What would change our mind?</h3>
        <p>{s.change}</p>
      </div>
      <div className="subtle">
        Report {formatDay(s.report_date, false, true)} · observed {localDateTime(s.as_of, s.scope.market)} ·
        review by {formatDay(s.expires)}. Human review only.
      </div>
    </div>
  )
}
function SignalPanel({ detail }: { detail: Extract<Detail, { type: 'signal' }> }) {
  const s = detail.signal
  const { open, snapshot, actions, lab, go } = useHub()
  const h = snapshot.histories.find((v) => v.scope.id === s.scope.id)!
  const a = actions.find((v) => v.signal_id === s.id)
  const [tab, select] = useState<(typeof tabs)[number]>(detail.tab ?? 'Overview')
  const [active, setRow] = useState<string>()
  const change = (v: (typeof tabs)[number]) => {
    select(v)
    document.querySelector('.drawer-body')?.scrollTo(0, 0)
  }
  const edit = (status?: Status) => open({ type: 'review', signal: s, action: a, status })
  return (
    <Drawer
      title={s.title}
      subtitle={<Where scope={s.scope} full />}
      close={() => open(null)}
      footer={
        <>
          <Btn icon={FlaskConical} id="open-case" onClick={() => lab(s.scope.id)}>
            Try in Lab
          </Btn>
          <div className="flexwrap">
            {!a && s.queue !== 'Watch' && (
              <Btn kind="ghost" onClick={() => edit('Deferred')}>
                Defer
              </Btn>
            )}
            <Btn icon={UserPlus} kind="default" id="assign-review" onClick={() => edit()}>
              {a ? 'Update review' : s.queue === 'Watch' ? 'Log observation' : 'Assign review'}
            </Btn>
          </div>
        </>
      }
    >
      <div className="summary-band">
        <QueueMark signal={s} />
        <ConfidenceMark value={s.confidence} />
        <button type="button" onClick={() => change('Scoring')}>
          {s.priority == null
            ? s.queue === 'Watch'
              ? 'Unranked'
              : 'No opportunity score'
            : 'Priority ' + s.priority + ' / 100'}{' '}
          <ArrowUpRight size={14} />
        </button>
        <span>{s.rule}</span>
      </div>
      <Tabs name="Evidence sections" values={tabs} value={tab} onPick={change} />
      {a && evidenceChanged(a, s) && (
        <div className="mb-note">
          <Note kind="amber">
            Evidence has changed since the last review. The original decision remains in History.
          </Note>
        </div>
      )}
      {tab === 'Overview' ? (
        <Overview
          s={s}
          h={h}
          score={() => change('Scoring')}
          onRow={(id) => {
            setRow(id)
            change('Raw evidence')
          }}
        />
      ) : tab === 'Raw evidence' ? (
        <Facts s={s} h={h} selected={active} />
      ) : tab === 'Scoring' ? (
        <Scoring s={s} />
      ) : (
        <div className="flow">
          {a ? (
            <>
              <Audit action={a} />
              <LinkButton onClick={() => go('actions')}>Go to Actions &amp; Experiments</LinkButton>
            </>
          ) : (
            <Empty
              icon={HistoryIcon}
              title="No review logged"
              body="Decisions are recorded here with a role, time and reason."
            />
          )}
          <div className="flexwrap">
            {(['Accepted', 'Evidence requested', 'Deferred', 'Rejected', 'Resolved'] as Status[]).map((v) => (
              <Btn key={v} onClick={() => edit(v)}>
                {v}
              </Btn>
            ))}
          </div>
        </div>
      )}
    </Drawer>
  )
}
function FactPanel({ detail }: { detail: Extract<Detail, { type: 'fact' }> }) {
  const { open, signals, go, setTable, filters, setFilters } = useHub()
  const { history: h, feed, date } = detail
  const row = h.days[date][feed]
  const candidates = keys.filter((k) => metrics[k].feed === feed)
  const [metric, setMetric] = useState<Metric | undefined>(detail.metric ?? candidates[0])
  const references = signals.filter((s) => s.evidence_ids.includes(row.id) || s.baseline_ids.includes(row.id))
  const comparison = metric ? compare(h, date, metric) : null
  return (
    <Drawer
      title={sourceName[row.feed]}
      subtitle={<Where scope={h.scope} full />}
      close={() => open(null)}
      footer={
        <>
          <Btn icon={Download} onClick={() => jsonFile(row.id, row)}>
            Row JSON
          </Btn>
          <Btn
            kind="default"
            icon={Database}
            onClick={() => {
              setTable(forFeed[feed])
              go('data')
            }}
          >
            Open table
          </Btn>
        </>
      }
    >
      <div className="flow roomy">
        <div className="split">
          <strong>{formatDay(date, true)}</strong>
          <Quality r={row} />
        </div>
        {metric && comparison && (
          <div className="flow">
            <div className="split">
              <Pick
                label="Record metric"
                value={metric}
                onPick={setMetric}
                options={candidates.map((k) => ({ value: k, label: metrics[k].label }))}
              />
              <h3>
                {display(metric, comparison.now)} · {movement(comparison)}
              </h3>
            </div>
            <Plot
              name={metrics[metric].label}
              series={[metricSeries(h, date, metric)]}
              reference={comparison.ref}
            />
            <p>{metrics[metric].meaning}</p>
            {!comparison.valid && (
              <Note kind="amber">
                Sample, freshness or matching baseline is insufficient for a business conclusion.
              </Note>
            )}
          </div>
        )}
        {feed === 'calendar' && (
          <div className="flow">
            <h3>{h.days[date].calendar.label}</h3>
            <p>{h.days[date].calendar.local_start ?? 'Start time unknown'}</p>
            <Note>
              {h.days[date].observation.event_id === h.days[date].calendar.event_id
                ? h.days[date].observation.summary
                : 'No linked observation for this event. Do not infer a match.'}
            </Note>
            {h.days[date].observation.event_id === h.days[date].calendar.event_id && (
              <LinkButton onClick={() => open({ ...detail, feed: 'observation' })}>
                Open linked observation
              </LinkButton>
            )}
          </div>
        )}
        {references.map((s) => (
          <Related key={s.id} signal={s} />
        ))}
        <Raw row={row} />
        {date !== filters.day && (
          <Btn
            onClick={() => {
              setFilters({ day: date })
              go('today')
            }}
          >
            Replay this date
          </Btn>
        )}
      </div>
    </Drawer>
  )
}
function Guide() {
  const { open, go, lab, storage, signals, reset } = useHub()
  const steps: [Case, string, string][] = [
    [
      'A',
      'Start with shared demand',
      'Compare the search proxy with independent store visitors and the confirmed calendar.',
    ],
    [
      'B',
      'Check the store bottleneck',
      'Separate more visitors from lower conversion. Review the release without assuming cause.',
    ],
    [
      'E',
      'Hold the measurement claim',
      'Check the two matched feeds. Repair the mapping and count before interpreting cost per verified event.',
    ],
    [
      'F',
      'Distinguish missing from zero',
      'Restore a complete search feed and see whether the evidence actually qualifies.',
    ],
    [
      'G',
      'Draft a measurement test',
      'Open Assign review, choose a role and add a controlled aggregate experiment.',
    ],
    [
      'H2',
      'Replay the late evidence',
      'In the lab, advance the read time. The cohort changes, not the report day.',
    ],
  ]
  return (
    <Drawer
      title="Demo guide"
      subtitle="A short walkthrough for the working group"
      close={() => open(null)}
      footer={
        <>
          <Btn
            onClick={() => {
              reset()
              go('today')
            }}
          >
            Reset meeting data
          </Btn>
          <Btn kind="default" onClick={() => go('lab')}>
            Open Scenario Lab
          </Btn>
        </>
      }
    >
      <div className="flow roomy">
        <p>
          Each channel sees a different part of the same story. Start with the priority inbox. Open the
          underlying observations, challenge a hypothesis and assign one next check.
        </p>
        <div className="guide-steps">
          {steps.map(([id, title, body]) => (
            <button
              key={id}
              onClick={() => {
                const s = signals.find((v) => v.scope.id === id)
                s ? open({ type: 'signal', signal: s }) : lab(id)
              }}
            >
              <span>{id}</span>
              <div>
                <b>{title}</b>
                <p>{body}</p>
              </div>
              <ChevronRight size={16} />
            </button>
          ))}
        </div>
        <Note kind="teal">
          To disprove the first signal, set search interest to 110 in Scenario Lab. Restore the replay, then
          mark the feed stale. A hold replaces the review.
        </Note>
        <div>
          <h3>Four decisions for the group</h3>
          <p>
            Which sources are permitted? Which independent definition is canonical? When should the team
            review? Who can veto an interpretation?
          </p>
        </div>
        <div>
          <h3>Local simulation</h3>
          <p>
            No targeting, outreach, spend or real reporting. Keep all inputs fictional.{' '}
            {storage === 'browser'
              ? 'Reviews persist in this browser only. Clearing site data removes them.'
              : storage === 'tab'
                ? 'Reviews survive a reload in this tab. Export before closing.'
                : 'This embedded view is memory-only. Open the standalone demo for local persistence.'}{' '}
            Layout edits reset on reload. Export decisions before leaving.
          </p>
        </div>
      </div>
    </Drawer>
  )
}
export function Details({ detail: d }: { detail: Detail }) {
  const { open, reset } = useHub()
  switch (d.type) {
    case 'signal':
      return <SignalPanel key={d.signal.id} detail={d} />
    case 'review':
      return <ReviewForm detail={d} />
    case 'fact':
      return <FactPanel key={d.feed + d.history.scope.id} detail={d} />
    case 'raw':
      return (
        <Drawer title={d.label} close={() => open(null)} subtitle="Synthetic record">
          <KeyValue row={d.row} />
        </Drawer>
      )
    case 'guide':
      return <Guide />
    case 'reset':
      return (
        <Drawer
          title="Restore the seed?"
          small
          close={() => open(null)}
          footer={
            <>
              <Btn onClick={() => open(null)}>Cancel</Btn>
              <Btn
                kind="default"
                onClick={() => {
                  reset()
                  open(null)
                }}
              >
                Restore fixture
              </Btn>
            </>
          }
        >
          <p>
            Reset the date, inputs and filters to the meeting demo. No review or experiment history will be
            erased.
          </p>
        </Drawer>
      )
  }
}
