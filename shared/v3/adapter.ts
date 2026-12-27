// Minimal typed adapter for local synthetic sample-file import.
// Pure functions only: nothing is stored or transmitted.
import { z } from 'zod'
import { END, qualitySchema, type Case, type Knobs } from '../schema'

export const SAMPLE_FORMAT = 'ua-signal-hub-sample' as const
export const SAMPLE_VERSION = 1 as const
export const MAX_IMPORT_BYTES = 200 * 1024

export const briefScopes = ['ES1', 'ES2', 'ES3', 'ES4', 'UK1', 'UK2', 'UK3', 'DE1', 'DE2'] as const
export type BriefScopeId = (typeof briefScopes)[number]

const nonNegInt = z.number().int().min(0).max(200000)

const qualityCohortSchema = z
  .object({
    eligible: nonNegInt,
    completed: nonNegInt,
    mature: z.boolean(),
  })
  .strict()
  .superRefine((q, ctx) => {
    if (q.completed > q.eligible) {
      ctx.addIssue({
        code: 'custom',
        path: ['completed'],
        message: 'Completed quality count cannot exceed eligible cohort count.',
      })
    }
  })

const discoverySchema = z
  .object({
    search_interest_index: z.number().int().min(0).max(250).optional(),
    ios_page_visitors: nonNegInt.optional(),
    first_time_downloads: nonNegInt.optional(),
  })
  .strict()
  .superRefine((d, ctx) => {
    if (
      d.first_time_downloads !== undefined &&
      d.ios_page_visitors !== undefined &&
      d.first_time_downloads > d.ios_page_visitors
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['first_time_downloads'],
        message: 'First-time downloads cannot exceed iOS page visitors.',
      })
    }
  })

export const sampleRowSchema = z
  .object({
    scope_id: z.enum(briefScopes),
    report_date: z.literal(END),
    currency: z.literal('EUR'),
    matched_spend: z.number().finite().min(0).max(1e9),
    verified_acquisitions: nonNegInt,
    matched_count: nonNegInt,
    mapping_check: qualitySchema,
    cohort_mature: z.boolean(),
    quality: qualityCohortSchema.optional(),
    discovery: discoverySchema.optional(),
  })
  .strict()

export const sampleFileSchema = z
  .object({
    format: z.literal(SAMPLE_FORMAT),
    version: z.literal(SAMPLE_VERSION),
    data_kind: z.literal('synthetic'),
    rows: z.array(sampleRowSchema).min(1),
  })
  .strict()
  .superRefine((file, ctx) => {
    const seen = new Set<string>()
    file.rows.forEach((row, i) => {
      if (seen.has(row.scope_id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['rows', i, 'scope_id'],
          message: `Duplicate row for scope ${row.scope_id}. Only one row per scope is allowed.`,
        })
      }
      seen.add(row.scope_id)
    })
  })

export type SampleRow = z.infer<typeof sampleRowSchema>
export type SampleFile = z.infer<typeof sampleFileSchema>

export interface ValidationError {
  path: string
  message: string
}

export type ValidationResult =
  | { ok: true; rows: SampleRow[]; warnings: string[] }
  | { ok: false; errors: ValidationError[] }

/** Knobs keys populated by toKnobs(). */
export const ADAPTER_KNOB_KEYS = [
  'spend',
  'events',
  'aligned',
  'mapping',
  'mature',
  'qualityBase',
  'qualityDone',
  'qualityMature',
  'search',
  'visitors',
  'downloads',
] as const

const FORBIDDEN_TOKENS = new Set([
  'email',
  'phone',
  'mobile',
  'ssn',
  'idfa',
  'gaid',
  'adid',
  'ip',
  'customer',
  'account',
  'person',
  'cookie',
  'passport',
])

