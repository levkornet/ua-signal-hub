import { mkdirSync, writeFileSync } from 'node:fs'
import { calculateSignals } from '../shared/engine'
import { getSnapshot } from '../shared/fixtures'
import { rehearsal } from '../shared/rehearsal'
import { initial, legacyCases, type Settings } from '../shared/schema'
import { exportSnapshot } from '../shared/tables'
mkdirSync('fixtures', { recursive: true })
const defaultSnap = getSnapshot(initial)
writeFileSync(
  'fixtures/meeting.json',
  JSON.stringify(exportSnapshot(defaultSnap, initial.filters, rehearsal())),
)
const manifest = []
for (const mode of [...legacyCases, 'baseline'] as const) {
  for (const clock of mode === 'H2' ? [8, 14] : [8]) {
    const cfg: Settings = { ...initial, mode, clock }
    const snapshot = getSnapshot(cfg)
    const { signals } = exportSnapshot(snapshot, cfg.filters, []).tables
    if (['C2', 'F2', 'H2'].includes(mode))
      writeFileSync(
        'fixtures/' + mode + '-' + clock + '.json',
        JSON.stringify(exportSnapshot(snapshot, cfg.filters, [])),
      )
    manifest.push({ mode, clock, snapshot_id: snapshot.id, signals })
  }
}
writeFileSync('fixtures/replays.json', JSON.stringify(manifest, null, 2))
console.log(
  'Synthetic JSON: ' +
    defaultSnap.id +
    ' · ' +
    calculateSignals(defaultSnap).length +
    ' open signals · ' +
    manifest.length +
    ' replays',
)
