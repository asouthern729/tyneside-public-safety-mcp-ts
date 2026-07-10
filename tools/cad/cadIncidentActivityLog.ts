import { executeQuery } from "../mssql/connection"
import { z } from "zod"

export const cadIncidentActivityLogTool = {
  name: "cad_incident_activity_log",
  description: "Retrieve CAD activity log entries for a specific incident, including unit status changes (dispatched, en route, on scene) and system events. Returns chronological activity entries suitable for populating timelineEvents in a breadcrumb report.",
  inputSchema: z.object({
    incidentNumber: z.string().describe("CAD incident number (10-digit format, e.g., '2606139582') — required"),
    operationalOnly: z.boolean().optional().describe("If true (default), filter out noise events like 'Incident Viewed', 'Custom Timer', etc. If false, return all activity entries."),
    unit: z.string().optional().describe("Filter to a specific Radio Name (e.g., 'FK174', '411FK')"),
    limit: z.number().optional().describe("Maximum number of rows to return (default: 500, max: 5000)"),
  }),
  handler: (async ({
    incidentNumber,
    operationalOnly = true,
    unit,
    limit = 500,
  }: {
    incidentNumber: string
    operationalOnly?: boolean
    unit?: string
    limit?: number
  }) => {
    try {
      if (!incidentNumber || !incidentNumber.trim()) {
        return {
          content: [
            {
              type: "text" as const,
              text: "Error: incidentNumber is required.",
            },
          ],
        }
      }

      const maxLimit = Math.min(Math.max(limit, 1), 5000)

      // Resolve Incident Number to Incident ID via both AVL incident views (FFD and FPD)
      const incidentIdQuery = `
        SELECT TOP 1 [Incident ID]
        FROM (
          SELECT [Incident ID] FROM [claude].[vw_AVL_FFD_Incident] WHERE [Incident Number] = '${ incidentNumber.replace(/'/g, "''") }'
          UNION
          SELECT [Incident ID] FROM [claude].[vw_AVL_FPD_Incident] WHERE [Incident Number] = '${ incidentNumber.replace(/'/g, "''") }'
        ) ids
      `

      const incidentIdResults = await executeQuery(incidentIdQuery)

      if (incidentIdResults.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: `No incident found with number '${ incidentNumber }'. Verify the incident number is correct and exists in the system.`,
            },
          ],
        }
      }

      const incidentId = incidentIdResults[0]["Incident ID"]

      // Build noise filter if operationalOnly is true
      let noiseFilter = ""
      if (operationalOnly) {
        noiseFilter = `
          AND [Activity] NOT IN ('Incident Viewed', '[Query]', 'Incident Late Timer', 'Incident Stacking', 'Custom Timer')
          AND [Activity] NOT LIKE 'Reset Custom Timer%'
          AND [Activity] NOT LIKE 'Reset System Timer%'
        `
      }

      // Build unit filter if provided
      const unitFilter = unit ? `AND [Radio Name] = '${ unit.replace(/'/g, "''") }'` : ""

      const results = await executeQuery(
        `
        SELECT TOP ${ maxLimit }
          [Incident ID],
          [Radio Name],
          [Date / Time] AS datetime,
          [Activity]
        FROM [claude].[vw_Incident_Activity_Log]
        WHERE [Incident ID] = ${ incidentId }
          ${ noiseFilter }
          ${ unitFilter }
        ORDER BY [Date / Time] ASC
        `
      )

      if (results.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: `No activity entries found for incident ${ incidentNumber } (Incident ID: ${ incidentId })${ operationalOnly ? " with operational filter enabled" : "" }.`,
            },
          ],
        }
      }

      // Compute summary statistics
      const uniqueUnits = new Set(results.map((r) => r["Radio Name"])).size
      const uniqueActivities = new Set(results.map((r) => r["Activity"])).size
      const firstTime = results[0]["datetime"]
      const lastTime = results[results.length - 1]["datetime"]

      const summary = `Incident Activity Log: ${ incidentNumber } (Incident ID: ${ incidentId })
Entries: ${ results.length } | Unique Units: ${ uniqueUnits } | Unique Activity Types: ${ uniqueActivities }
Timespan: ${ formatTime(firstTime) } → ${ formatTime(lastTime) }
${ operationalOnly ? "(Noise filtered: Incident Viewed, Custom Timer, etc.)" : "(All activity types included)" }

Activity Entries:
${ formatResults(results) }

Activity Reference for Breadcrumb Timeline (dot-type mapping — all CAD-origin activities use dot-cad):
  • Disp              → dot-cad (dispatched)
  • Enrt              → dot-cad (en route)
  • On Scene          → dot-cad (arrived on scene)
  • Staged            → dot-cad (unit staged)
  • Pt Contact        → dot-cad (patient contact)
  • Available         → dot-cad (dim: unit cleared/available)
  • Response Closed   → dot-cad (dim: incident closed)
  • Acknowledge       → operational marker
  • Leave 2nd Loc     → unit left secondary location
  • Arrive 2nd Loc    → unit arrived at secondary location`

      return {
        content: [
          {
            type: "text" as const,
            text: summary,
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

const formatTime = (dt: any): string => {
  if (!dt) return "?"
  const d = new Date(dt)
  return d.toISOString().slice(0, 19).replace("T", " ")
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
