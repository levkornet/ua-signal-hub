import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { buildBrief, initial3 } from '../shared/v3'
import {
  MAX_IMPORT_BYTES,
  SAMPLE_FORMAT,
  SAMPLE_VERSION,
  briefScopes,
  sampleFile,
  toKnobs,
  validateSampleFile,
  type SampleFile,
  type SampleRow,
} from '../shared/v3/adapter'

function baseFile(overrides: Partial<SampleFile> = {}): SampleFile {
  return {
    format: SAMPLE_FORMAT,
    version: SAMPLE_VERSION,
    data_kind: 'synthetic',
    rows: [
      {
        scope_id: 'ES1',
        report_date: '2027-01-15',
        currency: 'EUR',
        matched_spend: 4800,
        verified_acquisitions: 80,
        matched_count: 80,
        mapping_check: 'PASS',
        cohort_mature: true,
      },
    ],
    ...overrides,
  }
}

function withRow(row: Record<string, unknown>): string {
  return JSON.stringify({
    format: SAMPLE_FORMAT,
    version: SAMPLE_VERSION,
    data_kind: 'synthetic',
    rows: [row],
  })
}

test('valid round trip: validateSampleFile(sampleFile()) succeeds and toKnobs produces expected inputs', () => {
  const raw = sampleFile()
  const res = validateSampleFile(raw)
  assert.equal(res.ok, true)
  if (!res.ok) return

  assert.equal(res.rows.length, briefScopes.length)
  assert.deepEqual(
    res.rows.map((r) => r.scope_id),
    [...briefScopes],
  )

  const knobs = toKnobs(res.rows) as Record<string, Record<string, unknown>>
  assert.deepEqual(knobs.ES1, {
    spend: 4800,
    events: 80,
    aligned: 80,
    mapping: 'PASS',
    mature: true,
    search: 135,
    visitors: 1250,
    downloads: 250,
  })
  assert.deepEqual(knobs.ES2, {
    spend: 5850,
    events: 156,
    aligned: 156,
    mapping: 'PASS',
    mature: true,
    search: 145,
    visitors: 1260,
    downloads: 378,
  })
  assert.deepEqual(knobs.ES3, {
    spend: 3600,
    events: 100,
    aligned: 72,
    mapping: 'FAIL',
    mature: true,
  })
  assert.deepEqual(knobs.UK1, {
    spend: 8000,
    events: 100,
    aligned: 100,
    mapping: 'PASS',
    mature: true,
  })
  assert.deepEqual(knobs.UK2, {
    spend: 4400,
    events: 100,
    aligned: 95,
    mapping: 'PASS',
    mature: true,
  })
  assert.deepEqual(knobs.UK3, {
    spend: 600,
    events: 14,
    aligned: 14,
    mapping: 'PASS',
    mature: true,
    visitors: 25,
    downloads: 6,
  })
  assert.deepEqual(knobs.DE1, {
    spend: 4200,
    events: 120,
    aligned: 120,
    mapping: 'PASS',
    mature: true,
    qualityBase: 120,
    qualityDone: 36,
    qualityMature: true,
  })
  // Expected caveats surface as warnings without failing validation
  assert.ok(res.warnings.some((w) => w.includes('ES3')))
  assert.ok(res.warnings.some((w) => w.includes('UK2')))
  assert.ok(res.warnings.some((w) => w.includes('UK3')))
})

test('missing optional values stay unknown and are never turned into zero', () => {
  const row: SampleRow = {
    scope_id: 'ES4',
    report_date: '2027-01-15',
    currency: 'EUR',
    matched_spend: 6240,
    verified_acquisitions: 142,
    matched_count: 142,
    mapping_check: 'PASS',
    cohort_mature: true,
    discovery: {
      search_interest_index: 105,
    },
  }
  const knobs = toKnobs([row]) as Record<string, Record<string, unknown>>
  assert.equal('qualityBase' in knobs.ES4, false)
  assert.equal('qualityDone' in knobs.ES4, false)
  assert.equal('qualityMature' in knobs.ES4, false)
  assert.equal(knobs.ES4.search, 105)
  assert.equal('visitors' in knobs.ES4, false)
  assert.equal('downloads' in knobs.ES4, false)
})

test('rejects empty input', () => {
  const res = validateSampleFile('   ')
  assert.equal(res.ok, false)
  if (!res.ok) assert.match(res.errors[0].message, /empty/i)
})

