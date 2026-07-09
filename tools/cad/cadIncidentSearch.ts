import { executeQuery } from "../mssql/connection"
import { z } from "zod"

export const cadIncidentSearchTool = {
  name: "cad_incident_search",
  description: "Search and analyze CAD incidents with a slim column set optimized for large result sets. Returns incident details without raw timestamps. Date range is required to prevent unbounded queries. For custom column selection, use cad_query.",
  inputSchema: z.object({
    startDate: z.string().describe("Start date (YYYY-MM-DD format) — required"),
    endDate: z.string().describe("End date (YYYY-MM-DD format) — required"),
    incidentType: z.string().optional().describe("Filter by incident type (partial match)"),
    jurisdiction: z.string().optional().describe("Filter by jurisdiction/department (e.g., 'FRANKLIN PD')"),
    agency: z.string().optional().describe("Filter by agency ('FIRE' or 'LAW')"),
    disposition: z.string().optional().describe("Filter by disposition (partial match)"),
    limit: z.number().optional().describe("Maximum number of rows to return (default: 400, max: 2000)"),
  }),
  handler: (async ({
    startDate,
    endDate,
    incidentType,
    jurisdiction,
    agency,
    disposition,
    limit = 400,
  }: {
    startDate?: string
    endDate?: string
    incidentType?: string
    jurisdiction?: string
    agency?: string
    disposition?: string
    limit?: number
  }) => {
    try {
      // Validate required date parameters
      if (!startDate || !endDate) {
        return {
          content: [
            {
              type: "text" as const,
              text: "Error: startDate and endDate are required parameters.",
            },
          ],
        }
      }

      const maxLimit = Math.min(Math.max(limit, 1), 2000)

      // Build WHERE clause filters
      const filters: string[] = [
        `[Response Date] >= '${ startDate } 00:00:00'`,
        `[Response Date] < '${ endDate } 23:59:59'`,
      ]

      if (incidentType) {
        filters.push(`[Incident Type] LIKE '%${ incidentType.replace(/'/g, "''") }%'`)
      }
      if (jurisdiction) {
        filters.push(`[Jurisdiction] = '${ jurisdiction.replace(/'/g, "''") }'`)
      }
      if (agency) {
        filters.push(`[Agency] = '${ agency.replace(/'/g, "''") }'`)
      }
      if (disposition) {
        filters.push(`[Disposition] LIKE '%${ disposition.replace(/'/g, "''") }%'`)
      }

      const whereClause = filters.join(" AND ")

      const results = await executeQuery(
        `
        SELECT TOP ${ maxLimit }
          [Incident Number],
          CAST([Response Date] AS DATE) AS incident_date,
          DATEPART(HOUR, [Response Date]) AS hour_of_day,
          [Incident Type],
          [Problem],
          [Address],
          [Jurisdiction],
          [Agency],
          [Disposition],
          CAST(DATEDIFF(SECOND, [Phone Pick Up Time], [First Unit Arrived Time]) / 60.0 AS DECIMAL(10, 1)) AS response_minutes,
          [Latitude],
          [Longitude]
        FROM [claude].[vw_CAD_All]
        WHERE ${ whereClause }
        ORDER BY [Response Date] DESC
        `
      )

      if (results.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: "No incidents found for the specified filters.",
            },
          ],
        }
      }

      return {
        content: [
          {
            type: "text" as const,
            text: `Incident Search Results (${ results.length } rows):\n${ formatResults(results) }`,
          },
        ],
      }
    } catch (error) {
      return {
        content: [
          {
            type: "text" as const,
            text: `Error executing query: ${ error instanceof Error ? error.message : String(error) }`,
          },
        ],
      }
    }
  }) as any,
}

const formatResults = (results: any[]): string => {
  if (results.length === 0) return ""

  const keys = Object.keys(results[0])
  const colWidths = keys.map((key) =>
    Math.max(
      key.length,
      Math.max(...results.map((row) => String(row[key] ?? "").length))
    )
  )

  const header = keys
    .map((key, i) => key.padEnd(colWidths[i]))
    .join(" | ")
  const separator = colWidths.map((w) => "-".repeat(w)).join("-+-")
  const rows = results
    .map((row) =>
      keys
        .map((key, i) => String(row[key] ?? "").padEnd(colWidths[i]))
        .join(" | ")
    )
    .join("\n")

  return `${ header }\n${ separator }\n${ rows }`
}
