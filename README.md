# Pulse — service usage dashboard

Pulse helps an operations lead decide which service to investigate first. The supplied snapshot covers eight services from October 1–30, 2026. The default view flags `search` because its request-weighted error rate rose from 0.84% to 2.70% in the final week.

## Run locally

Use Node.js 22.12+ on the 22.x line and npm. From the project root, install the locked dependencies once.

```sh
npm ci
```

Start both servers with one command.

```sh
npm run dev
```

Open [localhost:5173](http://localhost:5173). Vite forwards `/api` to Express on 127.0.0.1:3001. Stop both with Ctrl+C. No database, credentials or environment file are needed. If those ports are occupied, set `UI_PORT` and `API_PORT` in the shell before starting.

On Windows, restart the terminal after installing Node. If PowerShell blocks npm.ps1, use Command Prompt or run `npm.cmd ci`, `npm.cmd run dev` and the corresponding `npm.cmd` checks. No execution-policy change is necessary.

## Using the dashboard

- Choose a service or click its name in the performance table. Dates are inclusive. Reset restores the full snapshot.
- Check traffic, error rate and spend, then hover over either chart. An amber line marks a day with incomplete observations. A missing day stays empty.
- The banner shows the largest qualifying error-rate increase. Its action filters the dashboard to that service. Excluded services are identified separately.
- Table search narrows the displayed rows only. Rows are ordered by error rate, with a date beside each latest P95. On small screens the table scrolls horizontally.
- Expand **Data quality** for the selected period's coverage, exclusions and one-based source rows. A missing observation has no accepted source row.

## Architecture

Express reads the JSON once at startup. Pure TypeScript functions prepare observations, apply filters, aggregate metrics and compare weeks. React fetches one response per selection, cancels obsolete requests and formats the results. Recharts renders the daily series. The small static input makes an in-memory scan practical.

| Path | Responsibility |
| --- | --- |
| `service-usage.json` | Original read-only snapshot |
| `server/index.ts` | HTTP routes and error responses |
| `server/data.ts` | Validation, source references, conflicts and calendar coverage |
| `server/analytics.ts` | Filters, KPI totals, daily data, regional service rows and quality counts |
| `server/insights.ts` | Weekly comparisons and eligibility |
| `shared/types.ts` | Dataset and API contracts |
| `src/App.tsx`, `src/main.tsx` | React entry, filters, request states and summary |
| `src/UsageCharts.tsx`, `src/Details.tsx` | Trends, searchable table and quality details |
| `src/format.ts`, `src/styles.css` | Display formatting and responsive layout |
| `tests/` | Vitest regression and synthetic edge cases |

## API

`GET /api/health` returns startup status and the number of accepted observations.

`GET /api/dashboard` returns `metadata`, resolved `filters`, `summary`, `daily`, `services`, `insights` and `quality`. Dates use YYYY-MM-DD. Optional parameters are `service` (exact canonical name), `from` and `to`. Omitted bounds default to the dataset limits. The metadata lists valid services and dates.

```sh
curl "http://localhost:5173/api/dashboard"
curl "http://localhost:5173/api/dashboard?service=search&from=2026-10-17&to=2026-10-30"
curl "http://localhost:5173/api/dashboard?service=web-gateway&from=2026-10-19&to=2026-10-19"
```

The full-range summary is:

```json
{
  "totalRequests": 44229319,
  "totalErrors": 167518,
  "errorRatePct": 0.37874876617476294,
  "totalCostCents": 1671325
}
```

A valid selection with no accepted rows returns HTTP 200, null totals and coverage details. The gateway example above returns zero of one expected observation. Unknown, repeated, malformed, reversed or out-of-range filters return HTTP 400 with `error.code` set to `INVALID_FILTER` and a message. Unexpected processing failures return HTTP 500 with `INTERNAL_ERROR`.

## Data decisions

Each observation represents a calendar date, canonical service and region. Expected observations use the actual service-region pairs across every calendar day, assuming each pair was active throughout the snapshot. Coverage counts accepted observations independently of individual metric availability.

| Source | Decision |
| --- | --- |
| Rows 90 and 91 | Exact duplicates are compared independently of JSON property order. Only row 90 contributes. |
| Row 152 vs 147 | Trimming and lowercasing would make `Payments-API` collide with `payments-api`. Keep the unique canonical spelling and quarantine row 152 with both references. Without a unique canonical spelling, quarantine the conflicting group. |
| Oct 19, web-gateway | Leave the gap open. There is insufficient evidence to reassign the ambiguous payments row. The conflict appears under payments, the gap under gateway. |
| Rows 38 and 114 | Preserve missing P95 as null. Keep the other metrics. |
| Row 67 | Exclude the unverified −$130.28 from spend only. A credit policy would require confirmation. |

The 241 source rows yield 239 accepted observations out of 240 expected, 237 latency values and 238 included costs. The loader rejects malformed rows with their source position. Empty or unreadable source files fail startup. Restart after replacing a snapshot.

## Metric definitions and limits

- Error rate is 100 × total errors / total requests. Zero traffic yields an unavailable rate. Spend uses integer cents. Partial totals include only observed values. No measurements means null, even for spend.
- Daily P95 is available only for a selected service with one region. Service rows show the latest measured P95 in the range with its date. Combining percentiles would require latency distributions.
- Compare the last seven selected calendar days to the immediately preceding seven. Each service needs every region-day and positive total requests in both weeks. Missing cost or latency alone does not prevent comparison.
- A rise of at least 0.5 percentage points triggers an alert. This is a heuristic. The API distinguishes `detected`, `stable`, `insufficient_range` and `incomplete_data`. A service without a valid comparison cannot trigger an alert.
- This is a local, read-only application for a small snapshot. It has no live ingestion or production hosting configuration.

## Checks

```sh
npm test
npm run typecheck
npm run build
```

Vitest checks source preservation, cost precision, conflicts, regional coverage, filtering, null handling and comparison windows. TypeScript checks both server and client. The build also type-checks and writes frontend assets to `dist/`. Use the development command to run the full stack.

## Submission notes

**What did you build?** I built a full-stack operations dashboard that surfaces worsening services, shows traffic, errors and spend, and explains gaps in the underlying data.

**How did you use Codex?** I used Codex to inspect the data, propose and implement the architecture, refactor the loader, and run tests and browser checks. I specified the quarantine policy, complete-week comparisons and backend ownership of KPI calculations.

**What would you improve with more time?** I would add an authoritative service registry with active dates so coverage could distinguish missing reports from a service that had not launched yet.
