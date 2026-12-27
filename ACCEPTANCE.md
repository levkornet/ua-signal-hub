# UA Signal Hub: acceptance report

This report has two parts. The first covers the V2 UX revision, which was published to the public demo on 27 December 2026 and merged into `main`. The second is the unchanged record of the V1 release (tag `v1.0.0`).

## V2 UX revision

**Result: all nine pre-handoff checks passed in the tested environment.** On 27 December 2026 the production build passed 29 domain, workflow and story tests and 14 Chromium browser groups (19 checks, six screen sizes). An independent first-use review was run against the built application in three passes; its findings were fixed and re-tested, and the few points left open are listed below. After these checks V2 was published to the public address, where the browser suite was repeated (see Published site).

### Reproduce the checks

Run on 27 December 2026 in a fresh clone at revision `fdd91c0`. Later commits change only this report and the README. Linux x64, Node 20.20.2, npm 10.8.2, TypeScript 5.6.3, Vite 7.3.8, Playwright 1.65.1 and Chromium 159.0.8154.6.

| Command, in order | Observed result |
| --- | --- |
| `npm ci --no-fund --no-audit` | Installed 209 packages from the lockfile, which is the V1 file. No dependency was added for V2. |
| `npm run fixtures` | Snapshot `SYN-2701-2027-01-15-1ppuxbn`, 8 open signals, 14 replays. All generated JSON files matched the committed V1 fixtures byte for byte (`git status` stayed clean). |
| `npm test` | 29 passed, 0 failed, 0 skipped: the 17 V1 tests unchanged, plus 12 story and what-if tests (S01 to S12). |
| `npm run build` | Type check and production build passed. One standalone HTML file, 950,965 bytes including notices. |
| `npm run test:browser -- --capture` | 14 groups passed (19 checks). Ten screenshots written to `proof/v2/`: nine byte-identical to the committed files, one differing by 14 anti-aliased pixels in the sidebar text. |

`git diff v1.0.0 -- shared/engine.ts shared/rules.ts shared/metrics.ts shared/fixtures.ts shared/schema.ts` is empty: the signal engine, rules, thresholds, fixtures and saved-data schema are the V1 files. The SHA-256 of the standalone `UA Signal Hub.html` built from this revision is `bfab2745e36ef2fde952fc21a4401484e9a1e5a0fda8bc7168ddbcb4ea06fb99`; the fresh clone and the working copy produced the same file.

### Pre-handoff checks

| # | Check | Result | Evidence |
| --- | --- | --- | --- |
| 1 | Default Today, earlier routes, scope and role context, eight meeting signals, zero baseline alerts | Pass | Today opens with a computed sentence and three decision cards. `#/signals`, `#/matrix`, `#/market` and `#/channels` open the matching tab; an unknown address opens Today. Meeting demo: 5 to review, 2 data issues, 1 watch only. Normal baseline: 0. Market, product, report date and role filters change the counts and the sentence; a role view never hides a failed source it depends on. (V01, V06, V07, S01, S06) |
| 2 | What-ifs A, B, E and H2, reset, and scenarios C/C2, D, F/F2, G, H | Pass | Search interest at 110 clears A. Late search data replaces the review with a data issue. Downloads at 400 clear B (conversion 32%). Matching the two counts with the mapping check still failing stays on hold with cost N/A; matching counts and passing the check gives €40. The 14:00 report gives €47.62 on 84 events and is never read at 08:00. C2, F2 and the remaining cases recompute; undo and Restore meeting demo return all eight signals. (V04, V05, S09, S10, T04 to T06) |
| 3 | Evidence uses the pertinent metric and source for each case | Pass | Overlap: social impressions 80,000 → 112,000 and branded search 100 → 130 against verified events 80 → 82. Store: conversion 32% → 20% (12 percentage points). Market: modeled range 1,800–2,200 → 2,800–3,600. Reporting hold: independent count 100 as the reference, matched feed 72, mapping check FAIL, platform events kept separate. No card substitutes a generic click rate and no chip adds sources together. (S02 to S05, S11, V02) |
| 4 | No look-ahead, report date versus read date, stable IDs, no duplicate actions, history kept on reset | Pass | The late cohort is withheld until its publish hour. The header states the report day and the read time separately. Re-running the brief and replaying leave one review per signal with one audit trail. Reset keeps saved reviews. Filters alone do not change source data. (V03, V05, T04, T09) |
| 5 | Local review draft from Today, My work, status and role changes, reload, audit, exports | Pass | One save creates a draft with an optional note. My work opens on the saved draft; the count strip shows it. Defer, reject and resolve need a reason and one confirmation. The draft survives reload. The confirmation states that no message was sent and nobody was assigned. Team brief and CSV carry the synthetic label and the active scope. Tests use fresh browser profiles, so no saved user state is touched. (V03, T09, T10) |
| 6 | 90-second demo with Back, Next, Exit and restore | Pass | Three steps. Each outcome is recomputed when the button is pressed. Reviews are switched off inside the demo, nothing is written to storage, and filters and inputs return on exit, on finish and after a reload. The demo keeps the chosen role. In every role at 1263 × 720 the button to press and Next are visible before the click, and the outcome and Next after it. (V08, V13) |
| 7 | Visual inspection at 1280 × 720, 1440 × 900, tablet and phone | Pass | At 1280 × 720: the sentence, two complete cards and the third card's tags, headline and actions. At 1440 × 900: all three cards. Both also hold at 1263 and 1423 wide, the layout widths of those windows with a visible scrollbar. Guided what-if buttons are above the fold at both sizes and the outcome is brought into view. No horizontal page scroll at 1440, 1280, 1024, 760, 375 or 320 wide across every destination, drawer, the lab and the demo. Skip link, keyboard open and close, focus return and drawer scroll reset checked. Evidence rows step down to two lines or a stacked tile when long numbers do not fit, and no parts of a row overlap at 800, 390 or 320 wide. A one-off layout sweep outside the suite loaded Today in six role views on two report days, the demo steps, the lab what-ifs, the draft form, the evidence panel and the other screens at 19 to 30 widths from 320 to 1920: no element left the viewport and no row parts overlapped. Every captured screenshot was inspected. (V01, V04, V09, V10, V13) |
| 8 | Unit tests, production build, console and network | Pass | Results above. No console warning or error, no uncaught exception and no request outside the local origin during the browser run. The single file works with networking disabled and with animation frames blocked. Damaged saved data is left untouched until an explicit archive. (V11, V12, V14) |
| 9 | Independent first-use review | Pass after fixes | Three passes, summarised below. The fixes are held in place by V13. |

