import { executeQuery } from "./connection"
import { z } from "zod"

const VALID_IDENTIFIER = /^[a-zA-Z_][a-zA-Z0-9_]*$/

export const getTablePreviewTool = {
  name: "get_table_preview",
  description: "Get sample rows from a table to preview its data",
  inputSchema: z.object({
    table: z.string().describe("Table name"),
    limit: z.number().describe("Number of rows to preview (default: 5)").optional(),
  }),
  handler: (async ({
    table,
    limit = 5,
  }: {
    table: string
    limit?: number
  }) => {
    try {
      if (!VALID_IDENTIFIER.test(table)) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error: Invalid table name '${ table }'.`,
            },
          ],
        }
      }

      const rows = await executeQuery(
        `SELECT * FROM "${ table }" LIMIT $1`,
        [Math.min(limit, 100)]
      )

      if(rows.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Table ${ table } is empty.`,
            },
          ],
        }
      }

      const table_str = resultsToTable(rows)
      return {
        content: [
          {
            type: "text" as const,
            text: `Preview of ${ table } (${ rows.length } rows):\n${ table_str }`,
          },
        ],
      }
    } catch (error) {
      return {
        content: [
          {
            type: "text" as const,
            text: `Error previewing table: ${ error instanceof Error ? error.message : String(error) }`,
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
