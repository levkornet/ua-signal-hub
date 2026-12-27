// Run after a production build. DIST overrides dist/public for isolated checks.
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runProduction, sizes, dist, countWords, enforceBudget } from './density.mjs'

const capture = process.argv.includes('--capture')
const offline = pathToFileURL(resolve(dist, 'index.html')).href
const id = (p, key) => p.getByTestId(key)
const click = (p, key) => id(p, key).click()
const flat = async (l) => (await l.innerText()).replace(/\s+/g, ' ').trim()
const text = (p, key) => flat(id(p, key))
const select = (p, key, value) => id(p, key).selectOption(value)
const btn = (p, name) => p.getByRole('button', { name })
const panel = (p) => id(p, 'decision-panel')
const top = (p) => id(p, 'top-decision')
const kpis = ['kpi-cpa', 'kpi-acquisitions', 'kpi-spend']
const values = (p) => Promise.all(kpis.map((key) => text(id(p, key), 'kpi-value')))
const ready = async (p) => {
  await id(p, 'brief-main').waitFor()
  await p.evaluate(() => document.fonts.ready)
}
// Origin-private writes are asynchronous. Don't race an in-flight write with a reload.
async function waitForSave(p, key) {
  await p.waitForFunction(async (key) => {
    try {
      const root = await navigator.storage.getDirectory()
      const handle = await root.getFileHandle('ua-signal-hub-v3.json')
      const state = JSON.parse(await (await handle.getFile()).text())
      if (key === 'lens') return state.settings.filters.role === 'ASO'
      if (key === 'draft') return state.records.some((r) => r.origin === 'local' && r.scopeId === 'ES1')
      if (key === 'reset') return !state.records.length && state.settings.filters.role === 'Sports'
      return state.records.some((r) => r.scopeId === 'ES1' && r.outcome?.verdict === 'improved')
    } catch {
      return false
    }
  }, key)
}
const open = async (p, trigger = id(p, 'open-decision')) => {
  await trigger.click()
  await panel(p).waitFor()
}
const close = async (p) => {
  await click(p, 'panel-close')
  await panel(p).waitFor({ state: 'hidden' })
}
const records = (p) => p.locator('[data-testid=record-row][data-record-id="BD:ES1:2027-01-15"]')
async function shot(p, name) {
  if (!capture) return
  await mkdir('proof/v3', { recursive: true })
  await p.mouse.move(1, 1)
  await p.evaluate(() => document.fonts.ready)
  if (await id(p, 'toast').isVisible()) await id(p, 'toast').waitFor({ state: 'hidden', timeout: 9000 })
  await p.screenshot({ path: 'proof/v3/' + name + '.png', animations: 'disabled', caret: 'hide' })
}
async function download(p, key) {
  const [d] = await Promise.all([p.waitForEvent('download'), click(p, key)])
  assert.equal(await d.failure(), null)
  const data = await readFile(await d.path(), 'utf8')
  assert.ok(data.trim().length > 0, 'Empty ' + key)
  return { data, name: d.suggestedFilename() }
}
async function fits(p, checkCards = false) {
  const issues = await p.evaluate((checkCards) => {
    const issues = new Set(),
      width = document.documentElement.clientWidth
    const describe = (el) => el.dataset?.testid || el.tagName + ':' + el.textContent.trim().slice(0, 35)
    const visible = (el) =>
      el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
      el.getBoundingClientRect().width > 1
    const overflow = (el) => {
      const r = el.getBoundingClientRect()
      if (r.left < -1 || r.right > width + 1 || (el.clientWidth && el.scrollWidth > el.clientWidth + 1))
        issues.add('Horizontal overflow ' + describe(el) + ' ' + el.scrollWidth + '/' + el.clientWidth)
    }
    for (const el of document.querySelectorAll(
      'html,body,main,[data-testid=brief-main],[data-testid=scope-tile],[data-testid=signal-row]',
    ))
      if (visible(el)) overflow(el)
    if (!checkCards) return [...issues]
    const cards =
      '[data-testid=kpi-cpa],[data-testid=kpi-acquisitions],[data-testid=kpi-spend],[data-testid=top-decision],[data-testid=decision-row]'
    const fragments = []
    const iterator = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (iterator.nextNode()) {
      const node = iterator.currentNode,
        el = node.parentElement
      if (!node.data.trim() || el.closest('script,style,title,desc,option,.u-sr,.sr-only') || !visible(el))
        continue
      const size = parseFloat(getComputedStyle(el).fontSize)
      if (size < 12) issues.add('Small type ' + size + 'px ' + describe(el))
      const card = el.closest(cards)
      if (!card) continue
      overflow(card)
      overflow(el)
      const button = el.closest('button,a,[role=button]')
      const range = document.createRange()
      range.setStart(node, node.data.search(/\S/))
      range.setEnd(node, node.data.trimEnd().length)
      for (const r of range.getClientRects()) {
        if (!r.width || !r.height) continue
        for (const container of [card, button].filter(Boolean)) {
          const b = container.getBoundingClientRect()
          if (r.left < b.left - 1 || r.right > b.right + 1 || r.top < b.top - 2 || r.bottom > b.bottom + 2)
            issues.add('Text outside ' + describe(container) + ': ' + describe(el))
        }
        for (const f of fragments)
          if (
            Math.min(r.right, f.r.right) - Math.max(r.left, f.r.left) > 1 &&
            Math.min(r.bottom, f.r.bottom) - Math.max(r.top, f.r.top) > 2
          )
            issues.add('Text clash ' + describe(el) + ' / ' + describe(f.el))
        fragments.push({ r, el })
      }
    }
    return [...issues]
  }, checkCards)
  assert.deepEqual(issues, [], p.viewportSize().width + 'px layout')
}
async function aboveFold(p, locator, key) {
  await locator.waitFor()
  const rect = await locator.boundingBox(),
    { width, height } = p.viewportSize()
  assert.ok(
    rect &&
      rect.y >= 0 &&
      rect.y + rect.height <= height + 0.5 &&
      rect.x >= 0 &&
      rect.x + rect.width <= width + 0.5,
    key + ' outside ' + width + 'x' + height + ': ' + JSON.stringify(rect),
  )
}

