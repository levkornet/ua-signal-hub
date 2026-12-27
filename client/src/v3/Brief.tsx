// Morning brief: three business tiles for one scope and at most three decisions. Nothing else.
import {
  defaultConfig,
  initial3,
  lensOptions,
  type BusinessDecision,
  type Kpi,
  type ScopeKpis,
  type Tone,
} from '@shared/v3'
import { ChevronRight, Clock, FlaskConical, RotateCcw } from 'lucide-react'
import type { ReactNode } from 'react'
import { useV3 } from './ctx'
import { PageHeader } from './Shell'
import {
  Button,
  Card,
  Chip,
  Empty,
  EvidenceChip,
  KpiTile,
  Sparkline,
  StatusIcon,
  TargetBar,
  euro,
  num,
  signed,
} from './ui'

const value = (k: Kpi) => (k.status !== 'ok' ? 'N/A' : k.unit === '€' ? euro(k.value) : num(k.value))
const change = (k: Kpi) => (k.change.rel === null ? undefined : signed(k.change.rel))
// Cost colour rule: red only when the cost itself is at risk, amber for N/A, otherwise ink. Never green.
const costInk = (k: Kpi): Tone | undefined =>
  k.status !== 'ok' ? 'warn' : k.tone === 'bad' ? 'bad' : undefined
const costDelta = (k: Kpi): Tone => (k.tone === 'bad' ? 'bad' : 'neutral')
const roleShort = (r: string) => lensOptions.find((l) => l.value === r)?.short ?? r
const cfg = defaultConfig
type Where = { market: string; product: string; path: string }
/** Market and product shared by every scope on screen are said once in the eyebrow, not on each item. */
const sharedParts = (all: Where[]) =>
  all.length > 1
    ? {
        market: all.every((w) => w.market === all[0].market) ? all[0].market : '',
        product: all.every((w) => w.product === all[0].product) ? all[0].product : '',
      }
    : { market: '', product: '' }
const placeOf = (w: Where, c: { market: string; product: string }, pathFirst = false) => {
  const rest = [c.market ? '' : w.market, c.product ? '' : w.product].filter(Boolean)
  return (pathFirst ? [w.path, ...rest] : [...rest, w.path]).join(' · ')
}
/** Full reference on desktop, a short one on mobile. */
const Ref = ({ wide, narrow }: { wide: string; narrow: ReactNode }) => (
  <>
    <span className="br-hide-sm">{wide}</span>
    <span className="br-show-sm">{narrow}</span>
  </>
)

function FocusTiles({ s }: { s: ScopeKpis }) {
  const { cpa, acquisitions: acq, spend } = s
  // One explanation per shared reason: later tiles point back to the first instead of repeating it.
  const seen: { reason: string; label: string }[] = []
  const why = (k: Kpi, label: string) => {
    const first = seen.find((x) => x.reason === k.reason)
    if (first) return 'Same reason as ' + first.label
    seen.push({ reason: k.reason, label })
    return k.reason
  }
  const rCpa = cpa.status !== 'ok' ? why(cpa, 'cost') : ''
  const rAcq = acq.status !== 'ok' ? why(acq, 'acquisitions') : ''
  const rSpend = spend.status !== 'ok' ? why(spend, 'spend') : ''
  return (
    <div className="br-tiles">
      <KpiTile
        testid="kpi-cpa"
        label="Cost / acquisition"
        value={value(cpa)}
        valueTone={costInk(cpa)}
        change={
          change(cpa) && (
            <>
              {change(cpa)}
              <span className="br-hide-md">&nbsp;vs baseline</span>
            </>
          )
        }
        changeTone={costDelta(cpa)}
        unavailable={cpa.status !== 'ok'}
        reason={rCpa}
        sub={
          <>
            <Ref
              wide={'Target ' + euro(cpa.target) + ' · base ' + euro(cpa.baseline)}
              narrow={
                <>
                  <span className="br-line">Target {euro(cpa.target)}</span>
                  <span className="br-line">Base {euro(cpa.baseline)}</span>
                </>
              }
            />
            {cpa.vsTarget.state === 'within' ? (
              <span className="br-within">Within {cfg.cpaAboveTargetPct}% of target</span>
            ) : null}
          </>
        }
        graphic={
          <TargetBar
            value={cpa.value}
            target={cpa.target}
            tone={cpa.tone === 'bad' ? 'bad' : 'neutral'}
            label={value(cpa) + ' against a ' + euro(cpa.target) + ' target'}
          />
        }
      />
      <KpiTile
        testid="kpi-acquisitions"
        label="Verified acquisitions"
        value={value(acq)}
        change={change(acq)}
        changeTone={acq.tone}
        unavailable={acq.status !== 'ok'}
        reason={rAcq}
        sub={<Ref wide={'Baseline ' + num(acq.baseline)} narrow={'Base ' + num(acq.baseline)} />}
        graphic={<Sparkline points={acq.trend} tone={acq.tone} />}
      />
      <KpiTile
        testid="kpi-spend"
        label="Matched spend"
        value={value(spend)}
        change={change(spend)}
        changeTone={spend.tone}
        unavailable={spend.status !== 'ok'}
        reason={rSpend}
        sub={<Ref wide={'Baseline ' + euro(spend.baseline)} narrow={'Base ' + euro(spend.baseline)} />}
        graphic={<Sparkline points={spend.trend} tone="neutral" />}
      />
    </div>
  )
}

