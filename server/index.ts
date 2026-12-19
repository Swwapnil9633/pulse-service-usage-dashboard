import express from 'express'
import { dashboard, FilterError } from './analytics'
import { loadDataset } from './data'

const dataset = loadDataset()
const app = express()
app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok', observations: dataset.records.length })
})
app.get('/api/dashboard', (request, response) => {
  try {
    response.json(dashboard(dataset, request.query))
  } catch (error) {
    if (error instanceof FilterError) {
      response.status(400).json({ error: { code: 'INVALID_FILTER', message: error.message } })
      return
    }
    console.error(error)
    response.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Could not load usage data.' } })
  }
})

const port = Number(process.env.API_PORT || 3001)
app.listen(port, '127.0.0.1', error => {
  if (error) throw error
  console.log(`API ready on port ${port}`)
})