test('rejects invalid JSON', () => {
  const res = validateSampleFile('{ not valid json')
  assert.equal(res.ok, false)
  if (!res.ok) assert.match(res.errors[0].message, /valid JSON/i)
})

test('rejects non-object JSON root', () => {
  const res = validateSampleFile('[]')
  assert.equal(res.ok, false)
  if (!res.ok) assert.match(res.errors[0].message, /JSON object/i)
})

test('rejects files over 200 kB', () => {
  const big = JSON.stringify(baseFile()) + ' '.repeat(MAX_IMPORT_BYTES + 10)
  const res = validateSampleFile(big)
  assert.equal(res.ok, false)
  if (!res.ok) assert.match(res.errors[0].message, /too large/i)
})

test('rejects files not labelled data_kind: synthetic', () => {
  for (const badKind of ['production', 'live', 'real', undefined]) {
    const raw = JSON.stringify({ ...baseFile(), data_kind: badKind })
    const res = validateSampleFile(raw)
    assert.equal(res.ok, false)
    if (!res.ok) {
      assert.ok(res.errors.some((e) => e.path === 'data_kind' && /synthetic/i.test(e.message)))
    }
  }
})

test('rejects unknown format', () => {
  const raw = JSON.stringify({ ...baseFile(), format: 'other-export' })
  const res = validateSampleFile(raw)
  assert.equal(res.ok, false)
  if (!res.ok) assert.ok(res.errors.some((e) => e.path === 'format'))
})

test('rejects unknown version', () => {
  const raw = JSON.stringify({ ...baseFile(), version: 2 })
  const res = validateSampleFile(raw)
  assert.equal(res.ok, false)
  if (!res.ok) assert.ok(res.errors.some((e) => e.path === 'version'))
})

test('rejects empty rows array', () => {
  const raw = JSON.stringify(baseFile({ rows: [] }))
  const res = validateSampleFile(raw)
  assert.equal(res.ok, false)
  if (!res.ok) assert.ok(res.errors.some((e) => e.path === 'rows'))
})

test('rejects unknown scope IDs', () => {
  const raw = withRow({
    scope_id: 'FR1',
    report_date: '2027-01-15',
    currency: 'EUR',
    matched_spend: 4000,
    verified_acquisitions: 100,
    matched_count: 100,
    mapping_check: 'PASS',
    cohort_mature: true,
  })
  const res = validateSampleFile(raw)
  assert.equal(res.ok, false)
  if (!res.ok) assert.ok(res.errors.some((e) => e.path.endsWith('scope_id')))
})

test('rejects wrong report date', () => {
  const raw = withRow({
    scope_id: 'ES1',
    report_date: '2027-01-14',
    currency: 'EUR',
    matched_spend: 4800,
    verified_acquisitions: 80,
    matched_count: 80,
    mapping_check: 'PASS',
    cohort_mature: true,
  })
  const res = validateSampleFile(raw)
  assert.equal(res.ok, false)
  if (!res.ok)
    assert.ok(res.errors.some((e) => e.path.endsWith('report_date') && /2027-01-15/.test(e.message)))
})

test('rejects wrong currency', () => {
  const raw = withRow({
    scope_id: 'ES1',
    report_date: '2027-01-15',
    currency: 'GBP',
    matched_spend: 4800,
    verified_acquisitions: 80,
    matched_count: 80,
    mapping_check: 'PASS',
    cohort_mature: true,
  })
  const res = validateSampleFile(raw)
  assert.equal(res.ok, false)
  if (!res.ok) assert.ok(res.errors.some((e) => e.path.endsWith('currency') && /EUR/.test(e.message)))
})

test('rejects negative spend and negative counts', () => {
  const raw = withRow({
    scope_id: 'ES1',
    report_date: '2027-01-15',
    currency: 'EUR',
    matched_spend: -100,
    verified_acquisitions: -5,
    matched_count: -1,
    mapping_check: 'PASS',
    cohort_mature: true,
  })
  const res = validateSampleFile(raw)
  assert.equal(res.ok, false)
  if (!res.ok) {
    assert.ok(res.errors.some((e) => e.path.endsWith('matched_spend')))
    assert.ok(res.errors.some((e) => e.path.endsWith('verified_acquisitions')))
    assert.ok(res.errors.some((e) => e.path.endsWith('matched_count')))
  }
})

