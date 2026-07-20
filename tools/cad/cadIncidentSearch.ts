import { executeQuery } from "../postgres/connection"
import { fuzzyMatchIncidentType, fuzzyMatchProblem, fuzzyMatchJurisdiction } from "../incident-lookup/incidentTypeMatcher"
import { z } from "zod"

export const cadIncidentSearchTool = {
  name: "cad_incident_search",
  description: "Search and analyze CAD incidents with fuzzy matching on incident types, problem codes, and jurisdictions. Accepts natural language input like 'structure fire', 'struct fire', 'Franklin Fire', or typos — automatically matches to correct values. Use datePreset for quick filtering (last24h, last7d, last30d) or specify startDate/endDate. For custom column selection, use cad_query.",
  inputSchema: z.object({
    startDate: z.string().optional().describe("Start date (YYYY-MM-DD format) — optional if using datePreset"),
    endDate: z.string().optional().describe("End date (YYYY-MM-DD format) — optional if using datePreset"),
    datePreset: z.enum(["last24h", "last7d", "last30d"]).optional().describe("Quick date filter: 'last24h', 'last7d', or 'last30d' (takes precedence over startDate/endDate)"),
    incidentType: z.string().optional().describe("Filter by incident type with fuzzy matching (e.g., 'structure fire', 'struct fire', 'medical')"),
    problem: z.string().optional().describe("Filter by problem code with fuzzy matching"),
    jurisdiction: z.string().optional().describe("Filter by jurisdiction/department with fuzzy matching (e.g., 'Franklin Fire', 'FRANKLIN PD')"),
    agency: z.string().optional().describe("Filter by agency ('FIRE' or 'LAW')"),
    disposition: z.string().optional().describe("Filter by disposition (partial match)"),
    limit: z.number().optional().describe("Maximum number of rows to return (default: 400, max: 2000)"),
  }),
  handler: (async ({
    startDate,
    endDate,
    datePreset,
    incidentType,
    problem,
    jurisdiction,
    agency,
    disposition,
    limit = 400,
  }: {
    startDate?: string
    endDate?: string
    datePreset?: string
    incidentType?: string
    problem?: string
    jurisdiction?: string
    agency?: string
    disposition?: string
    limit?: number
  }) => {
    try {
      // Resolve date range from preset or explicit dates
      let resolvedStartDate = startDate
      let resolvedEndDate = endDate

      if (datePreset) {
        const today = new Date()
        today.setUTCHours(0, 0, 0, 0)
        // filters below use "< end 23:59:59", i.e. end is inclusive of its whole day,
        // so the end boundary must be yesterday for the window to stop at today 00:00
        const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000)

        switch (datePreset) {
          case "last24h":
            resolvedStartDate = yesterday.toISOString().split("T")[0]
            resolvedEndDate = yesterday.toISOString().split("T")[0]
            break
          case "last7d":
            resolvedStartDate = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]
            resolvedEndDate = yesterday.toISOString().split("T")[0]
            break
          case "last30d":
            resolvedStartDate = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]
            resolvedEndDate = yesterday.toISOString().split("T")[0]
            break
        }
      }

      // Validate resolved date parameters
      if (!resolvedStartDate || !resolvedEndDate) {
        return {
          content: [
            {
              type: "text" as const,
              text: "Error: Either provide datePreset ('last24h', 'last7d', 'last30d') or both startDate and endDate in YYYY-MM-DD format.",
            },
          ],
        }
      }

      const maxLimit = Math.min(Math.max(limit, 1), 2000)

      // Build WHERE clause filters as parameterized placeholders
      const params: any[] = [`${ resolvedStartDate } 00:00:00`, `${ resolvedEndDate } 23:59:59`]
      const filters: string[] = [
        `response_date >= $1`,
        `response_date < $2`,
      ]

      // Fuzzy match incident type — a generic term can match several DB values
      // (e.g. "structure fire" → Structure Fire Commercial, Chimney, Residential),
      // so filter on all qualifying matches, not just the single best-scoring one.
      let incidentTypeMatchInfo = ""
      if (incidentType) {
        const incidentTypeMatch = await fuzzyMatchIncidentType(incidentType, 0.65)

        if (incidentTypeMatch.matches.length > 0) {
          const placeholders = incidentTypeMatch.matches.map((m) => {
            params.push(m.value)
            return `$${ params.length }`
          })
          filters.push(`incident_type IN (${ placeholders.join(", ") })`)
          const summary = incidentTypeMatch.matches.map((m) => `"${ m.value }" (${ (m.score * 100).toFixed(0) }%)`).join(", ")
          incidentTypeMatchInfo = `\nIncident Type Fuzzy Match: "${ incidentType }" → ${ summary }\n`
        } else {
          // Fallback to partial match if fuzzy fails
          params.push(`%${ incidentType }%`)
          filters.push(`incident_type ILIKE $${ params.length }`)
          incidentTypeMatchInfo = `\nIncident Type: No fuzzy match found for "${ incidentType }", using partial match fallback.\n`
        }
      }

      // Fuzzy match problem code — same all-qualifying-matches approach as incident type.
      let problemMatchInfo = ""
      if (problem) {
        const problemMatch = await fuzzyMatchProblem(problem, 0.65)

        if (problemMatch.matches.length > 0) {
          const placeholders = problemMatch.matches.map((m) => {
            params.push(m.value)
            return `$${ params.length }`
          })
          filters.push(`problem IN (${ placeholders.join(", ") })`)
          const summary = problemMatch.matches.map((m) => `"${ m.value }" (${ (m.score * 100).toFixed(0) }%)`).join(", ")
          problemMatchInfo = `\nProblem Code Fuzzy Match: "${ problem }" → ${ summary }\n`
        } else {
          // Fallback to partial match if fuzzy fails
          params.push(`%${ problem }%`)
          filters.push(`problem ILIKE $${ params.length }`)
          problemMatchInfo = `\nProblem Code: No fuzzy match found for "${ problem }", using partial match fallback.\n`
        }
      }

      // Fuzzy match jurisdiction. Unlike incident type/problem, jurisdictions are
      // distinct, mutually exclusive departments (not subcategories of one concept),
      // and similarly-named ones can share a token (e.g. "Franklin FD" and
      // "FRANKLIN PD" both match "Franklin Fire"), so pin to the single best match
      // instead of an IN (...) of every value clearing the threshold.
      let jurisdictionMatchInfo = ""
      if (jurisdiction) {
        const jurisdictionMatch = await fuzzyMatchJurisdiction(jurisdiction, 0.65)
        const bestMatch = jurisdictionMatch.matches[0]

        if (bestMatch) {
          params.push(bestMatch.value)
          filters.push(`jurisdiction = $${ params.length }`)
          jurisdictionMatchInfo = `\nJurisdiction Fuzzy Match: "${ jurisdiction }" → "${ bestMatch.value }" (confidence: ${ (bestMatch.score * 100).toFixed(0) }%)\n`
        } else {
          // Fallback to exact match if fuzzy fails (jurisdiction values are well-defined codes/names)
          params.push(jurisdiction)
          filters.push(`jurisdiction = $${ params.length }`)
          jurisdictionMatchInfo = `\nJurisdiction: No fuzzy match found for "${ jurisdiction }", using exact match fallback.\n`
        }
      }
      if (agency) {
        params.push(agency)
        filters.push(`agency = $${ params.length }`)
      }
      if (disposition) {
        params.push(`%${ disposition }%`)
        filters.push(`disposition ILIKE $${ params.length }`)
      }

      const whereClause = filters.join(" AND ")
      params.push(maxLimit)

      const results = await executeQuery(
        `
        SELECT
          incident_number,
          response_date::date AS incident_date,
          EXTRACT(HOUR FROM response_date)::int AS hour_of_day,
          incident_type,
          problem,
          address,
          jurisdiction,
          agency,
          disposition,
          ROUND(EXTRACT(EPOCH FROM (first_unit_arrived_time - phone_pick_up_time)) / 60.0, 1) AS response_minutes,
          latitude,
          longitude
        FROM cad
        WHERE ${ whereClause }
        ORDER BY response_date DESC
        LIMIT $${ params.length }
        `,
        params
      )

      if (results.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: `No incidents found for the specified filters.${ incidentTypeMatchInfo }${ problemMatchInfo }${ jurisdictionMatchInfo }`,
            },
          ],
        }
      }

      const matchInfoHeader = incidentTypeMatchInfo + problemMatchInfo + jurisdictionMatchInfo
      return {
        content: [
          {
            type: "text" as const,
            text: `Incident Search Results (${ results.length } rows):${ matchInfoHeader }\n${ formatResults(results) }`,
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
