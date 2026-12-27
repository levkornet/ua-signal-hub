import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { readFile, mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
// End-to-end checks for the V2 decision-led interface, run against the production build.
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
// The V2 interface is hosted by V3 as the rule workbench under #/v2; every route the suite opens or expects is prefixed.
const prefix = '#/v2'
const route = (hash) => prefix + (hash.replace(/^#/, '') || '/')
const atRoute = (path) => new RegExp(prefix + '/' + path + '$')
const storageKey = 'ua-signal-hub-demo-v1'
const file = storageKey + '.json'
const saved = JSON.parse(await readFile('fixtures/meeting.json', 'utf8'))
const DIGEST =
  'Spain Sports has a cross-channel discovery change to investigate before the upcoming event. UK Sports has a store conversion drop despite more visitors, and two reporting issues need to be resolved before using affected metrics.'
async function shot(p, name, fullPage = false) {
  if (!capture) return
  await mkdir('proof/v2', { recursive: true })
  // A notice from an earlier step would cover part of the screen for a few seconds.
  const dismiss = p.getByRole('button', { name: 'Dismiss notice' })
  if (await dismiss.count()) await dismiss.click()
  await p.mouse.move(1, 1)
  await p.evaluate(() => document.fonts.ready)
  await p.waitForTimeout(150)
  // A whole page is captured by growing the window, so the sidebar and header stay where a user sees them.
  const size = p.viewportSize()
  if (fullPage) {
    const height = await p.evaluate(() => document.documentElement.scrollHeight)
    await p.setViewportSize({ width: size.width, height })
    await p.waitForTimeout(150)
  }
  await p.screenshot({ path: 'proof/v2/' + name + '.png' })
  if (fullPage) await p.setViewportSize(size)
}
function pass(message) {
  checks.push(message)
  console.log('PASS  ' + message)
}
async function open(width = 1440, height = 900, { local = false, noFrame = false, hash = '' } = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    reducedMotion: 'reduce',
    hasTouch: width < 760,
    isMobile: width < 760,
    offline: local,
  })
  if (!local)
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(url).origin })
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
  await p.goto((local ? offline : url) + route(hash))
  await p.locator('main h1').first().waitFor()
  await p.evaluate(() => document.fonts.ready)
  return p
}
const t = (p, name) => p.getByTestId(name)
const click = (p, name) => t(p, name).first().click()
const button = (p, name) => p.getByRole('button', { name, exact: true }).click()
const select = (p, name, value) => t(p, 'select-' + name).selectOption(value)
const panel = (p) => t(p, 'detail-panel')
const text = (p, name) => t(p, name).first().innerText()
// Visible text of one element, with every run of white space read as a single space.
const flat = async (l) => (await l.innerText()).replace(/\s+/g, ' ').trim()
const count = async (p, name) =>
  +(
    await t(p, 'queue-' + name)
      .locator('b')
      .innerText()
  ).split('/')[0]
const phone = (p) => p.viewportSize().width < 768
const nav = async (p, k) => {
  if (phone(p)) await button(p, 'Open navigation')
  if ((k === 'lab' || k === 'data') && !(await t(p, 'nav-' + k).isVisible())) await click(p, 'nav-advanced')
  await click(p, 'nav-' + k)
  await p.locator('[role=dialog][data-mobile=true]').waitFor({ state: 'hidden' })
  await p.locator('main h1').first().waitFor()
}
const filter = async (p, name, value) => {
  if (phone(p) && !(await t(p, 'select-' + name).isVisible())) await button(p, 'Show filters')
  await select(p, name, value)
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
  await panel(p).waitFor({ state: 'detached' })
}
const stored = (p) =>
  p.evaluate(async (key) => {
    try {
      const handle = await (await navigator.storage.getDirectory()).getFileHandle(key)
      return JSON.parse(await (await handle.getFile()).text())
    } catch {
      return null
    }
  }, file)
