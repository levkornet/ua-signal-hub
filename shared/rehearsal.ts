import { draft, makePlan, record } from './decisions'
import { shift } from './domain'
import { calculateSignals } from './engine'
import { getSnapshot } from './fixtures'
import { type Action, type Case, type Status, END, initial } from './schema'

// Examples are prior-day reviews, never decisions on the live demonstration date.
// Each one is materialized from a real rule result at the earlier observation clock.
export function rehearsal() {
  const samples: [Case, number, Status, string, string][] = [
    [
      'D',
      5,
      'Resolved',
      'Compared the panel range with visibility coverage.',
      'The survey supports visibility only. Actual installs remain unknown.',
    ],
    ['G', 4, 'Investigating', 'Pre-register a matched-period review and check for spillover.', ''],
    ['B', 3, 'Deferred', 'Wait for the page eligibility definition before attributing a cause.', ''],
    ['C', 2, 'Draft', 'Compare frequency and placement mix within the same creative group.', ''],
  ]
  let actions: Action[] = []
  for (const [id, ago, status, reason, learning] of samples) {
    const day = shift(END, -ago)
    const snapshot = getSnapshot({ ...initial, filters: { ...initial.filters, day } })
    const signal = calculateSignals(snapshot).find((s) => s.scope.id === id)
    if (!signal) continue
    const first = {
      ...draft(signal),
      due: shift(day, status === 'Resolved' ? 2 : 7),
      reason: 'Prepare a cross-channel evidence check.',
    }
    actions = record(actions, signal, first, snapshot)
    const plan = signal.rule === 'R07' ? { ...makePlan(signal), status: 'In review' as const } : null
    actions = record(actions, signal, { ...first, status, reason, learning, plan }, snapshot)
    actions[0] = { ...actions[0], source_id: 'sample-review' }
  }
  return actions
}
