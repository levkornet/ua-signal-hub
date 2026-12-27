// The one context every V3 screen reads. The provider lives in App3.tsx.
import type { Case, Knobs, Market, Mode, Product, Settings } from '@shared/schema'
import type { BriefModel, BusinessDecision, DecisionRecord, Lens, RecordState } from '@shared/v3'
import { createContext, useContext } from 'react'

export type SavePatch = Partial<Pick<DecisionRecord, 'nextStep' | 'due' | 'ownerRole' | 'note'>>
export interface V3 {
  /** Recomputed from settings on every change. Never cached across what-ifs. */
  model: BriefModel
  settings: Settings
  /** Changes only the role; market and product stay. Exception: Gaming with product Sports sets product Gaming, Sports with product Gaming sets product Sports. */
  setLens: (lens: Lens) => void
  setMarket: (market: 'All' | Market) => void
  setProduct: (product: 'All' | Product) => void
  /** Back to the whole-team view (All lens, all markets, all products). Does not touch saved decisions. */
  clearFilters: () => void
  setScenario: (mode: Mode) => void
  setClock: (clock: number) => void
  /** Change synthetic inputs for one scope and recompute. null removes that scope's what-if. */
  whatIf: (id: Case, knobs: Knobs | null, clock?: number) => void
  resetWhatIfs: () => void
  /** Local decision records, newest first. Browser-local; nobody is notified. */
  records: DecisionRecord[]
  recordFor: (decisionId: string) => DecisionRecord | undefined
  /** Create or update the local draft for a decision. One click with no patch saves the default. */
  save: (decision: BusinessDecision, patch?: SavePatch) => Promise<void>
  transition: (recordId: string, to: RecordState | 'reopen', note?: string) => Promise<void>
  /** Load one synthetic follow-up report, measure the matching record and attach the outcome. */
  loadFollowUp: (reportId: string) => Promise<void>
  followUps: string[]
  /** The decision shown in the detail panel, or null. */
  openId: string | null
  openDecision: (id: string | null) => void
  /** Resolves true when the text reached the clipboard, false when the browser refused. */
  copy: (text: string, what: string) => Promise<boolean>
  /** Polite live-region message, also shown as a short toast. */
  announce: (message: string) => void
  message: string
  /** Clear local records, what-ifs and filters after one confirmation. */
  resetAll: () => Promise<void>
  storage: 'browser' | 'tab' | 'memory'
  /** Optional guided replay. null when it is not running. It saves nothing and restores settings on exit. */
  tour: number | null
  setTour: (step: number | null) => void
  go: (path: string) => void
  path: string
}
export const V3Context = createContext<V3 | null>(null)
export const useV3 = () => {
  const value = useContext(V3Context)
  if (!value) throw new Error('useV3 outside provider')
  return value
}
