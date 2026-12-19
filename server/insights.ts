import type { AnalyticsRecord, InsightsResponse, ServiceSummary } from '../shared/types'

const thresholdPp = 0.5

export function compareWeeks(dates: string[], services: ServiceSummary[], rows: AnalyticsRecord[]): InsightsResponse {
  const result: InsightsResponse = {
    status: 'insufficient_range', thresholdPp,
    previousWindow: null, currentWindow: null,
    evaluatedServices: [], excludedServices: [], degradations: [],
  }
  if (dates.length < 14) return result

  const previous = dates.slice(-14, -7)
  const current = dates.slice(-7)
  result.previousWindow = { from: previous[0], to: previous[6] }
  result.currentWindow = { from: current[0], to: current[6] }

  for (const service of new Set(services.map(item => item.service))) {
    const regions = services.filter(item => item.service === service)
    const observations = rows.filter(row => row.service === service)
    function week(days: string[]) {
      const records = observations.filter(row => days.includes(row.date))
      // Ingestion guarantees at most one accepted row per day and region.
      if (records.length !== 7 * regions.length) return null
      const requests = records.reduce((sum, row) => sum + row.requests, 0)
      const errors = records.reduce((sum, row) => sum + row.errors, 0)
      return { requests, errors }
    }

    const before = week(previous)
    const after = week(current)
    if (!before || !after || !before.requests || !after.requests) {
      result.excludedServices.push({
        service,
        reason: !before || !after ? 'Missing daily observations' : 'No requests in one or both weeks',
      })
      continue
    }

    result.evaluatedServices.push(service)
    const previousErrorRatePct = before.errors / before.requests * 100
    const currentErrorRatePct = after.errors / after.requests * 100
    const changePp = currentErrorRatePct - previousErrorRatePct
    // Compare ratios before rounding, including an exact half-point increase.
    const delta = after.errors * before.requests - before.errors * after.requests
    if (delta * 100 >= thresholdPp * before.requests * after.requests) {
      const latest = regions.length === 1 ? regions[0] : null
      result.degradations.push({
        service, previousErrorRatePct, currentErrorRatePct, changePp,
        latestP95Ms: latest?.latestP95Ms ?? null,
        latestP95Date: latest?.latestP95Date ?? null,
      })
    }
  }

  result.degradations.sort((a, b) => b.changePp - a.changePp)
  result.status = result.degradations.length ? 'detected'
    : result.evaluatedServices.length ? 'stable' : 'incomplete_data'
  return result
}
