import { TooltipProvider } from '@/components/ui/tooltip'
import { createRoot } from 'react-dom/client'
import { Router } from 'wouter'
import { memoryLocation } from 'wouter/memory-location'
import { useHashLocation } from 'wouter/use-hash-location'
import App from './App'
import './index.css'
import './panels.css'
import { openStore } from './state/storage'
import './workflows.css'
import './v2.css'

const root = createRoot(document.getElementById('root')!)
const hook =
  location.protocol === 'file:' || window.top !== window.self ? memoryLocation().hook : useHashLocation
openStore()
  .then((store) =>
    root.render(
      <Router hook={hook}>
        <TooltipProvider delayDuration={200}>
          <App store={store} />
        </TooltipProvider>
      </Router>,
    ),
  )
  .catch(() =>
    root.render(
      <main className="empty">
        <h1>Unable to prepare this simulation</h1>
        <p>Open the standalone build or retry in a new tab. No data was sent.</p>
        <button className="textlink" onClick={() => location.reload()}>
          Retry
        </button>
      </main>,
    ),
  )
