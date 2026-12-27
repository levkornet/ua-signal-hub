// Shared V3 primitives. Small on purpose. Styles live in v3.css (classes prefixed `u-`).
//
// Tokens (CSS variables, use these instead of raw colours): --v3-navy, --v3-ink, --v3-muted, --v3-line,
//   --v3-page, --v3-card, --v3-primary, --v3-primary-ink (hover), --v3-accent, --v3-bad / --v3-bad-bg,
//   --v3-warn / --v3-warn-bg, --v3-good / --v3-good-bg, --v3-gray, --v3-radius (12px), --v3-radius-sm (8px),
//   --v3-t12 ... --v3-t36 (type scale), --v3-shadow (very light).
//
// Card        <Card tone? stripe? as? className testid>  white card, 1px line, 12px radius; `stripe` adds a left
//             status bar in the tone colour.
// Chip        <Chip tone="bad|warn|good|neutral" icon? testid>Text</Chip>  status chip, text always present;
//             icon={false} hides the default tone icon, or pass a lucide element.
// Button      <Button variant="primary|secondary|ghost" size="md|sm" icon? iconRight? ...buttonProps>
// IconButton  <IconButton label="Close" icon={<X />} ...buttonProps>  label is the accessible name.
// Select      <Select label value options={[{value,label}]} onChange(value) hideLabel? testid compact?>
// SectionTitle <SectionTitle title action? level={2|3} eyebrow?>  eyebrow = small caps label variant.
// KpiTile     <KpiTile label value change? changeTone? sub? graphic? unavailable? reason? testid>  value is
//             rendered in an element with data-testid="kpi-value".
// EvidenceChip <EvidenceChip label change tone onClick? testid?>  label over a coloured movement.
// Sparkline   <Sparkline points={[{day,value}]} tone label?>  inline SVG, nulls are gaps.
// TargetBar   <TargetBar value target tone label?>  bar with a target marker.
// StatusIcon  <StatusIcon tone size?>  aria-hidden icon matching a tone.
// Empty       <Empty title icon? testid>children</Empty>
// Sheet       <Sheet open onClose label header? footer? testid>body</Sheet>  right drawer on desktop,
//             full screen under 720px; focus trap, Escape closes, focus returns to the opener. Body scrolls,
//             footer stays pinned below it. `header` is free content (chip, scope, title); a close button is
//             always rendered (data-testid="panel-close" unless closeTestid is given). Elements marked
//             data-sheet-companion (e.g. the guided replay card) join the focus trap, and Escape pressed inside
//             them is left to them.
// ConfirmDialog <ConfirmDialog open title body confirmLabel confirmTestid cancelTestid onResult(ok) />  in-page
//             alertdialog; focus starts on Cancel, Tab is trapped, Escape cancels, focus returns to the opener.
// Toast       <Toast message />  short visual toast (data-testid="toast"); the live region lives in App3.
// Formatting  euro(n), num(n), pct(n), signed(n, unit)  null -> 'N/A'.
import { AlertTriangle, CheckCircle2, Circle, Info, X } from 'lucide-react'
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ButtonHTMLAttributes,
  type ElementType,
  type ReactNode,
  type HTMLAttributes,
} from 'react'
import type { Tone } from '@shared/v3'

type N = number | null
const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

/** Money, same rule as the engine's eur: whole euros without decimals, otherwise exactly two. */
export const euro = (n: N, digits = 0) =>
  n === null || !Number.isFinite(n)
    ? 'N/A'
    : '€' +
      (Number.isInteger(n) && digits === 0
        ? n.toLocaleString('en-GB')
        : n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
export const num = (n: N) => (n === null || !Number.isFinite(n) ? 'N/A' : n.toLocaleString('en-GB'))
export const pct = (n: N) => (n === null || !Number.isFinite(n) ? 'N/A' : Math.round(n) + '%')
/** Signed change as a whole number with a real minus sign, e.g. '+50%', '−1%', '−12 pp'. */
export const signed = (n: N, unit = '%') => {
  if (n === null || !Number.isFinite(n)) return 'N/A'
  const r = Math.round(n)
  return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r) + (unit === 'pp' ? ' pp' : unit)
}

