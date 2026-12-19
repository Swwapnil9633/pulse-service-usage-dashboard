import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { DailyMetric } from '../shared/types'
import { count, dateLabel, percent } from './format'

export default function UsageCharts({ daily }: { daily: DailyMetric[] }) {
  const partial = daily.filter(day => !day.isComplete)
  const tickCount = Math.min(6, daily.length)
  const ticks = Array.from({ length: tickCount }, (_, index) => {
    const position = tickCount === 1 ? 0 : Math.round(index * (daily.length - 1) / (tickCount - 1))
    return daily[position].date
  })

  return <section className="charts">
    {(['requests', 'errorRatePct'] as const).map(metric => {
      const traffic = metric === 'requests'
      const color = traffic ? '#375de7' : '#db533d'
      const title = traffic ? 'Daily requests' : 'Daily error rate'
      return <article key={metric} className="panel chart">
        <h2><i style={{ background: color }} />{title}</h2>
        <div className="plot">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={daily} margin={{ top: 8, right: 22, left: 0, bottom: 0 }} title={title}>
              <defs><linearGradient id={metric} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.19} />
                <stop offset="100%" stopColor={color} stopOpacity={0.01} />
              </linearGradient></defs>
              <CartesianGrid vertical={false} stroke="#e4e9f1" strokeDasharray="4 4" />
              <XAxis dataKey="date" ticks={ticks} tickFormatter={dateLabel} tickMargin={9} axisLine={false} tickLine={false} />
              <YAxis width={52} tickFormatter={n => traffic
                ? Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(n)
                : n + '%'} tickLine={false} axisLine={false} />
              {partial.map(day => <ReferenceLine key={day.date} x={day.date} stroke="#bd8118" strokeDasharray="4 3" />)}
              <Tooltip filterNull={false} content={({ payload }) => {
                const day: DailyMetric | undefined = payload?.[0]?.payload
                if (!day) return null
                return <div className="tip">
                  {dateLabel(day.date)}
                  <strong>{traffic ? count(day.requests) + ' requests' : percent(day.errorRatePct, 3) + ' error rate'}</strong>
                  {!day.isComplete && <span>Partial · {day.availableObservations}/{day.expectedObservations} observations</span>}
                </div>
              }} />
              <Area dataKey={metric} type="linear" stroke={color} strokeWidth={2.4}
                fill={`url(#${metric})`} isAnimationActive={false}
                dot={daily.length <= 14 ? { r: 3, fill: color } : false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
        {!!partial.length && <small className="warning">┆ Incomplete data · {partial.map(day => dateLabel(day.date)).join(', ')}</small>}
      </article>
    })}
  </section>
}
