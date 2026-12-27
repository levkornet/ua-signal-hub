import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { readFile, mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
const capture = process.argv.includes('--capture')
const base = await preview({
  preview: { host: '127.0.0.1', port: 4173, strictPort: false },
  logLevel: 'error',
})
const url = base.resolvedUrls.local[0]
const offline = pathToFileURL(resolve('dist/public/index.html')).href
const browser = await chromium.launch({ channel: 'chromium', headless: true })
const errors = [],
  outside = [],
  checks = []
const storageKey = 'ua-signal-hub-demo-v1'
const file = storageKey + '.json'
const saved = JSON.parse(await readFile('fixtures/meeting.json', 'utf8'))
async function shot(p, name) {
  if (!capture) return
  await mkdir('proof', { recursive: true })
  await p.mouse.move(1, 1)
  await p.evaluate(() => document.fonts.ready)
  await p.screenshot({ path: 'proof/' + name + '.png' })
}
function pass(message) {
  checks.push(message)
  console.log('PASS  ' + message)
}
async function open(width = 1440, height = 900, local = false, noFrame = false) {
  const context = await browser.newContext({
    viewport: { width, height },
    reducedMotion: 'reduce',
    hasTouch: width < 760,
    isMobile: width < 760,
    offline: local,
  })
  const p = await context.newPage()
  p.setDefaultTimeout(6000)
  p.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text())
  })
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('request', (r) => {
    const u = r.url()
    if (local ? u !== offline : !u.startsWith(url)) outside.push([u.slice(0, 80), r.resourceType()])
  })
  if (noFrame)
    await p.addInitScript(() => {
      window.requestAnimationFrame = () => 1
    })
  await p.goto(local ? offline : url)
  await p.locator('h1').waitFor()
  await p.evaluate(() => document.fonts.ready)
  return p
}
const t = (p, name) => p.getByTestId(name)
const click = (p, name) => t(p, name).click()
const button = (p, name) => p.getByRole('button', { name, exact: true }).click()
const select = (p, name, value) => t(p, 'select-' + name).selectOption(value)
const labText = (p) => t(p, 'lab-result').innerText()
const nav = async (p, k) => {
  if (p.viewportSize().width < 768) await button(p, 'Open navigation')
  await click(p, 'nav-' + k)
  await p.locator('[role=dialog][data-mobile=true]').waitFor({ state: 'hidden' })
  await p.waitForSelector('main h1')
}
async function download(p, act) {
  const [d] = await Promise.all([p.waitForEvent('download'), act()])
  assert.equal(await d.failure(), null)
  return { name: d.suggestedFilename(), data: await readFile(await d.path(), 'utf8') }
}
async function menu(p, id, item) {
  await click(p, 'options-' + id)
  await click(p, 'menu-' + item)
  await p.locator('.inspector').waitFor()
}
async function closeInspector(p) {
  await button(p, 'Back to dashboard')
  await p.locator('.inspector').waitFor({ state: 'detached' })
}
async function close(p) {
  await p.keyboard.press('Escape')
  await t(p, 'detail-panel').waitFor({ state: 'detached' })
}
async function decision(p, status) {
  await click(p, 'review-A')
  await select(p, 'decision-state', status)
  await t(p, 'input-reason').fill('Synthetic check: ' + status)
  if (status === 'Resolved')
    await p.getByLabel('Learning or hypothetical outcome').fill('Periods matched; no claim about causality.')
  await click(p, 'save-review')
  assert.match(await t(p, 'detail-panel').innerText(), /Confirm /)
  await click(p, 'save-review')
  await p.getByText('Review recorded', { exact: true }).waitFor()
  await button(p, 'Done')
}
async function fits(p, name) {
  const measure = await p.evaluate(() => {
    const width = document.documentElement.clientWidth
    const els = [
      ...document.querySelectorAll(
        'main .tile,main .queue-button,main .decision-card,main h1,main .chart>svg,main .tile-head,main .nav-link,.topbar,.drawer,.drawer .field,.drawer svg,.drawer-foot button,main .case-picker,main .nav-brand,main button,main .picker,.topbar .picker,main .proof,main .lab-col-head,main .slider',
      ),
    ]
    const overflow = els
      .filter(
        (el) =>
          !el.closest('.table-wrap,.row-index,[aria-hidden=true]') && el.getBoundingClientRect().width > 0,
      )
      .filter((el) => {
        const r = el.getBoundingClientRect()
        return (
          r.left < -1 ||
          r.right > width + 1 ||
          (el.tagName !== 'svg' && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2)
        )
      })
      .map((el) => [
        el.className.baseVal || el.className,
        el.textContent.slice(0, 40),
        el.clientWidth,
        el.scrollWidth,
      ])
    const charts = [...document.querySelectorAll('.chart svg')].flatMap((s) =>
      [...s.querySelectorAll('text')]
        .filter((t) => {
          const r = t.getBoundingClientRect(),
            b = s.getBoundingClientRect()
          return r.right > b.right + 2 || r.left < b.left - 2 || r.top < b.top - 3 || r.bottom > b.bottom + 3
        })
        .map((t) => t.textContent),
    )
    return { width, full: document.documentElement.scrollWidth, overflow, charts }
  })
  assert.equal(measure.width, measure.full, name + ' document overflow ' + JSON.stringify(measure))
  assert.deepEqual(measure.overflow, [], name + ' control bounds')
  assert.deepEqual(measure.charts, [], name + ' chart text')
}
try {
  const p = await open()
  assert.equal(await p.locator('h1').innerText(), 'Daily brief')
  assert.match(await t(p, 'queue-All').innerText(), /8/)
  assert.match(await t(p, 'queue-Review').innerText(), /5/)
  assert.match(await t(p, 'queue-Integrity').innerText(), /2/)
  assert.match(await t(p, 'queue-Watch').innerText(), /1/)
  assert.equal(await p.locator('.decision-card').count(), 3)
  assert.equal((await p.locator('.chart .data-mark').count()) > 20, true)
  assert.equal(
    await p.evaluate(() =>
      [...document.fonts].some((f) => f.family.includes('Inter') && f.status === 'loaded'),
    ),
    true,
  )
  await fits(p, 'Today')
  await shot(p, '01-Daily-brief')
  await click(p, 'card-signal-A')
  await p.getByText('Evidence trend').waitFor()
  assert.match(await t(p, 'detail-panel').innerText(), /Priority 100/)
  assert.equal(await p.locator('.drawer .chart svg').count(), 2)
  await fits(p, 'Evidence')
  await shot(p, '02-Evidence-detail')
  await click(p, 'switch-comparison-previous-day')
  assert.match(await t(p, 'detail-panel').innerText(), /Descriptive comparison/)
  await click(p, 'switch-comparison-weekdays')
  await click(p, 'see-row-interest')
  const raw = saved.tables.ppc_daily.find((r) => r.scenario_id === 'A' && r.report_date === saved.report_day)
  assert.match(await p.locator('.raw-record').innerText(), new RegExp(raw.id))
  await p.locator('.row-index button').first().click()
  assert.match(await p.locator('.raw-record').innerText(), /App Store/)
  await click(p, 'tab-scoring')
  assert.match(await t(p, 'detail-panel').innerText(), /Evidence strength/)
  await close(p)
  // The dialog removes its portal before Radix restores focus on the next task.
  await p.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'card-signal-A')
  assert.equal(await p.evaluate(() => document.activeElement.getAttribute('data-testid')), 'card-signal-A')
  pass('T08: actual score, linked evidence ID, two aligned charts, comparison toggle and focus return')
  await click(p, 'run-day')
  assert.match(await p.getByRole('status').last().innerText(), /8 signals/)
  await click(p, 'card-signal-A')
  await click(p, 'assign-review')
  await click(p, 'save-review')
  assert.equal(await t(p, 'input-reason').evaluate((e) => e.validity.valueMissing), true)
  await select(p, 'owner-role', 'ASO')
  await t(p, 'input-reason').fill('Cross-check the fictional page definition.')
  await click(p, 'save-review')
  await click(p, 'go-to-board')
  assert.match(await t(p, 'review-A').innerText(), /ASO/)
  await p.waitForFunction(async (key) => {
    try {
      const handle = await (await navigator.storage.getDirectory()).getFileHandle(key)
      return JSON.parse(await (await handle.getFile()).text()).actions.some((a) => a.scenario_id === 'A')
    } catch {
      return false
    }
  }, file)
  await p.reload()
  await t(p, 'review-A').waitFor()
  await decision(p, 'Deferred')
  await decision(p, 'Resolved')
  await nav(p, 'today')
  await click(p, 'run-day')
  await click(p, 'run-day')
  await nav(p, 'actions')
  assert.equal(await t(p, 'review-A').count(), 1)
  assert.match(await t(p, 'review-A').innerText(), /Resolved/)
  await click(p, 'draft-R07')
  await button(p, 'Add experiment')
  await t(p, 'input-reason').fill('Test the overlap hypothesis using independent periods.')
  await click(p, 'save-review')
  await button(p, 'Done')
  await click(p, 'tab-experiments')
  assert.match(await p.locator('main').innerText(), /Difference in mature verified/)
  await click(p, 'tab-learning-log')
  assert.match(await p.locator('main').innerText(), /Periods matched/)
  await p.reload()
  const actionsFile = await download(p, () => button(p, 'Export CSV'))
  assert.match(actionsFile.data, /Cross-check the fictional page definition/)
  pass('T09: reason, role, confirmed transitions, experiment, local reload, action CSV, no duplicate')
  await nav(p, 'lab')
  await shot(p, '03-Scenario-Lab')
  const setRange = async (label, v) => {
    const input = p.getByRole('slider', { name: label, exact: true })
    await input.fill(String(v))
    await input.dispatchEvent('change')
  }
  await setRange('Search interest index', 110)
  assert.match(await labText(p), /Signal cleared/)
  await nav(p, 'today')
  assert.equal(await t(p, 'card-signal-A').count(), 0)
  assert.match(await t(p, 'queue-All').innerText(), /7/)
  await nav(p, 'lab')
  await click(p, 'restore-inputs')
  await p.getByRole('switch', { name: 'Stale PPC feed' }).click()
  assert.match(await labText(p), /R06 · Hold/)
  assert.match(await labText(p), /Suppressed: R01/)
  await click(p, 'restore-inputs')
  await select(p, 'policy', 'UNKNOWN')
  assert.match(await labText(p), /Policy review: UNKNOWN/)
  await click(p, 'preset-meeting')
  await click(p, 'case-B')
  await button(p, 'Set to 400')
  assert.match(await labText(p), /Signal cleared/)
  assert.match(await labText(p), /32%/)
  await click(p, 'case-C')
  await button(p, 'Set to 2,016')
  assert.match(await labText(p), /Signal cleared/)
  await click(p, 'variant-C2')
  assert.match(await labText(p), /R10/)
  assert.match(await labText(p), /20% to 10%/)
  await click(p, 'case-D')
  await button(p, 'Set to 80')
  assert.match(await labText(p), /R06 · Hold/)
  await click(p, 'case-E')
  assert.match(await labText(p), /N\/A/)
  await click(p, 'repair-mapping')
  assert.match(await labText(p), /€40/)
  assert.match(await labText(p), /Signal cleared/)
  await click(p, 'case-F')
  await button(p, 'Restore complete PPC row')
  assert.match(await labText(p), /Signal cleared/)
  await click(p, 'variant-F2')
  assert.match(await labText(p), /Android unknown/)
  assert.match(await labText(p), /Suppressed: R01/)
  await click(p, 'case-G')
  await p.getByRole('switch', { name: 'Mature cohort' }).click()
  assert.match(await labText(p), /R06 · Hold/)
  await click(p, 'case-H')
  assert.match(await labText(p), /R08/)
  await click(p, 'variant-H2')
  assert.match(await labText(p), /R06 · Hold/)
  assert.doesNotMatch(await labText(p), /\b84\b/)
  await button(p, 'View evidence')
  await click(p, 'assign-review')
  await t(p, 'input-reason').fill('Check the release window.')
  await click(p, 'save-review')
  await button(p, 'Done')
  await button(p, 'Advance to 14:00')
  assert.match(await labText(p), /Backfill received/)
  assert.match(await labText(p), /\b84\b/)
  await nav(p, 'data')
  const later = JSON.parse((await download(p, () => click(p, 'download-json'))).data)
  assert.equal(later.tables.signals.length, 1)
  assert.equal(later.tables.signals[0].status, 'SUPERSEDED')
  assert.equal(later.tables.actions.length, 1)
  assert.equal(later.tables.actions[0].signal_id, later.tables.signals[0].id)
  await nav(p, 'lab')
  await button(p, 'Return to 08:00')
  assert.doesNotMatch(await labText(p), /\b84\b/)
  await click(p, 'preset-baseline')
  await nav(p, 'today')
  assert.match(await t(p, 'queue-All').innerText(), /0/)
  await nav(p, 'lab')
  await button(p, 'Reset fixture')
  await button(p, 'Restore fixture')
  await nav(p, 'today')
  assert.match(await t(p, 'queue-All').innerText(), /8/)
  pass('T04–T06: A–H, I, C2, F2, H2 changes, no look-ahead, stable supersession, holds and reset')
  await select(p, 'market', 'Spain')
  await select(p, 'product', 'Sports')
  await select(p, 'role', 'ASO')
  assert.match(await t(p, 'queue-All').innerText(), /1/)
  await select(p, 'role', 'All')
  await p.reload()
  assert.match(await t(p, 'queue-All').innerText(), /2/)
  await select(p, 'replay-date', '2027-01-08')
  assert.match(await t(p, 'queue-All').innerText(), /0/)
  await select(p, 'replay-date', '2027-01-15')
  await nav(p, 'data')
  await select(p, 'data-table', 'ppc_daily')
  await menu(p, 'data-ppc_daily', 'export-csv')
  const csv = await download(p, () => button(p, 'Download CSV'))
  assert.equal(csv.data.split('\r\n').length, 3)
  assert.ok(csv.data.includes('synthetic') && csv.data.includes('Spain') && !csv.data.includes('Germany'))
  await closeInspector(p)
  const js = JSON.parse((await download(p, () => click(p, 'download-json'))).data)
  assert.equal(js.tables.ppc_daily.length, 112)
  assert.equal(js.tables.signals.length, 2)
  await click(p, 'reset-filters')
  const full = JSON.parse((await download(p, () => click(p, 'download-json'))).data)
  assert.equal(full.snapshot_id, saved.snapshot_id)
  assert.deepEqual(full.tables.event_calendar, saved.tables.event_calendar)
  assert.equal(
    full.tables.ppc_daily.find((x) => x.scenario_id === 'F' && x.report_date === saved.report_day)
      .impressions,
    null,
  )
  await nav(p, 'signals')
  await t(p, 'search-search-signals').fill('EVENT_A')
  assert.equal(await p.locator('tbody tr').count(), 1)
  await t(p, 'search-search-signals').fill('')
  await click(p, 'queue-Integrity')
  assert.equal(await p.locator('tbody tr').count(), 2)
  await nav(p, 'channels')
  for (const tab of ['Sports', 'Gaming', 'PPC', 'ASO']) {
    await click(p, 'tab-' + tab.toLowerCase())
    assert.ok(await p.locator('.chart .data-mark').count())
  }
  await click(p, 'switch-operating-system-android')
  assert.match(await p.locator('.context-slot').innerText(), /Android/)
  await nav(p, 'matrix')
  await select(p, 'scope-2', 'B')
  assert.match(await p.locator('main').innerText(), /Not directly comparable/)
  await click(p, 'matrix-A-PPC')
  assert.match(await t(p, 'detail-panel').innerText(), /Search interest/)
  await close(p)
  await nav(p, 'market')
  await click(p, 'event-A')
  assert.match(await t(p, 'detail-panel').innerText(), /Solstice Cup/)
  await button(p, 'Open linked observation')
  assert.match(await t(p, 'detail-panel').innerText(), /Observation index/)
  await close(p)
  await p.getByRole('checkbox', { name: 'Show estimates separately' }).uncheck()
  assert.equal(await t(p, 'tile-estimates').count(), 0)
  pass(
    'T07/T10: actual market/product/role/date filters, channels, OS, matrix, calendar, CSV and JSON with exact Node/browser IDs',
  )
  await nav(p, 'today')
  await menu(p, 'activity', 'source')
  assert.match(await p.locator('.inspector').innerText(), /Local synthetic adapter/)
  await closeInspector(p)
  await menu(p, 'activity', 'edit-visualization')
  await select(p, 'display', 'Line')
  assert.equal(await p.locator('polyline.data-mark').count(), 3)
  await button(p, 'Apply')
  await button(p, 'Undo layout or view edit')
  assert.ok((await p.locator('rect.data-mark').count()) > 20)
  await t(p, 'resize-activity').press('ArrowLeft')
  await t(p, 'resize-activity').press('ArrowDown')
  await t(p, 'resize-activity').press('Home')
  await fits(p, 'Desktop resize reset')
  await p.context().close()
  for (const [w, h] of [
    [1440, 900],
    [1024, 768],
    [760, 900],
    [375, 812],
    [320, 720],
  ]) {
    const view = await open(w, h)
    for (const k of ['today', 'signals', 'channels', 'matrix', 'market', 'actions', 'lab', 'data']) {
      await nav(view, k)
      await fits(view, w + ' ' + k)
      if (k === 'today') {
        await click(view, 'card-signal-A')
        await fits(view, w + ' evidence')
        await close(view)
      }
      if (k === 'lab') {
        await click(view, 'case-D')
        await fits(view, w + ' D')
        await click(view, 'preset-meeting')
      }
    }
    await view.context().close()
    pass('T11: ' + w + ' × ' + h + ' navigation, charts, buttons and drawer fit')
  }
  const blocked = await open(1440, 900, false, true)
  assert.ok((await blocked.locator('rect.data-mark').count()) > 20)
  await blocked.context().close()
  const off = await open(1440, 900, true)
  await click(off, 'card-signal-A')
  await click(off, 'assign-review')
  await t(off, 'input-reason').fill('Offline tab test.')
  await click(off, 'save-review')
  await button(off, 'Done')
  await off.reload()
  assert.match(await t(off, 'card-signal-A').innerText(), /Draft/)
  await off.context().close()
  pass('T01/T12: single HTML file offline, no animation-frame dependency, reloadable tab state')
  const damage = await open()
  await damage.evaluate(async (name) => {
    const root = await navigator.storage.getDirectory()
    const handle = await root.getFileHandle(name, { create: true })
    const w = await handle.createWritable()
    await w.write('{broken')
    await w.close()
  }, file)
  await damage.reload()
  await damage.getByText(/Saved data is invalid/).waitFor()
  await select(damage, 'market', 'UK')
  assert.equal(
    await damage.evaluate(
      async (name) =>
        (await (await (await navigator.storage.getDirectory()).getFileHandle(name)).getFile()).text(),
      file,
    ),
    '{broken',
  )
  await button(damage, 'Archive and start clean')
  await damage.getByText('Archive and start clean').waitFor({ state: 'detached' })
  assert.equal(
    await damage.evaluate(async () => {
      for await (const [name, h] of (await navigator.storage.getDirectory()).entries())
        if (name.includes('-recovery-')) return await (await h.getFile()).text()
    }),
    '{broken',
  )
  await damage.context().close()
  pass('T13: corrupt origin data stays untouched until explicit archive')
  assert.deepEqual(errors, [], 'Console or page errors')
  assert.deepEqual(outside, [], 'Unexpected network requests')
  pass('T12: no console warnings/errors, exceptions or outside network requests')
  console.log('All ' + checks.length + ' browser groups passed in Chromium ' + browser.version())
} finally {
  await browser.close()
  await base.close()
}