export function StatusIcon({ tone, size = 14 }: { tone: Tone; size?: number }) {
  const props = { size, 'aria-hidden': true, strokeWidth: 2.2 } as const
  if (tone === 'bad') return <AlertTriangle {...props} />
  if (tone === 'warn') return <Info {...props} />
  if (tone === 'good') return <CheckCircle2 {...props} />
  return <Circle {...props} />
}

export function Card({
  as: As = 'div',
  tone,
  stripe,
  className,
  testid,
  children,
  ...rest
}: HTMLAttributes<HTMLElement> & {
  as?: ElementType
  tone?: Tone
  stripe?: boolean
  testid?: string
}) {
  return (
    <As
      className={cx('u-card', stripe && 'u-stripe', tone && 'u-tone-' + tone, className)}
      data-testid={testid}
      {...rest}
    >
      {children}
    </As>
  )
}

export function Chip({
  tone = 'neutral',
  icon = true,
  testid,
  className,
  children,
}: {
  tone?: Tone
  icon?: boolean | ReactNode
  testid?: string
  className?: string
  children: ReactNode
}) {
  return (
    <span className={cx('u-chip', 'u-chip-' + tone, className)} data-testid={testid} data-tone={tone}>
      {icon === true ? <StatusIcon tone={tone} size={13} /> : icon || null}
      <span>{children}</span>
    </span>
  )
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  iconRight,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost'
  size?: 'md' | 'sm'
  icon?: ReactNode
  iconRight?: ReactNode
}) {
  return (
    <button type={type} className={cx('u-btn', 'u-btn-' + variant, 'u-btn-' + size, className)} {...rest}>
      {icon}
      <span>{children}</span>
      {iconRight}
    </button>
  )
}

export function IconButton({
  label,
  icon,
  className,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; icon: ReactNode }) {
  return (
    <button type={type} className={cx('u-iconbtn', className)} aria-label={label} title={label} {...rest}>
      {icon}
    </button>
  )
}

export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
  hideLabel,
  testid,
  className,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  hideLabel?: boolean
  testid?: string
  className?: string
}) {
  const id = useId()
  return (
    <div className={cx('u-select', className)}>
      <label htmlFor={id} className={hideLabel ? 'u-sr' : 'u-select-label'}>
        {label}
      </label>
      <select id={id} value={value} data-testid={testid} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  )
}

export function SectionTitle({
  title,
  action,
  level = 2,
  eyebrow,
  id,
}: {
  title: ReactNode
  action?: ReactNode
  level?: 2 | 3
  eyebrow?: boolean
  id?: string
}) {
  const H = level === 2 ? 'h2' : 'h3'
  return (
    <div className={cx('u-section', eyebrow && 'u-eyebrow')}>
      <H id={id}>{title}</H>
      {action}
    </div>
  )
}

export function KpiTile({
  label,
  value,
  change,
  changeTone = 'neutral',
  sub,
  graphic,
  unavailable,
  reason,
  valueTone,
  testid,
}: {
  label: string
  value: string
  change?: ReactNode
  changeTone?: Tone
  sub?: ReactNode
  graphic?: ReactNode
  unavailable?: boolean
  reason?: string
  valueTone?: Tone
  testid?: string
}) {
  return (
    <Card className={cx('u-kpi', unavailable && 'u-kpi-na')} testid={testid}>
      <div className="u-kpi-label">{label}</div>
      <div className="u-kpi-row">
        <span className={cx('u-kpi-value', valueTone && 'u-ink-' + valueTone)} data-testid="kpi-value">
          {value}
        </span>
        {change && !unavailable ? (
          <span className={cx('u-delta', 'u-delta-' + changeTone)}>{change}</span>
        ) : null}
      </div>
      <div className="u-kpi-foot">
        <span className="u-kpi-sub">{unavailable ? reason : sub}</span>
        {!unavailable && graphic ? <span className="u-kpi-graphic">{graphic}</span> : null}
      </div>
    </Card>
  )
}

