// Illustrative prototype settings for the business-decision layer. Not company targets.
export const CONFIG_VERSION = 'v3-prototype-1'
/** Tests may pass a changed copy to prove that a trigger matters. */
export interface Config {
  version: string
  /** Cost is a risk when it is at least this far above its matched baseline, in %. */
  cpaAboveBaselinePct: number
  /** Cost is a risk when it is at least this far above the configured target, in %. */
  cpaAboveTargetPct: number
  /** Verified acquisitions at least this far below baseline, in %, while spend is not down by spendFlatPct. */
  volumeDropPct: number
  spendFlatPct: number
  /** Quality rate at least this many percentage points below baseline. */
  qualityDropPoints: number
  /** Minimum mature eligible cohort for a quality reading, in each period. */
  minQualityCohort: number
  /** Minimum mature verified acquisitions for a cost reading. */
  minVerified: number
  /** Configured target cost per verified acquisition, by scope ID. */
  targets: Record<string, number>
  /** Target used for a scope without its own entry (the regression scenarios). */
  defaultTarget: number
}
export const defaultConfig: Config = {
  version: CONFIG_VERSION,
  cpaAboveBaselinePct: 20,
  cpaAboveTargetPct: 10,
  volumeDropPct: 15,
  spendFlatPct: 10,
  qualityDropPoints: 5,
  minQualityCohort: 50,
  minVerified: 20,
  targets: { ES1: 45, ES2: 45, ES3: 45, ES4: 48, UK1: 45, UK2: 46, UK3: 50, DE1: 45, DE2: 52 },
  defaultTarget: 45,
}
