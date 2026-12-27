import {
  Btn,
  ClearScope,
  Empty,
  Flag,
  Hint,
  LinkButton,
  Note,
  PageTitle,
  Person,
  Pick,
  Quality,
  Segments,
  Tabs,
  Tag,
  Where,
  type Column,
} from '@/components/Common'
import { metricSeries, Plot, Spark } from '@/components/Plots'
import { Board, TableTile, Tile, type Presentation } from '@/components/Tiles'
import { KindTag, StanceTag, stanceTone } from '@/components/Story'
import { Card } from '@/components/ui/card'
import { download, useHub } from '@/state/hub'
import {
  code,
  definition,
  formatDay,
  number,
  ownerName,
  readTime,
  reasonFor,
  shift,
  signed,
  sourceName,
  zones,
} from '@shared/domain'
import { order, type Signal } from '@shared/engine'
import {
  compare,
  display,
  keys,
  metrics,
  sameCut,
  trend,
  type Comparison,
  type Metric,
} from '@shared/metrics'
import { type Case, type Fact, type Feed, type History, type Role, type Scope } from '@shared/schema'
import { metricLabel, plainWords, themeLabel, type EvidenceTile } from '@shared/story'
import { csv, derived, type Row } from '@shared/tables'
import { ArrowRight, CalendarClock, ChevronRight, Download, ExternalLink } from 'lucide-react'
import { useState } from 'react'

type Channel = Exclude<Role, 'Measurement'>
const channelList: Channel[] = ['Sports', 'Gaming', 'PPC', 'ASO']
const feedFor: Record<Channel, Feed> = { Sports: 'social', Gaming: 'social', PPC: 'ppc', ASO: 'app' }
const primary: Record<Channel, Metric> = { Sports: 'ctr', Gaming: 'ctr', PPC: 'interest', ASO: 'visitors' }
const own: Record<Channel, Metric[]> = {
  Sports: ['exposure', 'frequency', 'ctr', 'clicks'],
  Gaming: ['exposure', 'frequency', 'ctr', 'clicks'],
  PPC: ['interest', 'paidImps', 'paidCTR', 'share'],
  ASO: ['visitors', 'conversion', 'downloads', 'androidVisitors'],
}
function roleFits(s: Scope, r: Channel) {
  return r === 'ASO' || r === 'PPC' || s.product === r
}
const scopeName = (h: History, day: string) =>
  h.scope.market + ' · ' + h.scope.product + ' · ' + themeLabel(h.scope, h.days[day])
const scopeOptions = (hs: History[], day: string) =>
  hs.map((h) => ({ value: h.scope.id, label: scopeName(h, day) }))
const change = (c: Comparison) =>
  c.now === null || c.ref === null
    ? ''
    : c.points !== null
      ? Math.abs(c.points) < 0.05
        ? 'no change'
        : signed(c.points, ' points', 2)
      : c.relative === null
        ? ''
        : Math.abs(c.relative) < 0.05
          ? 'no change'
          : signed(c.relative)