### First-use review

An independent automated reviewer used the built V2 preview as a first-time Paid Social Sports manager: a fresh browser profile at 1280 × 720, the interface only (no source code, README or tests), and about 90 seconds of use per pass (roughly 20 actions). Each pass answered five questions from what the screen says: what changed today, why it matters to Paid Social Sports, what to do next, what evidence is missing or not usable, and what happens when a source is late. Three passes were run, each on the build that followed the previous round of fixes. The results below condense the reviewer's reports: the third from its full text, the first two from the reviewer's own summaries, because their original wording was not retained.

| Pass | Build | Result |
| --- | --- | --- |
| 1 | First V2 build | All five questions could be answered from the interface. About 20 points of friction or contradiction were reported. Examples: the role was not asked for and the demo ignored it; the comparison period was not named; "today", the report date and the read time were easy to confuse; the what-if outcome landed below the fold; tags and brands were not defined; the reset buttons were unclear. |
| 2 | After the first round of fixes | All five answered. Of the earlier points, 14 were confirmed fixed and the rest partly fixed; none was untouched. Nine new problems were reported. The two most important: a what-if made in the Scenario Lab carried over to Today without being labelled, and in a role view the demo's button sat behind a pinned Back and Next bar. |
| 3 | After the second round of fixes | All five answered with high confidence, four of them from Today after two actions; the late-source question needed the demo. Nothing suggested that real campaigns, people or messages are affected. Of the nine problems: five fixed, three partly, one not fixed. Five further minor points were listed. The reviewer's assessment: none of them blocks a handoff. |

**Pass 3 in detail**

| Problem from pass 2 | Verdict in pass 3 | Follow-up after pass 3 |
| --- | --- | --- |
| A lab what-if reached Today with no what-if wording | Fixed: a "What-if applied" line with "Undo what-if" on every screen | Wording tightened: "Results that depend on it are hypothetical until you undo it." |
| Demo button hidden behind Back and Next in a role view | Fixed: visible on all three steps | Checked by script for every role at 1263 × 720 |
| "usual Friday" label above a data-age row | Not fixed | Fixed: with a status row first, the label sits directly above the first comparison row |
| Legend wording versus tag wording; strength labels undefined | Partly: strength defined; legend still below the cards; "Watch only" undefined | A "Card status" line now defines Needs review, Data issue and Watch only. The legend stays under the cards |
| Late-data card named the lead but not the reader's part | Fixed | None |
| Layout: badge, toast, lab labels, a wrapped link, legend in the evidence panel | Partly: badge and lab labels fixed; toast still covers content for about five seconds and now has a close button; one long link still wraps; the panel legend continues below its fold | Left as is |
| Three role controls with two naming schemes; unexplained "Reset" | Partly: names closer, "Reset filters" also cleared the role | The one-click prompt uses the picker's names for Paid Social, with PPC and ASO kept short. "Reset filters" now clears market, product and report day and keeps the role |
| "Publish the 14:00 report" and two Demo guide sentences | Fixed | None |
| Navigation count changing during the demo | Fixed | None |

