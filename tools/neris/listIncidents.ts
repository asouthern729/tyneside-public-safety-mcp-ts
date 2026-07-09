import { nerisGet } from "./client"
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
  battalion?: string
  division?: string
  station?: string
  shift?: string
  district?: string
  zone?: string
}

interface IncidentSummaryResponse {
  totalCount: number
  incidents: IncidentSummary[]
}

export const listNerisIncidentsTool = {
  name: "neris_list_incidents",
  description: "Search NERIS incidents with optional filters and pagination. Returns paginated list with totalCount.",
  inputSchema: {
    limit: z.number().min(1).max(100).optional().describe("Results per page (1-100, default 25)"),
    offset: z.number().min(0).optional().describe("Records to skip (default 0)"),
    incidentNumber: z.string().optional().describe("Filter by ESO incident number"),
    status: z.array(z.string()).optional().describe("Filter by status: Draft, InReview, Locked, Inactive"),
    submissionStatus: z.array(z.string()).optional().describe("Filter by submission status: ReadyToQueue, Queued, Processing, Submitted, Failed, Cancelled"),
    createdDateMin: z.string().optional().describe("Created date min (YYYY-MM-DD)"),
    createdDateMax: z.string().optional().describe("Created date max (YYYY-MM-DD)"),
    onsetDateMin: z.string().optional().describe("Incident onset date min (YYYY-MM-DD)"),
    onsetDateMax: z.string().optional().describe("Incident onset date max (YYYY-MM-DD)"),
    lastModifiedDateMin: z.string().optional().describe("Last modified date min (YYYY-MM-DD)"),
    lastModifiedDateMax: z.string().optional().describe("Last modified date max (YYYY-MM-DD)"),
    sortBy: z.string().optional().describe("Sort by: Created or LastUpdated (default LastUpdated)"),
    orderBy: z.string().optional().describe("Order: Ascending or Descending (default Descending)"),
  },
  handler: (async ({
    limit = 25,
    offset = 0,
    incidentNumber,
    status,
    submissionStatus,
    createdDateMin,
    createdDateMax,
    onsetDateMin,
    onsetDateMax,
    lastModifiedDateMin,
    lastModifiedDateMax,
    sortBy,
    orderBy,
  }: {
    limit?: number
    offset?: number
    incidentNumber?: string
    status?: string[]
    submissionStatus?: string[]
    createdDateMin?: string
    createdDateMax?: string
    onsetDateMin?: string
    onsetDateMax?: string
    lastModifiedDateMin?: string
    lastModifiedDateMax?: string
    sortBy?: string
    orderBy?: string
  }) => {
    try {
      const params: Record<string, any> = {
        Limit: Math.min(limit, 100),
        Offset: offset,
      }

      if(incidentNumber) params.IncidentNumber = incidentNumber
      if(status) params.Status = status
      if(submissionStatus) params.SubmissionStatus = submissionStatus
      if(createdDateMin) params.CreatedDateMin = createdDateMin
      if(createdDateMax) params.CreatedDateMax = createdDateMax
      if(onsetDateMin) params.OnsetDateMin = onsetDateMin
      if(onsetDateMax) params.OnsetDateMax = onsetDateMax
      if(lastModifiedDateMin) params.LastModifiedDateMin = lastModifiedDateMin
      if(lastModifiedDateMax) params.LastModifiedDateMax = lastModifiedDateMax
      if(sortBy) params.SortBy = sortBy
      if(orderBy) params.OrderBy = orderBy

      const response = await nerisGet<IncidentSummaryResponse>("/Incidents", params)

      if(response.incidents.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Total matching: ${ response.totalCount }\nNo incidents returned for the given filters.`,
            },
          ],
        }
      }

      const incidents = response.incidents
      const startIdx = offset + 1
      const endIdx = offset + incidents.length

      const incidentRows = incidents.map((inc) => {
        const types = (inc.incidentTypes || []).map((t) => t?.name || "").filter(Boolean).join(", ")
        const units = (inc.units || []).map((u) => u?.name || "").filter(Boolean).join(", ")
        const statusName = inc.incidentStatus?.name || "N/A"
        const submissionStatusName = inc.submissionStatus?.name || "N/A"
        return `${ inc.id } | ${ inc.incidentNumber } | ${ inc.nerisIncidentNumber } | ${ inc.incidentOnset } | ${ statusName } | ${ submissionStatusName } | ${ inc.streetAddress || "N/A" } | ${ types } | ${ units }`
      }).join("\n")

      const header = "EsoId | IncidentNumber | NerisIncidentNumber | OnsetDate | Status | SubmissionStatus | Address | Types | Units"
      const separator = "-".repeat(200)

      const text = `Total matching: ${ response.totalCount } | Showing: ${ startIdx }-${ endIdx }\n\n${ header }\n${ separator }\n${ incidentRows }`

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
            text: `Error fetching incidents: ${ error instanceof Error ? error.message : String(error) }`,
          },
        ],
      }
    }
  }) as any,
}
