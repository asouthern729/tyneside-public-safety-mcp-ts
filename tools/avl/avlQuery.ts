import { executeQuery } from "../postgres/connection"
import { z } from "zod"

export const avlQueryTool = {
  name: "avl_query",
  description: "Execute custom SQL SELECT queries against the `avl` table for ad-hoc AVL analysis. Filter by jurisdiction directly in the SQL (e.g. WHERE jurisdiction = 'Franklin FD') — there's a single table covering all jurisdictions.",
  inputSchema: z.object({
    sql: z.string().describe("SELECT query to execute against the `avl` table (SELECT-only, no INSERT/UPDATE/DELETE)."),
    limit: z.number().optional().describe("Maximum number of rows to return (default: 500, max: 10000)"),
  }),
  handler: (async ({ sql, limit = 500 }: { sql: string; limit?: number }) => {
    try {
      const trimmedSql = sql.trim().replace(/;+\s*$/, "")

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

      if (!/\bavl\b/i.test(trimmedSql)) {
        return {
          content: [
            {
              type: "text" as const,
              text: "Error: Query must reference the `avl` table.",
            },
          ],
        }
      }

      const maxLimit = Math.min(Math.max(limit, 1), 10000)
      const hasLimitOrOffset = /\b(LIMIT|OFFSET)\b/i.test(trimmedSql)
      const limitedSql = hasLimitOrOffset
        ? trimmedSql
        : `${trimmedSql} LIMIT ${maxLimit}`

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

      const table = resultsToTable(results)
      return {
        content: [
          {
            type: "text" as const,
            text: table,
          },
        ],
      }
    } catch (error) {
      return {
        content: [
          {
            type: "text" as const,
            text: `Error executing query: ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
      }
    }
  }) as any,
}

const resultsToTable = (results: any[]): string => {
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

  return `${header}\n${separator}\n${rows}`
}
