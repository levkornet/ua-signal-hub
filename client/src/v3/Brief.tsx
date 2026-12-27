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
/** Full reference on desktop, a short one on mobile. */
const Ref = ({ wide, narrow }: { wide: string; narrow: string }) => (
  <>
    <span className="br-hide-sm">{wide}</span>
    <span className="br-show-sm">{narrow}</span>
  </>
)

function FocusTiles({ s }: { s: ScopeKpis }) {
  const { cpa, acquisitions: acq, spend } = s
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
              <span className="br-hide-sm">&nbsp;vs baseline</span>
            </>
          )
        }
        changeTone={costDelta(cpa)}
        unavailable={cpa.status !== 'ok'}
        reason={cpa.reason}
        sub={
          <>
            <Ref
              wide={'Target ' + euro(cpa.target) + ' · base ' + euro(cpa.baseline)}
              narrow={'Target ' + euro(cpa.target)}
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
        reason={acq.reason}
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
        reason={spend.reason}
        sub={<Ref wide={'Baseline ' + euro(spend.baseline)} narrow={'Base ' + euro(spend.baseline)} />}
        graphic={<Sparkline points={spend.trend} tone="neutral" />}
      />
    </div>
  )
}

/** Whole-team view: explicit per-scope cost, never a total across scopes. */
function ScopedTiles({ scopes, order }: { scopes: ScopeKpis[]; order: string[] }) {
  const ranked = [...scopes].sort((a, b) => rank(a) - rank(b)).slice(0, 3)
  function rank(s: ScopeKpis) {
    const i = s.decisionId ? order.indexOf(s.decisionId) : -1
    return i < 0 ? 99 : i
  }
  return (
    <div className="br-tiles br-tiles-scoped">
      {ranked.map((s) => (
        <KpiTile
          key={s.scope.id}
          testid="kpi-scope"
          label={s.scope.label}
          value={value(s.cpa)}
          valueTone={costInk(s.cpa)}
          change={change(s.cpa)}
          changeTone={costDelta(s.cpa)}
          unavailable={s.cpa.status !== 'ok'}
          reason={s.cpa.reason}
          sub={'Target ' + euro(s.cpa.target)}
        />
      ))}
    </div>
  )
}

function TopDecision({ d, showScope }: { d: BusinessDecision; showScope: boolean }) {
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
          {showScope ? d.scope.label + ' · ' : ''}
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

function rowLine(d: BusinessDecision, local: boolean) {
  const bits = d.chips.slice(0, local ? 2 : 1).map((c) => c.label + ' ' + c.change)
  const where = local ? [d.scope.path] : [d.scope.path, d.scope.market, d.scope.product]
  return [...where, ...(bits.length ? bits : [d.summary])].join(' · ')
}

function DecisionRow({ d, local }: { d: BusinessDecision; local: boolean }) {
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
        <span className="br-row-sub">{rowLine(d, local)}</span>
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
  const scoped = !focus || (!single && model.lens === 'All' && (f.market === 'All' || f.product === 'All'))
  const scopeLine =
    !scoped && focus
      ? [focus.scope.market, focus.scope.product, focus.scope.cohort].join(' / ')
      : [
          f.market === 'All' ? 'All markets' : f.market,
          f.product === 'All' ? 'All products' : f.product,
        ].join(' / ')
  const [top, ...rest] = model.top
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
          {scoped ? <span className="br-eyebrow-lead">Cost / acquisition by scope. </span> : null}
          {model.periodLine}
        </h2>
        {scoped ? (
          model.scopes.length ? (
            <ScopedTiles scopes={model.scopes} order={model.decisions.map((d) => d.id)} />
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
            <TopDecision d={top} showScope={scoped || top.scope.id !== focus?.scope.id} />
            {rest.slice(0, 2).map((d) => (
              <DecisionRow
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