export function EvidenceChip({
  label,
  change,
  tone,
  onClick,
  testid = 'evidence-chip',
  title,
}: {
  label: string
  change: string
  tone: Tone
  onClick?: () => void
  testid?: string
  title?: string
}) {
  const body = (
    <>
      <span className="u-ev-label">{label}</span>
      <span className={cx('u-ev-change', 'u-ink-' + (change ? tone : 'warn'))}>{change || 'N/A'}</span>
    </>
  )
  return onClick ? (
    <button type="button" className="u-ev u-ev-btn" data-testid={testid} onClick={onClick} title={title}>
      {body}
    </button>
  ) : (
    <div className="u-ev" data-testid={testid} title={title}>
      {body}
    </div>
  )
}

export function Sparkline({
  points,
  tone = 'neutral',
  label,
  width = 96,
  height = 32,
}: {
  points: { day: string; value: N }[]
  tone?: Tone
  label?: string
  width?: number
  height?: number
}) {
  const vals = points.map((p) => p.value).filter((v): v is number => v !== null && Number.isFinite(v))
  if (vals.length < 2) return null
  const min = Math.min(...vals)
  const max = Math.max(...vals)
  const span = max - min || 1
  const pad = 3
  const step = (width - pad * 2) / (points.length - 1)
  const xy = points.map((p, i) =>
    p.value === null ? null : [pad + i * step, pad + (height - pad * 2) * (1 - (p.value - min) / span)],
  )
  let d = ''
  let pen = false
  for (const q of xy) {
    if (!q) {
      pen = false
      continue
    }
    d += (pen ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)
    pen = true
  }
  const last = [...xy].reverse().find(Boolean)
  return (
    <svg
      className={cx('u-spark', 'u-stroke-' + tone)}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <path d={d} fill="none" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
      {last ? <circle cx={last[0]} cy={last[1]} r="3" /> : null}
    </svg>
  )
}

export function TargetBar({
  value,
  target,
  tone = 'neutral',
  label,
  width = 110,
}: {
  value: N
  target: N
  tone?: Tone
  label?: string
  width?: number
}) {
  if (value === null || target === null || target <= 0) return null
  const max = Math.max(value, target) * 1.15
  const v = (value / max) * 100
  const t = (target / max) * 100
  return (
    <span
      className={cx('u-tbar', 'u-tbar-' + tone)}
      style={{ width }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <span className="u-tbar-fill" style={{ width: v + '%' }} />
      <span className="u-tbar-mark" style={{ left: t + '%' }} />
    </span>
  )
}

export function Empty({
  title,
  icon,
  testid,
  children,
}: {
  title: string
  icon?: ReactNode
  testid?: string
  children?: ReactNode
}) {
  return (
    <Card className="u-empty" testid={testid}>
      {icon ?? <CheckCircle2 size={22} aria-hidden className="u-ink-good" />}
      <div>
        <h3>{title}</h3>
        {children ? <div className="u-empty-body">{children}</div> : null}
      </div>
    </Card>
  )
}

const focusable =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

export function Sheet({
  open,
  onClose,
  label,
  header,
  footer,
  testid,
  closeTestid = 'panel-close',
  className,
  children,
}: {
  open: boolean
  onClose: () => void
  /** Accessible name of the dialog. */
  label: string
  header?: ReactNode
  footer?: ReactNode
  testid?: string
  closeTestid?: string
  className?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const opener = useRef<Element | null>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    if (!open) return
    opener.current = document.activeElement
    const node = ref.current
    const first = node?.querySelector<HTMLElement>('[data-autofocus]') ?? node
    first?.focus()
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      const inCompanion = (e.target as Element | null)?.closest?.('[data-sheet-companion]')
      if (e.key === 'Escape') {
        // Escape inside a companion (e.g. the guided replay card) belongs to that companion.
        if (inCompanion) return
        e.stopPropagation()
        closeRef.current()
        return
      }
      if (e.key !== 'Tab' || !node) return
      const companions = [...document.querySelectorAll<HTMLElement>('[data-sheet-companion]')]
      const items = [node, ...companions]
        .flatMap((root) => [...root.querySelectorAll<HTMLElement>(focusable)])
        .filter((el) => el.offsetParent !== null)
      if (!items.length) {
        e.preventDefault()
        node.focus()
        return
      }
      const at = items.indexOf(document.activeElement as HTMLElement)
      const last = items.length - 1
      e.preventDefault()
      // One combined order: the sheet first, then any companions, wrapping at both ends.
      if (at < 0) items[e.shiftKey ? last : 0].focus()
      else items[(at + (e.shiftKey ? last : 1)) % items.length].focus()
    }
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      document.body.style.overflow = prevOverflow
      const back = opener.current as HTMLElement | null
      if (back && document.contains(back)) back.focus()
    }
  }, [open])
  if (!open) return null
  return (
    <div className="v3 u-sheet-root">
      <div className="u-sheet-scrim" onClick={onClose} aria-hidden />
      <div
        ref={ref}
        className={cx('u-sheet', className)}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        data-testid={testid}
      >
        <div className="u-sheet-head">
          <div className="u-sheet-headbody">{header}</div>
          <IconButton label="Close" icon={<X size={18} />} onClick={onClose} data-testid={closeTestid} />
        </div>
        <div className="u-sheet-body">{children}</div>
        {footer ? <div className="u-sheet-foot">{footer}</div> : null}
      </div>
    </div>
  )
}

