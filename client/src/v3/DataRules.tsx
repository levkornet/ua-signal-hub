// Data & rules: the quiet area behind one link. Source status, scenarios and replay, method,
// raw tables and exports, and the sample-file import. Nothing here is needed for the daily brief.
import type { Case, Knobs, Mode, Role } from '@shared/schema'
import {
  buildBrief,
  defaultConfig,
  lensOptions,
  sampleFile,
  toKnobs,
  validateSampleFile,
  type BriefModel,
  type SampleRow,
  type SourceHealth,
  type Tone,
  type ValidationError,
} from '@shared/v3'
import { getSnapshot } from '@shared/fixtures'
import {
  buildTables,
  csv,
  exportSnapshot,
  stringify,
  tableNames,
  dictionary,
  type Row,
  type TableName,
} from '@shared/tables'
import {
  AlertTriangle,
  CheckCircle2,
  CircleHelp,
  Download,
  FlaskConical,
  Info,
  PlayCircle,
  RotateCcw,
  ShieldAlert,
  Wrench,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useV3 } from './ctx'
import { PageHeader } from './Shell'
import { Button, Card as UCard, Chip, Select } from './ui'
import './data.css'

export const dataTabs = [
  { id: 'sources', label: 'Source status' },
  { id: 'scenarios', label: 'Scenarios and replay' },
  { id: 'methodology', label: 'How it is calculated' },
  { id: 'data', label: 'Tables and exports' },
  { id: 'import', label: 'Sample import' },
] as const
type TabId = (typeof dataTabs)[number]['id']

// Marks which edges of a horizontal scroller have more content, so a fade can show it.
function useEdges<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [edges, setEdges] = useState({ left: false, right: false })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => {
      const left = el.scrollLeft > 2
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2
      setEdges((e) => (e.left === left && e.right === right ? e : { left, right }))
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    const ro = new ResizeObserver(update)
    ro.observe(el)
    if (el.firstElementChild) ro.observe(el.firstElementChild)
    return () => {
      el.removeEventListener('scroll', update)
      ro.disconnect()
    }
  })
  return { ref, edges }
}
function Fade({ edges, children }: { edges: { left: boolean; right: boolean }; children: ReactNode }) {
  return (
    <div className="dr-fade" data-left={edges.left || undefined} data-right={edges.right || undefined}>
      {children}
    </div>
  )
}

