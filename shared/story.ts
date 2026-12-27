import {
  feedOwner,
  formatDay,
  isStale,
  limitHours,
  number,
  ownerName,
  readTime,
  reasonFor,
  shift,
  signed,
} from './domain'
import { order, type Signal } from './engine'
import { compare, cpqe, display, gap, metrics, pct, storeOK, type Comparison, type Metric } from './metrics'
import type { Bundle, Feed, Filters, History, N, Role, Scope } from './schema'

// Presentation view models only. Nothing here changes a rule, threshold, ID or gate:
// every number is read from the signal's own comparisons and source rows.
export type Stance = 'supports' | 'contradicts' | 'context' | 'missing' | 'na'
export const stanceHelp: Record<Stance, string> = {
  supports: 'Moves the way the pattern describes. It does not prove a cause.',
  contradicts: 'Points the other way or disagrees with another source.',
  context: 'Helps interpret the pattern but does not confirm it.',
  missing: 'Late, incomplete, failed a check or too small to read. Unknown is not zero.',
  na: 'Kept separate. It is not part of this comparison.',
}
export type Kind = 'Measured' | 'Modeled estimate' | 'Fictional observation' | 'Calendar' | 'Quality check'
export interface EvidenceTile {
  id: string
  feed: Feed
  metric?: Metric
  owner: Role
  source: string
  label: string
  brief: string
  ref: string | null
  now: string
  delta: string
  deltaShort: string
  stance: Stance
  tag: string
  note: string
  kind: Kind
  age: number
  rowId: string
  chip: boolean
}
export interface Part {
  role: Role
  lead: boolean
  short: string
  check: string
  why: string
}
export interface Story {
  id: string
  headline: string
  clause: string
  theme: string
  where: string
  urgency: string
  why: string
  more: string
  tiles: EvidenceTile[]
  chips: EvidenceTile[]
  parts: Part[]
  due: string
  hold: string | null
  held: string[]
  strength: { label: string; tone: 'teal' | 'blue' | 'amber' | 'red'; tip: string }
  illustration: string | null
  cta: string
}

const themeNames: Record<string, string> = {
  EVENT_A: 'Solstice Cup',
  STORE_PAGE_A: 'Sports app store page',
  CATEGORY_B: 'Gaming creative group',
  CATEGORY_D: 'Gaming category estimate',
  CATEGORY_E: 'Gaming outcome reporting',
  EVENT_F: 'Ridge Series',
  BRAND_A: 'Branded search',
  PAGE_H: 'Low-traffic store page',
  CATEGORY_I: 'Steady gaming category',
  GROUP_C2: 'Gaming landing cohort',
  EVENT_F2: 'Ridge Series',
  COHORT_H2: 'Late-reported cohort',
}
// Readable names sit on top of the stable theme keys, which stay visible in Details and exports.
export function themeLabel(scope: Pick<Scope, 'theme' | 'family'>, b?: Bundle) {
  if (scope.family === 'event' && b?.calendar.label) return b.calendar.label
  return themeNames[scope.theme] ?? scope.theme.replaceAll('_', ' ').toLowerCase()
}
export const themeFor = (key: string) => themeNames[key] ?? key.replaceAll('_', ' ').toLowerCase()
export const sourceLabel: Record<Feed, string> = {
  ppc: 'Paid Search',
  social: 'Paid Social',
  app: 'App Store (iOS)',
  android: 'Android store',
  bi: 'Business reporting',
  estimate: 'Market estimate',
  observation: 'Visibility survey',
  calendar: 'Event calendar',
}
// The rule catalogue keeps its original wording. On screen its working term for the search index reads
// as the words used everywhere else.
export const plainWords = (text: string) =>
  text
    .replaceAll('search proxy', 'search interest index')
    .replaceAll('market proxy', 'search interest index')
    .replaceAll('The proxy', 'The index')
const plain: Partial<Record<Metric, string>> = {
  interest: 'Search interest index',
  ctr: 'Link click rate (CTR)',
  exposure: 'Social impressions',
  frequency: 'Views per person (frequency)',
  visitors: 'iOS store page visitors',
  conversion: 'Store page conversion',
  downloads: 'First-time downloads',
  canonical: 'Verified acquisition events',
  aligned: 'Matched feed, same definition',
  gap: 'Gap between the two reports',
  cpqe: 'Cost per verified acquisition',
  midpoint: 'Estimated downloads (midpoint)',
  observation: 'Visibility index',
  quality: 'Landing quality rate',
  age: 'Search data age',
  visits: 'Eligible landing visits',
  androidVisitors: 'Android store page visitors',
  socialEvents: 'Platform-reported events',
  clicks: 'Social link clicks',
}
const short: Partial<Record<Metric, string>> = {
  interest: 'Search interest',
  ctr: 'Link CTR',
  exposure: 'Impressions',
  frequency: 'Frequency',
  visitors: 'iOS page visitors',
  conversion: 'iOS page conversion',
  downloads: 'iOS downloads',
  canonical: 'Verified events',
  aligned: 'Matched feed',
  midpoint: 'Estimated downloads',
  observation: 'Visibility index',
  quality: 'Landing quality',
  visits: 'Landing visits',
  androidVisitors: 'Android visitors',
  clicks: 'Link clicks',
}
const briefLabel = (k: Metric, b?: Bundle) =>
  k === 'interest' && b?.ppc.branded ? 'Branded search' : (short[k] ?? metricLabel(k, b))
