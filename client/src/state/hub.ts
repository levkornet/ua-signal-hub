import { type Signal } from '@shared/engine'
import type { Metric } from '@shared/metrics'
import {
  type Action,
  type Case,
  type Feed,
  type Filters,
  type History,
  type Persisted,
  type Queue,
  type Settings,
  type Snapshot,
  type Status,
} from '@shared/schema'
import type { Row, TableName } from '@shared/tables'
import { createContext, useContext } from 'react'
export type View = 'today' | 'signals' | 'channels' | 'matrix' | 'market' | 'actions' | 'lab' | 'data'
export type Detail =
  | { type: 'signal'; signal: Signal; tab?: 'Overview' | 'Raw evidence' | 'Scoring' | 'History' }
  | { type: 'review'; signal?: Signal; action?: Action; status?: Status; experiment?: boolean }
  | { type: 'fact'; history: History; feed: Feed; date: string; metric?: Metric }
  | { type: 'raw'; row: Row; label: string }
  | { type: 'guide' }
  | { type: 'reset' }
export type Segment = 'All' | Queue
export type Hub = {
  view: View
  go: (v: View) => void
  cfg: Settings
  filters: Filters
  setFilters: (patch: Partial<Filters>) => void
  change: (patch: Partial<Settings>) => void
  reset: () => void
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
  lab: (id: Case) => void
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
