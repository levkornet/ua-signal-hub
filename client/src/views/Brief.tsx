import {
  Btn,
  ClearScope,
  ConfidenceMark,
  Empty,
  Hint,
  LinkButton,
  PageTitle,
  Person,
  Pick,
  QueueMark,
  queueName,
  SearchBox,
  tone,
  Where,
  type Column,
  type Tone,
} from '@/components/Common'
import { Plot, Spark, type Series } from '@/components/Plots'
import { Board, TableTile, Tile, type Presentation } from '@/components/Tiles'
import { Card } from '@/components/ui/card'
import { useHub, type Segment } from '@/state/hub'
import { terminal } from '@shared/decisions'
import { activeFeed, formatDay, isStale, number, reasonFor, shift } from '@shared/domain'
import { activity, evidenceChanged, priorities, type Signal } from '@shared/engine'
import { display, metrics, trend } from '@shared/metrics'
import { roles, ruleIDs, statuses, type Feed } from '@shared/schema'
import { health, signalExport } from '@shared/tables'
import {
  ArrowRight,
  ArrowUpRight,
  CheckCheck,
  ChevronRight,
  CircleCheck,
  Clock3,
  Database,
  Eye,
  FlaskConical,
  Globe2,
  Megaphone,
  Play,
  Radar,
  Search,
  ShieldAlert,
  Smartphone,
  SquareCheckBig,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'
import { useMemo, useState } from 'react'

const queues: { type: Segment; icon: LucideIcon; label: string; kind: Tone }[] = [
  { type: 'All', icon: Radar, label: 'Total signals', kind: 'blue' },
  { type: 'Review', icon: SquareCheckBig, label: 'For review', kind: 'teal' },
  { type: 'Integrity', icon: ShieldAlert, label: 'Integrity holds', kind: 'red' },
  { type: 'Watch', icon: Eye, label: 'Watchlist', kind: 'amber' },
]
export function QueueFilters({ value, onPick }: { value?: Segment; onPick: (v: Segment) => void }) {
  const { signals } = useHub()
  return (
    <nav aria-label="Signal queues" className="queue-strip" data-testid="queue-strip">
      {queues.map(({ type, icon: Icon, label, kind }) => {
        const count = signals.filter((s) => type === 'All' || s.queue === type).length
        return (
          <button
            data-testid={'queue-' + type}
            className={'queue-button ' + kind}
            key={type}
            aria-pressed={value === type}
            onClick={() => onPick(type)}
          >
            <span className="q-icon">
              <Icon size={21} />
            </span>
            <strong>{count}</strong>
            <span>{label}</span>
            <ChevronRight className="queue-end" size={16} />
          </button>
        )
      })}
    </nav>
  )
}
function FocusCard({ s }: { s: Signal }) {
  const { histories, inspect, actions } = useHub()
  const h = histories.find((h) => h.scope.id === s.scope.id)!
  const k = s.fields[0],
    m = s.comparisons[k]!
  const points = trend(h, s.report_date, k, 14)
  const action = actions.find((a) => a.signal_id === s.id)
  const seriesColor = s.queue === 'Integrity' ? 'red' : s.rule === 'R02' ? 'amber' : tone(s)
  const what = display(k, m.ref) + ' → ' + display(k, m.now)
  return (
    <button
      type="button"
      data-testid={'card-signal-' + s.scope.id}
      className="decision-card"
      aria-label={'Open evidence: ' + s.title}
      onClick={() => inspect(s)}
    >
      <div className="split card-kicker">
        <Where scope={s.scope} />
        <QueueMark signal={s} />
      </div>
      <h3>{s.title}</h3>
      <div className="card-values">
        <div>
          <strong className={'metric ' + seriesColor} data-testid={'hero-' + s.rule} title={what}>
            {s.hero}
          </strong>
          <div className="metric-name">{s.heroLabel}</div>
        </div>
        <Spark
          color={seriesColor}
          points={points}
          label={metrics[k].label + ', ' + points.length + ' days. ' + what + ' vs reference.'}
        />
      </div>
      <p className="proof">{s.proof}</p>
      <div className="card-next">
        <span>
          {s.rule === 'R01'
            ? 'Verify event readiness'
            : s.rule === 'R02'
              ? 'Check the release and page QA'
              : s.rule === 'R05' && s.suppressed.includes('CPQE')
                ? 'Reconcile reporting definitions'
                : s.queue === 'Watch'
                  ? 'Collect more evidence'
                  : s.rule === 'R06'
                    ? 'Verify source coverage'
                    : 'Review the hypothesis'}
        </span>
        <ArrowRight size={15} />
      </div>
      <div className="card-meta">
        <Person role={action?.owner ?? s.lead} />
        <span className="dot-separator" />
        {action ? (
          <span>{evidenceChanged(action, s) ? 'Evidence changed' : action.status}</span>
        ) : (
          <ConfidenceMark value={s.confidence} />
        )}
        <span className="rule">{s.rule}</span>
      </div>
    </button>
  )
}
function DailyActivity() {
  const { snapshot, filters, setFilters, explore } = useHub()
  const [range, setRange] = useState('28 days')
  const points = useMemo(() => activity(snapshot, filters, parseInt(range)), [snapshot, filters, range])
  const series: Series[] = [
    { label: 'For review', color: 'teal', points: points.map((r) => ({ day: r.day, value: r.review })) },
    { label: 'Integrity holds', color: 'red', points: points.map((r) => ({ day: r.day, value: r.hold })) },
    { label: 'Watchlist', color: 'amber', points: points.map((r) => ({ day: r.day, value: r.watch })) },
  ]
  const rows = (p: Presentation) => {
    const values = points.map(({ day, review, hold, watch }) => ({ day, review, hold, watch }))
    return p.sort === 'Newest first' ? values.reverse() : values
  }
  return (
    <Tile
      id="activity"
      span={37}
      title="Signal activity"
      rows={rows}
      source="Count of distinct rule and scope IDs per report day, after quality gates and the two-day repeat check. Local cuts use only evidence available at that time. Counts are signals, not conversions."
      aggregate="Distinct daily signals by queue"
      defaultType="Columns"
      height={284}
      right={
        <Pick
          label="Activity period"
          value={range}
          options={['7 days', '14 days', '28 days']}
          onPick={setRange}
        />
      }
    >
      {({ prefs, extra }) => (
        <>
          <Plot
            name="Signal activity"
            type={prefs.type}
            sort={prefs.sort}
            labels={prefs.labels}
            compact={prefs.format === 'Compact'}
            height={161 + extra}
            series={series}
            onSelect={(i) => {
              const d = rows(prefs)[i].day
              setFilters({ day: d })
              explore()
            }}
          />
          {points.some((r) => r.review === null) && (
            <span className="subtle">
              Early dates do not have three comparable weekdays. Only holds are counted there.
            </span>
          )}
        </>
      )}
    </Tile>
  )
}

const groups: { name: string; icon: LucideIcon; feeds: Feed[]; table: Feed }[] = [
  { name: 'Paid Search', icon: Search, feeds: ['ppc'], table: 'ppc' },
  { name: 'Paid Social', icon: Megaphone, feeds: ['social'], table: 'social' },
  { name: 'App stores', icon: Smartphone, feeds: ['app', 'android'], table: 'app' },
  { name: 'Business BI', icon: Database, feeds: ['bi'], table: 'bi' },
  { name: 'Market context', icon: Globe2, feeds: ['calendar', 'observation', 'estimate'], table: 'estimate' },
]
function SourceHealth() {
  const { histories, filters, setTable, go, open } = useHub()
  const values = groups
    .map((group) => {
      const rows = histories.flatMap((h) =>
        group.feeds
          .filter((f) => activeFeed(f, h.scope, filters.role))
          .map((f) => ({ row: h.days[filters.day][f], h })),
      )
      const fails = rows.filter(({ row }) => reasonFor(row))
      const stale = fails.filter(({ row }) => isStale(row)).length
      const qa = fails.filter(({ row }) => row.feed === 'bi' && row.mapping !== 'PASS').length
      const problem = stale ? stale + ' stale' : qa ? qa + ' mismatch' : fails.length + ' held'
      return { ...group, rows, fails, problem }
    })
    .filter((g) => g.rows.length > 0)
  return (
    <Tile
      id="source-health"
      span={23}
      title="Source health"
      height={284}
      rows={values.flatMap((v) => v.rows.map(({ row, h }) => health(row, h.scope)))}
      source="Scoped feeds evaluated against daily 36h and estimate 72h limits, coverage and QA checks. Select a row for the affected snapshot."
      right={
        <button
          className="textlink compact"
          data-testid="health-details"
          onClick={() => {
            setTable('source_health')
            go('data')
          }}
        >
          Details <ArrowUpRight size={14} />
        </button>
      }
    >
      {({ prefs, extra }) => (
        <div className="source-list" style={{ minHeight: 195 + extra }}>
          {values.map(({ name, icon: Icon, rows, fails, problem }) => {
            const hit = fails[0] ?? rows.reduce((a, b) => (a.row.hours >= b.row.hours ? a : b))
            const age = Math.max(...rows.map(({ row }) => row.hours))
            return (
              <button
                key={name}
                data-testid={'source-' + name}
                onClick={() => open({ type: 'fact', history: hit.h, feed: hit.row.feed, date: filters.day })}
                title={hit.row.source_id + ' · ' + (reasonFor(hit.row) ?? 'Fresh')}
                className="health-row"
              >
                <Icon size={16} />
                <span>{name}</span>
                <span className="age">
                  {prefs.format === 'Compact' && age >= 24 ? number(age / 24, 1) + 'd' : age + 'h'}
                </span>
                {fails.length ? (
                  <span
                    className={'health-text ' + (fails.some((v) => v.row.feed === 'bi') ? 'red' : 'amber')}
                  >
                    <TriangleAlert size={14} /> {problem}
                  </span>
                ) : (
                  <span className="health-text teal">
                    <CircleCheck size={14} />
                    Fresh
                  </span>
                )}
                <ChevronRight size={15} />
              </button>
            )
          })}
          {values.length < 4 && (
            <p className="subtle">
              Only the selected role’s feeds are shown. Age uses the oldest observation in each group.
            </p>
          )}
        </div>
      )}
    </Tile>
  )
}
function Owners() {
  const { signals, actions, open, filters, explore } = useHub()
  const items = roles
    .map((role) => {
      const owned = signals.filter(
        (s) => (actions.find((a) => a.signal_id === s.id)?.owner ?? s.lead) === role,
      )
      const active = owned.filter(
        (s) => !actions.some((a) => a.signal_id === s.id && terminal(a) && !evidenceChanged(a, s)),
      )
      const due = actions
        .filter((a) => a.owner === role && !terminal(a))
        .map((a) => a.due)
        .sort()[0]
      return {
        role,
        owned: owned.length,
        open: active.length,
        held: active.filter((v) => v.queue === 'Integrity').length,
        unassigned: active.filter((s) => !actions.some((a) => a.signal_id === s.id)).length,
        first: active[0],
        due: due ?? (active.length ? shift(filters.day, 2) : null),
      }
    })
    .filter((r) => r.owned)
  const cols: Column<(typeof items)[number]>[] = [
    { key: 'role', label: 'Lead role', get: (v) => v.role, render: (v) => <Person role={v.role} full /> },
    { key: 'open', label: 'Open', get: (v) => v.open, right: true },
    { key: 'held', label: 'On hold', get: (v) => v.held, right: true },
    { key: 'unassigned', label: 'No decision', get: (v) => v.unassigned, right: true },
    {
      key: 'due',
      label: 'Next review',
      get: (v) => v.due,
      render: (v) => (v.due ? formatDay(v.due) : 'Complete'),
    },
    {
      key: 'first',
      label: 'First open signal',
      get: (v) => v.first?.title,
      render: (v) =>
        v.first ? (
          <button className="textlink" onClick={() => open({ type: 'signal', signal: v.first })}>
            {v.first.title}
            <ChevronRight size={14} />
          </button>
        ) : (
          'All reviewed'
        ),
    },
  ]
  if (!items.length) return null
  return (
    <TableTile
      id="owner-queue"
      title="Owner queue"
      source="One lead per signal, using the assigned owner when present. Resolved and rejected items are not open. Due dates are simulated."
      columns={cols}
      items={items}
      row={({ first, ...v }) => ({ ...v, first: first?.id })}
      first="open"
      keyOf={(v) => v.role}
      aggregate="Role-level counts"
      tools={<LinkButton onClick={() => explore()}>Open explorer</LinkButton>}
    />
  )
}
export function Brief() {
  const { filters, snapshot, signals, actions, explore, run, cfg, histories, go, reset } = useHub()
  const priority = priorities(signals, actions)
  return (
    <div className="brief">
      <PageTitle
        title="Daily brief"
        subtitle={
          <>
            <span>{formatDay(filters.day, true)}</span>
            <i />
            <span className="clock-label">
              <Clock3 size={14} />
              {String(cfg.clock).padStart(2, '0')}:00 local cut
            </span>
          </>
        }
      >
        <Btn id="run-day" icon={Play} kind="default" onClick={run}>
          Run simulated day
        </Btn>
      </PageTitle>
      <QueueFilters onPick={explore} />
      {!histories.length ? (
        <ClearScope />
      ) : (
        <>
          <div className="section-heading">
            <div className="flexwrap">
              <h2>Priority inbox</h2>
              <Hint text="The two highest-ranked open reviews and the first integrity hold, then other open signals. Blocked cases never receive opportunity points." />
            </div>
            <LinkButton onClick={() => explore()} id="view-signals">
              View all signals
            </LinkButton>
          </div>
          {priority.length ? (
            <div className={'focus-grid count-' + priority.length}>
              {priority.map((s) => (
                <FocusCard key={s.id} s={s} />
              ))}
            </div>
          ) : (
            <Card>
              <Empty
                icon={CheckCheck}
                title={
                  signals.length
                    ? 'All priority decisions recorded'
                    : !histories[0].days[shift(filters.day, -21)]
                      ? 'Building a baseline'
                      : 'No signals need review'
                }
                body={
                  signals.length
                    ? 'Open Signal Explorer for the full audit trail.'
                    : !histories[0].days[shift(filters.day, -21)]
                      ? 'This early date has fewer than three reference weekdays. Unknown is not a pass.'
                      : 'No qualifying changes or unresolved integrity checks in the selected scope.'
                }
              >
                <Btn icon={FlaskConical} onClick={() => go('lab')}>
                  Open Scenario Lab
                </Btn>
                {cfg.mode !== 'meeting' && <Btn onClick={reset}>Restore meeting demo</Btn>}
              </Empty>
            </Card>
          )}
          <Board>
            <DailyActivity />
            <SourceHealth />
          </Board>
          <Owners />
          <div className="endline">
            Next review: {formatDay(shift(snapshot.day, 2), false, true)} · 08:00 market local. Comparisons
            use the prior four matching weekdays.
          </div>
        </>
      )}
    </div>
  )
}
export function Signals() {
  const { segment, setSegment, signals, histories, inspect, actions, filters } = useHub()
  const [q, setQ] = useState(''),
    [rule, setRule] = useState('All'),
    [status, setStatus] = useState('All'),
    [tier, setTier] = useState('All')
  const clear = () => {
    setQ('')
    setRule('All')
    setStatus('All')
    setTier('All')
    setSegment('All')
  }
  const state = (s: Signal) => actions.find((a) => a.signal_id === s.id)?.status ?? 'Unreviewed'
  const items = signals.filter(
    (s) =>
      (segment === 'All' || segment === s.queue) &&
      (rule === 'All' || s.rule === rule) &&
      (status === 'All' || state(s) === status) &&
      (tier === 'All' || s.confidence === tier) &&
      [
        s.rule,
        s.scope.market,
        s.scope.theme,
        s.scope.product,
        s.scope.brand,
        s.title,
        s.proof,
        s.lead,
        ...s.support,
        s.status,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  )
  const cols: Column<Signal>[] = [
    {
      key: 'title',
      label: 'Signal',
      get: (s) => s.title,
      render: (s) => (
        <div className="sig-cell">
          <b>{s.title}</b>
          <small>
            {s.rule} · {s.scope.theme}
          </small>
        </div>
      ),
    },
    { key: 'market', label: 'Scope', get: (s) => s.scope.market, render: (s) => <Where scope={s.scope} /> },
    { key: 'queue', label: 'Queue', get: (s) => s.queue, render: (s) => <QueueMark signal={s} /> },
    {
      key: 'delta',
      label: 'Change / level',
      get: (s) => {
        const c = s.comparisons[s.fields[0]]!
        return s.queue === 'Integrity'
          ? c.now
          : ['R03', 'R10'].includes(s.rule)
            ? c.relative
            : (c.points ?? c.relative)
      },
      render: (s) => (
        <div className="flexwrap inline-trend">
          <strong>{s.hero}</strong>
          <Spark
            color={tone(s)}
            points={trend(histories.find((h) => h.scope.id === s.scope.id)!, filters.day, s.fields[0], 14)}
            label={s.heroLabel}
          />
        </div>
      ),
    },
    { key: 'lead', label: 'Lead', get: (s) => s.lead, render: (s) => <Person role={s.lead} /> },
    {
      key: 'confidence',
      label: 'Evidence',
      get: (s) => s.confidence,
      render: (s) => <ConfidenceMark value={s.confidence} short />,
    },
    {
      key: 'priority',
      label: 'Priority',
      get: (s) => s.priority,
      right: true,
      render: (s) =>
        s.priority === null ? s.confidence === 'BLOCKED' ? 'Blocked' : 'Unranked' : <b>{s.priority}</b>,
    },
    { key: 'state', label: 'Decision', get: state },
  ]
  return (
    <>
      <PageTitle
        title="Signal Explorer"
        subtitle="Search the daily evidence and open a signal to record a decision."
      />
      <QueueFilters onPick={setSegment} value={segment} />
      <div className="toolbar">
        <SearchBox value={q} onChange={setQ} label="Search signals" />
        <Pick
          label="Rule"
          options={[{ value: 'All', label: 'All rules' }, ...ruleIDs.filter((r) => r !== 'R09')]}
          value={rule}
          onPick={setRule}
        />
        <Pick
          label="Evidence"
          options={[{ value: 'All', label: 'All confidence' }, 'HIGH', 'MEDIUM', 'LOW', 'BLOCKED']}
          value={tier}
          onPick={setTier}
        />
        <Pick
          label="Decision"
          options={[{ value: 'All', label: 'All decisions' }, 'Unreviewed', ...statuses]}
          value={status}
          onPick={setStatus}
        />
        {(q || rule !== 'All' || tier !== 'All' || status !== 'All' || segment !== 'All') && (
          <LinkButton onClick={clear} end={false}>
            Clear filters
          </LinkButton>
        )}
      </div>
      {!histories.length ? (
        <ClearScope />
      ) : (
        <TableTile
          id="signal-list"
          title={(segment === 'All' ? 'All signals' : queueName(segment)) + ' · ' + items.length}
          description="Change vs matching weekdays. Holds show the affected level or age."
          source="Active rules, after hard gates, scoped to the selected date, market, product, roles and search filters. Evidence quality is not likelihood of lift."
          items={items}
          columns={cols}
          first="priority"
          row={(s) => ({ ...signalExport(s), decision: state(s) })}
          keyOf={(s) => s.id}
          onRow={inspect}
          defaultLimit={10}
        />
      )}
    </>
  )
}
