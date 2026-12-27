// Navigation (three destinations plus a quiet Data & rules link) and the shared page header.
//
// <Shell>{page}</Shell>            mounted once by App3 around every V3 page.
// <PageHeader title scope? filters? />  use at the top of a page: one h1, a scope line, the lens, market and
//   product filters, a clear control, the report line and one source-health chip. `filters={false}` hides the
//   filter controls (e.g. Data & rules).
import { markets, products, type Market, type Product } from '@shared/schema'
import { lensOptions, type Lens, type Tone } from '@shared/v3'
import { CheckSquare, ChevronDown, Database, LayoutGrid, Search, SlidersHorizontal } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useV3 } from './ctx'
import { Chip, Select } from './ui'

const destinations = [
  { to: '/', label: 'Brief', icon: LayoutGrid, testid: 'nav-brief' },
  { to: '/explore', label: 'Explore', icon: Search, testid: 'nav-explore' },
  { to: '/decisions', label: 'Decisions', icon: CheckSquare, testid: 'nav-decisions' },
] as const

function Logo() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden className="v3-logo">
      {[3, 7, 11, 15, 19].map((x, i) => (
        <rect key={x} x={x} y={[8, 4, 2, 5, 9][i]} width="2.4" height={[8, 16, 20, 14, 6][i]} rx="1.2" />
      ))}
    </svg>
  )
}

function active(path: string, to: string) {
  return to === '/' ? path === '/' : path === to || path.startsWith(to + '/')
}

export function Shell({ children }: { children: ReactNode }) {
  const { path, go, openId } = useV3()
  // While the decision panel is open the page behind it is inert: not focusable, clickable or announced.
  const behind = openId !== null ? ({ inert: '', 'aria-hidden': true } as Record<string, unknown>) : {}
  const link = (to: string, e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
    e.preventDefault()
    go(to)
  }
  const dataActive = active(path, '/data')
  return (
    <div className="v3 v3-app" {...behind}>
      <a
        className="v3-skip"
        href="#v3-main"
        onClick={(e) => (e.preventDefault(), document.getElementById('v3-main')?.focus())}
      >
        Skip to content
      </a>
      <aside className="v3-side" aria-label="Main">
        <div className="v3-brand">
          <Logo />
          <span>UA Signal Hub</span>
        </div>
        <nav className="v3-nav" aria-label="Destinations">
          {destinations.map((d) => (
            <a
              key={d.to}
              href={'#' + d.to}
              data-testid={d.testid}
              aria-current={active(path, d.to) ? 'page' : undefined}
              onClick={(e) => link(d.to, e)}
            >
              <d.icon size={18} aria-hidden />
              <span>{d.label}</span>
            </a>
          ))}
          <a
            className="v3-nav-data"
            href="#/data"
            data-testid="nav-data"
            aria-current={dataActive ? 'page' : undefined}
            onClick={(e) => link('/data', e)}
          >
            <Database size={18} aria-hidden />
            <span>Data &amp; rules</span>
          </a>
        </nav>
        <div className="v3-side-foot">
          <span
            className="v3-badge"
            data-testid="synthetic-badge"
            title="Version 3. Fictional data only. Nothing is connected or sent."
          >
            V3 · Fictional data
          </span>
        </div>
      </aside>
      <main id="v3-main" className="v3-main" tabIndex={-1}>
        {children}
      </main>
    </div>
  )
}

const marketOptions: { value: 'All' | Market; label: string }[] = [
  { value: 'All', label: 'All markets' },
  ...markets.map((m) => ({ value: m, label: m })),
]
const productOptions: { value: 'All' | Product; label: string }[] = [
  { value: 'All', label: 'All products' },
  ...products.map((p) => ({ value: p, label: p })),
]
const healthTone = (s: 'ok' | 'hold' | 'notice'): Tone =>
  s === 'hold' ? 'warn' : s === 'notice' ? 'neutral' : 'good'

export function PageHeader({
  title,
  scope,
  filters = true,
  children,
}: {
  title: string
  scope?: ReactNode
  filters?: boolean
  children?: ReactNode
}) {
  const { model, settings, setLens, setMarket, setProduct, clearFilters, go } = useV3()
  const [open, setOpen] = useState(false)
  const f = settings.filters
  const filtered = f.market !== 'All' || f.product !== 'All' || f.role !== 'All'
  const lensShort = lensOptions.find((l) => l.value === f.role)?.short ?? 'Whole team'
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])
  const h = model.health
  return (
    <header className="v3-head">
      <div className="v3-head-title">
        <h1>{title}</h1>
        {scope ? <p className="v3-head-scope">{scope}</p> : null}
      </div>
      <div className="v3-head-side">
        {filters ? (
          <>
            <button
              type="button"
              className="v3-filter-toggle"
              aria-expanded={open}
              aria-controls="v3-filters"
              onClick={() => setOpen((o) => !o)}
            >
              <SlidersHorizontal size={16} aria-hidden />
              <span className="v3-filter-toggle-text">
                {[lensShort, f.market !== 'All' ? f.market : '', f.product !== 'All' ? f.product : '']
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              <ChevronDown size={16} aria-hidden />
            </button>
            <div id="v3-filters" className={'v3-filters' + (open ? ' is-open' : '')}>
              <Select<Lens>
                label="View"
                hideLabel
                testid="lens-select"
                value={f.role}
                options={lensOptions.map((l) => ({ value: l.value, label: l.label }))}
                onChange={setLens}
                className="v3-f-lens"
              />
              <Select<'All' | Market>
                label="Market"
                hideLabel
                testid="market-select"
                value={f.market}
                options={marketOptions}
                onChange={setMarket}
              />
              <Select<'All' | Product>
                label="Product"
                hideLabel
                testid="product-select"
                value={f.product}
                options={productOptions}
                onChange={setProduct}
              />
              {filtered ? (
                <button type="button" className="v3-clear" data-testid="clear-filters" onClick={clearFilters}>
                  <span>Show whole team</span>
                </button>
              ) : null}
            </div>
          </>
        ) : null}
        <div className="v3-head-meta">
          <span className="v3-report">
            {model.reportLabel} · {model.readLabel}
          </span>
          <button
            type="button"
            className="v3-health"
            data-testid="health-chip"
            aria-label={'Source health: ' + h.label + '. Open details'}
            onClick={() => go('/data/sources')}
          >
            <Chip tone={healthTone(h.state)}>{h.label}</Chip>
          </button>
        </div>
        {children}
      </div>
    </header>
  )
}
