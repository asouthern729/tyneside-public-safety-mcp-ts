import { executeQuery } from "../postgres/connection"
import { z } from "zod"

export const cadCallVolumeTool = {
  name: "cad_call_volume",
  description: "Count 9-1-1 CAD calls in a date range, optionally filtered by jurisdiction (specific department like 'FRANKLIN PD', 'Franklin FD'). Returns total count and optional breakdown by date.",
  inputSchema: z.object({
    startDate: z.string().describe("Start date (YYYY-MM-DD format)"),
    endDate: z.string().describe("End date (YYYY-MM-DD format)"),
    jurisdiction: z.string().optional().describe("Filter by jurisdiction/department (e.g., 'FRANKLIN PD', 'Franklin FD')"),
    groupByDate: z.boolean().optional().describe("Group results by date (default: false)"),
  }),
  handler: (async ({ startDate, endDate, jurisdiction, groupByDate = false }: { startDate: string; endDate: string; jurisdiction?: string; groupByDate?: boolean }) => {
    try {
      const params: any[] = [`${ startDate } 00:00:00`, `${ endDate } 23:59:59`]

      let jurisdictionFilter = ""
      if (jurisdiction) {
        params.push(jurisdiction)
        jurisdictionFilter = `AND jurisdiction = $${ params.length }`
      }

      const groupByClause = groupByDate ? "response_date::date AS call_date, " : ""
      const groupBy = groupByDate ? "response_date::date, jurisdiction" : "jurisdiction"

      const results = await executeQuery(
        `
        SELECT
          ${ groupByClause }jurisdiction,
          COUNT(*) AS call_count
        FROM cad
        WHERE response_date >= $1
          AND response_date < $2
          ${ jurisdictionFilter }
        GROUP BY ${ groupBy }
        `,
        params
      )

      if (results.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: "No calls found for the specified date range and filters.",
            },
          ],
        }
      }

      const summary = results.reduce((sum, row) => sum + Number(row.call_count || 0), 0)
      return {
        content: [
          {
            type: "text" as const,
            text: `Call Volume Report\nTotal calls: ${ summary }\n\nDetails:\n${ formatResults(results) }`,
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
