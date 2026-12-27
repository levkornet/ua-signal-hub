import {
  ClearScope,
  Empty,
  Hint,
  LinkButton,
  Note,
  PageTitle,
  Person,
  Pick,
  Quality,
  QueueMark,
  Segments,
  Tabs,
  Tag,
  Where,
  type Column,
  type Tone,
} from '@/components/Common'
import { metricSeries, Plot, Spark } from '@/components/Plots'
import { Board, TableTile, Tile, type Presentation } from '@/components/Tiles'
import { Card } from '@/components/ui/card'
import { useHub } from '@/state/hub'
import {
  code,
  definition,
  formatDay,
  number,
  reasonFor,
  shift,
  signed,
  sourceName,
  zones,
} from '@shared/domain'
import { type Signal } from '@shared/engine'
import {
  compare,
  display,
  keys,
  metrics,
  movement,
  sameCut,
  trend,
  type Comparison,
  type Metric,
} from '@shared/metrics'
import { type Case, type Fact, type Feed, type History, type Role, type Scope } from '@shared/schema'
import { derived, type Row } from '@shared/tables'
import { ChevronRight, ExternalLink } from 'lucide-react'
import { useState } from 'react'

type Channel = Exclude<Role, 'Measurement'>
const channelList: Channel[] = ['Sports', 'Gaming', 'PPC', 'ASO']
const feedFor: Record<Channel, Feed> = { Sports: 'social', Gaming: 'social', PPC: 'ppc', ASO: 'app' }
const primary: Record<Channel, Metric> = { Sports: 'ctr', Gaming: 'ctr', PPC: 'interest', ASO: 'visitors' }
function roleFits(s: Scope, r: Channel) {
  return r === 'ASO' || r === 'PPC' || s.product === r
}
const scopeOptions = (hs: History[]) =>
  hs.map(({ scope: s }) => ({ value: s.id, label: code[s.market] + ' · ' + s.product + ' · ' + s.theme }))
