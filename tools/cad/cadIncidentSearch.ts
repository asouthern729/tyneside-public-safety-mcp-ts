import { executeQuery } from "../mssql/connection"
import { z } from "zod"

export const cadIncidentSearchTool = {
  name: "cad_incident_search",
  description: "Search and analyze CAD incidents with a slim column set optimized for large result sets. Returns incident details without raw timestamps. Use datePreset for quick filtering (last24h, last7d, last30d) or specify startDate/endDate. For custom column selection, use cad_query.",
  inputSchema: z.object({
    startDate: z.string().optional().describe("Start date (YYYY-MM-DD format) — optional if using datePreset"),
    endDate: z.string().optional().describe("End date (YYYY-MM-DD format) — optional if using datePreset"),
    datePreset: z.enum(["last24h", "last7d", "last30d"]).optional().describe("Quick date filter: 'last24h', 'last7d', or 'last30d' (takes precedence over startDate/endDate)"),
    incidentType: z.string().optional().describe("Filter by incident type (partial match, case-insensitive)"),
    problem: z.string().optional().describe("Filter by problem code (partial match)"),
    jurisdiction: z.string().optional().describe("Filter by jurisdiction/department (exact match, e.g., 'FRANKLIN PD')"),
    agency: z.string().optional().describe("Filter by agency ('FIRE' or 'LAW')"),
    disposition: z.string().optional().describe("Filter by disposition (partial match)"),
    limit: z.number().optional().describe("Maximum number of rows to return (default: 400, max: 2000)"),
  }),
  handler: (async ({
    startDate,
    endDate,
    datePreset,
    incidentType,
    problem,
    jurisdiction,
    agency,
    disposition,
    limit = 400,
  }: {
    startDate?: string
    endDate?: string
    datePreset?: string
    incidentType?: string
    problem?: string
    jurisdiction?: string
    agency?: string
    disposition?: string
    limit?: number
  }) => {
    try {
      // Resolve date range from preset or explicit dates
      let resolvedStartDate = startDate
      let resolvedEndDate = endDate

      if (datePreset) {
        const today = new Date()
        today.setUTCHours(0, 0, 0, 0)
        // filters below use "< end 23:59:59", i.e. end is inclusive of its whole day,
        // so the end boundary must be yesterday for the window to stop at today 00:00
        const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000)

        switch (datePreset) {
          case "last24h":
            resolvedStartDate = yesterday.toISOString().split("T")[0]
            resolvedEndDate = yesterday.toISOString().split("T")[0]
            break
          case "last7d":
            resolvedStartDate = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]
            resolvedEndDate = yesterday.toISOString().split("T")[0]
            break
          case "last30d":
            resolvedStartDate = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]
            resolvedEndDate = yesterday.toISOString().split("T")[0]
            break
        }
      }

      // Validate resolved date parameters
      if (!resolvedStartDate || !resolvedEndDate) {
        return {
          content: [
            {
              type: "text" as const,
              text: "Error: Either provide datePreset ('last24h', 'last7d', 'last30d') or both startDate and endDate in YYYY-MM-DD format.",
            },
          ],
        }
      }

      const maxLimit = Math.min(Math.max(limit, 1), 2000)

      // Build WHERE clause filters
      const filters: string[] = [
        `[Response Date] >= '${ resolvedStartDate } 00:00:00'`,
        `[Response Date] < '${ resolvedEndDate } 23:59:59'`,
      ]

      if (incidentType) {
        filters.push(`[Incident Type] LIKE '%${ incidentType.replace(/'/g, "''") }%'`)
      }
      if (problem) {
        filters.push(`[Problem] LIKE '%${ problem.replace(/'/g, "''") }%'`)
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
