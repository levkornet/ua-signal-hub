import { ownerName } from './domain'
import type { Signal } from './engine'
import { compare, display, type Metric } from './metrics'
import type { Case, History, Knobs } from './schema'
import { deltaText, metricLabel, usual, type Story } from './story'

// Guided what-ifs change inputs only. The outcome shown to the user is always
// recomputed by the same rule engine, never stored here.
export interface WhatIf {
  id: string
  label: string
  about: string
  knobs?: Knobs
  clock?: number
  // The metric whose computed value explains the outcome, and what the review needs in the rule's own units.
  // The sentence shown is assembled from the values the engine compared; nothing here is an outcome.
  tell: Metric
  needs?: string
  // True when the rule reads this value on its own (a gap between two reports), not against the usual weekday.
  plain?: boolean
}
export interface Guided {
  id: string
  case: Case
  title: string
  question: string
  watch: Metric[]
  steps: WhatIf[]
}
export const guided: Guided[] = [
  {
    id: 'demand',
    case: 'A',
    title: 'Shared demand',
    question: 'Do two independent sources still agree?',
    watch: ['interest', 'visitors', 'ctr'],
    steps: [
      {
        id: 'A-search',
        label: 'Lower search interest to 110',
        about: 'Changes one input: the search interest index.',
        knobs: { search: 110 },
        tell: 'interest',
        needs:
          'This review needs search interest at least 25% above the usual level, so the two sources no longer agree.',
      },
      {
        id: 'A-stale',
        label: 'Mark search data as late',
        about: 'Changes one input: the search feed arrives past its 36-hour limit.',
        knobs: { stale: true },
        tell: 'interest',
      },
    ],
  },
  {
    id: 'store',
    case: 'B',
    title: 'Store bottleneck',
    question: 'Is the store page still the problem?',
    watch: ['visitors', 'downloads', 'conversion'],
    steps: [
      {
        id: 'B-downloads',
        label: 'Set downloads to 400',
        about: 'Changes one input: first-time downloads on the same visitors.',
        knobs: { downloads: 400 },
        tell: 'conversion',
        needs:
          'This review needs conversion at least 5 percentage points below the usual level, so the store page no longer stands out.',
      },
    ],
  },
  {
    id: 'reports',
    case: 'E',
    title: 'Data not reliable',
    question: 'When can the cost metric be read?',
    watch: ['canonical', 'aligned', 'gap', 'cpqe'],
    steps: [
      {
        id: 'E-counts',
        label: 'Match the two counts only',
        about: 'Changes one input: the matched feed. The mapping check is left failing.',
        knobs: { aligned: 100 },
        tell: 'gap',
        plain: true,
      },
      {
        id: 'E-fix',
        label: 'Match counts and pass the check',
        about: 'Changes two inputs: the matched feed and the mapping check.',
        knobs: { aligned: 100, mapping: 'PASS' },
        tell: 'cpqe',
        needs: 'Both reports count the same events and the mapping check passes, so the hold is lifted.',
      },
    ],
  },
  {
    id: 'late',
    case: 'H2',
    title: 'Late report',
    question: 'What changes when a late report arrives?',
    watch: ['canonical', 'aligned', 'cpqe'],
    steps: [
      {
        id: 'H2-publish',
        label: 'Simulate the 14:00 report arriving',
        about: 'Moves the read time to 14:00. The report day does not change.',
        clock: 14,
        tell: 'cpqe',
        needs: 'The complete report replaces the hold, and its values qualify on their own.',
      },
    ],
  },
]
export const guidedFor = (id: Case) => guided.find((g) => g.case === id)

export function changedValues(original: History, current: History, day: string, ks: Metric[]) {
  return ks.map((k) => {
    const before = compare(original, day, k),
      after = compare(current, day, k)
    return {
      k,
      label: metricLabel(k, current.days[day]),
      before: display(k, before.now),
      after: display(k, after.now),
      // The usual level is withheld while the metric itself is late or blocked, so take whichever side has it.
      reference: display(k, after.ref ?? before.ref),
      changed: before.now !== after.now,
      // "+10%" or "−12 percentage points" against the usual weekday. Empty when either side is unknown.
      beforeMove: deltaText(before),
      afterMove: deltaText(after),
    }
  })
}
export type Changed = ReturnType<typeof changedValues>[number]
// One plain sentence about the value behind an outcome, assembled from what the engine compared.
export function told(r: Changed | undefined, day: string, plain = false) {
  if (!r || !r.changed) return ''
  if (r.after === 'N/A') return r.label + ': now unavailable. It was ' + r.before + '.'
  if (r.before === 'N/A')
    return (
      r.label +
      ': now readable at ' +
      r.after +
      // A value equal to the usual level is a normal day, which is why nothing is left to review.
      (r.afterMove === 'no change' ? ', level with the ' + usual(day) : '') +
      '. It was withheld.'
    )
  if (plain) return r.label + ': now ' + r.after + '. It was ' + r.before + '.'
  const against = !r.afterMove
    ? ''
    : r.afterMove === 'no change'
      ? ', level with the ' + usual(day) + ' (' + r.reference + ')'
      : ', ' + r.afterMove + ' against the ' + usual(day) + ' (' + r.reference + ')'
  return (
    r.label +
    ': now ' +
    r.after +
    against +
    '. It was ' +
    r.before +
    (r.beforeMove && r.beforeMove !== 'no change' ? ', ' + r.beforeMove : '') +
    '.'
  )
}
type Seen = { s: Signal; v: Story }
const leadOf = (x: Seen) => ownerName[x.v.parts.find((p) => p.lead)?.role ?? x.s.lead]
// `fact` is the sentence from `told`; `needs` is the applied step's condition. Both are optional, so an
// outcome reached through the advanced inputs still gets a truthful, more general explanation.
export function outcome(before: Seen[], after: Seen[], fact = '', needs = '') {
  const key = (a: Seen[]) => a.map((x) => x.s.rule + x.s.confidence + x.s.title).join('|')
  const say = (...parts: string[]) => parts.filter(Boolean).join(' ')
  if (!before.length && !after.length)
    return { tone: 'teal' as const, title: 'Nothing required attention, and nothing does now', text: fact }
  if (key(before) === key(after)) {
    const held = after.some((x) => x.s.queue === 'Integrity')
    return {
      tone: held ? ('red' as const) : ('blue' as const),
      title: held ? 'Still on hold' : 'The same item still requires attention',
      text: held
        ? say(
            fact,
            'Still blocked by: ' + after.flatMap((x) => x.s.blockedBy).join('. ') + '.',
            'A hold clears only when every check passes.',
          )
        : say(fact, 'The changed input does not cross a condition of this review.'),
    }
  }
  if (!after.length)
    return {
      tone: 'teal' as const,
      title: 'Nothing requires attention now',
      text: say(fact, needs || (before[0] ? 'The earlier item no longer meets its conditions.' : '')),
    }
  const held = after.filter((x) => x.s.queue === 'Integrity')
  if (held.length)
    return {
      tone: 'red' as const,
      title: before.some((x) => x.s.queue !== 'Integrity')
        ? 'The review is replaced by a data issue'
        : 'A data issue requires attention',
      text: say(
        'No recommendation is made from unavailable data.',
        held.flatMap((x) => x.s.blockedBy).join('. ') + '.',
        leadOf(held[0]) + ' leads the fix.',
      ),
    }
  return {
    tone: 'amber' as const,
    title: 'A different item requires attention now',
    text: say(fact, after[0].v.why),
  }
}
