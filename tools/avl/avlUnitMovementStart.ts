import { executeQuery } from "../postgres/connection"
import { fuzzyMatchUnit } from "../avl-lookup/unitMatcher"
import { z } from "zod"

export const avlUnitMovementStartTool = {
  name: "avl_unit_movement_start",
  description: "Find the first timestamp each apparatus began moving (Speed > 0) when responding to a specific incident, with fuzzy unit name matching. Useful for determining when units left station. Accepts natural language like 'ladder 5' or 'truck 2'.",
  inputSchema: z.object({
    incidentNumber: z.string().describe("CAD/AVL incident number (varchar, e.g. '2605128269')"),
    jurisdiction: z.string().optional().describe("Optional: filter to a specific jurisdiction (e.g., 'Franklin FD', 'FKPD')"),
    unit: z.string().optional().describe("Filter to a specific unit with fuzzy matching (e.g., 'ladder 5', 'engine 2', 'L5FK')"),
  }),
  handler: (async ({ incidentNumber, jurisdiction, unit }: { incidentNumber: string; jurisdiction?: string; unit?: string }) => {
    try {
      const params: any[] = [incidentNumber]
      const filters: string[] = [`incident_number = $1`, `speed > 0`]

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
          vehicle_name AS unit,
          incident_number,
          incident_id,
          date_time AS first_movement_time,
          speed,
          heading,
          location,
          latitude,
          longitude
        FROM (
          SELECT
            *,
            ROW_NUMBER() OVER (PARTITION BY vehicle_name ORDER BY date_time) AS rn
          FROM avl
          WHERE ${ filters.join(" AND ") }
        ) ranked
        WHERE rn = 1
        ORDER BY first_movement_time
        `,
        params
      )

      if (results.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: `No units found that began moving on incident ${incidentNumber}${unit ? ` for unit ${unit}` : ""}.${unitMatchInfo}`,
            },
          ],
        }
      }

      return {
        content: [
          {
            type: "text" as const,
            text: `Unit Movement Start — Incident ${incidentNumber}${unitMatchInfo}\n${formatResults(results)}`,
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
