# Testing and Verification

UA Signal Hub is verified at three levels: deterministic logic tests (Node / `tsx`), end-to-end browser tests (Playwright), and an automated information-density check. All tests run offline against local synthetic fixtures with no external network requests.

## Prerequisites

- Node.js `>= 20.19`
- Dependencies installed via `npm install`

## Running the test suites

### 1. Type checking

```bash
npm run check
# or
npx tsc --noEmit
```

Runs strict TypeScript checking across `shared/`, `client/`, and `tests/` with `noUnusedLocals` and `noUnusedParameters` enabled.

### 2. Logic tests

Run the full logic suite:

```bash
npm test
```

Or run individual test files directly with `tsx`:

```bash
npx tsx --test tests/domain.test.ts
npx tsx --test tests/workflow.test.ts
npx tsx --test tests/story.test.ts
npx tsx --test tests/business.test.ts
npx tsx --test tests/records.test.ts
npx tsx --test tests/followup.test.ts
npx tsx --test tests/adapter.test.ts
```

<!-- TODO: Confirm with /root whether `npm test` in `package.json` includes all 7 test files (`domain`, `workflow`, `story`, `business`, `records`, `followup`, `adapter`) once V3 wiring is complete. -->

### 3. Browser suite (Playwright)

```bash
node tests/browser-v3.mjs
```

And for V2 regression checks (rule workbench):

```bash
npm run test:browser
```

<!-- TODO: Confirm exact npm script name (e.g. `test:browser:v3` or `test:browser`) with /root and `browser_test_engineer` once finalized. -->

### 4. Information-density check

```bash
node tests/density.mjs
```

Checks the Brief screen against the text-budget and viewport gates (around 110 visible words in main content at `1440x900` excluding navigation, numbers, and dates; no card explanation over 20 words; key KPIs and primary decision visible above the fold at `1280x720` and `390x844`).

### 5. Offline production build

```bash
npm run build
```

Compiles TypeScript, builds the single-file offline HTML bundle (`dist/`), and generates third-party notices.

## What each test group covers

| Test file | Coverage |
|---|---|
| `tests/domain.test.ts` | Fact schema validation, structural constraints, duplicate grain rejection, matched-weekday comparison, freshness/coverage gates, no look-ahead (`asPublished`), R01 to R10 triggers, lineage independence, and reconciliation |
| `tests/workflow.test.ts` | V2 decision drafts, audit trails, dedup, storage round trip, and CSV/JSON exports |
| `tests/story.test.ts` | End-to-end counterfactual checks on V2 scenarios (search drop clearing R01, stale feed switching to R06, UK downloads clearing R02, mapping fix restoring CPQE, 14:00 backfill release) |
| `tests/business.test.ts` | V3 business layer: CPA vs target and baseline arithmetic, spend vs volume drivers, immature cohort holds, quality risk vs low CPA, funnel consolidation, opportunity downgrades when cost/quality worsen, localized staleness, small samples, and priority ordering |
| `tests/records.test.ts` | V3 local decision record lifecycle (draft, open, reviewed, dismissed, reopen), dedup by decision ID, evidence version tracking, and local-only persistence |
| `tests/followup.test.ts` | Synthetic follow-up reports and test results: measured `improved`, `worsened`, `inconclusive`, and `blocked` verdicts using matured QA-checked data |
| `tests/adapter.test.ts` | Sample-file round trip (`sampleFile()` -> `validateSampleFile()` -> `toKnobs()`), strict schema rejections (non-synthetic data, unknown format/version/scope, wrong date/currency, negative/non-integer counts, completed > eligible, downloads > visitors, duplicates, extra fields, > 200 kB), identifier/PII rejection, unknown-stays-unknown preservation, and end-to-end recomputation through `buildBrief()` |
| `tests/browser-v3.mjs` | Real Chromium rendering across `1440x900`, `1280x720`, `1024` tablet, and `390x844` mobile: navigation (Brief, Explore, Decisions, Data & rules), filters/lens switching, decision panel, what-if recomputation, local draft save, handoff copy preview, follow-up loading, keyboard focus/Escape handling, zero console errors, zero unexpected network requests, and screenshot capture under `proof/v3/` |
| `tests/density.mjs` | Automated word count and above-the-fold layout verification on Brief |

## What is not covered

- **Live platform integrations:** there are no API connections to ad networks, app stores, BI warehouses, or external databases, so no live authentication, rate-limiting, or network-retry behavior is tested.
- **Multi-user synchronization and notifications:** decision records are browser-local (`localStorage`) only; concurrency, permissions, and outbound notifications do not exist in this prototype.
- **Causal inference and real-world calibration:** thresholds and synthetic scenarios test deterministic decision logic, not statistical power or real-world incrementality on production cohorts.
- **Real human usability sessions:** automated checks and single-reviewer walkthroughs do not replace a live usability session with acquisition operators.
