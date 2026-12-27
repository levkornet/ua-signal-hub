import { Btn, Flag, Hint, Person, roleIcon, Tag, type Tone } from '@/components/Common'
import { useHub } from '@/state/hub'
import { formatDay, ownerName, scopeRoles } from '@shared/domain'
import { type Signal } from '@shared/engine'
import { roles, type Filters, type History, type Role } from '@shared/schema'
import {
  dayName,
  partFor,
  stanceHelp,
  usual,
  type EvidenceTile,
  type Part,
  type Stance,
  type Story,
} from '@shared/story'
import {
  ArrowLeftRight,
  ArrowRight,
  Ban,
  CalendarClock,
  CircleCheck,
  CircleDot,
  Eye,
  FilePenLine,
  FlaskConical,
  Gauge,
  Search,
  ShieldAlert,
  SquareCheckBig,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'
import { Fragment, useLayoutEffect, useRef, type ReactNode } from 'react'

const stanceIcon: Record<Stance, LucideIcon> = {
  supports: CircleCheck,
  contradicts: ArrowLeftRight,
  context: CircleDot,
  missing: TriangleAlert,
  na: Ban,
}
// Colour is never the only cue: every tile also carries an icon and a written label.
export const stanceTone = (t: Pick<EvidenceTile, 'stance' | 'tag'>): Tone =>
  t.stance === 'supports'
    ? 'teal'
    : t.stance === 'missing'
      ? 'red'
      : t.stance === 'contradicts' || t.tag === 'Contrast'
        ? 'amber'
        : t.stance === 'na'
          ? 'slate'
          : 'blue'
export const stanceName: Record<Stance, string> = {
  supports: 'Supports the pattern',
  contradicts: 'Counter-evidence',
  context: 'Context only',
  missing: 'Missing or not usable',
  na: 'Not applicable',
}
export const queueLabel = (s: Pick<Signal, 'queue'>) =>
  s.queue === 'Integrity' ? 'Data issue' : s.queue === 'Watch' ? 'Watch only' : 'Needs review'
export const queueTone = (s: Pick<Signal, 'queue'>): Tone =>
  s.queue === 'Integrity' ? 'red' : s.queue === 'Watch' ? 'amber' : 'teal'
const queueIcon = (s: Pick<Signal, 'queue'>) =>
  s.queue === 'Integrity' ? ShieldAlert : s.queue === 'Watch' ? Eye : SquareCheckBig

export function KindTag({ signal }: { signal: Signal }) {
  return (
    <Tag kind={queueTone(signal)} icon={queueIcon(signal)}>
      {queueLabel(signal)}
    </Tag>
  )
}
export function Strength({ story }: { story: Story }) {
  return (
    <span className={'strength ' + story.strength.tone} title={story.strength.tip}>
      {story.strength.label === 'On hold' ? <ShieldAlert size={13} /> : <Gauge size={13} />}
      {story.strength.label}
    </span>
  )
}
export function Scope({ signal: s, story }: { signal: Signal; story: Story }) {
  return (
    <span className="story-scope" title="Market · product · fictional brand · theme">
      <Flag market={s.scope.market} />
      <span>
        {s.scope.market} · {s.scope.product} · {s.scope.brand} · {story.theme}
      </span>
    </span>
  )
}
export function StanceTag({ tile }: { tile: EvidenceTile }) {
  const Icon = stanceIcon[tile.stance]
  return (
    <span className={'stance ' + stanceTone(tile)} title={stanceHelp[tile.stance]}>
      <Icon size={12} />
      {tile.tag}
    </span>
  )
}
// Short source names for the small tiles. The metric label carries the operating system.
const compact: Record<string, string> = { 'App Store (iOS)': 'App Store', 'Business reporting': 'Reporting' }
// One piece of evidence: who sees it, which metric, reference and current value, and how it bears on the pattern.
export function Chip({ tile, onOpen }: { tile: EvidenceTile; onOpen?: () => void }) {
  const body = (
    <>
      <span className="chip-source">{compact[tile.source] ?? tile.source}</span>
      <span className="chip-metric">{tile.brief}</span>
      <span className="chip-values">
        {tile.ref !== null && (
          <>
            <span className="chip-ref">{tile.ref}</span>
            <ArrowRight size={12} aria-label="to" />
          </>
        )}
        <b>{tile.now}</b>
        {tile.deltaShort && <em>{tile.deltaShort}</em>}
      </span>
      <StanceTag tile={tile} />
    </>
  )
  const label =
    tile.source +
    ', ' +
    tile.label +
    ': ' +
    (tile.ref !== null ? tile.ref + ' to ' : '') +
    tile.now +
    (tile.delta ? ', ' + tile.delta : '') +
    '. ' +
    tile.tag +
    '.'
  return onOpen ? (
    <button
      type="button"
      className={'chip ' + stanceTone(tile)}
      onClick={onOpen}
      aria-label={label + ' Open source.'}
      data-testid={'chip-' + tile.id}
    >
      {body}
    </button>
  ) : (
    <div
      className={'chip ' + stanceTone(tile)}
      role="group"
      aria-label={label}
      data-testid={'chip-' + tile.id}
    >
      {body}
    </div>
  )
}
// True when at least one row is a comparison with the usual weekday (not a limit, a count or a check).
const comparison = (t: EvidenceTile) => t.ref !== null && !!t.metric && !t.id.startsWith('source-')
export const compares = (story: Story) => story.chips.some(comparison)
// A card that opens with a status row (a late source, say) and continues with comparisons. Its
// comparison label belongs with the rows it describes, not above the status row.
const statusFirst = (story: Story) => compares(story) && !comparison(story.chips[0])
// Says once, next to the numbers, what each "before → now" pair compares.
export function Versus({ day, story, inline }: { day: string; story?: Story; inline?: boolean }) {
  if (story && (!compares(story) || (!inline && statusFirst(story)))) return null
  return (
    <span
      className={inline ? 'versus chips-versus' : 'versus'}
      data-testid="versus"
      title={
        'Each value is compared with the ' + usual(day) + ': the median of the last four matching weekdays.'
      }
    >
      {usual(day)} → {dayName(day)}
    </span>
  )
}
const legend: [Stance, string, string][] = [
  ['supports', 'Supports', 'moved the way the pattern describes'],
  ['contradicts', 'Contrast', 'did not follow, or does not match'],
  ['context', 'Context only', 'steady or for reference, so not support'],
  ['missing', 'Late or not usable', 'late, failed or too small: unknown, never read as zero'],
]
const strengths: [string, string][] = [
  ['Strong', 'independent measured sources agree'],
  ['Moderate', 'one source, an estimate or no comparison group'],
  ['Weak', 'sample too small to read'],
  ['On hold', 'required data is late or failed a check'],
]
export const tagHelp =
  'Each row is one source’s own metric: its usual level for this weekday, then the report day. The tag says how the row bears on the pattern. Green supports it, amber is a contrast or mismatch, blue is context only, red is late, failed or too small to read (unknown, never zero).'
const statuses: [string, string][] = [
  ['Needs review', 'a change that met its rule, for a person to check'],
  ['Data issue', 'late or conflicting data puts a metric on hold'],
  ['Watch only', 'too little data to judge, so no action yet'],
]
// Defines the evidence tags and the strength label where they are used. Today adds the card statuses.
export function StanceLegend({ status = false }: { status?: boolean }) {
  return (
    <div className="stance-legend" data-testid="stance-legend">
      <p>
        <b>Reading the tags:</b>
        {legend.map(([stance, name, means]) => {
          const Icon = stanceIcon[stance]
          return (
            <span key={stance}>
              <span className={'stance ' + stanceTone({ stance, tag: name })}>
                <Icon size={12} />
                {name}
              </span>{' '}
              {means}
            </span>
          )
        })}
        <span>The colour and icon show the group. The words on a tag say what was found.</span>
      </p>
      <p data-testid="strength-legend">
        <b>Evidence strength:</b>
        {strengths.map(([name, means]) => (
          <span key={name}>
            <i>{name}</i> {means}
          </span>
        ))}
        <span>It describes data quality, not expected results.</span>
      </p>
      {status && (
        <p data-testid="status-legend">
          <b>Card status:</b>
          {statuses.map(([name, means]) => (
            <span key={name}>
              <i>{name}</i> {means}
            </span>
          ))}
        </p>
      )}
    </div>
  )
}
// True when nothing spills out of a tile and every metric label keeps to the given number of lines.
const readable = (grid: HTMLElement, lines: number) =>
  grid.scrollWidth <= grid.clientWidth + 1 &&
  [...grid.querySelectorAll<HTMLElement>('.chip')].every((chip) => {
    const metric = chip.querySelector<HTMLElement>('.chip-metric')
    if (!metric || chip.scrollWidth > chip.clientWidth + 1 || metric.scrollWidth > metric.clientWidth + 1)
      return false
    return (
      metric.getBoundingClientRect().height <= parseFloat(getComputedStyle(metric).lineHeight) * lines + 2
    )
  })
// The style sheet offers three densities by width: one row per item, two lines, or a small stacked tile.
// Long numbers can make the denser ones unreadable at a width that suits short ones, so the layout is
// measured and stepped down one level at a time until every label is readable.
function useDensity(key: string) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = box.current
    const grid = el?.firstElementChild as HTMLElement | null
    if (!el || !grid || typeof ResizeObserver === 'undefined') return
    let seen = -1
    const fit = () => {
      const width = el.getBoundingClientRect().width
      seen = width
      grid.classList.remove('two-line', 'stacked')
      if (width < 380) return
      if (width >= 500) {
        if (readable(grid, 1)) return
        grid.classList.add('two-line')
      }
      if (readable(grid, 2)) return
      grid.classList.remove('two-line')
      grid.classList.add('stacked')
    }
    fit()
    const watch = new ResizeObserver(() => {
      if (Math.abs(el.getBoundingClientRect().width - seen) > 0.5) fit()
    })
    watch.observe(el)
    let live = true
    document.fonts?.ready.then(() => live && fit())
    return () => {
      live = false
      watch.disconnect()
    }
  }, [key])
  return box
}
export function Chips({
  story,
  onOpen,
  day,
}: {
  story: Story
  onOpen?: (t: EvidenceTile) => void
  day?: string
}) {
  const box = useDensity(story.chips.map((t) => [t.id, t.ref, t.now, t.deltaShort, t.tag].join()).join('|'))
  // With a status row first, the comparison label sits directly above the first row it applies to.
  const labelAt = day && statusFirst(story) ? story.chips.findIndex(comparison) : -1
  return (
    <div className="chips" data-testid="evidence-chips" ref={box}>
      <div className="chips-grid">
        {story.chips.map((t, i) => (
          <Fragment key={t.id}>
            {i === labelAt && <Versus day={day!} story={story} inline />}
            <Chip tile={t} onOpen={onOpen ? () => onOpen(t) : undefined} />
          </Fragment>
        ))}
      </div>
    </div>
  )
}
function PartLine({ part, mine, full }: { part: Part; mine: boolean; full: boolean }) {
  const Icon = roleIcon[part.role]
  return (
    <li className={'part' + (mine ? ' mine' : '')} data-testid={'part-' + part.role}>
      <span className="part-who">
        {mine && <span className="part-you">Your part</span>}
        <span className={'part-kind' + (part.lead ? ' lead' : '')}>{part.lead ? 'Lead' : 'Support'}</span>
        <Icon size={14} />
        <b>{ownerName[part.role]}:</b>
      </span>{' '}
      <span className="part-check">{full || mine ? part.check : part.short}</span>
      {mine && <span className="part-why">Why you: {part.why}</span>}
    </li>
  )
}
// Lead and supporting roles, each with its own check. In a role view the reader's part comes first.
export function Parts({
  story,
  role,
  full = false,
  signal,
}: {
  story: Story
  role: Filters['role']
  full?: boolean
  signal?: Signal
}) {
  const mine = partFor(story, role)
  const rest = story.parts.filter((p) => p !== mine)
  const inArea = !signal || role === 'All' || scopeRoles(signal.scope).includes(role)
  return (
    <ul className="parts" data-testid="parts">
      {mine && <PartLine part={mine} mine full />}
      {role !== 'All' && !mine && (
        <li className="part outside" data-testid="part-none">
          <span className="part-check">
            {inArea
              ? 'No check for ' + ownerName[role as Role] + ' here. Shown because it is in your product area.'
              : 'No check for ' +
                ownerName[role as Role] +
                ' here. This ' +
                signal!.scope.product +
                ' case is outside your product area.'}
          </span>
        </li>
      )}
      {rest.map((p) => (
        <PartLine key={p.role} part={p} mine={false} full={full} />
      ))}
    </ul>
  )
}
// Role names for the one-click prompt: the header picker's own wording, with PPC and ASO kept short so
// the prompt stays on the title line. Their full names are in the tooltip.
const roleShort: Record<Role, string> = {
  Sports: 'Paid Social · Sports',
  Gaming: 'Paid Social · Gaming',
  PPC: 'PPC',
  ASO: 'ASO',
  Measurement: 'Measurement',
}
// Shown until a role is chosen: one click puts the reader's own part first on every card.
export function RoleAsk({ label = 'See your part:', plain = false }: { label?: string; plain?: boolean }) {
  const { filters, setFilters } = useHub()
  if (filters.role !== 'All') return null
  return (
    <span className="role-ask" role="group" aria-label="Choose your role" data-testid="role-ask">
      <span>{label}</span>
      {roles.map((r) => {
        const Icon = roleIcon[r]
        return (
          <button
            key={r}
            type="button"
            data-testid={'role-ask-' + r}
            title={'Show what ' + ownerName[r] + ' leads or supports today'}
            onClick={() => setFilters({ role: r })}
          >
            {!plain && <Icon size={13} />}
            {roleShort[r]}
          </button>
        )
      })}
    </span>
  )
}
// The explicit hold. On a card the evidence rows already show what failed, so the short form lists what is paused.
export function HoldLine({ story, short = false }: { story: Story; short?: boolean }) {
  if (!story.hold && !story.held.length) return null
  const paused = story.held.join(', ')
  return (
    <p className={'hold-line' + (short ? ' short' : '')} data-testid="hold-line">
      <ShieldAlert size={14} />
      <span>
        {short && paused ? (
          <>
            <b>On hold until resolved:</b> {paused}.
          </>
        ) : (
          <>
            {story.hold && (
              <>
                <b>On hold:</b> {story.hold}.{' '}
              </>
            )}
            {paused && <>Paused until resolved: {paused}.</>}
          </>
        )}
      </span>
    </p>
  )
}
export function ReviewState({ signal: s }: { signal: Signal }) {
  const { actions, statusOf } = useHub()
  const a = actions.find((v) => v.signal_id === s.id)
  if (!a) return null
  return (
    <span className="review-state" data-testid={'state-' + s.scope.id}>
      <FilePenLine size={13} />
      {statusOf(s)} · {ownerName[a.owner]} · due {formatDay(a.due)}
    </span>
  )
}
// The Today card: decision first, then the cross-channel evidence, then who checks what.
export function DecisionCard({
  signal: s,
  story,
  history,
  readOnly = false,
  extra,
}: {
  signal: Signal
  story?: Story
  history?: History
  readOnly?: boolean
  extra?: ReactNode
}) {
  const { storyOf, filters, inspect, open, actions, lab, tour } = useHub()
  const v = story ?? storyOf(s)
  const a = readOnly ? undefined : actions.find((x) => x.signal_id === s.id)
  return (
    <article className={'decision ' + queueTone(s)} data-testid={'card-signal-' + s.scope.id}>
      <header className="decision-meta">
        <KindTag signal={s} />
        <Strength story={v} />
        <Scope signal={s} story={v} />
        <span className="urgency">
          <CalendarClock size={13} />
          {v.urgency} · review by {formatDay(v.due)}
        </span>
      </header>
      <div className="decision-head">
        <h3 data-testid={'headline-' + s.scope.id}>{v.headline}</h3>
        <div className="decision-cta">
          {!readOnly && !tour && (
            <button
              type="button"
              className="textlink compact"
              data-testid={'whatif-' + s.scope.id}
              title="Opens this case in the Scenario Lab. Change one input and see what still needs attention."
              onClick={() => lab(s.scope.id)}
            >
              <FlaskConical size={14} />
              Try a what-if
            </button>
          )}
          <Btn
            id={'evidence-' + s.scope.id}
            icon={Search}
            onClick={() => (history ? open({ type: 'signal', signal: s, history }) : inspect(s))}
          >
            See evidence
          </Btn>
          {!readOnly && !tour && (
            <Btn
              kind="default"
              id={'review-' + s.scope.id}
              icon={FilePenLine}
              onClick={() => open({ type: 'review', signal: s, action: a })}
            >
              {a ? 'Update review' : v.cta}
            </Btn>
          )}
        </div>
      </div>
      <div className="decision-body">
        <section className="decision-evidence" aria-label="What changed across channels">
          <h4>
            What changed across channels
            <Hint text={tagHelp} />
            <Versus day={s.report_date} story={v} />
          </h4>
          <Chips story={v} day={s.report_date} />
          <p className="decision-why">
            <b>Why this matters:</b> {v.why}
          </p>
          <HoldLine story={v} short />
        </section>
        <section className="decision-roles" aria-label="Who checks what">
          <h4>
            Who checks what
            {!readOnly && <ReviewState signal={s} />}
          </h4>
          <Parts story={v} role={filters.role} signal={s} />
        </section>
      </div>
      {extra}
    </article>
  )
}
// A one-line version for lists: headline, scope, strongest evidence and the lead.
export function StoryRow({ signal: s, children }: { signal: Signal; children?: ReactNode }) {
  const { storyOf, inspect, filters } = useHub()
  const v = storyOf(s)
  const mine = partFor(v, filters.role)
  return (
    <div className={'story-row ' + queueTone(s)} data-testid={'row-signal-' + s.scope.id}>
      <button
        type="button"
        className="story-row-main"
        onClick={() => inspect(s)}
        aria-label={'See evidence: ' + v.headline}
      >
        <span className="story-row-top">
          <KindTag signal={s} />
          <Scope signal={s} story={v} />
        </span>
        <strong>{v.headline}</strong>
        <span className="story-row-evidence">
          {v.chips.map((t) => (
            <span key={t.id} className={'mini ' + stanceTone(t)}>
              <i />
              {t.source} · {t.brief}: {t.ref !== null ? t.ref + ' → ' : ''}
              {t.now}
              {t.deltaShort ? ' (' + t.deltaShort + ')' : ''} · {t.tag}
            </span>
          ))}
        </span>
        {mine && (
          <span className="story-row-part">
            <b>Your part ({mine.lead ? 'lead' : 'support'}):</b> {mine.short}
          </span>
        )}
      </button>
      <div className="story-row-side">
        <span className="story-row-lead">
          <span className="subtle">Lead</span>
          <Person role={s.lead} />
        </span>
        <ReviewState signal={s} />
        {children}
      </div>
    </div>
  )
}
