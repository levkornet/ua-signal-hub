// Rule workbench: the complete earlier interface, hosted under /v2/* with its own saved data.
// Its styles are injected only while it is mounted, so they never reach the V3 screens.
import App from '@/App'
import { TooltipProvider } from '@/components/ui/tooltip'
import { openStore, type Store } from '@/state/storage'
import { ArrowLeft } from 'lucide-react'
import { useEffect, useLayoutEffect, useState } from 'react'
import { Router, useRouter } from 'wouter'
import indexCss from '../index.css?inline'
import panelsCss from '../panels.css?inline'
import v2Css from '../v2.css?inline'
import workflowsCss from '../workflows.css?inline'
import { useV3 } from './ctx'
import './data.css'

// One store per page load: the V2 saved-data file and its format stay exactly as before.
let opening: Promise<Store> | null = null
const storeOnce = () => (opening ??= openStore())

const V2_STYLE_ID = 'v2-workbench-styles'
function useV2Styles() {
  useLayoutEffect(() => {
    const style = document.createElement('style')
    style.id = V2_STYLE_ID
    style.textContent = [indexCss, panelsCss, workflowsCss, v2Css].join('\n')
    document.head.appendChild(style)
    const title = document.title
    const bodyClass = document.body.className
    const htmlClass = document.documentElement.className
    const htmlStyle = document.documentElement.getAttribute('style')
    const bodyStyle = document.body.getAttribute('style')
    document.body.classList.add('v2-hosted')
    return () => {
      style.remove()
      // Undo the earlier interface's document-level changes.
      document.title = title
      document.body.className = bodyClass
      document.documentElement.className = htmlClass
      if (htmlStyle === null) document.documentElement.removeAttribute('style')
      else document.documentElement.setAttribute('style', htmlStyle)
      if (bodyStyle === null) document.body.removeAttribute('style')
      else document.body.setAttribute('style', bodyStyle)
      document.querySelectorAll('.notice-holder, [data-radix-popper-content-wrapper]').forEach((n) => {
        if (!n.closest('#root')) n.remove()
      })
    }
  }, [])
}

export function Workbench() {
  const { go } = useV3()
  const router = useRouter()
  const [store, setStore] = useState<Store | null>(null)
  const [failed, setFailed] = useState(false)
  useV2Styles()
  useEffect(() => {
    let live = true
    storeOnce()
      .then((s) => live && setStore(s))
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [])
  // If the parent route already nests under /v2, do not add the base twice.
  const nested = router.base.endsWith('/v2')
  const body = failed ? (
    <main className="empty">
      <h1>Unable to open the rule workbench</h1>
      <p>Its saved data could not be read. Nothing was changed. Go back to the brief and retry.</p>
    </main>
  ) : store ? (
    <TooltipProvider delayDuration={200}>
      <App store={store} />
    </TooltipProvider>
  ) : (
    <p className="dr-wb-loading" role="status">
      Opening the rule workbench
    </p>
  )
  return (
    <div className="dr-wb">
      {/* The V2 app comes first in the DOM, so its skip link is the first stop in tab order.
          The bar is placed visually at the top by CSS (docked over the V2 sidebar on wider screens). */}
      <div className="dr-wb-app">{nested ? body : <Router base="/v2">{body}</Router>}</div>
      <div className="dr-wb-bar" data-testid="workbench-bar" role="region" aria-label="Rule workbench">
        <span className="dr-wb-title">
          <b>Rule workbench</b> (earlier interface)
          <span className="dr-wb-note">Synthetic data. Separate saved reviews from the brief.</span>
        </span>
        <button
          type="button"
          className="dr-wb-back"
          data-testid="workbench-back"
          aria-label="Back to Brief"
          onClick={() => go('/')}
        >
          <ArrowLeft size={16} aria-hidden="true" />
          <span className="dr-wb-back-text">Back to Brief</span>
        </button>
      </div>
    </div>
  )
}
