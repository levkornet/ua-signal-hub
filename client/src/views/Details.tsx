import {
  Btn,
  Drawer,
  Empty,
  Hint,
  KeyValue,
  LinkButton,
  Note,
  Pick,
  Quality,
  Segments,
  Tabs,
  Where,
} from '@/components/Common'
import { metricSeries, Plot, type Series } from '@/components/Plots'
import {
  HoldLine,
  KindTag,
  Parts,
  Scope,
  StanceLegend,
  StanceTag,
  stanceTone,
  Strength,
  Versus,
} from '@/components/Story'
import { detailTabs, jsonFile, useHub, type Detail } from '@/state/hub'
import { formatDay, localDateTime, number, reasonFor, signed, sourceName } from '@shared/domain'
import { evidenceChanged, factsForSignal, type Signal } from '@shared/engine'
import { compare, display, keys, metrics, rawValue, type Metric } from '@shared/metrics'
import { type Case, type Fact, type History, type Status } from '@shared/schema'
import {
  metricLabel,
  plainWords,
  sourceGroups,
  typeLabel,
  usual,
  type EvidenceTile,
  type Story,
} from '@shared/story'
import { guidedFor } from '@shared/whatif'
import { forFeed } from '@shared/tables'
import {
  ArrowDown,
  ArrowUpRight,
  CalendarClock,
  ChevronRight,
  Database,
  Download,
  FilePenLine,
  FlaskConical,
  History as HistoryIcon,
  ListChecks,
  PlayCircle,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { Audit, ReviewForm } from './Actions'

type TabName = (typeof detailTabs)[number]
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
  const { open, storyOf } = useHub()
  return (
    <button
      className="related"
      data-testid={'linked-' + s.scope.id}
      onClick={() => open({ type: 'signal', signal: s })}
    >
      <KindTag signal={s} />
      <b>{storyOf(s).headline}</b>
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
      <p>{plainWords(r.definition)}</p>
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
        This signal used {s.evidence_ids.length} current and {s.baseline_ids.length} reference rows. Choose
        one to inspect the original counts, lineage and checks.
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
function Scoring({ s, v }: { s: Signal; v: Story }) {
  const c = s.components
  const vals: [string, number, string, string][] = [
    ['Severity', c.severity, '40%', 'Integrity or large deviation 1; moderate review 0.5; noise 0.'],
    ['Evidence strength', c.evidenceStrength, '30%', 'High 1; medium 0.5; low or blocked 0.'],
    ['Urgency', c.urgency, '20%', 'Active incident or confirmed event 1; this week 0.5; otherwise 0.'],
    ['Readiness', c.readiness, '10%', 'Ready for review 1; needs context 0.5; failed or unknown gate 0.'],
  ]
  return (
    <div className="flow roomy">
      <p className="subtle" data-testid="scoring-intro">
        Technical detail for analysts: the rule that fired and how the review priority was calculated. Here
        “baseline” and “reference” both mean the {usual(s.report_date)}, the median of the last four matching
        weekdays.
      </p>
      <div>
        <h3>
          {typeLabel(s.rule)} · rule {s.rule}
        </h3>
        <p>{s.trigger}</p>
        <p className="subtle">
          Engine title: {s.title}. Theme key: {s.scope.theme}.
        </p>
      </div>
      <Note kind={s.confidence === 'BLOCKED' ? 'red' : 'blue'}>
        <b data-testid="scoring-strength">
          {v.strength.label} (engine level {s.confidence}).
        </b>{' '}
        {plainWords(s.confidenceNote)} Evidence strength describes data quality. It is not a probability and
        not expected lift.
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
          <b>Review priority {s.priority} / 100</b>
          <p>
            round(100 × (0.40 × {c.severity} + 0.30 × {c.evidenceStrength} + 0.20 × {c.urgency} + 0.10 ×{' '}
            {c.readiness}))
          </p>
        </div>
      )}
      <p className="subtle">
        The score orders work. It is not a probability or expected revenue. Data issues stay in a separate
        queue. Equal scores use freshness and a stable rule ID. Version {s.source_version}.
      </p>
    </div>
  )
}
const groupOf = (t: EvidenceTile) => sourceGroups.find((g) => g.feeds.includes(t.feed))?.name ?? t.source
// The cross-channel story: what each source sees, what that supports, and who checks what.
function EvidenceMap({ s, v, onRow }: { s: Signal; v: Story; onRow: (id: string) => void }) {
  const { filters } = useHub()
  const groups = [...new Set(v.tiles.map(groupOf))]
  return (
    <div className="evidence-map" data-testid="evidence-map">
      <section aria-label="What each source sees">
        <h3>
          What each source sees
          <Versus day={s.report_date} story={v} />
        </h3>
        <div className="map-groups">
          {groups.map((g) => (
            <div className="map-group" key={g}>
              <h4>{g}</h4>
              {v.tiles
                .filter((t) => groupOf(t) === g)
                .map((t) => (
                  <button
                    key={t.id}
                    className={'map-tile ' + stanceTone(t)}
                    data-testid={'tile-' + t.id}
                    onClick={() => onRow(t.rowId)}
                    title="Open the source row"
                  >
                    <span className="map-label">{t.label}</span>
                    <span className="map-values">
                      {t.ref !== null && (
                        <>
                          <span className="chip-ref">{t.ref}</span>
                          <span aria-hidden="true">→</span>
                        </>
                      )}
                      <b>{t.now}</b>
                      {t.delta && <em>{t.delta}</em>}
                    </span>
                    <span className="map-foot">
                      <StanceTag tile={t} />
                      <span className="map-kind">
                        {t.kind} · {t.age}h old
                      </span>
                    </span>
                    {t.note && <span className="map-note">{t.note}</span>}
                  </button>
                ))}
            </div>
          ))}
        </div>
        <StanceLegend />
      </section>
      <div className="map-arrow" aria-hidden="true">
        <ArrowDown size={16} />
      </div>
      <section className="map-reading" aria-label="What the evidence supports">
        <h3>What the evidence supports</h3>
        <p data-testid="story-why">
          {v.why} {v.more}
        </p>
        {v.illustration && (
          <p className="illustration" data-testid="illustration">
            <b>Reference comparison:</b> {v.illustration}
          </p>
        )}
        <HoldLine story={v} />
      </section>
      <div className="map-arrow" aria-hidden="true">
        <ArrowDown size={16} />
      </div>
      <section aria-label="Who checks what">
        <h3>
          Who checks what
          <span className="subtle due">
            <CalendarClock size={13} />
            Review by {formatDay(v.due)}
          </span>
        </h3>
        <Parts story={v} role={filters.role} full signal={s} />
        {s.queue === 'Watch' && (
          <p className="subtle">Watch only: keep collecting evidence. There is nothing to act on yet.</p>
        )}
      </section>
    </div>
  )
}
function Trends({ s, h, v, onRow }: { s: Signal; h: History; v: Story; onRow: (id: string) => void }) {
  const [period, setPeriod] = useState<'Matching weekdays' | 'Previous day'>('Matching weekdays')
  const [scale, setScale] = useState<'Own units' | 'Index to 100'>('Own units')
  const [cursor, setCursor] = useState<number | null>(null)
  const b = h.days[s.report_date]
  const wanted = [...new Set([...v.tiles.flatMap((t) => (t.metric ? [t.metric] : [])), ...s.fields])].filter(
    (k) => k !== 'age' && k !== 'gap' && k !== 'cpqe',
  )
  const chosen = wanted.slice(0, 4)
  const cards = [...new Set([...wanted, ...s.fields])].map((k) =>
    compare(h, s.report_date, k, period === 'Previous day'),
  )
  return (
    <div className="flow roomy">
      <div>
        <div className="split">
          <h3>Trends on one timeline</h3>
          <div className="flexwrap">
            <Segments
              name="Scale"
              values={['Own units', 'Index to 100'] as const}
              value={scale}
              onPick={setScale}
            />
            <Segments
              name="Comparison"
              values={['Matching weekdays', 'Previous day'] as const}
              value={period}
              onPick={setPeriod}
            />
          </div>
        </div>
        <p className="subtle compare-caption">
          Last 28 report days to {formatDay(s.report_date, false, true)}. Dashed line:{' '}
          {period === 'Matching weekdays'
            ? 'median of the last four complete matching weekdays.'
            : 'the previous day, for description only. The signal still uses matching weekdays.'}{' '}
          {scale === 'Index to 100'
            ? 'Each metric is indexed to its own reference (100) to compare direction only. Sizes of unlike metrics are not comparable and are never added.'
            : 'Axes are labelled in each metric’s own unit and may not start at zero.'}
        </p>
        <div className="evidence-plots">
          {chosen.map((k, i) => {
            const c = cards.find((c) => c.k === k)!,
              r = b[metrics[k].feed]
            const base = metricSeries(h, s.report_date, k, 28, i ? 'blue' : 'teal')
            const indexed = scale === 'Index to 100' && c.ref
            const series: Series = indexed
              ? {
                  ...base,
                  points: base.points.map((p) => ({
                    ...p,
                    value: p.value === null ? null : (100 * p.value) / c.ref!,
                  })),
                  format: (n) => number(n, 0) + ' (index)',
                }
              : base
            return (
              <section key={k}>
                <div className="split">
                  <b>{metricLabel(k, b)}</b>
                  <Hint text={metrics[k].meaning} />
                </div>
                <div className="evidence-value">
                  <strong>{display(k, c.now)}</strong>
                  <span>
                    {c.now === null
                      ? 'Not available'
                      : c.points !== null
                        ? signed(c.points, ' percentage points', 2)
                        : signed(c.relative)}
                  </span>
                </div>
                <Plot
                  height={132}
                  small
                  reference={indexed ? 100 : c.ref}
                  name={metricLabel(k, b)}
                  series={[series]}
                  hover={setCursor}
                  cursor={cursor}
                  labels={false}
                />
                <div className="chart-caption">
                  <i />
                  Reference {display(k, c.ref)} · {c.ids.length} comparable{' '}
                  {c.ids.length === 1 ? 'day' : 'days'}
                </div>
                <button className="evidence-link" data-testid={'see-row-' + k} onClick={() => onRow(r.id)}>
                  {sourceName[r.feed]} · {r.hours}h old <ArrowUpRight size={13} />
                </button>
              </section>
            )
          })}
        </div>
      </div>
      <div className="flow compact-gap">
        <h3>Detailed comparisons</h3>
        {cards.map((c) => {
          const def = metrics[c.k],
            row = b[def.feed]
          return (
            <details className="metric-row" key={c.k}>
              <summary>
                <span>
                  <ChevronRight size={14} />
                  {metricLabel(c.k, b)}
                </span>
                <strong>
                  {display(c.k, c.ref)} → {display(c.k, c.now)}
                </strong>
                <span>{c.points !== null ? signed(c.points, ' points', 2) : signed(c.relative)}</span>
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
        <p>{plainWords(s.alternative)}</p>
      </div>
      <div>
        <h3>What would change our mind?</h3>
        <p>{plainWords(s.change)}</p>
      </div>
      <div className="subtle">
        Report day {formatDay(s.report_date, false, true)} · data read{' '}
        {localDateTime(s.as_of, s.scope.market)} · review by {formatDay(v.due)} · signal expires{' '}
        {formatDay(s.expires)}. Human review only.
      </div>
    </div>
  )
}
function SignalPanel({ detail }: { detail: Extract<Detail, { type: 'signal' }> }) {
  const s = detail.signal
  const { open, snapshot, actions, lab, go, storyOf, signals, tour, statusOf } = useHub()
  const h = detail.history ?? snapshot.histories.find((v) => v.scope.id === s.scope.id)
  const live = signals.some((x) => x.id === s.id)
  const a = live ? actions.find((v) => v.signal_id === s.id) : undefined
  const [tab, select] = useState<TabName>(detail.tab ?? 'Summary')
  const [active, setRow] = useState<string>()
  const more = useRef<HTMLDivElement>(null)
  const change = (v: TabName) => {
    select(v)
    document.querySelector('.drawer-body')?.scrollTo(0, 0)
  }
  if (!h)
    return (
      <Drawer title={s.title} close={() => open(null)}>
        <Empty
          title="Evidence is not loaded"
          body="This signal belongs to another replay. Open it from Today."
        />
      </Drawer>
    )
  const v = detail.history ? storyOf(s, detail.history) : storyOf(s)
  const edit = (status?: Status) => open({ type: 'review', signal: s, action: a, status })
  const row = (id: string) => {
    setRow(id)
    change('Source rows')
  }
  const canReview = live && !tour
  return (
    <Drawer
      title={v.headline}
      subtitle={<Scope signal={s} story={v} />}
      close={() => open(null)}
      footer={
        <>
          <div className="flexwrap">
            {tab === 'Summary' && (
              <Btn
                icon={ListChecks}
                id="more-evidence"
                onClick={() => more.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              >
                More evidence
              </Btn>
            )}
            {!tour && (
              <Btn icon={FlaskConical} id="open-case" onClick={() => lab(s.scope.id)}>
                {guidedFor(s.scope.id) ? 'Try a what-if' : 'Open in Scenario Lab'}
              </Btn>
            )}
          </div>
          {canReview ? (
            <div className="flexwrap">
              {!a && s.queue !== 'Watch' && (
                <Btn
                  kind="ghost"
                  id="defer-review"
                  title="Postpone this review with a reason. Saved in this browser only."
                  onClick={() => edit('Deferred')}
                >
                  Defer
                </Btn>
              )}
              <Btn icon={FilePenLine} kind="default" id="assign-review" onClick={() => edit()}>
                {a ? 'Update review' : v.cta}
              </Btn>
            </div>
          ) : (
            <span className="subtle" data-testid="review-off">
              {tour
                ? 'Reviews are switched off during the demo.'
                : 'Outside the current brief. Create reviews from Today.'}
            </span>
          )}
        </>
      }
    >
      <div className="summary-band v2">
        <KindTag signal={s} />
        <Strength story={v} />
        <span className="urgency">
          <CalendarClock size={13} />
          {v.urgency}
        </span>
        {a && <span className="review-state">{statusOf(s)}</span>}
      </div>
      <Tabs name="Evidence sections" values={detailTabs} value={tab} onPick={change} />
      {a && evidenceChanged(a, s) && (
        <div className="mb-note">
          <Note kind="amber">
            Evidence has changed since the last review. The original decision remains in History.
          </Note>
        </div>
      )}
      {tab === 'Summary' ? (
        <div className="flow roomy">
          <EvidenceMap s={s} v={v} onRow={row} />
          <div className="more-evidence" ref={more} data-testid="more-evidence-section">
            <h2>More evidence</h2>
            <Trends s={s} h={h} v={v} onRow={row} />
          </div>
        </div>
      ) : tab === 'Source rows' ? (
        <Facts s={s} h={h} selected={active} />
      ) : tab === 'Scoring' ? (
        <Scoring s={s} v={v} />
      ) : (
        <div className="flow">
          {a ? (
            <>
              <Audit action={a} />
              <LinkButton onClick={() => go('actions')}>Go to My work</LinkButton>
            </>
          ) : (
            <Empty
              icon={HistoryIcon}
              title="No review logged"
              body="Decisions are recorded here with a role, time and reason."
            />
          )}
          {canReview && (
            <div className="flexwrap">
              {(['Accepted', 'Evidence requested', 'Deferred', 'Rejected', 'Resolved'] as Status[]).map(
                (x) => (
                  <Btn key={x} onClick={() => edit(x)}>
                    {x}
                  </Btn>
                ),
              )}
            </div>
          )}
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
                options={candidates.map((k) => ({ value: k, label: metricLabel(k, h.days[date]) }))}
              />
              <h3>
                {display(metric, comparison.now)} ·{' '}
                {comparison.points !== null
                  ? signed(comparison.points, ' percentage points', 2)
                  : signed(comparison.relative)}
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
  const { open, go, lab, storage, signals, reset, startTour } = useHub()
  const steps: [Case, string, string][] = [
    [
      'A',
      'Start with shared demand',
      'Compare the search index with independent store visitors and the confirmed calendar.',
    ],
    [
      'B',
      'Check the store bottleneck',
      'Separate more visitors from lower conversion. Review the release without assuming a cause.',
    ],
    [
      'E',
      'Hold the measurement claim',
      'Two matched reports disagree. Fix the mapping and the count before reading cost per verified acquisition.',
    ],
    [
      'F',
      'Distinguish missing from zero',
      'Restore a complete search feed and see whether the evidence actually qualifies.',
    ],
    [
      'G',
      'Plan a measurement test',
      'Create a review draft, then describe a test under Plan a measurement test.',
    ],
    [
      'H2',
      'Replay the late report',
      'In the lab, simulate the 14:00 report arriving. It adds late results for the same report day.',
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
            Reset filters and inputs
          </Btn>
          <Btn
            kind="default"
            icon={PlayCircle}
            id="guide-tour"
            onClick={() => {
              open(null)
              startTour()
            }}
          >
            Start 90-second demo
          </Btn>
        </>
      }
    >
      <div className="flow roomy">
        <p>
          Each channel sees a different part of the same story. Start with the three decision cards on Today.
          Each one shows what changed across channels, why it matters and who checks what. Open the evidence,
          challenge the reading and save one local review draft.
        </p>
        <div className="guide-steps">
          {steps.map(([id, title, body], i) => (
            <button
              key={id}
              data-testid={'guide-' + id}
              onClick={() => {
                const s = signals.find((v) => v.scope.id === id)
                s ? open({ type: 'signal', signal: s }) : lab(id)
              }}
            >
              <span>{i + 1}</span>
              <div>
                <b>{title}</b>
                <p>{body}</p>
              </div>
              <ChevronRight size={16} />
            </button>
          ))}
        </div>
        <Note kind="teal">
          To see a signal disappear, open Scenario Lab from the Advanced menu and lower search interest to
          110. Then mark the search data as late: a data issue replaces the review and no recommendation is
          made.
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
              ? 'Reviews are saved in this browser only and are not shared with anyone. Clearing site data removes them.'
              : storage === 'tab'
                ? 'Reviews survive a reload in this tab. Export before closing.'
                : 'This embedded view is memory-only. Open the standalone demo for local persistence.'}{' '}
            To keep a copy, use Export CSV or Download brief on My work.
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
    case 'plan':
      return <ReviewForm key={d.type} detail={d} />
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
          title="Reset filters and inputs?"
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
                Reset filters and inputs
              </Btn>
            </>
          }
        >
          <p>
            Reset the report day, filters, role and what-if inputs to the meeting demo. Saved reviews and test
            plans are kept.
          </p>
        </Drawer>
      )
  }
}
