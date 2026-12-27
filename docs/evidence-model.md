# Evidence Model and Decision Layer

UA Signal Hub separates raw source ingestion, deterministic observation rules, and business decision synthesis into distinct layers:

```
8 synthetic source feeds + separate D+7 quality cohort sidecar (shared/fixtures.ts)
  -> validated fact rows (shared/schema.ts)
  -> deterministic evidence engine: gates + R01-R10 (shared/engine.ts)
  -> business decision layer: outcomes + quality sidecar + dispositions + priority (shared/v3/*)
  -> local human-reviewed decision records + measured follow-up
```

## Source feeds and owners

Every scope produces one bundle per report day containing 8 fact feeds (whose lineage independence is checked by rules, not assumed), plus a separate D+7 quality cohort sidecar (`History.quality`, not one of the 8 fact feeds). Each feed has one owning role (`feedOwner` in `shared/domain.ts`):

| Feed | Name | Owner | Role in analysis |
|---|---|---|---|
| `ppc` | Paid Search | `PPC` | Theme search interest index, impressions, clicks, spend, impression share, lost IS (budget/rank), auction overlap |
| `social` | Paid Social | Scope product (`Sports` or `Gaming`) | Creative-group impressions, reach, link clicks, spend, policy status, platform events |
| `app` | App Store (iOS) | `ASO` | Unique exposures, eligible page visitors, first-time downloads, release version, page quality |
| `android` | Store (Android) | `ASO` | Separate Android page visitors and downloads; never extrapolated to or from iOS |
| `bi` | Outcome report (Business BI) | `Measurement` | Reconciled spend, mature verified acquisitions (`canonical_count`), reconciliation cross-check (`aligned_count`), eligible visits, mapping check, and maturity status (the D+7 quality cohort is stored as a separate sidecar, not in `bi`) |
| `estimate` | Market estimates | `ASO` | Licensed modeled category download range (`low`/`high`) and rank; directional only, never actual competitor spend or installs |
| `observation` | Observations | `ASO` | Independent directional visibility survey index; corroborates direction only |
| `calendar` | Event calendar | Scope product (`Sports` or `Gaming`) | Fixture schedule with IANA timezone and confirmation state (`Confirmed`, `TBD`, `Planned`, `Cancelled`) |

## Fact row contract and lineage

Every row is validated against `factSchema` (a Zod discriminated union on `feed` in `shared/schema.ts`) and domain constraints (`constraints()` and `validateFact()` in `shared/fixtures.ts`):

- **Required metadata:** `id` (deterministic content hash), `scenario_id`, `data_kind: 'synthetic'`, `source_id`, `observed_at` (ISO timestamp), `report_date`, `coverage_state` (`complete`, `partial`, `missing`, `suppressed`, `invalid`), `source_version`, `market`, `product`, `brand`, `theme_key`, `currency: 'EUR'`, `definition`, `lineage`, `qa` (`PASS`, `FAIL`, `UNKNOWN`), `last_complete_day`, `hours` (age at read time), and `provenance`.
- **Structural constraints:** clicks cannot exceed impressions; reach cannot exceed impressions; downloads cannot exceed eligible visitors; visitors cannot exceed unique exposures; verified events cannot exceed eligible visits; estimate `low` cannot exceed `high`; complete rows cannot contain missing required fields or an incomplete local day; duplicate IDs or duplicate `(feed, market, product, brand, theme_key, report_date)` grains are rejected.
- **Lineage independence:** `lineage` tracks the upstream origin of each feed. Rules that require independent corroboration check `lineage` rather than assuming independence: `R01` blocks when search and store discovery share a lineage (`R05` integrity hold), while `R04` downgrades to a low-strength Watch when market estimates and visibility observations share an origin rather than rejecting outright.
- **Quarantine:** unparseable rows fail closed; schema-valid rows that violate domain constraints are marked `coverage_state: 'invalid'` and `qa: 'FAIL'` and logged as blocked issues.

## Freshness, coverage, and compatibility gates

