import { expect, test } from 'vitest'
import { loadDataset, prepareDataset } from '../server/data'
import { dashboard, FilterError } from '../server/analytics'

const data = loadDataset()
const sample = data.rawRecords[0]

test('full dashboard uses observed traffic, integer spend and scoped coverage', () => {
  const { summary, quality, daily, services } = dashboard(data)
  expect(summary).toEqual({
    totalRequests: 44_229_319, totalErrors: 167_518,
    errorRatePct: 167_518 / 44_229_319 * 100, totalCostCents: 1_671_325,
  })
  expect(quality).toMatchObject({
    expectedObservations: 240, availableObservations: 239,
    validLatencyObservations: 237, validCostObservations: 238,
  })
  expect(services).toHaveLength(8)
  expect(daily).toHaveLength(30)
  expect(daily.every(day => day.p95Ms === null)).toBe(true)
  expect(daily[18]).toMatchObject({ isComplete: false, availableObservations: 7 })
})

test('service and inclusive date filters scope metrics and issues together', () => {
  const result = dashboard(data, { service: 'payments-api', from: '2026-10-12', to: '2026-10-19' })
  expect(result.daily).toHaveLength(8)
  expect(result.daily[0].requests).toBe(92895)
  expect(result.daily[7].requests).toBe(95398)
  expect(result.quality.coveragePct).toBe(100)
  expect(result.quality.issues.map(issue => issue.type)).toEqual(['duplicate_record', 'service_conflict'])
})

test('an entirely missing day preserves its gap and null totals', () => {
  const result = dashboard(data, { service: 'web-gateway', from: '2026-10-19', to: '2026-10-19' })
  expect(result.quality).toMatchObject({ coveragePct: 0, missingObservations: 1 })
  expect(result.quality.issues).toHaveLength(1)
  expect(result.daily[0].requests).toBeNull()
  expect(Object.values(result.summary).every(value => value === null)).toBe(true)
})

test('missing individual measurements preserve other metrics and date of latest latency', () => {
  const auth = dashboard(data, { service: 'auth-api', to: '2026-10-15' })
  expect(auth.daily.at(-1)?.p95Ms).toBeNull()
  expect(auth.services[0].latestP95Date).toBe('2026-10-14')
  const search = dashboard(data, { service: 'search', from: '2026-10-09', to: '2026-10-09' })
  expect(search.summary).toMatchObject({ totalCostCents: null, totalRequests: 273809 })
  expect(search.daily[0].p95Ms).toBe(248)
  expect(search.quality.issueCounts.negative_cost).toBe(1)
})

test('observed zeros remain distinct from missing observations', () => {
  const result = dashboard(prepareDataset([{ ...sample, requests: 0, errors: 0, cost_usd: 0 }]))
  expect(result.summary).toEqual({ totalRequests: 0, totalErrors: 0, totalCostCents: 0, errorRatePct: null })
})

test.each([
  { from: '2026-10-31' }, { to: '2026-02-30' }, { from: '2026-10-03', to: '2026-10-02' },
  { service: 'missing' }, { service: ['search', 'ledger'] }, { from: '2026-10-1' }, { unexpected: 'x' },
])('rejects invalid filters %j', query => {
  expect(() => dashboard(data, query)).toThrow(FilterError)
})
