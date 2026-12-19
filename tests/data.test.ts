import { expect, test } from 'vitest'
import { expectedObservations, loadDataset, prepareDataset } from '../server/data'

const sample = {
  date: '2026-10-01', service: 'mail', region: 'east',
  requests: 100, errors: 1, p95_ms: 5, cost_usd: 0.29,
}
const data = loadDataset()

test('preserves source rows when excluding duplicates and conflicts', () => {
  expect(data.rawRecords).toHaveLength(241)
  expect(data.records).toHaveLength(239)
  const expectedRows = data.rawRecords
    .map((_, index) => index + 1)
    .filter(row => row !== 91 && row !== 152)
  expect(data.records.map(record => record.sourceRow)).toEqual(expectedRows)
  expect(data.issues).toHaveLength(6)
  expect(data.issues.find(i => i.type === 'duplicate_record')?.sourceRows).toEqual([90, 91])
  expect(data.quarantinedRows).toEqual([152])
  expect(data.rawRecords[151].service).toBe('Payments-API')
  expect(data.issues.find(i => i.type === 'service_conflict')?.sourceRows).toEqual([152, 147])
})

test('missing latency and excluded cost affect only individual measurements', () => {
  expect(data.records.filter(r => r.p95Ms === null).map(r => r.sourceRow)).toEqual([38, 114])
  expect(data.records.filter(r => r.costCents === null).map(r => r.sourceRow)).toEqual([67])
  expect(data.rawRecords[66].cost_usd).toBe(-130.28)
  expect(data.records.every(r => r.costCents === null || Number.isSafeInteger(r.costCents))).toBe(true)
  const totalCostCents = data.records.reduce((sum, record) => sum + (record.costCents ?? 0), 0)
  expect(totalCostCents).toBe(1_671_325)
})

test('detects the missing gateway observation', () => {
  expect(data.serviceRegions).toHaveLength(8)
  expect([...expectedObservations(data.serviceRegions, data.minDate, data.maxDate)]).toHaveLength(240)
  expect(data.issues.filter(i => i.type === 'missing_observation')).toEqual([
    expect.objectContaining({ date: '2026-10-19', service: 'web-gateway', region: 'ap-south-1', sourceRows: [] }),
  ])
})

test('multi-region coverage includes only actual pairs and counts an entirely absent day', () => {
  const result = prepareDataset([sample, { ...sample, region: 'west' },
    { ...sample, service: 'db', date: '2026-10-03' }])
  expect(result.serviceRegions).toHaveLength(3)
  expect(result.issues).toHaveLength(6)
  expect(result.issues.some(i => i.service === 'db' && i.region === 'west')).toBe(false)
})

test('resolves service conflicts regardless of input order', () => {
  const variant = Object.freeze({ ...sample, service: 'Mail', requests: 120 })
  for (const input of [[variant, sample], [sample, variant]]) {
    const result = prepareDataset(Object.freeze(input))
    expect(result.records).toEqual([expect.objectContaining({ service: 'mail', requests: 100, costCents: 29 })])
    expect(result.quarantinedRows).toEqual([input.indexOf(variant) + 1])
  }
  expect(prepareDataset([variant]).issues[0].type).toBe('normalized_service')
  expect(variant.service).toBe('Mail')
})

test('conflicting canonical measurements are both quarantined', () => {
  const result = prepareDataset([sample, { ...sample, errors: 2 }])
  expect(result.records).toHaveLength(0)
  expect(result.quarantinedRows).toEqual([1, 2])
})

test('quarantines both variants when neither uses the canonical spelling', () => {
  const result = prepareDataset([
    { ...sample, service: 'Mail' },
    { ...sample, service: 'MAIL', requests: 120 },
  ])

  expect(result.records).toHaveLength(0)
  expect(result.quarantinedRows).toEqual([1, 2])
  const conflicts = result.issues.filter(issue => issue.type === 'service_conflict')
  expect(conflicts.map(issue => issue.sourceRows)).toEqual([[1, 2], [2, 1]])
})

test('invalid inputs fail with the offending source position', () => {
  for (const invalid of [{ errors: 101 }, { date: '2026-02-30' }, { cost_usd: 0.001 }]) {
    expect(() => prepareDataset([sample, { ...sample, ...invalid }])).toThrow('source row 2')
  }
})
