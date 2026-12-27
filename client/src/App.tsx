import { Btn, IconBtn, LinkButton, modeTitle, Note, Pick, Segments } from '@/components/Common'
import { LayoutProvider, UndoControls } from '@/components/Tiles'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarProvider,
  useSidebar,
} from '@/components/ui/sidebar'
import {
  download,
  HubContext,
  useHub,
  type Detail,
  type Hub,
  type Origin,
  type Segment,
  type Tour as TourState,
  type View,
} from '@/state/hub'
import { type Store } from '@/state/storage'
import { Actions } from '@/views/Actions'
import { Market } from '@/views/Channels'
import { DataQA } from '@/views/DataQA'
import { Details } from '@/views/Details'
import { Explore } from '@/views/Explore'
import { Lab } from '@/views/Lab'
import { Today } from '@/views/Today'
import { Tour } from '@/views/Tour'
import { activeActions } from '@shared/decisions'
import { belongs, days, formatDay, ownerName, scopeFor, scopeRoles, shift } from '@shared/domain'
import { calculateSignals, evidenceChanged, scopedHistories, type Signal } from '@shared/engine'
import { getSnapshot } from '@shared/fixtures'
import {
  defaults,
  initial,
  markets,
  products,
  roles,
  type Case,
  type Filters,
  type History,
  type Knobs,
  type Persisted,
  type Settings,
  type Snapshot,
} from '@shared/schema'
import { buildStory, dayName, readLine, reportLine, teamBrief, type Story } from '@shared/story'
import { type TableName } from '@shared/tables'
import { guidedFor } from '@shared/whatif'
import {
  ArrowLeft,
  AudioLines,
  BookOpen,
  CalendarDays,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  Database,
  FlaskConical,
  Globe2,
  Layers3,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Search,
  SlidersHorizontal,
  UserRound,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useLocation } from 'wouter'