function Linked({ s }: { s: Signal }) {
  const { inspect, storyOf } = useHub()
  return (
    <button className="related" data-testid={'channel-signal-' + s.scope.id} onClick={() => inspect(s)}>
      <KindTag signal={s} />
      <b>{storyOf(s).headline}</b>
      <ChevronRight size={17} />
    </button>
  )
}
// What a role's own source adds to the current stories, and what other roles are waiting on.
function RoleBrief({ role }: { role: Channel }) {
  const { signals, storyOf, inspect } = useHub()
  const sorted = [...signals].sort(order)
  const gives = sorted.flatMap((s) =>
    storyOf(s)
      .tiles.filter((t) => t.owner === role && t.kind !== 'Calendar')
      .slice(0, 2)
      .map((t) => ({ s, t })),
  )
  const asks = sorted.flatMap((s) => {
    const part = storyOf(s).parts.find((p) => p.role === role)
    return part ? [{ s, part }] : []
  })
  return (
    <div className="role-brief" data-testid="role-brief">
      <Card className="pad flow">
        <h2>What this role contributes</h2>
        <p className="subtle">
          {ownerName[role]} data used as evidence in today’s signals, and how it bears on each one.
        </p>
        {gives.length ? (
          <ul className="brief-list">
            {gives.map(({ s, t }) => (
              <li key={s.id + t.id}>
                <button onClick={() => inspect(s)} data-testid={'gives-' + s.scope.id + '-' + t.id}>
                  <span className="brief-line">
                    <b>
                      {t.brief}: {t.ref !== null ? t.ref + ' → ' : ''}
                      {t.now}
                      {t.deltaShort ? ' (' + t.deltaShort + ')' : ''}
                    </b>
                    <StanceTag tile={t} />
                  </span>
                  <span className="subtle">
                    {s.scope.market} · {s.scope.product} · {storyOf(s).headline}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p>No current signal uses this role’s data in the selected scope.</p>
        )}
      </Card>
      <Card className="pad flow">
        <h2>What others need from you</h2>
        <p className="subtle">Checks for {ownerName[role]} on signals in view, with the lead named.</p>
        {asks.length ? (
          <ul className="brief-list">
            {asks.map(({ s, part }) => (
              <li key={s.id}>
                <button onClick={() => inspect(s)} data-testid={'asks-' + s.scope.id}>
                  <span className="brief-line">
                    <b>{part.check}</b>
                    <span className={'part-kind' + (part.lead ? ' lead' : '')}>
                      {part.lead ? 'You lead' : 'You support ' + ownerName[s.lead]}
                    </span>
                  </span>
                  <span className="subtle">
                    {s.scope.market} · {s.scope.product} · {storyOf(s).headline}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p>No check is waiting on this role in the selected scope.</p>
        )}
      </Card>
    </div>
  )
}
function OwnMetrics({ h, role, feed }: { h: History; role: Channel; feed: Feed }) {
  const { filters, open } = useHub()
  const day = filters.day
  const list =
    feed === 'android' ? (['androidVisitors', 'androidDownloads', 'androidCVR'] as Metric[]) : own[role]
  return (
    <div className="own-metrics" data-testid="own-metrics">
      {list.map((k) => {
        const c = compare(h, day, k)
        const row = h.days[day][metrics[k].feed]
        const bad = reasonFor(row)
        return (
          <button
            key={k}
            className="own-metric"
            data-testid={'own-' + k}
            onClick={() => open({ type: 'fact', history: h, feed: metrics[k].feed, date: day, metric: k })}
          >
            <span className="own-name">{metricLabel(k, h.days[day])}</span>
            <strong>{bad ? 'Not available' : display(k, c.now)}</strong>
            <span className="own-ref">
              {bad
                ? bad + '. Unknown, not zero.'
                : 'Reference ' + display(k, c.ref) + (change(c) ? ' · ' + change(c) : '')}
            </span>
            <Spark label={metrics[k].label + ', last 14 days'} points={trend(h, day, k, 14)} color="blue" />
            {!bad && !c.valid && <span className="own-flag">Sample too small to read</span>}
          </button>
        )
      })}
    </div>
  )
}
function ChannelStats({ h, role, os }: { h: History; role: Channel; os: 'iOS' | 'Android' }) {
  const { filters, open, signals } = useHub()
  const day = filters.day
  const feed = role === 'ASO' && os === 'Android' ? 'android' : feedFor[role]
  const b = h.days[day],
    s = h.scope,
    row = b[feed]
  const theme = themeLabel(s, b)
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
          {metricLabel(c.k, b)}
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
      label: 'Relative change',
      get: (c) => c.relative,
      right: true,
      render: (c) => signed(c.relative),
    },
    {
      key: 'points',
      label: 'Percentage points',
      get: (c) => c.points,
      right: true,
      render: (c) => (c.points == null ? 'N/A' : signed(c.points, '', 2)),
    },
    {
      key: 'trend',
      label: '14 days',
      get: (c) => c.relative,
      render: (c) => <Spark label={metrics[c.k].label} points={trend(h, day, c.k, 14)} />,
    },
    {
      key: 'base',
      label: 'Comparable days',
      get: (c) => c.sample,
      render: (c) =>
        c.valid ? (
          <Tag kind="teal">
            {c.sample} reference {c.sample === 1 ? 'day' : 'days'}
          </Tag>
        ) : (
          <Tag kind="amber">Too few</Tag>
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
      <div className="section-heading">
        <h2>
          Own metrics · {s.market} {s.product} · {theme}
        </h2>
        <span className="subtle">
          Report {formatDay(day, false, true)} against the median of the last four matching weekdays
        </span>
      </div>
      <OwnMetrics h={h} role={role} feed={feed} />
      <div className="channel-context">
        <div className="flow">
          <div className="split">
            <Where scope={s} />
            <Quality r={row} />
          </div>
          <p>{plainWords(row.definition)}</p>
          {warn ? (
            <Note kind="red">{warn}. Current gaps are not zeros.</Note>
          ) : !enough ? (
            <Note kind="amber">
              Too little volume or too few matching dates. Treat changes as descriptive only.
            </Note>
          ) : !linked.length ? (
            <Note kind="teal">Stable. No signal in this scope today.</Note>
          ) : null}
        </div>
        <div>
          {linked.map((sig) => (
            <Linked key={sig.id} s={sig} />
          ))}
          <LinkButton onClick={() => open({ type: 'fact', history: h, feed, date: day, metric: k })}>
            Inspect source row
          </LinkButton>
        </div>
      </div>
      <details className="optional" data-testid="channel-details">
        <summary>
          <ChevronRight size={15} />
          Details: trend chart, all metrics and source history
          <small>Charts and tables for this scope and source.</small>
        </summary>
        <Board>
          <Tile
            id={'trend-' + role + '-' + os + '-' + k}
            title="Channel trend"
            span={60}
            defaultType="Line"
            fields={choices.map((v) => ({ value: v, label: metrics[v].label }))}
            field={k}
            source={
              plainWords(row.definition) +
              ' ' +
              s.brand +
              ' · ' +
              theme +
              ' (' +
              s.theme +
              ') · ' +
              row.source_id
            }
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
                      <span>{change(comp) || 'N/A'}</span>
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
                  <p className="subtle">
                    {metrics[field].meaning} Dashed line: reference {display(field, comp.ref)}.
                  </p>
                </div>
              )
            }}
          </Tile>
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
            plainWords(definition[feed]) +
            ' ' +
            comparison +
            '. One scope. Rate changes are in percentage points, not relative percentages.'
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
          description={sourceName[feed] + ' · ' + theme + ' · EUR at fictional constant FX.'}
          items={rawRows}
          columns={rawCols}
          source={plainWords(definition[feed])}
          first="report_date"
          keyOf={(r) => r.id}
          row={(r) => derived(r, h)}
          onRow={(r) => open({ type: 'fact', history: h, feed, date: r.report_date, metric: k })}
        />
      </details>
    </>
  )
}
function ChannelBoards() {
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
          <RoleBrief role={current} />
          <div className="toolbar">
            <Pick
              label="Channel scope"
              value={h.scope.id}
              options={scopeOptions(hs, filters.day)}
              onPick={setChosen}
            />
            {current === 'ASO' && (
              <Segments
                values={['iOS', 'Android'] as const}
                value={os}
                name="Operating system"
                onPick={setOs}
              />
            )}
            <span className="subtle">Times use {zones[h.scope.market]}</span>
          </div>
          <ChannelStats key={current + os + h.scope.id} h={h} role={current} os={os} />
        </>
      )}
    </>
  )
}