export const metricLabel = (k: Metric, b?: Bundle) =>
  k === 'interest' && b?.ppc.branded ? 'Branded search index' : (plain[k] ?? metrics[k].label)
const typeNames: Record<string, string> = {
  R01: 'Shared demand',
  R02: 'Store conversion',
  R03: 'Creative fatigue',
  R04: 'Market estimate',
  R05: 'Reporting problem',
  R06: 'Late or missing data',
  R07: 'Channel overlap',
  R08: 'Small sample',
  R10: 'Funnel quality',
}
// Plain names for the kinds of signal. Rule IDs stay available in Details and exports.
export const typeLabel = (rule: string) => typeNames[rule] ?? 'Other'
export const typeOptions = Object.values(typeNames)
const kindOf = (f: Feed): Kind =>
  f === 'estimate'
    ? 'Modeled estimate'
    : f === 'observation'
      ? 'Fictional observation'
      : f === 'calendar'
        ? 'Calendar'
        : 'Measured'
const heldNames: Record<string, string> = {
  R01: 'shared demand review',
  R02: 'store conversion review',
  R03: 'creative review',
  R04: 'market estimate review',
  R07: 'channel overlap review',
  R10: 'funnel review',
  CPQE: 'cost per verified acquisition',
}
export const heldName = (token: string) => {
  const [key, detail] = token.split(': ')
  return (heldNames[key] ?? key) + (detail ? ' (' + detail + ')' : '')
}
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const sentences = (t: string) => t.split(/(?<=[.!?])\s+/).filter(Boolean)
// The first sentence, or the first two when the first is only a few words long.
const brief = (t: string) => {
  const all = sentences(t)
  return all[0].split(' ').length >= 5 ? all[0] : all.slice(0, 2).join(' ')
}
const words = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
export const countWord = (n: number) => words[n] ?? String(n)
const points = (p: number) => signed(p, Math.abs(p) === 1 ? ' percentage point' : ' percentage points', 2)
export function deltaText(c: Comparison, relative = false, brief = false) {
  if (c.now === null || c.ref === null) return ''
  if (c.points !== null && !relative)
    return Math.abs(c.points) < 0.05 ? 'no change' : brief ? signed(c.points, ' points', 2) : points(c.points)
  if (c.relative === null) return ''
  return Math.abs(c.relative) < 0.05 ? 'no change' : signed(c.relative)
}
const steady = (c: Comparison) =>
  c.now !== null && c.ref !== null && Math.abs(c.points ?? c.relative ?? 99) < (c.points !== null ? 1 : 5)
function sampleNote(b: Bundle, f: Feed) {
  const r = b[f]
  if (r.feed === 'app' || r.feed === 'android')
    return number(r.eligible_visitors) + ' eligible visitors. At least 200 are needed.'
  if (r.feed === 'social')
    return (
      number(r.impressions) +
      ' impressions and ' +
      number(r.link_clicks) +
      ' clicks. At least 1,000 and 50 are needed.'
    )
  if (r.feed === 'ppc')
    return (
      number(r.impressions) +
      ' impressions and ' +
      number(r.clicks) +
      ' clicks. At least 1,000 and 50 are needed.'
    )
  return 'Too few comparable observations to read this change.'
}
type Use = 'primary' | 'contrast' | 'context'
type RoleKey = Role | 'product'

