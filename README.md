# UA Signal Hub

[Public demo (V2)](https://ua-signal-hub.pplx.app/) · [Source](https://github.com/levkornet/ua-signal-hub) · [Acceptance report](ACCEPTANCE.md)

UA Signal Hub V3 is a synthetic decision brief for a cross-channel acquisition team covering Paid Social Sports, Paid Social Gaming, PPC, App Acquisition / ASO and Measurement. It produces at most one consolidated decision per scope from cost per verified acquisition against a configured target and a matched-weekday baseline, verified acquisition volume and mature cohort quality, with channel observations attached as evidence. The interface has three destinations (Brief, Explore, Decisions) and one quiet Data & rules area. It runs offline as a standalone HTML file: nothing is sent outside the browser, nobody is notified and no ad platform or campaign is connected or changed.

## Version status

| Version | Where | Status |
| --- | --- | --- |
| V3 | branch `v3-product-reset` | Under review. Build it from this branch; it is not yet published to the public address. |
| V2 | `main`, tag `v2.0.0`, [public demo](https://ua-signal-hub.pplx.app/) | Unchanged at the public address until the owner decides. Also reachable inside V3 under Data & rules as the Rule workbench (`/v2`). |
| V1 | tag `v1.0.0` | First release. Kept unchanged for reference and rollback. |

## Start here

- **Standalone file:** extract the release archive and open `UA Signal Hub.html` in a browser. Font, icons, synthetic fixtures and the decision engine are bundled inside one offline file.
- **Source checkout:** requires Node 20.19+ (or current Node 22/24 LTS) and npm. Run from the repository root:

```sh
npm ci
npm run dev
```

Open [the development server](http://localhost:5000) or the address printed by Vite. To regenerate fixtures, run logic tests and build the standalone file (`dist/public/index.html`):

```sh
npm run fixtures
npm test
npm run build
npm start
```

Browser and density checks (after `npm run build` and `npx playwright install chromium`):

```sh
npm run test:browser
npm run test:density
npm run test:browser:v2
```

No environment variables, API keys, database or external network calls are required at runtime.

## What V3 changes from V2

### Adds

- **Business decision layer (`shared/v3/`):** versioned configuration (`config.ts`), scoped outcome KPIs with provenance (`kpis.ts`), consolidated per-scope business decisions (`business.ts`), local decision records (`records.ts`), measured follow-up from later synthetic reports (`followup.ts`) and a typed local sample-file import adapter (`adapter.ts`).
- **Nine-scope brief pack (`mode: 'brief'`, report day 15 January 2027, read 16 January 08:00):** varied economics across Spain, UK and Germany, with configured prototype targets (not company targets):

| Scope | Path | Baseline (spend / verified / cost) | Report day | Target | Decision |
| --- | --- | --- | --- | --- | --- |
| ES1 | Spain · Sports · App path | €4,000 / 100 / €40 | €4,800 / 80 / €60; search +35%; iOS conversion 32% to 20% | €45 | Efficiency risk (funnel evidence) |
| ES2 | Spain · Sports · Tidewater Cup event | €5,700 / 150 / €38 | €5,850 / 156 / €37.50; search +45%; iOS visitors +26%; event confirmed | €45 | Opportunity to verify |
| ES3 | Spain · Sports · Web path | €3,600 / 100 / €36 | Counts 100 vs 72, mapping FAIL; cost N/A | €45 | Measurement hold |
| ES4 | Spain · Gaming · App path | €6,300 / 140 / €45 | €6,240 / 142 / €43.94 | €48 | Healthy (no decision) |
| UK1 | UK · Gaming · App path | €4,000 / 100 / €40 | €8,000 / 100 / €80; delivery and CTR stable | €45 | Efficiency risk (spend-driven) |
| UK2 | UK · Sports · Web path | €4,400 / 100 / €44 | Counts 100 vs 95, mapping PASS; cost N/A with reason | €46 | Watch (count gap) |
| UK3 | UK · Gaming · New app page | €600 / 12 | 14 verified, 25 iOS page visitors; cost N/A | €50 | Watch (small sample) |
| DE1 | Germany · Gaming · App path | €4,320 / 120 / €36; quality 44% | €4,200 / 120 / €35; quality 30% | €45 | Quality risk |
| DE2 | Germany · Sports · App path | €3,000 / 60 / €50 | €3,060 / 61 / €50.16 | €52 | Healthy (no decision) |

- **Local decision records and measured follow-up:** save a local draft in one click, mark it open, and load a synthetic follow-up report or comparable-control test result (22 January) to compute an improved, worsened, inconclusive or blocked verdict from matured data. A manual note or reviewed state alone is never counted as measured improvement.
- **Role views:** picking a role in the header puts the scopes that role leads first and shows that role's next check on the card.
- **Local sample-file import:** under Data & rules > Sample import, download a synthetic JSON sample, edit a scope row and re-import it locally. Strict validation rejects non-synthetic labels, unknown fields, invalid counts, duplicate scopes, files above 200 kB and anything resembling personal data or identifiers.

### Changes

- **Three destinations:** **Brief** (today's KPI tiles and up to three prioritised decisions), **Explore** (cross-market scope table with search, sort and metric tiles) and **Decisions** (local decision log, status changes and measured follow-up), plus one quiet **Data & rules** link.
- **Brief density budget:** Brief keeps visible copy at or below 110 words at 1440 × 900 (excluding navigation, numbers and dates) and at most 20 words per card explanation.
- **Slide-over decision panel:** clicking **Open decision** opens your next step, grouped evidence with trend drill-down, checks, what-if presets, one-click local save and a 40 to 80 word copyable handoff.

### Keeps

- **Ten deterministic evidence rules (`R01` to `R10`):** thresholds and observations remain intact as supporting evidence. `shared/engine.ts`, `shared/rules.ts` and `shared/metrics.ts` are unchanged from V2; `shared/schema.ts`, `shared/domain.ts` and `shared/fixtures.ts` were extended for the V3 brief pack and D+7 quality cohorts.
- **Twelve earlier scenarios (`A` to `I`, `C2`, `F2`, `H2`):** the rules and numbers are unchanged from V2. The fictional brand labels were replaced with neutral placeholders (`BrandES`, `BrandUK`, `BrandDE`), so the generated fixtures differ from V2 only in those labels and the identifiers derived from them (snapshot `SYN-2701-2027-01-15-74ixnx`).
- **Earlier addresses:** `/today` redirects to `/`; `/signals`, `/market`, `/channels` and `/matrix` redirect to `/explore`; `/actions` redirects to `/decisions`; `/lab` redirects to `/data/scenarios`.
- **Offline single-file build:** everything bundles into one standalone HTML file with zero runtime network calls.

### Moves

- **Data & rules:** five tabs hold the operational detail away from Brief:
  - **Source status:** freshness, completeness, mapping and count alignment per source.
  - **Scenarios and replay:** scenario picker, read-clock selector, guided replay and link to the Rule workbench.
  - **How it is calculated:** KPI definitions, precedence order, N/A rules and configured prototype thresholds.
  - **Tables and exports:** scoped KPI table, raw channel tables and CSV/JSON exports.
  - **Sample import:** download a synthetic JSON sample, edit a scope row and re-import it with validation.
- **Rule workbench (`/v2/`):** the complete V2 interface remains reachable under **Data & rules > Scenarios and replay > Open rule workbench**, with its own separate saved data.

## How a decision is made

Each scope is evaluated in a fixed seven-step precedence order:

1. Outcome metric on hold (stale, incomplete, failed mapping, or count gap above 10%) or social governance failure: **Measurement hold**.
2. Cost above target or baseline, verified volume drop, or mature cohort quality drop: **Efficiency risk** (or **Quality risk** when cost holds and quality drops).
3. Non-outcome evidence on hold (stale channel source) with readable outcomes: **Measurement hold**.
4. Funnel blocker (for example iOS app-page conversion drop) without an outcome risk: **Funnel blocker**.
5. Opportunity to verify: demand up with an upcoming confirmed event, only when both cost and mature quality are readable.
6. Watch: minor count gap (3% to 10%), small sample (below 20 verified acquisitions or 100 app-page visitors), or mixed demand signals.
7. Healthy: no decision is created.

Decisions are ordered by four transparent priority tiers, with scope ID breaking ties:

- **Tier 0 (Critical hold):** blocked outcome ahead of a confirmed event within 72 hours.
- **Tier 1 (Validated risks and funnel blockers):** ordered by amount above target cost at observed volume (`max(0, spend - target × verified)`), then verified volume loss.
- **Tier 2 (Remaining holds and opportunities):** ordered by due date.
- **Tier 3 (Watch):** minor count gaps, small samples and mixed demand signals.

Full arithmetic, N/A rules, source feeds and test commands are documented in [formulas](docs/formulas.md), [evidence model](docs/evidence-model.md) and [testing](docs/testing.md).

## Five-minute meeting walkthrough

| Minute | Where | What to do and observe |
| --- | --- | --- |
| 0:00 to 1:00 | Brief (default: Spain, Sports, Paid Social · Sports) | Three tiles show ES1: cost €60 vs €45 target, 80 verified vs 100 baseline, €4,800 spend vs €4,000 (€1,200 above target at observed volume). ES1 sits on top, followed by ES2 (Opportunity to verify) and ES3 (Measurement hold). |
| 1:00 to 2:00 | ES1 > **Open decision** | Read the next step and evidence chips. Under What-if, run **Spend back at €4,000**: cost recomputes to €50 on 80 verified acquisitions. Reset the what-if. Switch the header role picker to **App Acquisition · ASO** to see ASO's check first. |
| 2:00 to 3:00 | ES3 > **Open decision** | Under What-if, run **Counts match, mapping unchanged**: ES3 stays held because mapping still fails. Run **Counts match and mapping passes**: the hold clears and cost restores to €36. Reset the what-if. |
| 3:00 to 4:00 | ES1 > **Save local decision** > **Decisions** | Save a local draft on ES1 (nothing is sent). Open **Decisions**, select **Mark as open**, then **Load synthetic follow-up report** (22 Jan). The measured verdict reports **Improved** (€60 to €46 on 100 mature verified acquisitions, quality held). |
| 4:00 to 5:00 | **Data & rules > Scenarios and replay** | Choose **Late outcome report**: at 08:00 cost is N/A on a measurement hold; switch the read clock to 14:00 and cost computes to €47.62 with no open decision. Switch to **Quiet day (no decisions)** to confirm zero decisions and **All sources current**. |

## Files and persistence

V3 persists settings, local decision records and loaded follow-up IDs to its own browser-private file (`ua-signal-hub-v3.json`, schema version 3) via the origin-private file system. V2's saved file (`ua-signal-hub-demo-v1.json`) is never modified by V3.

Storage fallback order:

1. Origin-private file system (`ua-signal-hub-v3.json`) when running on `http://` or `https://`.
2. Tab history state when running from a local `file://` path.
3. In-memory only inside a sandboxed or embedded preview frame (never requests browser storage).

Writes are serialised, check for concurrent edits in another tab, and never overwrite corrupt data without an explicit recovery step that keeps a backup copy.

Key repository areas:

- `shared/v3/`: business configuration, KPI provenance, decision engine, records, follow-up and sample import adapter.
- `shared/`: unchanged V1/V2 evidence rules (`rules.ts`, `engine.ts`, `metrics.ts`) and extended domain/schema/fixture generators.
- `client/src/v3/`: Brief, Explore, Decisions, DecisionPanel, DataRules, Workbench and local store.
- `tests/`: 137 logic tests, 38 V3 Chromium browser groups, density gate and V2 browser regression suite.
- `docs/formulas.md`, `docs/evidence-model.md`, `docs/testing.md`: complete KPI formulas, evidence rules and test reference.
- `ACCEPTANCE.md`: pre-handoff verification record for V3, V2 and V1.

## Known limits

- **Synthetic only.** All figures, brands, competitions and cohorts are invented. No live ad platform, attribution system or reporting warehouse is connected.
- **Local, single user.** Decision records stay in one browser. Role switching is a view filter, not authentication, and no colleague is notified.
- **Illustrative settings.** Configured targets and thresholds are prototype settings, not company targets. The canonical acquisition event is fictional and is not a deposit, install or registration.
- **Browser coverage.** Automated checks run in Chromium at desktop, laptop, tablet and mobile sizes. Firefox, Safari, physical handsets and screen readers were not tested.
- **Review stage.** V3 was reviewed by independent automated first-use reviewers, not by colleagues. A two-role usability session with real colleagues is the next milestone.

## Roll back to V2 and V1

- **To V2 (`v2.0.0`):** `git checkout v2.0.0 && npm ci && npm run build`. Publish `dist/public/index.html` to the demo address. V2 reads its own untouched `ua-signal-hub-demo-v1.json` file.
- **To V1 (`v1.0.0`):** `git checkout v1.0.0 && npm ci && npm run build`. V1 and V2 share the same version 1 saved-data schema, so no migration is needed between them.
- **Inside V3 without rolling back:** open **Data & rules > Scenarios and replay > Open rule workbench** (`/v2/`).
