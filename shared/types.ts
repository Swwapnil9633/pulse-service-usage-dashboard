export interface ServiceRegion {
  service: string
  region: string
}

export interface ObservationKey extends ServiceRegion {
  date: string
}

export interface RawUsageRecord extends ObservationKey {
  requests: number
  errors: number
  p95_ms: number | null
  cost_usd: number
}

export interface AnalyticsRecord extends ObservationKey {
  sourceRow: number
  requests: number
  errors: number
  p95Ms: number | null
  costCents: number | null
}

export type IssueType = 'duplicate_record' | 'service_conflict' | 'normalized_service'
  | 'missing_latency' | 'negative_cost' | 'missing_observation'

export interface DataQualityIssue extends ObservationKey {
  id: string
  type: IssueType
  sourceRows: number[]
  field: keyof RawUsageRecord | null
  originalValue: string | number | null
  action: 'excluded_record' | 'quarantined' | 'normalized' | 'preserved_null'
    | 'excluded_measurement' | 'reported_gap'
  message: string
}

export interface PreparedDataset {
  rawRecords: readonly Readonly<RawUsageRecord>[]
  records: readonly AnalyticsRecord[]
  issues: readonly DataQualityIssue[]
  quarantinedRows: readonly number[]
  serviceRegions: readonly ServiceRegion[]
  minDate: string
  maxDate: string
}

export interface DateWindow {
  from: string
  to: string
}

export interface DashboardFilters extends DateWindow {
  service: string | null
}

export interface DashboardSummary {
  totalRequests: number | null
  totalErrors: number | null
  errorRatePct: number | null
  totalCostCents: number | null
}

export interface DailyMetric {
  expectedObservations: number
  availableObservations: number
  date: string
  requests: number | null
  errors: number | null
  errorRatePct: number | null
  costCents: number | null
  p95Ms: number | null
  isComplete: boolean
}

export interface ServiceSummary extends ServiceRegion, DashboardSummary {
  expectedObservations: number
  availableObservations: number
  coveragePct: number
  latestP95Ms: number | null
  latestP95Date: string | null
}

export interface DataQualitySummary {
  expectedObservations: number
  availableObservations: number
  coveragePct: number
  missingObservations: number
  validLatencyObservations: number
  validCostObservations: number
  issueCounts: Record<IssueType, number>
  issues: DataQualityIssue[]
}

export interface DegradationInsight {
  service: string
  previousErrorRatePct: number
  currentErrorRatePct: number
  changePp: number
  latestP95Ms: number | null
  latestP95Date: string | null
}

export interface InsightsResponse {
  status: 'detected' | 'stable' | 'insufficient_range' | 'incomplete_data'
  previousWindow: DateWindow | null
  currentWindow: DateWindow | null
  thresholdPp: number
  evaluatedServices: string[]
  excludedServices: { service: string; reason: string }[]
  degradations: DegradationInsight[]
}

export interface DashboardResponse {
  metadata: { availableServices: string[]; minDate: string; maxDate: string }
  filters: DashboardFilters
  summary: DashboardSummary
  daily: DailyMetric[]
  services: ServiceSummary[]
  insights: InsightsResponse
  quality: DataQualitySummary
}

export interface ApiErrorResponse {
  error: { code: string; message: string }
}
