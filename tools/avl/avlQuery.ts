import { executeQuery } from "../mssql/connection"
import { z } from "zod"

export const avlQueryTool = {
  name: "avl_query",
  description: "Execute custom SQL SELECT queries against AVL views ([claude].[vw_AVL_FFD] for Franklin FD or [claude].[vw_AVL_FPD] for FKPD, or incident views [claude].[vw_AVL_FFD_Incident] / [claude].[vw_AVL_FPD_Incident]) for ad-hoc AVL analysis.",
  inputSchema: z.object({
    jurisdiction: z.enum(["Franklin FD", "FKPD"]).describe("Jurisdiction: 'Franklin FD' (fire) or 'FKPD' (police)"),
    sql: z.string().describe("SELECT query to execute (SELECT-only, no INSERT/UPDATE/DELETE). Reference the appropriate view via {{VIEW}} placeholder which will be replaced with the base view (e.g [claude].[vw_AVL_FFD]) or incident view (e.g [claude].[vw_AVL_FFD_Incident])."),
    useIncidentView: z.boolean().optional().describe("If true, use the incident-aware views (vw_AVL_FFD_Incident / vw_AVL_FPD_Incident) which include Incident Number and Incident ID columns. Default: false (base views)."),
    limit: z.number().optional().describe("Maximum number of rows to return (default: 500, max: 10000)"),
  }),
  handler: (async ({ jurisdiction, sql, useIncidentView = false, limit = 500 }: { jurisdiction: string; sql: string; useIncidentView?: boolean; limit?: number }) => {
    try {
      const baseViewMap: Record<string, string> = {
        "Franklin FD": "[claude].[vw_AVL_FFD]",
        "FKPD": "[claude].[vw_AVL_FPD]",
      }
      const incidentViewMap: Record<string, string> = {
        "Franklin FD": "[claude].[vw_AVL_FFD_Incident]",
        "FKPD": "[claude].[vw_AVL_FPD_Incident]",
      }
      const viewMap = useIncidentView ? incidentViewMap : baseViewMap
      const viewName = viewMap[jurisdiction]
      if (!viewName) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error: Invalid jurisdiction '${jurisdiction}'. Must be 'Franklin FD' or 'FKPD'.`,
            },
          ],
        }
      }

      const maxLimit = Math.min(Math.max(limit, 1), 10000)
      const trimmedSql = sql.trim()

      // Replace {{VIEW}} placeholder with the appropriate view name
      const sqlWithView = trimmedSql.replace(/\{\{VIEW\}\}/g, viewName)

      const hasTopOrLimit = /\b(TOP|LIMIT|OFFSET|FETCH)\b/i.test(sqlWithView)
      const limitedSql = hasTopOrLimit
        ? sqlWithView
        : `${sqlWithView} OFFSET 0 ROWS FETCH NEXT ${maxLimit} ROWS ONLY`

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
