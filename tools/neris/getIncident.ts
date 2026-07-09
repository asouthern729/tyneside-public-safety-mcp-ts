import { nerisGet } from "./client"
import { z } from "zod"

interface Incident {
  id: number
  incidentNumber: string
  nerisIncidentNumber: string
  nerisId: string
  agencyId: string
  createdBy: { id: number; name: string }
  createdDate: string
  updatedBy: { id: number; name: string }
  updatedDate: string
  incidentOnset: string
  incidentStatus: { id: number; name: string }
  submissionStatus: { id: number; name: string }
  lastSubmittedDate?: string
  lastLockedDate?: string
  validationIssuesCount: number
  core?: Record<string, any>
  narrative?: Record<string, any>
  location?: Record<string, any>
  incidentTimes?: Record<string, any>
  resources?: Record<string, any>
  fire?: Record<string, any>
  hazards?: Record<string, any>
  [key: string]: any
}

const formatSection = (title: string, data: Record<string, any> | undefined): string => {
  if(!data || Object.keys(data).length === 0) return ""

  const lines = [`\n${ title }:`]
  for(const [key, val] of Object.entries(data)) {
    if(val === null || val === undefined || val === "") continue
    if(Array.isArray(val)) {
      if(val.length === 0) continue
      lines.push(`  ${ key }: ${ val.map((v) => (typeof v === "object" ? JSON.stringify(v) : String(v))).join(", ") }`)
    } else if(typeof val === "object") {
      lines.push(`  ${ key }: ${ JSON.stringify(val) }`)
    } else {
      lines.push(`  ${ key }: ${ val }`)
    }
  }

  return lines.join("\n")
}

export const getNerisIncidentTool = {
  name: "neris_get_incident",
  description: "Get full details for a specific NERIS incident by ID",
  inputSchema: {
    incidentId: z.number().describe("NERIS incident ID (integer)"),
  },
  handler: (async ({ incidentId }: { incidentId: number }) => {
    try {
      const incident = await nerisGet<Incident>(`/Incidents/${ incidentId }`)

      const parts = [
        `Incident: ${ incident.incidentNumber } (NERIS #${ incident.nerisIncidentNumber })`,
        `Status: ${ incident.incidentStatus?.name || "N/A" } | Submission: ${ incident.submissionStatus?.name || "N/A" }`,
        `Onset: ${ incident.incidentOnset || "N/A" }`,
        `Created: ${ incident.createdDate || "N/A" } by ${ incident.createdBy?.name || "N/A" }`,
        `Updated: ${ incident.updatedDate || "N/A" } by ${ incident.updatedBy?.name || "N/A" }`,
        `Validation Issues: ${ incident.validationIssuesCount || 0 }`,
      ]

      if(incident.lastSubmittedDate) parts.push(`Last Submitted: ${ incident.lastSubmittedDate }`)
      if(incident.lastLockedDate) parts.push(`Last Locked: ${ incident.lastLockedDate }`)

      parts.push(formatSection("CORE", incident.core))
      parts.push(formatSection("LOCATION", incident.location))
      parts.push(formatSection("NARRATIVE", incident.narrative))
      parts.push(formatSection("INCIDENT TIMES", incident.incidentTimes))
      parts.push(formatSection("RESOURCES", incident.resources))
      parts.push(formatSection("FIRE", incident.fire))
      parts.push(formatSection("HAZARDS", incident.hazards))

      const text = parts.filter((p) => p.length > 0).join("\n")

      return {
        content: [
          {
            type: "text" as const,
            text: text,
          },
        ],
      }
    } catch (error) {
      return {
        content: [
          {
            type: "text" as const,
            text: `Error fetching incident: ${ error instanceof Error ? error.message : String(error) }`,
          },
        ],
      }
    }
  }) as any,
}