const groups = []
function group(name, run, options = {}) {
  groups.push({ name, run, ...options })
}
group('Entry point', async (p) => {
  assert.match(await p.title(), /UA Signal Hub/i)
  assert.ok(['', '#/'].includes(new URL(p.url()).hash))
  assert.equal(await p.getByRole('heading', { level: 1 }).count(), 1)
  assert.match(await flat(p.getByRole('heading', { level: 1 })), /morning brief/i)
  assert.match(await text(p, 'synthetic-badge'), /V3 · Fictional data/)
  assert.equal(await p.getByRole('dialog').count(), 0)
  assert.equal(await id(p, 'tour-card').count(), 0)
})
group('Brief content and density', async (p) => {
  assert.deepEqual(await values(p), ['€60', '80', '€4,800'])
  assert.equal(await text(p, 'health-chip'), '1 data hold')
  assert.equal(await text(p, 'clear-filters'), 'Show whole team')
  assert.ok(
    (await id(top(p), 'evidence-chip').allInnerTexts()).some((label) => label.includes('Cost / acquisition')),
  )
  assert.match(await flat(id(p, 'decision-row').first()), /Tidewater Cup event/i)
  assert.match(await text(p, 'kpi-cpa'), /€45/)
  assert.match(await text(p, 'kpi-acquisitions'), /\b100\b/)
  assert.match(await text(p, 'kpi-spend'), /€4,000/)
  assert.equal(await id(p, 'brief-main').locator('table').count(), 0)
  assert.equal(await top(p).count(), 1)
  assert.equal(await id(p, 'decision-row').count(), 2)
  assert.match(await text(top(p), 'decision-title'), /\w+/)
  assert.match(await text(top(p), 'next-step'), /\w+/)
  const n = await id(top(p), 'evidence-chip').count()
  assert.ok(n >= 1 && n <= 3, 'Expected 1-3 evidence chips')
  assert.equal(await btn(top(p), /^Open decision$/i).count(), 1)
  assert.equal(await top(p).locator('button.u-btn-primary').count(), 1)
  const density = await countWords(p)
  console.log('Brief words:', density.total, 'above fold:', density.aboveFold)
  enforceBudget(density)
})
for (const [width, height] of sizes) {
  const label = width + 'x' + height
  group(
    'Layout ' + label,
    async (p) => {
      await shot(p, '01-brief-' + label)
      await fits(p, true)
      assert.equal(await p.evaluate(() => scrollY), 0)
      const keys = ['decision-title', 'open-decision']
      if (width === 390) keys.push('next-step')
      for (const key of keys) await aboveFold(p, id(top(p), key), key)
      if (width === 1280) {
        for (const key of kpis) await aboveFold(p, id(id(p, key), 'kpi-value'), key)
        for (const chip of await id(top(p), 'evidence-chip').all()) await aboveFold(p, chip, 'evidence chip')
      }
      if (width === 390) {
        await open(p)
        await shot(p, '08-mobile-decision')
        await fits(p)
      }
    },
    { width, height },
  )
}

group('Brief tile widths 721 through 1440', async (p) => {
  for (let width = 721; width <= 1440; width++) {
    await p.setViewportSize({ width, height: 900 })
    const problem = await p.evaluate(() => {
      const tiles = [...document.querySelectorAll('[data-testid^="kpi-"]')].filter((el) => el.clientWidth)
      if (tiles.length < 3) return 'Missing tiles'
      const bad = tiles.find((el) => el.scrollWidth !== el.clientWidth)
      return bad && [bad.dataset.testid, bad.scrollWidth, bad.clientWidth]
    })
    assert.equal(problem, undefined, width + 'px: ' + JSON.stringify(problem))
  }
})

group('Decision detail and source drill-down', async (p) => {
  await open(p)
  for (const key of ['panel-next-step', 'panel-impact', 'panel-evidence', 'panel-checks'])
    assert.match(await text(p, key), /\w+/)
  await shot(p, '02-decision-detail')
  assert.match(await flat(panel(p)), /nobody is notified/i)
  const source = id(p, 'evidence-source').first()
  const evidence = await text(p, 'panel-evidence')
  await source.click()
  assert.notEqual(await text(p, 'panel-evidence'), evidence)
  const details = await text(p, 'panel-evidence')
  assert.match(details, /source rows \(synthetic\) Row 1/i)
  assert.match(details, /trend · matched weekdays/i)
  const points = id(p, 'panel-evidence').locator('[data-matched]')
  assert.equal(await points.count(), 5)
  await btn(panel(p), /^All 29 days$/i).click()
  assert.equal(await points.count(), 29)
  assert.doesNotMatch((await points.allInnerTexts()).join(' '), /\d{4}-\d{2}-\d{2}/)
})
group('Local save and clipboard', async (p, requests) => {
  const before = requests.length
  await open(p)
  assert.match(await flat(panel(p)), /nobody is notified/i)
  await click(p, 'copy-handoff')
  const handoff = (await id(p, 'handoff-preview').innerText()).trim()
  const words = handoff.split(/\s+/).length
  assert.ok(words >= 40 && words <= 80, 'Handoff length ' + words)
  assert.ok(
    handoff.endsWith('Demo on synthetic data, not a live alert. Nothing was changed in any platform.'),
  )
  await panel(p).getByText('Handoff copied.', { exact: true }).waitFor()
  await p.waitForFunction(async (expected) => (await navigator.clipboard.readText()) === expected, handoff)
  await btn(p, /^Copy text$/i).click()
  assert.match(await text(p, 'save-decision'), /Save local decision/i)
  await saveDraft(p)
  await close(p)
  await click(p, 'nav-decisions')
  await records(p).first().waitFor()
  assert.equal(await records(p).count(), 1)
  await click(p, 'nav-brief')
  await open(p)
  await click(p, 'save-decision')
  await close(p)
  await click(p, 'nav-decisions')
  await records(p).first().waitFor()
  assert.equal(await records(p).count(), 1)
  assert.deepEqual(requests.slice(before), [], 'Unexpected traffic during local actions')
})