test('rejects non-integer counts', () => {
  const raw = withRow({
    scope_id: 'ES1',
    report_date: '2027-01-15',
    currency: 'EUR',
    matched_spend: 4800,
    verified_acquisitions: 80.5,
    matched_count: 80.2,
    mapping_check: 'PASS',
    cohort_mature: true,
    quality: { eligible: 100.1, completed: 30.5, mature: true },
    discovery: { search_interest_index: 135.4, ios_page_visitors: 1250.5, first_time_downloads: 250.1 },
  })
  const res = validateSampleFile(raw)
  assert.equal(res.ok, false)
  if (!res.ok) {
    assert.ok(res.errors.some((e) => e.path.endsWith('verified_acquisitions')))
    assert.ok(res.errors.some((e) => e.path.endsWith('matched_count')))
    assert.ok(res.errors.some((e) => e.path.endsWith('eligible')))
    assert.ok(res.errors.some((e) => e.path.endsWith('completed')))
    assert.ok(res.errors.some((e) => e.path.endsWith('ios_page_visitors')))
  }
})

test('rejects quality completed above eligible', () => {
  const raw = withRow({
    scope_id: 'DE1',
    report_date: '2027-01-15',
    currency: 'EUR',
    matched_spend: 4200,
    verified_acquisitions: 120,
    matched_count: 120,
    mapping_check: 'PASS',
    cohort_mature: true,
    quality: { eligible: 100, completed: 105, mature: true },
  })
  const res = validateSampleFile(raw)
  assert.equal(res.ok, false)
  if (!res.ok) assert.ok(res.errors.some((e) => e.path.endsWith('completed') && /exceed/i.test(e.message)))
})

test('rejects first-time downloads above iOS page visitors', () => {
  const raw = withRow({
    scope_id: 'ES1',
    report_date: '2027-01-15',
    currency: 'EUR',
    matched_spend: 4800,
    verified_acquisitions: 80,
    matched_count: 80,
    mapping_check: 'PASS',
    cohort_mature: true,
    discovery: { ios_page_visitors: 200, first_time_downloads: 250 },
  })
  const res = validateSampleFile(raw)
  assert.equal(res.ok, false)
  if (!res.ok) {
    assert.ok(res.errors.some((e) => e.path.endsWith('first_time_downloads') && /exceed/i.test(e.message)))
  }
})

test('rejects duplicate scope rows (more than one row per scope)', () => {
  const file = baseFile()
  file.rows.push({ ...file.rows[0] })
  const res = validateSampleFile(JSON.stringify(file))
  assert.equal(res.ok, false)
  if (!res.ok) {
    assert.ok(res.errors.some((e) => e.path === 'rows[1].scope_id' && /Duplicate/i.test(e.message)))
  }
})

test('rejects unknown extra fields at root, row, quality, and discovery levels', () => {
  const rootExtra = validateSampleFile(JSON.stringify({ ...baseFile(), notes: 'hello' }))
  assert.equal(rootExtra.ok, false)
  if (!rootExtra.ok) assert.ok(rootExtra.errors.some((e) => /Unknown field/i.test(e.message)))

  const rowExtra = validateSampleFile(
    withRow({
      scope_id: 'ES1',
      report_date: '2027-01-15',
      currency: 'EUR',
      matched_spend: 4800,
      verified_acquisitions: 80,
      matched_count: 80,
      mapping_check: 'PASS',
      cohort_mature: true,
      extra_metric: 99,
    }),
  )
  assert.equal(rowExtra.ok, false)
  if (!rowExtra.ok) assert.ok(rowExtra.errors.some((e) => /Unknown field/i.test(e.message)))

  const qualityExtra = validateSampleFile(
    withRow({
      scope_id: 'DE1',
      report_date: '2027-01-15',
      currency: 'EUR',
      matched_spend: 4200,
      verified_acquisitions: 120,
      matched_count: 120,
      mapping_check: 'PASS',
      cohort_mature: true,
      quality: { eligible: 120, completed: 36, mature: true, extra: 1 },
    }),
  )
  assert.equal(qualityExtra.ok, false)

  const discoveryExtra = validateSampleFile(
    withRow({
      scope_id: 'ES1',
      report_date: '2027-01-15',
      currency: 'EUR',
      matched_spend: 4800,
      verified_acquisitions: 80,
      matched_count: 80,
      mapping_check: 'PASS',
      cohort_mature: true,
      discovery: { search_interest_index: 135, extra: 1 },
    }),
  )
  assert.equal(discoveryExtra.ok, false)
})

