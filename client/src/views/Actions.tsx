import {
  Btn,
  Drawer,
  Empty,
  LinkButton,
  Note,
  PageTitle,
  Person,
  Pick,
  QueueMark,
  SearchBox,
  Tabs,
  Tag,
  Where,
  type Tone,
} from '@/components/Common'
import { Card } from '@/components/ui/card'
import { Form } from '@/components/ui/form'
import { Textarea } from '@/components/ui/textarea'
import { download, useHub, type Detail } from '@/state/hub'
import { activeActions, draft, makePlan, record, terminal } from '@shared/decisions'
import { formatDay, localDateTime, ownerName, scopeFor } from '@shared/domain'
import {
  roles,
  statuses,
  type Action,
  type Decision,
  type Experiment,
  type Role,
  type Status,
} from '@shared/schema'
import { csv } from '@shared/tables'
import { Check, ClipboardCheck, Download, FlaskConical, Plus } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
export function Audit({ action: a }: { action: Action }) {
  return (
    <section className="flow">
      <h3>Decision history · {a.history.length}</h3>
      <ol className="audit">
        {[...a.history].reverse().map((e) => (
          <li key={e.id}>
            <div className="split">
              <b>
                {e.old ? e.old.status + ' → ' : ''}
                {e.next.status}
              </b>
              <span className="subtle">{localDateTime(e.time, a.market)}</span>
            </div>
            <p>{e.reason}</p>
            <div className="subtle">
              {e.actor} · {e.event} · Due {formatDay(e.next.due, false, true)}
            </div>
            {e.next.learning && <p>Learning: {e.next.learning}</p>}
            <details>
              <summary>Audit details</summary>
              <pre>
                {JSON.stringify(
                  {
                    id: e.id,
                    time: e.time,
                    actor: e.actor,
                    snapshot: e.snapshot,
                    evidence_ids: e.evidence_ids,
                    old: e.old,
                    next: e.next,
                  },
                  null,
                  2,
                )}
              </pre>
            </details>
          </li>
        ))}
      </ol>
    </section>
  )
}
const fields: [keyof Experiment, string][] = [
  ['hypothesis', 'Hypothesis'],
  ['eligibility', 'Eligible aggregate units'],
  ['design', 'Design and interference check'],
  ['primary_metric', 'Primary measure'],
  ['guardrails', 'Guardrails'],
  ['success_rule', 'Success rule'],
  ['stop_rule', 'Stop rule'],
  ['hypothetical_result', 'Hypothetical result'],
]
function PlanEditor({ value: p, onChange }: { value: Experiment; onChange: (p: Experiment) => void }) {
  return (
    <div className="flow">
      <Pick
        label="Plan state"
        showLabel
        wide
        options={['Proposed', 'In review', 'Concluded', 'Stopped'] as const}
        value={p.status}
        onPick={(status) => onChange({ ...p, status })}
      />
      {fields.map(([f, label]) => (
        <label key={f} className="field">
          {label}
          <Textarea
            aria-label={label}
            maxLength={1200}
            value={p[f]}
            required={f !== 'hypothetical_result' || p.status === 'Concluded'}
            rows={2}
            onChange={(e) => onChange({ ...p, [f]: e.target.value })}
          />
        </label>
      ))}
    </div>
  )
}
export function ReviewForm({ detail }: { detail: Extract<Detail, { type: 'review' }> }) {
  const { signals, state, open, saveActions, snapshot, go, locked, storage } = useHub()
  const a = detail.action,
    s = detail.signal ?? signals.find((v) => v.id === a?.signal_id)
  const start = a ?? draft(s!)
  const [owner, setOwner] = useState<Role>(start.owner)
  const [status, setStatus] = useState<Status>(detail.status ?? start.status)
  const [plan, setPlan] = useState<Experiment | null>(
    start.plan ?? (s && detail.experiment ? makePlan(s) : null),
  )
  const [confirmation, setConfirmation] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState<Action | null>(null)
  const form = useForm<Pick<Decision, 'next_step' | 'reason' | 'due' | 'measure' | 'learning'>>({
    defaultValues: {
      reason: '',
      next_step: start.next_step,
      due: start.due,
      measure: start.measure,
      learning: start.learning,
    },
  })
  const rule = s?.rule ?? a!.rule
  const evidenceOnly = ['R05', 'R06', 'R08'].includes(rule)
  const confirmNeeded =
    (a?.status !== status && status !== 'Draft') ||
    (!!a && a?.status !== status) ||
    plan?.status === 'Concluded'
  const h = snapshot.histories.find((h) => h.scope.id === (s?.scope.id ?? a?.scenario_id))
  const superseded = !!h?.superseded.length && !s
  const close = () => open(null)
  const submit = form.handleSubmit(async (data) => {
    if (!data.reason.trim() || !data.next_step.trim() || !data.measure.trim()) {
      setError('Enter a reason, next check and success measure.')
      return
    }
    if (plan && fields.some(([k]) => k !== 'hypothetical_result' && !plan[k].trim())) {
      setError('Complete the experiment criteria before saving.')
      return
    }
    if (locked) {
      setError('Recover the saved state before logging new decisions.')
      return
    }
    if (confirmNeeded && !confirmation) {
      setConfirmation(true)
      return
    }
    try {
      const next: Decision = {
        action_id: start.action_id,
        signal_id: start.signal_id,
        ...data,
        owner,
        status,
        plan,
      }
      const updated = record(state.actions, s, next, snapshot)
      const current = updated.find((x) => x.signal_id === next.signal_id)!
      await saveActions(updated)
      setSaved(current)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Check all review fields.')
      setConfirmation(false)
    }
  })
  const where = s?.scope ?? scopeFor(a!.scenario_id)
  if (saved)
    return (
      <Drawer
        title="Review recorded"
        subtitle={<Where scope={where} />}
        close={close}
        footer={
          <>
            <Btn onClick={close}>Done</Btn>
            <Btn kind="default" id="go-to-board" onClick={() => go('actions')}>
              View action board
            </Btn>
          </>
        }
      >
        <div className="flow roomy">
          <Note kind="teal">
            <b>
              {saved.status} · {ownerName[saved.owner]}
            </b>
            <p>{saved.next_step}</p>
          </Note>
          <Audit action={saved} />
          <p className="subtle">
            No notification was sent.{' '}
            {storage === 'browser'
              ? 'This review belongs to this browser only.'
              : 'Export before leaving this tab.'}
          </p>
        </div>
      </Drawer>
    )
  return (
    <Drawer
      title={a ? 'Update review' : rule === 'R08' ? 'Record observation' : 'Assign review'}
      subtitle={<Where scope={where} full />}
      close={close}
      footer={
        <>
          <Btn
            onClick={() =>
              confirmation ? setConfirmation(false) : s ? open({ type: 'signal', signal: s }) : close()
            }
          >
            {confirmation ? 'Back to edit' : 'Cancel'}
          </Btn>
          <Btn
            icon={Check}
            kind="default"
            id="save-review"
            type="submit"
            form="decision-form"
            disabled={form.formState.isSubmitting}
          >
            {form.formState.isSubmitting
              ? 'Recording…'
              : confirmation
                ? 'Confirm decision'
                : confirmNeeded
                  ? 'Review decision'
                  : a
                    ? 'Save changes'
                    : 'Save draft'}
          </Btn>
        </>
      }
    >
      <Form {...form}>
        <form id="decision-form" onSubmit={submit} className="flow roomy">
          <div>
            <h3>{s?.title ?? a?.title}</h3>
            <p>{s?.proof ?? a?.excerpt}</p>
          </div>
          {a && !s && (
            <Note kind="blue">
              {superseded
                ? 'The late backfill supersedes the partial cohort.'
                : 'This signal is not active in the current replay.'}{' '}
              Its original review history is retained.
            </Note>
          )}
          {confirmation ? (
            <div className="flow">
              <Note kind="amber">
                <b>Confirm {status.toLowerCase()}?</b> This adds a local audit entry only. It does not notify
                anyone or execute a change.
              </Note>
              <dl className="details-list">
                <div>
                  <dt>Role</dt>
                  <dd>{ownerName[owner]}</dd>
                </div>
                <div>
                  <dt>Due date</dt>
                  <dd>{form.getValues('due')}</dd>
                </div>
                <div>
                  <dt>Reason</dt>
                  <dd>{form.getValues('reason')}</dd>
                </div>
                <div>
                  <dt>Next check</dt>
                  <dd>{form.getValues('next_step')}</dd>
                </div>
              </dl>
            </div>
          ) : (
            <>
              <div className="fields-two">
                <div className="field">
                  Owner role
                  <Pick
                    wide
                    label="Owner role"
                    value={owner}
                    onPick={setOwner}
                    options={roles.map((r) => ({ value: r, label: ownerName[r] }))}
                  />
                </div>
                <label className="field">
                  Due date
                  <input
                    {...form.register('due')}
                    required
                    aria-label="Due date"
                    data-testid="input-due"
                    min={s?.report_date ?? a!.report_date}
                    type="date"
                  />
                </label>
                <div className="field">
                  Decision state
                  <Pick label="Decision state" wide options={statuses} value={status} onPick={setStatus} />
                </div>
              </div>
              <label className="field">
                Reason for decision{' '}
                <Textarea
                  required
                  data-testid="input-reason"
                  aria-label="Reason for decision"
                  {...form.register('reason')}
                  maxLength={800}
                  rows={2}
                  placeholder="Why does this need a review? Use fictional notes only."
                />
              </label>
              <label className="field">
                Next check{' '}
                <Textarea
                  readOnly={rule === 'R08'}
                  aria-label="Next check"
                  required
                  {...form.register('next_step')}
                  maxLength={1200}
                  rows={2}
                />
              </label>
              <label className="field">
                Success measure{' '}
                <Textarea
                  aria-label="Success measure"
                  required
                  {...form.register('measure')}
                  maxLength={1200}
                  rows={2}
                />
              </label>
              <label className="field">
                Learning or hypothetical outcome{' '}
                <Textarea
                  aria-label="Learning or hypothetical outcome"
                  {...form.register('learning')}
                  maxLength={1200}
                  rows={2}
                  placeholder="Record what changed your interpretation."
                />
              </label>
              {evidenceOnly ? (
                <Note kind="amber">
                  {rule === 'R08'
                    ? 'Collect adequate evidence only.'
                    : 'Integrity review only. Resolve the blocker before considering a test.'}
                </Note>
              ) : (
                <section className="flow">
                  <div className="split">
                    <h3>Experiment plan</h3>
                    {s && !plan && (
                      <Btn icon={Plus} onClick={() => setPlan(makePlan(s))}>
                        Add experiment
                      </Btn>
                    )}
                    {plan && !a?.plan && (
                      <LinkButton end={false} onClick={() => setPlan(null)}>
                        Remove draft plan
                      </LinkButton>
                    )}
                  </div>
                  {plan && <PlanEditor value={plan} onChange={setPlan} />}
                </section>
              )}
              {a && <Audit action={a} />}
              <p className="subtle">
                Local simulation only. No teammates are contacted and no live actions are available.
              </p>
            </>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </form>
      </Form>
    </Drawer>
  )
}
const pages = ['Review board', 'Experiments', 'Learning log'] as const
type Page = (typeof pages)[number]
const lanes = ['To review', 'In progress', 'Deferred', 'Closed'] as const
function lane(a: Action) {
  return terminal(a)
    ? 'Closed'
    : a.status === 'Draft'
      ? 'To review'
      : a.status === 'Deferred'
        ? 'Deferred'
        : 'In progress'
}
function statusKind(status: Status): Tone {
  return status === 'Resolved'
    ? 'teal'
    : status === 'Deferred'
      ? 'amber'
      : status === 'Rejected'
        ? 'red'
        : status === 'Draft'
          ? 'slate'
          : 'blue'
}
export function Actions() {
  const { snapshot, actions, signals, open, explore, filters, state, storage } = useHub()
  const [page, set] = useState<Page>('Review board')
  const [status, setStatus] = useState('All')
  const [owner, setOwner] = useState('All')
  const [allModes, setModes] = useState(false),
    [examples, showExamples] = useState(true)
  const [q, setQ] = useState('')
  const rows = (allModes ? activeActions(state.actions, snapshot, filters, true) : actions)
    .filter((a) => examples || a.source_id !== 'sample-review')
    .filter(
      (a) =>
        (owner === 'All' || a.owner === owner) &&
        (status === 'All' || a.status === status) &&
        [a.title, a.reason, a.measure, a.owner, a.learning, a.next_step]
          .join(' ')
          .toLowerCase()
          .includes(q.toLowerCase()),
    )
  const plans = rows.filter((a) => a.plan)
  const logs = rows
    .flatMap((a) => a.history.map((e) => ({ action: a, e })))
    .sort((a, b) => b.e.time.localeCompare(a.e.time))
  const edit = (action: Action, status?: Status) => open({ type: 'review', action, status })
  const out =
    page === 'Review board'
      ? rows.map((a) => ({ ...a }))
      : page === 'Experiments'
        ? plans.map((a) => ({ signal_id: a.signal_id, owner: a.owner, ...a.plan }))
        : logs.map(({ action, e }) => ({ signal_id: action.signal_id, ...e }))
  const assigned = new Set(actions.map((v) => v.signal_id))
  const pending = signals.filter((s) => !assigned.has(s.id))
  const proposals = pending.filter((v) => v.queue === 'Review')
  const empty = page === 'Experiments' ? plans.length === 0 : rows.length === 0
  return (
    <>
      <PageTitle
        title="Actions & Experiments"
        subtitle={
          storage === 'browser'
            ? 'Decisions stay in this browser. No changes or messages are sent.'
            : 'Session-local decisions. Export before leaving this tab.'
        }
      >
        {out.length > 0 && (
          <Btn
            icon={Download}
            onClick={() =>
              download('synthetic-' + page.replaceAll(' ', '-') + '-' + filters.day + '.csv', csv(out))
            }
          >
            Export CSV
          </Btn>
        )}
        <Btn kind="default" icon={Plus} onClick={() => explore()}>
          Review a signal
        </Btn>
      </PageTitle>
      <Tabs
        values={pages}
        value={page}
        onPick={set}
        name="Decision views"
        render={(p) => (
          <>
            {p}
            <span className="count">
              {p === 'Experiments' ? plans.length : p === 'Learning log' ? logs.length : rows.length}
            </span>
          </>
        )}
      />
      <div className="toolbar">
        <SearchBox label="Find a review" value={q} onChange={setQ} />
        <Pick
          label="Assigned role"
          options={[{ value: 'All', label: 'All assignees' }, ...roles]}
          value={owner}
          onPick={setOwner}
        />
        <Pick
          label="Status"
          options={[{ value: 'All', label: 'All states' }, ...statuses]}
          value={status}
          onPick={setStatus}
        />
        {(allModes || snapshot.mode === 'meeting') && (
          <label className="check">
            <input type="checkbox" checked={examples} onChange={(e) => showExamples(e.target.checked)} />
            Show sample reviews
          </label>
        )}
        <label className="check">
          <input type="checkbox" checked={allModes} onChange={(e) => setModes(e.target.checked)} />
          Include other replays
        </label>
      </div>
      {empty ? (
        <Card className="action-starter">
          <Empty
            icon={page === 'Experiments' ? FlaskConical : ClipboardCheck}
            title={
              page === 'Experiments'
                ? 'No experiment plans yet'
                : state.actions.length
                  ? 'No reviews in this scope'
                  : 'Assign the first investigation'
            }
            body={
              page === 'Experiments'
                ? 'Start with a reviewable signal, then add a hypothesis and guardrails.'
                : state.actions.length
                  ? 'Use the active report day, role or replay filters to find a saved review.'
                  : 'Choose a signal to assign a lead, set a due date and record why it matters.'
            }
          >
            {page === 'Experiments' && proposals.length > 0 ? (
              <Btn
                onClick={() =>
                  open({
                    type: 'review',
                    signal: proposals.find((s) => s.rule === 'R07') ?? proposals[0],
                    experiment: true,
                  })
                }
              >
                Draft a measurement test
              </Btn>
            ) : null}
          </Empty>
        </Card>
      ) : page === 'Review board' ? (
        <div className="lanes">
          {lanes.map((l) => {
            const items = rows.filter((r) => lane(r) === l)
            return (
              <section key={l}>
                <div className="split">
                  <h3>{l}</h3>
                  <span className="count">{items.length}</span>
                </div>
                {items.length === 0 ? (
                  <span className="lane-empty">No reviews</span>
                ) : (
                  items.map((a) => {
                    const live = signals.find((s) => s.id === a.signal_id)
                    return (
                      <button
                        className="task"
                        key={a.action_id}
                        data-testid={'review-' + a.scenario_id}
                        onClick={() => edit(a)}
                      >
                        <div className="split">
                          <Tag kind={statusKind(a.status)}>{a.status}</Tag>
                          <span className="rule">{a.rule}</span>
                        </div>
                        <h3>{a.title}</h3>
                        <Where scope={scopeFor(a.scenario_id)} />
                        <p>{a.next_step}</p>
                        {a.source_id === 'sample-review' ? (
                          <div className="subtle">Sample · {formatDay(a.report_date)} report</div>
                        ) : (
                          !live && <div className="subtle">Not active in this replay · History retained</div>
                        )}
                        <div className="split">
                          <Person role={a.owner} />
                          <span className="subtle">
                            Due {formatDay(a.due)} · {a.history.length}{' '}
                            {a.history.length === 1 ? 'entry' : 'entries'}
                          </span>
                        </div>
                      </button>
                    )
                  })
                )}
              </section>
            )
          })}
        </div>
      ) : page === 'Experiments' ? (
        <div className="flow">
          {plans.map((a) => (
            <Card key={a.action_id} className="pad flow">
              <div className="split">
                <h3>{a.title}</h3>
                <Tag kind="blue">{a.plan!.status}</Tag>
              </div>
              <Person role={a.owner} />
              <dl className="details-list">
                {fields.map(([k, label]) => (
                  <div key={k}>
                    <dt>{label}</dt>
                    <dd>{a.plan![k] || 'Not recorded'}</dd>
                  </div>
                ))}
              </dl>
              <LinkButton onClick={() => edit(a)}>Edit review and plan</LinkButton>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="pad flow">
          {rows.map((r) => (
            <div className="flow" key={r.action_id}>
              <div className="split">
                <h2>{r.title}</h2>
                <LinkButton onClick={() => edit(r)}>Add learning</LinkButton>
              </div>
              <Audit action={r} />
            </div>
          ))}
        </Card>
      )}
      {page === 'Review board' && pending.length > 0 && (
        <section className="flow">
          <div className="section-heading">
            <h2>Awaiting a decision</h2>
            <LinkButton onClick={() => explore()}>All signals</LinkButton>
          </div>
          <Card className="pending-list">
            {pending.map((s) => (
              <div className="pending-row" key={s.id}>
                <button className="pending-title" onClick={() => open({ type: 'signal', signal: s })}>
                  <QueueMark signal={s} />
                  <strong>{s.title}</strong>
                  <Where scope={s.scope} />
                </button>
                <Person role={s.lead} />
                <Btn data-testid={'draft-' + s.rule} onClick={() => open({ type: 'review', signal: s })}>
                  {s.queue === 'Watch' ? 'Log observation' : 'Assign review'}
                </Btn>
              </div>
            ))}
          </Card>
        </section>
      )}
    </>
  )
}
