# UA Signal Hub

Turn cross-channel evidence into actionable acquisition decisions.

### [Open live demo](https://ua-signal-hub.pplx.app/)

V3 · Synthetic data only (all figures, brands and events are fictional) · Deterministic rules · 137 logic tests and 41 browser groups passing in Chromium · Live demo smoke-tested signed out on desktop and phone (22 of 22 checks, 27 December 2026) · Reviewed so far by automated reviewers, not by real users

![UA Signal Hub Morning Brief at 1440 by 900 showing KPI tiles and prioritised decisions](proof/v3/01-brief-1440x900.png)

## For acquisition managers

In a typical cross-channel team, Paid Social, PPC, App Acquisition / ASO and Measurement each review their own dashboard every morning. A cost spike in Paid Social can begin in a store page release, a search demand shift or a broken event mapping in another team's tool. With often no single owner of the joined view, teams can debate spend before confirming whether the funnel or the numbers broke first.

UA Signal Hub combines those views into one daily brief with at most one consolidated decision per scope. Each morning a manager opens Brief, checks cost per verified acquisition against target and matched-weekday baseline, opens the top decision to see supporting evidence and the lead role, and saves a local record or copies a short handoff. Nothing is sent outside the browser and no campaign or budget is changed.

### Two-minute tour

Nobody has to read code to use the tool. Walk through the full loop in the live demo in two minutes:

