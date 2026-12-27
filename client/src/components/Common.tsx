import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { slug, useHub } from '@/state/hub'
import * as Dialog from '@radix-ui/react-dialog'
import { number, ownerName, reasonFor } from '@shared/domain'
import { type Signal } from '@shared/engine'
import { type Confidence, type Fact, type Market, type Queue, type Role, type Scope } from '@shared/schema'
import { stringify, type Row } from '@shared/tables'
import { DE, ES, GB } from 'country-flag-icons/react/3x2'
import {
  Activity,
  ArrowDown,
  ArrowDownUp,
  ArrowRight,
  ArrowUp,
  BadgeCheck,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  Eye,
  FolderSearch,
  Gamepad2,
  Search,
  ShieldAlert,
  Smartphone,
  TriangleAlert,
  Volleyball,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'

export const roleIcon: Record<Role, LucideIcon> = {
  Sports: Volleyball,
  Gaming: Gamepad2,
  PPC: Search,
  ASO: Smartphone,
  Measurement: BadgeCheck,
}
export const palette = {
  teal: '#029c8b',
  blue: '#4677d1',
  red: '#db4e59',
  amber: '#d78b22',
  slate: '#8391a8',
}
export type Tone = keyof typeof palette
export const tone = (s: Signal): Tone =>
  s.queue === 'Integrity'
    ? 'red'
    : s.queue === 'Watch'
      ? 'amber'
      : s.rule === 'R01'
        ? 'teal'
        : s.rule === 'R02' || s.rule === 'R03' || s.rule === 'R10'
          ? 'amber'
          : 'blue'
export const badgeLabel = (s: Signal) =>
  s.queue === 'Integrity'
    ? 'Integrity hold'
    : s.queue === 'Watch'
      ? 'Watch'
      : s.rule === 'R01'
        ? 'Cross-channel'
        : s.rule === 'R04'
          ? 'Market review'
          : 'Investigate'
export const queueName = (v: Queue) =>
  v === 'Integrity' ? 'On hold' : v === 'Watch' ? 'Watch' : 'For review'
export const modeTitle = (m: string) =>
  m === 'meeting' ? 'Meeting demo' : m === 'baseline' ? 'Normal baseline' : 'Case ' + m
export function Flag({ market }: { market: Market }) {
  const Icon = { Spain: ES, Germany: DE, UK: GB }[market]
  return <Icon className="country" title={market + ' market'} aria-hidden="true" />
}
export function Where({ scope, full = false }: { scope: Scope; full?: boolean }) {
  return (
    <span className="where">
      <Flag market={scope.market} />
      {scope.market}
      <i /> {scope.product}
      {full && (
        <>
          <i />
          {scope.brand}
          <i />
          <span>{scope.theme}</span>
        </>
      )}
    </span>
  )
}
export function Person({ role, full = false }: { role: Role; full?: boolean }) {
  const Icon = roleIcon[role]
  return (
    <span title={ownerName[role]} className={'role role-' + role}>
      <Icon size={15} />
      {full ? ownerName[role] : role}
    </span>
  )
}
export function Tag({
  kind = 'slate',
  children,
  title,
  icon: Icon,
}: {
  kind?: Tone
  children: ReactNode
  title?: string
  icon?: LucideIcon
}) {
  return (
    <Badge title={title} variant="outline" className={'tag ' + kind}>
      {Icon && <Icon size={13} />}
      {children}
    </Badge>
  )
}
export function QueueMark({ signal: s }: { signal: Signal }) {
  return (
    <Tag
      kind={tone(s)}
      icon={
        s.queue === 'Integrity'
          ? ShieldAlert
          : s.queue === 'Watch'
            ? Eye
            : s.rule === 'R01'
              ? Activity
              : s.rule === 'R04'
                ? Search
                : TriangleAlert
      }
      title={s.status}
    >
      {badgeLabel(s)}
    </Tag>
  )
}
export function ConfidenceMark({ value, short = false }: { value: Confidence; short?: boolean }) {
  const tip =
    value === 'BLOCKED'
      ? 'Mandatory gate failed. No opportunity score.'
      : 'Evidence quality, not the probability of lift.'
  return (
    <span className={'confidence ' + value.toLowerCase()} title={tip}>
      {value === 'BLOCKED' ? (
        <ShieldAlert size={14} />
      ) : (
        <span aria-hidden="true" className="bars">
          <i />
          <i />
          <i />
        </span>
      )}
      {value.charAt(0) + value.slice(1).toLowerCase()}
      {!short && value !== 'BLOCKED' ? ' confidence' : ''}
    </span>
  )
}
export function Quality({ r }: { r: Fact }) {
  const reason = reasonFor(r)
  return (
    <Tag title={reason ?? 'Complete within the simulated freshness window'} kind={reason ? 'red' : 'teal'}>
      {reason ? 'Hold' : 'Fresh'} · {r.hours}h
    </Tag>
  )
}
export function Btn({
  children,
  id,
  icon: Icon,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: LucideIcon
  kind?: 'default' | 'outline' | 'ghost' | 'destructive'
}) {
  const { kind = 'outline', ...rest } = props
  return (
    <Button
      type="button"
      data-testid={
        id ?? 'button-' + slug(typeof children === 'string' ? children : (props.title ?? 'control'))
      }
      variant={kind}
      {...rest}
    >
      {Icon && <Icon size={16} />}
      {children}
    </Button>
  )
}
export function IconBtn({
  icon: Icon,
  label,
  onClick,
  disabled = false,
  id,
  className = '',
}: {
  icon: LucideIcon
  label: string
  onClick: () => void
  disabled?: boolean
  id?: string
  className?: string
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      title={label}
      aria-label={label}
      data-testid={id ?? 'button-' + slug(label)}
      className={'icon-btn ' + className}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon size={17} />
    </Button>
  )
}
export function Hint({ text }: { text: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          data-testid={'hint-' + slug(text).slice(0, 28)}
          className="hint"
          aria-label={text}
        >
          <CircleHelp size={14} />
        </button>
      </TooltipTrigger>
      <TooltipContent className="tip" sideOffset={6}>
        {text}
      </TooltipContent>
    </Tooltip>
  )
}
export function LinkButton({
  children,
  onClick,
  id,
  end = true,
}: {
  children: ReactNode
  onClick: () => void
  id?: string
  end?: boolean
}) {
  return (
    <button
      type="button"
      className="textlink"
      onClick={onClick}
      data-testid={id ?? 'link-' + slug(typeof children === 'string' ? children : 'more')}
    >
      {children}
      {end && <ArrowRight size={15} />}
    </button>
  )
}
type Option<T> = T | { value: T; label: string }
export function Pick<T extends string>({
  label,
  options,
  value,
  onPick,
  icon: Icon,
  wide,
  disabled,
  showLabel = false,
  id,
  prefix,
  display,
}: {
  label: string
  options: ReadonlyArray<Option<T>>
  value: T
  onPick: (value: T) => void
  icon?: LucideIcon
  wide?: boolean
  disabled?: boolean
  showLabel?: boolean
  id?: string
  prefix?: string
  display?: (value: T) => string
}) {
  const opts = options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o))
  return (
    <label className={'picker' + (wide ? ' wide' : '') + (disabled ? ' dim' : '')} title={label}>
      {Icon && <Icon size={16} />}
      <span>
        {(showLabel || prefix) && <span className="picker-prefix">{prefix ?? label}: </span>}
        {display ? display(value) : (opts.find((o) => o.value === value)?.label ?? value)}
      </span>
      <ChevronDown size={15} className="chev" />
      <select
        data-testid={id ?? 'select-' + slug(label)}
        disabled={disabled}
        aria-label={label}
        value={value}
        onChange={(e) => onPick(e.currentTarget.value as T)}
      >
        {opts.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}
export function Segments<T extends string>({
  values,
  value,
  onPick,
  name,
  labels,
}: {
  values: readonly T[]
  value: T
  onPick: (key: T) => void
  name: string
  labels?: Record<T, string>
}) {
  return (
    <div role="group" className="segmented" aria-label={name}>
      {values.map((k) => (
        <button
          data-testid={'switch-' + slug(name) + '-' + slug(k)}
          type="button"
          key={k}
          aria-pressed={value === k}
          onClick={() => onPick(k)}
        >
          {labels?.[k] ?? k}
        </button>
      ))}
    </div>
  )
}
export function Tabs<T extends string>({
  values,
  value,
  onPick,
  render,
  name,
}: {
  values: readonly T[]
  value: T
  onPick: (value: T) => void
  render?: (v: T) => ReactNode
  name: string
}) {
  return (
    <div className="tabline" aria-label={name} role="group">
      {values.map((v) => (
        <button
          type="button"
          data-testid={'tab-' + slug(v)}
          key={v}
          aria-pressed={v === value}
          onClick={() => onPick(v)}
        >
          {render ? render(v) : v}
        </button>
      ))}
    </div>
  )
}
export function PageTitle({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="page-title">
      <div>
        <h1 data-testid="title-page">{title}</h1>
        {subtitle && <div className="subtitle">{subtitle}</div>}
      </div>
      {children && <div className="flexwrap">{children}</div>}
    </div>
  )
}
export function Empty({
  title,
  body,
  children,
  icon: Icon = FolderSearch,
}: {
  title: string
  body: string
  children?: ReactNode
  icon?: LucideIcon
}) {
  return (
    <div className="empty" data-testid="empty">
      <Icon size={26} />
      <h3>{title}</h3>
      <p>{body}</p>
      {children}
    </div>
  )
}
export function ClearScope() {
  const { reset } = useHub()
  return (
    <Empty
      title="No matching evidence"
      body="The selected market, product and role do not share a source in this replay."
    >
      <Btn onClick={reset}>Reset to meeting demo</Btn>
    </Empty>
  )
}
export function Note({ kind = 'blue', children }: { kind?: Tone; children: ReactNode }) {
  const I =
    kind === 'red'
      ? ShieldAlert
      : kind === 'amber'
        ? TriangleAlert
        : kind === 'teal'
          ? CircleCheck
          : CircleHelp
  return (
    <div role="note" className={'note ' + kind}>
      <I size={17} />
      <div>{children}</div>
    </div>
  )
}
export function Drawer({
  title,
  subtitle,
  children,
  footer,
  close,
  small = false,
}: {
  title: string
  subtitle?: ReactNode
  children: ReactNode
  footer?: ReactNode
  close: () => void
  small?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const trigger = useRef(document.activeElement as HTMLElement | null)
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="curtain" />
        <Dialog.Content
          ref={ref}
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            ref.current?.focus({ preventScroll: true })
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault()
            trigger.current?.focus({ preventScroll: true })
          }}
          className={small ? 'drawer pop' : 'drawer'}
          aria-describedby={undefined}
          data-testid="detail-panel"
        >
          <div className="drawer-top">
            <div>
              <Dialog.Title>{title}</Dialog.Title>
              {subtitle && <div className="subtitle">{subtitle}</div>}
              <div className="drawer-marker">SYNTHETIC DATA · NOT CONNECTED</div>
            </div>
            <IconBtn icon={X} label="Close panel" onClick={close} />
          </div>
          <div className="drawer-body">{children}</div>
          {footer && <div className="drawer-foot">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
export function SearchBox({
  value,
  onChange,
  label,
}: {
  value: string
  onChange: (t: string) => void
  label: string
}) {
  return (
    <label className="searchbox">
      <Search size={16} />
      <input
        data-testid={'search-' + slug(label)}
        aria-label={label}
        placeholder={label}
        type="search"
        value={value}
        onChange={(e) => onChange(e.currentTarget.value)}
      />
    </label>
  )
}
export function KeyValue({ row }: { row: Row }) {
  return (
    <dl className="kv">
      {Object.entries(row).map(([k, v]) => (
        <div key={k}>
          <dt>{k.replaceAll('_', ' ')}</dt>
          <dd className={v == null ? 'dim' : ''}>
            {typeof v === 'number' ? (
              number(v, 5)
            ) : typeof v === 'object' && v !== null ? (
              <pre>{JSON.stringify(v, null, 2)}</pre>
            ) : (
              stringify(v)
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}
export type Column<T> = {
  key: string
  label: string
  get: (r: T) => unknown
  render?: (r: T) => ReactNode
  right?: boolean
}
export function GridTable<T>({
  items,
  columns,
  sort,
  onSort,
  keyOf,
  onRow,
  name,
  limit = 10,
  format = 'Exact',
}: {
  items: T[]
  columns: Column<T>[]
  sort: { key: string; asc: boolean }
  onSort: (s: { key: string; asc: boolean }) => void
  keyOf: (t: T) => string
  onRow?: (t: T) => void
  name: string
  limit?: number
  format?: string
}) {
  const [at, setAt] = useState(0)
  const pages = Math.ceil(items.length / limit)
  const ix = Math.min(at, Math.max(pages - 1, 0))
  const pageRows = items.slice(ix * limit, (ix + 1) * limit)
  const table = useRef<HTMLDivElement>(null)
  useEffect(() => {
    setAt(0)
    if (table.current) table.current.scrollLeft = 0
  }, [name, items.length, sort.key, sort.asc])
  if (!items.length)
    return <Empty title="No matching rows" body="Try another filter or a different report day." />
  return (
    <>
      <div className="table-wrap" ref={table} tabIndex={0} role="region" aria-label={name}>
        <table>
          <thead>
            <tr>
              {columns.map((c) => {
                const Icon = sort.key === c.key ? (sort.asc ? ArrowUp : ArrowDown) : ArrowDownUp
                return (
                  <th
                    key={c.key}
                    className={c.right ? 'right' : ''}
                    aria-sort={sort.key !== c.key ? 'none' : sort.asc ? 'ascending' : 'descending'}
                  >
                    <button
                      data-testid={'sort-' + slug(name) + '-' + c.key}
                      onClick={() => onSort({ key: c.key, asc: sort.key !== c.key || !sort.asc })}
                    >
                      {c.label}
                      <Icon size={13} />
                    </button>
                  </th>
                )
              })}
              {onRow && (
                <th>
                  <span className="sr-only">Open row</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((r) => (
              <tr key={keyOf(r)} onClick={() => onRow?.(r)} className={onRow ? 'row-link' : ''}>
                {columns.map((c) => {
                  const v = c.get(r)
                  return (
                    <td className={c.right ? 'right' : ''} key={c.key}>
                      {c.render
                        ? c.render(r)
                        : typeof v === 'number'
                          ? format === 'Compact'
                            ? Intl.NumberFormat('en', {
                                notation: 'compact',
                                maximumFractionDigits: 2,
                              }).format(v)
                            : number(v, 6)
                          : stringify(v)}
                    </td>
                  )
                })}
                {onRow && (
                  <td className="open-td">
                    <button
                      data-testid={'open-' + keyOf(r)}
                      aria-label={'Open ' + keyOf(r)}
                      title="Open details"
                      onClick={(e) => {
                        e.stopPropagation()
                        onRow(r)
                      }}
                    >
                      <ChevronRight size={17} />
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="pager">
          <span>
            {ix * limit + 1}–{Math.min(items.length, (ix + 1) * limit)} of {number(items.length)}
          </span>
          <div className="flexwrap">
            <Btn disabled={ix === 0} onClick={() => setAt(ix - 1)}>
              Previous
            </Btn>
            <Btn disabled={ix >= pages - 1} onClick={() => setAt(ix + 1)}>
              Next
            </Btn>
          </div>
        </div>
      )}
    </>
  )
}
