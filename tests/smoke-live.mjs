// node tests/smoke-live.mjs [public URL]. The target must already be running.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'

const target = new URL(process.argv[2] || 'http://127.0.0.1:5106/')
target.hash = ''
assert.ok(
  /^https?:$/.test(target.protocol) && !target.username && !target.password,
  'Use a public HTTP(S) URL without credentials',
)
const url = target.href
const folder = '/tmp/live-smoke'
const lead = 'Check the app funnel before changing spend'
const id = (page, key) => page.getByTestId(key)
const click = (page, key) => id(page, key).click()
const visible = async (locator) => {
  await locator.waitFor({ state: 'visible' })
  return (await locator.innerText()).trim()
}
const read = (page, key) => visible(id(page, key))
const heading = async (page, name) => assert.equal(await visible(page.locator('h1')), name)
let total = 0,
  passed = 0

async function run(browser, width, height) {
  const size = width + 'x' + height
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: width < 768,
    hasTouch: width < 768,
    reducedMotion: 'reduce',
  })
  context.setDefaultTimeout(6000)
  context.setDefaultNavigationTimeout(30000)
  const faults = [],
    shots = new Set()
  context.on('console', (msg) => {
    if (msg.type() === 'error') faults.push('Console: ' + msg.text())
  })
  context.on('weberror', (err) => faults.push('Page: ' + err.error().message))
  context.on('requestfailed', (r) => faults.push('Failed: ' + r.url() + ' ' + r.failure()?.errorText))
  context.on('request', (r) => {
    if (new URL(r.url()).origin !== target.origin) faults.push('Off-origin: ' + r.url())
  })
  context.on('page', (page) =>
    page.on('websocket', (socket) => {
      const ws = new URL(socket.url())
      ws.protocol = ws.protocol === 'wss:' ? 'https:' : 'http:'
      if (ws.origin !== target.origin) faults.push('Off-origin socket: ' + socket.url())
    }),
  )
  const p = await context.newPage()
  async function layout(page, stage) {
    const sizes = await page.evaluate(async () => {
      await document.fonts.ready
      return [
        document.documentElement.clientWidth,
        document.documentElement.scrollWidth,
        document.body.scrollWidth,
      ]
    })
    if (sizes[1] > sizes[0] || sizes[2] > sizes[0] || sizes[0] > width)
      faults.push(stage + ' horizontal overflow: viewport/root/body ' + sizes.join('/'))
  }
  async function check(label, fn) {
    total++
    try {
      await fn()
      console.log('PASS ' + size + ' ' + label)
      passed++
    } catch (error) {
      const seen = await p
        .locator('body')
        .innerText({ timeout: 1000 })
        .catch(() => '(no body)')
      console.error(
        'FAIL ' +
          size +
          ' ' +
          label +
          ': ' +
          error.message +
          ' at ' +
          p.url() +
          '; text seen: ' +
          JSON.stringify(seen),
      )
    }
  }
  async function shot(name) {
    await layout(p, name)
    await p.screenshot({
      path: folder + '/' + size + '-' + name + '.png',
      animations: 'disabled',
      caret: 'hide',
    })
    shots.add(name)
  }
  const saved = async () => {
    await heading(p, 'Decisions')
    const rows = id(p, 'record-row').filter({ has: p.getByText(lead, { exact: true }) })
    assert.equal(
      await rows.count(),
      1,
      'Saved record count: ' +
        (await rows.count()) +
        '; titles: ' +
        JSON.stringify(await p.locator('.dc-row-title').allInnerTexts()),
    )
    await rows.waitFor()
    const toggle = rows.locator('button[aria-expanded=false]')
    if (await toggle.count()) await toggle.click()
    return rows
  }
  const verdict = async (row) => {
    const outcome = id(row, 'outcome-verdict')
    assert.match(await visible(outcome), /\bImproved\b/)
    const cells = outcome.locator('tbody tr').first().locator('td')
    assert.deepEqual(await cells.allInnerTexts(), ['€60', '€46'])
  }
  try {
    await check('Load', async () => {
      assert.deepEqual(await context.cookies(), [])
      const response = await p.goto(url)
      const status = response?.status()
      const badge = await id(p, 'synthetic-badge')
        .innerText()
        .catch(() => '(missing)')
      const actual = {
        status,
        url: p.url(),
        robots: await p
          .locator('meta[name=robots]')
          .evaluateAll((nodes) => nodes.map((n) => n.content).join(',')),
        title: await p.title(),
        badge,
      }
      const final = new URL(actual.url)
      assert.ok(
        status === 200 &&
          final.origin === target.origin &&
          !/sign[-_ ]?in|log[-_ ]?in|\/auth(?:\/|$)/i.test(final.pathname + final.hash) &&
          /\bnoindex\b/i.test(actual.robots) &&
          actual.title.endsWith('| UA Signal Hub V3') &&
          badge === 'V3 · Fictional data' &&
          (await id(p, 'synthetic-badge').isVisible()),
        JSON.stringify(actual),
      )
      await layout(p, 'load')
    })
    await check('Brief', async () => {
      await heading(p, 'Morning brief')
      assert.equal(await p.locator('[data-testid=kpi-value]:visible').count(), 3)
      for (const key of ['kpi-cpa', 'kpi-acquisitions', 'kpi-spend']) await read(p, key)
      assert.equal(await read(p, 'decision-title'), lead)
      assert.equal(await read(id(p, 'kpi-cpa'), 'kpi-value'), '€60')
      assert.match(await read(p, 'kpi-cpa'), /Target\s+€45/)
      await shot('brief')
    })
    await check('Decision panel', async () => {
      await click(p, 'open-decision')
      const panel = id(p, 'decision-panel')
      await panel.waitFor()
      assert.ok(
        (await id(panel, 'panel-evidence').locator('[data-testid=evidence-source]:visible').count()) >= 2,
        'Expected visible evidence rows: ' + (await read(panel, 'panel-evidence')),
      )
      const impact = async (amount) =>
        assert.match(await read(panel, 'panel-impact'), new RegExp('€' + amount + '\\b'))
      await impact(60)
      await shot('panel')
      for (const [key, label, amount] of [
        ['spend', 'Spend back at €4,000', 50],
        ['downloads', 'Restore iOS downloads to 400', 60],
      ]) {
        const control = 'whatif-ES1-' + key
        assert.equal(await read(panel, control), label)
        await click(panel, control)
        await id(panel, 'whatif-banner').waitFor()
        await impact(amount)
        await layout(p, label)
        await click(panel, 'whatif-reset')
        await id(panel, 'whatif-banner').waitFor({ state: 'hidden' })
        await impact(60)
      }
    })
    await check('Local save', async () => {
      assert.equal(await read(p, 'save-decision'), 'Save local decision')
      await click(p, 'save-decision')
      assert.match(await read(p, 'toast'), /Decision saved in this (browser|tab)/i)
      await click(p, 'panel-close')
      await id(p, 'decision-panel').waitFor({ state: 'hidden' })
      await layout(p, 'after save')
    })
    await check('Explore', async () => {
      await click(p, 'nav-explore')
      await heading(p, 'Explore')
      const tiles = id(p, 'scope-tile')
      assert.equal(await tiles.count(), 3)
      for (const tile of await tiles.all()) assert.match(await visible(tile), /Spain\s*·\s*Sports/)
      await shot('explore')
      const search = id(p, 'explore-search')
      await search.fill('Web')
      assert.equal(await tiles.count(), 1)
      const web = await visible(tiles)
      assert.match(web, /Web path/)
      assert.match(web, /Cost \/ acquisition\s*N\/A/)
      assert.match(web, /Verified and matched counts differ: 100 vs 72, mapping failed/i)
      await layout(p, 'filtered Explore')
      await search.clear()
      assert.equal(await tiles.count(), 3)
    })
    await check('Decisions', async () => {
      await click(p, 'nav-decisions')
      const row = await saved()
      await row.getByRole('button', { name: /^Mark as open$/i }).click()
      await click(row, 'load-followup')
      await verdict(row)
      await id(row, 'outcome-verdict').evaluate((el) => el.scrollIntoView({ block: 'start' }))
      await shot('decisions')
    })
    await check('Reload persistence', async () => {
      const storage = await p.evaluate(async () => {
        try {
          await navigator.storage.getDirectory()
          return 'ok'
        } catch (e) {
          return e.name
        }
      })
      console.log(
        size +
          ' navigator.storage.getDirectory(): ' +
          storage +
          '; ' +
          (storage === 'ok' ? 'origin-private storage' : 'tab fallback'),
      )
      const reload = async () => {
        await p.reload()
        await verdict(await saved())
        await layout(p, 'reloaded Decisions')
      }
      await reload()
      await click(p, 'nav-brief')
      await heading(p, 'Morning brief')
      await click(p, 'nav-explore')
      await heading(p, 'Explore')
      await click(p, 'nav-decisions')
      await heading(p, 'Decisions')
      await reload()
    })
    await check('Deep links', async () => {
      const failures = []
      for (const [route, title] of [
        ['explore', 'Explore'],
        ['decisions', 'Decisions'],
        ['data', 'Data & rules'],
        ['data/scenarios', 'Data & rules'],
        ['today', 'Morning brief'],
        ['smoke-unknown', 'Morning brief'],
      ]) {
        const tab = await context.newPage()
        try {
          const response = await tab.goto(url + '#/' + route)
          assert.equal(response?.status(), 200)
          await heading(tab, title)
          if (route === 'data/scenarios') await id(tab, 'scenario-select').waitFor()
          if (route === 'data') await id(tab, 'source-status').waitFor()
          await layout(tab, route)
        } catch (err) {
          failures.push(
            tab.url() +
              ': ' +
              err.message +
              '; text seen: ' +
              (await tab
                .locator('body')
                .innerText({ timeout: 1000 })
                .catch(() => '(no body)')),
          )
        } finally {
          await tab.close()
        }
      }
      assert.ok(!failures.length, failures.join('\n'))
    })
    await check('Data & rules', async () => {
      const scenarios = async () => {
        await click(p, 'nav-data')
        await heading(p, 'Data & rules')
        await click(p, 'dr-tab-scenarios')
        await id(p, 'scenario-select').waitFor()
        await layout(p, 'Scenarios')
      }
      await scenarios()
      await id(p, 'scenario-select').selectOption('brief_baseline')
      await click(p, 'nav-brief')
      await id(p, 'empty-brief').waitFor()
      assert.equal(await p.locator('[data-testid=top-decision],[data-testid=decision-row]').count(), 0)
      await layout(p, 'quiet day')
      await scenarios()
      await id(p, 'scenario-select').selectOption('H2')
      for (const hour of ['8', '14']) {
        if (hour === '14') await scenarios()
        await id(p, 'clock-select').selectOption(hour)
        await click(p, 'nav-brief')
        const brief = await read(p, 'brief-main')
        assert.equal(await read(id(p, 'kpi-cpa'), 'kpi-value'), hour === '8' ? 'N/A' : '€47.62')
        if (hour === '8') assert.match(brief, /Measurement hold/i)
        else assert.doesNotMatch(brief, /Measurement hold/i)
        await layout(p, 'H2 ' + hour)
      }
    })
    await check('Hygiene', async () => {
      await layout(p, 'final')
      assert.ok(!faults.length, JSON.stringify(faults))
    })
    await check('Screenshots', async () =>
      assert.deepEqual([...shots], ['brief', 'panel', 'explore', 'decisions']),
    )
  } finally {
    await context.close()
  }
}
await mkdir(folder, { recursive: true })
const browser = await chromium.launch({ channel: 'chromium', headless: true })
try {
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ])
    await run(browser, width, height)
} finally {
  await browser.close()
}
if (passed !== total) process.exitCode = 1
console.log(passed + '/' + total + ' passed at ' + url)
