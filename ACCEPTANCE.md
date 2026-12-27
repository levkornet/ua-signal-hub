# UA Signal Hub: acceptance report

**Result: 13 of 13 acceptance criteria passed in the tested environments.** On 27 December 2026, a clean build passed 17 domain and workflow tests and 12 Chromium browser test groups. The [public demo](https://ua-signal-hub.pplx.app/) was also exercised without sign-in in two separate browser sessions.

## Reproduce the checks

The application revision was [0eec3b0](https://github.com/levkornet/ua-signal-hub/commit/0eec3b091c5e57314f6026541c5fa557b13ac608). The clean run used Linux x64, Node 20.20.2, npm 10.8.2, TypeScript 5.6.3, Vite 7.3.8, Playwright 1.65.1 and Chromium 159.0.8154.6. See the README for first-time browser installation.

| Command, in order | Observed result |
| --- | --- |
| `npm ci --no-fund --no-audit` | Installed 209 packages from the lockfile. |
| `npm run fixtures` | Generated the meeting snapshot and 14 replay entries. All six JSON files matched the committed fixtures byte for byte. |
| `npm test` | 17 passed, 0 failed, 0 skipped. |
| `npm run build` | Type check and production build passed. One standalone HTML file, 834,168 bytes including notices. Rollup removed two misplaced annotation comments from Zod. |
| `npm run test:browser -- --capture` | 12 groups passed. Three screenshots matched the committed PNGs. |

The clean build matched the release file byte for byte. The SHA-256 of the standalone `UA Signal Hub.html` is `2c7676a437476dbe911b901d23608e1e747c537e96bd7a2d7b9fc9176dee33c6`.

## Acceptance results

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

## Public release and limits

- **Anonymous access:** The desktop session opened the brief, ran the day, inspected an evidence row, saved an ASO draft and reloaded it. Case A cleared at 110 and became a hold with stale PPC. Measurement repair and the 14:00 backfill also recalculated.
- **Independent session:** A fresh 375 × 812 session started with eight signals and no first-session draft. Case B cleared at 400 downloads. The normal baseline showed zero signals.
- **Exports:** The public Spain / Sports PPC CSV contained two current rows. The JSON held 112 historical PPC rows, two signals and the saved review. These exports serve different purposes.
- **Hosting:** The public desktop trace showed only same-origin GET requests for the page and a host-provided email-decoding script. Chromium reported unrecognized host Permissions-Policy features `interest-cohort` and `browsing-topics`, not application exceptions.
- **Boundaries:** No real campaign, source integration or shared database was tested or is connected. Save only fictional notes. Use one editing tab and export before clearing site data, switching browsers or closing an offline session. Other browser engines and physical mobile devices were not tested.

The package includes the working-screen captures in `proof/`: `01-Daily-brief.png`, `02-Evidence-detail.png` and `03-Scenario-Lab.png`. The repeatable checks are in `tests/domain.test.ts`, `tests/workflow.test.ts` and `tests/browser.mjs`.