export function buildStory(s: Signal, h: History): Story {
  const b = h.days[s.report_date]
  const scope = s.scope
  const c = (k: Metric) => s.comparisons[k] ?? compare(h, s.report_date, k)
  const rel = (k: Metric) => signed(c(k).relative)
  const tile = (
    k: Metric,
    use: Use,
    extra: Partial<EvidenceTile> & { relative?: boolean } = {},
  ): EvidenceTile => {
    const { relative, ...over } = extra
    const def = metrics[k],
      row = b[def.feed],
      v = c(k)
    const problem = v.now === null ? (reasonFor(row) ?? 'no value in this report') : null
    const small = !problem && !v.valid && (use !== 'context' || s.rule === 'R08')
    const stance: Stance = problem || small ? 'missing' : use === 'primary' ? 'supports' : 'context'
    return {
      id: k,
      metric: k,
      feed: def.feed,
      owner: feedOwner(def.feed, scope),
      source: sourceLabel[def.feed],
      label: metricLabel(k, b),
      brief: briefLabel(k, b),
      ref: display(k, v.ref),
      now: problem ? 'Not available' : display(k, v.now),
      delta: problem ? '' : deltaText(v, relative),
      deltaShort: problem ? '' : deltaText(v, relative, true),
      kind: kindOf(def.feed),
      age: row.hours,
      rowId: row.id,
      chip: use !== 'context',
      ...over,
      stance: problem || small ? 'missing' : (over.stance ?? stance),
      tag: problem
        ? isStale(row)
          ? 'Late data'
          : 'Not usable'
        : small
          ? 'Sample too small'
          : (over.tag ?? (use === 'contrast' ? 'Contrast' : use === 'primary' ? 'Supports' : 'Context only')),
      note: problem
        ? cap(problem) + '. Unknown, not zero.'
        : small
          ? sampleNote(b, def.feed)
          : (over.note ?? (use === 'context' && steady(v) ? 'Stable.' : '')),
    }
  }
  const custom = (
    id: string,
    feed: Feed,
    p: Pick<EvidenceTile, 'label' | 'now' | 'stance' | 'tag'> & Partial<EvidenceTile>,
  ): EvidenceTile => ({
    id,
    feed,
    owner: feedOwner(feed, scope),
    source: sourceLabel[feed],
    ref: null,
    delta: '',
    note: '',
    kind: kindOf(feed),
    age: b[feed].hours,
    rowId: b[feed].id,
    chip: false,
    brief: p.label,
    deltaShort: p.delta ?? '',
    ...p,
  })
  // A source that is late, incomplete or failed a check is always shown as unusable, with its reason.
  const broken = (f: Feed, chip = true): EvidenceTile => {
    const r = b[f],
      why = reasonFor(r) ?? s.blockedBy[0] ?? 'check not passed'
    return custom('source-' + f, f, {
      label: f === 'ppc' ? 'Search data age' : sourceLabel[f] + ' data',
      now: isStale(r) ? r.hours + 'h old' : cap(reasonFor(r) ?? 'not usable'),
      // An age against its limit is not a "usual level → report day" pair, so it carries no reference.
      delta: isStale(r) ? 'limit ' + limitHours(f) + 'h' : '',
      stance: 'missing',
      tag: isStale(r) ? 'Late data' : 'Not usable',
      note:
        cap(why) +
        '.' +
        (r.last_complete_day && r.last_complete_day !== s.report_date
          ? ' Last complete report: ' + formatDay(r.last_complete_day) + '.'
          : '') +
        ' Current values are unknown, not zero.',
      kind: 'Quality check',
      chip,
    })
  }
  const calendar = (): EvidenceTile =>
    custom('calendar', 'calendar', {
      label: b.calendar.label,
      now: b.calendar.state + (b.calendar.local_start ? ' · ' + b.calendar.local_start : ' · time unknown'),
      stance: b.calendar.state === 'Confirmed' && b.calendar.local_start ? 'context' : 'missing',
      tag: b.calendar.state === 'Confirmed' ? 'Confirmed event' : 'Not confirmed',
      note:
        b.calendar.state === 'Confirmed'
          ? 'The timing is consistent with the change. It is not proof of cause.'
          : 'Only a confirmed start time supports an event-linked review.',
    })
  let headline = s.title,
    clause = 'has a change to review',
    why = s.hypothesis,
    urgency = s.urgency === 1 ? 'Time-sensitive' : s.urgency === 0.5 ? 'Review this week' : 'No deadline',
    tiles: EvidenceTile[] = [],
    illustration: string | null = null
  let checks: Partial<Record<RoleKey, string>> = {},
    relevance: Partial<Record<RoleKey, string>> = {}
  const place = scope.market + ' ' + scope.product
  const event = scope.family === 'event'
  switch (s.rule) {
    case 'R01': {
      headline = event
        ? 'Check readiness for the ' + b.calendar.label
        : 'Review a shared rise in search and store discovery'
      clause =
        'has a cross-channel discovery change to investigate' + (event ? ' before the upcoming event' : '')
      if (event && b.calendar.local_start) urgency = 'Event confirmed for ' + b.calendar.local_start
      why =
        'Independent search and store signals point to a discovery change' +
        (event ? ' that is consistent with the event timing' : '') +
        '. That is not proof of incremental acquisition.'
      tiles = [
        tile('interest', 'primary'),
        tile('visitors', 'primary', { note: 'A separate source from the search feed.' }),
        tile('ctr', 'context', {
          chip: true,
          note: steady(c('ctr')) ? 'Stable. Context only, not support.' : 'Context only.',
        }),
        tile('conversion', 'context', {
          note: steady(c('conversion')) ? 'Stable. No sign of a store bottleneck.' : '',
        }),
        ...(event ? [calendar()] : []),
      ]
      checks = {
        PPC: 'Verify the search theme and coverage behind the ' + rel('interest') + ' rise.',
        product: event
          ? 'Check your event calendar and that approved creative, QA and measurement are ready. No campaign change here.'
          : 'Check whether approved creative and measurement cover this theme. No campaign change here.',
        ASO: 'Confirm the store page flow and that the visitor rise falls on the same dates.',
      }
      relevance = {
        PPC: 'Your search index is the first of the two sources.',
        product: event
          ? 'Search and store discovery moved ahead of an event your campaigns are planned around.'
          : 'Search and store discovery moved in a theme your campaigns cover.',
        ASO: 'Your store visitors are the independent second source.',
      }
      break
    }
    case 'R02': {
      headline = 'Investigate why ' + scope.market + ' app visitors are not converting'
      clause = 'has a store conversion drop despite more visitors'
      why =
        'More people reached the store page but a smaller share downloaded. Check the page before reading this as a demand story.'
      const rate = c('conversion').ref,
        visits = c('visitors').now,
        got = c('downloads').now
      if (rate !== null && visits !== null && got !== null) {
        const expected = Math.round((rate / 100) * visits)
        if (expected > got)
          illustration =
            'At the ' +
            display('conversion', rate) +
            ' reference rate, ' +
            number(visits) +
            ' visitors would be ' +
            number(expected) +
            ' downloads. The demo shows ' +
            number(got) +
            ', ' +
            number(expected - got) +
            ' below that reference. This compares with the reference only. It is not proven lost downloads or a predicted recovery.'
      }
      const before = c('visitors')
        .dates.map((d) => h.days[d]?.app.release_version)
        .filter(Boolean)
      const changed = before.length > 0 && !before.includes(b.app.release_version)
      tiles = [
        tile('conversion', 'primary'),
        tile('downloads', 'primary', { note: 'Same store page as the conversion rate.' }),
        tile('visitors', 'contrast', { note: 'More visitors arrived while conversion fell.' }),
        tile('interest', 'context', {
          note: 'Search is context here. It is below the level needed for a shared demand review.',
        }),
        custom('release', 'app', {
          label: 'iOS release and page check',
          now: b.app.release_version + ' · page check ' + b.app.page_quality.toLowerCase(),
          ref: changed ? before[0]! : null,
          stance: 'context',
          tag: 'Possible explanation',
          note: 'A release change is a lead to check, not a confirmed cause.',
          kind: 'Quality check',
        }),
      ]
      checks = {
        ASO: 'Review the iOS release (' + b.app.release_version + '), page eligibility and technical checks.',
        PPC: 'Confirm search traffic to this page uses the same dates and source definition.',
        product:
          'Confirm your traffic to this page is measured on the same dates. Hold plans that assume the page converts as before.',
      }
      relevance = {
        ASO: 'The drop is on your store page.',
        PPC: 'Your search traffic reaches this page, so your dates and definitions help rule out a traffic mix change.',
        product:
          'Your campaigns send visitors to this page, so a weaker page affects how you read your results.',
      }
      break
    }
    case 'R03': {
      headline = 'Check whether the ' + place + ' creative is wearing out'
      clause = 'shows possible creative fatigue to check'
      why =
        'People see this creative more often and click less. Search interest is steady, so a market drop is an unlikely explanation. Fatigue is a hypothesis, not a finding.'
      const ctr = c('ctr')
      tiles = [
        tile('frequency', 'primary'),
        tile('ctr', 'primary', {
          relative: true,
          note:
            'Relative change.' +
            (ctr.points !== null
              ? ' ' + points(ctr.points).replace(/^[+−]/, '') + (ctr.points < 0 ? ' lower.' : ' higher.')
              : ''),
        }),
        tile('interest', 'context', {
          chip: true,
          note: steady(c('interest'))
            ? 'Steady search suggests no market drop. It does not prove fatigue.'
            : 'Search moved too. Check the market before blaming the creative.',
        }),
      ]
      checks = {
        product: 'Compare placement mix and the approved creative variants at the same reach grain.',
        PPC: 'Confirm search interest for this category is steady on the same dates.',
      }
      relevance = {
        product: 'The pattern is in your creative group.',
        PPC: 'Your search index is the check that rules a market drop in or out.',
      }
      break
    }
    case 'R04': {
      const watch = s.queue === 'Watch'
      headline = watch
        ? 'Watch only: an unsupported market estimate moved'
        : 'Verify the ' + place + ' market estimate before drawing a conclusion'
      clause = 'has a market estimate that moved without matching own traffic'
      why =
        'A modeled category estimate rose much more than our own store traffic. Estimates shift with panel coverage, so verify the source first. Real competitor installs, spend and results are unknown.'
      const mid = c('midpoint')
      const lows = mid.dates.map((d) => h.days[d].estimate.low).filter((v): v is number => v !== null)
      const highs = mid.dates.map((d) => h.days[d].estimate.high).filter((v): v is number => v !== null)
      const middle = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
      tiles = [
        custom('range', 'estimate', {
          label: 'Estimated downloads, modeled range',
          now: number(b.estimate.low) + '–' + number(b.estimate.high),
          ref: lows.length && highs.length ? number(middle(lows)) + '–' + number(middle(highs)) : null,
          delta: mid.relative === null ? '' : 'midpoint ' + signed(mid.relative),
          stance: reasonFor(b.estimate) ? 'missing' : 'supports',
          tag: reasonFor(b.estimate) ? 'Not usable' : 'Supports',
          note:
            b.estimate.competitor +
            ', a fictional actor. A modeled interval from a fictional panel, ' +
            b.estimate.hours +
            'h old. Not installs, spend or results.',
          metric: 'midpoint',
          chip: true,
        }),
        tile('observation', 'primary', {
          tag: 'Supports direction',
          note: 'Counts visible placements only. It cannot show spend or results.',
        }),
        tile('visitors', 'contrast', { note: 'Our own store traffic did not move with the estimate.' }),
      ]
      checks = {
        ASO: 'Check the panel coverage, date and category mapping behind the estimate.',
        product: 'Note any visible change in your category. Do not infer competitor spend or results.',
        PPC: 'Check whether auction overlap changed in the same period.',
      }
      relevance = {
        ASO: 'The estimate describes your store category.',
        product:
          'The estimate is about your product category, so your view of visible activity adds context.',
        PPC: 'Auction overlap is a separate view of the same category.',
      }
      break
    }
    case 'R05': {
      if (s.suppressed.includes('CPQE')) {
        const diff = gap(b.bi),
          share = pct(diff, b.bi.canonical_count)
        const mapped = b.bi.mapping === 'PASS'
        headline = "Don't read the cost metric until the two reports reconcile"
        clause = 'has a reporting mismatch to resolve'
        urgency = 'Blocks the cost metric now'
        why =
          'Two reports that should count the same verified events disagree, so cost per verified acquisition is unavailable for this scope. Platform numbers may still differ for legitimate reasons.'
        tiles = [
          custom('canonical', 'bi', {
            label: 'Verified acquisition events, independent report',
            brief: 'Independent report',
            deltaShort: 'events',
            now: number(b.bi.canonical_count),
            stance: 'context',
            tag: 'Reference count',
            note: 'Mature, independently verified events for one matched cohort.',
            metric: 'canonical',
            chip: true,
          }),
          custom('aligned', 'bi', {
            label: 'Matched feed, same definition',
            brief: 'Matched feed',
            deltaShort: diff ? number(diff) + ' apart (' + display('gap', share) + ')' : 'same count',
            now: number(b.bi.aligned_count),
            delta: diff ? number(diff) + ' events apart (' + display('gap', share) + ')' : 'counts match',
            stance: diff ? 'contradicts' : 'supports',
            tag: diff ? 'Does not match' : 'Counts match',
            note: 'A cross-check that should equal the independent report.',
            metric: 'aligned',
            chip: true,
          }),
          custom('mapping', 'bi', {
            label: 'Event mapping check',
            now: b.bi.mapping,
            stance: mapped ? 'supports' : 'missing',
            tag: mapped ? 'Check passed' : 'Check failed',
            note: mapped
              ? 'Mapping passed. The counts must still reconcile.'
              : 'Matching the counts alone does not clear the hold. The mapping check must pass too.',
            kind: 'Quality check',
            chip: true,
          }),
          custom('cost', 'bi', {
            label: 'Cost per verified acquisition',
            now: 'Unavailable',
            stance: 'missing',
            tag: 'Withheld',
            note: 'Shown only when both counts match and the mapping check passes.',
            metric: 'cpqe',
          }),
          custom('platform', 'social', {
            label: 'Platform-reported events',
            now: number(b.social.platform_event_count),
            stance: 'na',
            tag: 'Kept separate',
            note: 'Attributed by the platform. Never added to or compared with verified counts.',
            metric: 'socialEvents',
          }),
        ]
        checks = {
          Measurement:
            'Check event mapping, attribution window and maturity for both reports. Do not move events to force a match.',
          product: 'Pause conclusions that rely on cost per verified acquisition for this scope.',
          PPC: 'Confirm the search-side definition matches the verified report for this scope.',
        }
        relevance = {
          Measurement: 'Both reports belong to the shared measurement layer.',
          product: 'Your campaigns in this scope are judged on the affected cost metric.',
          PPC: 'Search results in this scope use the same verified count.',
        }
      } else {
        headline =
          s.title === 'Governance review required'
            ? 'Hold: an approval or QA check must pass before using this evidence'
            : s.title === 'Evidence shares one source'
              ? "Hold: search and store data share one origin, so they can't confirm each other"
              : "Hold: these sources don't cover the same scope"
        clause = 'has an evidence check to resolve'
        urgency = 'Blocks dependent reviews now'
        tiles = [
          ...s.needs.map((f) => broken(f)),
          ...s.fields
            .filter((k) => !s.needs.includes(metrics[k].feed))
            .map((k) => tile(k, 'context', { note: 'Not used until the check passes.' })),
        ]
      }
      break
    }
    case 'R06': {
      const lateSearch = s.title === 'Stale search feed'
      const failing = s.needs.filter((f) => reasonFor(b[f]))
      clause = 'has a data issue to resolve'
      urgency = 'Blocks dependent reviews now'
      if (s.title === 'Conflicting discovery signals') {
        headline = "Sources disagree: don't treat the search rise as shared demand"
        why =
          'Search rose while iOS store visitors fell, and Android coverage is ' +
          (reasonFor(b.android) ? 'missing' : 'separate') +
          '. No reading is carried from one operating system to the other.'
        tiles = [
          tile('interest', 'context', {
            chip: true,
            tag: 'One side',
            note: 'Search alone is not shared demand.',
          }),
          tile('visitors', 'context', {
            chip: true,
            stance: 'contradicts',
            tag: 'Points the other way',
            note: 'iOS only. A release happened in this period.',
          }),
          reasonFor(b.android)
            ? { ...broken('android'), label: 'Android store data' }
            : tile('androidVisitors', 'context', { chip: true }),
          tile('conversion', 'context'),
        ]
      } else {
        headline = lateSearch
          ? 'Search data is late: do not read it as zero demand'
          : s.title === 'Calendar needs review'
            ? 'Confirm the event time before assessing readiness'
            : s.title === 'Incomplete cohort'
              ? 'Wait for the complete verified-outcome report'
              : failing[0] === 'estimate'
                ? 'The market estimate is out of date: hold the comparison'
                : sourceLabel[failing[0] ?? s.needs[0]] + ' data is incomplete: hold dependent readings'
        why = lateSearch
          ? 'Missing search data is not a drop in demand. Reviews that depend on it are paused until a fresh report arrives.'
          : s.title === 'Incomplete cohort'
            ? 'The verified-outcome report for this day is still partial. Readings that need it are held, and earlier decisions stay on record.'
            : s.hypothesis
        const shown = new Set<Feed>(failing)
        tiles = [
          ...failing.map((f) => broken(f)),
          ...(s.title === 'Calendar needs review' && !failing.includes('calendar') ? [calendar()] : []),
          ...s.fields
            .filter((k) => k !== 'age' && !shown.has(metrics[k].feed))
            .map((k) => {
              const first = !shown.has(metrics[k].feed)
              shown.add(metrics[k].feed)
              return tile(k, 'context', {
                chip: first,
                note: 'Fresh, but one source cannot confirm a pattern on its own.',
              })
            }),
        ]
      }
      const owner = s.lead
      checks = {
        [owner === scope.product ? 'product' : owner]:
          s.title === 'Conflicting discovery signals'
            ? 'Check release timing, Android coverage and measurement. Do not extrapolate between operating systems.'
            : s.title === 'Calendar needs review'
              ? 'Check the fixture status and local time with the calendar owner.'
              : 'Verify the last complete report and ask for a fresh delivery. Do not fill gaps with zero.',
      }
      const waiting = lateSearch ? 'search demand' : 'the affected source'
      for (const r of ['product', 'PPC', 'ASO', 'Measurement'] as RoleKey[])
        checks[r] ??=
          r === 'Measurement'
            ? 'Confirm when the source is complete, then refresh the brief.'
            : r === 'ASO'
              ? 'Keep your store data as context only until ' + waiting + ' is usable again.'
              : 'Hold conclusions that depend on ' + waiting + ' for this scope.'
      relevance = {
        product: event
          ? 'Your event readiness check depends on the source that is on hold.'
          : 'Reviews in your scope depend on the source that is on hold.',
        PPC: 'Search readings in this scope are affected.',
        ASO: 'Your store data cannot confirm a pattern while the other source is on hold.',
        Measurement: 'A data hold changes which comparisons are valid today.',
      }
      break
    }
    case 'R07': {
      headline = 'Agree a measurement test before crediting the extra exposure'
      clause = 'has rising exposure and branded search without matching outcomes'
      why =
        'Social exposure and branded search rose together while verified outcomes stayed roughly flat. This is a pattern, not a cause. Only a planned comparison can separate overlap from growth.'
      tiles = [
        tile('exposure', 'primary'),
        tile('interest', 'primary'),
        tile('canonical', 'contrast', {
          note: 'Roughly flat, within ±5%. A mature, independently verified count.',
        }),
        tile('visitors', 'context'),
      ]
      checks = {
        Measurement:
          'Draft a matched-period or permitted randomized aggregate test. Pre-register the metric and interference checks.',
        product: 'Share the exposure schedule and creative groups for the period.',
        PPC: 'Share branded search coverage and auction context for the same dates.',
      }
      relevance = {
        Measurement: 'Only an independent comparison can tell overlap from growth.',
        product: 'Your exposure is one of the two inputs that rose.',
        PPC: 'Your branded search index is one of the two inputs that rose.',
      }
      break
    }
    case 'R08': {
      const page = s.fields[0] === 'downloads'
      headline = page
        ? 'Watch only: too few visitors to read this spike'
        : 'Watch only: too little data to read this change'
      clause = 'has a small-sample change on watch'
      why = page
        ? 'A large percentage on a handful of downloads can easily be chance. There is nothing to act on until the sample is adequate.'
        : s.hypothesis
      tiles = page
        ? [
            tile('downloads', 'primary'),
            tile('visitors', 'primary'),
            tile('clicks', 'context', { chip: true }),
            tile('conversion', 'context'),
          ]
        : s.fields.slice(0, 4).map((k, i) => tile(k, i < 2 ? 'primary' : 'context', { chip: i < 3 }))
      checks = {
        ASO: 'Keep collecting. Recheck when the page has at least 200 eligible visitors.',
        Measurement: 'Confirm the minimum sample for this scope before any comparison.',
      }
      relevance = {
        ASO: 'The page is yours, but the sample is too small to act on.',
        Measurement: 'Sample rules decide when this becomes readable.',
      }
      break
    }
    case 'R10': {
      headline = 'Investigate why more clicks brought weaker landing quality'
      clause = 'has more ad clicks but weaker landing quality'
      why =
        'Ad engagement rose while a smaller share of landing visits became verified events. Treat this as a funnel question, not a win.'
      tiles = [
        tile('quality', 'primary', { note: 'Share of eligible landing visits that became verified events.' }),
        tile('ctr', 'contrast', { relative: true, note: 'More engagement on the ad itself.' }),
        tile('visits', 'context', { chip: true, note: 'A separate mature cohort, not ad clicks.' }),
        tile('canonical', 'context'),
      ]
      checks = {
        product: 'Check tracking, placement mix and the landing page for the same cohort.',
        Measurement: 'Confirm the cohort definition and maturity behind the quality rate.',
      }
      relevance = {
        product: 'The clicks come from your creative group.',
        Measurement: 'The quality rate comes from the verified-outcome cohort.',
      }
      break
    }
    default:
      tiles = s.fields.slice(0, 4).map((k, i) => tile(k, 'context', { chip: i < 3 }))
  }
  const key = (r: Role): RoleKey => (r === scope.product ? 'product' : r)
  const parts: Part[] = [s.lead, ...s.support].map((role, i) => {
    const check =
      checks[key(role)] ??
      (i === 0 ? s.next : 'Confirm your source covers the same scope and dates, then share what you see.')
    return {
      role,
      lead: i === 0,
      check,
      short: brief(check),
      why:
        relevance[key(role)] ??
        (i === 0
          ? 'You own the first check.'
          : ownerName[s.lead] + ' leads. Your source helps confirm or rule out the pattern.'),
    }
  })
  const said = sentences(why)
  // A card carries one short interpretation. A second sentence stays only when both are brief.
  const lead = said.length > 1 && (said[0] + ' ' + said[1]).length <= 165 ? 2 : 1
  const strength = {
    HIGH: { label: 'Strong evidence', tone: 'teal' as const },
    MEDIUM: { label: 'Moderate evidence', tone: 'blue' as const },
    LOW: { label: 'Weak evidence', tone: 'amber' as const },
    BLOCKED: { label: 'On hold', tone: 'red' as const },
  }[s.confidence]
  return {
    id: s.id,
    headline,
    clause,
    theme: themeLabel(scope, b),
    where: [scope.market, scope.product, scope.brand, themeLabel(scope, b)].join(' · '),
    urgency,
    why: said.slice(0, lead).join(' '),
    more: said.slice(lead).join(' '),
    tiles,
    chips: tiles.filter((t) => t.chip).slice(0, 3),
    parts,
    due: shift(s.report_date, s.queue === 'Integrity' ? 1 : 2),
    hold:
      s.queue === 'Integrity' ? s.blockedBy.join('. ').replaceAll('Business BI', 'Business reporting') : null,
    held: s.suppressed.map(heldName),
    strength: {
      ...strength,
      tip:
        (s.confidenceNote ? plainWords(s.confidenceNote) + ' ' : '') +
        'Evidence strength describes data quality, not expected lift.',
    },
    illustration,
    cta: s.queue === 'Watch' ? 'Log observation' : 'Create review draft',
  }
}