- **Freshness (`limitHours`):** feeds must be at most `36` hours old at read time, except `estimate` which allows up to `72` hours. Stale rows are treated as unavailable (`unknown`), never as zero.
- **Coverage and QA (`available()`):** a row is usable only when `coverage_state === 'complete'`, it is within its freshness limit, and `qa === 'PASS'`.
- **Reconciliation (`reconciled()` / `costState()`):** BI cost calculations require `available(bi)`, `mapping === 'PASS'`, positive reconciled spend (`reconciled_spend > 0`), `attribution_model === 'Verified last touch'`, `window_days === 7`, `mature === true`, `canonical_count >= 20`, and `canonical_count === aligned_count`.
- **Compatibility (`compatible()`):** current and reference rows are only compared when they match on feed, version, market, product, brand, theme, source ID, currency, definition, and feed-specific grain (creative group, frequency grain, and social attribution label for social; attribution label and branded flag for PPC; channel, window, attribution model, and cohort for BI; OS, page, and denominator label for store; method, competitor, and OS for market estimates).

## Matched-weekday comparisons and no look-ahead

- **Matched weekdays:** each report day is compared against the same weekday 7, 14, 21, and 28 days earlier. At least 3 qualified reference days are required.
- **No look-ahead (`asPublished()`):** the read clock (`clock`, default 08:00 local market time on the morning after the report day) defines the strict temporal cutoff `asOf`. Any fact whose `observed_at > asOf` is invisible. Late releases (such as a 14:00 backfill) appear only when the read clock reaches or passes their publication time, and superseded earlier rows remain traceable via `supersededSignals()`.

## Evidence engine observations (R01 to R10)

`evaluate()` in `shared/engine.ts` evaluates the deterministic observation rules (`R01` to `R08` and `R10`; `R09` is a catalogue fallback that `evaluate()` does not emit) per scope and day:

| Rule | Title | Queue | Trigger summary |
|---|---|---|---|
| `R01` | Shared demand spike | Review | Search interest >= +25% and independent iOS visitors >= +15%, confirmed calendar for event scopes, no store conversion drop <= -5 pp |
| `R02` | Store conversion drop | Review | iOS page visitors >= +15% and page conversion <= -5 pp (>= 200 visitors) |
| `R03` | Creative fatigue risk | Review | Same creative group: frequency >= +25% and CTR <= -20% relative (>= 1,000 impressions, >= 50 clicks) |
| `R04` | Market estimate divergence | Review / Watch | Licensed estimate midpoint >= +25% (<= 72h old) while own iOS visitors < +15%; downgraded to LOW/Watch without independent observation >= +10% |
| `R05` | Measurement mismatch | Integrity | Mapping, attribution, QA, or policy failure; shared lineage where independence is required; scope mismatch; zero canonical count; or mature count gap >= 10 and > 15% |
| `R06` | Delayed source data | Integrity | Missing/partial/suppressed/invalid coverage, stale feed, unlicensed estimate, immature required cohort, unconfirmed event calendar, or conflicting discovery signals |
| `R07` | Possible channel overlap | Review | Social impressions >= +20% and branded search >= +20%, while mature canonical events stay within +/-5% |
| `R08` | Small-sample spike | Watch | Large relative movement without minimum sample volume or fewer than 3 qualified matched-weekday references |
| `R09` | Stable | Watch (catalogue fallback) | Defined in the rule catalogue; `evaluate()` does not emit `R09` when no rule fires |
| `R10` | Funnel quality decline | Review | Social CTR >= +25% relative and matched BI landing quality <= -5 pp (>= 200 eligible visits, >= 20 mature events) |

Integrity holds (`R05`, `R06`) suppress dependent rules via an explicit suppression map so broken feeds cannot emit misleading review signals. A 2-day cooldown suppresses identical unchanged non-integrity signals.

## Business decision layer

The V3 business layer (`shared/v3/*`) combines the evidence engine's observations with scoped business outcomes (cost per acquisition vs baseline and configured target, verified acquisition volume, spend, and mature quality rate) to produce **at most one consolidated `BusinessDecision` per scope**.

### Dispositions

