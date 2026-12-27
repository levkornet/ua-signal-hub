// V3 provider, routes and old-route redirects.
import type { Case, Knobs, Market, Mode, Product, Settings } from '@shared/schema'
import {
  attachOutcome,
  buildBrief,
  followUpReports,
  initial3,
  measure,
  saveRecord,
  transition as transitionRecord,
  type BusinessDecision,
  type DecisionRecord,
  type Lens,
  type Persisted3,
  type RecordState,
} from '@shared/v3'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Redirect, Route, Switch, useLocation } from 'wouter'
import { Brief } from './Brief'
import { V3Context, type SavePatch, type V3 } from './ctx'
import { DataRules } from './DataRules'
import { DecisionPanel } from './DecisionPanel'
import { Decisions } from './Decisions'
import { Explore } from './Explore'
import { Shell } from './Shell'
import type { Store3 } from './store'
import { Tour3 } from './Tour3'
import { ConfirmDialog, Toast } from './ui'
import { Workbench } from './Workbench'

export function App3({ store }: { store: Store3 }) {
  const [path, navigate] = useLocation()
  const [settings, setSettings] = useState<Settings>(store.state.settings ?? initial3)
  const [records, setRecords] = useState<DecisionRecord[]>(store.state.records ?? [])
  const [followUps, setFollowUps] = useState<string[]>(store.state.followUps ?? [])
  const [openId, setOpenId] = useState<string | null>(null)
  const [message, setMessage] = useState(
    store.corrupt ? 'Saved local data could not be read, so it was reset.' : '',
  )
  const [toast, setToast] = useState(message)
  const [confirming, setConfirming] = useState<((ok: boolean) => void) | null>(null)
  const [tour, setTourState] = useState<number | null>(null)
  const tourSnap = useRef<{ settings: Settings; openId: string | null } | null>(null)

  const model = useMemo(() => buildBrief(settings), [settings])

  // Persist. During the guided replay nothing is written.
  const recoverNext = useRef(false)
  const lastSaveError = useRef('')
  const announceRef = useRef<(m: string) => void>(() => undefined)
  const latest = useRef<Persisted3>({ version: 3, settings, records, followUps })
  useEffect(() => {
    const snap = tourSnap.current
    const next: Persisted3 = { version: 3, settings: snap ? snap.settings : settings, records, followUps }
    latest.current = next
    const recover = recoverNext.current
    recoverNext.current = false
    store.save(next, recover ? { recover: true } : undefined).catch((e: unknown) => {
      const m = e instanceof Error && e.message ? e.message : 'Changes could not be saved in this browser.'
      if (m !== lastSaveError.current) announceRef.current(m)
      lastSaveError.current = m
    })
  }, [settings, records, followUps, store])

  const toastTimer = useRef<number | undefined>(undefined)
  const announce = useCallback((m: string) => {
    setMessage('')
    window.setTimeout(() => setMessage(m), 30)
    setToast(m)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 4000)
  }, [])
  useEffect(() => {
    if (!toast) return
    toastTimer.current = window.setTimeout(() => setToast(''), 4000)
    return () => window.clearTimeout(toastTimer.current)
    // only on first mount for the corrupt-store message
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  announceRef.current = announce

  const ctx = () => ({
    snapshotId: model.snapshotId,
    asOf: readIso(model.reportDate, settings.clock),
    lens: model.lens,
  })

  const safe = <T,>(fn: () => T): T | null => {
    try {
      return fn()
    } catch (e) {
      announce(e instanceof Error && e.message ? e.message : 'That change could not be saved.')
      return null
    }
  }

  const patchFilters = (f: Partial<Settings['filters']>) =>
    setSettings((s) => ({ ...s, filters: { ...s.filters, ...f } }))

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text)
      announce(what + ' copied. Nothing was sent.')
    } catch {
      try {
        const area = document.createElement('textarea')
        area.value = text
        area.setAttribute('readonly', '')
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        const ok = document.execCommand('copy')
        area.remove()
        if (!ok) throw Error('blocked')
        announce(what + ' copied. Nothing was sent.')
      } catch {
        announce('Clipboard is not available here. Select the preview text to copy it.')
      }
    }
  }

  const value: V3 = {
    model,
    settings,
    // The lens never changes the numbers on its own. Only an impossible lens/product pair is corrected.
    setLens: (role: Lens) =>
      patchFilters(
        role === 'Gaming' && settings.filters.product === 'Sports'
          ? { role, product: 'Gaming' }
          : role === 'Sports' && settings.filters.product === 'Gaming'
            ? { role, product: 'Sports' }
            : { role },
      ),
    setMarket: (market: 'All' | Market) => patchFilters({ market }),
    setProduct: (product: 'All' | Product) => patchFilters({ product }),
    clearFilters: () => {
      setSettings((s) => ({ ...s, filters: { ...s.filters, market: 'All', product: 'All', role: 'All' } }))
    },
    // Regression scenarios cover single cases in any market, so they open on the whole-team view.
    setScenario: (mode: Mode) =>
      setSettings((s) => ({
        ...s,
        mode,
        tweaks: {},
        filters:
          mode === 'brief' || mode === 'brief_baseline'
            ? s.filters
            : { ...s.filters, market: 'All', product: 'All', role: 'All' },
      })),
    setClock: (clock: number) => setSettings((s) => ({ ...s, clock })),
    whatIf: (id: Case, knobs: Knobs | null, clock?: number) =>
      setSettings((s) => {
        const tweaks = { ...s.tweaks }
        if (knobs) tweaks[id] = knobs
        else delete tweaks[id]
        return { ...s, tweaks, clock: clock ?? s.clock }
      }),
    resetWhatIfs: () => setSettings((s) => ({ ...s, tweaks: {}, clock: initial3.clock })),
    records,
    recordFor: (id: string) => records.find((r) => r.id === id),
    save: async (decision: BusinessDecision, patch: SavePatch = {}) => {
      if (tour !== null) return announce('The guided replay saves nothing.')
      const existed = records.some((r) => r.id === decision.id)
      const next = safe(() =>
        saveRecord(records, decision, patch, { ...ctx(), asOf: decision.asOf || ctx().asOf }),
      )
      if (!next) return
      setRecords(next)
      announce(
        existed
          ? 'Local decision updated. Nobody was notified.'
          : 'Decision saved in this browser. Nobody was notified.',
      )
    },
    transition: async (recordId: string, to: RecordState | 'reopen', note?: string) => {
      if (tour !== null) return announce('The guided replay saves nothing.')
      const next = safe(() => transitionRecord(records, recordId, to, ctx(), note))
      if (!next) return
      setRecords(next)
      announce(to === 'reopen' ? 'Decision reopened.' : 'Decision marked ' + to + '.')
    },
    loadFollowUp: async (reportId: string) => {
      const report = followUpReports().find((r) => r.id === reportId)
      if (!report) return announce('That follow-up report is not available.')
      const target = records.find((r) => r.scopeId === report.scopeId && r.reportDate === report.follows)
      if (!target) return announce('Save the matching decision first, then load its follow-up.')
      try {
        const outcome = measure(target, report)
        setRecords(attachOutcome(records, target.id, outcome, ctx()))
        setFollowUps((f) => (f.includes(reportId) ? f : [...f, reportId]))
        announce('Follow-up measured: ' + outcome.verdict + '.')
      } catch (e) {
        announce(e instanceof Error && e.message ? e.message : 'This follow-up could not be measured yet.')
      }
    },
    followUps,
    openId,
    openDecision: setOpenId,
    copy,
    announce,
    message,
    resetAll: async () => {
      const ok = await new Promise<boolean>((resolve) => setConfirming(() => resolve))
      setConfirming(null)
      if (!ok) return
      recoverNext.current = true
      lastSaveError.current = ''
      setRecords([])
      setFollowUps([])
      setOpenId(null)
      setSettings(initial3)
      announce('Local data cleared.')
    },
    storage: store.kind,
    tour,
    setTour: (step: number | null) => {
      if (step !== null && tour === null) tourSnap.current = { settings, openId }
      if (step === null && tourSnap.current) {
        const snap = tourSnap.current
        tourSnap.current = null
        setSettings(snap.settings)
        setOpenId(snap.openId)
      }
      setTourState(step)
    },
    go: (to: string) => navigate(to),
    path,
  }

  // Title follows the destination.
  useEffect(() => {
    const name = path.startsWith('/explore')
      ? 'Explore'
      : path.startsWith('/decisions')
        ? 'Decisions'
        : path.startsWith('/data')
          ? 'Data & rules'
          : path.startsWith('/v2')
            ? 'Rule workbench'
            : 'Morning brief'
    document.title = name + ' | UA Signal Hub'
  }, [path])

  return (
    <V3Context.Provider value={value}>
      <Switch>
        <Route path="/v2" nest>
          <Workbench />
        </Route>
        <Route>
          <Shell>
            <Switch>
              <Route path="/" component={Brief} />
              <Route path="/explore" component={Explore} />
              <Route path="/decisions" component={Decisions} />
              <Route path="/data">
                <DataRules />
              </Route>
              <Route path="/data/:tab">{(p) => <DataRules tab={p.tab} />}</Route>
              <Route path="/today">
                <Redirect to="/" replace />
              </Route>
              <Route path="/signals">
                <Redirect to="/explore" replace />
              </Route>
              <Route path="/market">
                <Redirect to="/explore" replace />
              </Route>
              <Route path="/channels">
                <Redirect to="/explore" replace />
              </Route>
              <Route path="/matrix">
                <Redirect to="/explore" replace />
              </Route>
              <Route path="/actions">
                <Redirect to="/decisions" replace />
              </Route>
              <Route path="/lab">
                <Redirect to="/data/scenarios" replace />
              </Route>
              <Route>
                <Redirect to="/" replace />
              </Route>
            </Switch>
            {tour !== null ? <Tour3 /> : null}
          </Shell>
        </Route>
      </Switch>
      <DecisionPanel />
      <div className="u-sr" role="status" aria-live="polite">
        {message}
      </div>
      <ConfirmDialog
        open={confirming !== null}
        title="Reset everything?"
        body="This clears saved decisions and what-ifs in this browser."
        confirmLabel="Reset everything"
        confirmTestid="reset-confirm"
        cancelTestid="reset-cancel"
        onResult={(ok) => confirming?.(ok)}
      />
      <Toast message={toast} />
    </V3Context.Provider>
  )
}

function readIso(day: string, clock: number) {
  const d = new Date(day + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10) + 'T' + String(clock).padStart(2, '0') + ':00:00.000Z'
}