/** Whole-team view: explicit per-scope cost, never a total across scopes. */
function ScopedTiles({
  ranked,
  shown,
  common,
}: {
  ranked: ScopeKpis[]
  shown: string[]
  common: { market: string; product: string }
}) {
  const firstWith = (s: ScopeKpis) =>
    ranked.find((x) => x.cpa.status !== 'ok' && x.cpa.reason === s.cpa.reason)
  return (
    <div className="br-tiles br-tiles-scoped">
      {ranked.map((s) => (
        <KpiTile
          key={s.scope.id}
          testid="kpi-scope"
          label={placeOf(s.scope, common)}
          value={value(s.cpa)}
          valueTone={costInk(s.cpa)}
          change={change(s.cpa)}
          changeTone={costDelta(s.cpa)}
          unavailable={s.cpa.status !== 'ok'}
          reason={
            // The decision card or row below already gives the reason for scopes it covers.
            s.decisionId && shown.includes(s.decisionId)
              ? 'See decision below'
              : firstWith(s) === s
                ? s.cpa.reason
                : 'Same reason as the ' + ['first', 'second'][ranked.indexOf(firstWith(s)!)] + ' tile'
          }
          sub={'Target ' + euro(s.cpa.target)}
        />
      ))}
    </div>
  )
}

function TopDecision({ d, place }: { d: BusinessDecision; place: string }) {
  const { openDecision } = useV3()
  return (
    <Card
      as="article"
      stripe
      tone={d.tone}
      className="br-top"
      testid="top-decision"
      aria-labelledby="br-top-title"
    >
      <div className="br-top-head">
        <Chip tone={d.tone}>{d.label}</Chip>
        <span className="br-top-scope" data-testid="top-scope">
          {place ? place + ' · ' : ''}
          {roleShort(d.ownerRole)} leads
        </span>
      </div>
      <h3 id="br-top-title" className="br-top-title" data-testid="decision-title">
        {d.title}
      </h3>
      {d.chips.length ? (
        <div className="br-chips">
          {d.chips.slice(0, 3).map((c) => (
            <EvidenceChip
              key={c.id}
              label={c.label}
              change={c.change}
              tone={c.tone}
              title={c.note}
              onClick={() => openDecision(d.id)}
            />
          ))}
        </div>
      ) : null}
      <div className="br-top-foot">
        <p className="br-next" data-testid="next-step">
          <strong>Next step:</strong> {lower(d.myNextAction)}
        </p>
        <button
          type="button"
          className="u-btn u-btn-primary br-open"
          data-testid="open-decision"
          onClick={() => openDecision(d.id)}
        >
          <span>Open decision</span>
          <ChevronRight size={16} aria-hidden />
        </button>
      </div>
    </Card>
  )
}
const lower = (s: string) => (s && /^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s)

function rowLine(
  d: BusinessDecision,
  local: boolean,
  brief: boolean,
  common: { market: string; product: string },
) {
  // In the multi-scope view the row names its scope only; the evidence is one click away.
  const bits = d.chips.slice(0, local ? 2 : brief ? 0 : 1).map((c) => c.label + ' ' + c.change)
  const where = [local ? d.scope.path : placeOf(d.scope, common, true)]
  return [...where, ...(bits.length || brief ? bits : [d.summary])].join(' · ')
}

function DecisionRow({
  d,
  local,
  brief,
  common,
}: {
  d: BusinessDecision
  local: boolean
  brief: boolean
  common: { market: string; product: string }
}) {
  const { openDecision } = useV3()
  return (
    <button
      type="button"
      className="u-card br-row"
      data-testid="decision-row"
      data-decision-id={d.id}
      onClick={() => openDecision(d.id)}
    >
      <span className={'br-row-icon u-ink-' + d.tone}>
        <StatusIcon tone={d.tone} size={16} />
      </span>
      <span className="br-row-text">
        <Chip tone={d.tone} icon={false} className="br-row-chip-sm">
          {d.label}
        </Chip>
        <span className="br-row-title">{d.title}</span>
        <span className="br-row-sub">{rowLine(d, local, brief, common)}</span>
      </span>
      <Chip tone={d.tone} icon={false} className="br-row-chip">
        {d.label}
      </Chip>
      <ChevronRight size={18} aria-hidden className="br-row-chev" />
    </button>
  )
}

