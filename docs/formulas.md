# Formulas and Metric Rules

This document specifies the arithmetic, baseline rules, and withholding conditions used in UA Signal Hub. All values in the prototype are synthetic and denominated in EUR with a fixed fictional currency basis.

Configured thresholds below come from `defaultConfig` in `shared/v3/config.ts` (re-exported by `shared/v3/index.ts`, version `v3-prototype-1`). They are prototype settings, not real operational targets.

## Cost per verified acquisition

```
cost / acquisition = matched_spend / mature_verified_acquisitions
```

- Numerator: reconciled spend for the exact scope (market, product, path/cohort, and report day).
- Denominator: mature, independently verified acquisitions (`canonical_count`) for the same scope, attribution model (`Verified last touch`), and maturity window (`7` days).
- Minimum volume: at least `20` mature verified acquisitions (`minVerified = 20`) in the current period and on each accepted baseline day.
- Exact reconciliation: the reconciliation cross-check count (`aligned_count`) must equal `canonical_count` (`|canonical_count - aligned_count| = 0`), with `mapping = 'PASS'` and `qa = 'PASS'`.

In `shared/metrics.ts`, division (`divide(x, y, scale)`) returns `null` whenever either operand is `null`, non-finite, or `y <= 0`. Results are rounded to 8 decimal places internally before display formatting.

## Matched-weekday baseline

Comparisons use matched weekdays from the prior 4 weeks (`lookbacks = [7, 14, 21, 28]` days before the report day). At least `3` compatible, complete, fresh, and volume-qualified reference days are required for a valid baseline comparison (cost baseline requires at least `20` mature verified acquisitions on each accepted reference day; quality baseline requires at least `50` mature eligible acquisitions pooled across at least `3` prior matched weekdays, not per day).

- **V3 outcome ratios (cost per verified acquisition and D+7 quality rate):** baseline values use a **pooled ratio** over the valid matched weekdays, never an average of daily ratios:
  ```
  baseline_cpa = sum(matched_spend_i) / sum(verified_acquisitions_i)
  baseline_quality = sum(quality_completed_i) / sum(quality_eligible_i) * 100
  ```
  Averaging daily CPAs or daily quality rates weights low-volume days equally with high-volume days and distorts the true aggregate rate.
- **Evidence metrics, funnel rates, and count/index series (store conversion, landing quality, CTR, spend, verified acquisitions, search interest, impressions, visitors):** baseline values use the **median** of the qualified matched-weekday observations (`shared/metrics.ts`, `shared/v3/kpis.ts`).

## Change vs baseline and vs target

For any metric with a valid current value `now` and valid baseline `ref`:

