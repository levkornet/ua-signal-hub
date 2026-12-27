// Browser-local persistence for V3 (no server, no cookies, nobody is notified).
// Ladder: origin-private file named from storageKey3, then this tab's history state, then memory.
// Embedded previews use memory and never request storage. V2's saved file and key are never touched.
// Writes go through one serialized queue. Before each write the file is re-read: if another tab changed it,
// the write is refused. A corrupt or unknown saved copy falls back to a blank state and is never
// overwritten silently: saving requires { recover: true }, which first keeps a recovery copy.
import type { Settings } from '@shared/schema'
import { decode3, sampleRecords, storageKey3, type Persisted3 } from '@shared/v3'

export interface SaveOptions {
  /** Replace a corrupt or unreadable saved copy. A recovery copy of the old file is kept first. */
  recover?: boolean
}
export interface Store3 {
  state: Persisted3
  corrupt: boolean
  kind: 'browser' | 'tab' | 'memory'
  /** True when the saved copy could not be read at all. Nothing is written until recover is used. */
  failed: boolean
  save: (next: Persisted3, options?: SaveOptions) => Promise<void>
  /** True when another tab has written a different copy since this tab last read or wrote it. */
  changedElsewhere: () => Promise<boolean>
}

type Driver = {
  kind: Store3['kind']
  read: () => Promise<string | null>
  write: (raw: string) => Promise<void>
  backup: (raw: string) => Promise<void>
}
const memoryDriver = (): Driver => ({
  kind: 'memory',
  read: async () => null,
  write: async () => {},
  backup: async () => {},
})
function embedded() {
  try {
    return window.self !== window.top
  } catch {
    return true
  }
}
async function openDriver(): Promise<Driver> {
  if (typeof window === 'undefined' || embedded()) return memoryDriver()
  try {
    const root = await navigator.storage.getDirectory()
    const file = storageKey3 + '.json'
    const put = async (name: string, value: string) => {
      const handle = await root.getFileHandle(name, { create: true })
      const stream = await handle.createWritable()
      try {
        await stream.write(value)
        await stream.close()
      } catch (e) {
        await stream.abort().catch(() => {})
        throw e
      }
    }
    return {
      kind: 'browser',
      read: async () => {
        try {
          return await (await (await root.getFileHandle(file)).getFile()).text()
        } catch (e) {
          if (e instanceof DOMException && e.name === 'NotFoundError') return null
          throw e
        }
      },
      write: (s) => put(file, s),
      backup: (s) => put(storageKey3 + '-recovery-' + Date.now() + '.json', s),
    }
  } catch {
    // A file: page can keep navigation state across reloads even when origin storage is unavailable.
    try {
      // Every history entry has its own state, so the latest values are re-applied whenever the entry changes.
      const kept: Record<string, string> = {}
      const apply = () => window.history.replaceState({ ...window.history.state, ...kept }, '')
      const set = (k: string, s: string) => {
        kept[k] = s
        apply()
      }
      window.history.replaceState(window.history.state, '')
      const carry = () => {
        try {
          if (Object.keys(kept).length) apply()
        } catch {
          // The route still works from memory.
        }
      }
      try {
        window.addEventListener('hashchange', carry)
        window.addEventListener('popstate', carry)
      } catch {
        // Without events the state still travels with in-app navigation.
      }
      return {
        kind: 'tab',
        read: async () => {
          const v = window.history.state?.[storageKey3]
          if (typeof v !== 'string') return null
          kept[storageKey3] = v
          return v
        },
        write: async (s) => set(storageKey3, s),
        backup: async (s) => set(storageKey3 + '-recovery-' + Date.now(), s),
      }
    } catch {
      return memoryDriver()
    }
  }
}

export async function openStore3(settings: Settings): Promise<Store3> {
  const driver = await openDriver()
  let raw: string | null = null
  let failed = false
  try {
    raw = await driver.read()
  } catch {
    failed = true
  }
  const decoded = decode3(raw, settings)
  const corrupt = decoded.corrupt
  // First open: seed the earlier-day examples in memory only. They are written with the first real save.
  if (raw === null && !failed) decoded.state.records = sampleRecords()
  let queue: Promise<void> = Promise.resolve()
  let version = 0
  let blocked = failed || corrupt
  return {
    state: decoded.state,
    corrupt,
    failed,
    kind: driver.kind,
    async changedElsewhere() {
      if (driver.kind === 'memory') return false
      try {
        return (await driver.read()) !== raw
      } catch {
        return true
      }
    },
    save(next, options = {}) {
      const body = JSON.stringify(next)
      const revision = ++version
      queue = queue
        .catch(() => {})
        .then(async () => {
          if (driver.kind === 'memory') return
          if (blocked && !options.recover)
            throw new Error(
              'The saved copy could not be read. Nothing was written; choose recover to replace it.',
            )
          // Coalesce: a later queued save carries newer state, so an older one is skipped.
          if (revision !== version && !options.recover) return
          let current: string | null
          try {
            current = await driver.read()
          } catch {
            if (!options.recover) throw new Error('The saved copy could not be read. Nothing was written.')
            current = null
          }
          if (current !== raw && !options.recover)
            throw new Error('Another tab changed this demo. Export your work and reopen before editing.')
          if (options.recover && current !== null && current !== body) await driver.backup(current)
          if (current !== body) await driver.write(body)
          raw = body
          blocked = false
        })
      return queue
    },
  }
}