const FORBIDDEN_KEYS = new Set([
  'userid',
  'deviceid',
  'campaignid',
  'customerid',
  'accountid',
  'playerid',
  'memberid',
  'clientid',
  'sessionid',
  'ipaddress',
  'firstname',
  'lastname',
  'fullname',
  'streetaddress',
  'homeaddress',
  'phonenumber',
  'emailaddress',
  'useragent',
  'adsetid',
  'adid',
])

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i
const IPV4_RE = /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const PHONE_FULL_RE = /^\+?\d[\d\s().-]{6,}\d$/
const PHONE_EMBEDDED_RE = /(?:\+\d{1,3}[\s.-]?)(?:\(\d{2,4}\)[\s.-]?|\d{2,4}[\s.-])\d{3,4}[\s.-]?\d{3,4}/

function keyTokens(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}

function isForbiddenKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (FORBIDDEN_KEYS.has(normalized)) return true
  return keyTokens(key).some((token) => FORBIDDEN_TOKENS.has(token))
}

function looksLikePhone(value: string): boolean {
  const trimmed = value.trim()
  if (ISO_DATE_RE.test(trimmed)) return false
  if (PHONE_EMBEDDED_RE.test(trimmed)) return true
  if (!PHONE_FULL_RE.test(trimmed)) return false
  const digits = trimmed.replace(/\D/g, '')
  if (digits.length < 7 || digits.length > 15) return false
  const hasPhonePunctuation = /[+()\s]/.test(trimmed) || (trimmed.match(/-/g)?.length ?? 0) >= 2
  return hasPhonePunctuation || digits.length >= 9
}

function scanForIdentifiers(value: unknown, path: string, errors: ValidationError[]): void {
  if (typeof value === 'string') {
    if (EMAIL_RE.test(value)) {
      errors.push({
        path,
        message: 'Value looks like an email address. This import accepts aggregate synthetic data only.',
      })
    } else if (IPV4_RE.test(value)) {
      errors.push({
        path,
        message: 'Value looks like an IP address. This import accepts aggregate synthetic data only.',
      })
    } else if (looksLikePhone(value)) {
      errors.push({
        path,
        message: 'Value looks like a phone number. This import accepts aggregate synthetic data only.',
      })
    }
    return
  }
  if (Array.isArray(value)) {
    value.forEach((item, i) => scanForIdentifiers(item, `${path}[${i}]`, errors))
    return
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      const childPath = path === '$' ? key : `${path}.${key}`
      if (isForbiddenKey(key)) {
        errors.push({
          path: childPath,
          message: `Field "${key}" looks like an identifier or personal data. This import accepts aggregate synthetic data only.`,
        })
      }
      scanForIdentifiers(child, childPath, errors)
    }
  }
}

function formatPath(path: PropertyKey[]): string {
  if (path.length === 0) return '$'
  return path.reduce<string>((acc, segment) => {
    if (typeof segment === 'number') return `${acc}[${segment}]`
    const key = String(segment)
    return acc ? `${acc}.${key}` : key
  }, '')
}

function formatZodIssue(issue: z.core.$ZodIssue): ValidationError {
  const path = formatPath(issue.path)
  const leaf = issue.path.at(-1)

  if (issue.code === 'unrecognized_keys') {
    const keys = issue.keys.join(', ')
    return { path, message: `Unknown field(s) not allowed: ${keys}.` }
  }
  if (leaf === 'data_kind') {
    return { path, message: "Only files labelled data_kind: 'synthetic' can be imported." }
  }
  if (leaf === 'format') {
    return { path, message: `Unsupported format. Expected '${SAMPLE_FORMAT}'.` }
  }
  if (leaf === 'version') {
    return { path, message: `Unsupported version. Expected version ${SAMPLE_VERSION}.` }
  }
  if (leaf === 'scope_id' && issue.code !== 'custom') {
    return { path, message: `Unknown scope ID. Expected one of: ${briefScopes.join(', ')}.` }
  }
  if (leaf === 'report_date') {
    return { path, message: `Report date must be ${END}.` }
  }
  if (leaf === 'currency') {
    return { path, message: "Currency must be 'EUR'." }
  }
  if (leaf === 'mapping_check') {
    return { path, message: "Mapping check must be 'PASS', 'FAIL', or 'UNKNOWN'." }
  }
  if (issue.code === 'too_small' && issue.origin === 'array') {
    return { path, message: 'At least one scope row is required.' }
  }
  if (issue.code === 'too_small' && (issue.origin === 'number' || issue.origin === 'int')) {
    return { path, message: 'Value cannot be negative.' }
  }
  if (issue.code === 'invalid_type' && issue.expected === 'int') {
    return { path, message: 'Count must be a whole number.' }
  }
  if (issue.code === 'invalid_type') {
    return { path, message: `Invalid value type: expected ${issue.expected}.` }
  }
  return { path, message: issue.message }
}

