import { executeQuery } from "../postgres/connection"
import { z } from "zod"

export const cadQueryTool = {
  name: "cad_query",
  description: "Execute a read-only SQL SELECT query against the `cad` table for targeted lookups and custom analysis not covered by the other CAD tools. Returns all selected columns including raw timestamps, which can be verbose for large result sets — for broad analytical queries returning many rows, use cad_incident_search instead. Only SELECT statements are permitted. Note: incident_number is stored as varchar — use single-quoted string comparisons (e.g., WHERE incident_number = '2606129975').",
  inputSchema: z.object({
    sql: z.string().describe("SELECT query to execute against the `cad` table"),
    limit: z.number().optional().describe("Maximum number of rows to return (default: 500, max: 10000)"),
  }),
  handler: (async ({ sql, limit = 500 }: { sql: string; limit?: number }) => {
    try {
      const trimmedSql = sql.trim().replace(/;+\s*$/, "")

      // Validate it's a SELECT statement
      if (!/^\s*SELECT\b/i.test(trimmedSql)) {
        return {
          content: [
            {
              type: "text" as const,
              text: "Error: Only SELECT queries are permitted.",
            },
          ],
        }
      }

      // Validate it references the cad table
      if (!/\bcad\b/i.test(trimmedSql)) {
        return {
          content: [
            {
              type: "text" as const,
              text: "Error: Query must reference the `cad` table.",
            },
          ],
        }
      }

      const maxLimit = Math.min(Math.max(limit, 1), 10000)
      const hasLimitOrOffset = /\b(LIMIT|OFFSET)\b/i.test(trimmedSql)
      const limitedSql = hasLimitOrOffset ? trimmedSql : `${ trimmedSql } LIMIT ${ maxLimit }`

      const results = await executeQuery(limitedSql)

      if (results.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: "Query executed successfully. No results returned.",
            },
          ],
        }
      }

      const table = formatResults(results)
      return {
        content: [
          {
            type: "text" as const,
            text: `Results (${ results.length } rows):\n${ table }`,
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