export const partFor = (story: Story, role: Filters['role']) =>
  role === 'All' ? undefined : story.parts.find((p) => p.role === role)

// One or two plain sentences, generated from whatever is in scope right now.
export function digest(signals: Signal[], story: (s: Signal) => Story, enoughHistory = true) {
  if (!signals.length)
    return enoughHistory
      ? 'No material changes detected in this scope. Nothing needs a decision today.'
      : 'This report day has fewer than three comparable weekdays, so changes cannot be assessed yet. Unknown is not a pass.'
  const sorted = [...signals].sort(order)
  const review = sorted.filter((s) => s.queue === 'Review')
  const issues = sorted.filter((s) => s.queue === 'Integrity')
  const watch = sorted.filter((s) => s.queue === 'Watch')
  const line = (s: Signal) => s.scope.market + ' ' + s.scope.product + ' ' + story(s).clause
  const blocked = issues.length
    ? countWord(issues.length) +
      (issues.length === 1 ? ' reporting issue needs' : ' reporting issues need') +
      ' to be resolved before using affected metrics'
    : ''
  if (!review.length) {
    if (!issues.length)
      return (
        'Nothing needs a decision today. ' +
        cap(countWord(watch.length)) +
        (watch.length === 1 ? ' small-sample change is' : ' small-sample changes are') +
        ' on watch only.'
      )
    return (
      cap(blocked) +
      '. ' +
      (issues.length === 1
        ? cap(line(issues[0])) + '.'
        : 'No other change is ready for review in this scope.')
    )
  }
  const first = cap(line(review[0])) + '.'
  if (review[1]) return first + ' ' + cap(line(review[1])) + (blocked ? ', and ' + blocked : '') + '.'
  return blocked ? first + ' ' + cap(blocked) + '.' : first
}
export function yourDay(signals: Signal[], role: Filters['role']) {
  if (role === 'All') return ''
  const lead = signals.filter((s) => s.lead === role).length
  const support = signals.filter((s) => s.support.includes(role)).length
  if (!lead && !support) return 'No signal in this scope needs ' + ownerName[role] + ' today.'
  const does = [
    ...(lead ? ['lead ' + countWord(lead)] : []),
    ...(support ? ['support ' + countWord(support)] : []),
  ].join(' and ')
  return (
    'As ' +
    ownerName[role] +
    ' you ' +
    does +
    ' of the ' +
    countWord(signals.length) +
    (signals.length === 1 ? ' signal' : ' signals') +
    ' in view.'
  )
}

