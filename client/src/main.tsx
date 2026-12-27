import { createRoot } from 'react-dom/client'
import { Router } from 'wouter'
import { memoryLocation } from 'wouter/memory-location'
import { useHashLocation } from 'wouter/use-hash-location'
import { App3 } from './v3/App3'
import { openStore3 } from './v3/store'
import { initial3 } from '@shared/v3'
// V3 styles only. The hosted V2 screens (Rule workbench) inject their own styles while mounted.
import './v3/v3.css'
import './v3/panel.css'
import './v3/explore.css'
import './v3/decisions.css'
import './v3/data.css'

const root = createRoot(document.getElementById('root')!)
const hook =
  location.protocol === 'file:' || window.top !== window.self ? memoryLocation().hook : useHashLocation
openStore3(initial3)
  .then((store) =>
    root.render(
      <Router hook={hook}>
        <App3 store={store} />
      </Router>,
    ),
  )
  .catch(() =>
    root.render(
      <main className="v3" style={{ padding: 32 }}>
        <h1>Unable to prepare this simulation</h1>
        <p>Open the standalone build or retry in a new tab. No data was sent.</p>
        <button className="u-btn u-btn-secondary" onClick={() => location.reload()}>
          Retry
        </button>
      </main>,
    ),
  )
