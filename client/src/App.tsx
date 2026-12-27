import { Btn, IconBtn, LinkButton, modeTitle, Note, Pick } from '@/components/Common'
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
import { HubContext, useHub, type Detail, type Hub, type Segment, type View } from '@/state/hub'
import { type Store } from '@/state/storage'
import { Actions } from '@/views/Actions'
import { Brief, Signals } from '@/views/Brief'
import { Channels, Market, Matrix } from '@/views/Channels'
import { DataQA } from '@/views/DataQA'
import { Details } from '@/views/Details'
import { Lab } from '@/views/Lab'
import { activeActions } from '@shared/decisions'
import { belongs, days, formatDay, scopeFor, scopeRoles } from '@shared/domain'
import { calculateSignals, scopedHistories } from '@shared/engine'
import { getSnapshot } from '@shared/fixtures'
import {
  defaults,
  initial,
  markets,
  products,
  roles,
  type Filters,
  type Persisted,
  type Settings,
} from '@shared/schema'
import { type TableName } from '@shared/tables'
import {
  Activity,
  AudioLines,
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  CheckCheck,
  ChevronRight,
  CircleHelp,
  ClipboardCheck,
  Database,
  FlaskConical,
  Globe2,
  Grid2X2,
  Layers3,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  SlidersHorizontal,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useLocation } from 'wouter'

