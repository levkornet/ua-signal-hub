import {
  Btn,
  ClearScope,
  ConfidenceMark,
  Empty,
  Hint,
  LinkButton,
  Note,
  PageTitle,
  Person,
  Pick,
  QueueMark,
  Where,
} from '@/components/Common'
import { Card } from '@/components/ui/card'
import { useHub } from '@/state/hub'
import { belongs, controls, formatDay, number, scopeFor, scopeRoles, scopes, shift } from '@shared/domain'
import { calculateSignals, type Signal } from '@shared/engine'
import { getSnapshot } from '@shared/fixtures'
import { compare, display, metrics, type Metric } from '@shared/metrics'
import { END, eventState, initial, type Case, type History, type Knobs, type Settings } from '@shared/schema'
import {
  Activity,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
const variants: Partial<Record<Case, Case>> = { C: 'C2', F: 'F2', H: 'H2' }
const descriptions: Record<Case, string> = {
  A: 'Do two independent channels still support an event-related change?',
  B: 'Does the visitor increase still hide a conversion problem?',
  C: 'Check whether frequency and response still move in opposite directions.',
  D: 'Compare a modeled range with measured store traffic. Actual installs are unknown.',
  E: 'Reconcile the two matched counts and verify the mapping separately.',
  F: 'A late report is not zero demand. Restore the source to see the measured values.',
  G: 'Does the independent outcome move with exposure and brand search?',
  H: 'Check how few additional downloads can move a percentage.',
  I: 'Normal, complete observations. No artificial change is applied.',
  C2: 'Compare ad clicks with a separate mature landing cohort. No individual joins.',
  F2: 'The operating systems have different coverage. Never extrapolate the iOS trend.',
  H2: 'Move the observation clock, not the reporting date. Only released evidence is available.',
}
const measures: Record<Case, Metric[]> = {
  A: ['interest', 'visitors', 'conversion', 'ctr'],
  B: ['visitors', 'downloads', 'conversion', 'interest'],
  C: ['frequency', 'ctr', 'interest', 'clicks'],
  D: ['midpoint', 'visitors', 'observation'],
  E: ['canonical', 'aligned', 'gap', 'cpqe'],
  F: ['age', 'interest', 'visitors', 'ctr'],
  G: ['exposure', 'interest', 'canonical'],
  H: ['visitors', 'downloads', 'conversion', 'clicks'],
  I: ['interest', 'visitors', 'conversion', 'ctr'],
  C2: ['ctr', 'visits', 'canonical', 'quality'],
  F2: ['interest', 'visitors', 'androidVisitors', 'conversion'],
  H2: ['canonical', 'aligned', 'cpqe'],
}
function InputSlider({
  name,
  value,
  min,
  max,
  step = 1,
  onChange,
  example,
  exampleText,
}: {
  name: string
  value: number
  min: number
  max: number
  step?: number
  onChange: (v: number) => void
  example?: number
  exampleText?: string
}) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  function apply() {
    const n = Number(text)
    if (text !== '' && Number.isFinite(n) && n >= min && n <= max) {
      onChange(Math.round(n))
    } else setText(String(value))
  }
  return (
    <div className="slider">
      <div className="split">
        <label>{name}</label>
        <div className="flexwrap">
          {example != null && (
            <button className="quick-set" type="button" onClick={() => onChange(example)}>
              {exampleText ?? 'Set to ' + number(example)}
            </button>
          )}
          <input
            className="num"
            aria-label={name + ' value'}
            type="number"
            value={text}
            min={min}
            max={max}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
            onBlur={apply}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
      </div>
      <input
        type="range"
        aria-label={name}
        min={min}
        max={max}
        step={step}
        value={value}
        style={{
          background:
            'linear-gradient(to right, var(--teal) ' +
            ((value - min) / (max - min)) * 100 +
            '%, var(--line) 0)',
        }}
        onChange={(e) => onChange(+e.currentTarget.value)}
      />
      <div className="split subtle">
        <span>{number(min)}</span>
        <span>{number(max)}</span>
      </div>
    </div>
  )
}
function Switch({
  label,
  checked,
  change,
  caption,
}: {
  label: string
  checked: boolean
  change: (on: boolean) => void
  caption?: string
}) {
  return (
    <label className="switch-field">
      <div>
        <b>{label}</b>
        {caption && <small>{caption}</small>}
      </div>
      <input
        role="switch"
        type="checkbox"
        checked={checked}
        aria-label={label}
        onChange={(e) => change(e.target.checked)}
      />
      <i />
    </label>
  )
}
function Inputs({
  id,
  cfg,
  apply,
  setClock,
}: {
  id: Case
  cfg: Settings
  apply: (p: Knobs) => void
  setClock: (n: number) => void
}) {
  const c = controls(id, cfg.tweaks[id])
  function slider(field: keyof typeof c, name: string, min: number, max: number, example?: number, step = 1) {
    return (
      <InputSlider
        name={name}
        value={c[field] as number}
        min={min}
        max={max}
        step={step}
        onChange={(v) => apply({ [field]: v })}
        example={example}
      />
    )
  }
  return (
    <div className="flow lab-controls">
      {id === 'A' && (
        <>
          {slider('search', 'Search interest index', 80, 180, 110)}
          {slider('visitors', 'Eligible iOS visitors', 800, 1600, 1100, 10)}
        </>
      )}
      {id === 'B' && (
        <>
          {slider('downloads', 'First-time downloads', 150, 500, 400)}
          {slider('visitors', 'Eligible iOS visitors', 800, 1600, 1050, 10)}
        </>
      )}
      {id === 'C' && (
        <>
          {slider('clicks', 'Social link clicks', 500, 2500, 2016)}
          {slider('reach', 'Unique reach', 32000, 70000, 63000, 1000)}
        </>
      )}
      {id === 'C2' && (
        <>
          {slider('clicks', 'Social link clicks', 400, 1000, 500)}
          {slider('events', 'Mature quality events', 20, 110, 80)}
        </>
      )}
      {id === 'D' && (
        <>
          {slider('estimateMid', 'Estimated midpoint', 1200, 4300, 2200, 50)}
          {slider('estimateAge', 'Estimate age (hours)', 1, 120, 80)}
          <Switch label="Licensed estimate" checked={c.licensed} change={(licensed) => apply({ licensed })} />
        </>
      )}
      {id === 'E' && (
        <>
          {slider('aligned', 'Matched feed events', 0, 140, 100)}
          <Pick
            wide
            label="Mapping QA"
            showLabel
            options={['PASS', 'FAIL', 'UNKNOWN'] as const}
            value={c.mapping}
            onPick={(mapping) => apply({ mapping })}
          />
          <Btn icon={Check} id="repair-mapping" onClick={() => apply({ aligned: 100, mapping: 'PASS' })}>
            Reconcile counts and pass QA
          </Btn>
        </>
      )}
      {id === 'F' && (
        <>
          <Switch
            label="Stale PPC feed"
            caption={
              c.stale
                ? '60 hours at the morning cut · current row missing'
                : '8 hours at the morning cut · complete row'
            }
            checked={c.stale}
            change={(stale) => apply({ stale })}
          />
          <Btn onClick={() => apply({ stale: false })}>Restore complete PPC row</Btn>
        </>
      )}
      {id === 'F2' && (
        <>
          {slider('search', 'Search interest index', 80, 180, 110)}
          {slider('visitors', 'Eligible iOS visitors', 500, 1600, 1200, 10)}
          <Switch
            label="Android missing"
            checked={c.androidMissing}
            change={(androidMissing) => apply({ androidMissing })}
          />
        </>
      )}
      {id === 'G' && (
        <>
          {slider('search', 'Branded interest index', 70, 180, 110)}
          {slider('socialImpressions', 'Social impressions', 60000, 150000, 80000, 1000)}
          {slider('events', 'Mature quality events', 60, 120, 90)}
          <Switch label="Mature cohort" checked={c.mature} change={(mature) => apply({ mature })} />
        </>
      )}
      {id === 'H' && (
        <>
          {slider('downloads', 'First-time downloads', 0, c.sample ? 500 : 25, c.sample ? 300 : 3)}
          <Switch
            label="Use full-size samples"
            checked={c.sample}
            caption="Rebuild this trial with 1,000 eligible visitors and four comparable reference days."
            change={(on) =>
              apply(
                on
                  ? { sample: true, visitors: 1000, downloads: 300 }
                  : { sample: false, visitors: 25, downloads: 6 },
              )
            }
          />
        </>
      )}
      {id === 'H2' && (
        <>
          <InputSlider
            name="Observation hour"
            min={8}
            max={22}
            value={cfg.clock}
            onChange={setClock}
            example={cfg.clock >= 14 ? 8 : 14}
            exampleText={cfg.clock >= 14 ? 'Return to 08:00' : 'Advance to 14:00'}
          />
          <Note>
            The simulated handoff is due at 14:00 local time. Earlier replays show only the partial release.
          </Note>
        </>
      )}
      {(id === 'A' || id === 'G' || id === 'B' || id === 'C') && (
        <Switch
          label="Stale PPC feed"
          checked={c.stale}
          change={(stale) => apply({ stale })}
          caption="Push search beyond its 36-hour freshness limit."
        />
      )}
      {id === 'A' && (
        <>
          <Pick
            wide
            showLabel
            label="Event status"
            options={eventState.options}
            value={c.calendar}
            onPick={(calendar) => apply({ calendar })}
          />
          <Switch
            label="Independent store feed"
            checked={c.independent}
            change={(independent) => apply({ independent })}
          />
        </>
      )}
      {id !== 'I' && (
        <div className="gate-grid">
          <Pick
            label="Policy"
            options={['PASS', 'UNKNOWN', 'FAIL'] as const}
            value={c.policy}
            showLabel
            wide
            onPick={(policy) => apply({ policy })}
          />
          <Pick
            label="Social QA"
            options={['PASS', 'UNKNOWN', 'FAIL'] as const}
            value={c.quality}
            showLabel
            wide
            onPick={(quality) => apply({ quality })}
          />
        </div>
      )}
    </div>
  )
}
function Result({
  s,
  old,
  h,
  original,
  day,
  id,
}: {
  s: Signal[]
  old: Signal[]
  h: History
  original: History
  day: string
  id: Case
}) {
  const { inspect, actions, open } = useHub()
  const changed = s.map((v) => v.rule + v.confidence).join() !== old.map((v) => v.rule + v.confidence).join()
  const late = h.superseded.length > 0
  const incomplete = !h.days[shift(day, -21)]
  const status = (a: Signal[]) =>
    a.length
      ? a.map((s) => s.rule + ' · ' + (s.queue === 'Integrity' ? 'Hold' : s.queue)).join(' + ')
      : incomplete
        ? 'Insufficient history'
        : 'No alert'
  const a = actions.find((a) => a.scenario_id === id)
  return (
    <div className="flow result" aria-live="polite" data-testid="lab-result">
      <div className="before-after">
        <div>
          <small>BEFORE · SEED</small>
          <b>{status(old)}</b>
        </div>
        <ArrowRight size={16} />
        <div>
          <small>AFTER · CURRENT</small>
          <b>{status(s)}</b>
        </div>
      </div>
      {s.map((r) => (
        <section className="result-signal" key={r.id}>
          <div className="split">
            <QueueMark signal={r} />
            <ConfidenceMark value={r.confidence} />
          </div>
          <h3>{r.title}</h3>
          <p>{r.proof}</p>
          {r.blockedBy.length > 0 && <p className="block-copy">{r.blockedBy.join(' · ')}</p>}
          {r.suppressed.length > 0 && <p className="subtle">Suppressed: {r.suppressed.join(', ')}</p>}
          <div className="split">
            <Person role={r.lead} />
            <LinkButton onClick={() => inspect(r)}>View evidence</LinkButton>
          </div>
        </section>
      ))}
      {!s.length && (
        <Note kind={incomplete ? 'amber' : 'teal'}>
          <b>
            {late
              ? 'Backfill received'
              : incomplete
                ? 'No eligible comparison'
                : changed
                  ? 'Signal cleared'
                  : 'No qualifying signal'}
          </b>
          <p>
            {late
              ? 'The published mature cohort replaces the partial row. The original review ID and any decision history are retained.'
              : incomplete
                ? 'This report day has fewer than three reference weekdays.'
                : 'No active rule crosses its threshold in this scope.'}
          </p>
        </Note>
      )}
      <div className="table-wrap" tabIndex={0}>
        <table className="changes-table">
          <thead>
            <tr>
              <th>Measure</th>
              <th className="right">Before</th>
              <th className="right">After</th>
            </tr>
          </thead>
          <tbody>
            {measures[id].map((k) => {
              const l = compare(original, day, k),
                r = compare(h, day, k)
              return (
                <tr key={k}>
                  <td>
                    {metrics[k].label}
                    <Hint text={metrics[k].meaning} />
                  </td>
                  <td className="right">{display(k, l.now)}</td>
                  <td className={'right ' + (l.now !== r.now ? 'highlight' : '')}>
                    <button
                      className="textlink"
                      title="Open current source"
                      onClick={() =>
                        open({ type: 'fact', history: h, feed: metrics[k].feed, date: day, metric: k })
                      }
                    >
                      {display(k, r.now)}
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {id === 'H2' && (
        <div className="flow">
          <b>Release history</b>
          {[...h.superseded, h.days[day].bi].map((r, i) => (
            <button
              type="button"
              key={r.id}
              className="record-ref"
              onClick={() => open({ type: 'raw', row: { ...r }, label: 'Published cohort' })}
            >
              {i < h.superseded.length ? 'Superseded' : 'Current'} · {r.coverage_state} · {r.id}
            </button>
          ))}
          {a && (
            <LinkButton onClick={() => open({ type: 'review', action: a })}>
              Review original decision
            </LinkButton>
          )}
        </div>
      )}
      {id === 'D' && (
        <Note>
          The active estimate is {number(h.days[day].estimate.low)}–{number(h.days[day].estimate.high)} ·{' '}
          {h.days[day].estimate.hours}h old. Modeled values are not actual installs.
        </Note>
      )}
    </div>
  )
}
export function Lab() {
  const { cfg, change, filters, signals, open, go, reset } = useHub()
  const normal = cfg.mode === 'baseline'
  const visible = scopes
    .slice(0, 9)
    .filter((s) => belongs(s, filters) && (filters.role === 'All' || scopeRoles(s).includes(filters.role)))
  const id: Case = visible.some((v) => v.id === cfg.focus.replace('2', ''))
    ? cfg.focus
    : (visible[0]?.id ?? cfg.focus)
  const baseId = id.replace('2', '') as Case
  const side = variants[baseId]
  const day = filters.day
  const before = useMemo(() => getSnapshot({ ...initial, mode: id, filters }), [id, filters])
  const after = useMemo(() => getSnapshot({ ...cfg, mode: normal ? 'baseline' : id }), [cfg, normal, id])
  const h = after.histories.find((h) => h.scope.id === id) ?? after.histories[0]
  const old = calculateSignals(before, 8, filters),
    current = calculateSignals(after, cfg.clock, filters)
  function choose(next: Case) {
    change({ focus: next, mode: next, clock: 8 })
  }
  function apply(p: Knobs) {
    change({
      mode: cfg.mode === 'meeting' && id.length === 1 ? 'meeting' : id,
      focus: id,
      tweaks: { ...cfg.tweaks, [id]: { ...cfg.tweaks[id], ...p } },
    })
  }
  function restore() {
    const tweaks = { ...cfg.tweaks }
    delete tweaks[id]
    change({ tweaks, clock: 8 })
  }
  return (
    <>
      <PageTitle title="Scenario Lab" subtitle="Change the evidence and see which decisions survive.">
        <Btn icon={RotateCcw} onClick={() => open({ type: 'reset' })}>
          Reset fixture
        </Btn>
      </PageTitle>
      <div className="lab-top split">
        <div className="segmented" role="group" aria-label="Replay presets">
          <button data-testid="preset-meeting" aria-pressed={cfg.mode === 'meeting'} onClick={reset}>
            Meeting demo
          </button>
          <button
            data-testid="preset-baseline"
            aria-pressed={normal}
            onClick={() => change({ mode: 'baseline', tweaks: {}, clock: 8, focus: 'I' })}
          >
            Normal baseline
          </button>
        </div>
        <div className="flexwrap">
          <span className="subtle">Observation · {formatDay(shift(day, 1))} local</span>
          <Pick
            label="Observation time"
            icon={Clock3}
            value={String(cfg.clock)}
            options={Array.from({ length: 15 }, (_, i) => ({
              value: String(i + 8),
              label: String(i + 8).padStart(2, '0') + ':00',
            }))}
            onPick={(v) => change({ clock: +v })}
          />
        </div>
      </div>
      {day !== END && (
        <div className="mb-note">
          <Note kind="amber">
            Replaying {formatDay(day, false, true)}. Input overrides are dated to the meeting day.{' '}
            <LinkButton onClick={() => change({ filters: { ...filters, day: END } })}>
              Return to 15 Jan
            </LinkButton>
          </Note>
        </div>
      )}
      {!visible.length ? (
        <ClearScope />
      ) : (
        <div className="lab-shell">
          <Card className="case-picker">
            <h3>Replay cases</h3>
            {visible.map((s) => (
              <button
                key={s.id}
                data-testid={'case-' + s.id}
                className="case-option"
                aria-pressed={!normal && baseId === s.id}
                onClick={() => choose(s.id)}
              >
                <span className="case-letter">{s.id}</span>
                <span>
                  <strong>{s.title}</strong>
                  <small>
                    {s.market} · {s.product}
                    {variants[s.id] ? ' · ' + variants[s.id] : ''}
                  </small>
                </span>
                {cfg.tweaks[s.id] ? (
                  <span title="Modified" className="changed-dot" />
                ) : (
                  <ChevronRight size={14} />
                )}
              </button>
            ))}
          </Card>
          <div className="lab-main">
            {normal ? (
              <Card className="pad">
                <Empty
                  title={signals.length ? signals.length + ' signals' : 'No alerts in the baseline'}
                  icon={CheckCircle2}
                  body="Normal observations are loaded across the selected scopes. Data and review history remain separate. Choose a case to reintroduce a change."
                >
                  <Btn onClick={() => go('today')}>View daily brief</Btn>
                </Empty>
              </Card>
            ) : (
              <>
                <div className="split case-intro">
                  <div>
                    <h2>
                      {id} · {scopeFor(id).title}
                    </h2>
                    <Where scope={scopeFor(id)} />
                  </div>
                  <div className="flexwrap">
                    {cfg.mode === 'meeting' ? (
                      <Btn onClick={() => choose(id)}>Isolate case</Btn>
                    ) : (
                      <Btn onClick={() => change({ mode: 'meeting', focus: baseId })}>Show all cases</Btn>
                    )}
                    {side && (
                      <Btn
                        kind="default"
                        id={'variant-' + side}
                        onClick={() => choose(id === side ? baseId : side)}
                      >
                        {id === side ? 'Back to ' + baseId : 'Replay ' + side}
                      </Btn>
                    )}
                  </div>
                </div>
                <p className="lab-explain">{descriptions[id]}</p>
                <div className="lab-columns">
                  <Card className="pad">
                    <div className="split lab-col-head">
                      <h3>
                        <SlidersHorizontal size={17} />
                        Inputs
                      </h3>
                      <LinkButton end={false} id="restore-inputs" onClick={restore}>
                        Reset case
                      </LinkButton>
                    </div>
                    {day === END && id !== 'I' ? (
                      <Inputs id={id} cfg={cfg} apply={apply} setClock={(clock) => change({ clock })} />
                    ) : (
                      <Note>
                        {id === 'I'
                          ? 'No overrides apply to the control case. Compare it with a meeting case.'
                          : 'Historical observations are read-only.'}
                      </Note>
                    )}
                  </Card>
                  <Card className="pad">
                    <div className="split lab-col-head">
                      <h3>
                        <Activity size={18} />
                        Rule output
                      </h3>
                      <span className="subtle">{current.length} active</span>
                    </div>
                    <Result s={current} old={old} h={h} original={before.histories[0]} day={day} id={id} />
                  </Card>
                </div>
                <div className="endline">
                  Inputs affect{' '}
                  {cfg.mode === 'meeting' ? 'this case in the full meeting demo' : 'this isolated replay'}.
                  “Before” uses original observations at 08:00. Saved reviews stay intact.
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}
