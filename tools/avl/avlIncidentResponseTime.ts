import { executeQuery } from "../mssql/connection"
import { z } from "zod"

export const avlIncidentResponseTimeTool = {
  name: "avl_incident_response_time",
  description: "Calculate response time metrics for each unit responding to a specific incident using AVL breadcrumb data. Computes first breadcrumb, first movement (Speed > 0), last breadcrumb, peak speed, and elapsed times. Useful for analyzing dispatch-to-enroute and overall response times.",
  inputSchema: z.object({
    jurisdiction: z.enum(["Franklin FD", "FKPD"]).describe("Jurisdiction: 'Franklin FD' (fire) or 'FKPD' (police)"),
    incidentNumber: z.string().describe("Incident Number (varchar format, e.g. '2605128269')"),
    unit: z.string().optional().describe("Filter to a specific vehicle/unit name. Omit to show all units."),
  }),
  handler: (async ({
    jurisdiction,
    incidentNumber,
    unit,
  }: {
    jurisdiction: string
    incidentNumber: string
    unit?: string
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

      const unitFilter = unit ? `AND [Vehicle Name] = '${unit.replace(/'/g, "''")}'` : ""

      const results = await executeQuery(
        `
        SELECT
          [Vehicle Name] AS unit,
          MIN([Date / Time]) AS first_breadcrumb,
          MIN(CASE WHEN Speed > 0 THEN [Date / Time] END) AS first_movement,
          MAX([Date / Time]) AS last_breadcrumb,
          MAX(Speed) AS peak_speed_mph,
          COUNT(*) AS total_breadcrumbs,
          DATEDIFF(second, MIN([Date / Time]), MAX([Date / Time])) AS elapsed_tracking_sec,
          DATEDIFF(second,
            MIN([Date / Time]),
            MIN(CASE WHEN Speed > 0 THEN [Date / Time] END)
          ) AS time_to_move_sec
        FROM ${viewName}
        WHERE [Incident Number] = '${incidentNumber.replace(/'/g, "''")}'
          ${unitFilter}
        GROUP BY [Vehicle Name]
        ORDER BY first_breadcrumb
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
            text: `Response Time Metrics — Incident ${incidentNumber}${unit ? ` Unit ${unit}` : ""}\n\n${formatResults(results)}`,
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