1. Open [the live demo](https://ua-signal-hub.pplx.app/). Brief opens on Paid Social Sports in Spain with three KPI tiles and today's decisions.
2. Select **Open decision** on the top card (`Check the app funnel before changing spend`) to view your next check, grouped channel evidence and unknowns.
3. Under **Try a what-if**, run **Spend back at €4,000**: cost moves from €60 to €50. Select **Reset**, then run **Restore iOS downloads to 400**: cost stays at €60, while the lead shifts from ASO to Sports social and the title changes, showing the store page is not the whole story. Select **Reset** again before saving the original decision.
4. Select **Save local decision** and **Copy handoff** to review the note for the lead role.
5. Open **Decisions**, select **Mark as open**, and select **Load synthetic follow-up report · 22 Jan** to see the measured verdict.

### Worked synthetic case: Spain, Sports, app path

On 15 January 2027, search interest is +35% while iOS page conversion fell 12 percentage points (32% to 20%). Cost per verified acquisition reached €60 against a €45 target (baseline €40, +50%), with 80 verified acquisitions against 100 and matched spend of €4,800 against €4,000 (€1,200 above target cost at observed volume).

The engine raises one decision: **Check the app funnel before changing spend**, led by **ASO**.

- **Paid Social Sports:** Check the traffic path to the app page; change no spend yet.
- **ASO:** Verify the iOS page release and that the page is live.
- **How it is measured:** success criterion is `Cost within 10% of the €45 target on at least 50 mature verified acquisitions.` The 22 January follow-up report shows cost €60 to €46 on 100 mature verified acquisitions with quality steady at 41%, recorded as **Improved**. As stated on the record, comparing two reports does not show the step caused the change.

![Decision detail panel for ES1 showing next action, evidence chips and what-if presets](proof/v3/02-decision-detail.png)

The decision panel links channel evidence, unknowns and what-if presets to one lead role without leaving Brief.

![Decisions view showing the ES1 record after loading the 22 January follow-up report](proof/v3/05-decisions-follow-up.png)

Decisions moves local drafts to open and computes a measured verdict only when a matured follow-up report is loaded.

## For technical reviewers

```mermaid
flowchart LR
  S["Validated sample file<br/>schema + token scan"] --> W["What-if inputs"]
  W --> G["Synthetic channel inputs<br/>PPC, Paid Social, app stores iOS/Android,<br/>outcome report, estimates, observations, calendar"]
  Q["D+7 quality cohort<br/>separate sidecar"] --> K["Source validation and<br/>matched KPI calculation"]
  G --> K
  G --> R["Evidence rules<br/>R01 to R10"]
  K --> E["Deterministic decision engine<br/>at most one decision per scope"]
  R --> E
  E --> U["Role-specific interface<br/>Brief, Explore, Decisions"]
  U --> L["Local decision records and<br/>measured follow-up"]
  U -. "Try a what-if" .-> W
```

### Decision logic

Pure TypeScript functions (`shared/v3/kpis.ts`, `shared/v3/business.ts`) evaluate each scope in a fixed seven-step precedence order: (1) outcome metric on hold or social governance failure, (2) cost, volume or mature quality risk, (3) non-outcome channel source on hold, (4) funnel blocker, (5) opportunity to verify (only when cost and mature quality are readable), (6) watch, and (7) healthy (no decision). Each scope emits at most one decision. In any role view, decisions led by that role sort ahead first, followed by the four priority tiers.

### Data-quality holds

Cost per verified acquisition is withheld as `N/A` whenever the outcome report is late, incomplete or fails QA, the cohort is immature, event mapping is not `PASS`, spend is missing or non-positive, the attribution window does not match (`Verified last touch`, 7 days), verified and matched counts disagree, or mature volume is below floor. Valid scopes stay readable.

### What-if recomputation

What-if presets edit inputs and rerun the same generator, KPI and decision functions. Changing the read clock in Data & rules is a separate timestamp replay with no look-ahead, not a what-if.

### Typed sample adapter

`shared/v3/adapter.ts` exports a synthetic JSON sample, validates re-imported files locally with strict Zod schemas, and converts them to what-if inputs for the generator. It requires `data_kind: 'synthetic'`, enforces a 200 KiB (204,800 bytes) file limit, rejects unknown fields, duplicate scopes and invalid counts, and scans for forbidden key/token patterns plus email, IPv4 and phone-like strings.

### Test coverage

- **Logic:** 137 tests in seven files cover the business rules and thresholds, the six audit probes, the decision records, measured follow-up, the sample adapter and the unchanged V1 and V2 regression suites.
- **Browser:** 41 Chromium groups run against the production build and the standalone file, including layout checks at 1440×900, 1280×720, 1024×768 and 390×844, keyboard and focus order, offline use and saved-decision persistence. The earlier V2 suite (14 groups) runs against the workbench at `#/v2/`.
- **Density:** the Brief must stay at or under 110 visible words at 1440×900 and 20 words per card explanation; it measures 108 and 20.
- **Live:** a smoke test of the hosted demo in fresh signed-out sessions on desktop and phone passed 22 of 22 checks.

Results, review rounds and open points are in the [acceptance report](ACCEPTANCE.md); commands are in the [testing guide](docs/testing.md).

### Reproducible build and deployment

`npm run build` runs strict TypeScript checks, bundles the app, fonts, icons and synthetic fixtures into one offline HTML file (`dist/public/index.html`) with zero runtime network calls, and generates third-party notices. The live demo is that static file on ordinary hosting. To roll back to V2, build tag `v2.0.0` and publish that file; V2 also remains reachable inside V3 at `#/v2/`.

### Thresholds

All thresholds below are illustrative prototype settings in code, not company targets.

| Setting | Value | Meaning |
| --- | --- | --- |
| Cost above target | `>= +10%` (`cpaAboveTargetPct`) | Efficiency risk when mature cost is 10%+ above scope target. |
| Cost above baseline | `>= +20%` (`cpaAboveBaselinePct`) | Efficiency risk when mature cost is 20%+ above matched-weekday baseline. |
| Volume drop | `<= -15%` (`volumeDropPct`), baseline `>= 20`, spend `> -10%` (`spendFlatPct`) | Volume risk when verified acquisitions drop 15%+ from a baseline of at least 20 and spend change is strictly above -10% (exactly -10% does not trigger). |
| Quality drop | `<= -5 pp` (`qualityDropPoints`) | Quality risk when D+7 mature quality rate falls 5+ points vs baseline. |
| Count reconciliation | `0` gap (and `> 0` verified) for cost; Hold if gap `>= 10` and `> 15%` | Any non-zero gap or zero canonical count withholds cost. Hold when gap is at least 10 and over 15% (100 vs 84 is Hold; 100 vs 85 is Watch); UK2 (100 vs 95) is Watch, ES3 (100 vs 72, mapping FAIL) is Hold. |
| Cohort maturity | `mature === true` (D+7 quality sidecar) | Immature outcome rows trigger a hold; immature quality reads N/A and blocks opportunities. |
| Minimum verified acquisitions | `20` (`minVerified`) | Below 20 always withholds cost, though the scope is not always Watch (a large drop from a healthy baseline can still be a volume risk). |
| Minimum quality cohort | `50` (`minQualityCohort`) | Quality rate requires at least 50 mature eligible acquisitions (pooled across >= 3 days for baseline). |
| Baseline weekday floor | `>= 3` of 4 matched weekdays | Fewer than 3 compatible matched weekdays leaves baseline unavailable. |
| Scope targets (EUR) | ES1/ES2/ES3/UK1/DE1 `€45`; UK2 `€46`; ES4 `€48`; UK3 `€50`; DE2 `€52`; default `€45` | Configured per-scope target cost per verified acquisition. |
| Follow-up materiality and success sample | `>= 10%` cost (`costChangePct`), `>= 50` mature verified (`minVolume`), `>= 5 pp` quality (`qualityPoints`) | Improved needs cost down 10%+ on 50+ mature verified acquisitions and quality not down 5+ points (flat quality qualifies); a quality drop of 5+ points blocks Improved and can be Worsened even if cost moved under 10%. `minVolume` (50) also sets the success-criterion sample. |

### Documentation

- [KPI formulas and N/A rules](docs/formulas.md)
- [Evidence model and precedence](docs/evidence-model.md)
- [Testing and verification guide](docs/testing.md)
- [Acceptance report](ACCEPTANCE.md)
- [V3 release notes, nine-scope pack and repository inventory](docs/release-notes-v3.md)

### Roadmap

- Usability test with real colleagues in two roles.
- Approved read-only data integrations behind the typed adapter.
- Shared, authenticated decision records.
- Outcome validation against real historical results.

### What this is and is not

- **Synthetic prototype:** invented figures, brands and events; no live ad platform, attribution feed or warehouse.
- **Deterministic engine:** no model at runtime; all decisions follow inspectable TypeScript rules.
- **Development method:** built with AI-assisted development and verified by automated checks.
- **No deployment or impact claim:** no real rollout, no measured cost-per-acquisition improvement, and no campaign, budget or platform is changed.
- **Review and browser limits:** reviews so far were automated rather than with real users; browser checks run in Chromium only.

## Versions and running locally

| Version | Reference | Status |
| --- | --- | --- |
| V3 | `main`, tag `v3.0.0`, [live demo](https://ua-signal-hub.pplx.app/) built from revision `124d544` | Current release. |
| V2 | tag `v2.0.0` | Preserved for rollback and reachable inside V3 at `#/v2/`. |
| V1 | tag `v1.0.0` | First release, kept unchanged. |

Requires Node.js `^20.19.0 || >=22.12.0` and npm:

```sh
npm ci
npm test
npm run build
npm start
```

Browser, density and live smoke checks (after `npx playwright install chromium` and `npm run build`):

```sh
npm run test:browser
npm run test:density
npm run fixtures
npm run test:browser:v2
npm run test:live -- https://ua-signal-hub.pplx.app/
```

`npm run test:live -- <url>` runs a signed-out desktop (`1440x900`) and phone (`390x844`) smoke test against a hosted copy without starting a local server.
