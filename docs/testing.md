# Testing and Verification

UA Signal Hub is verified at three levels: deterministic logic tests (Node / `tsx`), end-to-end Chromium browser tests (Playwright), and an automated information-density check. All tests run offline against local synthetic fixtures with no external network requests.

## Prerequisites

- Node.js `^20.19.0 || >=22.12.0` (matching `engines.node` in `package.json`)
- Dependencies installed via `npm ci`

## Running the test suites

### 1. Type checking

```sh
npm run check
# or
npx tsc --noEmit
```

Runs strict TypeScript checking across `shared/`, `client/`, and `tests/` with `noUnusedLocals` and `noUnusedParameters` enabled.

### 2. Logic tests

Run the full logic suite (7 test files, 137 tests total):

```sh
npm test
```

Or run individual test files directly with `tsx`:

```sh
npx tsx --test tests/domain.test.ts
npx tsx --test tests/workflow.test.ts
npx tsx --test tests/story.test.ts
npx tsx --test tests/business.test.ts
npx tsx --test tests/records.test.ts
npx tsx --test tests/followup.test.ts
npx tsx --test tests/adapter.test.ts
```

### 3. Production build, browser suites, and density check

Run the browser and density checks in this order:

```sh
npm ci
npx playwright install chromium
npm run build
npm run test:browser
npm run test:density
npm run fixtures
npm run test:browser:v2
```

- `npm run build` compiles TypeScript, builds the single-file offline HTML bundle (`dist/public/index.html`), and generates third-party notices.
- `tests/browser.mjs` (`npm run test:browser:v2`) reads `fixtures/meeting.json`, so run `npm run fixtures` first if that file is absent.
- The browser and density suites start their own Vite preview server (`127.0.0.1:5106` with `strictPort: true` for `test:browser` and `test:density`; `127.0.0.1:4173` for `test:browser:v2`). Make sure no other preview server is running on the same port.
- Screenshots are not written by default. Pass `--capture` to save them: `npm run test:browser -- --capture` writes PNGs under `proof/v3/`, and `npm run test:browser:v2 -- --capture` writes PNGs under `proof/v2/`.
- `npm run test:density` runs `tests/density.mjs`, enforcing at most 110 visible words in `brief-main` at `1440x900` (excluding navigation, numbers, and dates) and at most 20 words per card explanation; it logs counts for the other viewports and above-the-fold items without asserting on them. Viewport layout assertions live in `tests/browser-v3.mjs` (phone `390x844` checks title, **Open decision**, and next step; KPI values are explicitly asserted above the fold at `1280x720`).
- `npm run test:live -- <url>` runs `tests/smoke-live.mjs`: a signed-out live smoke test (11 checks at `1440x900` and 11 checks at `390x844`) against a hosted URL without starting a local server.

## What each test group covers

| Test file | Count | Coverage |
| --- | --- | --- |
| `tests/business.test.ts` | 60 tests | V3 business layer: CPA vs target and baseline arithmetic, spend vs volume drivers, immature cohort holds, quality risk vs low CPA, funnel consolidation, opportunity downgrades when cost or quality worsen, localised staleness, small samples, what-if recomputation, and priority ordering |
| `tests/records.test.ts` | 13 tests | V3 local decision record lifecycle (draft, open, reviewed, dismissed, reopen), dedup by decision ID, evidence version tracking, and local persistence |
| `tests/followup.test.ts` | 11 tests | Synthetic follow-up reports and comparable-control test results: measured `improved`, `worsened`, `inconclusive`, and `blocked` verdicts using matured QA-checked data |
| `tests/adapter.test.ts` | 24 tests | Sample-file round trip (`sampleFile()` -> `validateSampleFile()` -> `toKnobs()`), strict schema rejections (non-synthetic data, unknown format/version/scope, wrong date/currency, negative/non-integer counts, completed > eligible, downloads > visitors, duplicates, extra fields, > 200 KiB / 204,800 bytes), forbidden key/token and email/IPv4/phone-like string rejection, omitted optional inputs staying absent as what-if inputs (so generator defaults apply), and end-to-end recomputation through `buildBrief()` |
| `tests/domain.test.ts` | 12 tests | Fact schema validation, structural constraints, duplicate grain rejection, matched-weekday comparison, freshness/coverage gates, no look-ahead (`asPublished`), R01 to R10 triggers, lineage independence, and reconciliation |
| `tests/workflow.test.ts` | 5 tests | V2 decision drafts, audit trails, dedup, storage round trip, and CSV/JSON exports |
| `tests/story.test.ts` | 12 tests | End-to-end counterfactual checks on V2 scenarios (search drop clearing R01, stale feed switching to R06, UK downloads clearing R02, mapping fix restoring CPQE, 14:00 backfill release) |
| `tests/browser-v3.mjs` | 41 groups | Real Chromium verification of V3: navigation (Brief, Explore, Decisions, Data & rules), four layout groups at `1440x900`, `1280x720`, `1024x768`, and `390x844`, filters and lens switching, decision panel, what-if recomputation, local draft save, handoff copy preview, follow-up loading, validated sample import, keyboard focus and Escape handling, standalone `file://` deep links and redirects, saved-decision persistence across navigation and reload on preview origin, standalone file, and standalone file with origin storage refused (tab-history fallback), zero console errors, zero unexpected network requests, and optional `--capture` screenshots under `proof/v3/` |
| `tests/density.mjs` | Density gate | Enforces the 110-word Brief budget at `1440x900` and the 20-word card limit, and logs visible word counts and above-the-fold counts at `1280x720`, `1024x768`, and `390x844` (viewport layout assertions live in `tests/browser-v3.mjs`) |
| `tests/browser.mjs` | 14 groups (19 checks) | V2 regression browser suite running against the rule workbench hosted under `#/v2`, with optional `--capture` screenshots under `proof/v2/` |
| `tests/smoke-live.mjs` | 22 checks | Live smoke test (`npm run test:live -- <url>`): 11 checks at `1440x900` and 11 checks at `390x844` against a hosted URL without starting a local server |

## What is not covered

- **Live platform integrations:** there are no API connections to ad networks, app stores, BI warehouses, or external databases, so no live authentication, rate-limiting, or network-retry behaviour is tested.
- **Multi-user synchronisation and notifications:** V3 stores decision records locally in one browser using the origin-private file system (`navigator.storage.getDirectory()`, file `ua-signal-hub-v3.json`, with recovery backups before replacing corrupt copies), tried on every non-embedded page including `file:` pages, falling back to tab history state (`window.history.replaceState`) only when origin storage is refused or unavailable, and to in-memory storage inside embedded frames (when `window.self` differs from `window.top`) or when history state is unavailable. The V3 store does not write V2's file (`ua-signal-hub-demo-v1.json`); the embedded `/v2` workbench uses the original V2 store. Shared permissions, multi-user sync, and outbound notifications do not exist in this prototype.
- **Causal inference and real-world calibration:** thresholds and synthetic scenarios test deterministic decision logic, not statistical power or real-world incrementality on production cohorts.
- **Real colleague usability sessions:** automated checks and independent automated first-use reviews do not replace a live usability session with acquisition operators.
