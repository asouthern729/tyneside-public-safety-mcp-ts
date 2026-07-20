import { executeQuery } from "../postgres/connection"
import { z } from "zod"

export const cadCallsByHourTool = {
  name: "cad_calls_by_hour",
  description: "Show call volume by hour of day (0–23) to identify peak activity periods. Optionally filter by jurisdiction (specific department like 'FRANKLIN PD', 'Franklin FD') or date range. Returns up to 24 rows with call counts per hour.",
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

      const results = await executeQuery(
        `
        SELECT
          EXTRACT(HOUR FROM response_date)::int AS hour_of_day,
          COUNT(*) AS call_count
        FROM cad
        WHERE 1=1
          ${ dateFilter }
          ${ jurisdictionFilter }
        GROUP BY EXTRACT(HOUR FROM response_date)
        ORDER BY hour_of_day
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
            text: `Calls by Hour of Day\n${ formatResults(results) }`,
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
