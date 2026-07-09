import { executeQuery } from "../mssql/connection"
import { z } from "zod"

export const cadTopCallTypesTool = {
  name: "cad_top_call_types",
  description: "Return the most frequent call types (Incident Type column) ranked by volume. Optionally filter by jurisdiction (specific department like 'FRANKLIN PD', 'Franklin FD') or date range.",
  inputSchema: z.object({
    jurisdiction: z.string().optional().describe("Filter by jurisdiction/department (e.g., 'FRANKLIN PD', 'Franklin FD')"),
    startDate: z.string().optional().describe("Start date (YYYY-MM-DD format, optional)"),
    endDate: z.string().optional().describe("End date (YYYY-MM-DD format, optional)"),
    limit: z.number().optional().describe("Maximum number of call types to return (default: 20)"),
  }),
  handler: (async ({ jurisdiction, startDate, endDate, limit = 20 }: { jurisdiction?: string; startDate?: string; endDate?: string; limit?: number }) => {
    try {
      let dateFilter = ""
      if (startDate && endDate) {
        dateFilter = `AND [Response Date] >= '${ startDate } 00:00:00'
          AND [Response Date] < '${ endDate } 23:59:59'`
      }

      const jurisdictionFilter = jurisdiction ? `AND [Jurisdiction] = '${ jurisdiction.replace(/'/g, "''") }'` : ""
      const topLimit = Math.min(Math.max(limit, 1), 100)

      const results = await executeQuery(
        `
        SELECT TOP ${ topLimit }
          [Incident Type],
          [Agency],
          COUNT(*) AS call_count
        FROM [claude].[vw_CAD_All]
        WHERE 1=1
          ${ dateFilter }
          ${ jurisdictionFilter }
        GROUP BY [Incident Type]
        ORDER BY call_count DESC
        `
      )

      if (results.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: "No calls found for the specified filters.",
            },
          ],
        }
      }

      return {
        content: [
          {
            type: "text" as const,
            text: `Top Call Types\n${ formatResults(results) }`,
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