group('Blocked clipboard selects the handoff preview', async (p) => {
  const session = await p.context().newCDPSession(p)
  const { browserContextId } = (await session.send('Target.getTargetInfo')).targetInfo
  for (const allowWithoutSanitization of [true, false]) {
    await session.send('Browser.setPermission', {
      permission: { name: 'clipboard-write', allowWithoutSanitization },
      setting: 'denied',
      origin: new URL(p.url()).origin,
      browserContextId,
    })
  }
  assert.equal(
    await p.evaluate(async () => (await navigator.permissions.query({ name: 'clipboard-write' })).state),
    'denied',
  )
  // Chromium may still allow legacy copy on a trusted click even with clipboard-write denied.
  await p.evaluate(() => {
    document.execCommand = () => false
  })
  await open(p)
  await click(p, 'copy-handoff')
  await panel(p)
    .getByText('Copy blocked by the browser. Select the text below and copy it.', { exact: true })
    .waitFor()
  const preview = await text(p, 'handoff-preview')
  assert.ok(preview.length > 0)
  await p.waitForFunction(
    (expected) => window.getSelection()?.toString().replace(/\s+/g, ' ').trim() === expected,
    preview,
  )
})

async function saveDraft(p) {
  await click(p, 'save-decision')
  await id(p, 'save-decision')
    .filter({ hasText: /update/i })
    .waitFor()
}
async function seed(p) {
  await open(p)
  await saveDraft(p)
  await close(p)
}
group('Toast expiry and navigation', async (p) => {
  const toast = id(p, 'toast')
  await open(p)
  await saveDraft(p)
  await toast.waitFor()
  await toast.waitFor({ state: 'hidden', timeout: 5000 })
  await click(p, 'save-decision')
  await toast.waitFor()
  await close(p)
  await click(p, 'nav-decisions')
  await records(p).waitFor()
  await toast.waitFor({ state: 'hidden', timeout: 750 })
})
group('Saved owner and next step match the operator lens', async (p) => {
  await open(p)
  const partners = await flat(
    panel(p)
      .locator('p')
      .filter({ hasText: /^Partners:/ }),
  )
  assert.match(partners, /\bASO\b/)
  assert.doesNotMatch(partners, /\bSports\b/i)
  const step = await flat(id(p, 'panel-next-step').locator('p').first())
  await saveDraft(p)
  await close(p)
  await click(p, 'nav-decisions')
  const row = records(p)
  const summary = await flat(row)
  assert.match(summary, /Sports social|Paid Social · Sports/i)
  assert.ok(summary.includes(step), 'Draft must display the operator next step')
  await row.locator('button[aria-expanded=false]').click()
  const savedPartners = await flat(row.locator('p').filter({ hasText: /^Partners:/ }))
  assert.equal(savedPartners, partners)
  await click(p, 'nav-data')
  await tab(p, 'data')
  const { records: saved, model } = JSON.parse((await download(p, 'export-brief')).data)
  const draft = saved.find((r) => r.origin === 'local' && r.scopeId === 'ES1')
  assert.equal(draft.ownerRole, 'Sports')
  assert.ok(draft.partners.includes('ASO') && !draft.partners.includes(draft.ownerRole))
  assert.equal(draft.nextStep, step)
  assert.equal(draft.nextStep, model.decisions.find((d) => d.scope.id === 'ES1').actions[draft.ownerRole])
})
group('Panel isolates the Brief and reset restores its contents', async (p) => {
  const original = await text(p, 'brief-main')
  await open(p)
  await click(p, 'whatif-ES1-spend')
  const reset = id(p, 'brief-modified').locator('button')
  await reset.waitFor()
  assert.match(await text(p, 'kpi-cpa'), /€50/)
  assert.equal(await p.locator('.v3-app[inert][aria-hidden=true]').count(), 1)
  assert.equal(
    await reset.evaluate((el) => {
      el.focus()
      return document.activeElement === el
    }),
    false,
  )
  await assert.rejects(reset.click({ trial: true, timeout: 400 }), { name: 'TimeoutError' })
  await click(panel(p), 'whatif-reset')
  await close(p)
  assert.equal(await p.locator('.v3-app[inert],.v3-app[aria-hidden=true]').count(), 0)
  assert.equal(await text(p, 'brief-main'), original)
})