export function Brief() {
  const { model, settings, go, resetWhatIfs } = useV3()
  const f = settings.filters
  const focus = model.focus
  const single = model.scopes.length === 1 && focus?.scope.id === model.scopes[0].scope.id
  const scoped = !focus || (!single && (f.market === 'All' || f.product === 'All'))
  const scopeLine =
    !scoped && focus
      ? [focus.scope.market, focus.scope.product, focus.scope.cohort].join(' / ')
      : [
          f.market === 'All' ? 'All markets' : f.market,
          f.product === 'All' ? 'All products' : f.product,
        ].join(' / ')
  const [top, ...rest] = model.top
  const order = model.decisions.map((d) => d.id)
  const rank = (k: ScopeKpis) => {
    const i = k.decisionId ? order.indexOf(k.decisionId) : -1
    return i < 0 ? 99 : i
  }
  const ranked = [...model.scopes].sort((a, b) => rank(a) - rank(b)).slice(0, 3)
  const common = scoped
    ? sharedParts([...ranked.map((k) => k.scope), ...model.top.map((d) => d.scope)])
    : { market: '', product: '' }
  const more = model.decisions.length
  const mine = model.lens === 'All' ? 0 : model.decisions.filter((d) => d.ownerRole === model.lens).length
  const tweaked = Object.values(settings.tweaks).some((t) => t && Object.keys(t).length)
  const hh = (n: number) => String(n).padStart(2, '0') + ':00'
  // Quiet-day reason, only when it is true for every scope in view.
  const calm =
    model.scopes.length > 0 &&
    model.scopes.every(
      (k) =>
        k.cpa.status === 'ok' &&
        k.cpa.vsTarget.rel !== null &&
        k.cpa.vsTarget.rel < cfg.cpaAboveTargetPct &&
        k.cpa.change.rel !== null &&
        Math.abs(k.cpa.change.rel) < cfg.cpaAboveBaselinePct,
    )
  return (
    <div className="br" data-testid="brief-main">
      <PageHeader title="Morning brief" scope={scopeLine} />
      {model.modified ? (
        <div className="br-modified" data-testid="brief-modified" role="status">
          {tweaked ? <FlaskConical size={16} aria-hidden /> : <Clock size={16} aria-hidden />}
          <span>
            {tweaked ? (
              <>
                <strong>What-if applied.</strong> Results recomputed.
              </>
            ) : (
              <>
                <strong>Read at {hh(settings.clock)}</strong> instead of {hh(initial3.clock)}.
              </>
            )}
          </span>
          <Button variant="ghost" size="sm" icon={<RotateCcw size={14} aria-hidden />} onClick={resetWhatIfs}>
            Reset
          </Button>
        </div>
      ) : null}
      <section aria-labelledby="br-perf" className="br-perf">
        <h2 id="br-perf" className={'br-eyebrow' + (scoped ? ' br-eyebrow-scoped' : '')}>
          {scoped ? (
            <span className="br-eyebrow-lead">
              {common.market || common.product
                ? [common.market, common.product].filter(Boolean).join(' · ') +
                  ': cost / acquisition by path. '
                : 'Cost / acquisition by scope. '}
            </span>
          ) : null}
          {model.periodLine}
        </h2>
        {scoped ? (
          model.scopes.length ? (
            <ScopedTiles ranked={ranked} shown={model.top.map((d) => d.id)} common={common} />
          ) : (
            <Empty title="Nothing in this view">Choose another market or product.</Empty>
          )
        ) : (
          <FocusTiles s={focus!} />
        )}
      </section>
      <section aria-labelledby="br-today" className="br-today">
        <div className="br-today-head">
          <h2 id="br-today">Today&rsquo;s decisions</h2>
          {more > 0 ? (
            <a
              href="#/explore"
              className="br-more"
              onClick={(e) => {
                e.preventDefault()
                go('/explore')
              }}
            >
              {(more === 1 ? '1 item' : more + ' items') + (mine && !scoped ? ' · you lead ' + mine : '')}
              <ChevronRight size={16} aria-hidden />
            </a>
          ) : null}
        </div>
        {top ? (
          <>
            <TopDecision
              d={top}
              place={
                scoped ? placeOf(top.scope, common) : top.scope.id !== focus?.scope.id ? top.scope.label : ''
              }
            />
            {rest.slice(0, 2).map((d) => (
              <DecisionRow
                brief={scoped}
                common={common}
                key={d.id}
                d={d}
                local={
                  !scoped &&
                  d.scope.market === focus?.scope.market &&
                  d.scope.product === focus?.scope.product
                }
              />
            ))}
          </>
        ) : (
          <Empty title="No decision needed today" testid="empty-brief">
            {calm
              ? 'No trigger met. Cost is within ' +
                cfg.cpaAboveTargetPct +
                '% of target and ' +
                cfg.cpaAboveBaselinePct +
                '% of baseline in every scope shown.'
              : 'Cost, volume, funnel and source health were checked for this view.'}
          </Empty>
        )}
      </section>
    </div>
  )
}
