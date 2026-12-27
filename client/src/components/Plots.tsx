import { formatDay, number } from '@shared/domain'
import { display, metrics, trend, type Metric } from '@shared/metrics'
import type { History, N } from '@shared/schema'
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { palette, type Tone } from './Common'
export type Mark = { day: string; value: N; row?: string }
export type Series = { label: string; color: Tone; points: Mark[]; format?: (v: N) => string }
export type GraphType = 'Line' | 'Columns' | 'Table'
function range(data: N[], zero = false) {
  const values = data.filter((v): v is number => v != null && Number.isFinite(v))
  if (!values.length) return [0, 1]
  let mn = Math.min(...values),
    mx = Math.max(...values)
  const pad = (mx - mn || Math.abs(mx) * 0.1 || 1) * 0.12
  mn = Math.max(0, mn - pad)
  return [zero ? 0 : mn, mx + pad]
}
function parts(points: Mark[], x: (i: number) => number, y: (v: number) => number) {
  const lines: string[][] = []
  let group: string[] | undefined
  points.forEach(({ value }, i) => {
    if (value === null) {
      group = undefined
      return
    }
    if (!group) {
      group = []
      lines.push(group)
    }
    group.push(x(i) + ',' + y(value))
  })
  return lines
}
export function Spark({ points, color = 'teal', label }: { points: Mark[]; color?: Tone; label: string }) {
  const [lo, hi] = range(points.map((p) => p.value))
  const x = (i: number) => 3 + (i / Math.max(1, points.length - 1)) * 122
  const y = (v: number) => 41 - ((v - lo) / (hi - lo)) * 36
  const lines = parts(points, x, y),
    end = points.at(-1)?.value
  if (!lines.length) return <span className="dim">N/A</span>
  return (
    <svg
      className="spark"
      viewBox="0 0 128 46"
      role="img"
      aria-label={label}
      style={{ color: palette[color] }}
    >
      <title>{label}</title>
      {lines.map((line, i) => (
        <g key={i}>
          <polygon
            fill="currentColor"
            opacity=".075"
            points={
              line.join(' ') + ' ' + line.at(-1)!.split(',')[0] + ',45 ' + line[0].split(',')[0] + ',45'
            }
          />
          <polyline
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            points={line.join(' ')}
            vectorEffect="non-scaling-stroke"
          />
        </g>
      ))}
      {end != null && (
        <circle
          cx={x(points.length - 1)}
          cy={y(end)}
          r="3.2"
          fill="currentColor"
          stroke="white"
          strokeWidth="1.1"
        />
      )}
    </svg>
  )
}
export function metricSeries(h: History, day: string, k: Metric, span = 28, color: Tone = 'teal'): Series {
  return { label: metrics[k].label, color, points: trend(h, day, k, span), format: (v) => display(k, v) }
}
function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(400)
  useLayoutEffect(() => {
    const el = ref.current!
    const measure = () => setWidth(Math.max(190, Math.floor(el.clientWidth)))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return { ref, width }
}
function ticks(max: number, min: number, count: number, whole: boolean) {
  const step = (max - min) / count
  const unit = 10 ** Math.floor(Math.log10(step || 1))
  const size = Math.max(
    whole ? 1 : 0.000001,
    ([1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((v) => v * unit >= step) ?? 10) * unit,
  )
  const target = whole ? Math.ceil(size) : size
  const low = Math.floor(min / target) * target
  const high = Math.ceil(max / target) * target
  return Array.from({ length: Math.floor((high - low) / target + 0.01) + 1 }, (_, i) => low + i * target)
}
export function Plot({
  series,
  type = 'Line',
  reference,
  small = false,
  height = 192,
  onSelect,
  labels = true,
  compact = false,
  sort = 'Oldest first',
  name,
  cursor,
  hover,
}: {
  series: Series[]
  type?: GraphType
  reference?: N
  small?: boolean
  height?: number
  onSelect?: (i: number) => void
  labels?: boolean
  compact?: boolean
  sort?: string
  name: string
  cursor?: number | null
  hover?: (v: number | null) => void
}) {
  const { ref, width } = useWidth()
  const [active, setActive] = useState<number | null>(null)
  const id = useId().replaceAll(':', '')
  const update = (i: number | null) => {
    setActive(i)
    hover?.(i)
  }
  const multi = series.length > 1
  const data = series.map((s) => ({
    ...s,
    points: sort === 'Newest first' ? [...s.points].reverse() : s.points,
  }))
  const xs = data[0].points
  const i0 = cursor === undefined ? active : cursor
  const ix = i0 == null || i0 >= xs.length ? null : i0
  const cols = type === 'Columns'
  const totals = xs.map((_, i) => data.reduce((a, s) => a + (s.points[i]?.value ?? 0), 0))
  const raw = cols ? totals : data.flatMap((s) => s.points.map((m) => m.value))
  const scales = range([...raw, reference ?? null], cols)
  const lower = cols ? 0 : scales[0]
  const upper = cols ? Math.max(...totals, reference ?? 0, 1) : scales[1]
  const vals = ticks(
    upper,
    lower,
    small ? 3 : 4,
    multi || (raw.every((n) => n == null || Number.isInteger(n)) && upper - lower >= 5),
  )
  const lo = vals[0],
    hi = vals.at(-1) ?? 1
  const label = (n: number) =>
    compact
      ? Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n)
      : number(n, 3)
  const w = width,
    h = Math.max(120, height)
  const left = Math.max(24, Math.max(...vals.map((n) => label(n).length)) * 7.65 + 11),
    right = cols ? 8 : 16,
    top = 9,
    bottom = h - 27
  const step = (w - left - right) / Math.max(1, cols ? xs.length : xs.length - 1)
  const x = (i: number) => left + step * (i + (cols ? 0.5 : 0)),
    y = (n: number) => bottom - ((n - lo) / (hi - lo || 1)) * (bottom - top)
  const bw = Math.min(34, Math.max(1, step * (width < 360 ? 0.7 : 0.61)))
  const tickN = Math.min(xs.length, Math.max(2, Math.floor((w - left - 10) / (small ? 86 : 83))))
  const tickI = [
    ...new Set(
      Array.from({ length: tickN }, (_, j) => Math.round(((xs.length - 1) * j) / Math.max(tickN - 1, 1))),
    ),
  ]
  const keyboard = (e: KeyboardEvent) => {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter', ' ', 'Escape'].includes(e.key)) {
      e.preventDefault()
      if (e.key === 'Escape') {
        update(null)
        return
      }
      if (e.key === 'Enter' || e.key === ' ') {
        if (ix != null) onSelect?.(ix)
        return
      }
      update(
        e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? xs.length - 1
            : Math.max(0, Math.min(xs.length - 1, (ix ?? 0) + (e.key === 'ArrowRight' ? 1 : -1))),
      )
    }
  }
  const at = (pos: number) =>
    Math.max(0, Math.min(xs.length - 1, Math.round((pos - left) / step - (cols ? 0.5 : 0))))
  const rows =
    ix !== null
      ? data.map((s) => [s.label, s.format ? s.format(s.points[ix].value) : number(s.points[ix].value)])
      : []
  const spoken = ix === null ? '' : formatDay(xs[ix].day) + '. ' + rows.map((r) => r.join(' ')).join(', ')
  if (type === 'Table')
    return (
      <div className="table-wrap" ref={ref}>
        <table>
          <thead>
            <tr>
              <th>Report date</th>
              {data.map((s) => (
                <th className="right" key={s.label}>
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {xs.map((p, i) => (
              <tr key={p.day}>
                <td>
                  {onSelect ? (
                    <button className="textlink" onClick={() => onSelect(i)}>
                      {formatDay(p.day)}
                    </button>
                  ) : (
                    formatDay(p.day)
                  )}
                </td>
                {data.map((s) => (
                  <td className="right" key={s.label}>
                    {s.format ? s.format(s.points[i].value) : number(s.points[i].value)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  if (!xs.length)
    return (
      <div ref={ref} className="dim">
        No dates in this scope.
      </div>
    )
  return (
    <div ref={ref} className={'chart ' + (onSelect ? 'interactive' : '')} data-testid={'plot-' + name}>
      <svg
        viewBox={'0 0 ' + w + ' ' + h}
        width={w}
        height={h}
        role="slider"
        aria-label={name + ' by day. Arrow keys to explore.' + (onSelect ? ' Enter opens details.' : '')}
        aria-valuemin={1}
        aria-valuemax={xs.length}
        aria-valuenow={(ix ?? xs.length - 1) + 1}
        aria-valuetext={spoken || formatDay(xs.at(-1)!.day)}
        tabIndex={0}
        onKeyDown={keyboard}
        onFocus={() => {
          if (ix === null) update(xs.length - 1)
        }}
        onBlur={() => update(null)}
        onPointerMove={(e) => update(at(e.clientX - e.currentTarget.getBoundingClientRect().left))}
        onPointerLeave={() => update(null)}
        onClick={(e) => {
          const i = at(e.clientX - e.currentTarget.getBoundingClientRect().left)
          update(i)
          onSelect?.(i)
        }}
      >
        <title>{name + '. ' + series.map((s) => s.label).join(', ')}</title>
        {vals.map((v, i) => (
          <g key={i}>
            <line
              x1={left}
              x2={w - right}
              y1={y(v)}
              y2={y(v)}
              stroke="var(--grid)"
              strokeDasharray={i === 0 ? '' : '3 3'}
            />
            <text x={left - 10} y={y(v) + 4} textAnchor="end">
              {label(v)}
            </text>
          </g>
        ))}
        {tickI.map((i, j) => (
          <text
            key={i}
            x={j === 0 ? left - 3 : j === tickI.length - 1 ? w - 1 : x(i)}
            y={h - 4}
            textAnchor={j === 0 ? 'start' : j === tickI.length - 1 ? 'end' : 'middle'}
          >
            {formatDay(xs[i].day)}
          </text>
        ))}
        {reference != null && (
          <line
            x1={left}
            x2={w - right}
            y1={y(reference)}
            y2={y(reference)}
            stroke="var(--slate)"
            strokeDasharray="5 4"
            strokeWidth="1.5"
          />
        )}
        {ix !== null && (
          <line x1={x(ix)} x2={x(ix)} y1={top} y2={bottom} stroke="var(--slate)" strokeDasharray="3 3" />
        )}
        {cols &&
          xs.map((_, i) => {
            let sum = 0
            const total = totals[i]
            return (
              <g key={i} opacity={ix === null || ix === i ? 1 : 0.55}>
                <defs>
                  <clipPath id={id + i}>
                    <rect
                      x={x(i) - bw / 2}
                      width={bw}
                      y={y(total)}
                      height={Math.max(0, bottom - y(total) + 3)}
                      rx={Math.min(3, bw / 3)}
                    />
                  </clipPath>
                </defs>
                <g clipPath={'url(#' + id + i + ')'}>
                  {data.map((s) => {
                    const v = s.points[i].value
                    if (v === null) return null
                    const from = sum
                    sum += v
                    return (
                      <rect
                        key={s.label}
                        className="data-mark"
                        x={x(i) - bw / 2}
                        width={bw}
                        y={y(sum)}
                        height={Math.max(0, y(from) - y(sum) - (from > 0 ? 1 : 0))}
                        fill={palette[s.color]}
                      />
                    )
                  })}
                </g>
                {total === 0 && (
                  <line
                    x1={x(i) - bw / 2}
                    x2={x(i) + bw / 2}
                    y1={bottom}
                    y2={bottom}
                    stroke="var(--slate)"
                    strokeWidth="1.2"
                  />
                )}
              </g>
            )
          })}
        {!cols &&
          data.map((s) => (
            <g key={s.label} style={{ color: palette[s.color] }}>
              {parts(s.points, x, y).map((group, i) => (
                <g key={i}>
                  {!multi && (
                    <polygon
                      points={
                        group.join(' ') +
                        ' ' +
                        group.at(-1)!.split(',')[0] +
                        ',' +
                        bottom +
                        ' ' +
                        group[0].split(',')[0] +
                        ',' +
                        bottom
                      }
                      fill="currentColor"
                      opacity=".06"
                    />
                  )}
                  <polyline
                    className="data-mark"
                    fill="none"
                    points={group.join(' ')}
                    stroke="currentColor"
                    strokeWidth="2.1"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                </g>
              ))}
              {s.points.map((p, i) =>
                p.value === null ? null : (
                  <circle
                    key={i}
                    cx={x(i)}
                    cy={y(p.value)}
                    r={
                      ix === i ||
                      i === s.points.length - 1 ||
                      (s.points[i - 1]?.value == null && s.points[i + 1]?.value == null)
                        ? 3.4
                        : 0
                    }
                    fill="currentColor"
                    stroke="white"
                    strokeWidth="1.2"
                  />
                ),
              )}
            </g>
          ))}
      </svg>
      {ix !== null && (
        <div
          className="plot-tip"
          aria-live="polite"
          style={{ left: Math.max(2, Math.min(w - 176, x(ix) > w * 0.55 ? x(ix) - 181 : x(ix) + 10)) }}
        >
          <strong>{formatDay(xs[ix].day, false, true)}</strong>
          {rows.map(([k, v], i) => (
            <div key={k}>
              <span>
                <span className="dot" style={{ background: palette[data[i].color] }} />
                {k}
              </span>{' '}
              <b>{v}</b>
            </div>
          ))}
        </div>
      )}
      {labels && (multi || reference != null) && (
        <div className="legend">
          {series.map((s) => (
            <span key={s.label}>
              <span className="dot" style={{ background: palette[s.color] }} />
              {s.label}
            </span>
          ))}
          {reference != null && (
            <span>
              <i /> Reference {series[0].format?.(reference) ?? number(reference)}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
