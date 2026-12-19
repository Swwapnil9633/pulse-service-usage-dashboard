import { useState } from 'react'
import type { DataQualitySummary, ServiceSummary } from '../shared/types'
import { count, dateLabel, money, percent } from './format'

export function ServiceTable({ services, onSelect }: {
  services: ServiceSummary[]
  onSelect: (service: string) => void
}) {
  const [search, setSearch] = useState('')
  const visible = services.filter(row => row.service.includes(search.trim().toLowerCase()))
  return <section className="panel breakdown">
    <div className="tableHeading">
      <h2>Service performance</h2>
      <input type="search" aria-label="Search service table" placeholder="Search services…" value={search}
        onChange={event => setSearch(event.target.value)} />
    </div>
    <div className="scroll">
      <table>
        <thead><tr>{['Service', 'Region', 'Requests', 'Errors', 'Error rate ↓', 'Latest P95', 'Spend', 'Coverage'].map(label =>
          <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{visible.map(row => <tr key={row.service + '/' + row.region}>
          <td><button className="link" onClick={() => onSelect(row.service)}>{row.service}</button></td>
          <td>{row.region}</td>
          <td>{count(row.totalRequests)}</td>
          <td>{count(row.totalErrors)}</td>
          <td><b>{percent(row.errorRatePct, 3)}</b></td>
          <td>{row.latestP95Date ? <>{count(row.latestP95Ms)} ms <small>{dateLabel(row.latestP95Date)}</small></> : '—'}</td>
          <td>{money(row.totalCostCents)}</td>
          <td className={row.coveragePct < 100 ? 'warning' : ''}>{row.availableObservations}/{row.expectedObservations}</td>
        </tr>)}</tbody>
      </table>
    </div>
    {!visible.length && <p className="notice">No matching services. <button className="link" onClick={() => setSearch('')}>Clear search</button></p>}
  </section>
}

export function Quality({ quality }: { quality: DataQualitySummary }) {
  return <details className="panel quality">
    <summary>Data quality <span>{quality.issues.length} issues · {percent(quality.coveragePct)} coverage</span></summary>
    <p>{quality.availableObservations} of {quality.expectedObservations} expected observations · {quality.validLatencyObservations} latency readings · {quality.validCostObservations} spend readings</p>
    {quality.issues.map(issue => <div className="issue" key={issue.id}>
      <b>{dateLabel(issue.date)} · {issue.service} · {issue.region}</b>
      <span>{issue.message} {issue.originalValue !== null && `Source value: ${issue.originalValue}.`}</span>
      <small>{issue.sourceRows.length ? 'Source rows ' + issue.sourceRows.join(', ') : 'No accepted row'}</small>
    </div>)}
  </details>
}
