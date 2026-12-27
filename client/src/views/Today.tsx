import { Btn, ClearScope, Empty, Flag, Hint, LinkButton, Person, Pick, Tag } from '@/components/Common'
import { Plot, type Series } from '@/components/Plots'
import { Tile, type Presentation } from '@/components/Tiles'
import { DecisionCard, RoleAsk, StanceLegend, StoryRow } from '@/components/Story'
import { Card } from '@/components/ui/card'
import { useHub, type Segment } from '@/state/hub'
import { terminal } from '@shared/decisions'
import { formatDay, number, ownerName, reasonFor, shift } from '@shared/domain'
import { activity, order, priorities } from '@shared/engine'
import { display } from '@shared/metrics'
import {
  businessRows,
  countWord,
  dayName,
  digest,
  nextEvent,
  sourceHealth,
  themeFor,
  usual,
  yourDay,
} from '@shared/story'
import {
  ArrowRight,
  CalendarClock,
  CheckCheck,
  ChevronRight,
  CircleCheck,
  ClipboardList,
  Database,
  Eye,
  FlaskConical,
  Globe2,
  Megaphone,
  PlayCircle,
  RefreshCw,
  Search,
  ShieldAlert,
  Smartphone,
  SquareCheckBig,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'
import { useMemo, useState } from 'react'

const groupIcon: Record<string, LucideIcon> = {
  'Paid Search': Search,
  'Paid Social': Megaphone,
  'App stores': Smartphone,
  'Business reporting': Database,
  'Market context': Globe2,
}
function Strip() {
  const { signals, explore, histories, filters, run, startTour } = useHub()
  const groups = sourceHealth(histories, filters.day, signals, filters.role)
  const bad = groups.filter((g) => g.fails.length).length
  const items: { id: Segment; label: string; icon: LucideIcon; kind: string }[] = [
    { id: 'Review', label: 'Needs review', icon: SquareCheckBig, kind: 'teal' },
    { id: 'Integrity', label: 'Data issues', icon: ShieldAlert, kind: 'red' },
    { id: 'Watch', label: 'Watch only', icon: Eye, kind: 'amber' },
  ]
  return (
    <div className="today-bar">
      <nav className="today-strip" aria-label="Today at a glance" data-testid="queue-strip">
        {items.map(({ id, label, icon: Icon, kind }) => (
          <button
            key={id}
            className={'strip-item ' + kind}
            data-testid={'queue-' + id}
            onClick={() => explore(id)}
            title={'Open ' + label.toLowerCase() + ' in Explore signals'}
          >
            <Icon size={16} />
            <b>{signals.filter((s) => s.queue === id).length}</b>
            <span>{label}</span>
          </button>
        ))}
        <button
          className={'strip-item ' + (bad ? 'red' : 'teal')}
          data-testid="queue-sources"
          title="Jump to source health"
          onClick={() => document.getElementById('source-health')?.scrollIntoView({ block: 'center' })}
        >
          {bad ? <TriangleAlert size={16} /> : <CircleCheck size={16} />}
          <b>
            {groups.length - bad}/{groups.length}
          </b>
          <span>sources usable</span>
        </button>
      </nav>
      <div className="today-actions">
        <Btn
          id="start-tour"
          icon={PlayCircle}
          kind="default"
          onClick={startTour}
          title="Three short steps with synthetic data. Nothing is saved and your filters come back afterwards."
        >
          Start 90-second demo
        </Btn>
        <Btn
          id="run-day"
          icon={RefreshCw}
          onClick={run}
          title="Recalculates the brief from the local demo data and shows what changed. Nothing is scheduled or live."
        >
          Refresh demo brief
        </Btn>
      </div>
    </div>
  )
}
function Sources() {
  const { histories, filters, signals, open, setTable, go } = useHub()
  const groups = sourceHealth(histories, filters.day, signals, filters.role)
  return (
    <Card className="pad today-panel" id="source-health" data-testid="source-health">
      <div className="split">
        <h2>
          Source health
          <Hint text="Every source needed to read the signals shown, whoever owns it. Age is the oldest row in the group. Late or failed data is unknown, not zero." />
        </h2>
        <button
          className="textlink compact"
          data-testid="health-details"
          onClick={() => {
            setTable('source_health')
            go('data')
          }}
        >
          Details
          <ChevronRight size={14} />
        </button>
      </div>
      <div className="source-list">
        {groups.map((g) => {
          const Icon = groupIcon[g.name] ?? Database
          const hit = g.fails[0] ?? g.rows.reduce((a, b) => (a.row.hours >= b.row.hours ? a : b))
          return (
            <button
              key={g.name}
              className="health-row"
              data-testid={'source-' + g.name}
              title={reasonFor(hit.row) ?? 'Complete within its freshness limit'}
              onClick={() => open({ type: 'fact', history: hit.h, feed: hit.row.feed, date: filters.day })}
            >
              <Icon size={16} />
              <span className="health-name">
                {g.name}{' '}
                {g.mine && (
                  <em
                    className="yours"
                    title={'Your role is responsible for: ' + g.owned.join(', ').toLowerCase()}
                  >
                    yours
                  </em>
                )}
                {g.mine && !(g.owned.length === 1 && g.owned[0] === g.name) && (
                  <small className="yours-what">{g.owned.join(', ').toLowerCase()} only</small>
                )}
              </span>
              <span className="age">oldest {g.age}h</span>
              {g.fails.length ? (
                <span className={'health-text ' + (g.name === 'Business reporting' ? 'red' : 'amber')}>
                  <TriangleAlert size={14} /> {g.problem}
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
      </div>
      {filters.role !== 'All' && (
        <p className="subtle">
          All sources behind the signals in view are listed, not only {ownerName[filters.role]} feeds.
        </p>
      )}
    </Card>
  )
}
function OpenWork() {
  const { actions, signals, histories, filters, cfg, go, open, storyOf } = useHub()
  const live = actions.filter((a) => !terminal(a) && a.source_id !== 'sample-review')
  const waiting = signals.filter((s) => !actions.some((a) => a.signal_id === s.id))
  const event = nextEvent(histories, filters.day, cfg.clock)
  const linked = event ? signals.find((s) => s.scope.id === event.h.scope.id) : undefined
  return (
    <Card className="pad today-panel" data-testid="open-work">
      <div className="split">
        <h2>Open reviews and next event</h2>
        <LinkButton id="to-my-work" onClick={() => go('actions')}>
          My work
        </LinkButton>
      </div>
      <ul className="work-list">
        <li>
          <ClipboardList size={16} />
          <span>
            <b>{waiting.length}</b> {waiting.length === 1 ? 'signal has' : 'signals have'} no review yet
          </span>
        </li>
        {live.slice(0, 3).map((a) => {
          const s = signals.find((v) => v.id === a.signal_id)
          return (
            <li key={a.action_id}>
              <Tag kind="blue">{a.status}</Tag>
              <button
                className="textlink wrap"
                onClick={() => open({ type: 'review', action: a, signal: s })}
              >
                {s ? storyOf(s).headline : a.title}
              </button>
              <span className="subtle">
                {ownerName[a.owner]} · due {formatDay(a.due)}
              </span>
            </li>
          )
        })}
        {!live.length && (
          <li className="subtle">No local review drafts yet. Create one from a card above.</li>
        )}
      </ul>
      <div className="next-event">
        <CalendarClock size={18} />
        {event ? (
          <div>
            <b>Next confirmed event: {event.row.label}</b>
            <p>
              <Flag market={event.h.scope.market} /> {event.h.scope.market} · {event.row.local_start}
              {linked
                ? linked.needs.includes('calendar')
                  ? ' · evidence for a signal above'
                  : ' · same scope as a signal above'
                : ''}
            </p>
          </div>
        ) : (
          <div>
            <b>No confirmed upcoming event in this scope</b>
            <p>Unconfirmed or cancelled events never create urgency.</p>
          </div>
        )}
        <LinkButton id="to-market" onClick={() => go('market')}>
          Calendar
        </LinkButton>
      </div>
    </Card>
  )
}
function Business() {
  const { histories, filters, open } = useHub()
  const { signals, actions } = useHub()
  const rank = [...priorities(signals, actions), ...[...signals].sort(order)].map((s) => s.scope.id)
  const at = (id: string) => rank.indexOf(id as (typeof rank)[number]) + 1 || 99
  const rows = businessRows(histories, filters.day).sort((a, b) => at(a.h.scope.id) - at(b.h.scope.id))
  const [all, setAll] = useState(false)
  const shown = all ? rows : rows.slice(0, 4)
  const na = (text: string) => (
    <span className="na" title={text}>
      N/A
    </span>
  )
  return (
    <Card className="pad today-panel wide" data-testid="business-context">
      <div className="split">
        <h2>
          Business context
          <Hint text="A verified acquisition event is a mature, independently verified aggregate event for one matched cohort. A future organisation can map it to an approved metric such as registrations. It is not a deposit, an outcome or a platform-attributed conversion." />
        </h2>
        <span className="subtle">One row per market, product and cohort. Rows are never added together.</span>
      </div>
      <div className="table-wrap plain" tabIndex={0} role="region" aria-label="Business context by scope">
        <table className="context-table">
          <thead>
            <tr>
              <th>Scope and cohort</th>
              <th className="right">Reconciled spend</th>
              <th className="right">Verified acquisition events</th>
              <th className="right">Cost per verified acquisition</th>
              <th className="right">Store page conversion (iOS)</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.h.scope.id} data-testid={'business-' + r.h.scope.id}>
                <td>
                  <button
                    className="textlink wrap"
                    onClick={() => open({ type: 'fact', history: r.h, feed: 'bi', date: filters.day })}
                  >
                    <Flag market={r.h.scope.market} />
                    {r.h.scope.market} · {r.h.scope.product} · {r.theme}
                  </button>
                </td>
                <td className="right">
                  {r.spend === null ? na('Report incomplete or late') : '€' + number(r.spend, 0)}
                </td>
                <td className="right">
                  {r.events === null ? na('Report incomplete, late or not mature') : number(r.events)}
                </td>
                <td className="right">
                  {r.cost === null ? (
                    <span className="na" title={r.costNote}>
                      N/A <small>{r.costNote}</small>
                    </span>
                  ) : (
                    display('cpqe', r.cost)
                  )}
                </td>
                <td className="right">
                  {r.conversion === null
                    ? na('Fewer than 200 eligible visitors')
                    : display('conversion', r.conversion)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="subtle">
        Synthetic values in EUR. Platform-reported events are kept separate and never added to verified
        events. Unknown, immature or failed checks show N/A. No forecasts.{' '}
        {rows.length > 1 && 'Select one market and product to compare like with like. '}
        {rows.length > 4 && (
          <button className="textlink compact" data-testid="business-all" onClick={() => setAll(!all)}>
            {all ? 'Show fewer' : 'Show all ' + rows.length + ' scopes'}
          </button>
        )}
      </p>
    </Card>
  )
}
function DailyActivity() {
  const { snapshot, filters, setFilters, explore } = useHub()
  const [range, setRange] = useState('28 days')
  const points = useMemo(() => activity(snapshot, filters, parseInt(range)), [snapshot, filters, range])
  const series: Series[] = [
    { label: 'Needs review', color: 'teal', points: points.map((r) => ({ day: r.day, value: r.review })) },
    { label: 'Data issues', color: 'red', points: points.map((r) => ({ day: r.day, value: r.hold })) },
    { label: 'Watch only', color: 'amber', points: points.map((r) => ({ day: r.day, value: r.watch })) },
  ]
  const rows = (p: Presentation) => {
    const values = points.map(({ day, review, hold, watch }) => ({ day, review, hold, watch }))
    return p.sort === 'Newest first' ? values.reverse() : values
  }
  return (
    <Tile
      id="activity"
      span={60}
      title="Signals per report day"
      rows={rows}
      source="Count of distinct signals per report day, after quality gates and the two-day repeat check. Each day uses only evidence available at that time. Counts are signals, not conversions."
      aggregate="Distinct daily signals by type"
      defaultType="Columns"
      height={270}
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
            name="Signals per report day"
            type={prefs.type}
            sort={prefs.sort}
            labels={prefs.labels}
            compact={prefs.format === 'Compact'}
            height={161 + extra}
            series={series}
            onSelect={(i) => {
              setFilters({ day: rows(prefs)[i].day })
              explore()
            }}
          />
          {points.some((r) => r.review === null) && (
            <span className="subtle">
              Early dates do not have three comparable weekdays. Only data issues are counted there.
            </span>
          )}
        </>
      )}
    </Tile>
  )
}
export function Today() {
  const { filters, signals, actions, refreshed, cfg, histories, go, restore, storyOf, enough, lab, explore } =
    useHub()
  const priority = priorities(signals, actions)
  const top = new Set(priority.map((s) => s.id))
  const issues = signals.filter((s) => s.queue === 'Integrity' && !top.has(s.id))
  const other = signals.filter((s) => s.queue !== 'Integrity' && !top.has(s.id))
  const mine = yourDay(signals, filters.role)
  const allIssues = signals.filter((s) => s.queue === 'Integrity').length
  const count = (q: 'Review' | 'Watch') => other.filter((s) => s.queue === q).length
  const today = shift(filters.day, 1)
  const reportDay = usual(filters.day).replace('usual ', '')
  const brands = [...new Set(histories.map((h) => h.scope.brand))]
  return (
    <div className="today">
      <div className="today-head">
        <div className="today-eyebrow">
          <span className="today-title">
            <h1 data-testid="title-page">What matters today</h1>
            <span
              className="today-date"
              data-testid="today-date"
              title={
                'Today in this demo is ' +
                dayName(today, true) +
                ', read at ' +
                String(cfg.clock).padStart(2, '0') +
                ':00 local. The numbers are the complete report for ' +
                dayName(filters.day, true) +
                '.'
              }
            >
              {dayName(today)}
              <span className="wide-only"> · from {reportDay}’s report</span>
            </span>
          </span>
          {filters.role === 'All' && histories.length > 0 ? (
            <RoleAsk />
          ) : (
            <button className="textlink compact" data-testid="view-signals" onClick={() => explore()}>
              All {signals.length} signals
              <ArrowRight size={14} />
            </button>
          )}
        </div>
        <p className="digest" data-testid="digest">
          {histories.length ? digest(signals, storyOf, enough) : 'No evidence matches the selected scope.'}
        </p>
        {mine && histories.length > 0 && (
          <p className="digest-role" data-testid="your-day">
            <Person role={filters.role as Exclude<typeof filters.role, 'All'>} />
            {mine}
          </p>
        )}
      </div>
      {!histories.length ? (
        <ClearScope />
      ) : (
        <>
          <Strip />
          {refreshed && (
            <p className="subtle run-line" data-testid="run-result" role="status">
              {refreshed}
            </p>
          )}
          {priority.length ? (
            <section className="decisions" aria-label="Priority decisions" data-testid="priority">
              {priority.map((s) => (
                <DecisionCard key={s.id} signal={s} />
              ))}
              <StanceLegend status />
            </section>
          ) : (
            <Card>
              <Empty
                icon={CheckCheck}
                title={
                  signals.length
                    ? 'Today’s decisions are recorded'
                    : enough
                      ? 'No material changes detected'
                      : 'Not enough history to compare'
                }
                body={
                  signals.length
                    ? 'Every signal in this scope has a closed review. Open My work for the audit trail.'
                    : enough
                      ? 'No qualifying change or unresolved data issue in the selected scope. Nothing needs a decision.'
                      : 'This report day has fewer than three comparable weekdays. Unknown is not a pass.'
                }
              >
                <Btn icon={FlaskConical} id="empty-lab" onClick={() => lab('A')}>
                  Try a what-if
                </Btn>
                {cfg.mode !== 'meeting' && (
                  <Btn id="empty-restore" onClick={restore}>
                    Restore meeting demo
                  </Btn>
                )}
                {signals.length > 0 && <Btn onClick={() => go('actions')}>Open My work</Btn>}
              </Empty>
            </Card>
          )}
          {issues.length > 0 && (
            <section className="today-section" data-testid="data-issues">
              <h2>
                <ShieldAlert size={17} />
                {allIssues > issues.length ? 'More data issues' : 'Data issues'}
                <span className="count">
                  {allIssues > issues.length ? issues.length + ' of ' + allIssues : issues.length}
                </span>
                <small>
                  {allIssues > issues.length
                    ? (allIssues - issues.length === 1
                        ? 'The other one is'
                        : 'The other ' + countWord(allIssues - issues.length) + ' are') +
                      ' in the cards above. '
                    : ''}
                  These block the affected metrics until resolved. They carry no opportunity score.
                </small>
              </h2>
              <div className="story-list">
                {issues.map((s) => (
                  <StoryRow key={s.id} signal={s} />
                ))}
              </div>
            </section>
          )}
          {other.length > 0 && (
            <section className="today-section" data-testid="other-developments">
              <h2>
                Other signals
                <span className="count">{other.length}</span>
                <small>
                  {[
                    count('Review') ? count('Review') + ' to review' : '',
                    count('Watch') ? count('Watch') + ' watch only' : '',
                  ]
                    .filter(Boolean)
                    .join(', ')}
                  . Lower priority than the cards above.
                </small>
              </h2>
              <div className="story-list">
                {other.map((s) => (
                  <StoryRow key={s.id} signal={s} />
                ))}
              </div>
            </section>
          )}
          <div className="today-grid">
            <OpenWork />
            <Sources />
            <Business />
          </div>
          <details className="optional" data-testid="activity-toggle">
            <summary>
              <ChevronRight size={15} />
              Signal history over the last 28 report days
              <small>Optional. Shows how often signals appeared, not what to do.</small>
            </summary>
            <div className="board">
              <DailyActivity />
            </div>
          </details>
          <p className="endline">
            The {usual(filters.day)} is the median of the last four matching weekdays.{' '}
            {brands.join(', ').replace(/, ([^,]*)$/, ' and $1')} are fictional brands, and themes such as{' '}
            {themeFor(histories[0].scope.theme)} are fictional. Suggested checks are for human review only.
          </p>
        </>
      )}
    </div>
  )
}