| Disposition | Meaning |
|---|---|
| `efficiency_risk` | Mature cost per acquisition exceeds baseline (>= 20%) or target (>= 10%), verified volume drops (>= 15%) from a baseline of at least 20 while spend change is strictly above -10%, or mature quality rate drops (>= 5 pp on >= 50 eligible cohort, `riskKind: 'quality'`). Identifies whether spend, outcomes, or both drove the arithmetic. |
| `funnel_blocker` | Rising upstream discovery combined with a specific drop in store/landing conversion or downstream outcome rate. Consolidates funnel observations into one investigation rather than emitting separate conflicting cards. |
| `opportunity` | Independent, aligned demand (`R01`) or unresolved channel overlap (`R07`) with no material blocker and readable cost and mature quality (`o.cost.ok && o.qualityRate.status === 'ok'`). When cost or quality crosses a risk threshold, the disposition shifts to risk instead of promoting an opportunity. |
| `measurement_hold` | Failed or unknown critical governance, mapping, reconciliation, freshness, or maturity check blocks reliable efficiency conclusions. Lists exactly which conclusions are blocked and which owner fixes the gate. Unrelated valid scopes remain usable. |
| `watch` | Small sample, minor reconciliation gap with unavailable cost, market estimate divergence (`R04`, always Watch in the business layer), creative fatigue (`R03`), or demand/overlap with unreadable cost or quality. No spend action is proposed. |
| `healthy` | Stable outcomes and valid evidence. Produces no decision card. |

### Precedence, consolidation, and priority ordering

- **Consolidation:** multiple observations in the same scope (for example rising search interest, falling iOS page conversion, and elevated cost per acquisition in `ES1`) are merged into a single `BusinessDecision` with supporting `evidence[]`, `counterEvidence[]`, `observations[]`, and role-specific next steps.
- **Classification precedence (`classify()` in `shared/v3/business.ts`):** each scope is classified in a fixed 7-step order:
  1. **Outcome metric on hold** (`measurement_hold`): the outcome row itself cannot be read (late, incomplete, failed validation, immature, mapping failed/unconfirmed, zero acquisitions, attribution mismatch, large count gap, or unreconciled spend), or social policy/QA governance failed (`Evidence hold`).
  2. **Cost, volume, or quality risk** (`efficiency_risk`): readable outcomes crossed a cost, volume, or quality trigger (`riskKind`: `cost`, `volume`, `cost_and_volume`, or `quality` labelled `Quality risk`). Funnel and demand observations are attached as supporting evidence.
  3. **Evidence on hold** (`measurement_hold`, labelled `Evidence hold`): non-outcome integrity or source hold (shared lineage, scope mismatch, conflicting discovery signals, unconfirmed event calendar, or stale/missing required feed). Optional stale estimates or observations remain notices and do not block valid decisions.
  4. **Funnel blocker** (`funnel_blocker`): store conversion drop (`R02`) or landing quality decline (`R10`) while cost is still within its triggers.
  5. **Opportunity to verify** (`opportunity`): demand (`R01`) or overlap (`R07`) worth a bounded test, **only when both cost and quality are readable** (`o.cost.ok && o.qualityRate.status === 'ok'`). If demand rises without readable cost and quality (and no hard outcome hold already fired at step 1), it is downgraded to `watch` (`watch_demand`).
  6. **Watch** (`watch`): minor reconciliation gap with cost withheld, small-sample spike (`R08`), creative fatigue (`R03`), market estimate divergence (`R04`, always Watch in the business layer), or `R07` overlap when cost or quality is unreadable.
  7. **Healthy** (`healthy`): no trigger met; emits no decision card.
- **Role-first and priority ordering (`shared/v3/index.ts`):** when a specific role view is selected (anything other than `All`), decisions led by that role sort ahead first (`ownerRole === filters.role`). Within each group (and across the whole team in `All`), decisions are sorted deterministically by a 4-tuple `(tier, primaryKey, secondaryKey, scope.id)` without hidden scoring:
  - **Tier 0 (`Critical hold`):** outcome metric blocked (`o.cost.level === 'hold'`) ahead of a confirmed event starting within 72 hours.
  - **Tier 1 (`Validated risk`):** `efficiency_risk` and `funnel_blocker` decisions, ordered by largest amount above target (`gapToTarget = max(0, spend - target * verified)`) descending, then largest relative volume loss ascending.
  - **Tier 2 (`Hold or opportunity`):** remaining holds (`measurement_hold`) and `opportunity` decisions, ordered by earliest due date, with `opportunity` before non-critical holds on the same due date.
  - **Tier 3 (`Watch`):** `watch` items, ordered by due date.
  - **Tie-breaker:** lexical order of `scope.id`.
