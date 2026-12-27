import {
  type Column,
  Btn,
  ClearScope,
  LinkButton,
  Note,
  PageTitle,
  Pick,
  SearchBox,
  Segments,
  Tabs,
  Tag,
} from '@/components/Common'
import { TableTile } from '@/components/Tiles'
import { Card } from '@/components/ui/card'
import { jsonFile, useHub } from '@/state/hub'
import { activeFeed, definition, formatDay, limitHours, number, reasonFor, sourceName } from '@shared/domain'
import { keys, metrics } from '@shared/metrics'
import { rules } from '@shared/rules'
import { type LogIssue, feeds, ruleIDs, VERSION } from '@shared/schema'
import {
  type Row,
  type TableName,
  buildTables,
  dictionary,
  exportSnapshot,
  forFeed,
  tableNames,
} from '@shared/tables'
import { Activity, CheckCircle2, ChevronRight, Database, FileJson2, ShieldCheck } from 'lucide-react'
import { useMemo, useState } from 'react'
const tabNames = ['Tables', 'Validation log', 'Definitions', 'Adapters'] as const
const head: Record<TableName, string[]> = {
  markets: ['label', 'timezone', 'currency', 'allowed_product_scopes'],
  brand_map: ['market', 'label', 'product'],
  ppc_daily: [
    'report_date',
    'market',
    'product',
    'theme_key',
    'search_interest_index',
    'impressions',
    'clicks',
    'spend',
    'coverage_state',
  ],
  social_daily: [
    'report_date',
    'market',
    'product',
    'creative_group',
    'impressions',
    'reach',
    'link_clicks',
    'spend',
    'policy',
  ],
  app_daily: [
    'report_date',
    'market',
    'product',
    'os',
    'page',
    'eligible_visitors',
    'first_time_downloads',
    'release_version',
    'page_quality',
  ],
  bi_daily: [
    'report_date',
    'market',
    'product',
    'theme_key',
    'canonical_count',
    'aligned_count',
    'cpqe_eur',
    'reconciled_spend',
    'eligible_visits',
    'mapping',
    'mature',
  ],
  source_health: [
    'report_date',
    'market',
    'product',
    'source',
    'theme',
    'age_hours',
    'check',
    'reason',
    'last_complete_day',
    'last_good_snapshot',
  ],
  market_estimates: ['report_date', 'market', 'os', 'competitor', 'low', 'high', 'rank', 'hours', 'method'],
  observations: ['report_date', 'market', 'actor', 'category', 'observed_index', 'method', 'reliability'],
  event_calendar: ['report_date', 'market', 'label', 'state', 'local_start', 'timezone', 'start_utc'],
  signals: ['rule', 'market', 'product', 'title', 'status', 'confidence', 'priority'],
  signal_history: ['report_date', 'rule', 'market', 'product', 'title', 'lifecycle', 'status', 'expires'],
  actions: ['report_date', 'market', 'title', 'owner', 'status', 'due', 'reason'],
  experiment_plans: ['report_date', 'market', 'status', 'primary_metric', 'hypothesis'],
  activity_log: ['time', 'actor', 'event', 'reason', 'signal_id'],
  superseded: ['report_date', 'source_id', 'observed_at', 'coverage_state'],
}
export function DataQA() {
  const { filters, table, setTable, snapshot, actions, open, state, histories, signals, run } = useHub()
  const [tab, select] = useState<(typeof tabNames)[number]>('Tables')
  const [q, setQ] = useState('')
  const [range, setRange] = useState<'Report day' | 'History'>('Report day')
  const [failOnly, setFailOnly] = useState(false)
  const [df, setDF] = useState('All')
  const tables = useMemo(
    () => buildTables(snapshot, filters, state.actions),
    [snapshot, filters, state.actions],
  )
  const feedRows = tables.source_health.filter((r) => r.report_date === filters.day)
  const sourceHolds = feedRows.filter((r) => r.check === 'HOLD')
  const items = tables[table].filter(
    (r) =>
      (range === 'History' || r.report_date === filters.day) &&
      (!q || JSON.stringify(r).toLowerCase().includes(q.toLowerCase())) &&
      (!failOnly || table !== 'source_health' || r.check === 'HOLD'),
  )
  const order = head[table]
  const cols: Column<Row>[] = order.map((k) => ({
    key: k,
    label: k.replaceAll('_', ' '),
    get: (r) => r[k],
    ...(['check', 'coverage_state', 'mapping', 'policy'].includes(k)
      ? {
          render: (r: Row) => (
            <Tag kind={r[k] === 'PASS' || r[k] === 'complete' ? 'teal' : 'red'}>{String(r[k])}</Tag>
          ),
        }
      : {}),
    ...(k === 'reason' || k === 'primary_metric' || k === 'hypothesis'
      ? { render: (r: Row) => <div className="cell-wrap">{r[k] == null ? 'None' : String(r[k])}</div> }
      : {}),
    right: typeof items.find((r) => r[k] != null)?.[k] === 'number',
  }))
  function inspect(row: Row) {
    if (table === 'signals') {
      const s = signals.find((s) => s.id === row.id)
      if (s) {
        open({ type: 'signal', signal: s })
        return
      }
    }
    if (table === 'actions') {
      const a = actions.find((a) => a.action_id === row.id)
      if (a) {
        open({ type: 'review', action: a })
        return
      }
    }
    for (const h of histories) {
      const bundle = h.days[String(row.report_date)]
      const f = feeds.find((f) => bundle && (bundle[f].id === row.id || bundle[f].id === row.snapshot_row))
      if (f) {
        open({ type: 'fact', history: h, feed: f, date: String(row.report_date) })
        return
      }
    }
    open({ type: 'raw', label: table.replaceAll('_', ' '), row })
  }
  function find(id: string) {
    const r = tables.source_health.find((v) => v.snapshot_row === id)
    if (r) inspect(r)
  }
  const issues = histories.flatMap((h) =>
    h.issues.filter(
      (i) =>
        tables.source_health.some((r) => r.snapshot_row === i.id) &&
        (range === 'History' || i.report_date === filters.day),
    ),
  )
  const filteredIssues = issues.filter((i) => !q || JSON.stringify(i).toLowerCase().includes(q.toLowerCase()))
  const issuesCols: Column<LogIssue>[] = [
    { key: 'day', label: 'Report day', get: (i) => i.report_date },
    { key: 'scope', label: 'Case', get: (i) => i.scope },
    {
      key: 'check',
      label: 'Check',
      get: (i) => i.severity,
      render: (i) => <Tag kind={i.severity === 'Notice' ? 'amber' : 'red'}>{i.severity}</Tag>,
    },
    { key: 'reason', label: 'Finding', get: (i) => i.problem },
    { key: 'id', label: 'Source ID', get: (i) => i.id },
  ]
  const choose = (v: TableName) => {
    setTable(v)
    setQ('')
    setFailOnly(false)
    if (['signal_history', 'activity_log', 'actions', 'experiment_plans'].includes(v)) setRange('History')
  }
  const through = formatDay(filters.day, false, true)
  const diagnostics = signals.filter((s) => s.queue === 'Integrity')
  return (
    <>
      <PageTitle
        title="Data & QA"
        subtitle={
          'Synthetic adapter · Seed ' +
          snapshot.seed +
          ' · ' +
          through +
          ' · ' +
          snapshot.asOf +
          ':00 local read'
        }
      >
        <Btn
          icon={FileJson2}
          id="download-json"
          onClick={() => jsonFile(snapshot.id, exportSnapshot(snapshot, filters, state.actions))}
        >
          Download snapshot JSON
        </Btn>
      </PageTitle>
      <Tabs
        values={tabNames}
        value={tab}
        name="Data sections"
        onPick={(v) => {
          select(v)
          setQ('')
        }}
      />
      {!histories.length ? (
        <ClearScope />
      ) : (
        <>
          <div className="data-summary">
            <span>
              <Database size={17} />
              {feedRows.length} scoped feeds
            </span>
            <span>
              <CheckCircle2 size={17} className="good" />
              {feedRows.length - sourceHolds.length} passing
            </span>
            <button
              className="textlink"
              onClick={() => {
                select('Tables')
                choose('source_health')
                setFailOnly(true)
              }}
            >
              <ShieldCheck size={17} />
              {sourceHolds.length} held
            </button>
            <span>Schema v{VERSION}</span>
          </div>
          {(tab === 'Tables' || tab === 'Validation log') && (
            <div className="toolbar">
              {tab === 'Tables' && (
                <Pick label="Data table" value={table} onPick={choose} options={tableNames} />
              )}
              <Segments
                values={['Report day', 'History'] as const}
                value={range}
                onPick={setRange}
                name="Data range"
              />
              <SearchBox label="Search rows" value={q} onChange={setQ} />
              {tab === 'Tables' && table === 'source_health' && (
                <label className="check">
                  <input checked={failOnly} onChange={(e) => setFailOnly(e.target.checked)} type="checkbox" />
                  Holds only
                </label>
              )}
            </div>
          )}
          {tab === 'Tables' && (
            <>
              <TableTile
                key={table}
                id={'data-' + table}
                title={table + ' · ' + number(items.length)}
                description={dictionary[table]}
                source={
                  dictionary[table] +
                  ' Table: ' +
                  table +
                  '. As-of filtered rows from the local adapter. CSV includes all fields and all matching pages.'
                }
                columns={cols}
                items={items}
                first={order[0]}
                keyOf={(r) => String(r.id)}
                row={(r) => r}
                onRow={inspect}
                defaultLimit={10}
              />
              <div className="endline">
                Select a row for its full record. The table menu exports all matching CSV rows. Snapshot JSON
                includes all in-scope tables and released history through {through}.
              </div>
            </>
          )}
          {tab === 'Validation log' && (
            <>
              {filteredIssues.length ? (
                <TableTile
                  id="validation"
                  title="Row findings"
                  description="Missing, invalid and unverified evidence. Open the source row to inspect the reason."
                  first="day"
                  source="Runtime schema, raw-count constraints, coverage checks and measurement flags."
                  items={filteredIssues}
                  columns={issuesCols}
                  keyOf={(i) => i.id + i.problem}
                  row={(i) => ({ ...i })}
                  onRow={(i) => find(i.id)}
                />
              ) : (
                <Note kind="teal">No matching source-row exceptions were recorded in this period.</Note>
              )}
              <div className="flow">
                <h2>Current integrity gates</h2>
                {diagnostics.length ? (
                  diagnostics.map((s) => (
                    <button
                      key={s.id}
                      className="related"
                      onClick={() => open({ type: 'signal', signal: s })}
                    >
                      <Tag kind="red">{s.rule}</Tag>
                      <b>{s.title}</b>
                      <span>{s.blockedBy.join(' · ')}</span>
                      <ChevronRight size={16} />
                    </button>
                  ))
                ) : (
                  <p>No integrity holds in this scope.</p>
                )}
              </div>
            </>
          )}
          {tab === 'Definitions' && (
            <div className="flow roomy">
              <Note>
                Reference = the median of at least three valid observations 7, 14, 21 and 28 days earlier. A
                relative change divides by the reference. A rate change in pp subtracts it. A suppressed,
                missing or zero denominator gives N/A.
              </Note>
              <Card className="pad flow">
                <div className="split">
                  <h2>Metric dictionary</h2>
                  <Pick
                    label="Definition source"
                    options={[
                      { value: 'All', label: 'All sources' },
                      ...feeds.map((f) => ({ value: f, label: sourceName[f] })),
                    ]}
                    value={df}
                    onPick={setDF}
                  />
                </div>
                <dl className="details-list">
                  {keys
                    .filter((k) => df === 'All' || metrics[k].feed === df)
                    .map((k) => (
                      <div key={k}>
                        <dt>
                          {metrics[k].label}
                          <small>{sourceName[metrics[k].feed]}</small>
                        </dt>
                        <dd>{metrics[k].meaning}</dd>
                      </div>
                    ))}
                </dl>
              </Card>
              <Card className="pad flow">
                <h2>Rules and decision gates</h2>
                {ruleIDs.map((id) => (
                  <div key={id}>
                    <b>
                      {id} · {rules[id].title}
                    </b>
                    <p>{rules[id].trigger}</p>
                  </div>
                ))}
              </Card>
              <Card className="pad flow">
                <h2>Schema and coverage</h2>
                <p>
                  Every adapter stamps an immutable ID, case, source version, report date, UTC observation
                  time and coverage state. All money uses fictional constant EUR-equivalent FX. Raw per-person
                  records are never generated.
                </p>
                {tableNames.map((n) => (
                  <details key={n} className="definition">
                    <summary>
                      {n} · {tables[n].length} rows
                    </summary>
                    <p>{dictionary[n]}</p>
                    <p className="subtle">
                      {Object.keys(tables[n][0] ?? Object.fromEntries(head[n].map((k) => [k, true]))).join(
                        ' · ',
                      )}
                    </p>
                    <LinkButton
                      onClick={() => {
                        choose(n)
                        select('Tables')
                      }}
                    >
                      Open table
                    </LinkButton>
                  </details>
                ))}
              </Card>
            </div>
          )}
          {tab === 'Adapters' && (
            <div className="flow roomy">
              <Note>
                Snapshot {snapshot.id}. Simulated ingestion only. Replaying recalculates with the same
                released data and never contacts an external service.
              </Note>
              <div className="split">
                <h2>Feed contracts</h2>
                <Btn icon={Activity} onClick={run}>
                  Run simulated day
                </Btn>
              </div>
              <Card className="pad flow">
                {feeds
                  .filter((f) => histories.some((h) => activeFeed(f, h.scope, filters.role)))
                  .map((f) => {
                    const sources = histories.map((h) => h.days[filters.day][f])
                    const oldest = sources.reduce((a, b) => (a.hours > b.hours ? a : b))
                    const failed = sources.filter((r) => reasonFor(r))
                    return (
                      <section className="adapter" key={f}>
                        <div className="split">
                          <h3>{sourceName[f]}</h3>
                          <Tag kind={failed.length ? 'red' : 'teal'}>
                            {failed.length ? failed.length + ' held' : 'Complete'}
                          </Tag>
                        </div>
                        <p>{definition[f]}</p>
                        <p className="subtle">
                          Freshness limit {limitHours(f)}h · Oldest observation {oldest.hours}h ·{' '}
                          {sources.length} source rows
                        </p>
                        {failed.map((r) => (
                          <div className="subtle" key={r.id}>
                            {r.source_id} · {reasonFor(r)} · Last complete: {r.last_complete_day ?? 'unknown'}
                          </div>
                        ))}
                        <LinkButton
                          onClick={() => {
                            choose(forFeed[f])
                            select('Tables')
                          }}
                        >
                          Inspect {forFeed[f]}
                        </LinkButton>
                      </section>
                    )
                  })}
              </Card>
            </div>
          )}
        </>
      )}
    </>
  )
}
