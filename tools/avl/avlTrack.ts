import { executeQuery } from "../postgres/connection"
import { fuzzyMatchUnit } from "../avl-lookup/unitMatcher"
import { z } from "zod"

export const avlTrackTool = {
  name: "avl_track",
  description: "Retrieve the complete breadcrumb trail (all AVL GPS pings) for one or more units on a specific incident, with fuzzy unit name matching. Accepts natural language input like 'ladder 5' or 'engine 2' — automatically matches to correct unit IDs. Sorted by time. Useful for replaying unit movement and computing travel elapsed time.",
  inputSchema: z.object({
    incidentNumber: z.string().describe("CAD/AVL incident number (varchar, e.g. '2605128269')"),
    jurisdiction: z.string().optional().describe("Optional: filter to a specific jurisdiction (e.g., 'Franklin FD', 'FKPD')"),
    unit: z.string().optional().describe("Filter to a specific unit with fuzzy matching (e.g., 'ladder 5', 'truck 2', 'E2', 'L5FK'). Omit to show all units."),
    limit: z.number().optional().describe("Maximum number of breadcrumb records to return (default: 500, max: 5000)"),
  }),
  handler: (async ({
    incidentNumber,
    jurisdiction,
    unit,
    limit = 500,
  }: {
    incidentNumber: string
    jurisdiction?: string
    unit?: string
    limit?: number
  }) => {
    try {
      const maxLimit = Math.min(Math.max(limit, 1), 5000)

      const params: any[] = [incidentNumber]
      const filters: string[] = [`incident_number = $1`]

      if (jurisdiction) {
        params.push(jurisdiction)
        filters.push(`jurisdiction = $${ params.length }`)
      }

      // Fuzzy match unit name if provided. Unit call signs are distinct entities
      // (not subcategories), so pin to the single best match, not all qualifying ones.
      let unitMatchInfo = ""
      if (unit) {
        const unitMatch = await fuzzyMatchUnit(unit, jurisdiction, 0.65)
        const bestMatch = unitMatch.matches[0]

        if (bestMatch) {
          unitMatchInfo = `\nUnit Fuzzy Match: "${ unit }" → "${ bestMatch.value }" (confidence: ${ (bestMatch.score * 100).toFixed(0) }%)\n`
          params.push(bestMatch.value)
          filters.push(`vehicle_name = $${ params.length }`)
        } else {
          // Fallback to exact match if fuzzy fails
          params.push(unit)
          filters.push(`vehicle_name = $${ params.length }`)
          unitMatchInfo = `\nUnit: No fuzzy match found for "${ unit }", using exact match attempt.\n`
        }
      }

      const results = await executeQuery(
        `
        SELECT
          date_time AS timestamp,
          vehicle_name AS unit,
          incident_number,
          incident_id,
          speed,
          heading,
          location,
          latitude,
          longitude,
          radio_name,
          radio_code,
          agency,
          jurisdiction
        FROM avl
        WHERE ${ filters.join(" AND ") }
        ORDER BY date_time ASC
        LIMIT ${ maxLimit }
        `,
        params
      )

      if (results.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: `No AVL records found for incident ${incidentNumber}${unit ? ` unit ${unit}` : ""}.${unitMatchInfo}`,
            },
          ],
        }
      }

      return {
        content: [
          {
            type: "text" as const,
            text: `Unit Breadcrumb Trail — Incident ${incidentNumber}${unit ? ` Unit ${unit}` : ""}\nRecords: ${results.length}${unitMatchInfo}\n${formatResults(results)}`,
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
