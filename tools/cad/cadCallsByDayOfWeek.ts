import { executeQuery } from "../postgres/connection"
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
      const params: any[] = []
      let dateFilter = ""
      if (startDate && endDate) {
        params.push(`${ startDate } 00:00:00`, `${ endDate } 23:59:59`)
        dateFilter = `AND response_date >= $${ params.length - 1 } AND response_date < $${ params.length }`
      }

      let jurisdictionFilter = ""
      if (jurisdiction) {
        params.push(jurisdiction)
        jurisdictionFilter = `AND jurisdiction = $${ params.length }`
      }

      // Postgres EXTRACT(DOW ...) is 0=Sunday..6=Saturday; +1 preserves the
      // 1=Sunday..7=Saturday convention this tool has always documented.
      const results = await executeQuery(
        `
        SELECT
          (EXTRACT(DOW FROM response_date) + 1)::int AS day_of_week,
          TRIM(TO_CHAR(response_date, 'Day')) AS day_name,
          COUNT(*) AS call_count
        FROM cad
        WHERE 1=1
          ${ dateFilter }
          ${ jurisdictionFilter }
        GROUP BY EXTRACT(DOW FROM response_date), TRIM(TO_CHAR(response_date, 'Day'))
        ORDER BY day_of_week
        `,
        params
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
