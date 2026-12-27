import { Card } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { download, slug, useHub } from '@/state/hub'
import { formatDay, number } from '@shared/domain'
import { csv, sorted, type Row } from '@shared/tables'
import {
  Check,
  ChevronLeft,
  Database,
  Download,
  Ellipsis,
  Grid2X2,
  RotateCcw,
  Settings2,
  Undo2,
  X,
  type LucideIcon,
} from 'lucide-react'
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { Btn, GridTable, IconBtn, Note, Pick, type Column } from './Common'
import { type GraphType } from './Plots'

export type Presentation = {
  title: string
  type: GraphType
  format: 'Exact' | 'Compact'
  density: 'Comfortable' | 'Dense'
  labels: boolean
  sort: 'Oldest first' | 'Newest first'
  field: string
}
type Layout = { cols?: number; extra?: number; prefs?: Presentation }
type BoardState = Record<string, Layout>
const LayoutContext = createContext<{
  value: BoardState
  commit: (id: string, v: Layout) => void
  undo: () => void
  reset: () => void
  canUndo: boolean
}>(null!)
export function LayoutProvider({ children }: { children: ReactNode }) {
  const [stack, setStack] = useState<BoardState[]>([{}])
  const value = stack.at(-1)!
  const commit = (id: string, v: Layout) =>
    setStack((list) => [...list.slice(-30), { ...list.at(-1), [id]: v }])
  const undo = () => setStack((list) => (list.length > 1 ? list.slice(0, -1) : list))
  const reset = () => setStack((list) => (Object.keys(list.at(-1)!).length ? [...list, {}] : list))
  return (
    <LayoutContext.Provider value={{ value, commit, undo, reset, canUndo: stack.length > 1 }}>
      {children}
    </LayoutContext.Provider>
  )
}
export function UndoControls() {
  const { undo, reset, canUndo, value } = useContext(LayoutContext)
  if (!canUndo) return null
  return (
    <div className="layout-controls">
      <IconBtn label="Undo layout or view edit" icon={Undo2} onClick={undo} />
      {Object.keys(value).length > 0 && (
        <IconBtn label="Restore default layout" icon={Grid2X2} onClick={reset} />
      )}
    </div>
  )
}
export function Board({ children }: { children: ReactNode }) {
  return <div className="board">{children}</div>
}
type Dock = 'Source' | 'Edit visualization' | 'Export CSV'
type TileProps = {
  id: string
  title: string
  span?: number
  description?: string
  source: string
  rows: Row[] | ((p: Presentation) => Row[])
  right?: ReactNode
  defaultType?: GraphType
  className?: string
  typeOptions?: GraphType[]
  height?: number
  fields?: { value: string; label: string }[]
  field?: string
  metricName?: string
  aggregate?: string
  children: (config: { prefs: Presentation; extra: number; limit: number }) => ReactNode
}
export function Tile({
  id,
  title,
  span = 60,
  description,
  source,
  rows,
  right,
  defaultType = 'Table',
  typeOptions,
  fields,
  field,
  metricName,
  aggregate,
  children,
  className = '',
  height = 0,
}: TileProps) {
  const { snapshot, filters } = useHub()
  const { commit, value } = useContext(LayoutContext)
  const el = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    closeRef = useRef<HTMLButtonElement>(null)
  const [boardWidth, setBoardWidth] = useState(0)
  const [dock, setDock] = useState<Dock | null>(null)
  const [dockW, setDockW] = useState(400)
  const [draft, setDraft] = useState<Presentation | null>(null)
  const [preview, setPreview] = useState<{ width: number; extra: number } | null>(null)
  const [error, setError] = useState('')
  const history = value[id] ?? {}
  const base: Presentation = {
    title,
    labels: true,
    format: 'Exact',
    density: 'Comfortable',
    type: defaultType,
    sort: 'Oldest first',
    field: field ?? '',
  }
  const stored = history.prefs ? { ...history.prefs, title: history.prefs.title || title } : base
  const applied =
    fields && !fields.some((f) => f.value === stored.field) ? { ...stored, field: field ?? '' } : stored
  const prefs = dock === 'Edit visualization' && draft ? draft : applied
  const sourceRows = typeof rows === 'function' ? rows(applied) : rows
  const opts =
    typeOptions ?? (defaultType === 'Table' ? ['Table'] : (['Line', 'Columns', 'Table'] as GraphType[]))
  const desc = [
    formatDay(filters.day, false, true),
    filters.market === 'All' ? 'All markets' : filters.market,
    filters.product === 'All' ? 'All products' : filters.product,
    filters.role === 'All' ? 'All roles' : filters.role,
  ].join(' · ')
  const [exported, setExported] = useState(false)
  const baseSpan = boardWidth >= 968 ? span : 60
  const floor = Math.min(boardWidth, defaultType === 'Table' ? 340 : 325)
  const minSpan = Math.min(60, Math.max(1, Math.ceil(((floor + 16) * 60) / (boardWidth || 1100))))
  const columns = Math.min(60, Math.max(minSpan, history.cols ?? baseSpan))
  const extra = preview?.extra ?? history.extra ?? 0
  const scopedCols = dock ? 60 : columns
  const start = useRef<{
    x: number
    y: number
    width: number
    extra: number
    board: number
    origin: number
    scroll: number
  } | null>(null)
  function cancel() {
    start.current = null
    setPreview(null)
  }
  useLayoutEffect(() => {
    const parent = el.current!.parentElement!
    const measure = () => {
      const width = parent.clientWidth
      if (start.current && width !== start.current.board) cancel()
      setBoardWidth(width)
    }
    const ro = new ResizeObserver(measure)
    ro.observe(parent)
    measure()
    function blur() {
      cancel()
    }
    window.addEventListener('blur', blur)
    return () => {
      ro.disconnect()
      window.removeEventListener('blur', blur)
    }
  }, [])
  function current(e: PointerEvent) {
    const src = start.current
    if (!src) return
    const w = el.current!.parentElement!.clientWidth
    const bounds = el.current!.getBoundingClientRect()
    if (w !== src.board || Math.abs(bounds.x - src.origin) > 1) {
      cancel()
      return
    }
    const max = w - (bounds.x - el.current!.parentElement!.getBoundingClientRect().x) - 8
    return {
      width: Math.max(floor - 16, Math.min(max, src.width + e.clientX - src.x)),
      extra: Math.min(384, Math.max(0, src.extra + e.clientY - src.y + window.scrollY - src.scroll)),
    }
  }
  function resize(n: number, x: number) {
    const cols = Math.max(minSpan, Math.min(60, n)),
      newHeight = Math.max(0, Math.min(384, x))
    if (cols !== columns || newHeight !== (history.extra ?? 0))
      commit(id, { ...history, cols: cols === columns ? history.cols : cols, extra: newHeight })
  }
  function close() {
    setDraft(null)
    setDock(null)
    setError('')
    setTimeout(() => {
      trigger.current?.focus({ preventScroll: true })
      el.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    }, 0)
  }
  const set = (patch: Partial<Presentation>) => setDraft((d) => ({ ...(d ?? applied), ...patch }))
  const exportName = 'synthetic-' + slug(applied.title) + '-' + slug(desc) + '.csv'
  const show = (choice: Dock) => {
    setDraft(choice === 'Edit visualization' ? applied : null)
    setDock(choice)
    setExported(false)
    setTimeout(() => {
      closeRef.current?.focus({ preventScroll: true })
      el.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    }, 0)
  }
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (start.current) cancel()
        else if (dock) close()
      }
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [dock])
  const actions: [Dock, LucideIcon][] = [
    ['Source', Database],
    ['Edit visualization', Settings2],
    ['Export CSV', Download],
  ]
  const adjusted = !!history.cols || !!history.extra
  return (
    <div
      className={'tile-slot ' + (dock ? 'with-dock' : '') + (preview ? ' resizing' : '')}
      ref={el}
      style={
        {
          gridColumn: 'span ' + scopedCols,
          '--dock-w': Math.min(dockW, Math.max(344, boardWidth - 446)) + 'px',
          '--extra': extra + 'px',
        } as CSSProperties
      }
    >
      <Card
        className={'tile ' + className + (prefs.density === 'Dense' ? ' dense' : '')}
        data-testid={'tile-' + id}
        style={{
          ...(preview && !dock ? { width: preview.width } : {}),
          ...(height ? { minHeight: height + extra } : {}),
        }}
      >
        <div className="tile-head">
          <div>
            <h2>{prefs.title || title}</h2>
            {description && <p className="subtle">{description}</p>}
          </div>
          <div className="tile-tools">
            {right}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <button
                  ref={trigger}
                  data-testid={'options-' + id}
                  className="more"
                  aria-label={'Options for ' + applied.title}
                  title={'Options for ' + applied.title}
                >
                  <Ellipsis size={19} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="tile-menu"
                onCloseAutoFocus={(e) => {
                  if (dock) e.preventDefault()
                }}
              >
                {actions.map(([key, Icon]) => (
                  <DropdownMenuItem key={key} onSelect={() => show(key)} data-testid={'menu-' + slug(key)}>
                    <Icon size={15} />
                    {key}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        {dock === 'Edit visualization' && <div className="preview-label">Preview · not applied</div>}
        <div className="tile-contents">
          {children({ prefs, extra, limit: Math.max(4, 8 + Math.floor(extra / 48)) })}
        </div>
        <button
          className="resizer"
          type="button"
          data-testid={'resize-' + id}
          aria-label={
            'Resize ' +
            applied.title +
            ', ' +
            columns +
            ' of 60 columns, ' +
            extra +
            ' additional pixels. Use arrow keys or Home.'
          }
          title="Drag to resize. Arrow keys to adjust, Home to restore."
          onKeyDown={(e) => {
            if (e.key === 'Home') {
              e.preventDefault()
              if (adjusted) commit(id, { prefs: history.prefs })
              return
            }
            if (!e.key.startsWith('Arrow')) return
            e.preventDefault()
            resize(
              columns + (e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0),
              extra + (e.key === 'ArrowUp' ? -32 : e.key === 'ArrowDown' ? 32 : 0),
            )
          }}
          onPointerDown={(e) => {
            if (e.button !== 0) return
            e.preventDefault()
            e.currentTarget.focus({ preventScroll: true })
            e.currentTarget.setPointerCapture(e.pointerId)
            const b = el.current!.getBoundingClientRect()
            start.current = {
              width: b.width - 16,
              extra,
              x: e.clientX,
              y: e.clientY,
              board: boardWidth,
              origin: b.x,
              scroll: window.scrollY,
            }
          }}
          onPointerMove={(e) => {
            const next = current(e)
            if (next) setPreview(next)
          }}
          onPointerUp={(e) => {
            const last = current(e)
            if (!last || !start.current) return
            const target =
              last.width === start.current.width ? columns : Math.round(((last.width + 16) * 60) / boardWidth)
            resize(target, Math.round(last.extra / 32) * 32)
            cancel()
          }}
          onPointerCancel={cancel}
          onLostPointerCapture={cancel}
        >
          <span />
        </button>
      </Card>
      {dock && (
        <>
          <div
            role="separator"
            tabIndex={0}
            aria-label="Adjust inspector width"
            aria-orientation="vertical"
            aria-valuenow={dockW}
            aria-valuemin={344}
            aria-valuemax={560}
            className="divider-grip"
            onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                setDockW(Math.min(560, Math.max(344, el.current!.getBoundingClientRect().right - e.clientX)))
            }}
            onKeyDown={(e) => {
              if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
                e.preventDefault()
                setDockW((w) => Math.max(344, Math.min(560, w + (e.key === 'ArrowLeft' ? 12 : -12))))
              }
            }}
          />
          <aside className="inspector">
            <div className="split">
              <h2>{dock}</h2>
              <button
                ref={closeRef}
                aria-label="Close inspector"
                title="Close inspector"
                className="more"
                onClick={close}
              >
                <X size={18} />
              </button>
            </div>
            <div className="inspector-body flow">
              <div>
                <strong>{applied.title}</strong>
                <p className="subtle">{desc}</p>
              </div>
              {dock === 'Source' && (
                <>
                  <p>{source}</p>
                  <dl className="details-list">
                    <div>
                      <dt>Source</dt>
                      <dd>Local synthetic adapter</dd>
                    </div>
                    <div>
                      <dt>Snapshot</dt>
                      <dd>{snapshot.id}</dd>
                    </div>
                    <div>
                      <dt>Read time</dt>
                      <dd>
                        {formatDay(new Date(Date.parse(snapshot.day) + 86400000).toISOString().slice(0, 10))}{' '}
                        · {snapshot.asOf}:00 market local
                      </dd>
                    </div>
                    <div>
                      <dt>Result</dt>
                      <dd>{number(sourceRows.length)} rows</dd>
                    </div>
                  </dl>
                  <p className="subtle">
                    Calculated locally. No external query or live refresh. Source row times are available in
                    Data &amp; QA.
                  </p>
                </>
              )}
              {dock === 'Export CSV' && (
                <>
                  <p>
                    {number(sourceRows.length)} filtered rows · {aggregate ?? 'Source-grain results'}.
                    Includes all matching pages in applied order.
                  </p>
                  <p className="subtle">
                    UTF-8 · Missing values are empty. The data_kind column marks every row as synthetic.
                  </p>
                  {sourceRows.length ? (
                    <Btn
                      kind="default"
                      icon={Download}
                      onClick={() => {
                        download(exportName, csv(sourceRows))
                        setExported(true)
                      }}
                    >
                      Download CSV
                    </Btn>
                  ) : (
                    <Note kind="amber">No rows match. Adjust the filters to export.</Note>
                  )}
                  {exported && <p role="status">Download requested: {exportName}</p>}
                </>
              )}
              {dock === 'Edit visualization' && (
                <>
                  <label className="field">
                    Title
                    <input
                      value={prefs.title}
                      maxLength={90}
                      onChange={(e) => set({ title: e.target.value })}
                    />
                  </label>
                  {opts.length > 1 ? (
                    <Pick
                      showLabel
                      label="Display"
                      wide
                      options={opts}
                      value={prefs.type}
                      onPick={(type) => set({ type })}
                    />
                  ) : (
                    <Pick
                      showLabel
                      label="Row spacing"
                      wide
                      options={['Comfortable', 'Dense'] as const}
                      value={prefs.density}
                      onPick={(density) => set({ density })}
                    />
                  )}
                  {fields && (
                    <Pick
                      wide
                      showLabel
                      label="Metric"
                      options={fields}
                      value={prefs.field}
                      onPick={(field) => set({ field })}
                    />
                  )}
                  {defaultType !== 'Table' && (
                    <Pick
                      wide
                      showLabel
                      label="Time order"
                      options={['Oldest first', 'Newest first'] as const}
                      value={prefs.sort}
                      onPick={(sort) => set({ sort })}
                    />
                  )}
                  <Pick
                    wide
                    showLabel
                    label={defaultType === 'Table' ? 'Number format' : 'Axis format'}
                    options={['Exact', 'Compact'] as const}
                    value={prefs.format}
                    onPick={(format) => set({ format })}
                  />
                  {defaultType !== 'Table' && (
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={prefs.labels}
                        onChange={(e) => set({ labels: e.target.checked })}
                      />
                      Show legend
                    </label>
                  )}
                  <p className="subtle">
                    {defaultType === 'Table'
                      ? 'Sort by selecting a column. The table preserves the source grain.'
                      : 'X axis: report day. ' +
                        (metricName ?? 'Y axis: daily count.') +
                        ' Aggregation is fixed to prevent mixing denominators.'}{' '}
                    Visual edits last until reload.
                  </p>
                  <LinkReset onClick={() => setDraft(base)} />
                  {error && <span role="alert">{error}</span>}
                  <div className="flexwrap">
                    <Btn
                      kind="default"
                      icon={Check}
                      onClick={() => {
                        if (!prefs.title.trim()) {
                          setError('Enter a title.')
                          return
                        }
                        commit(id, {
                          ...history,
                          prefs: { ...prefs, title: prefs.title === title ? '' : prefs.title },
                        })
                        close()
                      }}
                    >
                      Apply
                    </Btn>
                    <Btn onClick={close}>Cancel</Btn>
                  </div>
                </>
              )}
            </div>
            <button className="textlink" onClick={close}>
              <ChevronLeft size={14} />
              Back to dashboard
            </button>
          </aside>
        </>
      )}
    </div>
  )
}
function LinkReset({ onClick }: { onClick: () => void }) {
  return (
    <button className="textlink" onClick={onClick}>
      <RotateCcw size={14} />
      Reset preview
    </button>
  )
}
export function TableTile<T>({
  id,
  title,
  source,
  items,
  columns,
  first,
  keyOf,
  row,
  onRow,
  description,
  tools,
  initialAsc = false,
  defaultLimit = 8,
  aggregate,
}: {
  id: string
  title: string
  source: string
  items: T[]
  columns: Column<T>[]
  first: string
  keyOf: (item: T) => string
  row: (item: T) => Row
  onRow?: (item: T) => void
  description?: string
  tools?: ReactNode
  initialAsc?: boolean
  defaultLimit?: number
  aggregate?: string
}) {
  const [sort, setSort] = useState({ key: first, asc: initialAsc })
  const by = columns.find((c) => c.key === sort.key)
  const visible = useMemo(() => (by ? sorted(items, by.get, sort.asc) : items), [items, by, sort])
  return (
    <Board>
      <Tile
        id={id}
        title={title}
        description={description}
        source={source}
        rows={visible.map(row)}
        right={tools}
        className="data-tile"
        aggregate={aggregate}
      >
        {({ prefs, extra }) => (
          <GridTable
            name={title}
            items={visible}
            columns={columns}
            keyOf={keyOf}
            sort={sort}
            onSort={setSort}
            onRow={onRow}
            limit={defaultLimit + Math.floor(extra / 40)}
            format={prefs.format}
          />
        )}
      </Tile>
    </Board>
  )
}
