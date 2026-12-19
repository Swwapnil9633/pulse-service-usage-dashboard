import { readFileSync } from 'node:fs'
import type {
  AnalyticsRecord, DataQualityIssue, ObservationKey, PreparedDataset,
  RawUsageRecord, ServiceRegion,
} from '../shared/types'

function validate(value: unknown, row: number): asserts value is RawUsageRecord {
  const error = `Invalid usage record at source row ${row}`
  if (!value || typeof value !== 'object') throw new Error(error)

  const record = value as Partial<RawUsageRecord>
  const { date, service, region, requests, errors, p95_ms, cost_usd } = record

  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)
    || !Number.isFinite(Date.parse(date)) || !new Date(date).toISOString().startsWith(date)) {
    throw new Error(`${error}: invalid date`)
  }
  if (typeof service !== 'string' || !service.trim()) {
    throw new Error(`${error}: invalid service`)
  }
  if (typeof region !== 'string' || !region || region.trim() !== region) {
    throw new Error(`${error}: invalid region`)
  }

  if (typeof requests !== 'number' || !Number.isSafeInteger(requests) || requests < 0) {
    throw new Error(`${error}: invalid request count`)
  }
  if (typeof errors !== 'number' || !Number.isSafeInteger(errors) || errors < 0 || errors > requests) {
    throw new Error(`${error}: invalid error count`)
  }
  if (p95_ms !== null && (typeof p95_ms !== 'number' || !Number.isFinite(p95_ms) || p95_ms < 0)) {
    throw new Error(`${error}: invalid latency`)
  }

  if (typeof cost_usd !== 'number' || !Number.isFinite(cost_usd)) {
    throw new Error(`${error}: invalid cost`)
  }
  const cents = Math.round(cost_usd * 100)
  if (!Number.isSafeInteger(cents) || cents / 100 !== cost_usd) {
    throw new Error(`${error}: cost must be representable in whole cents`)
  }
}

function normalizeService(service: string) {
  return service.trim().toLowerCase()
}

function keyOf({ date, service, region }: ObservationKey) {
  return JSON.stringify([date, service, region])
}

export function* expectedObservations(serviceRegionPairs: readonly ServiceRegion[], from: string, to: string) {
  const end = Date.parse(to)
  for (let time = Date.parse(from); time <= end; time += 86_400_000) {
    const date = new Date(time).toISOString().slice(0, 10)
    for (const pair of serviceRegionPairs) yield { ...pair, date }
  }
}

export function prepareDataset(input: unknown): PreparedDataset {
  if (!Array.isArray(input) || !input.length) throw new Error('Expected a non-empty usage array')
  const rawRecords = input.map((value: unknown, index) => {
    validate(value, index + 1)
    return Object.freeze({ ...value })
  })
  const records: AnalyticsRecord[] = []
  const issues: DataQualityIssue[] = []
  const quarantinedRows: number[] = []
  const serviceRegionPairs = new Map<string, ServiceRegion>()
  const rowsByKey = new Map<string, number[]>()
  const firstRowByFingerprint = new Map<string, number>()
  let minDate = rawRecords[0].date
  let maxDate = minDate

  function addIssue(key: ObservationKey, details: Omit<DataQualityIssue, keyof ObservationKey | 'id'>) {
    const { type, sourceRows } = details
    issues.push({
      ...key,
      id: [type, keyOf(key), ...sourceRows].join(':'),
      ...details,
    })
  }

  rawRecords.forEach((raw, index) => {
    const row = index + 1
    const { date, region } = raw
    const service = normalizeService(raw.service)
    const key = { date, service, region }
    if (date < minDate) minDate = date
    if (date > maxDate) maxDate = date
    serviceRegionPairs.set(JSON.stringify([service, region]), { service, region })

    // JSON property order should not affect duplicate detection.
    const fields = Object.entries(raw).sort(([a], [b]) => a.localeCompare(b))
    const fingerprint = JSON.stringify(fields)
    const firstRow = firstRowByFingerprint.get(fingerprint)
    if (firstRow !== undefined) {
      addIssue(key, {
        type: 'duplicate_record',
        sourceRows: [firstRow, row],
        action: 'excluded_record',
        message: 'Exact repeat of an earlier source row.',
        field: null,
        originalValue: null,
      })
      return
    }
    firstRowByFingerprint.set(fingerprint, row)

    const id = keyOf(key)
    const group = rowsByKey.get(id) ?? []
    group.push(row)
    rowsByKey.set(id, group)
  })

  for (const rows of rowsByKey.values()) {
    const firstRecord = rawRecords[rows[0] - 1]
    const service = normalizeService(firstRecord.service)
    const key = { service, region: firstRecord.region, date: firstRecord.date }
    const canonicalRows = rows.filter(row => rawRecords[row - 1].service === service)

    // Only a unique canonical spelling can resolve competing measurements.
    let acceptedRow: number | undefined
    if (rows.length === 1) {
      acceptedRow = rows[0]
    } else if (canonicalRows.length === 1) {
      acceptedRow = canonicalRows[0]
    }

    for (const row of rows) {
      const raw = rawRecords[row - 1]
      if (row !== acceptedRow) {
        quarantinedRows.push(row)
        addIssue(key, {
          type: 'service_conflict',
          sourceRows: [row, ...rows.filter(other => other !== row)],
          action: 'quarantined',
          message: acceptedRow
            ? 'Identifier collides with a canonical observation for this date and region. Ownership is unverified.'
            : 'Conflicting observations have no unique canonical row. All are quarantined.',
          field: 'service',
          originalValue: raw.service,
        })
        continue
      }

      if (raw.service !== service) {
        addIssue(key, {
          type: 'normalized_service',
          sourceRows: [row],
          action: 'normalized',
          message: 'Normalized service spelling for grouping.',
          field: 'service',
          originalValue: raw.service,
        })
      }
      if (raw.p95_ms === null) {
        addIssue(key, {
          type: 'missing_latency',
          sourceRows: [row],
          action: 'preserved_null',
          message: 'No latency measurement supplied.',
          field: 'p95_ms',
          originalValue: null,
        })
      }

      const costCents = raw.cost_usd < 0 ? null : Math.round(raw.cost_usd * 100)
      if (costCents === null) {
        addIssue(key, {
          type: 'negative_cost',
          sourceRows: [row],
          action: 'excluded_measurement',
          message: 'Unverified negative charge excluded from spend.',
          field: 'cost_usd',
          originalValue: raw.cost_usd,
        })
      }

      records.push({
        ...key,
        sourceRow: row,
        requests: raw.requests,
        errors: raw.errors,
        p95Ms: raw.p95_ms,
        costCents,
      })
    }
  }

  const serviceRegions = [...serviceRegionPairs.values()]
  const observedKeys = new Set(records.map(keyOf))
  for (const key of expectedObservations(serviceRegions, minDate, maxDate)) {
    if (!observedKeys.has(keyOf(key))) {
      addIssue(key, {
        type: 'missing_observation',
        sourceRows: [],
        action: 'reported_gap',
        message: 'No accepted observation for this service, region and day.',
        field: null,
        originalValue: null,
      })
    }
  }

  return { rawRecords, records, issues, quarantinedRows, serviceRegions, minDate, maxDate }
}

export function loadDataset(): PreparedDataset {
  const file = new URL('../service-usage.json', import.meta.url)
  return prepareDataset(JSON.parse(readFileSync(file, 'utf8')))
}
