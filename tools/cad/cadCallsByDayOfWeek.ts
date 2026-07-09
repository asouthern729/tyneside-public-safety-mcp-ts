import { executeQuery } from "../mssql/connection"
import { z } from "zod"

export const cadCallsByDayOfWeekTool = {
  name: "cad_calls_by_day_of_week",
  description: "Show call volume by day of week (1=Sunday through 7=Saturday). Optionally filter by jurisdiction (specific department like 'FRANKLIN PD', 'Franklin FD') or date range. Useful for staffing and resource planning.",
  inputSchema: z.object({
    jurisdiction: z.string().optional().describe("Filter by jurisdiction/department (e.g., 'FRANKLIN PD', 'Franklin FD')"),
    startDate: z.string().optional().describe("Start date (YYYY-MM-DD format, optional)"),
    endDate: z.string().optional().describe("End date (YYYY-MM-DD format, optional)"),
  }),
  handler: (async ({ jurisdiction, startDate, endDate }: { jurisdiction?: string; startDate?: string; endDate?: string }) => {
    try {
      let dateFilter = ""
      if (startDate && endDate) {
        dateFilter = `AND [Response Date] >= '${ startDate } 00:00:00'
          AND [Response Date] < '${ endDate } 23:59:59'`
      }

      const jurisdictionFilter = jurisdiction ? `AND [Jurisdiction] = '${ jurisdiction.replace(/'/g, "''") }'` : ""

      const results = await executeQuery(
        `
        SELECT
          DATEPART(WEEKDAY, [Response Date]) AS day_of_week,
          DATENAME(WEEKDAY, [Response Date]) AS day_name,
          COUNT(*) AS call_count
        FROM [claude].[vw_CAD_All]
        WHERE 1=1
          ${ dateFilter }
          ${ jurisdictionFilter }
        GROUP BY DATEPART(WEEKDAY, [Response Date]), DATENAME(WEEKDAY, [Response Date])
        ORDER BY day_of_week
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
            text: `Calls by Day of Week\n${ formatResults(results) }`,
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
