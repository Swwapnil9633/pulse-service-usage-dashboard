import { lazy, Suspense, useEffect, useState } from 'react'
import type { DashboardResponse, InsightsResponse } from '../shared/types'
import { Quality, ServiceTable } from './Details'
import { count, dateLabel, money, percent } from './format'
import './styles.css'

const UsageCharts = lazy(() => import('./UsageCharts'))

const icons = {
  pulse: 'M2 12h5l3-9 4 18 3-9h5',
  requests: 'M3 7h17l-4-4m4 4-4 4M21 17H4l4-4m-4 4 4 4',
  errors: 'M12 3 2 21h20L12 3ZM12 10v4m0 3v.3',
  spend: 'M12 2v20m5-16H9a3 3 0 0 0 0 6h6a3 3 0 0 1 0 6H6',
  trend: 'M3 18 10 11l4 4 7-9m-6 0h6v6',
}

function Icon({ name }: { name: keyof typeof icons }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[name]} /></svg>
}

function Insights({ insights, onSelect, selected }: {
  insights: InsightsResponse
  onSelect: (service: string) => void
  selected: string | null
}) {
  const { previousWindow, currentWindow, excludedServices } = insights
  const top = insights.degradations[0]
  const skipped = excludedServices.map(item => item.service + ' (' + item.reason.toLowerCase() + ')').join(', ')
  if (!top || !previousWindow || !currentWindow) {
    return <p className="notice">{insights.status === 'insufficient_range'
      ? 'Select at least 14 days to compare two complete weeks.'
      : insights.status === 'incomplete_data' ? 'Weekly comparison unavailable.'
        : `No evaluated service reached the ${insights.thresholdPp} percentage point alert threshold.`}
      {skipped && ' Excluded: ' + skipped + '.'}</p>
  }
  return <aside>
    <div className="badge"><Icon name="trend" /></div>
    <div><strong>{top.service} error rate increased by {top.changePp.toFixed(2)} percentage points</strong>
      <p>{percent(top.previousErrorRatePct)} ({dateLabel(previousWindow.from)} – {dateLabel(previousWindow.to)})
        {' → '}{percent(top.currentErrorRatePct)} ({dateLabel(currentWindow.from)} – {dateLabel(currentWindow.to)})
        {top.latestP95Date && ` · Latest P95: ${count(top.latestP95Ms)} ms on ${dateLabel(top.latestP95Date)}`}</p>
      {skipped && <small>Excluded from comparison: {skipped}</small>}
    </div>
    {!selected && <button onClick={() => onSelect(top.service)}>View {top.service} →</button>}
  </aside>
}

function Metrics({ data }: { data: DashboardResponse }) {
  const { quality, summary } = data
  const cards = [
    ['requests', 'Total requests', count(summary.totalRequests), `${quality.availableObservations} of ${quality.expectedObservations} observations`],
    ['errors', 'Error rate', percent(summary.errorRatePct, 3), count(summary.totalErrors) + ' errors'],
    ['spend', 'Reported spend', money(summary.totalCostCents), quality.issueCounts.negative_cost
      ? `${quality.issueCounts.negative_cost} negative cost excluded` : 'USD · included measurements'],
  ] as const
  return <section className="metrics">
    {cards.map(([icon, title, value, caption]) => <article key={icon} className="panel metric">
      <div className={'badge ' + icon}><Icon name={icon} /></div>
      <h2>{title}</h2><strong>{value}</strong><small>{caption}</small>
    </article>)}
  </section>
}

export default function App() {
  const [data, setData] = useState<DashboardResponse>()
  const [service, setService] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const metadata = data?.metadata

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function load() {
      setError('')
      setLoading(true)
      const query = new URLSearchParams()
      if (service) query.set('service', service)
      if (from) query.set('from', from)
      if (to) query.set('to', to)
      try {
        const response = await fetch('/api/dashboard?' + query, { signal })
        const body = await response.json()
        if (!response.ok) throw new Error(body.error.message)
        if (!signal.aborted) setData(body)
      } catch (err) {
        if (!signal.aborted) setError(err instanceof Error ? err.message : 'Could not load usage data.')
      } finally {
        if (!signal.aborted) setLoading(false)
      }
    }
    load()
    return () => controller.abort()
  }, [service, from, to, retry])

  function reset() {
    setService('')
    setFrom('')
    setTo('')
    setRetry(value => value + 1)
  }

  return <>
    <header><div className="wrap bar">
      <div className="brand"><span><Icon name="pulse" /></span>Pulse</div>
      <span className="sectionName">Service analytics</span>
      {metadata && <span className="period">Dataset · {dateLabel(metadata.minDate)} – {dateLabel(metadata.maxDate)}, {metadata.maxDate.slice(0, 4)}</span>}
    </div></header>
    <main className="wrap">
      <div className="toolbar">
        <h1>Usage overview</h1>
        {metadata && <div className="filters">
          <label>Service<select value={service} onChange={e => setService(e.target.value)}>
            <option value="">All services</option>
            {metadata.availableServices.map(name => <option key={name}>{name}</option>)}
          </select></label>
          <label>From<input type="date" min={metadata.minDate} max={metadata.maxDate}
            value={from || metadata.minDate} onChange={e => setFrom(e.target.value)} /></label>
          <label>To<input type="date" min={metadata.minDate} max={metadata.maxDate}
            value={to || metadata.maxDate} onChange={e => setTo(e.target.value)} /></label>
          <button className="link" onClick={reset}>Reset</button>
        </div>}
      </div>
      {loading ? <div className="panel state" role="status">Loading service usage…</div>
        : error ? <div className="panel state" role="alert">Unable to load usage. {error} <button onClick={() => setRetry(v => v + 1)}>Retry</button></div>
        : data && <>
          {data.quality.availableObservations === 0
            ? <div className="panel state"><h2>No usage observations available</h2>
                <p>There is no accepted record for this selection.</p>
                <button onClick={reset}>Reset filters</button></div>
            : <>
              <Metrics data={data} />
              <Insights insights={data.insights} selected={data.filters.service} onSelect={setService} />
              <Suspense fallback={<p role="status">Loading trends…</p>}>
                <UsageCharts daily={data.daily} />
              </Suspense>
              <ServiceTable services={data.services} onSelect={setService} />
            </>}
          <Quality quality={data.quality} />
        </>}
    </main>
  </>
}
