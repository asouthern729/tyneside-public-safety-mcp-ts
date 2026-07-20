import { executeQuery } from "../postgres/connection"
import { z } from "zod"

export const avlIncidentResponseTimeTool = {
  name: "avl_incident_response_time",
  description: "Calculate response time metrics for each unit responding to a specific incident using AVL breadcrumb data. Computes first breadcrumb, first movement (Speed > 0), last breadcrumb, peak speed, and elapsed times. Useful for analyzing dispatch-to-enroute and overall response times.",
  inputSchema: z.object({
    incidentNumber: z.string().describe("CAD/AVL incident number (varchar, e.g. '2605128269')"),
    jurisdiction: z.string().optional().describe("Optional: filter to a specific jurisdiction (e.g., 'Franklin FD', 'FKPD')"),
    unit: z.string().optional().describe("Filter to a specific vehicle/unit name — exact match only (not fuzzy-matched). Omit to show all units."),
  }),
  handler: (async ({
    incidentNumber,
    jurisdiction,
    unit,
  }: {
    incidentNumber: string
    jurisdiction?: string
    unit?: string
  }) => {
    try {
      const params: any[] = [incidentNumber]
      const filters: string[] = [`incident_number = $1`]

      if (jurisdiction) {
        params.push(jurisdiction)
        filters.push(`jurisdiction = $${ params.length }`)
      }
      if (unit) {
        params.push(unit)
        filters.push(`vehicle_name = $${ params.length }`)
      }

      const results = await executeQuery(
        `
        SELECT
          vehicle_name AS unit,
          MIN(date_time) AS first_breadcrumb,
          MIN(CASE WHEN speed > 0 THEN date_time END) AS first_movement,
          MAX(date_time) AS last_breadcrumb,
          MAX(speed) AS peak_speed_mph,
          COUNT(*) AS total_breadcrumbs,
          EXTRACT(EPOCH FROM (MAX(date_time) - MIN(date_time)))::int AS elapsed_tracking_sec,
          EXTRACT(EPOCH FROM (MIN(CASE WHEN speed > 0 THEN date_time END) - MIN(date_time)))::int AS time_to_move_sec
        FROM avl
        WHERE ${ filters.join(" AND ") }
        GROUP BY vehicle_name
        ORDER BY first_breadcrumb
        `,
        params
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
