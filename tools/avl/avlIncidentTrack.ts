import { executeQuery } from "../mssql/connection"
import { z } from "zod"

export const avlIncidentTrackTool = {
  name: "avl_incident_track",
  description: "Retrieve the complete breadcrumb trail (all AVL GPS pings) for one or more units on a specific incident, sorted by time. Works with the incident-aware views [claude].[vw_AVL_FFD_Incident] and [claude].[vw_AVL_FPD_Incident]. Useful for replaying unit movement and computing travel elapsed time.",
  inputSchema: z.object({
    jurisdiction: z.enum(["Franklin FD", "FKPD"]).describe("Jurisdiction: 'Franklin FD' (fire) or 'FKPD' (police)"),
    incidentNumber: z.string().describe("Incident Number (varchar format, e.g. '2605128269') — do not parse as integer"),
    unit: z.string().optional().describe("Filter to a specific vehicle/unit name (e.g., 'FK174', 'E2FK'). Omit to show all units."),
    limit: z.number().optional().describe("Maximum number of breadcrumb records to return (default: 500, max: 5000)"),
  }),
  handler: (async ({
    jurisdiction,
    incidentNumber,
    unit,
    limit = 500,
  }: {
    jurisdiction: string
    incidentNumber: string
    unit?: string
    limit?: number
  }) => {
    try {
      const viewMap: Record<string, string> = {
        "Franklin FD": "[claude].[vw_AVL_FFD_Incident]",
        "FKPD": "[claude].[vw_AVL_FPD_Incident]",
      }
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

      const maxLimit = Math.min(Math.max(limit, 1), 5000)
      const unitFilter = unit ? `AND [Vehicle Name] = '${unit.replace(/'/g, "''")}'` : ""

      const results = await executeQuery(
        `
        SELECT TOP ${maxLimit}
          [Date / Time] AS timestamp,
          [Vehicle Name] AS unit,
          [Incident Number],
          [Incident ID],
          Speed,
          Heading,
          Location,
          Latitude,
          Longitude,
          Agency,
          Jurisdiction
        FROM ${viewName}
        WHERE [Incident Number] = '${incidentNumber.replace(/'/g, "''")}'
          ${unitFilter}
        ORDER BY [Date / Time] ASC
        `
      )

      if (results.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: `No AVL records found for incident ${incidentNumber}${unit ? ` unit ${unit}` : ""}.`,
            },
          ],
        }
      }

      return {
        content: [
          {
            type: "text" as const,
            text: `Unit Breadcrumb Trail — Incident ${incidentNumber}${unit ? ` Unit ${unit}` : ""}\nRecords: ${results.length}\n\n${formatResults(results)}`,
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

  return `${header}\n${separator}\n${rows}`
}
