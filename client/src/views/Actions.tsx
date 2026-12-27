import {
  Btn,
  Drawer,
  Empty,
  Flag,
  LinkButton,
  Note,
  PageTitle,
  Person,
  Pick,
  SearchBox,
  Tabs,
  Tag,
  type Tone,
} from '@/components/Common'
import { Chips, KindTag, Scope, StoryRow } from '@/components/Story'
import { Card } from '@/components/ui/card'
import { Form } from '@/components/ui/form'
import { Textarea } from '@/components/ui/textarea'
import { download, useHub, type Detail } from '@/state/hub'
import { activeActions, draft, makePlan, record, terminal } from '@shared/decisions'
import { formatDay, localDateTime, ownerName, scopeFor } from '@shared/domain'
import { calculateSignals, order, type Signal } from '@shared/engine'
import { getSnapshot } from '@shared/fixtures'
import {
  defaults,
  initial,
  roles,
  statuses,
  type Action,
  type Decision,
  type Experiment,
  type Role,
  type Status,
} from '@shared/schema'
import { dayName, partFor, themeFor } from '@shared/story'
import { csv } from '@shared/tables'
import {
  Check,
  CircleCheck,
  ClipboardCheck,
  ClipboardCopy,
  Clock3,
  Download,
  FilePenLine,
  FileText,
  FlaskConical,
  Inbox,
  PauseCircle,
  Search,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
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
              {ownerName[e.actor]} · {e.event} · Due {formatDay(e.next.due, false, true)}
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
  ['primary_metric', 'Pre-registered primary measure'],
  ['guardrails', 'Guardrails'],
  ['success_rule', 'Success rule'],
  ['stop_rule', 'Stop rule'],
  ['hypothetical_result', 'Hypothetical result (leave blank until concluded)'],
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
            data-testid={'plan-' + f}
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
const verbs: Partial<Record<Status, string>> = { Deferred: 'defer', Rejected: 'reject', Resolved: 'resolve' }
const needsReason = (s: Status) => s in verbs
const testable = (rule: string) => !['R05', 'R06', 'R08'].includes(rule)
// One short form. Saving writes a local review draft in this browser only: no message, no assignment
// outside it, no change to any campaign. A second save on the same signal updates the same review.
export function ReviewForm({ detail }: { detail: Extract<Detail, { type: 'review' | 'plan' }> }) {
  const { signals, state, open, saveActions, snapshot, go, locked, storage, storyOf, filters } = useHub()
  const planning = detail.type === 'plan'
  const a = detail.action,
    s = detail.signal ?? signals.find((v) => v.id === a?.signal_id)
  const v = s ? storyOf(s) : null
  const first = s ? draft(s) : null
  const start = a ?? {
    ...first!,
    next_step: s!.rule === 'R08' ? s!.next : (v!.parts[0]?.check ?? s!.next),
  }
  const [owner, setOwner] = useState<Role>(start.owner)
  const [status, setStatus] = useState<Status>((detail.type === 'review' && detail.status) || start.status)
  const [plan, setPlan] = useState<Experiment | null>(start.plan ?? (s && planning ? makePlan(s) : null))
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
  const due = form.watch('due')
  const confirmNeeded =
    (a?.status !== status && status !== 'Draft') ||
    (!!a && a?.status !== status) ||
    plan?.status === 'Concluded'
  const h = snapshot.histories.find((h) => h.scope.id === (s?.scope.id ?? a?.scenario_id))
  const superseded = !!h?.superseded.length && !s
  const close = () => open(null)
  const submit = form.handleSubmit(async (data) => {
    const note = data.reason.trim()
    if (needsReason(status) && !note) {
      setError('Add a short reason. It is required to ' + verbs[status] + ' a review.')
      return
    }
    if (!data.next_step.trim() || !data.measure.trim()) {
      setError('Enter the next check and what would change the reading.')
      return
    }
    if (plan && fields.some(([k]) => k !== 'hypothetical_result' && !plan[k].trim())) {
      setError('Complete the test plan criteria before saving.')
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
        // A note is optional. An empty one is stored as a plain description of what was saved.
        reason:
          note ||
          (planning
            ? a?.plan
              ? 'Measurement test plan updated.'
              : 'Measurement test plan proposed.'
            : !a
              ? 'Review draft created from the brief.'
              : a.status !== status
                ? 'Status changed to ' + status + '.'
                : a.owner !== owner
                  ? 'Responsible role changed to ' + ownerName[owner] + '.'
                  : 'Review updated.'),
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
  const headline = v?.headline ?? a!.title
  if (saved)
    return (
      <Drawer
        title={planning ? 'Test plan saved' : a ? 'Review updated' : 'Review draft saved'}
        subtitle={headline}
        close={close}
        footer={
          <>
            <Btn onClick={close} id="review-done">
              Done
            </Btn>
            <Btn
              kind="default"
              id="go-to-board"
              onClick={() => {
                landing.saved = true
                go('actions')
              }}
            >
              Open My work
            </Btn>
          </>
        }
      >
        <div className="flow roomy">
          <Note kind="teal">
            <b>
              {saved.status} · {ownerName[saved.owner]} · review by {formatDay(saved.due)}
            </b>
            <p>{saved.next_step}</p>
          </Note>
          <p className="subtle" data-testid="saved-local">
            Saved as a local draft. No message was sent and nobody was assigned outside this browser.{' '}
            {storage === 'browser'
              ? 'It stays in this browser only and is not shared with teammates.'
              : 'Export before leaving this tab.'}
          </p>
          <Audit action={saved} />
        </div>
      </Drawer>
    )
  const mine = v ? partFor(v, filters.role) : undefined
  return (
    <Drawer
      title={
        planning
          ? 'Plan a measurement test'
          : a
            ? 'Update review'
            : rule === 'R08'
              ? 'Log observation'
              : 'Create review draft'
      }
      subtitle={
        s && v ? (
          <Scope signal={s} story={v} />
        ) : (
          <span className="story-scope">
            <Flag market={where.market} />
            <span>
              {where.market} · {where.product} · {themeFor(where.theme)}
            </span>
          </span>
        )
      }
      close={close}
      footer={
        <>
          <Btn
            id="cancel-review"
            onClick={() =>
              confirmation ? setConfirmation(false) : s ? open({ type: 'signal', signal: s }) : close()
            }
          >
            {confirmation ? 'Back to edit' : s ? 'Back to evidence' : 'Cancel'}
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
              ? 'Saving…'
              : confirmation
                ? 'Confirm decision'
                : confirmNeeded
                  ? 'Review decision'
                  : planning
                    ? 'Save test plan'
                    : a
                      ? 'Save changes'
                      : 'Save review draft'}
          </Btn>
        </>
      }
    >
      <Form {...form}>
        <form id="decision-form" onSubmit={submit} className="flow roomy">
          <div className="draft-summary" data-testid="draft-summary">
            <h3>{headline}</h3>
            {v ? <Chips story={v} /> : <p>{a?.excerpt}</p>}
            {a && (
              <p className="subtle">
                Report day {formatDay(a.report_date, false, true)} ·{' '}
                {s ? 'active in today’s brief' : 'not active in today’s brief'}
              </p>
            )}
          </div>
          {!confirmation && (
            <p className="local-note" data-testid="draft-local">
              <ShieldCheck size={14} />
              {planning
                ? 'Saved in this browser only. Nothing runs from here, no teammate is contacted and no campaign is changed.'
                : 'Saved in this browser only. No teammate is contacted and no campaign is changed.'}
            </p>
          )}
          {a && !s && (
            <Note kind="blue">
              {superseded
                ? 'A later report replaced the partial cohort this review was based on.'
                : 'This signal is not active in the current brief.'}{' '}
              Its original review history is kept.
            </Note>
          )}
          {confirmation ? (
            <div className="flow">
              <Note kind="amber">
                <b>Confirm {status.toLowerCase()}?</b> This adds a local audit entry only. It does not notify
                anyone or change anything outside this browser.
              </Note>
              <dl className="details-list">
                <div>
                  <dt>Responsible role</dt>
                  <dd>{ownerName[owner]}</dd>
                </div>
                <div>
                  <dt>Review by</dt>
                  <dd>{/^\d{4}-\d{2}-\d{2}$/.test(due) ? dayName(due, true) : due}</dd>
                </div>
                <div>
                  <dt>{needsReason(status) ? 'Reason' : 'Note'}</dt>
                  <dd>{form.getValues('reason') || 'No note added'}</dd>
                </div>
                <div>
                  <dt>Next check</dt>
                  <dd>{form.getValues('next_step')}</dd>
                </div>
              </dl>
            </div>
          ) : planning ? (
            <>
              {plan && testable(rule) ? (
                <>
                  <Note>
                    A plan for a human-reviewed, aggregate comparison. Nothing runs from here and results stay
                    blank until a fictional conclusion is recorded.
                  </Note>
                  <PlanEditor value={plan} onChange={setPlan} />
                </>
              ) : (
                <Note kind="amber">
                  {rule === 'R08'
                    ? 'Too little data for a test. Collect adequate evidence first.'
                    : testable(rule)
                      ? 'This signal is not active in the current brief, so a new test cannot be planned from it.'
                      : 'Resolve the data issue before planning a test.'}
                </Note>
              )}
              <label className="field">
                Note <span className="optional-mark">optional</span>
                <Textarea
                  data-testid="input-reason"
                  aria-label="Note"
                  {...form.register('reason')}
                  maxLength={800}
                  rows={2}
                  placeholder="Fictional notes only."
                />
              </label>
            </>
          ) : (
            <>
              <div className="fields-two">
                <div className="field">
                  Responsible role
                  <Pick
                    wide
                    label="Responsible role"
                    value={owner}
                    onPick={setOwner}
                    options={roles.map((r) => ({ value: r, label: ownerName[r] }))}
                  />
                </div>
                <label className="field">
                  Review by
                  <input
                    {...form.register('due')}
                    required
                    aria-label="Review by"
                    data-testid="input-due"
                    min={s?.report_date ?? a!.report_date}
                    type="date"
                  />
                  {/^\d{4}-\d{2}-\d{2}$/.test(due) && (
                    <small className="field-echo" data-testid="due-echo">
                      {dayName(due, true)}
                    </small>
                  )}
                </label>
                <div className="field">
                  Status
                  <Pick label="Status" wide options={statuses} value={status} onPick={setStatus} />
                </div>
              </div>
              {v && v.parts.length > 1 && (
                <div className="field" data-testid="supporting">
                  Supporting reviewers
                  <ul className="support-list">
                    {v.parts.slice(1).map((p) => (
                      <li key={p.role}>
                        <Person role={p.role} full />
                        <span>{p.short}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {mine && (
                <p className="your-part-note" data-testid="draft-your-part">
                  <b>Your part ({mine.lead ? 'lead' : 'support'}):</b> {mine.check}
                </p>
              )}
              <label className="field">
                Suggested next check
                <Textarea
                  readOnly={rule === 'R08'}
                  aria-label="Next check"
                  data-testid="input-next"
                  required
                  {...form.register('next_step')}
                  maxLength={1200}
                  rows={2}
                />
              </label>
              <label className="field">
                {needsReason(status) ? (
                  <>
                    Reason <span className="required-mark">required to {verbs[status]}</span>
                  </>
                ) : (
                  <>
                    Note <span className="optional-mark">optional</span>
                  </>
                )}
                <Textarea
                  data-testid="input-reason"
                  aria-label={needsReason(status) ? 'Reason' : 'Note'}
                  {...form.register('reason')}
                  maxLength={800}
                  rows={2}
                  placeholder={
                    needsReason(status)
                      ? 'Why is this review being ' + status.toLowerCase() + '? Fictional notes only.'
                      : 'Anything the team should know. Fictional notes only.'
                  }
                />
              </label>
              <details className="optional slim">
                <summary>More detail (optional): what would change the reading, and what was learned</summary>
                <div className="flow">
                  <label className="field">
                    What would change the reading
                    <Textarea
                      aria-label="What would change the reading"
                      required
                      {...form.register('measure')}
                      maxLength={1200}
                      rows={2}
                    />
                  </label>
                  <label className="field">
                    Learning <span className="optional-mark">optional</span>
                    <Textarea
                      aria-label="Learning"
                      {...form.register('learning')}
                      maxLength={1200}
                      rows={2}
                      placeholder="Record what changed your interpretation."
                    />
                  </label>
                </div>
              </details>
              {s && testable(rule) && (
                <div className="split plan-entry">
                  <span className="subtle">
                    {plan
                      ? 'A measurement test plan is attached (' + plan.status + ').'
                      : 'Want to test the idea properly?'}
                  </span>
                  <Btn
                    icon={FlaskConical}
                    id="plan-test"
                    onClick={() => open({ type: 'plan', signal: s, action: a })}
                  >
                    {plan ? 'Edit measurement test' : 'Plan a measurement test'}
                  </Btn>
                </div>
              )}
              {a && <Audit action={a} />}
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
const pages = ['Reviews', 'Measurement tests', 'Learning log'] as const
type Page = (typeof pages)[number]
const lanes = ['Drafts', 'In progress', 'Deferred', 'Closed'] as const
const laneLook: Record<(typeof lanes)[number], { icon: LucideIcon; tone: Tone; one: string }> = {
  Drafts: { icon: FilePenLine, tone: 'slate', one: 'Draft' },
  'In progress': { icon: Clock3, tone: 'blue', one: 'In progress' },
  Deferred: { icon: PauseCircle, tone: 'amber', one: 'Deferred' },
  Closed: { icon: CircleCheck, tone: 'teal', one: 'Closed' },
}
// Set when a review has just been saved, so My work opens on the saved reviews rather than the top.
const landing = { saved: false }
const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ block: 'start' })
function lane(a: Action): (typeof lanes)[number] {
  return terminal(a)
    ? 'Closed'
    : a.status === 'Draft'
      ? 'Drafts'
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
// Rebuild the signal exactly as it stood on the review's own report day, from the original fixture.
function original(
  a: Action,
): { signal: Signal; history: ReturnType<typeof getSnapshot>['histories'][number] } | null {
  try {
    const mode = ['C2', 'F2', 'H2'].includes(a.scenario_id) ? a.scenario_id : 'meeting'
    const snap = getSnapshot({
      ...initial,
      mode,
      focus: a.scenario_id,
      filters: { ...defaults, day: a.report_date },
    })
    const signal = calculateSignals(snap).find((s) => s.id === a.signal_id)
    const history = snap.histories.find((h) => h.scope.id === a.scenario_id)
    return signal && history ? { signal, history } : null
  } catch {
    return null
  }
}
export function Actions() {
  const {
    snapshot,
    actions,
    signals,
    open,
    explore,
    filters,
    state,
    storage,
    storyOf,
    brief,
    copy,
    inspect,
  } = useHub()
  const [page, set] = useState<Page>('Reviews')
  const [status, setStatus] = useState('All')
  const [owner, setOwner] = useState('All')
  const [history, showHistory] = useState(false)
  const [q, setQ] = useState('')
  const all = history ? activeActions(state.actions, snapshot, filters, true) : actions
  const rows = all
    .filter((a) => history || a.source_id !== 'sample-review')
    .filter(
      (a) =>
        (owner === 'All' || a.owner === owner) &&
        (status === 'All' || a.status === status) &&
        [a.title, a.reason, a.measure, a.owner, a.learning, a.next_step]
          .join(' ')
          .toLowerCase()
          .includes(q.toLowerCase()),
    )
  const hidden = activeActions(state.actions, snapshot, filters, true).length - rows.length
  const plans = rows.filter((a) => a.plan)
  const logs = rows
    .flatMap((a) => a.history.map((e) => ({ action: a, e })))
    .sort((a, b) => b.e.time.localeCompare(a.e.time))
  const edit = (action: Action, status?: Status) =>
    open({ type: 'review', action, signal: signals.find((s) => s.id === action.signal_id), status })
  const out =
    page === 'Reviews'
      ? rows.map((a) => ({ ...a }))
      : page === 'Measurement tests'
        ? plans.map((a) => ({ signal_id: a.signal_id, owner: a.owner, ...a.plan }))
        : logs.map(({ action, e }) => ({ signal_id: action.signal_id, ...e }))
  const assigned = new Set(actions.map((v) => v.signal_id))
  const pending = [...signals].sort(order).filter((s) => !assigned.has(s.id))
  const mine = actions.filter((a) => a.source_id !== 'sample-review')
  useEffect(() => {
    if (!landing.saved) return
    landing.saved = false
    // After the page has moved to the top for the new view.
    window.setTimeout(() => jump('saved-reviews'), 0)
  })
  const proposals = signals.filter((v) => v.queue === 'Review')
  const view = (a: Action) => {
    const live = signals.find((s) => s.id === a.signal_id)
    if (live) return inspect(live)
    const old = original(a)
    if (old) open({ type: 'signal', signal: old.signal, history: old.history })
    else edit(a)
  }
  return (
    <>
      <PageTitle
        title="My work"
        subtitle={
          storage === 'browser'
            ? 'Local review drafts, saved in this browser only. Nothing is sent, assigned or shared with teammates.'
            : 'Session-only review drafts. Export before leaving this tab.'
        }
      >
        <Btn
          icon={ClipboardCopy}
          kind="default"
          id="copy-brief"
          onClick={() => copy(brief(), 'Team brief')}
          title="Copy a plain-text summary of the signals in view"
        >
          Copy team brief
        </Btn>
        <Btn
          icon={FileText}
          id="download-brief"
          onClick={() =>
            download('synthetic-team-brief-' + filters.day + '.txt', brief(), 'text/plain;charset=utf-8')
          }
        >
          Download brief
        </Btn>
        {out.length > 0 && (
          <Btn
            icon={Download}
            id="export-csv"
            onClick={() =>
              download('synthetic-' + page.replaceAll(' ', '-') + '-' + filters.day + '.csv', csv(out))
            }
          >
            Export CSV
          </Btn>
        )}
      </PageTitle>
      <nav className="today-strip work-strip" aria-label="My work at a glance" data-testid="work-strip">
        <button
          className="strip-item teal"
          data-testid="jump-awaiting"
          onClick={() => jump('awaiting')}
          title="Jump to signals with no review yet"
        >
          <Inbox size={16} />
          <b>{pending.length}</b>
          <span>Awaiting a decision</span>
        </button>
        {lanes.map((l) => {
          const n = mine.filter((a) => lane(a) === l).length
          const { icon: Icon, tone, one } = laneLook[l]
          return (
            <button
              key={l}
              className={'strip-item ' + tone + (n ? '' : ' none')}
              data-testid={'jump-' + l.toLowerCase().replace(' ', '-')}
              onClick={() => {
                set('Reviews')
                jump('saved-reviews')
              }}
              title="Jump to saved reviews"
            >
              <Icon size={16} />
              <b>{n}</b>
              <span>{n === 1 ? one : l}</span>
            </button>
          )
        })}
      </nav>
      <section className="work-section" id="awaiting" data-testid="awaiting">
        <div className="section-heading tight">
          <h2>
            Awaiting a decision
            <span className="count">{pending.length}</span>
          </h2>
          <span className="subtle">
            {filters.role === 'All'
              ? 'Today’s signals with no review yet.'
              : 'Today’s signals where ' +
                ownerName[filters.role] +
                ' leads or supports, with no review yet.'}
          </span>
        </div>
        {pending.length ? (
          <div className="story-list">
            {pending.map((s) => (
              <StoryRow key={s.id} signal={s}>
                <Btn
                  kind={s.queue === 'Watch' ? 'outline' : 'default'}
                  id={'draft-' + s.scope.id}
                  icon={FilePenLine}
                  onClick={() => open({ type: 'review', signal: s })}
                >
                  {storyOf(s).cta}
                </Btn>
              </StoryRow>
            ))}
          </div>
        ) : (
          <Card>
            <Empty
              icon={ClipboardCheck}
              title={signals.length ? 'Every signal in view has a review' : 'Nothing is waiting'}
              body={
                signals.length
                  ? 'Open a review below to change its status, role or date.'
                  : 'No signal in this scope needs a decision today.'
              }
            >
              <Btn icon={Search} onClick={() => explore()}>
                Explore signals
              </Btn>
            </Empty>
          </Card>
        )}
      </section>
      <div className="section-heading tight" id="saved-reviews">
        <h2>Saved reviews</h2>
        <span className="subtle">Your local drafts and their status. Examples are off by default.</span>
      </div>
      <Tabs
        values={pages}
        value={page}
        onPick={set}
        name="Work views"
        render={(p) => (
          <>
            {p}
            <span className="count">
              {p === 'Measurement tests' ? plans.length : p === 'Learning log' ? logs.length : rows.length}
            </span>
          </>
        )}
      />
      <div className="toolbar">
        <SearchBox label="Find a review" value={q} onChange={setQ} />
        <Pick
          label="Responsible role"
          options={[
            { value: 'All', label: 'Any role' },
            ...roles.map((r) => ({ value: r, label: ownerName[r] })),
          ]}
          value={owner}
          onPick={setOwner}
        />
        <Pick
          label="Status"
          options={[{ value: 'All', label: 'Any status' }, ...statuses]}
          value={status}
          onPick={setStatus}
        />
        <label className="check">
          <input
            type="checkbox"
            data-testid="show-history"
            checked={history}
            onChange={(e) => showHistory(e.target.checked)}
          />
          Show examples and history{!history && hidden > 0 ? ' (' + hidden + ')' : ''}
        </label>
      </div>
      {(page === 'Measurement tests' ? plans.length === 0 : rows.length === 0) ? (
        <Card className="action-starter">
          <Empty
            icon={page === 'Measurement tests' ? FlaskConical : ClipboardCheck}
            title={
              page === 'Measurement tests'
                ? 'No measurement tests planned'
                : page === 'Learning log'
                  ? 'Nothing logged yet'
                  : 'No local reviews yet'
            }
            body={
              page === 'Measurement tests'
                ? 'Start from a signal that needs review, then describe the comparison, guardrails and stop rule.'
                : 'Create a review draft from a signal above. Example reviews from earlier report days are under “Show examples and history”.'
            }
          >
            {page === 'Measurement tests' && proposals.length > 0 ? (
              <Btn
                id="plan-first"
                icon={FlaskConical}
                onClick={() => {
                  const s = proposals.find((s) => s.rule === 'R07') ?? proposals[0]
                  open({ type: 'plan', signal: s, action: actions.find((a) => a.signal_id === s.id) })
                }}
              >
                Plan a measurement test
              </Btn>
            ) : null}
          </Empty>
        </Card>
      ) : page === 'Reviews' ? (
        <div className="lanes" data-testid="lanes">
          {lanes.map((l) => {
            const items = rows.filter((r) => lane(r) === l)
            return (
              <section key={l} data-testid={'lane-' + l}>
                <div className="split">
                  <h3>{l}</h3>
                  <span className="count">{items.length}</span>
                </div>
                {items.length === 0 ? (
                  <span className="lane-empty">None</span>
                ) : (
                  items.map((a) => {
                    const live = signals.find((s) => s.id === a.signal_id)
                    const where = scopeFor(a.scenario_id)
                    const sample = a.source_id === 'sample-review'
                    return (
                      <div className="task v2" key={a.action_id} data-testid={'review-' + a.scenario_id}>
                        <div className="split">
                          <Tag kind={statusKind(a.status)}>{a.status}</Tag>
                          {sample ? <Tag kind="slate">Example</Tag> : live ? <KindTag signal={live} /> : null}
                        </div>
                        <button
                          className="task-title"
                          onClick={() => edit(a)}
                          data-testid={'open-review-' + a.scenario_id}
                        >
                          {live ? storyOf(live).headline : a.title}
                        </button>
                        <span className="story-scope">
                          <Flag market={where.market} />
                          <span>
                            {where.market} · {where.product} · {themeFor(where.theme)}
                          </span>
                        </span>
                        <p>{a.next_step}</p>
                        <div className="task-state">
                          Report {formatDay(a.report_date)} ·{' '}
                          {live ? (
                            <b className="on">Active today</b>
                          ) : (
                            <span className="off">Not active today</span>
                          )}
                        </div>
                        <div className="split">
                          <Person role={a.owner} />
                          <span className="subtle">
                            Due {formatDay(a.due)} · {a.history.length}{' '}
                            {a.history.length === 1 ? 'entry' : 'entries'}
                          </span>
                        </div>
                        <div className="task-actions">
                          <button
                            className="textlink compact"
                            data-testid={'original-' + a.scenario_id}
                            onClick={() => view(a)}
                          >
                            View original evidence
                          </button>
                          <button className="textlink compact" onClick={() => edit(a)}>
                            Update
                          </button>
                        </div>
                      </div>
                    )
                  })
                )}
              </section>
            )
          })}
        </div>
      ) : page === 'Measurement tests' ? (
        <div className="flow">
          {plans.map((a) => (
            <Card key={a.action_id} className="pad flow">
              <div className="split">
                <h3>{a.title}</h3>
                <div className="flexwrap">
                  {a.source_id === 'sample-review' && <Tag kind="slate">Example</Tag>}
                  <Tag kind="blue">{a.plan!.status}</Tag>
                </div>
              </div>
              <Person role={a.owner} />
              <dl className="details-list">
                {fields.map(([k, label]) => (
                  <div key={k}>
                    <dt>{label}</dt>
                    <dd>{a.plan![k] || 'Blank'}</dd>
                  </div>
                ))}
              </dl>
              <LinkButton
                onClick={() =>
                  open({ type: 'plan', action: a, signal: signals.find((s) => s.id === a.signal_id) })
                }
              >
                Edit test plan
              </LinkButton>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="pad flow">
          {rows.map((r) => (
            <div className="flow" key={r.action_id}>
              <div className="split">
                <h2>
                  {r.title}
                  {r.source_id === 'sample-review' && <Tag kind="slate">Example</Tag>}
                </h2>
                <LinkButton onClick={() => edit(r)}>Add learning</LinkButton>
              </div>
              <Audit action={r} />
            </div>
          ))}
        </Card>
      )}
    </>
  )
}
