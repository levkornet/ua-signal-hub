// Morning brief: three business tiles for one scope and at most three decisions. Nothing else.
import type { BusinessDecision, Kpi, ScopeKpis } from '@shared/v3'
import { ChevronRight, FlaskConical, RotateCcw } from 'lucide-react'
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

function FocusTiles({ s }: { s: ScopeKpis }) {
  const { cpa, acquisitions: acq, spend } = s
  return (
    <div className="br-tiles">
      <KpiTile
        testid="kpi-cpa"
        label="Cost / acquisition"
        value={value(cpa)}
        valueTone={cpa.status === 'ok' && cpa.vsTarget.state === 'above' ? 'bad' : undefined}
        change={
          change(cpa) && (
            <>
              {change(cpa)}
              <span className="br-hide-sm">&nbsp;vs baseline</span>
            </>
          )
        }
        changeTone={cpa.tone}
        unavailable={cpa.status !== 'ok'}
        reason={cpa.reason}
        sub={'Target ' + euro(cpa.target)}
        graphic={
          <TargetBar
            value={cpa.value}
            target={cpa.target}
            tone={cpa.vsTarget.state === 'above' ? 'bad' : 'good'}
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
        sub={'Baseline ' + num(acq.baseline)}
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
        sub={'Baseline ' + euro(spend.baseline)}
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
          valueTone={s.cpa.status === 'ok' && s.cpa.vsTarget.state === 'above' ? 'bad' : undefined}
          change={change(s.cpa)}
          changeTone={s.cpa.tone}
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
  const impact = d.observedBusinessImpact
  // When the tiles above already describe this scope's cost, the card does not repeat it.
  const showImpact =
    impact.measure !== 'none' && !!impact.value && (showScope || !impact.measure.startsWith('cpa'))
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
        <span className="br-top-scope">
          {showScope ? d.scope.label : null}
          {showScope && showImpact ? ' · ' : null}
          {impact.measure !== 'none' && impact.value ? (
            <span className="br-impact">{impact.value}</span>
          ) : null}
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
          <strong>Your next step:</strong> {lower(d.myNextAction)}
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
  return [local ? d.scope.path : d.scope.label, ...(bits.length ? bits : [d.summary])].join(' · ')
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
  return (
    <div className="br" data-testid="brief-main">
      <PageHeader title="Morning brief" scope={scopeLine} />
      {model.modified ? (
        <div className="br-modified" data-testid="brief-modified" role="status">
          <FlaskConical size={16} aria-hidden />
          <span>
            <strong>What-if applied.</strong> Inputs changed, results recomputed.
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
              {more === 1 ? '1 item' : more + ' items'}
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
            Cost, volume, funnel and source health were checked for this view.
          </Empty>
        )}
      </section>
    </div>
  )
}