function collectWarnings(rows: SampleRow[]): string[] {
  const warnings: string[] = []
  for (const row of rows) {
    if (!row.cohort_mature) {
      warnings.push(`${row.scope_id}: cohort is not mature; cost per acquisition will be withheld.`)
    }
    if (row.mapping_check !== 'PASS') {
      warnings.push(
        `${row.scope_id}: mapping check is ${row.mapping_check}; cost per acquisition will be withheld.`,
      )
    }
    if (row.verified_acquisitions !== row.matched_count) {
      warnings.push(
        `${row.scope_id}: verified acquisitions (${row.verified_acquisitions}) and matched count (${row.matched_count}) differ; cost per acquisition will be withheld.`,
      )
    }
    if (row.verified_acquisitions < 20) {
      warnings.push(
        `${row.scope_id}: fewer than 20 verified acquisitions (${row.verified_acquisitions}); cost per acquisition will be withheld.`,
      )
    }
    if (row.quality && !row.quality.mature) {
      warnings.push(`${row.scope_id}: quality cohort is not mature; quality rate will remain unknown.`)
    }
  }
  return warnings
}

/**
 * Returns a valid, pretty-printed synthetic sample file built from the default brief scenario table.
 * Users can download, edit, and re-import this file locally under Data & rules.
 */
export function sampleFile(): string {
  const sample: SampleFile = {
    format: SAMPLE_FORMAT,
    version: SAMPLE_VERSION,
    data_kind: 'synthetic',
    rows: [
      {
        scope_id: 'ES1',
        report_date: END,
        currency: 'EUR',
        matched_spend: 4800,
        verified_acquisitions: 80,
        matched_count: 80,
        mapping_check: 'PASS',
        cohort_mature: true,
        discovery: {
          search_interest_index: 135,
          ios_page_visitors: 1250,
          first_time_downloads: 250,
        },
      },
      {
        scope_id: 'ES2',
        report_date: END,
        currency: 'EUR',
        matched_spend: 5850,
        verified_acquisitions: 156,
        matched_count: 156,
        mapping_check: 'PASS',
        cohort_mature: true,
        discovery: {
          search_interest_index: 145,
          ios_page_visitors: 1260,
          first_time_downloads: 378,
        },
      },
      {
        scope_id: 'ES3',
        report_date: END,
        currency: 'EUR',
        matched_spend: 3600,
        verified_acquisitions: 100,
        matched_count: 72,
        mapping_check: 'FAIL',
        cohort_mature: true,
      },
      {
        scope_id: 'ES4',
        report_date: END,
        currency: 'EUR',
        matched_spend: 6240,
        verified_acquisitions: 142,
        matched_count: 142,
        mapping_check: 'PASS',
        cohort_mature: true,
      },
      {
        scope_id: 'UK1',
        report_date: END,
        currency: 'EUR',
        matched_spend: 8000,
        verified_acquisitions: 100,
        matched_count: 100,
        mapping_check: 'PASS',
        cohort_mature: true,
      },
      {
        scope_id: 'UK2',
        report_date: END,
        currency: 'EUR',
        matched_spend: 4400,
        verified_acquisitions: 100,
        matched_count: 95,
        mapping_check: 'PASS',
        cohort_mature: true,
      },
      {
        scope_id: 'UK3',
        report_date: END,
        currency: 'EUR',
        matched_spend: 600,
        verified_acquisitions: 14,
        matched_count: 14,
        mapping_check: 'PASS',
        cohort_mature: true,
        discovery: {
          ios_page_visitors: 25,
          first_time_downloads: 6,
        },
      },
      {
        scope_id: 'DE1',
        report_date: END,
        currency: 'EUR',
        matched_spend: 4200,
        verified_acquisitions: 120,
        matched_count: 120,
        mapping_check: 'PASS',
        cohort_mature: true,
        quality: {
          eligible: 120,
          completed: 36,
          mature: true,
        },
      },
      {
        scope_id: 'DE2',
        report_date: END,
        currency: 'EUR',
        matched_spend: 3060,
        verified_acquisitions: 61,
        matched_count: 61,
        mapping_check: 'PASS',
        cohort_mature: true,
      },
    ],
  }
  return JSON.stringify(sample, null, 2) + '\n'
}

