import { executeQuery as dbExecuteQuery } from "./connection"
import { z } from "zod"

export const executeQueryTool = {
  name: "execute_query",
  description: "Execute a SQL query against the Postgres database",
  inputSchema: z.object({
    sql: z.string().describe("SQL query to execute"),
    limit: z.number().optional().describe("Maximum number of rows to return (default: 500, max: 10000)"),
  }),
  handler: (async ({ sql, limit = 500 }: { sql: string; limit?: number }) => {
    try {
      const maxLimit = Math.min(Math.max(limit, 1), 10000)
      const trimmedSql = sql.trim().replace(/;+\s*$/, "")
      const hasLimitOrOffset = /\b(LIMIT|OFFSET)\b/i.test(trimmedSql)
      const limitedSql = hasLimitOrOffset ?
        trimmedSql :
        `${ trimmedSql } LIMIT ${ maxLimit }`
      const results = await dbExecuteQuery(limitedSql)

      if(results.length === 0) {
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
            text: `Error executing query: ${ error instanceof Error ? error.message : String(error) }`,
          },
        ],
      }
    }
  }) as any,
}

const resultsToTable = (results: any[]): string => {
  if(results.length === 0) return ""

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
