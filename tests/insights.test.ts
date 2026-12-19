import { expect, test } from 'vitest'
import { dashboard } from '../server/analytics'
import { loadDataset, prepareDataset } from '../server/data'

const data = loadDataset()
const fortnight = Array.from({ length: 14 }, (_, i) => ({
  ...data.rawRecords[0], date: '2026-10-' + String(i + 1).padStart(2, '0'),
  requests: 1000, errors: i < 7 ? 10 : 15, p95_ms: null,
}))

test('compares the last two calendar weeks and excludes an incomplete previous week', () => {
  const { insights } = dashboard(data)
  expect(insights.previousWindow).toEqual({ from: '2026-10-17', to: '2026-10-23' })
  expect(insights.currentWindow).toEqual({ from: '2026-10-24', to: '2026-10-30' })
  expect(insights.excludedServices.map(s => s.service)).toEqual(['web-gateway'])
  expect(insights.degradations.map(s => s.service)).toEqual(['search'])
  expect(insights.degradations[0].changePp).toBeCloseTo(1.85457, 4)
})

test('short ranges and missing current days cannot generate alerts', () => {
  expect(dashboard(data, { from: '2026-10-18' }).insights.status).toBe('insufficient_range')
  const gateway = dashboard(data, { service: 'web-gateway', to: '2026-10-22' })
  expect(gateway.insights.status).toBe('incomplete_data')
  expect(gateway.insights.degradations).toEqual([])
})

test('includes the exact threshold despite missing latency', () => {
  expect(dashboard(prepareDataset(fortnight)).insights.degradations[0].changePp).toBe(0.5)
  const varied = fortnight.map((row, i) => i === 13 ? { ...row, requests: 10, errors: 0 } : row)
  expect(dashboard(prepareDataset(varied)).insights.status).toBe('stable')
})

test('a single error on a low-volume day does not dominate the weekly rate', () => {
  const varied = fortnight.map((row, i) => i === 13
    ? { ...row, requests: 1, errors: 1 }
    : { ...row, errors: 10 })
  expect(dashboard(prepareDataset(varied)).insights.status).toBe('stable')
})

test('requires every regional observation and positive weekly traffic', () => {
  const extra = { ...fortnight[0], region: 'other' }
  const result = dashboard(prepareDataset([...fortnight, extra]), { service: extra.service })
  expect(result.insights.status).toBe('incomplete_data')
  expect(result.daily[0].p95Ms).toBeNull()
  const idle = fortnight.map(row => ({ ...row, requests: 0, errors: 0 }))
  expect(dashboard(prepareDataset(idle)).insights.status).toBe('incomplete_data')
})