type Nav = { view: View; label: string; icon: LucideIcon; also?: View }
// Four everyday destinations. The lab and the raw data tables sit in one collapsed Advanced group.
const main: Nav[] = [
  { view: 'today', label: 'Today', icon: LayoutDashboard },
  { view: 'signals', label: 'Explore signals', icon: Search, also: 'matrix' },
  { view: 'actions', label: 'My work', icon: ClipboardCheck },
  { view: 'market', label: 'Market & channels', icon: Globe2, also: 'channels' },
]
const advanced: Nav[] = [
  { view: 'lab', label: 'Scenario Lab', icon: FlaskConical },
  { view: 'data', label: 'Data & QA', icon: Database },
]
const titles: Record<View, string> = {
  today: 'Today',
  signals: 'Explore signals',
  matrix: 'Compare metrics',
  actions: 'My work',
  market: 'Market & channels',
  channels: 'Channel dashboards',
  lab: 'Scenario Lab',
  data: 'Data & QA',
}
function Navigation() {
  const { view, go, signals, open, setSegment, cfg, storage, saving, locked, tour } = useHub()
  const { isMobile, state, toggleSidebar, setOpenMobile } = useSidebar()
  const collapsed = !isMobile && state === 'collapsed'
  const inAdvanced = advanced.some((n) => n.view === view)
  const [more, setMore] = useState(inAdvanced)
  useEffect(() => {
    if (inAdvanced) setMore(true)
  }, [inAdvanced])
  const navTo = (v: View) => {
    if (v === 'signals') setSegment('All')
    go(v)
    setOpenMobile(false)
  }
  const link = ({ view: v, label, icon: Icon, also }: Nav) => {
    // The count describes the real brief, so it stays as it was while the demo tries a hypothetical.
    const count = v === 'signals' ? (tour ? tour.count : signals.length) : 0
    return (
      <SidebarMenuItem key={v}>
        <button
          className="nav-link"
          aria-current={v === view || also === view ? 'page' : undefined}
          aria-label={label}
          title={label}
          data-testid={'nav-' + v}
          onClick={() => navTo(v)}
        >
          <Icon size={18} />
          <span>{label}</span>
          {count > 0 && <strong>{count}</strong>}
        </button>
      </SidebarMenuItem>
    )
  }
  return (
    <Sidebar collapsible="icon">
      <div className={'nav-inner' + (collapsed ? ' minimised' : '')}>
        <SidebarHeader className="nav-brand">
          <button
            title="UA Signal Hub"
            aria-label="UA Signal Hub home"
            data-testid="brand-home"
            onClick={() => navTo('today')}
          >
            <AudioLines aria-hidden="true" size={31} strokeWidth={2.4} />
            {!collapsed && <span>UA Signal Hub</span>}
          </button>
          {isMobile && <IconBtn label="Close navigation" icon={X} onClick={toggleSidebar} />}
        </SidebarHeader>
        {!collapsed && !isMobile && (
          <div className="nav-marker">
            <Marker />
          </div>
        )}
        <SidebarContent className="nav-content">
          <nav aria-label="Main navigation">
            <SidebarGroup className="nav-group">
              <SidebarMenu>{main.map(link)}</SidebarMenu>
            </SidebarGroup>
            <SidebarGroup className="nav-group nav-advanced">
              {!collapsed && (
                <button
                  className="nav-cap nav-toggle"
                  aria-expanded={more}
                  aria-controls="nav-advanced"
                  data-testid="nav-advanced"
                  onClick={() => setMore(!more)}
                >
                  <Wrench size={13} />
                  Advanced
                  {more ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>
              )}
              {(more || collapsed) && (
                <div id="nav-advanced">
                  <SidebarMenu>{advanced.map(link)}</SidebarMenu>
                </div>
              )}
            </SidebarGroup>
          </nav>
        </SidebarContent>
        <SidebarFooter className="nav-foot">
          <button
            className="nav-link"
            data-testid="guide"
            title="Demo guide"
            aria-label="Demo guide"
            onClick={() => {
              setOpenMobile(false)
              open({ type: 'guide' })
            }}
          >
            <BookOpen size={18} />
            <span>Demo guide</span>
            <ChevronRight className="nav-right" size={14} />
          </button>
          <div className="nav-state">
            <button
              data-testid="active-mode"
              onClick={() => navTo('lab')}
              title={
                cfg.mode === 'meeting'
                  ? 'Meeting demo is the built-in example brief for ' +
                    dayName(defaults.day, true) +
                    '. Open Scenario Lab to try a what-if.'
                  : 'Open Scenario Lab'
              }
              aria-label={'Scenario: ' + modeTitle(cfg.mode) + '. Open Scenario Lab'}
            >
              <FlaskConical size={19} />
              <div>
                <b>{modeTitle(cfg.mode)}</b>
                <small>
                  {locked
                    ? 'Saving paused'
                    : saving
                      ? 'Saving locally…'
                      : storage === 'browser'
                        ? 'Saved in this browser'
                        : storage === 'tab'
                          ? 'This tab only'
                          : 'Session only'}
                </small>
              </div>
            </button>
            {!isMobile && (
              <IconBtn
                label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
                icon={collapsed ? PanelLeftOpen : PanelLeftClose}
                onClick={toggleSidebar}
              />
            )}
          </div>
        </SidebarFooter>
      </div>
    </Sidebar>
  )
}
const roleOptions = [
  { value: 'All' as const, label: 'Whole team' },
  ...roles.map((r) => ({ value: r, label: ownerName[r] })),
]
// The one persistent boundary marker. It sits under the brand, or in the header when the sidebar is closed.
function Marker() {
  return (
    <span
      className="demo-marker"
      data-testid="synthetic-marker"
      title="All records and decisions are simulated. No live systems are connected."
    >
      <span className="live-dot" />
      <span className="marker-text">
        <span>SYNTHETIC DATA</span> <i>·</i> <span>NOT CONNECTED</span>
      </span>
    </span>
  )
}
function Header() {
  const { filters: f, setFilters, cfg, restore, related, setRelated, tour, snapshot } = useHub()
  const { toggleSidebar, isMobile, state } = useSidebar()
  const docked = !isMobile && state !== 'collapsed'
  const [show, setShow] = useState(false)
  const changed = JSON.stringify(f) !== JSON.stringify(defaults)
  // The role is a point of view, not a filter: Reset filters leaves it alone.
  const scoped = f.market !== 'All' || f.product !== 'All' || f.day !== defaults.day
  // A replay swaps the whole data set. A what-if changes inputs or the read time of the meeting demo.
  const replay = cfg.mode !== 'meeting'
  const touched = Object.values(cfg.tweaks).filter((k) => Object.keys(k ?? {}).length > 0).length
  // Both role views are counted, so the toggle says up front whether switching changes the list.
  const counts = useMemo(
    () => ({ mine: compute(snapshot, f, false).length, related: compute(snapshot, f, true).length }),
    [snapshot, f],
  )
  const daysOptions = useMemo(
    () => [...days].reverse().map((day) => ({ value: day, label: dayName(day, true) })),
    [],
  )
  const chips: [string, string, Partial<Filters>][] = [
    ...(f.role !== 'All'
      ? [['role', 'Working as: ' + ownerName[f.role], { role: 'All' }] as [string, string, Partial<Filters>]]
      : []),
    ...(f.market !== 'All'
      ? [['market', 'Market: ' + f.market, { market: 'All' }] as [string, string, Partial<Filters>]]
      : []),
    ...(f.product !== 'All'
      ? [['product', 'Product: ' + f.product, { product: 'All' }] as [string, string, Partial<Filters>]]
      : []),
    ...(f.day !== defaults.day
      ? [
          ['day', 'Report day: ' + formatDay(f.day), { day: defaults.day }] as [
            string,
            string,
            Partial<Filters>,
          ],
        ]
      : []),
  ]
  return (
    <>
      <header className={'topbar v2' + (show ? ' mobile-filters' : '')}>
        <div className="phone-row">
          <IconBtn icon={Menu} label="Open navigation" onClick={toggleSidebar} />
          <b>UA Signal Hub</b>
          <IconBtn
            icon={SlidersHorizontal}
            label={show ? 'Hide filters' : 'Show filters'}
            onClick={() => setShow(!show)}
          />
        </div>
        <div className="scope-picks">
          <Pick
            label="Market"
            icon={Globe2}
            value={f.market}
            options={[{ value: 'All', label: 'All markets' }, ...markets]}
            onPick={(market) => setFilters({ market })}
          />
          <Pick
            label="Product"
            icon={Layers3}
            value={f.product}
            options={[{ value: 'All', label: 'All products' }, ...products]}
            onPick={(product) => setFilters({ product })}
          />
          <Pick
            label="Report date"
            prefix="Report"
            icon={CalendarDays}
            value={f.day}
            options={daysOptions}
            display={(d) => dayName(d)}
            onPick={(day) => setFilters({ day })}
          />
          <span
            className={'report-line' + (cfg.clock !== 8 ? ' moved' : '')}
            data-testid="report-line"
            title={
              cfg.clock !== 8
                ? 'What-if: the same report read at ' +
                  String(cfg.clock).padStart(2, '0') +
                  ':00 instead of 08:00. ' +
                  (replay ? 'Restore the meeting demo' : 'Undo the what-if') +
                  ' to go back.'
                : 'The report day is read the next morning, market local time'
            }
          >
            <Clock3 size={14} />
            <span className="sr-only">Report: {dayName(f.day)} · </span>
            <span className="read-time">
              <span>{readLine(f.day, cfg.clock).replace(/ local$/, '')}</span>
              <span className="read-local"> local</span>
            </span>
          </span>
          <Pick
            label="Working as"
            icon={UserRound}
            showLabel
            value={f.role}
            options={roleOptions}
            onPick={(role) => setFilters({ role })}
            id="select-role"
          />
        </div>
        <div className="system-info">
          <UndoControls />
        </div>
        {changed && !show && (
          <button data-testid="phone-filter-summary" className="phone-summary" onClick={() => setShow(true)}>
            {f.market} · {f.product} · {f.role === 'All' ? 'Whole team' : f.role} · {formatDay(f.day)}
          </button>
        )}
      </header>
      {((!tour && (chips.length > 0 || f.role !== 'All')) || !docked) && (
        <div className="context-bar" data-testid="context-bar">
          {!tour && chips.length > 0 && (
            <span className="scope-chips" aria-label="Active filters">
              {chips.map(([id, label, patch]) => (
                <button
                  key={id}
                  className="scope-chip"
                  data-testid={'chip-filter-' + id}
                  onClick={() => setFilters(patch)}
                  aria-label={id === 'role' ? 'Back to the whole team view' : 'Remove filter ' + label}
                  title={id === 'role' ? 'Back to the whole team view' : 'Remove this filter'}
                >
                  {label}
                  <X size={12} />
                </button>
              ))}
              {scoped && (
                <button
                  data-testid="reset-filters"
                  className="textlink reset-link"
                  title="Clears market, product and report day. Your role stays, and a what-if has its own undo."
                  onClick={() => setFilters({ ...defaults, role: f.role })}
                >
                  <RotateCcw size={13} />
                  Reset filters
                </button>
              )}
            </span>
          )}
          {!tour && f.role !== 'All' && (
            <span className="role-view">
              <Segments
                name="Role view"
                values={['mine', 'related'] as const}
                value={related ? 'related' : 'mine'}
                onPick={(v) => setRelated(v === 'related')}
                labels={{
                  mine: 'My responsibilities (' + counts.mine + ')',
                  // Equal counts mean the same list, and the label says so before the click.
                  related:
                    'All related signals (' +
                    (counts.related === counts.mine ? 'same ' : '') +
                    counts.related +
                    ')',
                }}
              />
            </span>
          )}
          {!docked && <Marker />}
        </div>
      )}
      {!tour && (cfg.mode !== 'meeting' || touched > 0 || cfg.clock !== 8) && (
        <div className={'applied-strip' + (replay ? '' : ' whatif')} data-testid="applied-strip">
          <span>
            <FlaskConical size={15} />
            {replay ? (
              <>
                {cfg.mode === 'baseline'
                  ? modeTitle(cfg.mode)
                  : 'Isolated replay: ' +
                    scopeFor(cfg.mode as Case).title +
                    ' (' +
                    scopeFor(cfg.mode as Case).market +
                    ' ' +
                    scopeFor(cfg.mode as Case).product +
                    ')'}
                {touched > 0 ? ' · what-if inputs applied' : ''}
                {cfg.clock !== 8 ? ' · read at ' + String(cfg.clock).padStart(2, '0') + ':00' : ''}
              </>
            ) : (
              <>
                <b>What-if applied:</b>{' '}
                {[
                  touched > 0 ? 'changed inputs for ' + touched + (touched === 1 ? ' case' : ' cases') : '',
                  cfg.clock !== 8
                    ? 'read at ' + String(cfg.clock).padStart(2, '0') + ':00 instead of 08:00'
                    : '',
                ]
                  .filter(Boolean)
                  .join(', ')}
                . Results that depend on it are hypothetical until you undo it.
              </>
            )}
          </span>
          <LinkButton end={false} id="reset-replay" onClick={restore}>
            {replay ? 'Restore meeting demo' : 'Undo what-if'}
          </LinkButton>
        </div>
      )}
    </>
  )
}
const screens: Record<View, () => JSX.Element> = {
  today: Today,
  signals: Explore,
  matrix: Explore,
  actions: Actions,
  market: Market,
  channels: Market,
  lab: Lab,
  data: DataQA,
}
function compute(snapshot: Snapshot, filters: Filters, related: boolean) {
  const role = filters.role
  // "All related signals" keeps every signal in the role's product area, not only its own checks.
  if (role !== 'All' && related)
    return calculateSignals(snapshot, snapshot.asOf, { ...filters, role: 'All' }).filter((s) =>
      scopeRoles(s.scope).includes(role),
    )
  return calculateSignals(snapshot, snapshot.asOf, filters)
}
export default function App({ store }: { store: Store }) {
  const [path, navigate] = useLocation()
  const view: View = Object.hasOwn(screens, path.slice(1)) ? (path.slice(1) as View) : 'today'
  const [state, setState] = useState<Persisted>(store.state)
  const [saving, setSaving] = useState(false)
  const [locked, setLocked] = useState(store.corrupt || store.failed)
  const [saveError, setSaveError] = useState(
    store.failed ? 'Saved decisions could not be read. The stored file is untouched.' : '',
  )
  const [segment, setSegment] = useState<Segment>('All')
  const [table, setTable] = useState<TableName>('source_health')
  const [detail, open] = useState<Detail | null>(null)
  const [message, setMessage] = useState('')
  const [nonce, rerun] = useState(0)
  const [related, setRelated] = useState(false)
  const [tour, setTour] = useState<TourState | null>(null)
  const [origin, setOrigin] = useState<Origin | null>(null)
  const [labTab, setLabTab] = useState<'Guided' | 'All scenarios'>('Guided')
  const [refreshed, setRefreshed] = useState('')
  const runs = useRef(0)
  const fresh = useRef(!store.pendingSettings)
  const timer = useRef<number>()
  const cfg = state.settings,
    filters = cfg.filters
  const snapshot = useMemo(() => getSnapshot(cfg), [cfg, nonce])
  const histories = useMemo(() => scopedHistories(snapshot, filters), [snapshot, filters])
  const signals = useMemo(() => compute(snapshot, filters, related), [snapshot, filters, related])
  const actions = useMemo(
    () => activeActions(state.actions, snapshot, filters),
    [state.actions, snapshot, filters],
  )
  const stories = useMemo(() => new Map<string, Story>(), [snapshot])
  const enough = histories.some((h) => !!h.days[shift(filters.day, -21)])
  useLayoutEffect(() => {
    if (fresh.current) {
      fresh.current = false
      return
    }
    // The 90-second demo borrows the controls. Nothing it changes is written to storage.
    if (locked || tour) return
    let active = true
    setSaving(true)
    store
      .save(state)
      .catch((e) => {
        setSaveError(e.message || 'Unable to persist. Keep the tab open and export your work.')
        setLocked(true)
      })
      .finally(() => {
        if (active) setSaving(false)
      })
    return () => {
      active = false
    }
  }, [state.settings])
  useEffect(() => {
    open(null)
    document.title = titles[view] + ' | UA Signal Hub'
    window.scrollTo(0, 0)
    if (tour && view !== 'today') endTour(false)
  }, [view])
  // The refresh line describes one scope and one set of inputs, so it goes when either changes.
  useEffect(() => setRefreshed(''), [state.settings, related])
  function announce(text: string) {
    setMessage(text)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMessage(''), 5000)
  }
  function go(next: View) {
    open(null)
    navigate(next === 'today' ? '/' : '/' + next)
    window.scrollTo(0, 0)
  }
  function change(patch: Partial<Settings>) {
    setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }))
  }
  function setFilters(patch: Partial<Filters>) {
    setState((s) => {
      const next = { ...s.settings.filters, ...patch }
      const mode = s.settings.mode
      if (mode !== 'meeting' && mode !== 'baseline' && mode !== 'brief' && mode !== 'brief_baseline') {
        const active = scopeFor(mode)
        if (!belongs(active, next) || (next.role !== 'All' && !scopeRoles(active).includes(next.role)))
          return { ...s, settings: { ...s.settings, mode: 'meeting', focus: 'A', filters: next } }
      }
      return { ...s, settings: { ...s.settings, filters: next } }
    })
  }
  function reset() {
    change(initial)
    setSegment('All')
    setTable('source_health')
    setRelated(false)
    setOrigin(null)
    announce('Filters and inputs are back to the meeting demo. Saved reviews are unchanged.')
  }
  // Fixture controls only: inputs, read time and replay. Filters stay as the user set them.
  function restore() {
    change({
      mode: 'meeting',
      clock: 8,
      tweaks: {},
      focus: 'A',
      ...(origin ? { filters: origin.settings.filters } : {}),
    })
    announce('Meeting demo restored. Your filters and saved reviews are unchanged.')
  }
  function run() {
    const snap = getSnapshot(cfg)
    const result = compute(snap, filters, related)
    const count = (q: Signal['queue']) => result.filter((s) => s.queue === q).length
    const key = (list: Signal[]) => list.map((s) => s.id + s.signature).join('|')
    const same = key(result) === key(signals)
    runs.current += 1
    rerun((x) => x + 1)
    const summary =
      result.length +
      (result.length === 1 ? ' signal' : ' signals') +
      ': ' +
      count('Review') +
      ' to review, ' +
      count('Integrity') +
      (count('Integrity') === 1 ? ' data issue, ' : ' data issues, ') +
      count('Watch') +
      ' watch only'
    setRefreshed(
      'Simulated refresh ' +
        runs.current +
        ' · ' +
        reportLine(snap.day, cfg.clock).replace('Report: ', 'report ') +
        ' · ' +
        summary +
        ' · ' +
        (same ? 'no change since the last run' : 'updated') +
        '. Nothing is scheduled or live.',
    )
    announce('Brief recalculated for ' + formatDay(snap.day) + ': ' + summary + '. No live refresh.')
  }
  function storyOf(s: Signal, h?: History) {
    if (h) return buildStory(s, h)
    const id = s.id + '|' + s.signature
    const hit = stories.get(id)
    if (hit) return hit
    const hist =
      snapshot.histories.find((x) => x.scope.id === s.scope.id && x.days[s.report_date]) ??
      getSnapshot({
        ...initial,
        mode: s.scope.id,
        focus: s.scope.id,
        filters: { ...defaults, day: s.report_date },
      }).histories[0]
    const story = buildStory(s, hist)
    stories.set(id, story)
    return story
  }
  function statusOf(s: Signal) {
    const a = actions.find((x) => x.signal_id === s.id)
    return !a ? 'Not reviewed' : evidenceChanged(a, s) ? a.status + ' · evidence changed since' : a.status
  }
  function whatIf(id: Case, knobs: Knobs | null, clock?: number) {
    const tweaks = { ...cfg.tweaks }
    if (knobs) tweaks[id] = knobs
    else delete tweaks[id]
    change({ focus: id, tweaks, clock: clock ?? 8 })
  }
  function endTour(home = true) {
    if (!tour) return
    // Filters and inputs come back. A role picked during the demo is a real choice, so it stays.
    change({ ...tour.prior, filters: { ...tour.prior.filters, role: filters.role } })
    setTour(null)
    open(null)
    if (home) go('today')
    announce('Demo closed. Your filters and inputs are back as they were. No review was created.')
  }
  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text)
      announce(what + ' copied to the clipboard. Nothing was sent.')
    } catch {
      try {
        const area = document.createElement('textarea')
        area.value = text
        area.setAttribute('readonly', '')
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        const ok = document.execCommand('copy')
        area.remove()
        if (!ok) throw Error('blocked')
        announce(what + ' copied to the clipboard. Nothing was sent.')
      } catch {
        download('synthetic-team-brief-' + filters.day + '.txt', text, 'text/plain;charset=utf-8')
        announce('Clipboard is not available here, so the ' + what.toLowerCase() + ' was downloaded instead.')
      }
    }
  }
  const hub: Hub = {
    view,
    go: (next) => {
      if (tour && next !== 'today') endTour(false)
      go(next)
    },
    cfg,
    filters,
    setFilters,
    change,
    reset,
    restore,
    related,
    setRelated,
    storyOf,
    statusOf,
    enough,
    whatIf,
    origin,
    back: () => {
      if (!origin) return go('today')
      change(origin.settings)
      const to = origin.view
      setOrigin(null)
      go(to)
      announce('Back where you were. Inputs and filters restored. Saved reviews are unchanged.')
    },
    tour,
    setTour,
    startTour: () => {
      open(null)
      setTour({ step: 0, prior: cfg, count: signals.length })
      change({ ...initial, filters: { ...defaults, role: filters.role } })
      go('today')
    },
    endTour: () => endTour(),
    refreshed,
    brief: () =>
      teamBrief(signals, (s) => storyOf(s), {
        day: filters.day,
        clock: cfg.clock,
        filters,
        status: statusOf,
        enoughHistory: enough,
      }),
    copy,
    snapshot,
    histories,
    signals,
    actions,
    state,
    segment,
    setSegment,
    table,
    setTable,
    open,
    run,
    message,
    announce,
    saving,
    saveActions: async (actions) => {
      setSaving(true)
      try {
        await store.save({ ...state, actions }, false, true)
        setState((s) => ({ ...s, actions }))
      } catch (e) {
        setSaveError(e instanceof Error ? e.message : 'The review could not be written.')
        setLocked(true)
        throw e
      } finally {
        setSaving(false)
      }
    },
    inspect: (signal) => open({ type: 'signal', signal }),
    locked,
    storage: store.kind,
    lab: (id, advanced = false) => {
      if (view !== 'lab') setOrigin({ view, settings: cfg, widened: false })
      setLabTab(guidedFor(id) && !advanced ? 'Guided' : 'All scenarios')
      change({ focus: id, clock: 8 })
      go('lab')
    },
    labTab,
    setLabTab,
    explore: (q = 'All') => {
      setSegment(q)
      go('signals')
    },
  }
  const Screen = view === 'today' && tour ? Tour : screens[view]
  async function recover() {
    try {
      await store.save(state, true)
      setLocked(false)
      setSaveError('')
      announce('Unreadable data archived. A clean workspace is active.')
    } catch {
      setSaveError('The original remains untouched. Export this session and retry.')
    }
  }
  return (
    <HubContext.Provider value={hub}>
      <LayoutProvider>
        <button type="button" className="skip" onClick={() => document.getElementById('workspace')?.focus()}>
          Skip to content
        </button>
        <SidebarProvider
          style={{ '--sidebar-width': '226px', '--sidebar-width-icon': '72px' } as CSSProperties}
        >
          <div className="app-shell flex w-full">
            <Navigation />
            <div className="workspace">
              <Header />
              <main id="workspace" tabIndex={-1} className={'view-' + view}>
                {locked && (
                  <Note kind="red">
                    {saveError ||
                      'Saved data is invalid. Local changes are paused to protect the original history.'}
                    {store.corrupt && !saveError && <Btn onClick={recover}>Archive and start clean</Btn>}
                  </Note>
                )}
                {view === 'data' && (
                  <button className="backlink" data-testid="back-today" onClick={() => go('today')}>
                    <ArrowLeft size={15} />
                    Back to today’s brief
                  </button>
                )}
                <Screen />
              </main>
            </div>
          </div>
        </SidebarProvider>
        <div role="status" aria-live="polite" className="notice-holder">
          {message && (
            <div className="notice">
              <CheckCheck size={17} />
              {message}
              <button type="button" aria-label="Dismiss notice" onClick={() => setMessage('')}>
                <X size={15} />
              </button>
            </div>
          )}
        </div>
        {detail && <Details detail={detail} />}
      </LayoutProvider>
    </HubContext.Provider>
  )
}
