import { type Signal } from '@shared/engine'
import type { Metric } from '@shared/metrics'
import {
  type Action,
  type Case,
  type Feed,
  type Filters,
  type History,
  type Knobs,
  type Persisted,
  type Queue,
  type Settings,
  type Snapshot,
  type Status,
} from '@shared/schema'
import type { Story } from '@shared/story'
import type { Row, TableName } from '@shared/tables'
import { createContext, useContext } from 'react'
// 'channels' and 'matrix' remain as deep links. They open inside Market & channels and Explore signals.
export type View = 'today' | 'signals' | 'channels' | 'matrix' | 'market' | 'actions' | 'lab' | 'data'
export const detailTabs = ['Summary', 'Source rows', 'Scoring', 'History'] as const
export type Detail =
  | { type: 'signal'; signal: Signal; tab?: (typeof detailTabs)[number]; history?: History }
  | { type: 'review'; signal?: Signal; action?: Action; status?: Status; experiment?: boolean }
  | { type: 'plan'; signal?: Signal; action?: Action }
  | { type: 'fact'; history: History; feed: Feed; date: string; metric?: Metric }
  | { type: 'raw'; row: Row; label: string }
  | { type: 'guide' }
  | { type: 'reset' }
export type Segment = 'All' | Queue
// `count` is the number of signals in the real brief when the demo started. The navigation keeps showing it.
export type Tour = { step: number; prior: Settings; count: number }
export type Origin = { view: View; settings: Settings; widened: boolean }
export type Hub = {
  view: View
  go: (v: View) => void
  related: boolean
  setRelated: (v: boolean) => void
  storyOf: (s: Signal, h?: History) => Story
  statusOf: (s: Signal) => string
  enough: boolean
  whatIf: (id: Case, knobs: Knobs | null, clock?: number) => void
  origin: Origin | null
  back: () => void
  tour: Tour | null
  setTour: (t: Tour | null) => void
  startTour: () => void
  endTour: () => void
  refreshed: string
  brief: () => string
  copy: (text: string, what: string) => Promise<void>
  cfg: Settings
  filters: Filters
  setFilters: (patch: Partial<Filters>) => void
  change: (patch: Partial<Settings>) => void
  reset: () => void
  restore: () => void
  snapshot: Snapshot
  histories: History[]
  signals: Signal[]
  state: Persisted
  actions: Action[]
  saveActions: (a: Action[]) => Promise<void>
  saving: boolean
  segment: Segment
  setSegment: (value: Segment) => void
  open: (d: Detail | null) => void
  explore: (segment?: Segment) => void
  inspect: (sig: Signal) => void
  lab: (id: Case, advanced?: boolean) => void
  labTab: 'Guided' | 'All scenarios'
  setLabTab: (t: 'Guided' | 'All scenarios') => void
  table: TableName
  setTable: (t: TableName) => void
  announce: (s: string) => void
  message: string
  run: () => void
  storage: string
  locked: boolean
}
export const HubContext = createContext<Hub | null>(null)
export const useHub = () => useContext(HubContext)!
export const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
export function download(filename: string, body: string, type = 'text/csv;charset=utf-8') {
  const file = new Blob([body], { type })
  const link = document.createElement('a')
  const url = URL.createObjectURL(file)
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 15000)
}
export function jsonFile(name: string, body: unknown) {
  download('synthetic-' + slug(name) + '.json', JSON.stringify(body, null, 2), 'application/json')
}
