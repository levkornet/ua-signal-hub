# V3 release notes and reference

This document collects the detailed V2-to-V3 change list, the nine-scope synthetic brief pack, legacy address redirects, storage details and repository file inventory moved out of `README.md`.

## What V3 changes from V2

### Adds

- **Business decision layer (`shared/v3/`):** versioned configuration (`config.ts`), scoped outcome KPIs with provenance (`kpis.ts`), consolidated per-scope business decisions (`business.ts`), local decision records (`records.ts`), measured follow-up from later synthetic reports (`followup.ts`) and a typed local sample-file import adapter (`adapter.ts`).
- **Nine-scope brief pack (`mode: 'brief'`, report day 15 January 2027, read 16 January 08:00):** varied economics across Spain, UK and Germany, with configured prototype targets (not company targets).
- **Local decision records and measured follow-up:** save a local draft in one click, mark it open, and load a synthetic follow-up report or comparable-control test result (22 January) to compute an improved, worsened, inconclusive or blocked verdict from matured data. A manual note or reviewed state alone is never counted as measured improvement.
- **Role views:** picking a role in the header puts the scopes that role leads first and shows that role's next check on the card.
- **Local sample-file import:** under Data & rules > Sample import, download a synthetic JSON sample, edit a scope row and re-import it locally. Strict validation rejects non-synthetic labels, unknown fields, invalid counts, duplicate scopes, files above 200 KiB (204,800 bytes) and forbidden key/token patterns plus email, IPv4 and phone-like strings.

### Changes

- **Three destinations:** **Brief** (today's KPI tiles and up to three prioritised decisions), **Explore** (cross-market scope table with search, sort and metric tiles) and **Decisions** (local decision log, status changes and measured follow-up), plus one quiet **Data & rules** link.
- **Brief density budget:** Brief keeps visible copy at or below 110 words at 1440 x 900 (excluding navigation, numbers and dates) and at most 20 words per card explanation.
- **Slide-over decision panel:** clicking **Open decision** opens your next step, grouped evidence with trend drill-down, checks, what-if presets, one-click local save and a 40 to 80 word copyable handoff.

### Keeps

- **Ten deterministic evidence rules (`R01` to `R10`):** thresholds and observations remain intact as supporting evidence. `shared/engine.ts`, `shared/rules.ts` and `shared/metrics.ts` are unchanged from V2; `shared/schema.ts`, `shared/domain.ts` and `shared/fixtures.ts` were extended for the V3 brief pack and D+7 quality cohorts.
- **Twelve earlier scenarios (`A` to `I`, `C2`, `F2`, `H2`):** rules and numbers of the twelve earlier scenarios are unchanged. The fictional brand labels were replaced with `BrandES`, `BrandUK` and `BrandDE`, so all six fixture files differ from `v2.0.0` only in those labels and the hashed identifiers derived from them (meeting snapshot `SYN-2701-2027-01-15-74ixnx`).
- **Offline single-file build:** everything bundles into one standalone HTML file (`dist/public/index.html`) with zero runtime network calls.

### Moves

- **Data & rules:** five tabs hold operational detail away from Brief: **Source status**, **Scenarios and replay**, **How it is calculated**, **Tables and exports**, and **Sample import**. The guided replay is also launched here.
- **Rule workbench (`/v2/`):** the complete V2 interface remains reachable under **Data & rules > Scenarios and replay > Open rule workbench**, with its own separate saved data.

## Nine-scope brief pack

Configured prototype targets are illustrative settings, not company targets.

| Scope | Path | Baseline (spend / verified / cost) | Report day (15 January 2027) | Target | Decision |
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

## Legacy address redirects

All earlier V1 and V2 hash routes continue to resolve:

| Earlier address | V3 destination |
| --- | --- |
| `#/today` | `#/` (Brief) |
| `#/signals`, `#/market`, `#/channels`, `#/matrix` | `#/explore` (Explore) |
| `#/actions` | `#/decisions` (Decisions) |
| `#/lab` | `#/data/scenarios` (Data & rules > Scenarios and replay) |
| `#/v2/*` | Rule workbench (earlier V2 interface) |

## Files and persistence

V3 persists settings, local decision records and loaded follow-up IDs to its own browser-private file (`ua-signal-hub-v3.json`, schema version 3) via `navigator.storage.getDirectory()`. The V3 store does not write V2's file (`ua-signal-hub-demo-v1.json`); the embedded `/v2` Rule workbench uses the original V2 store.

Storage fallback order:

1. Origin-private file system (`ua-signal-hub-v3.json`), tried on every non-embedded page including local `file:` pages.
2. Tab history state (`window.history.replaceState`), used only when origin storage is refused or unavailable.
3. In-memory only inside an embedded or sandboxed frame (when `window.self` differs from `window.top`) or when history state is unavailable.

Writes are serialised, check for concurrent edits in another tab, and never overwrite corrupt data without an explicit recovery step that keeps a backup copy (`ua-signal-hub-v3-recovery-<timestamp>.json`).

## Repository layout

- `shared/v3/`: business configuration (`config.ts`), KPI provenance (`kpis.ts`), decision engine (`business.ts`), local decision records (`records.ts`), measured follow-up (`followup.ts`), sample import adapter (`adapter.ts`) and shared types (`types.ts`).
- `shared/`: unchanged V1/V2 evidence rules (`rules.ts`, `engine.ts`, `metrics.ts`) and extended domain/schema/fixture generators (`schema.ts`, `domain.ts`, `fixtures.ts`).
- `client/src/v3/`: Brief, Explore, Decisions, DecisionPanel, DataRules, Workbench, Shell, Tour3 and local persistence (`store.ts`).
- `tests/`: unit tests (`domain`, `workflow`, `story`, `business`, `records`, `followup`, `adapter`), V3 Chromium browser suite (`browser-v3.mjs`), Brief density gate (`density.mjs`) and V2 browser regression suite (`browser.mjs`).
- `docs/`: [formulas](formulas.md), [evidence model](evidence-model.md), [testing](testing.md) and these release notes.
- `proof/v3/`: Chromium screenshots captured with `npm run test:browser -- --capture`.
- `ACCEPTANCE.md`: pre-handoff verification record for V3, V2 and V1.

## Roll back to V2 and V1

- **To V2 (`v2.0.0`):** `git checkout v2.0.0 && npm ci && npm run build`. Publish `dist/public/index.html` to the demo address. V2 reads its own `ua-signal-hub-demo-v1.json` file (which the V3 store never writes; only the embedded `/v2` workbench uses the original V2 store).
- **To V1 (`v1.0.0`):** `git checkout v1.0.0 && npm ci && npm run build`. V1 and V2 share the same version 1 saved-data schema, so no migration is needed between them.
- **Inside V3 without rolling back:** open **Data & rules > Scenarios and replay > Open rule workbench** (`/v2/`).