function IsLinked({ s }: { s: Signal }) {
  const { inspect } = useHub()
  return (
    <button className="related" data-testid={'channel-signal-' + s.scope.id} onClick={() => inspect(s)}>
      <QueueMark signal={s} />
      <b>{s.title}</b>
      <ChevronRight size={17} />
    </button>
  )
}
function ChannelStats({ h, role, os }: { h: History; role: Channel; os: 'iOS' | 'Android' }) {
  const { filters, open, signals } = useHub()
  const day = filters.day
  const feed = role === 'ASO' && os === 'Android' ? 'android' : feedFor[role]
  const b = h.days[day],
    s = h.scope,
    row = b[feed]
  const linked = signals.filter((v) => v.scope.id === s.id)
  const choices = keys.filter((k) => metrics[k].feed === feed && k !== 'age')
  const [k0, pick] = useState<Metric>(feed === 'android' ? 'androidVisitors' : primary[role])
  const k = choices.includes(k0) ? k0 : choices[0]
  const [period, setPeriod] = useState('28 days')
  const [comparison, setComparison] = useState<'Weekday median' | 'Previous day'>('Weekday median')
  const value = compare(h, day, k, comparison === 'Previous day')
  const cols: Column<Comparison>[] = [
    {
      key: 'label',
      label: 'Metric',
      get: (c) => metrics[c.k].label,
      render: (c) => (
        <span className="metric-title">
          {metrics[c.k].label}
          <Hint text={metrics[c.k].meaning} />
        </span>
      ),
    },
    {
      key: 'now',
      label: 'Current',
      get: (c) => c.now,
      right: true,
      render: (c) => <b>{display(c.k, c.now)}</b>,
    },
    { key: 'ref', label: 'Reference', get: (c) => c.ref, right: true, render: (c) => display(c.k, c.ref) },
    {
      key: 'change',
      label: 'Relative',
      get: (c) => c.relative,
      right: true,
      render: (c) => signed(c.relative),
    },
    {
      key: 'points',
      label: 'Rate change',
      get: (c) => c.points,
      right: true,
      render: (c) => (c.points == null ? 'N/A' : signed(c.points, ' pp', 2)),
    },
    {
      key: 'trend',
      label: '14 days',
      get: (c) => c.relative,
      render: (c) => <Spark label={metrics[c.k].label} points={trend(h, day, c.k, 14)} />,
    },
    {
      key: 'base',
      label: 'Eligibility',
      get: (c) => c.sample,
      render: (c) =>
        c.valid ? (
          <Tag kind="teal">
            {c.sample} reference {c.sample === 1 ? 'day' : 'days'}
          </Tag>
        ) : (
          <Tag kind="amber">Insufficient</Tag>
        ),
    },
  ]
  function seriesField(prefs: Presentation) {
    return (choices.includes(prefs.field as Metric) ? prefs.field : k) as Metric
  }
  const backing = (prefs: Presentation) => {
    const field = seriesField(prefs)
    const obs = trend(h, day, field, parseInt(period)).map((p) => ({
      report_date: p.day,
      metric: metrics[field].label,
      source_row: p.row,
      unit: metrics[field].unit,
      value: p.value,
      reference: compare(h, day, field, comparison === 'Previous day').ref,
      market: s.market,
      theme: s.theme,
      product: s.product,
    }))
    return prefs.sort === 'Newest first' ? obs.reverse() : obs
  }
  const rawRows = Object.values(h.days).map((d) => d[feed])
  const rawKeys =
    feed === 'ppc'
      ? [
          'impressions',
          'estimated_eligible_impressions',
          'clicks',
          'spend',
          'search_interest_index',
          'lost_is_budget',
          'lost_is_rank',
          'auction_overlap',
          'platform_event_count',
        ]
      : feed === 'social'
        ? ['creative_group', 'impressions', 'reach', 'link_clicks', 'spend', 'platform_event_count', 'policy']
        : [
            'os',
            'page',
            'own_unique_impressions',
            'eligible_visitors',
            'first_time_downloads',
            'release_version',
            'page_quality',
          ]
  const rawCols: Column<Fact>[] = ['report_date', ...rawKeys, 'coverage_state', 'qa'].map((key) => ({
    key,
    label: key.replaceAll('_', ' '),
    get: (f) => (f as Row)[key],
  }))
  const warn = reasonFor(row)
  const enough = !!h.days[shift(day, -21)] && value.valid
  return (
    <>
      <Board>
        <Tile
          id={'trend-' + role + '-' + os + '-' + k}
          title="Channel trend"
          span={37}
          defaultType="Line"
          fields={choices.map((v) => ({ value: v, label: metrics[v].label }))}
          field={k}
          source={row.definition + ' ' + s.brand + ' · ' + s.theme + ' · ' + row.source_id}
          rows={backing}
          right={
            <Pick
              label="Trend period"
              options={['7 days', '14 days', '28 days', '56 days']}
              value={period}
              onPick={setPeriod}
            />
          }
          metricName="Y axis: selected channel metric at its source grain."
        >
          {({ prefs, extra }) => {
            const field = seriesField(prefs),
              comp = compare(h, day, field, comparison === 'Previous day')
            const points = metricSeries(h, day, field, parseInt(period))
            return (
              <div className="flow">
                <div className="split">
                  <div>
                    <Pick
                      label="Metric"
                      options={choices.map((v) => ({ value: v, label: metrics[v].label }))}
                      value={field}
                      onPick={pick}
                    />
                  </div>
                  <div className="big-reading">
                    <b>{display(field, comp.now)}</b>
                    <span>{movement(comp)}</span>
                  </div>
                </div>
                <Plot
                  type={prefs.type}
                  sort={prefs.sort}
                  compact={prefs.format === 'Compact'}
                  labels={prefs.labels}
                  name={metrics[field].label}
                  height={192 + extra}
                  series={[points]}
                  reference={comp.ref}
                  onSelect={(i) =>
                    open({
                      type: 'fact',
                      history: h,
                      feed,
                      date: backing(prefs)[i].report_date,
                      metric: field,
                    })
                  }
                />
                <p className="subtle">{metrics[field].meaning}</p>
              </div>
            )
          }}
        </Tile>
        <div className="context-slot">
          <Card className="pad flow">
            <div className="split">
              <Where scope={s} />
              <Quality r={row} />
            </div>
            <h3>
              {s.brand} · {s.theme}
            </h3>
            <p>{row.definition}</p>
            {row.feed === 'ppc' && (
              <p className="subtle">
                {row.branded ? 'Branded' : 'Non-brand'} · {row.attribution_label}
              </p>
            )}
            {row.feed === 'social' && (
              <p className="subtle">
                {row.creative_group} · {row.creative_format} · Policy {row.policy} · {row.attribution_label}
              </p>
            )}
            {(row.feed === 'app' || row.feed === 'android') && (
              <p className="subtle">
                {row.os} · {row.page} · {row.release_version} · Page QA: {row.page_quality}
              </p>
            )}
            {warn ? (
              <Note kind="red">{warn}. Current gaps are not zeros.</Note>
            ) : !enough ? (
              <Note kind="amber">
                Insufficient volume or matching dates. Treat changes as descriptive only.
              </Note>
            ) : !linked.length ? (
              <Note kind="teal">Stable · No active rule in this scope.</Note>
            ) : null}
            <div>
              {linked.map((sig) => (
                <IsLinked key={sig.id} s={sig} />
              ))}
            </div>
            <LinkButton onClick={() => open({ type: 'fact', history: h, feed, date: day, metric: k })}>
              Inspect source row
            </LinkButton>
          </Card>
        </div>
      </Board>
      <TableTile
        id={'metrics-' + feed}
        title="Metric comparison"
        description="Select a measure to inspect its underlying observations."
        tools={
          <Segments
            name="Period comparison"
            values={['Weekday median', 'Previous day'] as const}
            value={comparison}
            onPick={setComparison}
          />
        }
        source={
          definition[feed] +
          ' ' +
          comparison +
          '. One scope. Rate changes in percentage points, not relative percentages.'
        }
        items={choices.map((v) => compare(h, day, v, comparison === 'Previous day'))}
        columns={cols}
        keyOf={(c) => c.k}
        first="label"
        initialAsc
        defaultLimit={14}
        row={(c) => ({
          metric: metrics[c.k].label,
          market: s.market,
          product: s.product,
          theme: s.theme,
          unit: metrics[c.k].unit,
          report_date: day,
          comparison,
          ...c,
        })}
        onRow={(c) => open({ type: 'fact', history: h, feed, date: day, metric: c.k })}
      />
      <TableTile
        id={'records-' + feed}
        title="Source history"
        description={sourceName[feed] + ' · ' + s.theme + ' · EUR at fictional constant FX.'}
        items={rawRows}
        columns={rawCols}
        source={definition[feed]}
        first="report_date"
        keyOf={(r) => r.id}
        row={(r) => derived(r, h)}
        onRow={(r) => open({ type: 'fact', history: h, feed, date: r.report_date, metric: k })}
      />
    </>
  )
}
export function Channels() {
  const { filters, setFilters, histories } = useHub()
  const [local, setChannel] = useState<Channel>(
    filters.product === 'Gaming' || !histories.some((h) => h.scope.product === 'Sports')
      ? 'Gaming'
      : 'Sports',
  )
  const [chosen, setChosen] = useState<Case>('A'),
    [os, setOs] = useState<'iOS' | 'Android'>('iOS')
  const fixed = filters.role !== 'All' && filters.role !== 'Measurement'
  const current = fixed ? (filters.role as Channel) : local
  const hs = histories.filter((h) => roleFits(h.scope, current))
  const h = hs.find((v) => v.scope.id === chosen) ?? hs[0]
  function select(r: Channel) {
    setChannel(r)
    if (filters.role !== 'All') setFilters({ role: r })
  }
  return (
    <>
      <PageTitle title="Channels" subtitle="One owner, scope and source definition at a time." />
      <Tabs
        name="Channels"
        values={channelList}
        value={current}
        onPick={select}
        render={(r) => <Person role={r} full />}
      />
      {!h ? (
        <ClearScope />
      ) : (
        <>
          <div className="toolbar">
            <Pick label="Channel scope" value={h.scope.id} options={scopeOptions(hs)} onPick={setChosen} />
            {current === 'ASO' && (
              <Segments
                values={['iOS', 'Android'] as const}
                value={os}
                name="Operating system"
                onPick={setOs}
              />
            )}
            <span className="subtle">
              {formatDay(filters.day, false, true)} · {zones[h.scope.market]}
            </span>
          </div>
          <ChannelStats key={current + os + h.scope.id} h={h} role={current} os={os} />
        </>
      )}
    </>
  )
}