export const sourceGroups: { name: string; feeds: Feed[] }[] = [
  { name: 'Paid Search', feeds: ['ppc'] },
  { name: 'Paid Social', feeds: ['social'] },
  { name: 'App stores', feeds: ['app', 'android'] },
  { name: 'Business reporting', feeds: ['bi'] },
  { name: 'Market context', feeds: ['calendar', 'observation', 'estimate'] },
]
// Health of every source needed to read the scopes in view. Never narrowed to one role's feeds,
// so a late or failed source that affects a displayed signal cannot be hidden.
export function sourceHealth(histories: History[], day: string, signals: Signal[], role: Filters['role']) {
  return sourceGroups
    .map((g) => {
      const rows = histories.flatMap((h) =>
        h.days[day] ? g.feeds.map((f) => ({ row: h.days[day][f], h })) : [],
      )
      const fails = rows.filter(({ row }) => reasonFor(row))
      const late = fails.filter(({ row }) => isStale(row)).length
      const mismatch = fails.filter(({ row }) => row.feed === 'bi' && !isStale(row)).length
      const ids = new Set(rows.map(({ row }) => row.id))
      return {
        ...g,
        rows,
        fails,
        age: Math.max(0, ...rows.map(({ row }) => row.hours)),
        problem: !fails.length
          ? ''
          : late
            ? late + ' late'
            : mismatch
              ? mismatch + (mismatch === 1 ? ' mismatch' : ' mismatches')
              : fails.length + ' on hold',
        mine: role !== 'All' && rows.some(({ row, h }) => feedOwner(row.feed, h.scope) === role),
        // The feeds in this group that the role is responsible for, by name.
        owned:
          role === 'All'
            ? []
            : [
                ...new Set(
                  rows
                    .filter(({ row, h }) => feedOwner(row.feed, h.scope) === role)
                    .map(({ row }) => sourceLabel[row.feed]),
                ),
              ],
        used: signals.filter((s) => s.evidence_ids.some((id) => ids.has(id))).length,
      }
    })
    .filter((g) => g.rows.length > 0)
}