const screens: Record<View, { label: string; icon: LucideIcon; component: () => JSX.Element }> = {
  today: { label: 'Today', icon: LayoutDashboard, component: Brief },
  signals: { label: 'Signal Explorer', icon: Activity, component: Signals },
  actions: { label: 'Actions & Experiments', icon: ClipboardCheck, component: Actions },
  channels: { label: 'Channels', icon: ChartNoAxesCombined, component: Channels },
  matrix: { label: 'Cross-channel Matrix', icon: Grid2X2, component: Matrix },
  market: { label: 'Market & Context', icon: Globe2, component: Market },
  lab: { label: 'Scenario Lab', icon: FlaskConical, component: Lab },
  data: { label: 'Data & QA', icon: Database, component: DataQA },
}
const groups: [string, View[]][] = [
  ['Workspace', ['today', 'signals', 'actions']],
  ['Intelligence', ['channels', 'matrix', 'market']],
  ['Simulation', ['lab', 'data']],
]
function Navigation() {
  const { view, go, signals, open, setSegment, cfg, storage, saving, locked } = useHub()
  const { isMobile, state, toggleSidebar, setOpenMobile } = useSidebar()
  const collapsed = !isMobile && state === 'collapsed'
  const navTo = (v: View) => {
    if (v === 'signals') setSegment('All')
    go(v)
    setOpenMobile(false)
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
        <SidebarContent className="nav-content">
          <nav aria-label="Main navigation">
            {groups.map(([label, views]) => (
              <SidebarGroup key={label} className="nav-group">
                <div className="nav-cap">{label}</div>
                <SidebarMenu>
                  {views.map((v) => {
                    const { icon: Icon, label } = screens[v],
                      count = v === 'signals' ? signals.length : 0
                    return (
                      <SidebarMenuItem key={v}>
                        <button
                          className="nav-link"
                          aria-current={v === view ? 'page' : undefined}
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
                  })}
                </SidebarMenu>
              </SidebarGroup>
            ))}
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
              title="Change simulation"
              aria-label="Change simulation"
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
                        ? 'Saved locally'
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
function Header() {
  const { filters: f, setFilters, cfg, reset, open } = useHub()
  const { toggleSidebar } = useSidebar()
  const [show, setShow] = useState(false)
  const changed = JSON.stringify(f) !== JSON.stringify(defaults)
  const daysOptions = useMemo(
    () => [...days].reverse().map((day) => ({ value: day, label: formatDay(day, false, true) })),
    [],
  )
  return (
    <>
      <header className={'topbar' + (show ? ' mobile-filters' : '')}>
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
            label="Role"
            icon={Users}
            value={f.role}
            options={[{ value: 'All', label: 'All roles' }, ...roles]}
            onPick={(role) => setFilters({ role })}
          />
          <Pick
            label="Replay date"
            icon={CalendarDays}
            value={f.day}
            options={daysOptions}
            onPick={(day) => setFilters({ day })}
          />
          {changed && (
            <button
              data-testid="reset-filters"
              className="textlink reset-link"
              onClick={() => setFilters(defaults)}
            >
              <RotateCcw size={14} />
              Reset
            </button>
          )}
        </div>
        <div className="system-info">
          <span
            className="demo-marker"
            title="All records and decisions are simulated. No live systems are connected."
          >
            <span className="live-dot" />
            SYNTHETIC DATA <i>·</i> NOT CONNECTED
          </span>
          <UndoControls />
          <IconBtn
            icon={CircleHelp}
            label="How to use this demo"
            onClick={() => open({ type: 'guide' })}
            className="desktop-help"
          />
        </div>
        {changed && !show && (
          <button data-testid="phone-filter-summary" className="phone-summary" onClick={() => setShow(true)}>
            {f.market} · {f.product} · {f.role} · {formatDay(f.day)}
          </button>
        )}
      </header>
      {(cfg.mode !== 'meeting' || Object.keys(cfg.tweaks).length > 0 || cfg.clock !== 8) && (
        <div className="applied-strip">
          <span>
            <FlaskConical size={15} />
            {modeTitle(cfg.mode)}
            {Object.keys(cfg.tweaks).length > 0 ? ' · Modified inputs' : ''} ·{' '}
            {String(cfg.clock).padStart(2, '0')}:00
          </span>
          <LinkButton end={false} id="reset-replay" onClick={reset}>
            Restore meeting demo
          </LinkButton>
        </div>
      )}
    </>
  )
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
  const fresh = useRef(!store.pendingSettings)
  const timer = useRef<number>()
  const cfg = state.settings,
    filters = cfg.filters
  const snapshot = useMemo(() => getSnapshot(cfg), [cfg, nonce])
  const histories = useMemo(() => scopedHistories(snapshot, filters), [snapshot, filters])
  const signals = useMemo(() => calculateSignals(snapshot, snapshot.asOf, filters), [snapshot, filters])
  const actions = useMemo(
    () => activeActions(state.actions, snapshot, filters),
    [state.actions, snapshot, filters],
  )
  useLayoutEffect(() => {
    if (fresh.current) {
      fresh.current = false
      return
    }
    if (locked) return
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
    document.title = (view === 'today' ? 'Daily brief' : screens[view].label) + ' | UA Signal Hub'
    window.scrollTo(0, 0)
  }, [view])
  function announce(text: string) {
    setMessage(text)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMessage(''), 6000)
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
      if (mode !== 'meeting' && mode !== 'baseline') {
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
    announce('Meeting data restored. Saved decisions are unchanged.')
  }
  function run() {
    const snap = getSnapshot(cfg)
    const result = calculateSignals(snap, snap.asOf, filters, { cooldown: true })
    rerun((x) => x + 1)
    announce(
      'Recalculated ' +
        formatDay(snap.day) +
        ': ' +
        result.length +
        ' signals · ' +
        result.filter((s) => s.queue === 'Integrity').length +
        ' on hold. No live actions.',
    )
  }
  const hub: Hub = {
    view,
    go,
    cfg,
    filters,
    setFilters,
    change,
    reset,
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
    lab: (id) => {
      change({ mode: id, focus: id, clock: 8, filters: defaults })
      go('lab')
    },
    explore: (q = 'All') => {
      setSegment(q)
      go('signals')
    },
  }
  const Screen = screens[view].component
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
              <main id="workspace" tabIndex={-1}>
                {locked && (
                  <Note kind="red">
                    {saveError ||
                      'Saved data is invalid. Local changes are paused to protect the original history.'}
                    {store.corrupt && !saveError && <Btn onClick={recover}>Archive and start clean</Btn>}
                  </Note>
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