Further points from pass 3 and what was done:

- **What-if line on Today when nothing there changes.** The line no longer says every screen shows the hypothetical. It says that results depending on it are hypothetical.
- **Late report table.** The outcome now says when the newly readable value is level with the usual Friday, which is why it equals that column, and the note under the table was corrected: a calculated metric such as cost shows its usual value once a reading can calculate it.
- **Leftover terms.** "Search proxy" reads "search interest index" on screen (the rule catalogue and source data are unchanged). Two Demo guide sentences were reworded. "Defer" and "Meeting demo" explain themselves on hover.
- **Small layout.** The flag in the next-event line no longer wraps onto its own line.
- **Left as is.** The header says "08:00 local" across markets while a single-market evidence panel names the zone. Three Business context rows carry the same values, which is a property of the seeded data. The role can still be chosen in two places and is shown as a removable chip.

The follow-ups in the last column and in this list were made after pass 3. They are covered by the automated checks and by inspecting the screenshots, and were not put through a fourth independent pass. Check V13 keeps the first-use fixes in place.

### Not tested, and limits

- Chromium only. Firefox, Safari and physical phones or tablets were not tested; phone and tablet results come from Chromium at those window sizes.
- No screen reader session was run. Keyboard order, focus return, labels and roles were checked by script.
- The first-use review was an independent automated reviewer working from the running interface, not a colleague. Its last pass did not exercise saving a draft, Refresh demo brief, exports, Explore signals, My work or Data & QA; those are covered by the scripted checks only. A short session with one or two UA managers is still worth doing before wider use.
- Saved data was checked across versions with one review and one draft (see Published site), not with every field or a long history.
- Reviews, roles and the audit trail are local to one browser. They are a simulation of a review workflow, not shared or multi-user collaboration, authentication or a secure audit log.
- All data is synthetic. No real campaign, source integration, spend or person is connected or affected, and nothing is sent anywhere.
- The page title and description in the static page head still carry V1 wording ("Daily brief"). They show in link previews and until the application starts; the tab title is correct once it has loaded.

### Published site