/**
 * Validates a local synthetic sample file string. Pure function; never transmits data.
 */
export function validateSampleFile(text: string): ValidationResult {
  if (typeof text !== 'string' || text.trim().length === 0) {
    return {
      ok: false,
      errors: [{ path: '$', message: 'The file is empty. Provide a valid synthetic sample JSON file.' }],
    }
  }

  const byteLength = new TextEncoder().encode(text).length
  if (byteLength > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      errors: [
        {
          path: '$',
          message: `File is too large (${Math.round(byteLength / 1024)} kB). Maximum allowed size is ${MAX_IMPORT_BYTES / 1024} kB.`,
        },
      ],
    }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return {
      ok: false,
      errors: [
        {
          path: '$',
          message: 'The file is not valid JSON. Check syntax such as commas, braces, and quotation marks.',
        },
      ],
    }
  }

  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      errors: [{ path: '$', message: 'The file root must be a JSON object.' }],
    }
  }

  const piiErrors: ValidationError[] = []
  scanForIdentifiers(parsed, '$', piiErrors)
  if (piiErrors.length > 0) {
    return { ok: false, errors: piiErrors }
  }

  const result = sampleFileSchema.safeParse(parsed)
  if (!result.success) {
    return {
      ok: false,
      errors: result.error.issues.map(formatZodIssue),
    }
  }

  return {
    ok: true,
    rows: result.data.rows,
    warnings: collectWarnings(result.data.rows),
  }
}

/**
 * Maps validated sample rows to generator knob overrides per scope.
 * Missing optional values are omitted so they remain unknown and are never turned into zero.
 */
export function toKnobs(rows: SampleRow[]): Partial<Record<Case, Knobs>> {
  const out: Partial<Record<Case, Knobs>> = {}
  for (const row of rows) {
    const k: Knobs = {
      spend: row.matched_spend,
      events: row.verified_acquisitions,
      aligned: row.matched_count,
      mapping: row.mapping_check,
      mature: row.cohort_mature,
    }
    if (row.quality !== undefined) {
      k.qualityBase = row.quality.eligible
      k.qualityDone = row.quality.completed
      k.qualityMature = row.quality.mature
    }
    if (row.discovery !== undefined) {
      if (row.discovery.search_interest_index !== undefined) {
        k.search = row.discovery.search_interest_index
      }
      if (row.discovery.ios_page_visitors !== undefined) {
        k.visitors = row.discovery.ios_page_visitors
      }
      if (row.discovery.first_time_downloads !== undefined) {
        k.downloads = row.discovery.first_time_downloads
      }
    }
    out[row.scope_id] = k
  }
  return out
}