// One row per market, product and reporting cohort. Rows are never added together.
export function businessRows(histories: History[], day: string) {
  return histories.flatMap((h) => {
    const b = h.days[day]
    if (!b) return []
    const usable = b.bi.coverage_state === 'complete' && !isStale(b.bi)
    const cost = cpqe(b.bi)
    const events: N = usable && b.bi.mature ? b.bi.canonical_count : null
    return [
      {
        h,
        theme: themeLabel(h.scope, b),
        spend: usable ? b.bi.reconciled_spend : null,
        events,
        cost,
        costNote:
          cost !== null
            ? ''
            : (reasonFor(b.bi) ??
              (events !== null && events < 20 ? 'Fewer than 20 mature events' : 'Reports not reconciled')),
        conversion: storeOK(b.app) ? pct(b.app.first_time_downloads, b.app.eligible_visitors) : null,
      },
    ]
  })
}
export function nextEvent(histories: History[], day: string, clock: number) {
  return (
    histories
      .flatMap((h) => {
        const row = h.days[day]?.calendar
        return row && row.state === 'Confirmed' && row.start_utc && h.scope.family === 'event'
          ? [{ h, row, at: Date.parse(row.start_utc) }]
          : []
      })
      .filter((e) => e.at > readTime(day, e.h.scope.market, clock))
      .sort((a, b) => a.at - b.at)[0] ?? null
  )
}