function matrixInfo(h: History, role: Channel, day: string, signals: Signal[]) {
  const f = feedFor[role],
    r = h.days[day][f],
    fit = roleFits(h.scope, role)
  const k = primary[role],
    m = compare(h, day, k)
  const linked = signals.filter((v) => v.scope.id === h.scope.id && v.evidence_ids.includes(r.id))
  const issue =
    reasonFor(r) ?? linked.find((v) => v.queue === 'Integrity' && v.needs.includes(f))?.blockedBy[0]
  const kind: Tone = !fit
    ? 'slate'
    : issue
      ? 'red'
      : !m.valid || linked.some((v) => v.queue === 'Watch')
        ? 'amber'
        : linked.some((v) => v.queue === 'Review')
          ? 'teal'
          : 'blue'
  const status = !fit
    ? 'Outside scope'
    : issue
      ? 'Hold'
      : !m.valid
        ? 'Insufficient'
        : kind === 'teal'
          ? 'Review'
          : linked.length
            ? 'Context only'
            : 'Stable'
  return { r, k, m, linked, fit, kind, status, issue, role, h }
}
function MatchCell({ info }: { info: ReturnType<typeof matrixInfo> }) {
  const { open, filters } = useHub()
  const { r, k, m, fit, kind, status, issue, role, h, linked } = info
  if (!fit) return <span className="subtle">Not comparable</span>
  return (
    <button
      className={'mx-cell ' + kind}
      data-testid={'matrix-' + h.scope.id + '-' + role}
      title={issue ?? metrics[k].meaning}
      onClick={() => open({ type: 'fact', history: h, feed: r.feed, date: filters.day, metric: k })}
    >
      <span>
        {display(k, m.now)} <strong>{movement(m)}</strong>
      </span>
      <small>
        {status} · {r.hours}h · QA {r.qa}
      </small>
      {linked.length > 0 && (
        <small>
          {linked.map((s) => s.rule).join(' + ')} · {sourceName[r.feed]}
        </small>
      )}
    </button>
  )
}
function ComparePair({ hs }: { hs: History[] }) {
  const { filters, signals } = useHub(),
    day = filters.day
  const [left, setLeft] = useState(hs[0].scope.id),
    [right, setRight] = useState(hs[0].scope.id)
  const [one, setOne] = useState<Channel>('PPC'),
    [two, setTwo] = useState<Channel>('ASO')
  const a = matrixInfo(hs.find((h) => h.scope.id === left) ?? hs[0], one, day, signals)
  const b = matrixInfo(hs.find((h) => h.scope.id === right) ?? hs[0], two, day, signals)
  const ok =
    a.fit &&
    b.fit &&
    !a.issue &&
    !b.issue &&
    a.m.valid &&
    b.m.valid &&
    sameCut(a.r, b.r) &&
    a.r.lineage !== b.r.lineage
  return (
    <Card className="pad flow">
      <h2>Compare two roles</h2>
      <div className="compare-pair">
        {[a, b].map(({ h, role, r, m, k, fit }, i) => (
          <div className="flow" key={i}>
            <div className="flexwrap">
              <Pick
                label={'Role ' + (i + 1)}
                options={channelList}
                value={role}
                onPick={i ? setTwo : setOne}
              />
              <Pick
                label={'Scope ' + (i + 1)}
                options={scopeOptions(hs)}
                value={h.scope.id}
                onPick={i ? setRight : setLeft}
              />
            </div>
            {fit && (
              <div className="split">
                <div>
                  <strong>
                    {metrics[k].label} · {display(k, m.now)}
                  </strong>
                  <p className="subtle">
                    {signed(m.relative)} relative · {r.hours}h old
                  </p>
                </div>
                <Spark points={trend(h, day, k, 14)} color={i ? 'blue' : 'teal'} label={metrics[k].label} />
              </div>
            )}
          </div>
        ))}
      </div>
      {ok ? (
        <Note kind="teal">
          <b>Aligned scope, directional comparison only.</b> The two changes are relative to each source’s own
          baseline. Different units cannot be added or treated as proof of causation.
        </Note>
      ) : (
        <Note kind="amber">
          <b>Not directly comparable.</b>{' '}
          {a.issue ||
            b.issue ||
            (!a.fit || !b.fit
              ? 'One owner does not cover this product.'
              : a.r.lineage === b.r.lineage
                ? 'The same source is not independent.'
                : 'Use the same market, product, theme and complete day with adequate samples.')}
        </Note>
      )}
    </Card>
  )
}
export function Matrix() {
  const { histories, filters, signals } = useHub()
  const day = filters.day
  const items = histories.map((h) => ({ h, cells: channelList.map((r) => matrixInfo(h, r, day, signals)) }))
  const columns: Column<(typeof items)[number]>[] = [
    {
      key: 'market',
      label: 'Market / theme',
      get: (v) => v.h.scope.market + v.h.scope.theme,
      render: ({ h }) => (
        <div className="sig-cell">
          <Where scope={h.scope} />
          <small>{h.scope.theme}</small>
        </div>
      ),
    },
    ...channelList.map(
      (r, i): Column<(typeof items)[number]> => ({
        key: r,
        label: r + ' · ' + (i < 2 ? 'CTR' : i === 2 ? 'Index' : 'iOS visitors'),
        get: (v) => (v.cells[i].fit ? v.cells[i].m.relative : null),
        render: (v) => <MatchCell info={v.cells[i]} />,
      }),
    ),
  ]
  return (
    <>
      <PageTitle
        title="Cross-channel Matrix"
        subtitle="Compare context, not attributed totals. Open a cell for its timeline and original record."
      />
      {!histories.length ? (
        <ClearScope />
      ) : (
        <>
          <div className="matrix-legend">
            <Tag kind="teal">Review</Tag>
            <Tag kind="red">Hold</Tag>
            <Tag kind="amber">Insufficient</Tag>
            <Tag kind="blue">Stable</Tag>
            <Tag>Not comparable</Tag>
          </div>
          <TableTile
            id="matrix"
            title="Shared evidence"
            description="Role filters narrow the themes; all four observer columns remain for context. Deltas use each source’s weekday reference."
            source="Direction only. Each cell retains its own operating system, channel grain, age and QA. CTR uses pp; changes in counts and indices use relative percentages."
            items={items}
            columns={columns}
            first="market"
            initialAsc
            defaultLimit={12}
            keyOf={(v) => v.h.scope.id}
            row={({ h, cells }) => ({
              market: h.scope.market,
              theme: h.scope.theme,
              product: h.scope.product,
              date: day,
              ...Object.fromEntries(
                cells.map((c) => [
                  c.role,
                  c.fit
                    ? {
                        value: c.m.now,
                        relative: c.m.relative,
                        points: c.m.points,
                        status: c.status,
                        age: c.r.hours,
                        source: c.r.id,
                        qa: c.r.qa,
                        signals: c.linked.map((s) => s.rule),
                      }
                    : null,
                ]),
              ),
            })}
          />
          <ComparePair hs={histories} />
        </>
      )}
    </>
  )
}
export function Market() {
  const { histories, filters, open, signals } = useHub()
  const [estimates, setEstimates] = useState(true)
  const [cal, setCal] = useState('All')
  const day = filters.day
  const events = histories
    .map((h) => ({ h, r: h.days[day].calendar }))
    .filter(({ r }) => cal === 'All' || r.state === cal)
    .sort((a, b) => (a.r.start_utc ?? 'z').localeCompare(b.r.start_utc ?? 'z'))
  const items = histories.map((h) => ({ h, r: h.days[day].estimate, obs: h.days[day].observation }))
  const columns: Column<(typeof items)[number]>[] = [
    {
      key: 'name',
      label: 'Fictional actor',
      get: (v) => v.r.competitor,
      render: ({ h, r }) => (
        <div className="sig-cell">
          <b>
            {r.competitor} · {r.os}
          </b>
          <Where scope={h.scope} />
        </div>
      ),
    },
    {
      key: 'range',
      label: 'Estimated range',
      get: (v) => v.r.low,
      render: ({ r }) => (
        <span className="metric-title" title={r.method}>
          {number(r.low)}–{number(r.high)}
          <Hint text="Modeled interval only. No verified competitor install counts." />
        </span>
      ),
    },
    { key: 'rank', label: 'Panel rank', get: (v) => v.r.rank, right: true },
    {
      key: 'mid',
      label: 'Midpoint Δ',
      get: (v) => compare(v.h, day, 'midpoint').relative,
      render: (v) => (reasonFor(v.r) ? 'Held' : movement(compare(v.h, day, 'midpoint'))),
      right: true,
    },
    { key: 'health', label: 'Age / QA', get: (v) => v.r.hours, render: (v) => <Quality r={v.r} /> },
    {
      key: 'obs',
      label: 'Observed index',
      get: (v) => v.obs.observed_index,
      render: (v) => (
        <button
          className="textlink"
          onClick={(e) => {
            e.stopPropagation()
            open({ type: 'fact', history: v.h, date: day, feed: 'observation' })
          }}
        >
          {number(v.obs.observed_index)} <ExternalLink size={13} />
        </button>
      ),
    },
  ]
  return (
    <>
      <PageTitle
        title="Market & Context"
        subtitle={
          'Fictional observations as of ' +
          formatDay(day, false, true) +
          '. Event times use each market’s local zone.'
        }
      />
      {!histories.length ? (
        <ClearScope />
      ) : (
        <>
          <div className="toolbar">
            <Pick
              label="Calendar state"
              options={[
                { value: 'All', label: 'All event states' },
                'Confirmed',
                'TBD',
                'Planned',
                'Cancelled',
              ]}
              value={cal}
              onPick={setCal}
            />
            <label className="check">
              <input
                type="checkbox"
                checked={estimates}
                onChange={(e) => setEstimates(e.currentTarget.checked)}
              />
              Show estimates separately
            </label>
          </div>
          <div className="context-layout">
            <Card className="events pad">
              <h2>Event timeline</h2>
              {!events.length ? (
                <Empty
                  title="No events in this state"
                  body="Select a different state to inspect the other event records."
                />
              ) : (
                events.map(({ h, r }) => (
                  <button
                    key={r.id}
                    className="event-row"
                    data-testid={'event-' + h.scope.id}
                    onClick={() => open({ type: 'fact', history: h, feed: 'calendar', date: day })}
                  >
                    <span className="event-dot" />
                    <div>
                      <b>{r.label}</b>
                      <Where scope={h.scope} />
                      <small>
                        {r.local_start ?? 'Local time not confirmed'} · {r.timezone}
                      </small>
                      {r.start_utc && <small>{r.start_utc.slice(0, 16).replace('T', ' ')} UTC</small>}
                    </div>
                    <Tag
                      kind={
                        r.state === 'Confirmed'
                          ? 'teal'
                          : r.state === 'TBD' || r.state === 'Planned'
                            ? 'amber'
                            : 'slate'
                      }
                    >
                      {r.state}
                    </Tag>
                    <ChevronRight size={16} />
                  </button>
                ))
              )}
            </Card>
            <div className="flow">
              <Card className="pad flow">
                <h2>Context notes</h2>
                <p>
                  Only a confirmed kickoff can support an event-linked review. Unknown and cancelled events do
                  not imply urgency.
                </p>
                <Note>
                  Observations describe visible activity. They are not competitor budgets, installs or
                  evidence of success.
                </Note>
                {histories
                  .filter((h) =>
                    signals.some(
                      (s) => s.scope.id === h.scope.id && ['R01', 'R04', 'R02', 'R06'].includes(s.rule),
                    ),
                  )
                  .map((h) => (
                    <div className="market-note" key={h.scope.id}>
                      <Where scope={h.scope} />
                      <p>{h.days[day].observation.summary}</p>
                      <LinkButton
                        onClick={() => open({ type: 'fact', history: h, date: day, feed: 'observation' })}
                      >
                        View observation
                      </LinkButton>
                    </div>
                  ))}
              </Card>
            </div>
          </div>
          {estimates && (
            <TableTile
              id="estimates"
              title="Estimated category movement"
              description="Fictional panel · modeled iOS download range, not actual installs. The visibility survey is independent."
              items={items}
              first="mid"
              defaultLimit={10}
              columns={columns}
              source={definition.estimate}
              keyOf={(v) => v.r.id}
              onRow={(v) => open({ type: 'fact', history: v.h, date: day, feed: 'estimate' })}
              row={(v) => ({
                ...v.r,
                observed_index: v.obs.observed_index,
                observation_id: v.obs.id,
                midpoint_relative: reasonFor(v.r) ? null : compare(v.h, day, 'midpoint').relative,
              })}
            />
          )}
        </>
      )}
    </>
  )
}
