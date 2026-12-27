# UA Signal Hub

[Public demo](https://ua-signal-hub.pplx.app/) · [Source](https://github.com/levkornet/ua-signal-hub) · [Project board](https://github.com/users/levkornet/projects/1) · [Acceptance report](ACCEPTANCE.md)

UA Signal Hub is a synthetic decision inbox for Paid Social Sports, Paid Social Gaming, PPC and App Acquisition / ASO. A fifth role, Measurement, checks whether the evidence agrees. Each channel sees a different part of the same story; the hub puts those parts side by side, says what the evidence supports and names who checks what. It runs offline, with no live data and no campaign controls. Use only invented text. Reviews stay in the current browser and are not shared with colleagues.

## Version status

| Version | Where | Status |
| --- | --- | --- |
| V2 | `main`, [public demo](https://ua-signal-hub.pplx.app/) | Current. UX revision for first-time UA managers, published to the public address on 27 December 2026. |
| V1 | tag `v1.0.0` | First release. Kept unchanged for reference and rollback. |

V2 is a revision of V1, not a rebuild. The signal engine, rules R01 to R10, thresholds, synthetic fixtures, IDs, replay model, data quality gates, source rows and the saved-data format are the same files as in V1. V2 changes how the result is presented and how a first-time user moves through it. [Roll back to V1](#roll-back-to-v1) at any time.

## Start here

- **Pick your role:** On Today, **See your part** offers the five roles in one click (the **Working as** picker in the header does the same). Every card then puts your check first, with the reason it is yours.
- **90-second demo:** On Today, choose **Start 90-second demo**. Three steps show one cross-channel story, one store problem and one late source. Each step has a single button that changes one input and reruns the rules, so the outcome on screen is computed, not scripted. The demo keeps the role you chose, borrows the other controls, saves nothing and puts your filters back when you exit.
- **On your own:** Read the first decision card on Today. **See evidence** opens what each source saw. **Create review draft** saves a local draft and **Open My work** shows it. **Try a what-if** changes one piece of evidence and shows what still needs attention.
- **Downloaded project:** Extract the archive and double-click `UA Signal Hub.html`. It is a complete standalone build, including the font, icons, synthetic inputs and the decision engine. No installation or connectivity is required. In file mode, keep the same tab open and export decisions before closing it.
- **Source checkout:** Use Node 20.19+ or a current Node 22/24 LTS release with npm. In a terminal at the repository root, run the commands below. Use `npm.cmd` instead of `npm` on Windows if PowerShell blocks the npm script.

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

Build first. The browser suite starts a loopback-only preview and fresh test profiles, so it does not write to a person's saved demo state. The optional capture flag regenerates the V2 screenshots in `proof/v2/`.

## Screens

| Screen | Capture |
| --- | --- |
| Today at 1440 × 900 and 1280 × 720 | [desktop](proof/v2/01-today-1440x900.png), [laptop](proof/v2/01-today-1280x720.png) |
| Cross-channel evidence story | [evidence drawer](proof/v2/02-evidence-story.png) |
| My work with one local draft | [whole page](proof/v2/03-my-work.png) |
| Guided what-if: a signal clears, and a hold that stays | [cleared](proof/v2/04-guided-what-if.png), [still on hold](proof/v2/05-guided-what-if-hold.png) |
| Normal baseline, role view, demo and phone | [baseline](proof/v2/06-normal-baseline.png), [Paid Social Sports](proof/v2/07-role-view-sports.png), [demo step 1](proof/v2/08-demo-step-1.png), [phone](proof/v2/09-phone-today.png) |

The V1 captures are kept in `proof/v1/`.

## What V2 keeps, changes and removes

**Keeps**

- The deterministic signal engine, the ten rules and their thresholds, the freshness, sample, policy and reconciliation gates, and the seeded fixtures (seed 2701, 56 days). `shared/engine.ts`, `rules.ts`, `metrics.ts`, `fixtures.ts` and `schema.ts` are byte-identical to V1.
- Signal and source IDs, the replay model (including C2, F2 and H2), supersession and the no-look-ahead rule.
- Local decision history, one review per signal, the append-only audit trail and the saved-data version (1). The schema file is unchanged, so no migration is needed.
- Every earlier address. `#/signals`, `#/matrix`, `#/market`, `#/channels`, `#/actions`, `#/lab` and `#/data` still open the matching screen.
- CSV and JSON exports with the synthetic label, and the single-file offline build.

**Changes**

- Navigation: four destinations (Today, Explore signals, My work, Market & channels) and an Advanced group (Scenario Lab, Data & QA), in place of eight peer sections.
- Today: the date the brief is read, one computed sentence about what matters, then up to three decision cards. Each card shows what changed across channels as labelled evidence with its role in the story (supports, contrast, context only, late or not usable), why it matters in plain language, and who leads and who supports. Each card names its comparison once (for example "usual Friday → Fri 15 Jan"), and a short legend under the cards defines the four tag groups, the evidence strength labels and the card statuses. One primary action per card.
- Roles: a one-click role prompt on Today and a **Working as** picker. **My responsibilities** shows the signals a role leads or supports and highlights its part with the reason. **All related signals** adds the rest of that product area. Both views show their count on the switch. **Reset filters** clears market, product and report day and keeps the role.
- Evidence: the drawer opens on an evidence map grouped by source, followed by what the evidence supports and who checks what. Source rows, scoring and history are tabs. Rule IDs and priority scores appear only under Scoring.
- My work: signals awaiting a decision come first, with a count strip that also shows saved drafts. A draft needs one save; a note is optional. Deferring, rejecting or resolving needs a reason and one confirmation. Example reviews from earlier days are off by default.
- Scenario Lab: guided what-ifs come first. Four questions, each with one-click changes beside a before and after computed by the same rules. The outcome is one sentence that names the value that changed and the condition it met or missed, and a data issue that replaces a review names the role that leads the fix. The full scenario workbench with every input remains under **All scenarios (advanced)**.
- Market & channels: market context and the per-role channel dashboards share one destination. Each dashboard starts with what the role contributes to today's signals and what others need from it.
- Explore signals: plain filters over signal stories, and a Compare metrics table with one column per source group.
- Wording: percentage points and cost per verified acquisition are spelled out, "review by" dates agree across screens, and on-hold items say what is paused until resolved.
- Layout: at 1280 × 720 Today shows the sentence, two complete cards and the headline and actions of the third, also when a scrollbar narrows the window; at 1440 × 900 it shows all three. Evidence rows step down to two lines, then to a stacked tile, when long numbers would not fit, so labels never overlap.

**Removes**

- Priority scores, rule IDs and internal case letters from first-level screens.
- The separate Daily brief view. Today replaces it.
- Example reviews mixed into the working board by default.
- Sliders and raw inputs as the first thing in the lab.
- Channels and the cross-channel matrix as separate top-level destinations. They are tabs now.

## Meeting walkthrough

| Time | Open | What to try |
| --- | --- | --- |
| 0:00 to 1:30 | Today → Start 90-second demo | Step through the three stops. In each, press the single what-if button and read the before and after. Exit returns to the brief as it was. |
| 1:30 to 3:00 | Today, first card | Read the three evidence rows: search interest 100 → 145 (+45%) and iOS page visitors 1,000 → 1,260 (+26%) support the pattern; link CTR did not move and is context only. **See evidence** shows the same facts by source, with the confirmed event. |
| 3:00 to 4:00 | Today, second and third cards | Store conversion fell from 32% to 20% (12 percentage points) while visitors rose 25%: a page question, not a demand story. Two reports count 100 and 72 verified events: cost per verified acquisition is withheld until they reconcile. |
| 4:00 to 5:00 | See your part → Paid Social · Sports | **My responsibilities** shows where the role leads or supports and why. Switch to **All related signals**, then close the role chip to return to the whole team. |
| 5:00 to 6:30 | Create review draft → Open My work | Save a draft with the suggested next check. In My work, update it, defer it with a reason, and open the audit trail. Nothing is sent or assigned. Copy or download the team brief. |
| 6:30 to 8:00 | Advanced → Scenario Lab | Shared demand: lower search interest to 110 and the review clears; mark search data as late and a data issue replaces it. Data not reliable: matching the counts alone stays on hold; matching counts and passing the check gives €40. Late report: simulating the 14:00 report gives €47.62 on 84 events. |
| 8:00 to 9:00 | All scenarios (advanced) | C2 separates click growth from landing quality. F2 refuses cross-OS corroboration. Normal baseline shows zero signals. Restore meeting demo. |
| 9:00 to 10:00 | Explore signals → Compare metrics, then Data & QA | Compare what each source saw for every scope, export the table, and inspect source rows by ID. Agree on permitted sources, canonical definitions, review cadence and the human veto. |

## How the evidence works

- **Time and scope:** The latest complete report is 15 January 2027. The initial read is 08:00 the next morning in each market. The generator uses seed 2701 and 56 calendar days, including earlier exceptions. Timestamps are UTC with local labels calculated in Europe/Madrid, Europe/London or Europe/Berlin. Money is fictional constant-FX EUR. The first dates intentionally lack enough prior history for a comparable baseline.
- **Reference:** A metric's reference is its own median at lags 7, 14, 21 and 28, with at least three eligible dates. The previous-day comparison is descriptive, not a change to the rule. Missing values are null, rendered as N/A and blank in CSV. Relative change uses a positive base; percentage points subtract rates. Reach is never added across days. Store conversion uses eligible page visitors, not impressions, and both OS feeds remain separate.
- **Evidence checks:** Delivery interpretation requires 1,000 impressions and 50 clicks, store conversion 200 visitors, and downstream comparisons 20 mature events. Funnel rate also requires 200 visits. The daily freshness limit is 36 hours; estimates have 72 hours. Policy or tracking unknowns are hard gates. An unverified explanation for a release is not a channel approval. The common outcome is a fictional approved aggregate; no platform events are summed. Cost per verified acquisition requires exact reconciliation, adequate mature samples and matching definitions.
- **Decision logic:** R01 to R10 and alternatives are in `shared/rules.ts`. Freshness, independence, comparability and raw counts are evaluated in `shared/engine.ts`. A workflow priority is the rounded sum of 40% severity, 30% evidence strength, 20% urgency and 10% readiness, scaled to 100. Each factor is 0, 0.5 or 1. Blocked and insufficient-sample observations are unranked. Today reserves a place for a data issue when one exists. Repeated unchanged evidence cools down for two days; a new data issue is never hidden.
- **Story layer (V2):** `shared/story.ts` turns each signal and its source rows into the headline, the labelled evidence, the plain-language reading and the role responsibilities. `shared/whatif.ts` defines the guided changes and compares the engine's result before and after. Neither file stores an outcome or changes a threshold: the text is derived from the same comparisons the rules use.
- **Traceability:** The immutable IDs identify source snapshots, not people. Decision keys use rule, market, brand, product, theme and report day. Historical issues, including superseded and expired records, are accessible in Data & QA. The simulated role log is not authentication, real-time collaboration or a secure audit system.

## Files and persistence

| Path | Purpose |
| --- | --- |
| `shared/schema.ts`, `shared/domain.ts` | TypeScript and runtime schemas, scope definitions, local dates and control defaults. |
| `shared/fixtures.ts`, `shared/metrics.ts` | Pure synthetic adapter, coverage, sample checks, source-grain ratios, IDs and reference math. |
| `shared/rules.ts`, `shared/engine.ts` | Rule catalogue, blockers, cooldown, evidence, ranking, trend and supersession logic. |
| `shared/story.ts`, `shared/whatif.ts` | V2 presentation models: evidence stories, role responsibilities, the daily sentence, guided what-ifs and before/after outcomes. |
| `shared/decisions.ts`, `shared/rehearsal.ts` | One review per logical signal, append-only decision history and labelled past-day examples. |
| `shared/tables.ts`, `fixtures/` | Inspectable exports, full meeting snapshot, variant releases and a manifest of generated outcomes. The UI regenerates facts locally and never reads alert outputs from JSON. |
| `client/src/` | Views, charts, table controls and browser-state adapter. No application server or runtime API. |
| `tests/`, `proof/` | Domain, workflow and story tests, the production browser suite and screenshots of the working application (`proof/v1`, `proof/v2`). |

On a top-level website or localhost, a versioned browser-private file (`ua-signal-hub-demo-v1.json`) holds only settings and reviews for that origin. This uses the browser's private file system rather than requiring Web Storage in a restricted iframe. When unavailable, tab history is tried; an embedded or restricted preview uses memory only. The sidebar indicates the mode. Clearing site data, changing browser or origin, or closing a tab-only session can remove access. Use a single editing tab. If another tab changes the saved record, writes pause instead of overwriting it. Invalid state is preserved unless the user explicitly archives it. Exports are for review, not a database restore mechanism.

Saved reviews are local drafts. They are not sent, assigned or visible to anyone else, and the team brief leaves the browser only when a person copies or downloads it. A guided what-if changes the inputs of one case and never the filters. While one is applied, every screen says **What-if applied** with an **Undo what-if** link; **Undo** or **Restore meeting demo** in the lab also puts the original evidence back, and saved reviews are never deleted by any of them. **Reset filters and inputs** asks first and then puts the report day, what-if inputs and filters back to the meeting demo; saved reviews and test plans are kept. The 90-second demo writes nothing to storage. Table CSV includes the full matching set, not just the current page. Snapshot JSON contains all released in-scope tables through the report day.

## First-use review and known limits

Before handoff, an independent first-use review used the V2 build in three passes of about 90 seconds each, on a fresh profile at 1280 × 720 and through the interface only. Each pass answered five questions: what changed, why it matters to Paid Social Sports, what to do next, what evidence is missing and what happens when a source is late. All five could be answered without documentation in every pass. The gaps it reported were fixed between passes. The last pass found none that blocks a handoff; its remaining points, and what was done about each, are in the [acceptance report](ACCEPTANCE.md).

- **Synthetic only.** One seeded data set, fictional brands, events and values. Nothing is connected and no campaign can be changed.
- **Local, single user.** Reviews are drafts in one browser. **Working as** is a view, not a sign-in, and nothing here is shared, assigned or sent.
- **Role coverage in the data.** In the seeded brief Paid Social · Sports supports four signals and leads none, so a lead view is shown with Paid Social · Gaming, PPC, ASO or Measurement.
- **Guided what-ifs cover four cases** (shared demand, store bottleneck, data not reliable, late report) on the latest report day. Every other case and input is in **All scenarios (advanced)**.
- **Refresh demo brief** recalculates from the same local data. There is no schedule and no live feed.
- **Checked in Chromium** at six sizes from 320 px to 1440 px, with extra fold checks at 1263 and 1423 px wide and a tablet and phone pass. Other browsers were not run in the automated suite.
- **Not yet tried with real users.** The first-use review was an automated independent pass, not a session with UA managers.

## Roll back to V1

- **Public demo:** build V1 (`git checkout v1.0.0`, then `npm ci && npm run build`) and publish that build to the same address. The address does not change.
- **Source:** `git checkout v1.0.0`, then `npm ci && npm run build`. To return `main` to V1, revert the V2 merge commit. The V1 standalone file is also in the V1 archive.
- **Saved data:** V1 and V2 read and write the same version 1 file through the same schema, so no migration is needed in either direction. This was checked both ways on one address: reviews saved in V1 opened in V2, and reviews edited in V2 opened in V1.
