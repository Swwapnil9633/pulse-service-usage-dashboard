import type {
  AnalyticsRecord, DashboardFilters, DashboardResponse, DashboardSummary,
  DataQualitySummary, PreparedDataset, ServiceRegion,
} from '../shared/types'
import { expectedObservations } from './data'
import { compareWeeks } from './insights'

export class FilterError extends Error {}

function readFilters(data: PreparedDataset, query: Record<string, unknown>): DashboardFilters {
  const { service = null, from = data.minDate, to = data.maxDate } = query
  if (Object.keys(query).some(key => !['service', 'from', 'to'].includes(key))) {
    throw new FilterError('Supported filters are service, from and to.')
  }
  if (service !== null && (typeof service !== 'string' || !data.serviceRegions.some(p => p.service === service))) {
    throw new FilterError('Choose a valid service.')
  }

  function dateInRange(value: unknown): value is string {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
      && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value)
      && value >= data.minDate && value <= data.maxDate
  }

  if (!dateInRange(from) || !dateInRange(to)) {
    throw new FilterError(`Use YYYY-MM-DD between ${data.minDate} and ${data.maxDate}.`)
  }
  if (from > to) throw new FilterError('Start date must be on or before end date.')
  return { service, from, to }
}

function summarize(rows: AnalyticsRecord[]): DashboardSummary {
  let requests = 0
  let errors = 0
  let totalCostCents: number | null = null
  for (const row of rows) {
    requests += row.requests
    errors += row.errors
    if (row.costCents !== null) totalCostCents = (totalCostCents ?? 0) + row.costCents
  }
  return {
    totalRequests: rows.length ? requests : null,
    totalErrors: rows.length ? errors : null,
    errorRatePct: requests ? errors / requests * 100 : null,
    totalCostCents,
  }
}

function coverage(available: number, expected: number) {
  return {
    availableObservations: available,
    expectedObservations: expected,
    coveragePct: available / expected * 100,
  }
}

export function dashboard(data: PreparedDataset, query: Record<string, unknown> = {}): DashboardResponse {
  const filters = readFilters(data, query)
  const { service, from, to } = filters
  const selected = (pair: ServiceRegion) => !service || pair.service === service
  const inScope = (row: ServiceRegion & { date: string }) => selected(row) && row.date >= from && row.date <= to
  const pairs = data.serviceRegions.filter(selected)
  const rows = data.records.filter(inScope).sort((a, b) => a.date.localeCompare(b.date))
  const expected = [...expectedObservations(pairs, from, to)]
  const dates = [...new Set(expected.map(item => item.date))]

  const issues = data.issues.filter(inScope)
  const issueCounts: DataQualitySummary['issueCounts'] = {
    duplicate_record: 0, service_conflict: 0, normalized_service: 0,
    missing_latency: 0, negative_cost: 0, missing_observation: 0,
  }
  for (const issue of issues) issueCounts[issue.type]++

  const daily = dates.map(date => {
    const day = rows.filter(row => row.date === date)
    const totals = summarize(day)
    return {
      date,
      requests: totals.totalRequests,
      errors: totals.totalErrors,
      costCents: totals.totalCostCents,
      errorRatePct: totals.errorRatePct,
      p95Ms: service && pairs.length === 1 ? day[0]?.p95Ms ?? null : null,
      expectedObservations: pairs.length,
      availableObservations: day.length,
      isComplete: day.length === pairs.length,
    }
  })

  const services = pairs.map(pair => {
    const observations = rows.filter(row => row.service === pair.service && row.region === pair.region)
    const latest = observations.filter(row => row.p95Ms !== null).at(-1)
    return {
      ...pair,
      ...summarize(observations),
      ...coverage(observations.length, dates.length),
      latestP95Ms: latest?.p95Ms ?? null,
      latestP95Date: latest?.date ?? null,
    }
  }).sort((a, b) => (b.errorRatePct ?? -1) - (a.errorRatePct ?? -1))

  return {
    metadata: {
      availableServices: [...new Set(data.serviceRegions.map(pair => pair.service))].sort(),
      minDate: data.minDate,
      maxDate: data.maxDate,
    },
    filters, daily, services,
    summary: summarize(rows),
    quality: {
      ...coverage(rows.length, expected.length),
      missingObservations: expected.length - rows.length,
      validLatencyObservations: rows.filter(row => row.p95Ms !== null).length,
      validCostObservations: rows.filter(row => row.costCents !== null).length,
      issues, issueCounts,
    },
    insights: compareWeeks(dates, services, rows),
  }
}
