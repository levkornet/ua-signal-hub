import { Btn } from '@/components/Common'
import { DecisionCard, RoleAsk } from '@/components/Story'
import { BeforeAfter, Steps, useCase } from '@/components/WhatIf'
import { useHub } from '@/state/hub'
import { ownerName } from '@shared/domain'
import { type Case } from '@shared/schema'
import { guided, type Guided, type WhatIf } from '@shared/whatif'
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react'

type Step = {
  id: string
  case: Case
  title: string
  lead: string
  look: string
  ask: string
  g: Guided
  step: WhatIf
}
const find = (c: Case, id: string) => {
  const g = guided.find((x) => x.case === c)!
  return { g, step: g.steps.find((s) => s.id === id)! }
}
// Three real cases. Every outcome shown is recomputed by the rule engine when the button is pressed.
export const tourSteps: Step[] = [
  {
    id: 'two-sources',
    case: 'A',
    title: 'Two independent sources see the same change',
    lead: 'Paid Search and the App Store are separate sources. When both move for the same theme, it is worth a review. A metric that did not move is context, not support.',
    look: 'Read the three evidence tiles, then who leads and who supports.',
    ask: 'What if search interest had only reached 110?',
    ...find('A', 'A-search'),
  },
  {
    id: 'store',
    case: 'B',
    title: 'More visitors, but fewer of them download',
    lead: 'More people reached the store page and a smaller share downloaded. The question is the page, not demand, so App Acquisition leads and the traffic owners confirm their dates.',
    look: 'Conversion and downloads are the evidence. Visitors are the contrast.',
    ask: 'What if downloads had kept the usual rate?',
    ...find('B', 'B-downloads'),
  },
  {
    id: 'stale',
    case: 'A',
    title: 'When evidence is missing, there is no recommendation',
    lead: 'Late data is unknown, not zero. The hub does not guess: it pauses the review and says which source is late and who can fix it.',
    look: 'Same case as step 1, with one source arriving late.',
    ask: 'What if the search data arrived late?',
    ...find('A', 'A-stale'),
  },
]
export function Tour() {
  const { tour, setTour, endTour, change, lab, filters } = useHub()
  const n = tour?.step ?? 0
  const s = tourSteps[n]
  const { old, original, changed } = useCase(s.case)
  const first = old[0]
  const move = (to: number) => {
    change({ tweaks: {}, clock: 8 })
    setTour({ ...tour!, step: to })
    window.scrollTo(0, 0)
  }
  // One set of Back and Next buttons. Before a change they follow the Try block, so the button to press
  // is never covered. After a change they sit directly under the outcome, so both are in view together.
  const backNext = (
    <div className="tour-nav">
      <Btn icon={ArrowLeft} id="tour-back" disabled={n === 0} onClick={() => move(n - 1)}>
        Back
      </Btn>
      {n < tourSteps.length - 1 ? (
        <Btn kind="default" id="tour-next" onClick={() => move(n + 1)}>
          Next: {tourSteps[n + 1].title}
          <ArrowRight size={15} />
        </Btn>
      ) : (
        <Btn kind="default" icon={Check} id="tour-finish" onClick={endTour}>
          Return to Today’s brief
        </Btn>
      )}
    </div>
  )
  return (
    <div className="tour" data-testid="tour">
      <div className="tour-bar">
        <div>
          <span className="eyebrow">90-second demo · step {n + 1} of 3</span>
          <ol className="tour-dots" aria-label="Demo steps">
            {tourSteps.map((x, i) => (
              <li key={x.id} aria-current={i === n ? 'step' : undefined} className={i < n ? 'done' : ''}>
                <button
                  onClick={() => move(i)}
                  data-testid={'tour-dot-' + i}
                  aria-label={'Step ' + (i + 1) + ': ' + x.title}
                >
                  {i < n ? <Check size={12} /> : i + 1}
                </button>
              </li>
            ))}
          </ol>
        </div>
        <RoleAsk label="Your role:" plain />
        <Btn icon={X} kind="ghost" id="tour-exit" onClick={endTour}>
          Exit demo
        </Btn>
      </div>
      <h1 data-testid="tour-title">{s.title}</h1>
      <p className="tour-lead">{s.lead}</p>
      <p className="tour-look split-line">
        <span>
          <b>1. Look.</b> {s.look}
        </span>
        <span className="tour-original" data-testid="tour-original">
          This card stays on the original evidence
        </span>
      </p>
      {first && <DecisionCard signal={first.s} story={first.v} history={original} readOnly />}
      <div className="tour-try" data-testid="tour-try">
        <p className="tour-look">
          <b>2. Try it.</b> {s.ask} One click changes that input and reruns the rules
          {changed ? '.' : ', so the result is computed, not scripted.'}
        </p>
        <Steps id={s.case} steps={[s.step]} compact />
        {changed && (
          <BeforeAfter id={s.case} watch={s.g.watch} reveal>
            {backNext}
          </BeforeAfter>
        )}
      </div>
      {!changed && backNext}
      {n === tourSteps.length - 1 && (
        <p className="subtle tour-more">
          Go deeper in the Scenario Lab:{' '}
          <button
            className="textlink compact"
            data-testid="tour-more-E"
            onClick={() => {
              endTour()
              lab('E')
            }}
          >
            a reporting mismatch that blocks a cost metric
          </button>{' '}
          or{' '}
          <button
            className="textlink compact"
            data-testid="tour-more-H2"
            onClick={() => {
              endTour()
              lab('H2')
            }}
          >
            a late report that clears a hold
          </button>
          .
        </p>
      )}
      <p className="subtle" data-testid="tour-note">
        The demo uses the full meeting brief for every market and product
        {filters.role === 'All' ? '' : ', read as ' + ownerName[filters.role]}. Your own filters and inputs
        come back when you exit. No review is created or changed during the demo.
      </p>
    </div>
  )
}