/** Small in-page confirmation (role=alertdialog). Never uses window.confirm, which sandboxed frames can block. */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel = 'Cancel',
  confirmTestid,
  cancelTestid,
  onResult,
}: {
  open: boolean
  title: string
  body: string
  confirmLabel: string
  cancelLabel?: string
  confirmTestid?: string
  cancelTestid?: string
  onResult: (ok: boolean) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const result = useRef(onResult)
  result.current = onResult
  const titleId = useId()
  const bodyId = useId()
  useEffect(() => {
    if (!open) return
    const opener = document.activeElement as HTMLElement | null
    const node = ref.current
    node?.querySelector<HTMLElement>('[data-cancel]')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        result.current(false)
        return
      }
      if (e.key !== 'Tab' || !node) return
      const items = [...node.querySelectorAll<HTMLElement>(focusable)]
      if (!items.length) return
      const at = items.indexOf(document.activeElement as HTMLElement)
      e.preventDefault()
      const n = items.length
      items[at < 0 ? 0 : (at + (e.shiftKey ? n - 1 : 1)) % n].focus()
    }
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      if (opener && document.contains(opener)) opener.focus()
    }
  }, [open])
  if (!open) return null
  return (
    <div className="v3 u-confirm-root">
      <div className="u-sheet-scrim" aria-hidden onClick={() => onResult(false)} />
      <div
        ref={ref}
        className="u-confirm"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
      >
        <h2 id={titleId}>{title}</h2>
        <p id={bodyId}>{body}</p>
        <div className="u-confirm-actions">
          <Button variant="secondary" data-cancel data-testid={cancelTestid} onClick={() => onResult(false)}>
            {cancelLabel}
          </Button>
          <Button
            variant="primary"
            className="u-btn-danger"
            data-testid={confirmTestid}
            onClick={() => onResult(true)}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  )
}

/**
 * Toast: docked at the bottom-right corner on desktop and above the bottom nav on mobile. While a
 * sheet is open it docks bottom-left on desktop (over the dimmed page) and just above the sheet
 * footer on mobile, so it never covers the sheet's header, status chip or footer actions.
 * It is aria-hidden: the polite live region carries the same text once for assistive tech.
 */
export function Toast({ message }: { message: string }) {
  const [pos, setPos] = useState<CSSProperties | undefined>(undefined)
  useLayoutEffect(() => {
    if (!message) return
    const place = () => {
      const sheet = document.querySelector<HTMLElement>('.u-sheet')
      if (!sheet) return setPos(undefined)
      const r = sheet.getBoundingClientRect()
      const foot = sheet.querySelector<HTMLElement>('.u-sheet-foot')
      const narrow = window.innerWidth - r.width < 320
      if (!narrow)
        // Bottom-left corner of the viewport, over the dimmed page and clear of the sheet.
        return setPos({
          left: 16,
          bottom: 16,
          right: 'auto',
          top: 'auto',
          maxWidth: Math.min(420, r.left - 32),
        })
      const top = foot ? foot.getBoundingClientRect().top : window.innerHeight
      setPos({ bottom: window.innerHeight - top + 12, right: 16, left: 16, top: 'auto' })
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [message])
  if (!message) return null
  return (
    <div className="u-toast" data-testid="toast" aria-hidden style={pos}>
      {message}
    </div>
  )
}
