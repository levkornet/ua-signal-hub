import { useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { Router } from 'wouter'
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
/**
 * Hash routing that works over http, from file:// and inside sandboxed preview frames.
 * It always starts from the address's #/route, keeps the address in step when the browser allows,
 * follows the back button, and keeps working in memory when history or hash writes are refused.
 */
function safeHashLocation() {
  const listeners = new Set<() => void>()
  const read = () => {
    try {
      const h = window.location.hash.replace(/^#!?/, '').split('?')[0]
      return h ? (h.startsWith('/') ? h : '/' + h) : '/'
    } catch {
      return '/'
    }
  }
  let current = read()
  const emit = () => listeners.forEach((l) => l())
  const sync = () => {
    const next = read()
    if (next !== current) {
      current = next
      emit()
    }
  }
  try {
    window.addEventListener('hashchange', sync)
    window.addEventListener('popstate', sync)
  } catch {
    // Without events the in-memory route still works.
  }
  const navigate = (to: string, opts?: { replace?: boolean }) => {
    if (to === current) return
    current = to
    try {
      if (opts?.replace) history.replaceState(history.state, '', '#' + to)
      // Carry the entry state forward: the tab store keeps saved records there when origin storage is refused.
      else history.pushState(history.state, '', '#' + to)
    } catch {
      try {
        if (opts?.replace) location.replace('#' + to)
        else location.hash = to
      } catch {
        // Address writes refused (sandboxed frame): keep the route in memory only.
      }
    }
    emit()
  }
  const subscribe = (cb: () => void) => {
    listeners.add(cb)
    return () => {
      listeners.delete(cb)
    }
  }
  const snapshot = () => current
  return (): [string, typeof navigate] => [useSyncExternalStore(subscribe, snapshot), navigate]
}
const hook = safeHashLocation()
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
