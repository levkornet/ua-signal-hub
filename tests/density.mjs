import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { preview } from 'vite'

export const dist = resolve(process.env.DIST || 'dist/public')
export const sizes = [
  [1440, 900],
  [1280, 720],
  [1024, 768],
  [390, 844],
]

// Both gates run against the same production artifact, not a dev-server entry point.
export async function runProduction(check) {
  const server = await preview({
    build: { outDir: dist },
    preview: { host: '127.0.0.1', port: 5106, strictPort: true },
    logLevel: 'error',
  })
  try {
    const browser = await chromium.launch({ channel: 'chromium', headless: true })
    try {
      await check(browser, server.resolvedUrls.local[0])
    } finally {
      await browser.close()
    }
  } finally {
    await server.close()
  }
}

export async function countWords(page) {
  const main = page.getByTestId('brief-main')
  await main.waitFor()
  await page.evaluate(() => document.fonts.ready)
  return main.evaluate((root) => {
    const date =
      /\b(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*[, ]+)?(?:\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2})(?:,?\s+\d{4})?\b/gi
    // A currency amount, percentage, time or number has no letters. Keep
    // hyphenated words as one and don't count punctuation-only separators.
    const words = (text) =>
      text
        .replace(date, ' ')
        .split(/\s+/)
        .filter((w) => /\p{L}/u.test(w))
    const cards = [
      ...root.querySelectorAll(
        '[data-testid=kpi-cpa],[data-testid=kpi-acquisitions],[data-testid=kpi-spend],[data-testid=top-decision],[data-testid=decision-row]',
      ),
    ]
    const explanations = cards.map((c) => ({ id: c.dataset.decisionId || c.dataset.testid, text: [] }))
    const all = [],
      above = []
    // A fixed bottom nav can cover a line that's geometrically in the viewport.
    const onScreen = (el, r) => {
      const x = (r.left + r.right) / 2,
        y = (r.top + r.bottom) / 2
      if (y < 0 || y >= innerHeight) return false
      const hit = document.elementFromPoint(x, y)
      return hit && (el.contains(hit) || hit.contains(el))
    }
    // Option elements have no rectangles of their own in native selects.
    for (const el of root.querySelectorAll('select')) {
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
      const label = el.selectedOptions[0]?.label
      if (!label) continue
      all.push(label)
      const r = el.getBoundingClientRect()
      if (onScreen(el, r)) above.push(label)
    }
    const iter = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    while (iter.nextNode()) {
      const node = iter.currentNode,
        el = node.parentElement
      if (
        !node.data.trim() ||
        el.closest('option,script,style,title,desc,[hidden],.u-sr,.sr-only') ||
        !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
        getComputedStyle(el).clipPath === 'inset(50%)'
      )
        continue
      const range = document.createRange()
      range.selectNodeContents(node)
      const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0)
      if (!rects.length) continue
      all.push(node.data)
      if (rects.every((r) => onScreen(el, r))) above.push(node.data)
      else if (rects.some((r) => onScreen(el, r))) {
        for (const match of node.data.matchAll(/\S+/g)) {
          range.setStart(node, match.index)
          range.setEnd(node, match.index + match[0].length)
          const r = range.getBoundingClientRect()
          if (onScreen(el, r)) above.push(match[0])
        }
      }
      if (el.closest('[data-testid=decision-title],[data-testid=evidence-chip],.br-row-title')) continue
      const index = cards.findIndex((c) => c.contains(node))
      if (index >= 0) explanations[index].text.push(node.data)
    }
    return {
      width: innerWidth,
      height: innerHeight,
      total: words(all.join(' ')).length,
      aboveFold: words(above.join(' ')).length,
      cards: explanations.map(({ id, text }) => ({
        id,
        count: words(text.join(' ')).length,
        explanation: text.join(' ').replace(/\s+/g, ' ').trim(),
      })),
    }
  })
}

export function enforceBudget(result) {
  assert.ok(result.total > 0 && result.total <= 110, `Brief: ${result.total} words, expected 1-110`)
  assert.ok(result.cards.length >= 4, 'Expected KPI and decision cards')
  assert.deepEqual(
    result.cards.filter((c) => c.count > 20),
    [],
    'Explanations above 20 words',
  )
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  await runProduction(async (browser, url) => {
    const results = []
    for (const [width, height] of sizes) {
      const page = await browser.newPage({
        viewport: { width, height },
        reducedMotion: 'reduce',
        isMobile: width < 768,
        hasTouch: width < 768,
      })
      page.setDefaultTimeout(5000)
      await page.goto(url)
      const result = await countWords(page)
      console.log(`${width}x${height}: ${result.total} words, ${result.aboveFold} above fold`)
      for (const c of result.cards) console.log(`  ${c.id} (${c.count}): ${c.explanation}`)
      results.push(result)
      await page.close()
    }
    enforceBudget(results[0])
  })
}