const weekday = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})
const dated = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})
// "Fri 15 Jan": the weekday matters because every comparison is against matching weekdays.
export const dayName = (d: string, year = false) =>
  (year ? dated : weekday).format(new Date(d + 'T12:00:00Z')).replace(',', '')
const longDay = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long' })
// Every comparison is against the median of the last four matching weekdays: "the usual Friday".
export const usual = (d: string) => 'usual ' + longDay.format(new Date(d + 'T12:00:00Z'))
export const readLine = (day: string, clock: number, year = false) =>
  'Data as of ' + dayName(shift(day, 1), year) + ', ' + String(clock).padStart(2, '0') + ':00 local'
// The report day is the complete day being read. The data is read the next morning, market local time.
export function reportLine(day: string, clock: number, year = false) {
  return 'Report: ' + dayName(day, year) + ' · ' + readLine(day, clock, year)
}
const tileLine = (t: EvidenceTile) =>
  t.source +
  ' · ' +
  t.label +
  ': ' +
  (t.ref ? t.ref + ' → ' : '') +
  t.now +
  (t.delta ? ' (' + t.delta + ')' : '') +
  ' [' +
  t.tag +
  ']'
// Plain text for the clipboard or a download. Nothing is sent anywhere.
export function teamBrief(
  signals: Signal[],
  story: (s: Signal) => Story,
  ctx: {
    day: string
    clock: number
    filters: Filters
    status: (s: Signal) => string
    enoughHistory?: boolean
  },
) {
  const f = ctx.filters
  const sorted = [...signals].sort(order)
  const block = (title: string, list: Signal[]) =>
    list.length
      ? [
          '',
          title.toUpperCase(),
          ...list.flatMap((s, i) => {
            const v = story(s)
            return [
              i + 1 + '. ' + v.headline + ' (' + v.where + ')',
              '   Review status: ' +
                ctx.status(s) +
                ' · Review by ' +
                formatDay(v.due) +
                ' · ' +
                v.strength.label,
              ...(v.hold ? ['   On hold: ' + v.hold + '.'] : []),
              ...v.chips.map((t) => '   - ' + tileLine(t)),
              '   Why it matters: ' + v.why + (v.more ? ' ' + v.more : ''),
              '   Other explanations: ' + (s.alternative || 'None recorded.'),
              ...v.parts.map(
                (p) => '   ' + (p.lead ? 'Lead' : 'Support') + ' · ' + ownerName[p.role] + ': ' + p.check,
              ),
            ]
          }),
        ]
      : []
  return [
    'UA SIGNAL HUB · TEAM BRIEF · SYNTHETIC DATA · NOT CONNECTED',
    reportLine(ctx.day, ctx.clock, true),
    'Scope: ' +
      (f.market === 'All' ? 'All markets' : f.market) +
      ' · ' +
      (f.product === 'All' ? 'All products' : f.product) +
      ' · Working as: ' +
      (f.role === 'All' ? 'Whole team' : ownerName[f.role]),
    '',
    'WHAT MATTERS TODAY',
    digest(signals, story, ctx.enoughHistory ?? true),
    ...block(
      'Needs review',
      sorted.filter((s) => s.queue === 'Review'),
    ),
    ...block(
      'Data issues',
      sorted.filter((s) => s.queue === 'Integrity'),
    ),
    ...block(
      'Watch only',
      sorted.filter((s) => s.queue === 'Watch'),
    ),
    '',
    'Local simulation with fictional data. Suggested checks are for human review only.',
    'Nothing was sent, assigned or changed outside this browser.',
  ].join('\n')
}