// Compare metrics (advanced). Each cell shows the evidence that explains that scope's signal,
// or a chosen metric as context. A cell is never labelled as support unless the signal uses it that way.
type Col = { id: string; name: string; feeds: Feed[]; fallback: Metric | null }
const cols: Col[] = [
  { id: 'social', name: 'Paid Social', feeds: ['social'], fallback: 'ctr' },
  { id: 'ppc', name: 'Paid Search', feeds: ['ppc'], fallback: 'interest' },
  { id: 'app', name: 'App stores', feeds: ['app', 'android'], fallback: 'visitors' },
  { id: 'bi', name: 'Business reporting', feeds: ['bi'], fallback: 'canonical' },
  { id: 'context', name: 'Market context', feeds: ['calendar', 'estimate', 'observation'], fallback: null },
]
type Cell = {
  key: string
  feed: Feed
  metric?: Metric
  label: string
  value: string
  delta: string
  tag: string
  tone: ReturnType<typeof stanceTone>
  tile?: EvidenceTile
  relative: number | null
}
function cellsFor(h: History, col: Col, day: string, tiles: EvidenceTile[], pickd: string): Cell[] {
  const b = h.days[day]
  const plain = (k: Metric): Cell => {
    const c = compare(h, day, k)
    const row = b[metrics[k].feed]
    const used = tiles.find((t) => t.metric === k)
    const bad = reasonFor(row)
    return {
      key: k,
      feed: metrics[k].feed,
      metric: k,
      label: metricLabel(k, b),
      value: bad ? 'Not available' : (c.ref !== null ? display(k, c.ref) + ' → ' : '') + display(k, c.now),
      delta: bad ? '' : change(c),
      tag: bad ? 'Not usable' : used ? used.tag : !c.valid ? 'Sample too small' : 'Context only',
      tone: bad ? 'red' : used ? stanceTone(used) : !c.valid ? 'amber' : 'blue',
      tile: used,
      relative: c.relative,
    }
  }
  if (pickd !== 'auto') return [plain(pickd as Metric)]
  const mine = tiles.filter((t) => col.feeds.includes(t.feed)).slice(0, 2)
  if (mine.length)
    return mine.map((t) => ({
      key: t.id,
      feed: t.feed,
      metric: t.metric,
      label: t.brief,
      value: (t.ref !== null ? t.ref + ' → ' : '') + t.now,
      delta: t.deltaShort,
      tag: t.tag,
      tone: stanceTone(t),
      tile: t,
      relative: t.metric ? compare(h, day, t.metric).relative : null,
    }))
  if (col.fallback) return [plain(col.fallback)]
  const cal = b.calendar
  return [
    {
      key: 'calendar',
      feed: 'calendar',
      label: cal.label,
      value: cal.state + (cal.local_start && cal.state === 'Confirmed' ? ' · ' + cal.local_start : ''),
      delta: '',
      tag: 'Context only',
      tone: 'blue',
      relative: null,
    },
  ]
}
function ComparePair({ hs }: { hs: History[] }) {
  const { filters } = useHub(),
    day = filters.day
  const [left, setLeft] = useState(hs[0].scope.id),
    [right, setRight] = useState(hs[0].scope.id)
  const [one, setOne] = useState<Channel>('PPC'),
    [two, setTwo] = useState<Channel>('ASO')
  const info = (h: History, role: Channel) => {
    const r = h.days[day][feedFor[role]],
      k = primary[role]
    return { h, role, r, k, m: compare(h, day, k), fit: roleFits(h.scope, role), issue: reasonFor(r) }
  }
  const a = info(hs.find((h) => h.scope.id === left) ?? hs[0], one)
  const b = info(hs.find((h) => h.scope.id === right) ?? hs[0], two)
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
      <h2>Compare two roles directly</h2>
      <div className="compare-pair">
        {[a, b].map(({ h, role, r, m, k, fit }, i) => (
          <div className="flow" key={i}>
            <div className="flexwrap">
              <Pick
                label={'Role ' + (i + 1)}
                options={channelList.map((c) => ({ value: c, label: ownerName[c] }))}
                value={role}
                onPick={i ? setTwo : setOne}
              />
              <Pick
                label={'Scope ' + (i + 1)}
                options={scopeOptions(hs, day)}
                value={h.scope.id}
                onPick={i ? setRight : setLeft}
              />
            </div>
            {fit && (
              <div className="split">
                <div>
                  <strong>
                    {metricLabel(k, h.days[day])} · {display(k, m.now)}
                  </strong>
                  <p className="subtle">
                    {change(m) || 'N/A'} against its own reference · {r.hours}h old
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
          <b>Same scope, directional comparison only.</b> Each change is relative to that source’s own
          baseline. Different units cannot be added or treated as proof of cause.
        </Note>
      ) : (
        <Note kind="amber">
          <b>Not directly comparable.</b>{' '}
          {a.issue ||
            b.issue ||
            (!a.fit || !b.fit
              ? 'One role does not cover this product.'
              : a.r.lineage === b.r.lineage
                ? 'The same source is not independent of itself.'
                : 'Use the same market, product, theme and complete day with adequate samples.')}
        </Note>
      )}
    </Card>
  )
}
export function Matrix() {
  const { histories, filters, signals, storyOf, open, inspect } = useHub()
  const day = filters.day
  const [picks, setPicks] = useState<Record<string, string>>({})
  const sorted = [...signals].sort(order)
  const rows = histories.map((h) => {
    const s = sorted.find((v) => v.scope.id === h.scope.id)
    const tiles = s ? storyOf(s).tiles : []
    return { h, s, cells: cols.map((c) => cellsFor(h, c, day, tiles, picks[c.id] ?? 'auto')) }
  })
  rows.sort((a, b) => (a.s ? (b.s ? order(a.s, b.s) : -1) : b.s ? 1 : 0))
  const options = (c: Col) => [
    { value: 'auto', label: 'Evidence for each signal' },
    ...keys
      .filter((k) => c.feeds.includes(metrics[k].feed) && k !== 'age' && k !== 'gap' && k !== 'cpqe')
      .map((k) => ({ value: k as string, label: metrics[k].label })),
  ]
  const out = () =>
    rows.flatMap(({ h, s, cells }) =>
      cells.flatMap((list, i) =>
        list.map((c) => ({
          market: h.scope.market,
          product: h.scope.product,
          theme: themeLabel(h.scope, h.days[day]),
          theme_key: h.scope.theme,
          report_date: day,
          source_group: cols[i].name,
          metric: c.label,
          values: c.value,
          change: c.delta,
          classification: c.tag,
          signal: s ? storyOf(s).headline : '',
          rule: s?.rule ?? '',
        })),
      ),
    )
  return (
    <>
      <p className="lede">
        One row per market, product and theme. Each cell shows the metric that explains that row’s signal, or
        one you choose. Stable metrics are context, not support. Units differ by column and are never added.
      </p>
      <div className="toolbar matrix-tools">
        {cols.slice(0, 4).map((c) => (
          <Pick
            key={c.id}
            label={c.name + ' metric'}
            showLabel
            options={options(c).map((o) => ({
              ...o,
              label: o.value === 'auto' ? 'Signal evidence' : o.label,
            }))}
            value={picks[c.id] ?? 'auto'}
            onPick={(v) => setPicks({ ...picks, [c.id]: v })}
            id={'matrix-metric-' + c.id}
          />
        ))}
        {Object.values(picks).some((v) => v !== 'auto') && (
          <LinkButton end={false} id="matrix-auto" onClick={() => setPicks({})}>
            Back to signal evidence
          </LinkButton>
        )}
        <Btn
          icon={Download}
          id="export-matrix"
          onClick={() => download('synthetic-compare-metrics-' + day + '.csv', csv(out()))}
        >
          Export CSV
        </Btn>
      </div>
      <div className="matrix-legend" aria-label="Legend">
        <span className="stance teal">Supports the pattern</span>
        <span className="stance amber">Contrast or counter-evidence</span>
        <span className="stance blue">Context only</span>
        <span className="stance red">Late or not usable</span>
        <span className="stance slate">Kept separate</span>
      </div>
      <div
        className="table-wrap matrix-wrap"
        tabIndex={0}
        role="region"
        aria-label="Compare metrics by scope"
      >
        <table className="matrix" data-testid="matrix">
          <thead>
            <tr>
              <th className="sticky-left">Market and theme</th>
              {cols.map((c) => (
                <th key={c.id}>{c.name}</th>
              ))}
              <th className="sticky-right">Signal</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ h, s, cells }) => (
              <tr key={h.scope.id} data-testid={'matrix-row-' + h.scope.id}>
                <th scope="row" className="sticky-left">
                  <span className="mx-scope">
                    <Flag market={h.scope.market} />
                    <span>
                      <b>
                        {code[h.scope.market]} · {h.scope.product}
                      </b>
                      <small>{themeLabel(h.scope, h.days[day])}</small>
                    </span>
                  </span>
                </th>
                {cells.map((list, i) => (
                  <td key={cols[i].id}>
                    {list.map((c) => (
                      <button
                        key={c.key}
                        className={'mx-cell ' + c.tone}
                        data-testid={'matrix-' + h.scope.id + '-' + cols[i].id + '-' + c.key}
                        title={c.tile?.note || undefined}
                        onClick={() =>
                          open({ type: 'fact', history: h, feed: c.feed, date: day, metric: c.metric })
                        }
                      >
                        <small>{c.label}</small>
                        <span>
                          {c.value} {c.delta && <strong>{c.delta}</strong>}
                        </span>
                        <em className={'stance ' + c.tone}>{c.tag}</em>
                      </button>
                    ))}
                  </td>
                ))}
                <td className="sticky-right">
                  {s ? (
                    <button
                      className="mx-open"
                      data-testid={'matrix-open-' + h.scope.id}
                      onClick={() => inspect(s)}
                      title={storyOf(s).headline}
                    >
                      <KindTag signal={s} />
                      <span>
                        Open story <ArrowRight size={13} />
                      </span>
                    </button>
                  ) : (
                    <span className="subtle">No signal</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="subtle">
        Changes compare each source with the median of its last four matching weekdays for report day{' '}
        {formatDay(day, false, true)}. Rates move in percentage points. Estimates are modeled ranges.
      </p>
      <ComparePair hs={histories} />
    </>
  )
}
function MarketContext() {
  const { histories, filters, open, signals, inspect, storyOf, cfg } = useHub()
  const [all, setAll] = useState(false)
  const [stable, setStable] = useState(false)
  const day = filters.day
  const list = histories
    .map((h) => {
      const r = h.days[day].calendar
      const at = r.start_utc ? Date.parse(r.start_utc) : null
      return {
        h,
        r,
        at,
        upcoming: r.state === 'Confirmed' && at !== null && at > readTime(day, h.scope.market, cfg.clock),
        // A signal that uses the calendar as evidence comes first. Otherwise any signal in the same scope
        // is named as such, so this page and Today describe the same event the same way.
        s: signals.find((v) => v.scope.id === h.scope.id && v.needs.includes('calendar')),
        near: signals.find((v) => v.scope.id === h.scope.id),
      }
    })
    .sort((a, b) => (a.r.start_utc ?? 'z').localeCompare(b.r.start_utc ?? 'z'))
  const upcoming = list.filter((e) => e.upcoming)
  const events = all ? list : upcoming
  const estimates = histories
    .map((h) => {
      const r = h.days[day].estimate
      const c = compare(h, day, 'midpoint')
      const lows = c.dates.map((d) => h.days[d].estimate.low).filter((v): v is number => v !== null)
      const highs = c.dates.map((d) => h.days[d].estimate.high).filter((v): v is number => v !== null)
      const mid = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
      const bad = reasonFor(r)
      return {
        h,
        r,
        c,
        bad,
        before: lows.length && highs.length ? number(mid(lows)) + '–' + number(mid(highs)) : 'N/A',
        move: bad || c.relative === null ? null : c.relative,
        own: compare(h, day, 'visitors'),
        obs: h.days[day].observation,
        s: signals.find((v) => v.scope.id === h.scope.id && v.needs.includes('estimate')),
      }
    })
    .sort((a, b) => Math.abs(b.move ?? 0) - Math.abs(a.move ?? 0) || (a.bad ? -1 : 1))
  const moved = estimates.filter((e) => e.bad || e.s || Math.abs(e.move ?? 0) >= 10)
  const shown = stable ? estimates : moved
  return (
    <>
      <div className="context-layout v2">
        <Card className="events pad" data-testid="events">
          <div className="split">
            <h2>Upcoming confirmed events</h2>
            <label className="check">
              <input
                type="checkbox"
                data-testid="events-all"
                checked={all}
                onChange={(e) => setAll(e.currentTarget.checked)}
              />
              Show all ({list.length})
            </label>
          </div>
          <p className="subtle">
            Local time in each market. Only a confirmed start time supports an event-linked review.
          </p>
          {!events.length ? (
            <Empty
              icon={CalendarClock}
              title="No confirmed upcoming event"
              body="Past, unconfirmed and cancelled events are under Show all. They never create urgency."
            />
          ) : (
            events.map(({ h, r, s, near, upcoming }) => (
              <div
                key={r.id}
                className={'event-row v2' + (upcoming ? '' : ' muted')}
                data-testid={'event-' + h.scope.id}
              >
                <div className="event-when">
                  <b>{r.local_start ?? 'Time not confirmed'}</b>
                  <small>
                    <Flag market={h.scope.market} /> {h.scope.market} · {h.scope.product}
                  </small>
                </div>
                <div className="event-what">
                  <b>{r.label}</b>
                  {s || near ? (
                    <button
                      className="textlink compact"
                      data-testid={'event-signal-' + h.scope.id}
                      title={
                        s
                          ? 'This event is part of the evidence for this signal'
                          : 'Same market, product and theme. The event itself is not evidence for this signal.'
                      }
                      onClick={() => inspect((s ?? near)!)}
                    >
                      {s ? '' : 'Same scope: '}
                      {storyOf((s ?? near)!).headline}
                      <ArrowRight size={13} />
                    </button>
                  ) : (
                    <small>No signal in this scope</small>
                  )}
                </div>
                <Tag
                  kind={upcoming ? 'teal' : r.state === 'TBD' || r.state === 'Planned' ? 'amber' : 'slate'}
                >
                  {r.state === 'Confirmed' && !upcoming ? 'Confirmed · past' : r.state}
                </Tag>
                <button
                  className="icon-link"
                  aria-label={'Open calendar record for ' + r.label}
                  title="Calendar record, including UTC time"
                  onClick={() => open({ type: 'fact', history: h, feed: 'calendar', date: day })}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            ))
          )}
        </Card>
        <Card className="pad flow">
          <h2>How to read market context</h2>
          <p>
            Estimates are modeled ranges from a fictional panel. Visibility observations count visible
            placements only. Neither shows a competitor’s installs, spend or results.
          </p>
          <Note>Treat this page as context for a human review. It never triggers an action on its own.</Note>
          {histories
            .filter((h) =>
              signals.some((s) => s.scope.id === h.scope.id && ['R01', 'R04', 'R02', 'R06'].includes(s.rule)),
            )
            .slice(0, 3)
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
      <Card className="pad flow" data-testid="estimates">
        <div className="split">
          <h2>
            Market estimates, largest movement first
            <Hint text="Estimated category downloads as a modeled low to high range, compared with the median range of the last four matching weekdays. Not actual installs." />
          </h2>
          <label className="check">
            <input
              type="checkbox"
              data-testid="estimates-all"
              checked={stable}
              onChange={(e) => setStable(e.currentTarget.checked)}
            />
            Show stable rows ({estimates.length - moved.length})
          </label>
        </div>
        {!shown.length ? (
          <p>No estimate moved by 10% or more in this scope.</p>
        ) : (
          <div className="table-wrap plain" tabIndex={0} role="region" aria-label="Market estimates">
            <table className="context-table estimates">
              <thead>
                <tr>
                  <th>Fictional actor and scope</th>
                  <th className="right">Reference range</th>
                  <th className="right">Current range</th>
                  <th className="right">Midpoint change</th>
                  <th className="right">Own iOS visitors</th>
                  <th>Freshness</th>
                  <th>Linked signal</th>
                </tr>
              </thead>
              <tbody>
                {shown.map(({ h, r, before, move, own, bad, s }) => (
                  <tr key={r.id} data-testid={'estimate-' + h.scope.id}>
                    <td>
                      <button
                        className="textlink wrap"
                        onClick={() => open({ type: 'fact', history: h, date: day, feed: 'estimate' })}
                      >
                        <Flag market={h.scope.market} />
                        {r.competitor} · {h.scope.market} {h.scope.product}
                      </button>
                    </td>
                    <td className="right">{before}</td>
                    <td className="right">
                      <b>{bad ? 'Not usable' : number(r.low) + '–' + number(r.high)}</b>
                    </td>
                    <td className="right">{move === null ? 'N/A' : signed(move)}</td>
                    <td className="right">{change(own) || 'N/A'}</td>
                    <td>
                      <Quality r={r} />
                    </td>
                    <td>
                      {s ? (
                        <button className="textlink compact" onClick={() => inspect(s)}>
                          {storyOf(s).headline}
                          <ExternalLink size={13} />
                        </button>
                      ) : (
                        <span className="subtle">None</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="subtle">{definition.estimate}</p>
      </Card>
    </>
  )
}
const pages = ['Market context', 'Channel dashboards'] as const
export function Market() {
  const { histories, view, go, filters } = useHub()
  const page = view === 'channels' ? 'Channel dashboards' : 'Market context'
  return (
    <>
      <PageTitle
        title="Market & channels"
        subtitle={
          page === 'Market context'
            ? 'Confirmed events and market estimates for report day ' +
              formatDay(filters.day, false, true) +
              '.'
            : 'What each channel contributes to today’s signals, and what it is asked to check.'
        }
      />
      <Tabs
        name="Market and channel views"
        values={pages}
        value={page}
        onPick={(p) => go(p === 'Channel dashboards' ? 'channels' : 'market')}
      />
      {!histories.length ? <ClearScope /> : page === 'Market context' ? <MarketContext /> : <ChannelBoards />}
    </>
  )
}