test('rejects identifier and personal-data keys (user_id, device_id, customer, ip, account, campaign_id)', () => {
  for (const key of ['user_id', 'device_id', 'customer', 'ip', 'account', 'campaign_id']) {
    const raw = withRow({
      scope_id: 'ES1',
      report_date: '2027-01-15',
      currency: 'EUR',
      matched_spend: 4800,
      verified_acquisitions: 80,
      matched_count: 80,
      mapping_check: 'PASS',
      cohort_mature: true,
      [key]: 'abc123',
    })
    const res = validateSampleFile(raw)
    assert.equal(res.ok, false)
    if (!res.ok) {
      assert.ok(
        res.errors.some((e) => e.path.endsWith(key) && /identifier or personal data/i.test(e.message)),
        `Expected PII rejection for key ${key}`,
      )
    }
  }
})

test('rejects email addresses in string values', () => {
  const raw = withRow({
    scope_id: 'analyst@example.com',
    report_date: '2027-01-15',
    currency: 'EUR',
    matched_spend: 4800,
    verified_acquisitions: 80,
    matched_count: 80,
    mapping_check: 'PASS',
    cohort_mature: true,
  })
  const res = validateSampleFile(raw)
  assert.equal(res.ok, false)
  if (!res.ok) assert.ok(res.errors.some((e) => /email/i.test(e.message)))
})

test('rejects phone-like numbers in string values while allowing ISO dates', () => {
  const raw = withRow({
    scope_id: '+44 7700 900123',
    report_date: '2027-01-15',
    currency: 'EUR',
    matched_spend: 4800,
    verified_acquisitions: 80,
    matched_count: 80,
    mapping_check: 'PASS',
    cohort_mature: true,
  })
  const res = validateSampleFile(raw)
  assert.equal(res.ok, false)
  if (!res.ok) assert.ok(res.errors.some((e) => /phone/i.test(e.message)))
})

test('rejects IPv4 addresses in string values', () => {
  const raw = withRow({
    scope_id: '192.168.1.42',
    report_date: '2027-01-15',
    currency: 'EUR',
    matched_spend: 4800,
    verified_acquisitions: 80,
    matched_count: 80,
    mapping_check: 'PASS',
    cohort_mature: true,
  })
  const res = validateSampleFile(raw)
  assert.equal(res.ok, false)
  if (!res.ok) assert.ok(res.errors.some((e) => /IP address/i.test(e.message)))
})

test('end-to-end import: changing ES3 in sample file recomputes buildBrief for ES3 only and restores cost €36', () => {
  const before = buildBrief(initial3)
  const beforeES1 = before.scopes.find((s) => s.scope.id === 'ES1')!
  const beforeES2 = before.scopes.find((s) => s.scope.id === 'ES2')!
  const beforeES3 = before.scopes.find((s) => s.scope.id === 'ES3')!
  assert.equal(beforeES3.disposition, 'measurement_hold')
  assert.equal(beforeES3.cpa.value, null)

  // Import a single edited ES3 row with matched_count = 100 and mapping_check = 'PASS'
  const edited = JSON.parse(sampleFile()) as SampleFile
  const es3 = edited.rows.find((r) => r.scope_id === 'ES3')!
  edited.rows = [{ ...es3, matched_count: 100, mapping_check: 'PASS' }]

  const validated = validateSampleFile(JSON.stringify(edited))
  assert.equal(validated.ok, true)
  if (!validated.ok) return

  const tweaks = toKnobs(validated.rows)
  const after = buildBrief({ ...initial3, tweaks })
  const afterES1 = after.scopes.find((s) => s.scope.id === 'ES1')!
  const afterES2 = after.scopes.find((s) => s.scope.id === 'ES2')!
  const afterES3 = after.scopes.find((s) => s.scope.id === 'ES3')!

  // ES3 hold clears and cost €36 is restored
  assert.equal(afterES3.cpa.status, 'ok')
  assert.equal(afterES3.cpa.value, 36)
  assert.equal(afterES3.disposition, 'healthy')
  assert.equal(afterES3.decisionId, null)

  // Unchanged scopes remain identical
  assert.equal(afterES1.disposition, beforeES1.disposition)
  assert.equal(afterES1.cpa.value, beforeES1.cpa.value)
  assert.equal(afterES2.disposition, beforeES2.disposition)
  assert.equal(afterES2.cpa.value, beforeES2.cpa.value)
})