group('What-if: count-only, full fix and reset', async (p) => {
  const hold = id(p, 'decision-row').filter({ hasText: /measurement hold/i })
  await open(p, hold)
  const original = await text(p, 'panel-impact')
  await click(panel(p), 'whatif-ES3-counts')
  await id(panel(p), 'whatif-banner').waitFor()
  assert.match(await flat(panel(p)), /measurement hold/i)
  assert.doesNotMatch(await text(p, 'panel-impact'), /€36\b/)
  await click(panel(p), 'whatif-ES3-fixed')
  await id(panel(p), 'whatif-banner').waitFor()
  assert.match(await flat(panel(p)), /€36\b/)
  await shot(p, '03-what-if')
  await click(panel(p), 'whatif-reset')
  assert.equal(await text(p, 'panel-impact'), original)
  assert.equal(await id(p, 'whatif-banner').count(), 0)
})
group('What-if: cost change preserves saved record', async (p) => {
  await seed(p)
  async function savedRecords() {
    await click(p, 'nav-data')
    await tab(p, 'data')
    return JSON.parse((await download(p, 'export-brief')).data).records
  }
  const saved = await savedRecords()
  assert.equal(saved.filter((r) => r.origin === 'local').length, 1)
  await click(p, 'nav-brief')
  await open(p)
  const original = await text(p, 'panel-impact')
  assert.match(original, /€60\b/)
  await click(panel(p), 'whatif-ES1-downloads')
  await id(panel(p), 'whatif-banner').waitFor()
  // A store-page change alone cannot alter independently verified outcomes.
  assert.match(await text(p, 'panel-impact'), /€60\b/)
  await click(panel(p), 'whatif-reset')
  await click(panel(p), 'whatif-ES1-spend')
  await id(panel(p), 'whatif-banner').waitFor()
  assert.match(await text(p, 'panel-impact'), /€50\b/)
  await close(p)
  await id(p, 'brief-modified').waitFor()
  assert.deepEqual(await values(p), ['€50', '80', '€4,000'])
  assert.deepEqual(await savedRecords(), saved)
  await tab(p, 'scenarios')
  await click(p, 'reset-whatifs')
  await click(p, 'nav-brief')
  assert.deepEqual(await values(p), ['€60', '80', '€4,800'])
  assert.equal(await id(p, 'brief-modified').count(), 0)
  await open(p)
  assert.equal(await text(p, 'panel-impact'), original)
})
group('What-if: deteriorating cost changes the decision', async (p) => {
  await open(p, id(p, 'decision-row').filter({ hasText: /opportunity to verify/i }))
  assert.match(await text(p, 'panel-impact'), /€37\.50/)
  await click(panel(p), 'whatif-ES2-cost')
  await id(panel(p), 'whatif-banner').waitFor()
  assert.match(await flat(panel(p)), /efficiency risk/i)
  assert.match(await text(p, 'panel-impact'), /€80\b/)
  await click(panel(p), 'whatif-reset')
  assert.match(await flat(panel(p)), /opportunity to verify/i)
  assert.match(await text(p, 'panel-impact'), /€37\.50/)
})
group('Lens, team scope, filters and reload', async (p) => {
  const step = () => text(top(p), 'next-step')
  const before = await step(),
    numbers = await values(p)
  const scope = () => Promise.all(['market-select', 'product-select'].map((key) => id(p, key).inputValue()))
  const decisions = async () => [
    await text(top(p), 'decision-title'),
    ...(await id(p, 'decision-row').evaluateAll((rows) => rows.map((row) => row.dataset.decisionId))),
  ]
  const originalDecisions = await decisions()
  assert.equal(originalDecisions.length, 3)
  await select(p, 'lens-select', 'ASO')
  const after = await step()
  assert.notEqual(after, before)
  assert.deepEqual(await scope(), ['Spain', 'Sports'])
  assert.deepEqual(await values(p), numbers)
  assert.deepEqual(await decisions(), originalDecisions)
  await waitForSave(p, 'lens')
  await p.reload()
  await ready(p)
  assert.equal(await id(p, 'lens-select').inputValue(), 'ASO')
  assert.equal(await step(), after)
  for (const lens of ['PPC', 'Measurement', 'All']) {
    await select(p, 'lens-select', lens)
    assert.deepEqual(await scope(), ['Spain', 'Sports'])
    // Role leads first: the event, web hold and app risk have different scoped KPIs.
    if (lens === 'PPC') {
      assert.deepEqual((await values(p)).slice(1), ['156', '€5,850'])
      assert.match(await flat(top(p)), /opportunity to verify/i)
    } else if (lens === 'Measurement') {
      assert.equal((await values(p))[0], 'N/A')
      assert.match(await flat(top(p)), /measurement hold/i)
    } else assert.deepEqual(await values(p), numbers)
  }
  // Only an incompatible product-specific role may change the product. Never the market.
  await select(p, 'lens-select', 'Gaming')
  assert.deepEqual(await scope(), ['Spain', 'Gaming'])
  assert.deepEqual((await values(p)).slice(1), ['142', '€6,240'])
  await id(p, 'empty-brief').waitFor()
  await select(p, 'lens-select', 'Sports')
  assert.deepEqual(await scope(), ['Spain', 'Sports'])
  assert.deepEqual(await values(p), numbers)
  await click(p, 'clear-filters')
  for (const key of ['lens-select', 'market-select', 'product-select'])
    assert.equal(await id(p, key).inputValue(), 'All')
  const tiles = id(p, 'kpi-scope')
  assert.equal(await tiles.count(), 3)
  assert.deepEqual(await tiles.getByTestId('kpi-value').allInnerTexts(), ['€80', '€60', '€35'])
  for (const tile of await tiles.all()) {
    assert.match(await flat(tile), /Spain|UK|Germany/)
    assert.match(await flat(tile), /App path|Web path|Tidewater Cup event|New app page/i)
    assert.match(await text(tile, 'kpi-value'), /€|N\/A/)
  }
  const team = await text(p, 'brief-main')
  assert.match(team, /Spain|UK|Germany/)
  assert.match(team, /App path|Web path|Tidewater Cup event|New app page/i)
  assert.doesNotMatch(team, /\b(total|aggregate|combined)\b/i)
  await select(p, 'market-select', 'UK')
  await select(p, 'product-select', 'Gaming')
  assert.match(await text(p, 'brief-main'), /€80\b/)
  await click(p, 'nav-data')
  await tab(p, 'scenarios')
  await reset(p, true)
  await click(p, 'nav-brief')
  assert.equal(await step(), before)
  assert.deepEqual(await values(p), numbers)
  assert.equal(await id(p, 'market-select').inputValue(), 'Spain')
  assert.equal(await id(p, 'product-select').inputValue(), 'Sports')
})
group('Measurement lead order across all markets', async (p) => {
  await click(p, 'clear-filters')
  await select(p, 'lens-select', 'Measurement')
  assert.equal(await id(p, 'market-select').inputValue(), 'All')
  assert.equal(await id(p, 'product-select').inputValue(), 'All')
  assert.match(await flat(top(p)), /measurement hold/i)
  assert.match(await flat(top(p)), /100 vs 72/)
  const ids = await id(p, 'decision-row').evaluateAll((rows) => rows.map((r) => r.dataset.decisionId))
  assert.deepEqual(ids, ['BD:UK2:2027-01-15', 'BD:UK3:2027-01-15'])
  assert.match(await flat(id(p, 'decision-row').last()), /New app page/i)
  await open(p)
  assert.match(await flat(panel(p)), /Spain\s*·\s*Sports\s*·\s*Web path/i)
  assert.match(await text(p, 'panel-evidence'), /100 verified vs 72 matched/i)
})
group('PPC cost and change formatting across views', async (p) => {
  await select(p, 'lens-select', 'PPC')
  const check = async (locator) => {
    const s = await flat(locator)
    assert.match(s, /€37\.50\b/)
    assert.match(s, /−1% vs base/)
    assert.doesNotMatch(s, /[+−-]\d+\.\d+%/)
  }
  await check(id(p, 'kpi-cpa'))
  await open(p)
  await check(id(p, 'panel-impact'))
  await close(p)
  await click(p, 'nav-explore')
  await check(id(p, 'scope-tile').filter({ hasText: /Tidewater Cup/i }))
  assert.doesNotMatch(await flat(id(p, 'scope-tile').filter({ hasText: /Web path/i })), /see cost/i)
})

