import { executeQuery } from "../mssql/connection"
import { nerisGet } from "../neris/client"
import { z } from "zod"

interface IncidentSummary {
  id: number
  incidentNumber: string
  nerisIncidentNumber: string
  nerisId: string
  incidentOnset: string
  created: string
  lastUpdated: string
  incidentStatus: { id: number; name: string }
  submissionStatus: { id: number; name: string }
  streetAddress: string
  incidentTypes: Array<{ id: number; name: string }>
  units: Array<{ id: number; name: string }>
}

interface IncidentSummaryResponse {
  totalCount: number
  incidents: IncidentSummary[]
}

interface JoinedRecord {
  cad_incident_number: string
  cad_response_date: string
  cad_agency: string
  cad_jurisdiction: string
  cad_first_unit_assigned_time: string
  cad_phone_pickup_time: string
  cad_first_unit_enroute_time: string
  cad_first_unit_arrived_time: string
  cad_address: string
  cad_latitude: number
  cad_longitude: number
  cad_disposition: string
  neris_incident_number: string
  neris_id: string
  neris_incident_number_encoded: string
  neris_onset_date: string
  neris_status: string
  neris_submission_status: string
  neris_types: string
  neris_units: string
  neris_address: string
  join_key: string
  matched: boolean
}

export const cadNerisJoinTool = {
  name: "cad_neris_join",
  description: "Join CAD and NERIS incident data using timestamp-based matching (First Unit Assigned Time = OnsetDate, truncated to seconds). Returns combined records with enrichment from both systems. For HISTORICAL analysis only — NERIS records are created after the fact (hours to days after dispatch), so recent/live incidents will be missing or excluded by default (includeUnmatched: false). For recent or real-time incident queries, use cad_incident_search instead.",
  inputSchema: z.object({
    startDate: z.string().describe("Start date (YYYY-MM-DD format)"),
    endDate: z.string().describe("End date (YYYY-MM-DD format)"),
    jurisdiction: z.string().optional().describe("Filter by CAD jurisdiction (e.g., 'Franklin FD', 'FRANKLIN PD')"),
    agency: z.string().optional().describe("Filter by CAD agency (e.g., 'FIRE', 'LAW')"),
    includeUnmatched: z.boolean().optional().describe("Include CAD records with no NERIS match (default: false)"),
  }),
  handler: (async ({
    startDate,
    endDate,
    jurisdiction,
    agency,
    includeUnmatched = false,
  }: {
    startDate: string
    endDate: string
    jurisdiction?: string
    agency?: string
    includeUnmatched?: boolean
  }) => {
    try {
      // Query CAD for incidents in date range with First Unit Assigned Time
      const jurisdictionFilter = jurisdiction ? `AND [Jurisdiction] = '${jurisdiction.replace(/'/g, "''")}'` : ""
      const agencyFilter = agency ? `AND [Agency] = '${agency.replace(/'/g, "''")}'` : ""

      const cadResults = await executeQuery(
        `
        SELECT
          [Incident Number] AS incident_number,
          [Response Date] AS response_date,
          [Agency] AS agency,
          [Jurisdiction] AS jurisdiction,
          [First Unit Assigned Time] AS first_unit_assigned_time,
          [Phone Pick Up Time] AS phone_pickup_time,
          [First Unit Enroute Time] AS first_unit_enroute_time,
          [First Unit Arrived Time] AS first_unit_arrived_time,
          [Address] AS address,
          [Latitude] AS latitude,
          [Longitude] AS longitude,
          [Disposition] AS disposition
        FROM [claude].[vw_CAD_All]
        WHERE [First Unit Assigned Time] >= '${startDate} 00:00:00'
          AND [First Unit Assigned Time] < '${endDate} 23:59:59'
          AND [First Unit Assigned Time] IS NOT NULL
          ${jurisdictionFilter}
          ${agencyFilter}
        ORDER BY [First Unit Assigned Time]
        `
      )

      // Query NERIS for incidents in date range
      const nerisResponse = await nerisGet<IncidentSummaryResponse>("/Incidents", {
        Limit: 100,
        Offset: 0,
        OnsetDateMin: startDate,
        OnsetDateMax: endDate,
      })

      const nerisIncidents = nerisResponse.incidents || []

      // Build map of NERIS incidents by truncated onset timestamp
      const nerisMap = new Map<string, IncidentSummary[]>()
      nerisIncidents.forEach((incident) => {
        const truncatedTime = truncateToSeconds(incident.incidentOnset)
        if (!nerisMap.has(truncatedTime)) {
          nerisMap.set(truncatedTime, [])
        }
        nerisMap.get(truncatedTime)!.push(incident)
      })

      // Perform the join
      const joined: JoinedRecord[] = []
      const usedNerisIds = new Set<string>()

      cadResults.forEach((cadRecord) => {
        const truncatedCadTime = truncateToSeconds(cadRecord.first_unit_assigned_time)
        const matchingNeris = nerisMap.get(truncatedCadTime) || []

        if (matchingNeris.length > 0) {
          // Use first matching NERIS record
          const nerisRecord = matchingNeris[0]
          usedNerisIds.add(nerisRecord.nerisId)

          joined.push({
            cad_incident_number: cadRecord.incident_number,
            cad_response_date: formatDate(cadRecord.response_date),
            cad_agency: cadRecord.agency,
            cad_jurisdiction: cadRecord.jurisdiction,
            cad_first_unit_assigned_time: formatDate(cadRecord.first_unit_assigned_time),
            cad_phone_pickup_time: formatDate(cadRecord.phone_pickup_time),
            cad_first_unit_enroute_time: formatDate(cadRecord.first_unit_enroute_time),
            cad_first_unit_arrived_time: formatDate(cadRecord.first_unit_arrived_time),
            cad_address: cadRecord.address,
            cad_latitude: cadRecord.latitude,
            cad_longitude: cadRecord.longitude,
            cad_disposition: cadRecord.disposition,
            neris_incident_number: nerisRecord.incidentNumber,
            neris_id: nerisRecord.nerisId,
            neris_incident_number_encoded: nerisRecord.nerisIncidentNumber,
            neris_onset_date: nerisRecord.incidentOnset,
            neris_status: nerisRecord.incidentStatus?.name || "N/A",
            neris_submission_status: nerisRecord.submissionStatus?.name || "N/A",
            neris_types: (nerisRecord.incidentTypes || []).map((t) => t?.name || "").filter(Boolean).join(", "),
            neris_units: (nerisRecord.units || []).map((u) => u?.name || "").filter(Boolean).join(", "),
            neris_address: nerisRecord.streetAddress || "N/A",
            join_key: truncatedCadTime,
            matched: true,
          })
        } else if (includeUnmatched) {
          joined.push({
            cad_incident_number: cadRecord.incident_number,
            cad_response_date: formatDate(cadRecord.response_date),
            cad_agency: cadRecord.agency,
            cad_jurisdiction: cadRecord.jurisdiction,
            cad_first_unit_assigned_time: formatDate(cadRecord.first_unit_assigned_time),
            cad_phone_pickup_time: formatDate(cadRecord.phone_pickup_time),
            cad_first_unit_enroute_time: formatDate(cadRecord.first_unit_enroute_time),
            cad_first_unit_arrived_time: formatDate(cadRecord.first_unit_arrived_time),
            cad_address: cadRecord.address,
            cad_latitude: cadRecord.latitude,
            cad_longitude: cadRecord.longitude,
            cad_disposition: cadRecord.disposition,
            neris_incident_number: "",
            neris_id: "",
            neris_incident_number_encoded: "",
            neris_onset_date: "",
            neris_status: "",
            neris_submission_status: "",
            neris_types: "",
            neris_units: "",
            neris_address: "",
            join_key: truncatedCadTime,
            matched: false,
          })
        }
      })

      if (joined.length === 0) {
        if (cadResults.length > 0) {
          return {
            content: [
              {
                type: "text" as const,
                text: `No NERIS-matched incidents found, but ${cadResults.length} CAD incident(s) exist in this date range without a NERIS match (likely too recent — NERIS records are created after the fact). Retry with includeUnmatched: true to see them here, or use cad_incident_search for CAD-only results.`,
              },
            ],
          }
        }

        return {
          content: [
            {
              type: "text" as const,
              text: `No incidents found for the specified date range and filters.`,
            },
          ],
        }
      }

      const matchedCount = joined.filter((r) => r.matched).length
      const actualUnmatchedCount = cadResults.length - matchedCount
      const unmatchedNote = includeUnmatched
        ? `Unmatched CAD: ${actualUnmatchedCount}`
        : `Unmatched CAD: ${actualUnmatchedCount} (not shown — pass includeUnmatched: true to include them)`

      return {
        content: [
          {
            type: "text" as const,
            text: `CAD-NERIS Join Results\nMatched: ${matchedCount} | ${unmatchedNote}\n\n${formatResults(joined)}`,
          },
        ],
      }
    } catch (error) {
      return {
        content: [
          {
            type: "text" as const,
            text: `Error performing join: ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
      }
    }
  }) as any,
}

// Truncate ISO 8601 timestamp to seconds (remove milliseconds)
const truncateToSeconds = (value: string | Date | null | undefined): string => {
  if (!value) return ""
  const isoString = value instanceof Date ? value.toISOString() : String(value)
  // Remove milliseconds and timezone info, keep to seconds
  return isoString.replace(/\.\d{3}Z?$/, "").replace(/Z$/, "")
}

// Format date for display
const formatDate = (value: string | Date | null | undefined): string => {
  if (!value) return "N/A"
  try {
    const isoString = value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString()
    return isoString
  } catch {
    return String(value)
  }
}

const formatResults = (results: JoinedRecord[]): string => {
  if (results.length === 0) return ""

  const keys = Object.keys(results[0])
  const colWidths = keys.map((key) =>
    Math.max(key.length, Math.max(...results.map((row) => String((row as any)[key] ?? "").length)))
  )

  const header = keys.map((key, i) => key.padEnd(colWidths[i])).join(" | ")
  const separator = colWidths.map((w) => "-".repeat(w)).join("-+-")
  const rows = results
    .map((row) =>
      keys
        .map((key, i) => String((row as any)[key] ?? "").padEnd(colWidths[i]))
        .join(" | ")
    )
    .join("\n")

  return `${header}\n${separator}\n${rows}`
}
