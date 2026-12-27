import { decode, storageKey } from '@shared/decisions'
import { rehearsal } from '@shared/rehearsal'
import { settingsSchema, type Persisted } from '@shared/schema'

type Driver = {
  kind: 'browser' | 'tab' | 'memory'
  read: () => Promise<string | null>
  write: (raw: string) => Promise<void>
  backup: (raw: string) => Promise<void>
}
async function openDriver(): Promise<Driver> {
  const memory: Driver = {
    kind: 'memory',
    read: async () => null,
    write: async () => {},
    backup: async () => {},
  }
  if (window.self !== window.top) return memory
  // Isolated browser-private storage, no database, cookies or server. Embedded previews never request storage.
  try {
    const root = await navigator.storage.getDirectory()
    const file = storageKey + '.json'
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
          return (await (await root.getFileHandle(file)).getFile()).text()
        } catch (e) {
          if (e instanceof DOMException && e.name === 'NotFoundError') return null
          throw e
        }
      },
      write: (s) => put(file, s),
      backup: (s) => put(storageKey + '-recovery-' + Date.now() + '.json', s),
    }
  } catch {
    // A file: page can retain navigation state on reload even when origin storage is unavailable.
    try {
      const read = async () => window.history.state?.[storageKey] ?? null
      const set = (k: string, s: string) =>
        window.history.replaceState({ ...window.history.state, [k]: s }, '')
      window.history.replaceState(window.history.state, '')
      return {
        kind: 'tab',
        read,
        write: async (s) => set(storageKey, s),
        backup: async (s) => set(storageKey + '-recovery-' + Date.now(), s),
      }
    } catch {
      return memory
    }
  }
}
export async function openStore() {
  const driver = await openDriver()
  let raw: string | null = null,
    failed = false
  try {
    raw = await driver.read()
  } catch {
    failed = true
  }
  let queue = Promise.resolve()
  let version = 0
  const key = storageKey + '-pending-settings'
  // A fast reload can arrive between two asynchronous file writes. Keep only
  // the latest validated controls in this tab while its origin write is pending.
  // Never restore a decision log from this checkpoint.
  function checkpoint(settings?: Persisted['settings']) {
    if (driver.kind !== 'browser') return
    try {
      const next = { ...window.history.state }
      if (settings) next[key] = settings
      else delete next[key]
      window.history.replaceState(next, '')
    } catch {
      /* Restricted hosts wait for the origin write. */
    }
  }
  const saved = decode(raw)
  let pendingSettings = false
  if (raw === null && !failed) saved.state.actions = rehearsal()
  if (driver.kind === 'browser' && !saved.corrupt && !failed) {
    try {
      const pending = settingsSchema.safeParse(window.history.state?.[key])
      if (
        pending.success &&
        (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming)?.type === 'reload'
      ) {
        saved.state.settings = pending.data
        pendingSettings = true
      }
    } catch {
      /* Retain the last successful file. */
    }
  }
  return {
    ...saved,
    pendingSettings,
    kind: driver.kind,
    failed,
    save(data: Persisted, recover = false, decision = false) {
      const next = JSON.stringify(data)
      const revision = ++version
      if (!failed && !recover) checkpoint(data.settings)
      queue = queue
        .catch(() => {})
        .then(async () => {
          if (driver.kind === 'memory') return
          if (failed) throw Error('Cannot read the saved copy. No updates were written.')
          if (revision !== version && !recover && !decision) return
          if (raw !== (await driver.read()))
            throw Error('Another tab changed this demo. Export your work and reopen before editing.')
          if (recover && raw !== null) await driver.backup(raw)
          if (raw !== next) await driver.write(next)
          raw = next
          if (revision === version) checkpoint()
        })
      return queue
    },
  }
}
export type Store = Awaited<ReturnType<typeof openStore>>