// Save the open review form. A status change asks for one explicit confirmation first.
async function save(p, confirm = false) {
  await click(p, 'save-review')
  if (confirm) {
    assert.match(await panel(p).innerText(), /Confirm /)
    await click(p, 'save-review')
  }
  await t(p, 'saved-local').waitFor()
}
async function decide(p, status, reason) {
  await click(p, 'open-review-A')
  await panel(p).getByTestId('select-status').selectOption(status)
  await click(p, 'save-review')
  assert.match(await panel(p).getByRole('alert').innerText(), /Add a short reason/)
  await t(p, 'input-reason').fill(reason)
  await save(p, true)
  await click(p, 'review-done')
  await panel(p).waitFor({ state: 'detached' })
}
// Nothing may leave the viewport or be clipped, apart from wide data tables that scroll in place.
async function fits(p, name) {
  const measure = await p.evaluate(() => {
    const width = document.documentElement.clientWidth
    const els = [
      ...document.querySelectorAll(
        'main h1,main h2,main h3,main button,main .picker,main .decision,main .chip,main .stance,main .part,main .story-row,main .strip-item,main .today-panel,main .preset,main .mini-card,main .task,main .tile,main .chart>svg,main .tile-head,.topbar,.topbar .picker,.context-bar,.nav-link,.nav-brand,.demo-marker,.drawer,.drawer .field,.drawer .map-tile,.drawer .chip,.drawer svg,.drawer-foot button,main .case-picker,main .proof,main .lab-col-head,main .slider',
      ),
    ]
    const overflow = els
      .filter(
        (el) =>
          !el.closest('.table-wrap,.row-index,[aria-hidden=true],.sr-only') &&
          el.getBoundingClientRect().width > 0,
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
// Where the three decision cards sit relative to the fold.
const fold = (p) =>
  p.evaluate(() => ({
    height: innerHeight,
    digest: document.querySelector('[data-testid=digest]').getBoundingClientRect().bottom,
    cards: [...document.querySelectorAll('article.decision')].map((c) => ({
      id: c.dataset.testid,
      top: c.getBoundingClientRect().top,
      bottom: c.getBoundingClientRect().bottom,
      headline: c.querySelector('h3').getBoundingClientRect().bottom,
      actions: c.querySelector('.decision-cta').getBoundingClientRect().bottom,
    })),
    nav: (() => {
      const n = document.querySelector('.nav-content')
      return n ? n.scrollHeight - n.clientHeight : 0
    })(),
  }))
try {
  // ---- Today: the morning decision centre -------------------------------------------------
  const p = await open()
  assert.equal(await text(p, 'title-page'), 'WHAT MATTERS TODAY')
  assert.equal(await text(p, 'digest'), DIGEST)
  assert.deepEqual(
    [
      await count(p, 'Review'),
      await count(p, 'Integrity'),
      await count(p, 'Watch'),
      await count(p, 'sources'),
    ],
    [5, 2, 1, 3],
  )
  assert.match(await text(p, 'queue-sources'), /3\/5\s*sources usable/)
  assert.equal(await flat(t(p, 'report-line')), 'Report: Fri 15 Jan · Data as of Sat 16 Jan, 08:00 local')
  assert.match(await text(p, 'synthetic-marker'), /SYNTHETIC DATA\s*·?\s*NOT CONNECTED/)
  assert.deepEqual(await p.locator('article.decision').evaluateAll((a) => a.map((x) => x.dataset.testid)), [
    'card-signal-A',
    'card-signal-B',
    'card-signal-E',
  ])
  assert.equal(await text(p, 'headline-A'), 'Check readiness for the Solstice Cup')
  assert.equal(await text(p, 'headline-B'), 'Investigate why UK app visitors are not converting')
  assert.equal(
    await text(p, 'headline-E'),
    'Don’t read the cost metric until the two reports reconcile'.replace('’', "'"),
  )
  const cardA = t(p, 'card-signal-A')
  assert.equal(
    await flat(cardA.getByTestId('chip-interest')),
    'Paid Search Search interest 100 145 +45% Supports',
  )
  assert.equal(
    await flat(cardA.getByTestId('chip-visitors')),
    'App Store iOS page visitors 1,000 1,260 +26% Supports',
  )
  assert.equal(
    await flat(cardA.getByTestId('chip-ctr')),
    'Paid Social Link CTR 1.4% 1.4% no change Context only',
  )
  assert.match(await cardA.innerText(), /Strong evidence/)
  assert.match(await cardA.innerText(), /Event confirmed for 17 Jan 2027, 19:00 CET · review by 17 Jan/)
  assert.match(await cardA.innerText(), /Why this matters: Independent search and store signals/)
  assert.match(await flat(cardA.getByTestId('part-PPC')), /^Lead Paid Search · PPC: Verify the search theme/i)
  assert.match(
    await flat(cardA.getByTestId('part-Sports')),
    /^Support Paid Social · Sports: Check your event calendar/i,
  )
  assert.match(
    await flat(cardA.getByTestId('part-ASO')),
    /^Support App Acquisition · ASO: Confirm the store page flow/i,
  )
  const cardB = t(p, 'card-signal-B')
  assert.equal(
    await flat(cardB.getByTestId('chip-conversion')),
    'App Store iOS page conversion 32% 20% −12 points Supports',
  )
  assert.equal(
    await flat(cardB.getByTestId('chip-visitors')),
    'App Store iOS page visitors 1,000 1,250 +25% Contrast',
  )
  const cardE = t(p, 'card-signal-E')
  assert.match(await cardE.innerText(), /Data issue/)
  assert.match(await cardE.innerText(), /On hold/)
  assert.equal(
    await flat(cardE.getByTestId('chip-aligned')),
    'Reporting Matched feed 72 28 apart (28%) Does not match',
  )
  assert.equal(
    await flat(cardE.getByTestId('chip-mapping')),
    'Reporting Event mapping check FAIL Check failed',
  )
  assert.match(
    await flat(cardE.getByTestId('hold-line')),
    /On hold until resolved: .*cost per verified acquisition\./,
  )
  // Rule IDs, scores and unexplained acronyms stay out of the decision view.
  const today = await p.locator('main').innerText()
  assert.doesNotMatch(today, /\bR0\d\b|CPQE|Priority \d|\bpp\b|EVENT_A|undefined|NaN/)
  assert.equal(await t(p, 'data-issues').getByTestId('row-signal-F').count(), 1)
  assert.deepEqual(
    await t(p, 'other-developments')
      .locator('.story-row')
      .evaluateAll((a) => a.map((x) => x.dataset.testid)),
    ['row-signal-C', 'row-signal-G', 'row-signal-D', 'row-signal-H'],
  )
  assert.match(await flat(t(p, 'source-Paid Search')), /Paid Search oldest 60h 1 late/)
  assert.match(await flat(t(p, 'source-Business reporting')), /1 mismatch/)
  assert.match(await flat(t(p, 'business-E')), /€4,000 100 N\/A Mapping FAIL 30%/)
  assert.match(await flat(t(p, 'business-A')), /€4,000 100 €40 30%/)
  assert.match(await text(p, 'open-work'), /8 signals have no review yet/)
  assert.match(await text(p, 'open-work'), /Next confirmed event: Ridge Series/)
  // Four primary destinations. Scenario Lab and Data & QA sit under Advanced, closed by default.
  for (const k of ['today', 'signals', 'actions', 'market']) assert.ok(await t(p, 'nav-' + k).isVisible())
  assert.equal(await t(p, 'nav-lab').count(), 0)
  assert.equal(await t(p, 'nav-advanced').getAttribute('aria-expanded'), 'false')
  assert.equal(
    await p.evaluate(() =>
      [...document.fonts].some((f) => f.family.includes('Inter') && f.status === 'loaded'),
    ),
    true,
  )
  let at = await fold(p)
  assert.ok(
    at.cards.every((c) => c.bottom <= at.height),
    '1440 × 900 shows all three cards ' + JSON.stringify(at),
  )
  await fits(p, 'Today')
  await shot(p, '01-today-1440x900')
  const laptop = await open(1280, 720)
  at = await fold(laptop)
  assert.ok(
    at.digest < at.height && at.cards[0].bottom <= at.height && at.cards[1].bottom <= at.height,
    JSON.stringify(at),
  )
  assert.ok(
    at.cards[2].headline <= at.height && at.cards[2].actions <= at.height,
    'third card headline ' + JSON.stringify(at),
  )
  assert.ok(at.nav <= 0, 'navigation needs no scroll at 1280 × 720')
  assert.equal(
    await laptop.evaluate(() => document.querySelector('.topbar').getBoundingClientRect().height < 60),
    true,
  )
  // The header still says "local" at this width, on the same line as the time.
  assert.equal(
    await flat(t(laptop, 'report-line')),
    'Report: Fri 15 Jan · Data as of Sat 16 Jan, 08:00 local',
  )
  assert.equal(
    await laptop.evaluate(() => {
      const line = document.querySelector('.read-time').getBoundingClientRect()
      const word = document.querySelector('.read-local').getBoundingClientRect()
      return word.width > 0 && word.bottom <= line.bottom + 1 && word.right <= line.right + 1
    }),
    true,
  )
  await fits(laptop, 'Today 1280')
  await shot(laptop, '01-today-1280x720')
  // A window with a visible scrollbar lays out about 17 px narrower. The same view still holds there.
  const narrower = await open(1263, 720)
  at = await fold(narrower)
  assert.ok(
    at.digest < at.height &&
      at.cards[0].bottom <= at.height &&
      at.cards[1].bottom <= at.height &&
      at.cards[2].headline <= at.height &&
      at.cards[2].actions <= at.height,
    '1263 × 720 ' + JSON.stringify(at),
  )
  await fits(narrower, 'Today 1263')
  await narrower.context().close()
  const mid = await open(1423, 900)
  at = await fold(mid)
  assert.ok(
    at.cards.every((c) => c.bottom <= at.height),
    '1423 × 900 shows all three cards ' + JSON.stringify(at),
  )
  await mid.context().close()
  // On the same laptop screen, a what-if is one visible click and its outcome is brought into view.
  await click(laptop, 'whatif-A')
  assert.equal(await text(laptop, 'title-page'), 'Scenario Lab')
  for (const id of ['whatif-A-search', 'whatif-A-stale']) {
    const r = await t(laptop, id).boundingBox()
    assert.ok(r.y > 52 && r.y + r.height < 720, id + ' above the fold at 1280 × 720')
  }
  await click(laptop, 'whatif-A-search')
  await laptop.waitForFunction(() => {
    const r = document.querySelector('[data-testid=ba-outcome]').getBoundingClientRect()
    const b = document.querySelector('[data-testid=whatif-A-search]').getBoundingClientRect()
    return r.top > 52 && r.bottom < window.innerHeight && b.top > 52 && b.bottom < window.innerHeight
  })
  await laptop.context().close()
  pass(
    'V01: computed digest, three decision cards with labelled evidence, roles, holds and both fold targets',
  )

  // ---- Cross-channel evidence story -------------------------------------------------------
  await click(p, 'evidence-A')
  await t(p, 'evidence-map').waitFor()
  assert.deepEqual(
    await t(p, 'evidence-map')
      .locator('.map-group h4')
      .evaluateAll((a) => a.map((x) => x.textContent)),
    ['Paid Search', 'App stores', 'Paid Social', 'Market context'],
  )
  assert.match(
    await flat(t(p, 'tile-interest')),
    /Search interest index 100 → 145 \+45% Supports Measured · 8h old/,
  )
  assert.match(
    await flat(t(p, 'tile-ctr')),
    /1\.4% → 1\.4% no change Context only .*Stable\. Context only, not support\./,
  )
  assert.match(
    await flat(t(p, 'tile-calendar')),
    /Solstice Cup Confirmed · 17 Jan 2027, 19:00 CET Confirmed event Calendar/,
  )
  assert.match(await text(p, 'story-why'), /That is not proof of incremental acquisition\./)
  assert.match(
    await flat(panel(p).getByTestId('part-PPC')),
    /Verify the search theme and coverage behind the \+45% rise\./,
  )
  assert.doesNotMatch(await panel(p).innerText(), /\bR01\b|Review priority/)
  assert.ok((await panel(p).locator('.chart svg').count()) >= 3)
  await fits(p, 'Evidence')
  await shot(p, '02-evidence-story')
  await click(p, 'switch-scale-index-to-100')
  assert.match(await panel(p).innerText(), /indexed to its own reference \(100\) to compare direction only/)
  assert.match(await panel(p).innerText(), /review by 17 Jan · signal expires 18 Jan\. Human review only\./)
  await click(p, 'switch-comparison-previous-day')
  assert.match(await panel(p).innerText(), /for description only/)
  await click(p, 'switch-comparison-matching-weekdays')
  await click(p, 'tile-interest')
  const raw = saved.tables.ppc_daily.find((r) => r.scenario_id === 'A' && r.report_date === saved.report_day)
  assert.match(await p.locator('.raw-record').innerText(), new RegExp(raw.id))
  await click(p, 'tab-scoring')
  assert.match(await panel(p).innerText(), /Shared demand · rule R01/)
  assert.match(await panel(p).innerText(), /Review priority 100 \/ 100/)
  await click(p, 'tab-history')
  assert.match(await panel(p).innerText(), /No review logged/)
  await close(p)
  // The dialog removes its portal before focus is restored on the next task.
  await p.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'evidence-A')
  await click(p, 'evidence-B')
  assert.match(
    await text(p, 'illustration'),
    /1,250 visitors would be 400 downloads\. The demo shows 250, 150 below that reference\./,
  )
  assert.match(await text(p, 'illustration'), /not proven lost downloads or a predicted recovery/)
  assert.match(await flat(t(p, 'tile-release')), /v1 → v2 · page check unverified Possible explanation/)
  await close(p)
  await click(p, 'evidence-E')
  assert.match(await flat(t(p, 'tile-cost')), /Cost per verified acquisition Unavailable Withheld/)
  assert.match(await flat(t(p, 'tile-platform')), /Platform-reported events 91 Kept separate/)
  assert.match(
    await flat(panel(p).getByTestId('hold-line')),
    /On hold: Event mapping: FAIL\. 28 events apart \(28%\)\./,
  )
  await close(p)
  await click(p, 'run-day')
  assert.match(
    await text(p, 'run-result'),
    /^Simulated refresh 1 · report Fri 15 Jan · Data as of Sat 16 Jan, 08:00 local · 8 signals: 5 to review, 2 data issues, 1 watch only · .*Nothing is scheduled or live\.$/,
  )
  // The refresh line describes one scope. It must not linger with stale counts when the scope changes.
  await filter(p, 'market', 'UK')
  assert.equal(await t(p, 'run-result').count(), 0)
  await filter(p, 'market', 'All')
  assert.equal(await t(p, 'run-result').count(), 0)
  pass(
    'V02: evidence map by source, stance labels, reference illustration, rule ID only in Scoring, focus return',
  )

  // ---- My work: local review drafts -------------------------------------------------------
  await click(p, 'review-A')
  assert.match(await text(p, 'draft-summary'), /Check readiness for the Solstice Cup/)
  assert.match(await text(p, 'supporting'), /Paid Social · Sports[\s\S]*App Acquisition · ASO/)
  assert.equal(
    await t(p, 'input-next').inputValue(),
    'Verify the search theme and coverage behind the +45% rise.',
  )
  await save(p)
  assert.match(
    await text(p, 'saved-local'),
    /Saved as a local draft\. No message was sent and nobody was assigned/,
  )
  assert.match(await text(p, 'saved-local'), /not shared with teammates/)
  await click(p, 'go-to-board')
  assert.equal(await text(p, 'title-page'), 'My work')
  assert.match(await text(p, 'awaiting'), /Awaiting a decision\s*7/)
  assert.equal(
    await flat(t(p, 'work-strip')),
    '7 Awaiting a decision 1 Draft 0 In progress 0 Deferred 0 Closed',
  )
  // Straight after a save, My work opens on the saved draft, not on the waiting list above it.
  await p.waitForFunction(() => {
    const r = document
      .querySelector('[data-testid=lane-Drafts] [data-testid=review-A]')
      ?.getBoundingClientRect()
    return r && r.top >= 52 && r.bottom <= window.innerHeight
  })
  await click(p, 'jump-awaiting')
  await p.waitForFunction(() => {
    const r = document.getElementById('awaiting').getBoundingClientRect()
    return r.top >= 52 && r.top < 200
  })
  await click(p, 'jump-drafts')
  await p.waitForFunction(() => {
    const r = document.getElementById('saved-reviews').getBoundingClientRect()
    return r.top >= 52 && r.top < window.innerHeight - 200
  })
  assert.equal(await t(p, 'lane-Drafts').getByTestId('review-A').count(), 1)
  assert.match(
    await text(p, 'review-A'),
    /Draft[\s\S]*Check readiness for the Solstice Cup[\s\S]*Active today[\s\S]*PPC[\s\S]*1 entry/,
  )
  await p.waitForFunction(async (key) => {
    try {
      const handle = await (await navigator.storage.getDirectory()).getFileHandle(key)
      return JSON.parse(await (await handle.getFile()).text()).actions.some((a) => a.scenario_id === 'A')
    } catch {
      return false
    }
  }, file)
  assert.equal((await stored(p)).version, 1)
  await p.reload()
  await t(p, 'review-A').waitFor()
  assert.equal(await p.evaluate(() => window.scrollY), 0)
  await shot(p, '03-my-work', true)
  await nav(p, 'today')
  assert.match(await text(p, 'state-A'), /Draft · Paid Search · PPC · due 17 Jan/)
  assert.match(await cardA.innerText(), /Update review/)
  assert.match(
    await text(p, 'open-work'),
    /7 signals have no review yet[\s\S]*Draft[\s\S]*Check readiness for the Solstice Cup/,
  )
  await nav(p, 'actions')
  await decide(p, 'Deferred', 'Synthetic check: wait for the next search report.')
  assert.equal(await t(p, 'lane-Deferred').getByTestId('review-A').count(), 1)
  await decide(p, 'Resolved', 'Synthetic check: periods matched, no causal claim.')
  assert.equal(await t(p, 'lane-Closed').getByTestId('review-A').count(), 1)
  assert.match(await text(p, 'review-A'), /Resolved[\s\S]*3 entries/)
  // A closed review leaves the top three. The signal stays listed with its recorded status.
  await nav(p, 'today')
  assert.equal(await t(p, 'card-signal-A').count(), 0)
  assert.equal(await p.locator('article.decision').count(), 3)
  assert.match(await flat(t(p, 'row-signal-A')), /Resolved · Paid Search · PPC/)
  await click(p, 'run-day')
  await click(p, 'run-day')
  assert.match(await text(p, 'run-result'), /^Simulated refresh 2 .*no change since the last run/)
  await nav(p, 'actions')
  assert.equal(await t(p, 'review-A').count(), 1)
  // A measurement test is a separate, optional step.
  await click(p, 'tab-measurement-tests')
  await click(p, 'plan-first')
  assert.match(await panel(p).innerText(), /Plan a measurement test[\s\S]*Branded search/)
  await save(p)
  await click(p, 'review-done')
  assert.match(await p.locator('main').innerText(), /Difference in mature verified/)
  await click(p, 'tab-learning-log')
  assert.match(await p.locator('main').innerText(), /periods matched, no causal claim/)
  assert.match(await p.locator('main').innerText(), /Measurement test plan proposed\./)
  await click(p, 'tab-reviews')
  assert.equal(await p.locator('.task').count(), 2)
  await t(p, 'show-history').check()
  assert.equal(await p.locator('.task').count(), 6)
  assert.equal(await p.locator('.task').filter({ hasText: 'Example' }).count(), 4)
  const sample = p.locator('.task').filter({ hasText: 'Example' }).first()
  await sample.locator('button', { hasText: 'View original evidence' }).click()
  await t(p, 'evidence-map').waitFor()
  assert.match(await text(p, 'review-off'), /Outside the current brief/)
  assert.equal(await t(p, 'assign-review').count(), 0)
  await close(p)
  await t(p, 'show-history').uncheck()
  const reviews = await download(p, () => click(p, 'export-csv'))
  assert.match(reviews.name, /^synthetic-Reviews-2027-01-15\.csv$/)
  assert.match(reviews.data, /Synthetic check: periods matched, no causal claim\./)
  const briefFile = await download(p, () => click(p, 'download-brief'))
  assert.match(briefFile.name, /^synthetic-team-brief-2027-01-15\.txt$/)
  assert.ok(briefFile.data.startsWith('UA SIGNAL HUB · TEAM BRIEF · SYNTHETIC DATA · NOT CONNECTED\n'))
  assert.ok(briefFile.data.includes(DIGEST))
  assert.match(briefFile.data, /Review status: Resolved · Review by/)
  await click(p, 'copy-brief')
  await p.getByText('Team brief copied to the clipboard. Nothing was sent.').waitFor()
  assert.equal(await p.evaluate(() => navigator.clipboard.readText()), briefFile.data)
  pass(
    'V03: optional-note draft, required reasons, confirmed transitions, reload, one audit trail, test plan, brief and CSV',
  )

  // ---- Guided what-ifs --------------------------------------------------------------------
  await nav(p, 'today')
  await filter(p, 'market', 'Spain')
  assert.equal(await count(p, 'Review'), 3)
  await t(p, 'row-signal-A').locator('.story-row-main').click()
  await click(p, 'open-case')
  assert.equal(await text(p, 'title-page'), 'Scenario Lab')
  assert.equal(await t(p, 'tab-guided').getAttribute('aria-pressed'), 'true')
  assert.match(await text(p, 'lab-back'), /Back to Today’s brief/)
  assert.equal(await text(p, 'guided-headline'), 'Check readiness for the Solstice Cup')
  assert.match(await text(p, 'ba-after'), /No change applied yet/)
  // Every what-if button is visible without scrolling, and the computed outcome is brought into view.
  for (const id of ['whatif-A-search', 'whatif-A-stale']) {
    const r = await t(p, id).boundingBox()
    assert.ok(r.y > 52 && r.y + r.height < 900, id + ' above the fold')
  }
  await click(p, 'whatif-A-search')
  assert.equal(await text(p, 'ba-outcome'), 'Nothing requires attention now')
  await p.waitForFunction(() => {
    const r = document.querySelector('[data-testid=ba-outcome]').getBoundingClientRect()
    const b = document.querySelector('[data-testid=whatif-A-search]').getBoundingClientRect()
    return r.top > 52 && r.bottom < window.innerHeight && b.top > 52 && b.bottom < window.innerHeight
  })
  assert.match(await flat(t(p, 'ba-row-interest')), /Search interest index 100 145 110/)
  assert.match(await text(p, 'ba-after'), /Nothing requires attention/)
  assert.equal(
    await flat(t(p, 'applied-strip')),
    'What-if applied: changed inputs for 1 case. Results that depend on it are hypothetical until you undo it. Undo what-if',
  )
  assert.equal(await t(p, 'select-market').inputValue(), 'Spain')
  await shot(p, '04-guided-what-if', true)
  await nav(p, 'today')
  // The hypothetical follows the reader to Today, and says so there with its own undo.
  assert.match(await flat(t(p, 'applied-strip')), /^What-if applied: changed inputs for 1 case\./)
  assert.equal(await flat(t(p, 'reset-replay')), 'Undo what-if')
  assert.equal(await t(p, 'row-signal-A').count(), 0)
  assert.equal(await count(p, 'Review'), 2)
  await nav(p, 'lab')
  assert.equal(await t(p, 'whatif-A-search').getAttribute('aria-pressed'), 'true')
  await click(p, 'whatif-A-stale')
  assert.equal(await text(p, 'ba-outcome'), 'The review is replaced by a data issue')
  assert.match(await text(p, 'ba-after'), /Search data is late: do not read it as zero demand/)
  assert.match(await flat(t(p, 'ba-row-interest')), /100 145 N\/A/)
  await click(p, 'whatif-undo')
  assert.equal(await t(p, 'ba-outcome').count(), 0)
  await click(p, 'preset-store')
  await click(p, 'whatif-B-downloads')
  assert.equal(await text(p, 'ba-outcome'), 'Nothing requires attention now')
  assert.match(await flat(t(p, 'ba-row-conversion')), /Store page conversion 32% 20% 32%/)
  await click(p, 'preset-reports')
  await click(p, 'whatif-E-counts')
  assert.equal(await text(p, 'ba-outcome'), 'Still on hold')
  assert.match(await flat(t(p, 'ba-row-aligned')), /100 72 100/)
  assert.match(await flat(t(p, 'ba-row-cpqe')), /Cost per verified acquisition N\/A N\/A N\/A/)
  await shot(p, '05-guided-what-if-hold', true)
  await click(p, 'whatif-E-fix')
  assert.equal(await text(p, 'ba-outcome'), 'Nothing requires attention now')
  assert.match(await flat(t(p, 'ba-row-cpqe')), /€40 N\/A €40/)
  await click(p, 'preset-late')
  assert.match(await text(p, 'ba-before'), /Wait for the complete verified-outcome report/)
  await click(p, 'whatif-H2-publish')
  assert.equal(await text(p, 'ba-outcome'), 'Nothing requires attention now')
  assert.match(await flat(t(p, 'ba-row-cpqe')), /N\/A €47\.62/)
  assert.match(await text(p, 'report-line'), /Data as of Sat 16 Jan, 14:00/)
  assert.match(await text(p, 'lab-time'), /Report: Fri 15 Jan · Data as of Sat 16 Jan, 14:00 local/)
  // Guided steps never touch the filters or the mode. Going back restores what was there.
  assert.equal(await t(p, 'select-market').inputValue(), 'Spain')
  await click(p, 'lab-back')
  assert.equal(await text(p, 'title-page'), 'WHAT MATTERS TODAY')
  assert.equal(await count(p, 'Review'), 3)
  assert.match(await text(p, 'report-line'), /08:00/)
  assert.equal(await t(p, 'applied-strip').count(), 0)
  await click(p, 'reset-filters')
  assert.equal(await count(p, 'Review'), 5)
  pass('V04: guided what-ifs recompute each outcome, keep filters, and return to the starting point')

  // ---- All scenarios (advanced) -----------------------------------------------------------
  await nav(p, 'lab')
  await click(p, 'tab-all-scenarios')
  const lab = () => text(p, 'lab-result')
  const setRange = async (label, v) => {
    const input = p.getByRole('slider', { name: label, exact: true })
    await input.fill(String(v))
    await input.dispatchEvent('change')
  }
  await click(p, 'case-A')
  assert.equal(await text(p, 'lab-before'), 'Shared demand · Needs review')
  await setRange('Search interest index', 110)
  assert.equal(await text(p, 'lab-after'), 'Nothing requires attention')
  assert.match(await lab(), /Signal cleared/)
  await click(p, 'restore-inputs')
  await p.getByRole('switch', { name: 'Stale PPC feed' }).click()
  assert.equal(await text(p, 'lab-after'), 'Late or missing data · Data issue')
  assert.match(await lab(), /Paused until resolved: shared demand review/)
  await click(p, 'restore-inputs')
  await select(p, 'policy', 'UNKNOWN')
  assert.match(await lab(), /Policy review: UNKNOWN/)
  await click(p, 'preset-meeting')
  await click(p, 'case-B')
  await button(p, 'Set to 400')
  assert.match(await lab(), /Signal cleared/)
  assert.match(await lab(), /32%/)
  await click(p, 'case-C')
  await button(p, 'Set to 2,016')
  assert.match(await lab(), /Signal cleared/)
  await click(p, 'variant-C2')
  assert.match(await text(p, 'lab-after'), /Funnel quality · Needs review/)
  assert.match(await lab(), /20% to 10%/)
  assert.match(await p.locator('main').innerText(), /Isolated replay\. Only case C2 is loaded/)
  await click(p, 'show-all-cases')
  await click(p, 'case-D')
  await button(p, 'Set to 80')
  assert.equal(await text(p, 'lab-after'), 'Late or missing data · Data issue')
  await click(p, 'case-E')
  assert.match(await lab(), /N\/A/)
  await click(p, 'repair-mapping')
  assert.match(await lab(), /€40/)
  assert.match(await lab(), /Signal cleared/)
  await click(p, 'case-F')
  await button(p, 'Restore complete PPC row')
  assert.match(await lab(), /Signal cleared/)
  await click(p, 'variant-F2')
  assert.match(await lab(), /Android unknown/)
  assert.match(await lab(), /Paused until resolved: shared demand review/)
  await click(p, 'show-all-cases')
  await click(p, 'case-G')
  await p.getByRole('switch', { name: 'Mature cohort' }).click()
  assert.equal(await text(p, 'lab-after'), 'Late or missing data · Data issue')
  await click(p, 'case-H')
  assert.equal(await text(p, 'lab-after'), 'Small sample · Watch only')
  await click(p, 'variant-H2')
  assert.equal(await text(p, 'lab-after'), 'Late or missing data · Data issue')
  assert.doesNotMatch(await lab(), /\b84\b/)
  await t(p, 'lab-result').getByRole('button', { name: 'See evidence' }).click()
  await click(p, 'assign-review')
  await t(p, 'input-reason').fill('Check the release window.')
  await save(p)
  await click(p, 'review-done')
  await button(p, 'Advance to 14:00')
  assert.match(await lab(), /Late report received/)
  assert.match(await lab(), /\b84\b/)
  await nav(p, 'data')
  const later = JSON.parse((await download(p, () => click(p, 'download-json'))).data)
  assert.equal(later.tables.signals.length, 1)
  assert.equal(later.tables.signals[0].status, 'SUPERSEDED')
  assert.equal(later.tables.actions.length, 1)
  assert.equal(later.tables.actions[0].signal_id, later.tables.signals[0].id)
  await nav(p, 'lab')
  await button(p, 'Return to 08:00')
  assert.doesNotMatch(await lab(), /\b84\b/)
  await click(p, 'preset-baseline')
  await nav(p, 'today')
  assert.equal(
    await text(p, 'digest'),
    'No material changes detected in this scope. Nothing needs a decision today.',
  )
  assert.deepEqual(
    [
      await count(p, 'Review'),
      await count(p, 'Integrity'),
      await count(p, 'Watch'),
      await count(p, 'sources'),
    ],
    [0, 0, 0, 5],
  )
  assert.equal(await p.locator('article.decision').count(), 0)
  assert.match(await p.locator('main').innerText(), /No material changes detected/)
  await shot(p, '06-normal-baseline')
  await click(p, 'reset-replay')
  assert.equal(await count(p, 'Review'), 5)
  await nav(p, 'lab')
  // Reset puts the report day, inputs and filters back. Saved reviews and their history stay.
  const kept = (await stored(p)).actions.map((a) => a.action_id + ':' + a.history.length).sort()
  assert.ok(kept.length >= 2)
  await click(p, 'lab-reset')
  assert.match(await panel(p).innerText(), /Saved reviews and test\s+plans are kept\./)
  await button(p, 'Reset filters and inputs')
  await nav(p, 'today')
  assert.equal(await text(p, 'digest'), DIGEST)
  await p.waitForFunction(() => !document.querySelector('[data-testid=applied-strip]'))
  assert.deepEqual((await stored(p)).actions.map((a) => a.action_id + ':' + a.history.length).sort(), kept)
  pass(
    'V05: all cases A to I, C2, F2 and H2 recompute, no look-ahead, stable supersession, zero baseline alerts, reset',
  )

  // ---- Scope, roles, replay and exports ---------------------------------------------------
  await filter(p, 'role', 'Sports')
  assert.match(
    await flat(t(p, 'your-day')),
    /As Paid Social · Sports you support four of the four signals in view\.$/,
  )
  assert.match(
    await flat(cardB.getByTestId('part-Sports')),
    /^Your part Support Paid Social · Sports: Confirm your traffic to this page is measured on the same dates\..*Why you: Your campaigns send visitors to this page/i,
  )
  assert.equal(await cardB.locator('.part').first().getAttribute('data-testid'), 'part-Sports')
  assert.match(
    await flat(cardB.getByTestId('part-ASO')),
    /^Lead App Acquisition · ASO: Review the iOS release/i,
  )
  // Sports does not own the search feed. The late search source behind its signals stays listed.
  assert.match(await flat(t(p, 'source-Paid Search')), /1 late/)
  assert.match(await flat(t(p, 'source-Paid Social')), /yours/i)
  assert.match(await text(p, 'source-health'), /All sources behind the signals in view are listed/)
  await shot(p, '07-role-view-sports')
  await filter(p, 'role', 'Gaming')
  assert.deepEqual(
    [await count(p, 'Review'), await count(p, 'Integrity'), await count(p, 'Watch')],
    [2, 1, 0],
  )
  assert.equal(await t(p, 'switch-role-view-mine').getAttribute('aria-pressed'), 'true')
  await click(p, 'switch-role-view-related')
  assert.equal(await count(p, 'Watch'), 1)
  assert.match(await flat(t(p, 'row-signal-H')), /Watch only/)
  await p.reload()
  assert.equal(await t(p, 'select-role').inputValue(), 'Gaming')
  assert.equal(await count(p, 'Watch'), 0)
  // With only a role chosen there is nothing to reset: the role chip itself leads back to the whole team.
  assert.equal(await t(p, 'reset-filters').count(), 0)
  await click(p, 'chip-filter-role')
  assert.equal(await t(p, 'select-role').inputValue(), 'All')
  await filter(p, 'market', 'Spain')
  await filter(p, 'product', 'Sports')
  await filter(p, 'role', 'ASO')
  assert.equal((await count(p, 'Review')) + (await count(p, 'Integrity')) + (await count(p, 'Watch')), 1)
  await filter(p, 'role', 'All')
  await p.reload()
  assert.equal((await count(p, 'Review')) + (await count(p, 'Integrity')) + (await count(p, 'Watch')), 2)
  await filter(p, 'report-date', '2027-01-08')
  assert.equal(await p.locator('article.decision').count(), 0)
  assert.match(await text(p, 'report-line'), /Report: Fri 8 Jan ·\s*Data as of Sat 9 Jan, 08:00/)
  await filter(p, 'report-date', '2027-01-15')
  await nav(p, 'data')
  assert.match(await text(p, 'back-today'), /Back to today’s brief/)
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
  await click(p, 'back-today')
  assert.equal(await text(p, 'title-page'), 'WHAT MATTERS TODAY')
  pass(
    'V06: role views with lead and support, related signals, relevant source health, scope, replay date and data exports',
  )

  // ---- Explore, compare, market and channels ----------------------------------------------
  await click(p, 'queue-Integrity')
  assert.equal(await text(p, 'title-page'), 'Explore signals')
  assert.equal(await p.locator('.story-row').count(), 2)
  await click(p, 'queue-All')
  assert.match(await text(p, 'signal-count'), /^8 of 8 signals/)
  await t(p, 'search-search-signals').fill('solstice')
  assert.equal(await p.locator('.story-row').count(), 1)
  await t(p, 'search-search-signals').fill('EVENT_A')
  assert.equal(await p.locator('.story-row').count(), 1)
  await click(p, 'clear-filters')
  await select(p, 'signal-type', 'Store conversion')
  assert.deepEqual(await p.locator('.story-row').evaluateAll((a) => a.map((x) => x.dataset.testid)), [
    'row-signal-B',
  ])
  await select(p, 'signal-type', 'All')
  await select(p, 'review-status', 'Resolved')
  assert.deepEqual(await p.locator('.story-row').evaluateAll((a) => a.map((x) => x.dataset.testid)), [
    'row-signal-A',
  ])
  await click(p, 'clear-filters')
  const list = await download(p, () => click(p, 'export-signals'))
  assert.match(list.data, /Check readiness for the Solstice Cup/)
  assert.match(list.data, /R01/)
  await click(p, 'row-signal-B')
  await t(p, 'evidence-map').waitFor()
  await close(p)
  await fits(p, 'Explore')
  await click(p, 'tab-compare-metrics')
  assert.match(p.url(), atRoute('matrix'))
  assert.equal(await t(p, 'matrix').locator('tbody tr').count(), 9)
  assert.match(await flat(t(p, 'matrix-row-A')), /Search interest 100 → 145 \+45% Supports/)
  assert.match(await flat(t(p, 'matrix-row-I')), /No signal/)
  await t(p, 'matrix-metric-social').selectOption('frequency')
  assert.match(await flat(t(p, 'matrix-row-A')), /2× → 2× no change Context only/)
  await click(p, 'matrix-auto')
  assert.match(await flat(t(p, 'matrix-row-A')), /Link CTR 1\.4% → 1\.4% no change Context only/)
  const grid = await download(p, () => click(p, 'export-matrix'))
  assert.ok(
    grid.data
      .split('\r\n')[0]
      .endsWith(
        '"data_kind","market","product","theme","theme_key","report_date","source_group","metric","values","change","classification","signal","rule"',
      ),
  )
  assert.ok(grid.data.trim().split('\r\n').length > 45)
  assert.ok(
    grid.data.includes(
      '"synthetic","Spain","Sports","Solstice Cup","EVENT_A","2027-01-15","Paid Search","Search interest","100 → 145","\'+45%","Supports","Check readiness for the Solstice Cup","R01"',
    ),
    grid.data.split('\r\n').slice(1, 4).join(' | '),
  )
  await click(p, 'matrix-open-A')
  await t(p, 'evidence-map').waitFor()
  await close(p)
  await fits(p, 'Compare metrics')
  await nav(p, 'market')
  assert.equal(await text(p, 'title-page'), 'Market & channels')
  assert.equal(
    await t(p, 'events').locator('[data-testid^=event-]:not([data-testid^=event-signal])').count(),
    2,
  )
  assert.match(
    await flat(t(p, 'event-A')),
    /17 Jan 2027, 19:00 CET.*Solstice Cup.*Check readiness for the Solstice Cup.*Confirmed/,
  )
  await click(p, 'event-signal-A')
  await t(p, 'evidence-map').waitFor()
  await close(p)
  await t(p, 'event-A').getByRole('button', { name: 'Open calendar record for Solstice Cup' }).click()
  assert.match(await panel(p).innerText(), /Solstice Cup/)
  await close(p)
  await t(p, 'events-all').check()
  assert.equal(
    await t(p, 'events').locator('[data-testid^=event-]:not([data-testid^=event-signal])').count(),
    9,
  )
  assert.equal(await t(p, 'estimates').locator('tbody tr').count(), 1)
  await t(p, 'estimates-all').check()
  assert.equal(await t(p, 'estimates').locator('tbody tr').count(), 9)
  assert.match(await text(p, 'estimates'), /Modeled, not actual installs, spend or results/)
  await fits(p, 'Market context')
  await click(p, 'tab-channel-dashboards')
  assert.match(p.url(), atRoute('channels'))
  assert.match(await text(p, 'role-brief'), /What this role contributes[\s\S]*What others need from you/)
  assert.match(await flat(t(p, 'asks-A')), /Check your event calendar.*You support Paid Search · PPC/i)
  assert.ok((await t(p, 'own-metrics').locator('[data-testid^=own-]').count()) >= 3)
  for (const tab of ['gaming', 'ppc', 'aso', 'sports']) {
    await click(p, 'tab-' + tab)
    assert.ok((await t(p, 'own-metrics').locator('[data-testid^=own-]').count()) >= 3, tab)
  }
  await click(p, 'tab-aso')
  await click(p, 'switch-operating-system-android')
  assert.match(await text(p, 'own-metrics'), /Android/)
  await t(p, 'channel-details').locator('summary').click()
  assert.ok(await p.locator('main .chart .data-mark').count())
  await fits(p, 'Channel dashboards')
  await p.context().close()
  for (const [hash, title, tab] of [
    ['#/channels', 'Market & channels', 'tab-channel-dashboards'],
    ['#/matrix', 'Explore signals', 'tab-compare-metrics'],
    ['#/market', 'Market & channels', 'tab-market-context'],
    ['#/signals', 'Explore signals', 'tab-signal-stories'],
    ['#/nowhere', 'WHAT MATTERS TODAY', null],
  ]) {
    const old = await open(1440, 900, { hash })
    assert.equal(await text(old, 'title-page'), title)
    if (tab) assert.equal(await t(old, tab).getAttribute('aria-pressed'), 'true')
    await old.context().close()
  }
  pass(
    'V07: readable signal filters, compare metrics with CSV, market context, role dashboards and all earlier routes',
  )

  // ---- The 90-second demo -----------------------------------------------------------------
  const demo = await open()
  await filter(demo, 'market', 'UK')
  assert.equal(await count(demo, 'Review'), 1)
  await click(demo, 'start-tour')
  assert.equal(await text(demo, 'tour-title'), 'Two independent sources see the same change')
  assert.match(await text(demo, 'tour'), /90-SECOND DEMO · STEP 1 OF 3/i)
  assert.equal(await t(demo, 'select-market').inputValue(), 'All')
  assert.equal(await t(demo, 'review-A').count(), 0)
  assert.equal(await t(demo, 'whatif-A').count(), 0)
  assert.ok(await t(demo, 'tour-back').isDisabled())
  await click(demo, 'whatif-A-search')
  assert.equal(await text(demo, 'ba-outcome'), 'Nothing requires attention now')
  await fits(demo, 'Demo step 1')
  await shot(demo, '08-demo-step-1')
  await click(demo, 'evidence-A')
  assert.match(await text(demo, 'review-off'), /Reviews are switched off during the demo/)
  assert.equal(await t(demo, 'assign-review').count(), 0)
  await close(demo)
  await click(demo, 'tour-next')
  assert.equal(await text(demo, 'tour-title'), 'More visitors, but fewer of them download')
  assert.equal(await t(demo, 'ba-outcome').count(), 0)
  await click(demo, 'whatif-B-downloads')
  assert.equal(await text(demo, 'ba-outcome'), 'Nothing requires attention now')
  await click(demo, 'tour-back')
  assert.equal(await text(demo, 'tour-title'), 'Two independent sources see the same change')
  assert.equal(await t(demo, 'ba-outcome').count(), 0)
  await click(demo, 'tour-next')
  await click(demo, 'tour-next')
  assert.equal(await text(demo, 'tour-title'), 'When evidence is missing, there is no recommendation')
  await click(demo, 'whatif-A-stale')
  assert.equal(await text(demo, 'ba-outcome'), 'The review is replaced by a data issue')
  assert.match(await text(demo, 'ba-after'), /On hold: Paid Search: 60h old, above the 36h limit\./)
  // Nothing from the demo is written to storage.
  const during = await stored(demo)
  assert.ok(
    !during || (during.settings.filters.market === 'UK' && Object.keys(during.settings.tweaks).length === 0),
  )
  await click(demo, 'tour-finish')
  assert.equal(await text(demo, 'title-page'), 'WHAT MATTERS TODAY')
  assert.equal(await t(demo, 'select-market').inputValue(), 'UK')
  assert.equal(await count(demo, 'Review'), 1)
  assert.equal(await t(demo, 'applied-strip').count(), 0)
  await click(demo, 'start-tour')
  await click(demo, 'whatif-A-search')
  await click(demo, 'tour-exit')
  assert.equal(await t(demo, 'tour').count(), 0)
  assert.equal(await t(demo, 'select-market').inputValue(), 'UK')
  await click(demo, 'start-tour')
  await demo.reload()
  await demo.locator('main h1').first().waitFor()
  assert.equal(await t(demo, 'tour').count(), 0)
  assert.equal(await t(demo, 'select-market').inputValue(), 'UK')
  await nav(demo, 'actions')
  assert.match(await text(demo, 'awaiting'), /Awaiting a decision\s*3/)
  assert.equal(await demo.locator('.task').count(), 0)
  await click(demo, 'guide')
  assert.match(await panel(demo).innerText(), /Demo guide/)
  await click(demo, 'guide-tour')
  assert.equal(await text(demo, 'tour-title'), 'Two independent sources see the same change')
  await nav(demo, 'signals')
  assert.equal(await t(demo, 'select-market').inputValue(), 'UK')
  await demo.context().close()
  pass(
    'V08: 90-second demo with Back, Next and Exit, computed outcomes, no reviews, nothing saved, settings restored',
  )

  // ---- Responsive layouts and keyboard ----------------------------------------------------
  for (const [w, h] of [
    [1440, 900],
    [1280, 720],
    [1024, 768],
    [760, 900],
    [375, 812],
    [320, 720],
  ]) {
    const view = await open(w, h)
    for (const k of ['today', 'signals', 'actions', 'market', 'lab', 'data']) {
      await nav(view, k)
      await fits(view, w + ' ' + k)
      if (k === 'today') {
        await click(view, 'evidence-A')
        await t(view, 'evidence-map').waitFor()
        await fits(view, w + ' evidence')
        await close(view)
        await click(view, 'review-B')
        await fits(view, w + ' review form')
        await close(view)
        if (w === 375) {
          await view.evaluate(() => {
            document.activeElement?.blur()
            window.scrollTo(0, 0)
          })
          await shot(view, '09-phone-today')
        }
      }
      if (k === 'signals') {
        await click(view, 'tab-compare-metrics')
        await fits(view, w + ' compare')
      }
      if (k === 'market') {
        await click(view, 'tab-channel-dashboards')
        await fits(view, w + ' channels')
      }
      if (k === 'lab') {
        await click(view, 'whatif-A-stale')
        await fits(view, w + ' guided')
        await click(view, 'tab-all-scenarios')
        await click(view, 'case-D')
        await fits(view, w + ' D')
        await click(view, 'preset-meeting')
      }
    }
    await nav(view, 'today')
    await click(view, 'start-tour')
    await click(view, 'whatif-A-search')
    // The computed outcome is brought into view together with Back and Next at every size.
    await view.waitForFunction(() => {
      const out = document.querySelector('.tour .ba-result').getBoundingClientRect()
      const next = document.querySelector('[data-testid=tour-next]').getBoundingClientRect()
      return out.top >= 0 && next.top >= out.top && next.bottom <= window.innerHeight + 1
    })
    await fits(view, w + ' demo')
    await click(view, 'tour-exit')
    await view.context().close()
    pass(
      'V09: ' + w + ' × ' + h + ' navigation, cards, drawers, lab and demo fit without horizontal overflow',
    )
  }
  const keys = await open(1280, 720)
  await keys.keyboard.press('Tab')
  assert.equal(await keys.evaluate(() => document.activeElement.textContent.trim()), 'Skip to content')
  await keys.keyboard.press('Enter')
  assert.equal(await keys.evaluate(() => document.activeElement.id), 'workspace')
  await t(keys, 'evidence-A').focus()
  await keys.keyboard.press('Enter')
  await t(keys, 'evidence-map').waitFor()
  assert.equal(
    await keys.evaluate(() => !!document.activeElement.closest('[data-testid=detail-panel]')),
    true,
  )
  await keys.locator('.drawer-body').evaluate((e) => e.scrollTo(0, 400))
  await click(keys, 'tab-scoring')
  assert.equal(await keys.locator('.drawer-body').evaluate((e) => e.scrollTop), 0)
  await keys.evaluate(() => window.scrollTo(0, 0))
  await close(keys)
  await keys.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'evidence-A')
  await keys.context().close()
  pass(
    'V10: skip link, keyboard open and close, focus stays in the drawer and returns, drawer scroll resets per tab',
  )

  // ---- Offline file, no animation frames, damaged storage ---------------------------------
  const blocked = await open(1440, 900, { noFrame: true })
  assert.equal(await blocked.locator('article.decision').count(), 3)
  await click(blocked, 'evidence-A')
  await t(blocked, 'evidence-map').waitFor()
  assert.ok((await panel(blocked).locator('.chart').count()) >= 3)
  assert.ok((await panel(blocked).locator('.chart .data-mark').count()) >= 3)
  await close(blocked)
  await nav(blocked, 'market')
  await click(blocked, 'tab-channel-dashboards')
  await t(blocked, 'channel-details').locator('summary').click()
  assert.ok((await blocked.locator('main .chart .data-mark').count()) > 0)
  await blocked.context().close()
  const off = await open(1440, 900, { local: true })
  assert.equal(await text(off, 'digest'), DIGEST)
  await click(off, 'review-A')
  await t(off, 'input-reason').fill('Offline tab test.')
  await save(off)
  await click(off, 'review-done')
  await off.reload()
  assert.match(await text(off, 'state-A'), /Draft/)
  await click(off, 'start-tour')
  await click(off, 'whatif-A-search')
  assert.equal(await text(off, 'ba-outcome'), 'Nothing requires attention now')
  await off.context().close()
  pass('V11: single HTML file works offline, without animation frames, with reloadable tab state')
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
  await filter(damage, 'market', 'UK')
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
  pass('V12: damaged saved data stays untouched until an explicit archive')
  // ---- First-use clarity ------------------------------------------------------------------
  // Each check answers a question a first-time reader raised in the independent first-use review.
  {
    const first = await open(1280, 720)
    const within = (page, id) =>
      page.evaluate((id) => {
        const r = document.querySelector('[data-testid="' + id + '"]').getBoundingClientRect()
        return r.top >= 52 && r.bottom <= window.innerHeight
      }, id)
    // After a change: the outcome starts below the header and the given button ends above the fold.
    const inView = (id) => {
      const out = document.querySelector('.tour .ba-result').getBoundingClientRect()
      const next = document.querySelector('[data-testid=' + id + ']').getBoundingClientRect()
      return out.top >= 52 && next.top >= out.top && next.bottom <= window.innerHeight
    }
    const badge = (page) => t(page, 'nav-signals').locator('strong')
    // "Today" carries its date, and the comparison behind each pair of numbers is named once.
    assert.equal(await text(first, 'today-date'), 'SAT 16 JAN')
    assert.equal(
      await t(first, 'today-date').getAttribute('title'),
      'Today in this demo is Sat 16 Jan 2027, read at 08:00 local. The numbers are the complete report for Fri 15 Jan 2027.',
    )
    assert.equal(await flat(t(first, 'card-signal-A').getByTestId('versus')), 'usual Friday → Fri 15 Jan')
    assert.equal(await t(first, 'card-signal-E').getByTestId('versus').count(), 0)
    // The legend uses the same four groups as the tags, and defines the strength labels beside them.
    assert.equal(
      await flat(t(first, 'stance-legend').locator('p').first()),
      'Reading the tags: Supports moved the way the pattern describes Contrast did not follow, or does not match Context only steady or for reference, so not support Late or not usable late, failed or too small: unknown, never read as zero The colour and icon show the group. The words on a tag say what was found.',
    )
    assert.equal(
      await flat(t(first, 'strength-legend')),
      'Evidence strength: Strong independent measured sources agree Moderate one source, an estimate or no comparison group Weak sample too small to read On hold required data is late or failed a check It describes data quality, not expected results.',
    )
    assert.equal(
      await flat(t(first, 'status-legend')),
      'Card status: Needs review a change that met its rule, for a person to check Data issue late or conflicting data puts a metric on hold Watch only too little data to judge, so no action yet',
    )
    assert.match(
      await t(first, 'card-signal-A').locator('.decision-body h4 .hint').getAttribute('aria-label'),
      /^Each row is one source’s own metric: its usual level for this weekday, then the report day\./,
    )
    assert.match(
      await flat(first.locator('.endline')),
      /^The usual Friday is the median of the last four matching weekdays\. .* are fictional brands, and themes such as .* are fictional\./,
    )
    // Counts on the page agree with each other, and the two buttons say what they do.
    assert.equal(await count(first, 'Integrity'), 2)
    assert.match(
      await flat(t(first, 'data-issues').locator('h2')),
      /^More data issues 1 of 2 The other one is in the cards above\. These block the affected metrics/,
    )
    assert.equal(
      await flat(t(first, 'other-developments').locator('h2')),
      'Other signals 4 3 to review, 1 watch only. Lower priority than the cards above.',
    )
    assert.match(
      await flat(t(first, 'open-work')),
      /Next confirmed event: Ridge Series .* same scope as a signal above/,
    )
    assert.equal(await flat(t(first, 'start-tour')), 'Start 90-second demo')
    assert.equal(await flat(t(first, 'run-day')), 'Refresh demo brief')
    // The role is asked for up front, on the title line, and one click answers it.
    assert.deepEqual(await t(first, 'role-ask').locator('button').allInnerTexts(), [
      'Paid Social · Sports',
      'Paid Social · Gaming',
      'PPC',
      'ASO',
      'Measurement',
    ])
    assert.equal(
      await first.evaluate(() => {
        const mid = (id) => {
          const r = document.querySelector('[data-testid=' + id + ']').getBoundingClientRect()
          return r.top + r.height / 2
        }
        return Math.abs(mid('role-ask') - mid('title-page')) < 12
      }),
      true,
      'title, date and role prompt share one line at 1280 × 720',
    )
    await click(first, 'role-ask-Sports')
    assert.equal(await t(first, 'select-role').inputValue(), 'Sports')
    assert.equal(await t(first, 'role-ask').count(), 0)
    assert.match(await flat(t(first, 'your-day')), /you support four of the four signals in view\.$/)
    // Both role views are counted, so an unchanged list is explained before the click.
    assert.equal(await flat(t(first, 'switch-role-view-mine')), 'My responsibilities (4)')
    assert.equal(await flat(t(first, 'switch-role-view-related')), 'All related signals (same 4)')
    // The role is a point of view, not a filter: Reset filters clears the scope and keeps the role.
    assert.equal(await t(first, 'reset-filters').count(), 0)
    await filter(first, 'market', 'UK')
    assert.equal(
      await flat(t(first, 'context-bar').locator('.scope-chips')),
      'Working as: Paid Social · Sports Market: UK Reset filters',
    )
    assert.equal(
      await t(first, 'reset-filters').getAttribute('title'),
      'Clears market, product and report day. Your role stays, and a what-if has its own undo.',
    )
    await click(first, 'reset-filters')
    assert.equal(await t(first, 'select-market').inputValue(), 'All')
    assert.equal(await t(first, 'select-role').inputValue(), 'Sports')
    assert.match(
      await flat(t(first, 'source-Market context')),
      /^Market context yours event calendar only oldest/i,
    )
    assert.match(await flat(t(first, 'source-Paid Social')), /^Paid Social yours oldest/i)
    // A row that states an age limit is not a comparison with the usual weekday, so it has no arrow.
    const late = t(first, 'card-signal-F').getByTestId('chip-source-ppc')
    assert.equal(await flat(late), 'Paid Search Search data age 60h old limit 36h Late data')
    assert.equal(await late.locator('.chip-ref').count(), 0)
    // The comparison label sits under that row, directly above the first row it applies to.
    assert.deepEqual(
      await t(first, 'card-signal-F')
        .locator('.chips-grid > *')
        .evaluateAll((a) => a.map((x) => x.dataset.testid)),
      ['chip-source-ppc', 'versus', 'chip-visitors', 'chip-ctr'],
    )
    assert.equal(await t(first, 'card-signal-F').locator('h4').getByTestId('versus').count(), 0)
    assert.equal(await t(first, 'card-signal-A').locator('h4').getByTestId('versus').count(), 1)
    // The demo keeps the chosen role, and a hypothetical does not move the navigation count.
    assert.equal(await badge(first).innerText(), '4')
    await click(first, 'start-tour')
    assert.equal(await t(first, 'select-role').inputValue(), 'Sports')
    assert.equal(await badge(first).innerText(), '4')
    assert.equal(await t(first, 'context-bar').count(), 0)
    assert.match(
      await flat(t(first, 'tour').getByTestId('part-Sports')),
      /^Your part Support Paid Social · Sports: Check your event calendar/i,
    )
    assert.match(await text(first, 'tour-note'), /every market and product, read as Paid Social · Sports\./)
    assert.equal(await text(first, 'tour-original'), 'This card stays on the original evidence')
    // On a laptop screen the button is visible, and the outcome and Next are both in view after the click.
    assert.ok(await within(first, 'whatif-A-search'), 'what-if button above the fold in the demo')
    assert.ok(await within(first, 'tour-next'), 'Next above the fold before any change')
    assert.match(
      await flat(t(first, 'tour-try')),
      /reruns the rules, so the result is computed, not scripted\./,
    )
    await click(first, 'whatif-A-search')
    await first.waitForFunction(inView, 'tour-next')
    // The outcome is a sentence about the value that changed, with the condition in plain words.
    // Back and Next sit directly under it.
    assert.equal(
      await flat(first.locator('.ba-result')),
      'Nothing requires attention now Search interest index: now 110, +10% against the usual Friday (100). It was 145, +45%. This review needs search interest at least 25% above the usual level, so the two sources no longer agree. Back Next: More visitors, but fewer of them download',
    )
    assert.equal(
      await flat(t(first, 'ba-before').locator('.mini-part')),
      'Your part (support): Check your event calendar and that approved creative, QA and measurement are ready.',
    )
    assert.equal(await flat(first.locator('.changes-table thead')), 'Evidence Usual Friday Before After')
    assert.equal(await badge(first).innerText(), '4')
    assert.equal(await t(first, 'applied-strip').count(), 0)
    await click(first, 'tour-next')
    await click(first, 'tour-next')
    assert.ok(await within(first, 'whatif-A-stale'))
    await click(first, 'whatif-A-stale')
    // When a source is late, the card that replaces the review names who fixes it and the reader's part.
    assert.equal(await flat(t(first, 'ba-after').getByTestId('mini-lead')), 'Lead: Paid Search · PPC')
    assert.equal(
      await flat(t(first, 'ba-after').locator('.mini-part')),
      'Your part (support): Hold conclusions that depend on search demand for this scope.',
    )
    assert.equal(
      await flat(first.locator('.ba-result')),
      'The review is replaced by a data issue No recommendation is made from unavailable data. Paid Search: 60h old, above the 36h limit. Paid Search · PPC leads the fix. Back Return to Today’s brief',
    )
    await first.waitForFunction(inView, 'tour-finish')
    await click(first, 'tour-exit')
    assert.equal(await t(first, 'select-role').inputValue(), 'Sports')
    assert.equal(await badge(first).innerText(), '4')
    // A role picked inside the demo is a real choice and survives the exit. Other filters come back.
    await filter(first, 'role', 'All')
    await filter(first, 'market', 'UK')
    await click(first, 'start-tour')
    assert.equal(await t(first, 'select-market').inputValue(), 'All')
    assert.equal(await t(first, 'tour').getByTestId('role-ask').locator('button').count(), 5)
    await click(first, 'role-ask-Gaming')
    assert.equal(await t(first, 'tour').getByTestId('role-ask').count(), 0)
    assert.equal(
      await flat(t(first, 'tour').getByTestId('part-none')),
      'No check for Paid Social · Gaming here. This Sports case is outside your product area.',
    )
    await click(first, 'tour-exit')
    assert.equal(await t(first, 'select-role').inputValue(), 'Gaming')
    assert.equal(await t(first, 'select-market').inputValue(), 'UK')
    await filter(first, 'market', 'All')
    assert.equal(await flat(t(first, 'switch-role-view-mine')), 'My responsibilities (3)')
    assert.equal(await flat(t(first, 'switch-role-view-related')), 'All related signals (4)')
    await filter(first, 'role', 'All')
    assert.equal(await t(first, 'tour').count(), 0)
    // Scenario Lab: a hold that stays says what still blocks it, a separate example is labelled as one,
    // and a what-if that moves the read time marks the header so it is not taken for the real brief.
    await nav(first, 'lab')
    assert.equal(await text(first, 'guided-eyebrow'), 'IN TODAY’S BRIEF · ORIGINAL EVIDENCE')
    await click(first, 'preset-reports')
    await click(first, 'whatif-E-counts')
    assert.equal(
      await flat(first.locator('.ba-result')),
      'Still on hold Gap between the two reports: now 0%. It was 28%. Still blocked by: Event mapping: FAIL. A hold clears only when every check passes.',
    )
    await click(first, 'preset-late')
    assert.equal(await text(first, 'guided-eyebrow'), 'A SEPARATE EXAMPLE, NOT IN TODAY’S BRIEF')
    const moved = () => t(first, 'report-line').evaluate((e) => e.classList.contains('moved'))
    assert.equal(await moved(), false)
    assert.equal(await flat(t(first, 'whatif-H2-publish')), 'Simulate the 14:00 report arriving')
    await click(first, 'whatif-H2-publish')
    assert.equal(await moved(), true)
    assert.equal(
      await t(first, 'report-line').getAttribute('title'),
      'What-if: the same report read at 14:00 instead of 08:00. Undo the what-if to go back.',
    )
    assert.equal(await flat(t(first, 'lab-restore')), 'Restore meeting demo')
    assert.equal(await flat(t(first, 'lab-reset')), 'Reset filters and inputs')
    assert.match(
      await flat(t(first, 'lab-time')),
      /Restore meeting demo undoes what-ifs and keeps your filters\. Reset also clears the filters\. Saved reviews are never deleted\.$/,
    )
    // The hypothetical is labelled on every screen it reaches, with an undo that says what it undoes.
    await nav(first, 'today')
    assert.equal(await moved(), true)
    assert.equal(
      await flat(t(first, 'applied-strip')),
      'What-if applied: changed inputs for 1 case, read at 14:00 instead of 08:00. Results that depend on it are hypothetical until you undo it. Undo what-if',
    )
    await click(first, 'reset-replay')
    assert.equal(await t(first, 'applied-strip').count(), 0)
    assert.equal(await moved(), false)
    assert.equal(
      await flat(t(first, 'report-line')),
      'Report: Fri 15 Jan · Data as of Sat 16 Jan, 08:00 local',
    )
    await nav(first, 'lab')
    await click(first, 'preset-late')
    await click(first, 'whatif-H2-publish')
    assert.equal(await moved(), true)
    await click(first, 'lab-restore')
    assert.equal(await moved(), false)
    assert.equal(await t(first, 'applied-strip').count(), 0)
    // Today and Market & channels describe the same event the same way.
    await nav(first, 'market')
    assert.match(
      await flat(t(first, 'event-F')),
      /Ridge Series Same scope: Search data is late: do not read it as zero demand Confirmed/,
    )
    assert.doesNotMatch(await flat(t(first, 'event-A')), /Same scope/)
    await t(first, 'events-all').check()
    assert.match(await flat(t(first, 'event-I')), /Orbit Showcase I No signal in this scope/)
    // Evidence: the comparison and the tags are defined where they are used, and the analyst tab maps
    // its technical words to the plain ones.
    await nav(first, 'today')
    await click(first, 'evidence-A')
    assert.equal(await flat(t(first, 'evidence-map').getByTestId('versus')), 'usual Friday → Fri 15 Jan')
    assert.equal(await t(first, 'evidence-map').getByTestId('stance-legend').count(), 1)
    assert.equal(await t(first, 'evidence-map').getByTestId('status-legend').count(), 0)
    await click(first, 'tab-scoring')
    assert.match(
      await flat(t(first, 'scoring-intro')),
      /“baseline” and “reference” both mean the usual Friday, the median of the last four matching weekdays\.$/,
    )
    assert.equal(await flat(t(first, 'scoring-strength')), 'Strong evidence (engine level HIGH).')
    await close(first)
    // The review draft says it is local before the first field, and repeats the date in words.
    const reviews = async () => ((await stored(first))?.actions ?? []).length
    const before = await reviews()
    await click(first, 'review-A')
    assert.equal(
      await flat(t(first, 'draft-local')),
      'Saved in this browser only. No teammate is contacted and no campaign is changed.',
    )
    const note = await t(first, 'draft-local').boundingBox()
    const field = await panel(first).locator('.field').first().boundingBox()
    assert.ok(note.y + note.height <= field.y && note.y + note.height < 720, 'local note comes first')
    assert.equal(await text(first, 'due-echo'), 'Sun 17 Jan 2027')
    await t(first, 'input-due').fill('2027-01-19')
    assert.equal(await text(first, 'due-echo'), 'Tue 19 Jan 2027')
    await close(first)
    assert.equal(await reviews(), before, 'closing the form without saving creates no review')
    // The guide counts its steps 1 to 6 and names its reset by what it resets.
    await click(first, 'guide')
    assert.deepEqual(await panel(first).locator('.guide-steps button > span').allInnerTexts(), [
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
    ])
    assert.equal(
      await panel(first).getByRole('button', { name: 'Reset filters and inputs', exact: true }).count(),
      1,
    )
    await close(first)
    await fits(first, 'First use 1280')
    await first.context().close()
    const wide = await open()
    assert.equal(await text(wide, 'today-date'), 'SAT 16 JAN · FROM FRIDAY’S REPORT')
    await wide.context().close()
    // The longer date wording never pushes the role prompt onto a second line.
    for (const w of [1366, 1536]) {
      const page = await open(w, 768)
      assert.equal(
        await page.evaluate(() => {
          const mid = (id) => {
            const r = document.querySelector('[data-testid=' + id + ']').getBoundingClientRect()
            return r.top + r.height / 2
          }
          return Math.abs(mid('role-ask') - mid('title-page')) < 12
        }),
        true,
        'title and role prompt share one line at ' + w,
      )
      await page.context().close()
    }
    // The demo fits a laptop screen in every role, also when a scrollbar narrows the window: the button
    // to press and Next are visible before the click, the outcome and Next after it.
    const roleDemo = await open(1263, 720)
    const steps = [
      ['whatif-A-search', 'tour-next'],
      ['whatif-B-downloads', 'tour-next'],
      ['whatif-A-stale', 'tour-finish'],
    ]
    for (const role of ['All', 'Sports', 'Gaming', 'PPC', 'ASO', 'Measurement']) {
      await filter(roleDemo, 'role', role)
      await click(roleDemo, 'start-tour')
      for (const [i, [id, next]] of steps.entries()) {
        assert.ok(await within(roleDemo, id), role + ' step ' + (i + 1) + ': button above the fold')
        assert.ok(await within(roleDemo, next), role + ' step ' + (i + 1) + ': ' + next + ' above the fold')
        await click(roleDemo, id)
        await roleDemo.waitForFunction(inView, next)
        // Both demo cases are Sports cases led by PPC or ASO: those three roles see their own part.
        assert.equal(
          await t(roleDemo, 'ba-before').locator('.mini-part').count(),
          ['Sports', 'PPC', 'ASO'].includes(role) ? 1 : 0,
          role + ' ' + id,
        )
        if (i < 2) await click(roleDemo, 'tour-next')
      }
      await click(roleDemo, 'tour-exit')
      assert.equal(await t(roleDemo, 'select-role').inputValue(), role)
    }
    await roleDemo.context().close()
    // Evidence tiles step down a density when long numbers would not fit, instead of overlapping.
    const tablet = await open(800, 900)
    await filter(tablet, 'role', 'Gaming')
    const tiles = (page) =>
      page.evaluate(() =>
        [...document.querySelectorAll('.chips-grid')].map((grid) => ({
          density: grid.classList.contains('stacked')
            ? 'stacked'
            : grid.classList.contains('two-line')
              ? 'two-line'
              : 'by width',
          clash: [...grid.querySelectorAll('.chip')].some((chip) => {
            const parts = [...chip.children].map((c) => c.getBoundingClientRect())
            const box = grid.parentElement.getBoundingClientRect()
            return (
              chip.getBoundingClientRect().right > box.right + 0.5 ||
              chip.scrollWidth > chip.clientWidth + 1 ||
              parts.some((a, i) =>
                parts.some(
                  (b, j) =>
                    j > i &&
                    Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
                    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1,
                ),
              )
            )
          }),
        })),
      )
    await tablet.waitForFunction(() => document.querySelectorAll('.chips-grid.two-line').length === 1)
    assert.deepEqual(await tiles(tablet), [
      { density: 'by width', clash: false },
      { density: 'two-line', clash: false },
      { density: 'by width', clash: false },
    ])
    assert.equal(
      await flat(t(tablet, 'card-signal-D').getByTestId('chip-range')),
      'Market estimate Estimated downloads, modeled range 1,800–2,200 2,800–3,600 midpoint +60% Supports',
    )
    await fits(tablet, 'Tablet role view')
    await tablet.context().close()
    // Phone: the open filter panel and a role view both fit, down to the narrowest screen.
    for (const w of [390, 320]) {
      const small = await open(w, 800)
      await filter(small, 'role', 'ASO')
      await fits(small, w + ' filters open, role view')
      assert.ok(
        (await tiles(small)).every((x) => !x.clash),
        w + ' tiles',
      )
      await button(small, 'Hide filters')
      await fits(small, w + ' role view')
      await small.context().close()
    }
    pass(
      'V13: first-use clarity: dated brief, named comparison, tag and strength legend, labelled what-ifs, demo fits every role, tiles never overlap',
    )
  }
  assert.deepEqual(errors, [], 'Console or page errors')
  assert.deepEqual(outside, [], 'Unexpected network requests')
  pass('V14: no console warnings or errors, no exceptions and no outside network requests')
  const groups = new Set(checks.map((c) => c.slice(0, 3))).size
  console.log(
    'All ' +
      groups +
      ' browser groups (' +
      checks.length +
      ' checks) passed in Chromium ' +
      browser.version(),
  )
} finally {
  await browser.close()
  await base.close()
}