- **Absolute change:** `abs = now - ref` (in the metric's unit: EUR, count, or percentage points).
- **Relative change (%):** `rel = ((now - ref) / ref) * 100` (returns `null` when `ref <= 0`).
- **Percentage-point change (rates only):** `points = now - ref` (expressed in `pp`, e.g. `20% - 32% = -12 pp`).

For cost per acquisition against a configured scope target (`target`):

- **Absolute difference vs target:** `abs = cpa - target`.
- **Relative difference vs target (%):** `rel = ((cpa - target) / target) * 100`.
- **Default risk triggers (`defaultConfig`):**
  - Cost above baseline by at least `20%` (`cpaAboveBaselinePct = 20`).
  - Cost above configured target by at least `10%` (`cpaAboveTargetPct = 10`).
  - Verified acquisitions down by at least `15%` (`volumeDropPct = 15`) on a baseline of at least `20` verified acquisitions (`minVerified = 20`) while spend is not down by at least `10%` (`spendFlatPct = 10`).

Configured prototype targets (EUR): `ES1: 45`, `ES2: 45`, `ES3: 45`, `ES4: 48`, `UK1: 45`, `UK2: 46`, `UK3: 50`, `DE1: 45`, `DE2: 52`, with `defaultTarget: 45` for scopes without their own entry (such as the regression scenarios).

## Above target cost at observed volume

When a scope has a valid mature cost per acquisition and a configured target, the observed amount above target is:

```
gap_to_target = max(0, matched_spend - target * verified_acquisitions)
```

**What this is:** an arithmetic measure labelled **above target cost at observed volume**, showing how much more spend was recorded on the report day than `target * verified_acquisitions` at the observed acquisition volume.

**What this is not:**

- It is not wasted spend.
- It is not expected savings or a budget recommendation.
- It is not a forecast of what would happen if spend were reduced or reallocated.

When cost per acquisition is unavailable (`N/A`), `gap_to_target` is `null`.

## Quality rate and maturity

```
quality_rate = (quality_completed / quality_eligible) * 100
```

- **Denominator:** an explicitly eligible, matured acquired cohort (`D+7` availability) with a consistent quality definition across current and baseline periods.
- **Minimum cohort size:** at least `50` mature eligible acquired users in the current period, and at least `50` pooled across at least `3` prior matched weekdays for the baseline (`minQualityCohort = 50`).
- **Risk trigger:** a decline of at least `5` percentage points (`qualityDropPoints = 5`) relative to the matched-weekday baseline.
- **Maturity gate:** if the quality cohort is immature (`qualityMature = false`), the quality rate is `null` (unknown). Unknown quality is never treated as a pass and cannot support a positive efficiency claim.

In the evidence engine (`shared/metrics.ts`), `landing quality rate` is computed separately as `canonical_count / eligible_visits * 100` (requiring `>= 200` eligible landing visits and `>= 20` mature canonical events per period).

## N/A (withholding) rules

A metric renders as `N/A` (stored as `null`, never `0`, `Infinity`, or `NaN`) when any required condition fails:

| Condition | Result |
|---|---|
| Missing, partial, suppressed, or invalid coverage | `N/A` (unknown, never zero) |
| Feed age exceeds freshness limit (`36h`, or `72h` for estimates) | `N/A` |
| `qa !== 'PASS'` or `mapping !== 'PASS'` | `N/A` for dependent metrics |
| Missing or non-positive reconciled spend (`reconciled_spend === null` or `<= 0`) | `N/A` for cost per acquisition (`hold`; paid cohort without spend is never a free acquisition) |
| Immature outcome row (`bi.mature === false`) | `N/A` for verified acquisitions and cost (`hold`); the separate D+7 quality cohort sidecar is checked independently on its own `quality.mature` flag |
| Immature quality cohort (`quality.mature === false`) | `N/A` for quality rate |
| Non-reconciled counts (`canonical_count !== aligned_count`) | `N/A` for cost per acquisition, with explicit reason (`hold` when gap is `>= 10` and `> 15%` of verified count; `watch` otherwise) |
| Zero or non-positive denominator (`<= 0`) | `N/A` (`hold` when `canonical_count` is zero) |
| Below sample floor (`< 20` verified acquisitions for CPA; `< 50` eligible cohort for quality; `< 200` visitors for store conversion; `< 1,000` impressions or `< 50` clicks for CTR) | `N/A` for judgment / risk claims |
| Fewer than 3 qualified matched-weekday reference days | Trend baseline is unavailable (`baseline = null`, baseline change `N/A`), while a valid current-day cost can still be computed and checked against target |
| Incompatible scope, currency, attribution model, window, or definition across dates | Reference day excluded from baseline |

Totals across scopes with different paths or definitions are never fabricated.

## Why platform-attributed events are never summed with verified outcomes

Each ad platform (`ppc`, `social`) reports `platform_event_count` under its own attribution model and lookback window (for example `Platform · 7d click` for search and `Platform · 7d click / 1d view` for social). Those counts are not deduplicated across channels and do not match the canonical business cohort definition (`Verified last touch`, `7` days, mature `D+7`).

Summing platform-attributed events across channels double-counts shared journeys, and substituting platform events for verified acquisitions breaks the denominator of cost per acquisition. Platform counts are therefore kept strictly separate as channel-level delivery context and never enter verified outcome totals or cost calculations.