V2 was published to [the public demo](https://ua-signal-hub.pplx.app/) on 27 December 2026 from revision `9110e1a`, using the standalone file with the SHA-256 given above. The hosting platform obfuscates the e-mail addresses in the licence notices and adds its own decoder script from the same address, so the served page is slightly larger than the file (951,578 bytes).

| Check | Result |
| --- | --- |
| Review of dependencies, secrets and risky patterns before publishing | No blocking or warning findings. `npm audit`: 0 critical, 0 high and 3 moderate advisories, all in build-time tooling; 0 in the dependencies that ship. No secrets, no environment files, no embedded frames and no requests to other addresses at run time. |
| Saved data across versions, on one local address | A profile written by V1 (one new review, deferred, next to V1's four example reviews) opened in V2 with no invalid-data notice, and loading left the saved reviews unchanged. V2 then resolved that review and added a draft; the file stayed version 1. The edited profile opened in V1 again, with the saved reviews unchanged by loading and both reviews listed. No console errors or warnings in either version. |
| Browser suite against the public address | The same 14 groups (19 checks) passed in fresh sessions, 13 of them against the public address; the offline-file group is local by nature. No application console errors or warnings and no requests to other addresses. The only console notes came from the hosting platform's `Permissions-Policy` header. |

### Roll back

V1 is tag `v1.0.0`. To put V1 back on the public address, build it (`git checkout v1.0.0 && npm ci && npm run build`) and publish that build to the same address. To return `main` to V1, revert the V2 merge commit. Reviews saved in either version open in the other.

## V1 release record

The text below is the acceptance report of the V1 release (tag `v1.0.0`), kept as written apart from the heading levels and the location of the three screenshots. Where it mentions the public demo, it means the V1 version served there until 27 December 2026.

**Result: 13 of 13 acceptance criteria passed in the tested environments.** On 27 December 2026, a clean build passed 17 domain and workflow tests and 12 Chromium browser test groups. The [public demo](https://ua-signal-hub.pplx.app/) was also exercised without sign-in in two separate browser sessions.

### Reproduce the checks

The application revision was [0eec3b0](https://github.com/levkornet/ua-signal-hub/commit/0eec3b091c5e57314f6026541c5fa557b13ac608). The clean run used Linux x64, Node 20.20.2, npm 10.8.2, TypeScript 5.6.3, Vite 7.3.8, Playwright 1.65.1 and Chromium 159.0.8154.6. See the README for first-time browser installation.

| Command, in order | Observed result |
| --- | --- |
| `npm ci --no-fund --no-audit` | Installed 209 packages from the lockfile. |
| `npm run fixtures` | Generated the meeting snapshot and 14 replay entries. All six JSON files matched the committed fixtures byte for byte. |
| `npm test` | 17 passed, 0 failed, 0 skipped. |
| `npm run build` | Type check and production build passed. One standalone HTML file, 834,168 bytes including notices. Rollup removed two misplaced annotation comments from Zod. |
| `npm run test:browser -- --capture` | 12 groups passed. Three screenshots matched the committed PNGs. |

The clean build matched the release file byte for byte. The SHA-256 of the standalone `UA Signal Hub.html` is `2c7676a437476dbe911b901d23608e1e747c537e96bd7a2d7b9fc9176dee33c6`.

### Acceptance results

The simulated report date is 15 January 2027, not the date of testing. Seed 2701 produced snapshot `SYN-2701-2027-01-15-1ppuxbn`: 56 days, 4,032 synthetic source rows, five reviews, two integrity holds and one watch item.

| ID | Result | Evidence |
| --- | --- | --- |
| T01 | Pass | Opened the single file with networking disabled. Today rendered; an offline draft survived a same-tab reload. |
| T02 | Pass | Checked exact scenario counts and ratios, missing and zero denominators, weighted rates and percentage points. Store conversion from 32% to 20% is a 12-point drop, or 37.5% relative. |
| T03 | Pass | Used lags 7, 14, 21 and 28. Partial or incompatible rows did not qualify. Fewer than three valid dates gave no baseline. Checked local dates and daylight saving offsets. |
| T04 | Pass | A through H triggered R01 through R08 respectively. I and the normal preset gave zero alerts. C2 flagged a funnel issue; F2 refused cross-OS support; H2 withheld the mature count of 84 until 14:00 and preserved one linked history. |
| T05 | Pass | Stale search, unknown policy and non-independent evidence suppressed shared demand. A 72 versus 100 count mismatch blocked CPQE. After the counts and mapping agreed, CPQE was €40. |
| T06 | Pass | A at index 110, B at 400 downloads and C at 2,016 clicks cleared their alerts. A stale estimate caused a hold. Reset restored all eight meeting signals. |
| T07 | Pass | Spain / Sports showed two signals, one with the ASO role and none on the earlier test date. Exercised four channel tabs, OS selection, search, incompatible matrix scopes and linked calendar observations. |
| T08 | Pass | Checked current and baseline source IDs, definitions, alternatives, two evidence charts, comparison toggle and scoring. Case A had priority 100; blocked cases had no opportunity score. |
| T09 | Pass | Assigned a role with a required reason, reloaded, deferred, resolved and reran without duplicates. Checked the audit trail, experiment, learning log and actions export. |
| T10 | Pass | Downloaded the filtered CSV and JSON. Checked scope, the synthetic label, nulls, quoting and spreadsheet-safe text. JSON retained historical rows; CSV reflected the current table. |
| T11 | Pass | Checked all eight sections and the evidence drawer at 1440 × 900, 1024 × 768, 760 × 900, 375 × 812 and 320 × 720. Verified chart and control bounds, keyboard resizing, Escape and focus return. |
| T12 | Pass | Local production tests recorded no uncaught exceptions, console warnings, console errors or outside requests. Public hosting diagnostics are noted separately. |
| T13 | Pass | Rejected invalid counts, duplicate keys, bad versions and inconsistent history. Corrupt browser data remained unchanged until explicit archival; the recovery copy kept the original bytes. |

### Public release and limits

- **Anonymous access:** The desktop session opened the brief, ran the day, inspected an evidence row, saved an ASO draft and reloaded it. Case A cleared at 110 and became a hold with stale PPC. Measurement repair and the 14:00 backfill also recalculated.
- **Independent session:** A fresh 375 × 812 session started with eight signals and no first-session draft. Case B cleared at 400 downloads. The normal baseline showed zero signals.
- **Exports:** The public Spain / Sports PPC CSV contained two current rows. The JSON held 112 historical PPC rows, two signals and the saved review. These exports serve different purposes.
- **Hosting:** The public desktop trace showed only same-origin GET requests for the page and a host-provided email-decoding script. Chromium reported unrecognized host Permissions-Policy features `interest-cohort` and `browsing-topics`, not application exceptions.
- **Boundaries:** No real campaign, source integration or shared database was tested or is connected. Save only fictional notes. Use one editing tab and export before clearing site data, switching browsers or closing an offline session. Other browser engines and physical mobile devices were not tested.

The package includes the working-screen captures, now in `proof/v1/`: `01-Daily-brief.png`, `02-Evidence-detail.png` and `03-Scenario-Lab.png`. The repeatable checks are in `tests/domain.test.ts`, `tests/workflow.test.ts` and `tests/browser.mjs`.
