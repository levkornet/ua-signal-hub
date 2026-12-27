import { Btn, ClearScope, Empty, LinkButton, PageTitle, Pick, SearchBox, Tabs } from '@/components/Common'
import { StoryRow } from '@/components/Story'
import { download, useHub, type Segment } from '@/state/hub'
import { ownerName } from '@shared/domain'
import { order, type Signal } from '@shared/engine'
import { statuses } from '@shared/schema'
import { typeLabel, typeOptions } from '@shared/story'
import { csv, signalExport } from '@shared/tables'
import { Download, Eye, FilePenLine, Radar, ShieldAlert, SquareCheckBig, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Matrix } from './Channels'

const tabs = ['Signal stories', 'Compare metrics'] as const
const queues: { type: Segment; icon: LucideIcon; label: string; kind: string }[] = [
  { type: 'All', icon: Radar, label: 'All signals', kind: 'blue' },
  { type: 'Review', icon: SquareCheckBig, label: 'Needs review', kind: 'teal' },
  { type: 'Integrity', icon: ShieldAlert, label: 'Data issues', kind: 'red' },
  { type: 'Watch', icon: Eye, label: 'Watch only', kind: 'amber' },
]
const strengths = { Strong: 'HIGH', Moderate: 'MEDIUM', Weak: 'LOW', 'On hold': 'BLOCKED' } as const
export function Explore() {
  const { view, go, segment, setSegment, signals, histories, actions, filters, storyOf, statusOf, open } =
    useHub()
  const tab = view === 'matrix' ? 'Compare metrics' : 'Signal stories'
  const [q, setQ] = useState(''),
    [type, setType] = useState('All'),
    [status, setStatus] = useState('All'),
    [tier, setTier] = useState('All')
  const clear = () => {
    setQ('')
    setType('All')
    setStatus('All')
    setTier('All')
    setSegment('All')
  }
  const state = (s: Signal) => actions.find((a) => a.signal_id === s.id)?.status ?? 'Not reviewed'
  const text = (s: Signal) => {
    const v = storyOf(s)
    return [
      v.headline,
      v.where,
      v.why,
      typeLabel(s.rule),
      s.rule,
      s.scope.theme,
      ownerName[s.lead],
      ...s.support.map((r) => ownerName[r]),
      ...v.chips.flatMap((t) => [t.source, t.label, t.tag]),
    ]
      .join(' ')
      .toLowerCase()
  }
  const items = [...signals]
    .sort(order)
    .filter(
      (s) =>
        (segment === 'All' || segment === s.queue) &&
        (type === 'All' || typeLabel(s.rule) === type) &&
        (status === 'All' || state(s) === status) &&
        (tier === 'All' || s.confidence === strengths[tier as keyof typeof strengths]) &&
        text(s).includes(q.trim().toLowerCase()),
    )
  const filtered = !!q || type !== 'All' || tier !== 'All' || status !== 'All' || segment !== 'All'
  return (
    <>
      <PageTitle
        title="Explore signals"
        subtitle="Every current signal as a cross-channel story. Open one to see the evidence and record a review."
      >
        {tab === 'Signal stories' && items.length > 0 && (
          <Btn
            icon={Download}
            id="export-signals"
            onClick={() =>
              download(
                'synthetic-signals-' + filters.day + '.csv',
                csv(
                  items.map((s) => ({
                    headline: storyOf(s).headline,
                    type: typeLabel(s.rule),
                    review_status: statusOf(s),
                    ...signalExport(s),
                  })),
                ),
              )
            }
          >
            Export CSV
          </Btn>
        )}
      </PageTitle>
      <Tabs
        name="Explore views"
        values={tabs}
        value={tab}
        onPick={(t) => go(t === 'Compare metrics' ? 'matrix' : 'signals')}
        render={(t) => (t === 'Compare metrics' ? 'Compare metrics (advanced)' : t)}
      />
      {!histories.length ? (
        <ClearScope />
      ) : tab === 'Compare metrics' ? (
        <Matrix />
      ) : (
        <>
          <nav aria-label="Signal types" className="today-strip explore-strip" data-testid="queue-strip">
            {queues.map(({ type: id, icon: Icon, label, kind }) => (
              <button
                key={id}
                data-testid={'queue-' + id}
                className={'strip-item ' + kind}
                aria-pressed={segment === id}
                onClick={() => setSegment(id)}
              >
                <Icon size={16} />
                <b>{signals.filter((s) => id === 'All' || s.queue === id).length}</b>
                <span>{label}</span>
              </button>
            ))}
          </nav>
          <div className="toolbar">
            <SearchBox value={q} onChange={setQ} label="Search signals" />
            <Pick
              label="Signal type"
              options={[{ value: 'All', label: 'All types' }, ...typeOptions]}
              value={type}
              onPick={setType}
            />
            <Pick
              label="Evidence strength"
              options={[{ value: 'All', label: 'Any evidence strength' }, ...Object.keys(strengths)]}
              value={tier}
              onPick={setTier}
            />
            <Pick
              label="Review status"
              options={[{ value: 'All', label: 'Any review status' }, 'Not reviewed', ...statuses]}
              value={status}
              onPick={setStatus}
            />
            {filtered && (
              <LinkButton onClick={clear} end={false} id="clear-filters">
                Clear filters
              </LinkButton>
            )}
          </div>
          <p className="subtle list-count" data-testid="signal-count">
            {items.length} of {signals.length} {signals.length === 1 ? 'signal' : 'signals'} · ordered by
            review priority, then data issues, then watch-only items
          </p>
          {items.length ? (
            <div className="story-list" data-testid="signal-list">
              {items.map((s) => {
                const a = actions.find((x) => x.signal_id === s.id)
                return (
                  <StoryRow key={s.id} signal={s}>
                    <Btn
                      id={'review-' + s.scope.id}
                      icon={FilePenLine}
                      onClick={() => open({ type: 'review', signal: s, action: a })}
                    >
                      {a ? 'Update review' : storyOf(s).cta}
                    </Btn>
                  </StoryRow>
                )
              })}
            </div>
          ) : (
            <Empty
              title={signals.length ? 'No signal matches these filters' : 'No signals in this scope'}
              body={
                signals.length
                  ? 'Clear a filter or search for a market, channel or metric.'
                  : 'No qualifying change or unresolved data issue on this report day.'
              }
            >
              {filtered && <Btn onClick={clear}>Clear filters</Btn>}
            </Empty>
          )}
        </>
      )}
    </>
  )
}