export function DataRules({ tab }: { tab?: string }) {
  const { go } = useV3()
  const tabsBox = useEdges<HTMLElement>()
  const current: TabId = dataTabs.some((t) => t.id === tab) ? (tab as TabId) : 'sources'
  return (
    <div className="dr" data-testid="data-rules">
      <PageHeader
        title="Data & rules"
        scope="Source status, scenarios, method and exports. Synthetic data only; nothing here is live."
      />
      <Fade edges={tabsBox.edges}>
        <nav className="dr-tabs" aria-label="Data and rules sections" ref={tabsBox.ref}>
          {dataTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              className="dr-tab"
              data-testid={'dr-tab-' + t.id}
              aria-current={t.id === current ? 'page' : undefined}
              onClick={() => go('/data/' + t.id)}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </Fade>
      <section className="dr-body" aria-label={dataTabs.find((t) => t.id === current)!.label}>
        {current === 'sources' && <Sources />}
        {current === 'scenarios' && <Scenarios />}
        {current === 'methodology' && <Methodology />}
        {current === 'data' && <DataTables />}
        {current === 'import' && <ImportTab />}
      </section>
    </div>
  )
}

// ---------- shared bits ----------
function Card({ title, children, note }: { title: string; children: ReactNode; note?: ReactNode }) {
  return (
    <UCard className="dr-card">
      <h2>{title}</h2>
      {note && <p className="dr-muted">{note}</p>}
      {children}
    </UCard>
  )
}
const stateWords: Record<
  SourceHealth['items'][number]['state'],
  { text: string; tone: Tone; icon: ReactNode }
> = {
  ok: { text: 'Current', tone: 'good', icon: <CheckCircle2 size={13} aria-hidden="true" /> },
  hold: { text: 'On hold', tone: 'warn', icon: <ShieldAlert size={13} aria-hidden="true" /> },
  notice: { text: 'Notice', tone: 'warn', icon: <AlertTriangle size={13} aria-hidden="true" /> },
}
function StateTag({ state }: { state: 'ok' | 'hold' | 'notice' }) {
  const w = stateWords[state]
  return (
    <Chip tone={w.tone} icon={w.icon}>
      {w.text}
    </Chip>
  )
}
// Every scope label comes from the engine, across all markets and products, so names never drift.
function useScopeLabels() {
  const { settings } = useV3()
  return useMemo(() => {
    const all = buildBrief({
      ...settings,
      filters: { ...settings.filters, market: 'All', product: 'All', role: 'All' },
    })
    const m: Record<string, string> = {}
    for (const s of all.scopes) m[s.scope.id] = s.scope.label
    return m
  }, [settings])
}
const roleName = (r: Role) => lensOptions.find((l) => l.value === r)?.label ?? r
const eur = (v: number | null) =>
  v == null ? null : '€' + (Number.isInteger(v) ? v.toLocaleString('en-GB') : v.toFixed(2))

// ---------- sources ----------
function Sources() {
  const { model } = useV3()
  const { health } = model
  return (
    <>
      <Card
        title="Source status"
        note="A hold blocks only the cost and decisions that depend on that source, for the scope listed. Other scopes stay usable."
      >
        <p className="dr-summary">
          <StateTag state={health.state} /> {health.label}
        </p>
        <div className="dr-scroll" tabIndex={0} role="region" aria-label="Source status table">
          <table className="dr-table dr-stack" data-testid="source-status">
            <thead>
              <tr>
                <th scope="col">Source</th>
                <th scope="col">Scope</th>
                <th scope="col">Status</th>
                <th scope="col">Reason</th>
                <th scope="col">Owner</th>
              </tr>
            </thead>
            <tbody>
              {health.items.length === 0 && (
                <tr>
                  <td colSpan={5}>No sources in the current market and product filter.</td>
                </tr>
              )}
              {health.items.map((it, i) => (
                <tr key={i} data-state={it.state}>
                  <td data-label="Source">{it.source}</td>
                  <td data-label="Scope">{it.scope}</td>
                  <td data-label="Status">
                    <StateTag state={it.state} />
                  </td>
                  <td data-label="Reason">{it.reason || 'None'}</td>
                  <td data-label="Owner">{roleName(it.owner)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <MetricAvailability model={model} />
    </>
  )
}
function MetricAvailability({ model }: { model: BriefModel }) {
  return (
    <Card
      title="Cost per acquisition by scope"
      note="A missing, late or unmatched number shows as not available with its reason. It is never shown as zero."
    >
      <div className="dr-scroll" tabIndex={0} role="region" aria-label="Metric availability table">
        <table className="dr-table dr-stack">
          <thead>
            <tr>
              <th scope="col">Scope</th>
              <th scope="col">Cost / acquisition</th>
              <th scope="col">Verified acquisitions</th>
              <th scope="col">Matched spend</th>
              <th scope="col">Why not available</th>
            </tr>
          </thead>
          <tbody>
            {model.scopes.map((s) => (
              <tr key={s.scope.id}>
                <td data-label="Scope">{s.scope.label}</td>
                <td data-label="Cost / acquisition">
                  {s.cpa.status === 'ok' ? eur(s.cpa.value) : <Unavailable />}
                </td>
                <td data-label="Verified acquisitions">{s.acquisitions.value ?? <Unavailable />}</td>
                <td data-label="Matched spend">
                  {s.spend.value == null ? <Unavailable /> : eur(s.spend.value)}
                </td>
                <td data-label="Why not available">
                  {s.cpa.status === 'ok' ? 'None' : s.cpa.reason || 'Not available'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
const Unavailable = () => (
  <span className="dr-na">
    <CircleHelp size={14} aria-hidden="true" />
    N/A
  </span>
)

// ---------- scenarios ----------
const scenarioChoices: { value: Mode; label: string }[] = [
  { value: 'brief', label: "Today's brief" },
  { value: 'brief_baseline', label: 'Quiet day (no decisions)' },
  { value: 'H2', label: 'Late outcome report' },
  { value: 'meeting', label: 'Earlier examples (12 cases)' },
]
const knobWords: Record<string, string> = {
  spend: 'matched spend',
  events: 'verified acquisitions',
  aligned: 'matched count',
  mapping: 'mapping check',
  mature: 'cohort mature',
  search: 'search interest',
  visitors: 'page visitors',
  downloads: 'downloads',
  qualityBase: 'quality cohort',
  qualityDone: 'quality completed',
  qualityMature: 'quality cohort mature',
  stale: 'source late',
  quality: 'quality check',
  calendar: 'event status',
  independent: 'independent source',
  sample: 'small sample',
}
function describeKnobs(k: Knobs) {
  return Object.entries(k)
    .map(
      ([key, v]) => (knobWords[key] ?? key) + ' ' + (typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v)),
    )
    .join(', ')
}
function Scenarios() {
  const { settings, setScenario, setClock, resetWhatIfs, resetAll, setTour, go, model, announce } = useV3()
  // A per-scope entry with no input values (for example a clock-only change from the panel) is not a what-if.
  const tweaks = (Object.entries(settings.tweaks) as [Case, Knobs | null | undefined][]).filter(
    (e): e is [Case, Knobs] => !!e[1] && Object.values(e[1]).some((v) => v !== undefined && v !== null),
  )
  const labels = useScopeLabels()
  const labelOf = (id: Case) =>
    model.scopes.find((s) => s.scope.id === id)?.scope.label ?? labels[id] ?? 'Scope ' + id
  const known = scenarioChoices.some((c) => c.value === settings.mode)
  const options = known
    ? scenarioChoices
    : [...scenarioChoices, { value: settings.mode, label: 'Earlier example ' + settings.mode }]
  return (
    <>
      <Card
        title="Scenario"
        note="Each scenario is a fixed synthetic data set. The same rules run on all of them."
      >
        <div className="dr-fields">
          <Select<Mode>
            label="Data set"
            testid="scenario-select"
            value={settings.mode}
            options={options}
            onChange={(m) => {
              setScenario(m)
              announce('Scenario changed to ' + (options.find((o) => o.value === m)?.label ?? m) + '.')
            }}
          />
          <Select<'8' | '14'>
            label="Read the data at"
            testid="clock-select"
            value={settings.clock === 14 ? '14' : '8'}
            options={[
              { value: '8', label: '08:00 (morning read)' },
              { value: '14', label: '14:00 (later data included)' },
            ]}
            onChange={(v) => setClock(Number(v))}
          />
        </div>
        {settings.mode === 'H2' && (
          <p className="dr-muted" data-testid="late-note">
            {settings.clock === 14
              ? 'Read at 14:00: the outcome report has arrived, so cost can be read.'
              : 'Read at 08:00: the outcome report is not in yet, so cost is unknown. Unknown is not poor performance.'}
          </p>
        )}
        {settings.clock !== 8 && (
          <div className="dr-actions dr-readtime" data-testid="read-time">
            <span>
              <b>Read time</b>: reading at {String(settings.clock).padStart(2, '0')}:00 instead of 08:00.
            </span>
            <Button size="sm" data-testid="reset-clock" onClick={() => setClock(8)}>
              Read at 08:00
            </Button>
          </div>
        )}
        <p className="dr-muted" data-testid="clock-note">
          Changing the read time shows what was known at that hour. Later data is never used earlier.
        </p>
      </Card>
      <Card title="What-ifs applied">
        {tweaks.length === 0 ? (
          <p className="dr-muted" data-testid="whatif-none">
            None. Every input is the original synthetic data.
          </p>
        ) : (
          <ul className="dr-list" data-testid="whatif-list">
            {tweaks.map(([id, k]) => (
              <li key={id}>
                <b>{labelOf(id)}</b>: {describeKnobs(k)}
              </li>
            ))}
          </ul>
        )}
        <div className="dr-actions">
          <Button
            data-testid="reset-whatifs"
            disabled={tweaks.length === 0}
            icon={<RotateCcw size={16} aria-hidden="true" />}
            onClick={() => {
              // Inputs only: the read time is its own setting and stays as chosen.
              const clock = settings.clock
              resetWhatIfs()
              setClock(clock)
              announce('What-ifs removed. The original synthetic inputs are back.')
            }}
          >
            Remove what-ifs
          </Button>
        </div>
      </Card>
      <Card title="Guided replay and tools">
        <p className="dr-muted">
          The replay takes about a minute. It saves nothing and puts your settings back when it ends.
        </p>
        <div className="dr-actions">
          <Button
            variant="primary"
            data-testid="start-tour"
            icon={<PlayCircle size={16} aria-hidden="true" />}
            onClick={() => setTour(0)}
          >
            Start guided replay
          </Button>
          <Button
            data-testid="open-workbench"
            icon={<Wrench size={16} aria-hidden="true" />}
            onClick={() => go('/v2/')}
          >
            Open rule workbench
          </Button>
        </div>
        <p className="dr-muted">
          The rule workbench is the earlier interface: every earlier example, raw evidence and its own review
          board.
        </p>
      </Card>
      <Card title="Reset everything">
        <p className="dr-muted">
          Removes your local decision records, what-ifs and filters in this browser, after one confirmation.
          Nobody else is affected.
        </p>
        <div className="dr-actions">
          <Button
            className="dr-danger"
            data-testid="reset-all"
            icon={<AlertTriangle size={16} aria-hidden="true" />}
            onClick={() => void resetAll()}
          >
            Reset everything
          </Button>
        </div>
      </Card>
    </>
  )
}

// ---------- methodology ----------
function Methodology() {
  const c = defaultConfig
  const labels = useScopeLabels()
  return (
    <>
      <Card title="Definitions">
        <dl className="dr-defs">
          <dt>Verified acquisition</dt>
          <dd>
            A fictional acquisition event confirmed in the outcome report, not a click, install or deposit.
          </dd>
          <dt>Mature cohort</dt>
          <dd>Outcomes counted after the 7-day attribution window has closed.</dd>
          <dt>Matched spend</dt>
          <dd>
            Spend for exactly the same market, product, path and day as the acquisitions it is divided by.
          </dd>
          <dt>Matched Fridays</dt>
          <dd>
            The same weekday in earlier weeks, so a Friday report is compared only with earlier Fridays.
          </dd>
          <dt>Quality rate</dt>
          <dd>The share of mature eligible acquisitions that completed an approved onboarding step.</dd>
          <dt>Cost / acquisition</dt>
          <dd>
            Matched spend divided by mature verified acquisitions for the same scope and report day. Spend and
            acquisitions must come from the same market, product, path and period.
          </dd>
          <dt>When it shows N/A</dt>
          <dd>
            When acquisitions are zero, missing or not yet mature, when the two counts do not match, or when
            the event mapping check has not passed. N/A is never shown as zero, and cost is never averaged
            across scopes.
          </dd>
          <dt>Baseline</dt>
          <dd>
            Built from at least 3 matched Fridays for the same scope: the median for acquisitions and spend,
            pooled totals for cost and quality.
          </dd>
          <dt>When quality is read</dt>
          <dd>
            Only when the cohort is mature and large enough, and the onboarding step is independently checked.
            Unknown quality never counts as good.
          </dd>
          <dt>Above target cost at observed volume</dt>
          <dd>
            The larger of zero and spend minus target cost times verified acquisitions. It shows how far spend
            is above what the target would allow for the acquisitions seen. It is not waste, not a saving and
            not a forecast.
          </dd>
        </dl>
        <p className="dr-formula">Cost / acquisition = matched spend ÷ mature verified acquisitions</p>
        <p className="dr-formula">Above target cost = max(0, spend − target × verified acquisitions)</p>
      </Card>
      <Card
        title="Configured thresholds"
        note={'Illustrative prototype settings, not company targets. Version ' + c.version + '.'}
      >
        <ul className="dr-list">
          <li>Cost is a risk when it is at least {c.cpaAboveBaselinePct}% above its baseline.</li>
          <li>Cost is a risk when it is at least {c.cpaAboveTargetPct}% above its configured target.</li>
          <li>
            Volume is a risk when verified acquisitions fall at least {c.volumeDropPct}% while spend is not
            down by {c.spendFlatPct}% or more.
          </li>
          <li>
            Quality is a risk when the quality rate falls at least {c.qualityDropPoints} percentage points.
          </li>
          <li>
            A quality reading needs at least {c.minQualityCohort} mature eligible acquisitions in each period.
          </li>
          <li>A cost reading needs at least {c.minVerified} mature verified acquisitions.</li>
          <li>A scope without its own target uses the default target cost of {eur(c.defaultTarget)}.</li>
        </ul>
        <div className="dr-scroll" tabIndex={0} role="region" aria-label="Configured target cost by scope">
          <table className="dr-table dr-table-targets">
            <thead>
              <tr>
                <th scope="col">Scope</th>
                <th scope="col">Configured target cost</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(c.targets).map(([id, v]) => (
                <tr key={id}>
                  <td>{labels[id] ?? id}</td>
                  <td>{eur(v)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card title="Priority order">
        <ol className="dr-list dr-ol">
          <li>
            Critical holds: an outcome metric is blocked and a confirmed event starts within 72 hours, so the
            fix comes first.
          </li>
          <li>
            Confirmed cost, volume and quality risks and funnel blockers, ordered by the amount above target
            cost, then by lost verified acquisitions.
          </li>
          <li>Other holds and opportunities to verify, ordered by due date.</li>
          <li>Watch items. Healthy scopes create no decision.</li>
        </ol>
        <p className="dr-muted">Order reflects urgency and confidence. It is not expected lift.</p>
      </Card>
      <Card title="Limits">
        <ul className="dr-list">
          <li>All data is synthetic. Brands, events and people are fictional.</li>
          <li>Decisions come from fixed, written rules. No model learns or predicts anything.</li>
          <li>Decision records stay in this browser. Nobody is notified and nothing is sent.</li>
          <li>Every decision is made by a person. The app never changes a budget, campaign or creative.</li>
        </ul>
      </Card>
    </>
  )
}

// ---------- raw tables and exports ----------
function downloadText(name: string, body: string, type: string) {
  const blob = new Blob([body], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 15000)
}
function DataTables() {
  const { settings, model, records, announce } = useV3()
  const [table, setTable] = useState<TableName>('source_health')
  const built = useMemo(() => {
    try {
      const snap = getSnapshot(settings)
      return { snap, tables: buildTables(snap, settings.filters, []), error: '' }
    } catch (e) {
      return { snap: null, tables: null, error: e instanceof Error ? e.message : 'Unavailable' }
    }
  }, [settings])
  const rows: Row[] = built.tables?.[table] ?? []
  const columns = useMemo(() => [...new Set(rows.slice(0, 50).flatMap(Object.keys))], [rows])
  const shown = rows.slice(0, 100)
  const rawBox = useEdges<HTMLDivElement>()
  const day = settings.filters.day
  return (
    <>
      <Card
        title="Export"
        note="Files are created in this browser and saved to your device. Nothing is uploaded."
      >
        <div className="dr-actions">
          <Button
            data-testid="export-brief"
            icon={<Download size={16} aria-hidden="true" />}
            onClick={() => {
              const body = {
                data_kind: 'synthetic',
                exported_for: 'Morning brief model and local decision records',
                settings,
                model,
                decisions: model.decisions,
                records,
              }
              downloadText(
                'synthetic-brief-' + day + '.json',
                JSON.stringify(body, null, 2),
                'application/json',
              )
              announce('Brief and decisions saved as a file on this device. Nothing was sent.')
            }}
          >
            Brief and decisions (JSON)
          </Button>
          <Button
            data-testid="export-json"
            icon={<Download size={16} aria-hidden="true" />}
            disabled={!built.snap}
            onClick={() => {
              if (!built.snap) return
              const body = exportSnapshot(built.snap, settings.filters, [])
              downloadText(
                'synthetic-tables-' + day + '.json',
                JSON.stringify(body, null, 2),
                'application/json',
              )
              announce('All tables saved as a file on this device. Nothing was sent.')
            }}
          >
            All tables (JSON)
          </Button>
          <Button
            data-testid="export-csv"
            icon={<Download size={16} aria-hidden="true" />}
            disabled={!built.tables}
            onClick={() => {
              downloadText('synthetic-' + table + '-' + day + '.csv', csv(rows), 'text/csv;charset=utf-8')
              announce('Table ' + table + ' saved as CSV on this device. Nothing was sent.')
            }}
          >
            This table (CSV)
          </Button>
        </div>
      </Card>
      <Card title="Raw tables">
        {built.error ? (
          <p className="dr-muted">
            <Info size={14} aria-hidden="true" /> Tables are not available for this scenario yet (
            {built.error}).
          </p>
        ) : (
          <>
            <Select<TableName>
              label="Table"
              testid="table-select"
              value={table}
              options={tableNames.map((t) => ({ value: t, label: t + ' (' + built.tables![t].length + ')' }))}
              onChange={setTable}
            />
            <p className="dr-muted">{dictionary[table]}</p>
            <p className="dr-muted">
              {rows.length === 0
                ? 'No rows for the current filter.'
                : 'Showing ' +
                  shown.length +
                  ' of ' +
                  rows.length +
                  ' rows. Empty cells are unknown, not zero.'}
            </p>
            {rows.length > 0 && rawBox.edges.right && (
              <p className="dr-muted dr-scroll-hint" data-testid="scroll-hint">
                Scroll sideways for more columns ({columns.length} in total).
              </p>
            )}
            {rows.length > 0 && (
              <Fade edges={rawBox.edges}>
                <div
                  ref={rawBox.ref}
                  className="dr-scroll dr-scroll-tall"
                  tabIndex={0}
                  role="region"
                  aria-label={'Table ' + table + ', ' + columns.length + ' columns'}
                >
                  <table className="dr-table dr-table-raw" data-testid="raw-table">
                    <thead>
                      <tr>
                        {columns.map((c) => (
                          <th key={c} scope="col">
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {shown.map((r, i) => (
                        <tr key={i}>
                          {columns.map((c) => (
                            <td key={c}>{stringify(r[c])}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Fade>
            )}
          </>
        )}
      </Card>
      <p className="dr-muted dr-foot">
        <FlaskConical size={14} aria-hidden="true" /> Scenario {settings.mode}, report day {day}, read at{' '}
        {String(settings.clock).padStart(2, '0')}:00.
      </p>
    </>
  )
}

// ---------- sample-file import ----------
type Check =
  | { kind: 'idle' }
  | { kind: 'ok'; name: string; rows: SampleRow[]; warnings: string[] }
  | { kind: 'error'; name: string; errors: ValidationError[] }
function ImportTab() {
  const { whatIf, announce, go } = useV3()
  const [text, setText] = useState('')
  const [name, setName] = useState('')
  const [check, setCheck] = useState<Check>({ kind: 'idle' })
  const [applied, setApplied] = useState<string[]>([])
  const labels = useScopeLabels()
  const nameOf = (id: string) => labels[id] ?? id
  function run(body: string, label: string) {
    const result = validateSampleFile(body)
    setApplied([])
    if (result.ok) setCheck({ kind: 'ok', name: label, rows: result.rows, warnings: result.warnings })
    else setCheck({ kind: 'error', name: label, errors: result.errors })
    announce(
      result.ok
        ? 'File accepted: ' + result.rows.length + (result.rows.length === 1 ? ' row' : ' rows') + ' ready.'
        : 'File rejected with ' +
            result.errors.length +
            (result.errors.length === 1 ? ' error.' : ' errors.'),
    )
  }
  async function onFile(file: File | undefined) {
    if (!file) return
    setName(file.name)
    const body = await file.text()
    setText(body)
    run(body, file.name)
  }
  function apply() {
    if (check.kind !== 'ok') return
    const knobs = toKnobs(check.rows) as Partial<Record<Case, Knobs>>
    const ids = Object.keys(knobs) as Case[]
    for (const id of ids) whatIf(id, knobs[id] ?? null)
    setApplied(ids)
    announce('Applied as what-ifs for ' + ids.map(nameOf).join(', ') + '. Reset them under Scenarios.')
  }
  return (
    <div className="dr-body" data-testid="import-sample">
      <Card
        title="Sample-file import"
        note="Accepts only the labelled synthetic sample format. The file is checked in this browser; nothing is uploaded or sent anywhere."
      >
        <div className="dr-actions">
          <Button
            data-testid="import-download"
            icon={<Download size={16} aria-hidden="true" />}
            onClick={() => downloadText('synthetic-sample-file.json', sampleFile(), 'application/json')}
          >
            Download sample file
          </Button>
          <Button data-testid="import-use-sample" onClick={() => setText(sampleFile())}>
            Paste the sample below
          </Button>
        </div>
        <label className="dr-file">
          <span>Choose a local file (JSON){name ? ': ' + name : ''}</span>
          <input
            type="file"
            accept=".json,application/json"
            data-testid="import-file"
            onChange={(e) => {
              void onFile(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
        <label className="dr-field dr-field-wide">
          <span>Or paste the file content</span>
          <textarea
            data-testid="import-text"
            rows={8}
            spellCheck={false}
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setName('')
            }}
          />
        </label>
        <div className="dr-actions">
          <Button
            variant="primary"
            data-testid="import-check"
            disabled={!text.trim()}
            aria-describedby={!text.trim() ? 'import-check-why' : undefined}
            onClick={() => run(text, name || 'Pasted text')}
          >
            Check file
          </Button>
          {!text.trim() && (
            <span className="dr-muted" id="import-check-why">
              Paste content or choose a file first.
            </span>
          )}
        </div>
      </Card>
      {check.kind === 'error' && (
        <UCard className="dr-card dr-errors" tone="bad" stripe role="alert" data-testid="import-errors">
          <h2>
            <ShieldAlert size={18} aria-hidden="true" /> File rejected: {check.name}
          </h2>
          <p className="dr-muted">Nothing was applied. Fix these points and check again.</p>
          <ul className="dr-list">
            {check.errors.map((e, i) => (
              <li key={i}>
                <code>{e.path}</code> {e.message}
              </li>
            ))}
          </ul>
        </UCard>
      )}
      {check.kind === 'ok' && (
        <UCard className="dr-card" tone="good" stripe data-testid="import-ok">
          <h2>
            <CheckCircle2 size={18} aria-hidden="true" /> File accepted: {check.name}
          </h2>
          <p className="dr-muted">
            Rows replace the inputs of their scope as what-ifs. The same rules then recompute every decision.
          </p>
          <div className="dr-scroll" tabIndex={0} role="region" aria-label="Accepted rows">
            <table className="dr-table">
              <thead>
                <tr>
                  <th scope="col">Scope</th>
                  <th scope="col">Matched spend</th>
                  <th scope="col">Verified</th>
                  <th scope="col">Matched count</th>
                  <th scope="col">Mapping check</th>
                  <th scope="col">Mature</th>
                </tr>
              </thead>
              <tbody>
                {check.rows.map((r) => (
                  <tr key={r.scope_id}>
                    <td>{nameOf(r.scope_id)}</td>
                    <td>{eur(r.matched_spend)}</td>
                    <td>{r.verified_acquisitions}</td>
                    <td>{r.matched_count}</td>
                    <td>{r.mapping_check}</td>
                    <td>{r.cohort_mature ? 'Yes' : 'No'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {check.warnings.length > 0 && (
            <ul className="dr-list dr-warnings">
              {check.warnings.map((w, i) => (
                <li key={i}>
                  <Info size={14} aria-hidden="true" /> {w}
                </li>
              ))}
            </ul>
          )}
          <div className="dr-actions">
            <Button
              variant="primary"
              data-testid="import-apply"
              disabled={applied.length > 0}
              onClick={apply}
            >
              Apply as what-ifs
            </Button>
            {applied.length > 0 && (
              <Button data-testid="import-view" onClick={() => go('/')}>
                See the brief
              </Button>
            )}
          </div>
          {applied.length > 0 && <p className="dr-muted">Applied to {applied.map(nameOf).join(', ')}.</p>}
        </UCard>
      )}
    </div>
  )
}
