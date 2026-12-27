# UA Signal Hub

[Open the public demo](https://ua-signal-hub.pplx.app/) · [Private source](https://github.com/levkornet/ua-signal-hub) · [Private project board](https://github.com/users/levkornet/projects/1) · [Acceptance report](ACCEPTANCE.md)

UA Signal Hub is a synthetic decision inbox for Paid Social Sports, Paid Social Gaming, PPC and App Acquisition / ASO. A fifth role, Measurement, checks whether the evidence agrees. The public demo needs no account. The same simulation runs offline, with no live data or campaign controls. Use only invented text. Reviews stay in the current browser and are not shared with colleagues.

## Start here

- **One-minute demo:** Open **Shared demand spike** on Today. Compare the search index (+45%) with store visitors (+26%), then select **Try in Lab**. In case A, choose **Set to 110** to clear the alert. Choose **Reset case**, then enable **Stale PPC feed**. The team now has a data problem to investigate, not evidence that demand is flat. Reset the case again before continuing.
- **Downloaded project:** Extract the archive and double-click `UA Signal Hub.html`. It is a complete standalone build, including Inter, local icons, synthetic inputs and the decision engine. No installation or connectivity is required. In file mode, keep the same tab open and export decisions before closing it.
- **Source checkout:** Use Node 20.19+ or a current Node 22/24 LTS release with npm. In a terminal at the repository root, run the commands below. Use `npm.cmd` instead of `npm` on Windows if PowerShell blocks the npm script.
- **Meeting:** Open Today first. The default priorities are a cross-channel change, a store conversion problem and a measurement hold. The in-app Demo guide opens an example at each stop.

### Run and test

```sh
npm ci
npm run dev
```

Open [the development server](http://localhost:5000) or the address printed by Vite. Stop it with Ctrl+C. For a clean production run:

```sh
npm run fixtures
npm test
npm run build
npm start
```

Open [the local preview](http://localhost:4173) using the same browser, hostname and port for subsequent visits. The build outputs `dist/public/index.html`; it is the only file needed by the standalone demo. No environment variables, database, connectors, account or API keys are needed. First installation and browser provisioning require network access; the resulting production file does not.

### Browser checks

```sh
npx playwright install chromium
npm run test:browser
npm run test:browser -- --capture
```

Build first. The browser suite starts a loopback-only preview and fresh test profiles, so it does not write to a person's saved demo state. The optional capture flag regenerates three PNGs: [Daily brief](proof/01-Daily-brief.png), [Evidence detail](proof/02-Evidence-detail.png) and [Scenario Lab](proof/03-Scenario-Lab.png).

## Build plan and acceptance criteria

1. Validate the scoped source rows and generate 56 reproducible local days with seed 2701. Preserve missing and superseded facts.
2. Recompute comparable baselines and apply data, mapping, sample and governance gates before ranking evidence. Test all ten rules, eight meeting cases, normal operation and three alternate replays.
3. Open on Today with a daily brief, a filterable decision inbox, scope/date controls, Run simulated day, evidence and source health. Prioritize shared demand, store friction and a measurement hold. Open any issue to check the data or assign a review.
4. Build Signal Explorer, Channels, Cross-channel Matrix, Market & Context, Actions & Experiments, Scenario Lab and Data & QA around one consistent state and evidence contract. Reconcile saved reviews by signal ID.
5. Validate the production bundle offline, through a browser and at multiple widths. Ship the single-file build, code, generated fixtures, test evidence and meeting guide.

## Meeting walkthrough

| Time | Open | What to try |
| --- | --- | --- |
| 0:00 to 1:00 | Today | Identify the three priority decisions. There are five reviewable signals, two integrity holds and one small-sample watch. These are workflow counts, not an acquisition total. |
| 1:00 to 2:30 | Shared demand spike | Compare search and store evidence. Open Raw evidence, pick an ID and check its sample, date and source. Scoring explains why the score is 100, not a prediction of success. |
| 2:30 to 3:30 | Store conversion drop | Page visitors rose 25%, but page conversion slipped from 32% to 20%. A release is a lead, not a confirmed cause. |
| 3:30 to 4:30 | Integrity holds | Distinguish 72 vs 100 matched events from a 60-hour-old missing search feed. Neither is a reason to change spend. |
| 4:30 to 6:00 | Scenario Lab | Set A to 110, then restore and mark PPC stale. Compare a cleared signal with a blocked one. In B set downloads to 400. In E reconcile both counts and mapping; CPQE becomes €40. |
| 6:00 to 7:00 | C, F and H replays | C2 separates click growth from landing quality. F2 refuses cross-OS corroboration. H2: record an investigation, then advance the observation hour to 14:00 without changing the reporting day. The new release supersedes the original hold. |
| 7:00 to 8:30 | Meeting demo → Signal Explorer → Possible channel overlap | Assign a role and due date, enter a fictional reason and add a measurement experiment. Review the local board, update the state and inspect the learning log. |
| 8:30 to 10:00 | Cross-channel Matrix and Data & QA | Pick mismatched themes to see why a comparison fails. Export a filtered CSV from a three-dot menu. Agree on permitted sources, canonical definitions, review cadence and the human veto. |

## How the evidence works

- **Time and scope:** The latest complete report is 15 January 2027. The initial read is 08:00 the next morning in each market. The generator uses seed 2701 and 56 calendar days, including earlier exceptions. Timestamps are UTC with local labels calculated in Europe/Madrid, Europe/London or Europe/Berlin. Money is fictional constant-FX EUR. The first dates intentionally lack enough prior history for a comparable baseline.
- **Reference:** A metric's reference is its own median at lags 7, 14, 21 and 28, with at least three eligible dates. Prior-day mode in the drawer is descriptive, not a change to the rule. Missing values are null, rendered as N/A and blank in CSV. Relative change uses a positive base; percentage points subtract rates. Reach is never added across days. Store conversion uses eligible page visitors, not impressions, and both OS feeds remain separate.
- **Evidence checks:** Delivery interpretation requires 1,000 impressions and 50 clicks, store conversion 200 visitors, and downstream comparisons 20 mature events. Funnel rate also requires 200 visits. The daily freshness limit is 36 hours; estimates have 72 hours. Policy or tracking unknowns are hard gates. An unverified explanation for a release is not a channel approval. The common outcome is a fictional approved aggregate; no platform events are summed. CPQE requires exact reconciliation, adequate mature samples and matching definitions.
- **Decision logic:** R01–R10 and alternatives are in `shared/rules.ts`. Freshness, independence, comparability and raw counts are evaluated in `shared/engine.ts`. A workflow priority is the rounded sum of 40% severity, 30% evidence strength, 20% urgency and 10% readiness, scaled to 100. Each factor is 0, 0.5 or 1. Blocked and insufficient-sample observations are unranked. The priority inbox reserves a place for an integrity incident when one exists. Repeated unchanged evidence cools down for two days; a new integrity state is never hidden.
- **Traceability:** The immutable IDs identify source snapshots, not people. Decision keys use rule, market, brand, product, theme and report day. Historical issues, including superseded and expired records, are accessible in Data & QA. The simulated role log is not authentication, real-time collaboration or a secure audit system.

## Files and persistence

| Path | Purpose |
| --- | --- |
| `shared/schema.ts`, `shared/domain.ts` | TypeScript and runtime schemas, scope definitions, local dates and control defaults. |
| `shared/fixtures.ts`, `shared/metrics.ts` | Pure synthetic adapter, coverage, sample checks, source-grain ratios, IDs and reference math. |
| `shared/rules.ts`, `shared/engine.ts` | Rule catalogue, blockers, cooldown, evidence, ranking, trend and supersession logic. |
| `shared/decisions.ts`, `shared/rehearsal.ts` | One review per logical signal, append-only decision history and labelled past-day examples. |
| `shared/tables.ts`, `fixtures/` | Inspectable exports, full meeting snapshot, variant releases and a manifest of generated outcomes. The UI regenerates facts locally and never reads alert outputs from JSON. |
| `client/src/` | Views, charts, table controls and browser-state adapter. No application server or runtime API. |
| `tests/`, `proof/` | Domain/workflow tests, production browser suite and screenshots of the working application. |

On a top-level website or localhost, a versioned browser-private file (`ua-signal-hub-demo-v1.json`) holds only settings and reviews for that origin. This uses the browser's private file system rather than requiring Web Storage in a restricted iframe. When unavailable, tab history is tried; an embedded or restricted preview uses memory only. The sidebar indicates the mode. Clearing site data, changing browser or origin, or closing a tab-only session can remove access. Use a single editing tab. If another tab changes the saved record, writes pause instead of overwriting it. Invalid state is preserved unless the user explicitly archives it. Exports are for review, not a database restore mechanism.

Changing a slider updates the active replay immediately. Reset case discards only those current inputs. Reset fixture restores the meeting day and filters without deleting history. Show sample reviews toggles the prior-day examples on the action board. Layout, chart display and column edits last until reload. Table CSV includes the full matching set, not just the current page. Snapshot JSON contains all released in-scope tables through the report day, not just a searched row. The public release is intentionally just the generated app; the private repository contains source, tests and documentation.