group('Explore search, tiles and mobile', async (p) => {
  await click(p, 'nav-explore')
  const tiles = id(p, 'scope-tile'),
    rows = id(p, 'signal-row')
  await tiles.first().waitFor()
  await rows.first().waitFor()
  await p.getByRole('heading', { name: /^Stage checks$/i }).waitFor()
  await p.getByRole('heading', { name: /^Trends$/i }).waitFor()
  assert.match(
    await flat(tiles.filter({ hasText: /Web path/i })),
    /Verified and matched counts differ: 100 vs 72/i,
  )
  await shot(p, '04-explore')
  const n = await tiles.count(),
    m = await rows.count()
  const search = id(p, 'explore-search')
  await search.fill('Web')
  assert.ok((await tiles.count()) > 0 && (await tiles.count()) < n, 'Search should narrow scopes')
  assert.ok((await rows.count()) > 0 && (await rows.count()) < m, 'Search should narrow signals')
  await search.clear()
  assert.equal(await rows.count(), m)
  await open(p, tiles.filter({ hasText: /Spain.*Sports.*App path/i }).first())
  await close(p)
  await p.setViewportSize({ width: 390, height: 844 })
  await fits(p)
})
group('Explore sorting', async (p) => {
  const rows = id(p, 'signal-row')
  // Include other countries so these comparisons exercise a real reorder.
  await select(p, 'lens-select', 'All')
  await select(p, 'market-select', 'All')
  await select(p, 'product-select', 'All')
  await click(p, 'nav-explore')
  await rows.first().waitFor()
  const order = () => rows.evaluateAll((els) => els.map((el) => el.dataset.decisionId))
  await click(p, 'sort-cost')
  const sorted = await order()
  await click(p, 'sort-scope')
  assert.notDeepEqual(await order(), sorted)
  assert.deepEqual((await order()).sort(), sorted.sort())
})
async function checkReport(p, row) {
  assert.equal(await id(p, 'health-chip').count(), 0)
  assert.equal(await p.locator('.v3-report').count(), 0)
  for (const r of await id(p, 'record-row').all()) {
    const local = (await r.getAttribute('data-record-id')).endsWith('2027-01-15')
    assert.match(
      await flat(r.locator('.dc-row-meta')),
      local ? /From the 15 Jan report/ : /From the 8 Jan report/,
    )
  }
  assert.match(await text(row, 'outcome-verdict'), /From the 15 Jan report · Compared with the 22 Jan report/)
}
async function checkAnnouncement(p, row, scope) {
  const live = await flat(p.locator('.u-sr[role=status][aria-live=polite]'))
  assert.match(
    live,
    scope === 'ES1'
      ? /Follow-up measured: improved/i
      : scope === 'ES3'
        ? /Follow-up blocked: evidence still on hold/i
        : /Follow-up read: outcome not readable yet/i,
  )
  assert.ok(await id(row, 'outcome-verdict').isVisible())
  assert.equal(
    await p.locator('[data-testid=toast]:visible').count(),
    0,
    'Unexpected toast: ' + (await id(p, 'toast').allInnerTexts()).join(' '),
  )
}
for (const [scope, width, height] of [
  ['ES1', 390, 844],
  ['ES1', 1440, 900],
  ['ES3', 1440, 900],
  ['UK2', 1440, 900],
]) {
  group(
    'Follow-up report and toast ' + scope + ' ' + width,
    async (p) => {
      if (scope === 'UK2') await select(p, 'market-select', 'UK')
      if (scope !== 'ES1') await select(p, 'lens-select', 'Measurement')
      await seed(p)
      await click(p, 'nav-decisions')
      const row = p.locator('[data-record-id="BD:' + scope + ':2027-01-15"]')
      await row.locator('button[aria-expanded=false]').click()
      await btn(row, /^mark as open$/i).click()
      await click(row, 'load-followup')
      const result = await text(row, 'outcome-verdict')
      await checkReport(p, row)
      if (scope === 'ES3') {
        assert.match(result, /Follow-up blocked: evidence still on hold/)
        assert.doesNotMatch(
          await flat(row),
          /Outcome measured|Cost change of at least 10%|Materiality threshold/i,
        )
        assert.match(result, /Dependency check Outcome mapping passes and verified equals matched counts/)
      } else if (scope === 'UK2') {
        assert.match(result, /Not assessable/)
        assert.match(result, /not mature/i)
      } else assert.match(result, /Outcome measured/)
      await checkAnnouncement(p, row, scope)
    },
    { width, height },
  )
}
group('Decisions, review, reopen and measured follow-up', async (p) => {
  await seed(p)
  await click(p, 'nav-decisions')
  const row = records(p)
  assert.match(await flat(row), /local draft/i)
  assert.equal(await id(row, 'load-followup').count(), 0)
  assert.equal(await records(id(p, 'group-open')).count(), 1)
  const expand = () => row.locator('button[aria-expanded=false]').click()
  await expand()
  assert.equal(await id(row, 'load-followup').count(), 0)
  assert.match(await flat(row), /mark as open.{0,65}(later report|follow.up)/i)
  await btn(p, /^mark as open$/i).click()
  assert.doesNotMatch(await flat(row), /local draft/i)
  assert.match(await flat(row), /not measured/i)
  await id(row, 'load-followup').waitFor()
  await btn(row, /^mark reviewed$/i).click()
  await records(id(p, 'group-reviewed')).waitFor()
  assert.equal(await id(row, 'load-followup').count(), 0)
  assert.match(await flat(row), /not measured/i)
  await btn(row, /^reopen$/i).click()
  await records(id(p, 'group-open')).waitFor()
  await click(row, 'load-followup')
  const verdict = await text(row, 'outcome-verdict')
  await checkReport(p, row)
  assert.match(verdict, /improved/i)
  assert.match(verdict, /before/i)
  assert.match(verdict, /after/i)
  const costs = await id(p, 'outcome-verdict').locator('tbody tr').first().locator('td').allInnerTexts()
  assert.match(costs[0], /^€60\b/)
  assert.match(costs[1], /^€46\b/)
  assert.notEqual(costs[0], costs[1])
  if (capture) {
    await p.evaluate(() => scrollTo(0, 0))
    const height = await id(row, 'outcome-verdict').evaluate(
      (el) => Math.ceil(el.getBoundingClientRect().bottom) + 36,
    )
    await p.setViewportSize({ width: 1440, height: Math.max(900, height) })
  }
  await shot(p, '05-decisions-follow-up')
  await waitForSave(p, 'measurement')
  await p.reload()
  await row.waitFor()
  assert.equal(await row.count(), 1)
  await expand()
  assert.equal(await text(row, 'outcome-verdict'), verdict)
})
const tab = (p, key) => click(p, 'dr-tab-' + key)
group('Source status and quiet day', async (p) => {
  await click(p, 'nav-data')
  assert.match(await text(p, 'source-status'), /hold/i)
  await shot(p, '06-data-rules')
  await tab(p, 'scenarios')
  await select(p, 'scenario-select', 'brief_baseline')
  await click(p, 'nav-brief')
  await id(p, 'empty-brief').waitFor()
  assert.equal(await top(p).count(), 0)
  assert.equal(await id(p, 'decision-row').count(), 0)
  assert.equal(await id(p, 'open-decision').count(), 0)
  await shot(p, '07-quiet-day')
})
group(
  'Phone cohort, target, base and all-market heading',
  async (p) => {
    const cost = await text(p, 'kpi-cpa')
    assert.match(cost, /Target €45/)
    assert.match(cost, /Base €40/i)
    assert.match(await flat(p.locator('.v3-head-scope')), /App acquisition cohort/)
    assert.match(await flat(p.locator('#br-perf')), /Mature cohort vs 4 matched Fridays/)
    await aboveFold(p, p.locator('#br-perf'), 'cohort')
    await p.locator('.v3-filter-toggle').click()
    await select(p, 'market-select', 'All')
    const header = await flat(p.locator('.v3-head-title'))
    assert.match(header, /All markets/)
    assert.doesNotMatch(header, /Spain/i)
    const tiles = await id(p, 'kpi-scope').all()
    assert.equal(tiles.length, 3)
    let bottom = 0
    for (const tile of tiles) {
      const box = await tile.boundingBox()
      assert.ok(box.y >= bottom)
      bottom = box.y + box.height
    }
  },
  { width: 390, height: 844 },
)
for (const [width, height] of [
  [1440, 900],
  [390, 844],
]) {
  group(
    'ES3 and H2 hold evidence and panel read time ' + width,
    async (p) => {
      if (width === 390) await p.locator('.v3-filter-toggle').click()
      await select(p, 'lens-select', 'Measurement')
      const check = async () => {
        assert.match(await flat(top(p)), /Measurement hold/i)
        const chip = id(top(p), 'evidence-chip').filter({ hasText: 'Cost / acquisition' })
        assert.equal(await flat(chip.locator('.u-ev-change')), 'N/A')
      }
      assert.match(await flat(top(p)), /100 vs 72/)
      await check()
      await click(p, 'nav-data')
      await tab(p, 'scenarios')
      await select(p, 'scenario-select', 'H2')
      await select(p, 'clock-select', '8')
      await click(p, 'nav-brief')
      await check()
      await open(p)
      await btn(panel(p), /Read at 14:00/).click()
      const banner = await text(panel(p), 'whatif-banner')
      assert.match(banner, /Read at 14:00 instead of 08:00\. Same inputs, same rules\./)
      assert.doesNotMatch(banner, /What-if applied/i)
      await close(p)
      await click(p, 'nav-data')
      await tab(p, 'scenarios')
      assert.match(await text(p, 'read-time'), /reading at 14:00 instead of 08:00/)
      assert.equal(
        await id(p, 'whatif-list').count(),
        0,
        'Unexpected what-if: ' + (await id(p, 'whatif-list').allInnerTexts()).join(' '),
      )
      assert.match(await text(p, 'whatif-none'), /^None\./)
    },
    { width, height },
  )
}
group('Read clock: late evidence and rewind', async (p) => {
  await click(p, 'nav-data')
  await tab(p, 'scenarios')
  await select(p, 'scenario-select', 'H2')
  const read = async (hour) => {
    await select(p, 'clock-select', hour)
    await click(p, 'nav-brief')
    await ready(p)
    const status = await text(p, 'brief-main')
    const cpa = await text(id(p, 'kpi-cpa'), 'kpi-value')
    if (hour === '8') {
      assert.equal(cpa, 'N/A')
      assert.match(status, /measurement hold/i)
      assert.match(status, /unknown|pending|not (?:yet |in |available)|late|waiting|missing/i)
      assert.doesNotMatch(status, /efficiency risk|cost increase|€47\.62|\b84\b/i)
    } else {
      assert.equal(cpa, '€47.62')
      assert.equal(await text(id(p, 'kpi-acquisitions'), 'kpi-value'), '84')
      assert.equal(await text(id(p, 'kpi-spend'), 'kpi-value'), '€4,000')
      await id(p, 'empty-brief').waitFor()
      assert.equal(await top(p).count(), 0)
      assert.doesNotMatch(status, /measurement hold/i)
    }
    await click(p, 'nav-data')
    await tab(p, 'scenarios')
    return status
  }
  const early = await read('8')
  assert.match(early, /late|hold|pending/i)
  assert.doesNotMatch(early, /\b84\b/)
  const later = await read('14')
  assert.notEqual(later, early)
  assert.equal(await read('8'), early)
})
group('KPI export and provenance', async (p) => {
  await click(p, 'nav-data')
  await tab(p, 'data')
  const brief = JSON.parse((await download(p, 'export-brief')).data)
  assert.equal(brief.data_kind, 'synthetic')
  assert.equal(brief.model.focus.scope.id, 'ES1')
  for (const scope of brief.model.scopes) {
    for (const key of ['cpa', 'acquisitions', 'spend', 'quality']) {
      const kpi = scope[key]
      if (kpi.status === 'unavailable') {
        assert.equal(kpi.value, null)
        assert.ok(kpi.reason.trim(), scope.scope.id + ' ' + key + ' missing unavailable reason')
        continue
      }
      const meta = kpi.provenance
      assert.equal(meta.scopeId, scope.scope.id)
      assert.equal(meta.reportDate, brief.model.reportDate)
      assert.ok(meta.definition.trim() && meta.formula.trim() && meta.period.trim())
      assert.ok(meta.sourceIds.length > 0)
    }
  }
})
group('Tables and validated sample import', async (p) => {
  await click(p, 'nav-data')
  await tab(p, 'data')
  const json = await download(p, 'export-json')
  assert.ok(JSON.parse(json.data).tables.source_health.length > 0)
  const csv = await download(p, 'export-csv')
  assert.match(csv.data, /,.+\r?\n.+,/)
  await tab(p, 'import')
  await id(p, 'import-sample').waitFor()
  const sample = await download(p, 'import-download')
  const upload = async (data) => {
    await id(p, 'import-file').setInputFiles({
      name: sample.name,
      mimeType: 'application/json',
      buffer: Buffer.from(data),
    })
  }
  await upload(sample.data)
  await id(p, 'import-ok').waitFor()
  assert.ok(await id(p, 'import-apply').isEnabled())
  await click(p, 'import-apply')
  await upload('{"data_kind":"invalid"}')
  assert.match(await text(p, 'import-errors'), /\w+/)
  assert.ok(!(await id(p, 'import-apply').isVisible()) || (await id(p, 'import-apply').isDisabled()))
})
group('Workbench and confirmed reset', async (p) => {
  await seed(p)
  await click(p, 'nav-data')
  await tab(p, 'scenarios')
  await click(p, 'open-workbench')
  await id(p, 'workbench-bar').waitFor()
  assert.match(p.url(), /#\/v2\//)
  await p.locator('main h1').first().waitFor()
  assert.match(await text(p, 'workbench-back'), /back to brief/i)
  await click(p, 'workbench-back')
  await ready(p)
  await click(p, 'nav-data')
  await tab(p, 'scenarios')
  await reset(p, 'escape')
  await reset(p, false)
  await click(p, 'nav-decisions')
  await records(p).waitFor()
  await click(p, 'nav-data')
  await tab(p, 'scenarios')
  await reset(p, true)
  await click(p, 'nav-decisions')
  await id(p, 'empty-decisions').waitFor()
  assert.equal(await records(p).count(), 0)
  await waitForSave(p, 'reset')
  await p.reload()
  await id(p, 'empty-decisions').waitFor()
})
async function reset(p, accept) {
  await click(p, 'reset-all')
  const dialog = p.getByRole('alertdialog')
  await dialog.waitFor()
  const focused = (key) => p.waitForFunction((key) => document.activeElement?.dataset.testid === key, key)
  await focused('reset-cancel')
  if (accept === 'escape') {
    await p.keyboard.press('Shift+Tab')
    await focused('reset-confirm')
    await p.keyboard.press('Tab')
    await focused('reset-cancel')
    await p.keyboard.press('Escape')
  } else await click(dialog, accept ? 'reset-confirm' : 'reset-cancel')
  await dialog.waitFor({ state: 'hidden' })
  await focused('reset-all')
}
group('Legacy addresses', async (p, _, url) => {
  for (const [from, to, key] of [
    ['today', '', 'brief-main'],
    ['signals', 'explore', 'explore-search'],
    ['market', 'explore', 'explore-search'],
    ['channels', 'explore', 'explore-search'],
    ['matrix', 'explore', 'explore-search'],
    ['actions', 'decisions', 'group-open'],
    ['lab', 'data/scenarios', 'scenario-select'],
  ]) {
    await p.goto(url + '#/' + from)
    await p.waitForFunction((path) => (location.hash || '#/') === '#/' + path, to)
    await id(p, key).waitFor()
  }
})
group('Keyboard order, visible focus, trap and Escape', async (p) => {
  const press = (key) => p.keyboard.press(key)
  const active = () => p.evaluate(() => document.activeElement?.dataset.testid)
  const order = []
  for (let i = 0; i < 40 && order.filter((k) => k === 'decision-row').length < 2; i++) {
    await press('Tab')
    const key = await active()
    if (!key) continue
    order.push(key)
    const focus = await p.evaluate(() => {
      const style = getComputedStyle(document.activeElement)
      return (
        (style.outlineStyle !== 'none' &&
          parseFloat(style.outlineWidth) > 0 &&
          style.outlineColor !== 'rgba(0, 0, 0, 0)') ||
        style.boxShadow !== 'none'
      )
    })
    assert.ok(focus, 'No visible focus indicator on ' + key)
    if (key === 'open-decision') {
      await press('Enter')
      await panel(p).waitFor()
      const inside = () => panel(p).evaluate((el) => el.contains(document.activeElement))
      assert.ok(await inside())
      for (const stroke of ['Shift+Tab', 'Tab', ...Array(20).fill('Tab')]) {
        await press(stroke)
        assert.ok(await inside(), 'Focus escaped decision dialog')
      }
      await press('Escape')
      await panel(p).waitFor({ state: 'hidden' })
      assert.equal(await active(), key)
    }
  }
  for (const k of [
    'nav-brief',
    'nav-explore',
    'nav-decisions',
    'lens-select',
    'open-decision',
    'decision-row',
  ])
    assert.ok(order.includes(k), k + ' not in ' + order)
  assert.ok(order.indexOf('nav-brief') < order.indexOf('open-decision'))
  assert.ok(order.indexOf('lens-select') < order.indexOf('open-decision'))
  assert.ok(order.indexOf('open-decision') < order.indexOf('decision-row'))
  assert.equal(order.filter((k) => k === 'decision-row').length, 2)
})
group(
  'Standalone file: offline save in this tab',
  async (p, requests) => {
    assert.equal(p.url(), offline)
    assert.deepEqual(await values(p), ['€60', '80', '€4,800'])
    await seed(p)
    await click(p, 'nav-decisions')
    await records(p).waitFor()
    assert.equal(await records(p).count(), 1)
    assert.deepEqual(requests, [offline])
  },
  { local: true },
)

for (const [name, local, refuse] of [
  ['Standalone file', true, false],
  ['Standalone file with origin storage refused', true, true],
  ['Preview origin', false, false],
]) {
  group(
    name + ': saved decision survives navigation and reload',
    async (p) => {
      const base = p.url()
      if (refuse) {
        await p.addInitScript(() => {
          Object.defineProperty(navigator.storage, 'getDirectory', {
            value: async () => {
              throw new DOMException('Origin storage unavailable', 'SecurityError')
            },
          })
        })
        await p.reload()
        await ready(p)
      }
      const listed = async () => {
        await p.getByRole('heading', { level: 1, name: 'Decisions', exact: true }).waitFor()
        assert.equal(p.url(), base + '#/decisions')
        const titles = await p.locator('.dc-row-title').allInnerTexts()
        assert.equal(await records(p).count(), 1, 'Expected one ES1 record, saw ' + JSON.stringify(titles))
        assert.equal(
          await flat(records(p).locator('.dc-row-title')),
          'Check the app funnel before changing spend',
        )
      }
      await seed(p)
      if (!local) await waitForSave(p, 'draft')
      if (refuse) assert.ok(await p.evaluate(() => Boolean(history.state?.['ua-signal-hub-v3'])))
      await click(p, 'nav-explore')
      await id(p, 'explore-search').waitFor()
      await click(p, 'nav-decisions')
      await listed()
      await p.reload()
      await listed()
      await p.goBack()
      await id(p, 'explore-search').waitFor()
      await p.goBack()
      await ready(p)
      await p.reload()
      await ready(p)
      await p.goto(base + '#/decisions')
      await listed()
      await p.reload()
      await listed()
    },
    { local },
  )
}

group(
  'Standalone file: deep links, redirects, history and reload',
  async (p) => {
    const match = async (route, heading) => {
      await p.waitForURL(offline + '#/' + route)
      await p.getByRole('heading', { level: 1, name: heading, exact: true }).waitFor()
      await p.waitForFunction((title) => document.title === title, heading + ' | UA Signal Hub V3')
    }
    for (const [route, heading] of [
      ['explore', 'Explore'],
      ['decisions', 'Decisions'],
      ['data/methodology', 'Data & rules'],
      ['signals', 'Explore'],
    ]) {
      await p.goto('about:blank')
      await p.goto(offline + '#/' + route)
      await match(route === 'signals' ? 'explore' : route, heading)
      if (route === 'data/methodology')
        await p.getByRole('heading', { name: 'Definitions', exact: true }).waitFor()
    }
    await click(p, 'nav-decisions')
    await match('decisions', 'Decisions')
    await p.goBack()
    await match('explore', 'Explore')
    await p.reload()
    await match('explore', 'Explore')
  },
  { local: true },
)

// --only=<name pattern> narrows an isolated developer check, never the default release run.
const pattern = process.argv.find((arg) => arg.startsWith('--only='))?.slice(7)
const selected = pattern ? groups.filter((g) => new RegExp(pattern, 'i').test(g.name)) : groups
assert.ok(selected.length, 'No matching browser groups')
if (pattern) console.log('Focused check:', selected.length, 'of', groups.length, 'groups')
await runProduction(async (browser, url) => {
  const failures = []
  for (const { name, run, width = 1440, height = 900, local = false } of selected) {
    const context = await browser.newContext({
      viewport: { width, height },
      reducedMotion: 'reduce',
      isMobile: width < 768,
      hasTouch: width < 768,
      offline: local,
    })
    const errors = [],
      requests = []
    try {
      if (!local)
        await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(url).origin })
      context.on('request', (req) => {
        const target = req.url()
        requests.push(target)
        if (local ? target !== offline : new URL(target).origin !== new URL(url).origin)
          errors.push('Unexpected request ' + target.slice(0, 150))
      })
      context.on('page', (page) => {
        page.on('console', (msg) => {
          if (['warning', 'error'].includes(msg.type())) errors.push(msg.text())
        })
        page.on('pageerror', (error) => errors.push(error.message))
        page.on('websocket', (socket) => errors.push('Unexpected socket ' + socket.url()))
      })
      const p = await context.newPage()
      p.setDefaultTimeout(Number(process.env.TEST_TIMEOUT || 5000))
      await p.goto(local ? offline : url)
      await ready(p)
      await run(p, requests, url)
    } catch (error) {
      errors.push(error.stack)
    } finally {
      await context.close()
    }
    if (errors.length) {
      failures.push(name)
      console.error('FAIL', name, errors.join('\n'))
    } else console.log('PASS', name)
  }
  console.log(
    selected.length -
      failures.length +
      '/' +
      selected.length +
      ' passed in Chromium ' +
      browser.version() +
      '. Failed: ' +
      (failures.join(', ') || 'none'),
  )
  if (failures.length) process.exitCode = 1
})
