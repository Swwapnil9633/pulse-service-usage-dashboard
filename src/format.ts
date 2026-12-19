export const count = (n: number | null) => n === null ? '—' : n.toLocaleString('en-US')
export const money = (cents: number | null) => cents === null ? '—'
  : (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
export const percent = (n: number | null, digits = 2) => n === null ? '—' : n.toFixed(digits) + '%'
export const dateLabel = (date: string) => new Date(date).toLocaleDateString('en-US', {
  timeZone: 'UTC', month: 'short', day: 'numeric',
})
