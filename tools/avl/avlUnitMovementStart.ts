import { executeQuery } from "../mssql/connection"
import { fuzzyMatchUnit } from "../avl-lookup/unitMatcher"
import { z } from "zod"

export const avlUnitMovementStartTool = {
  name: "avl_unit_movement_start",
  description: "Find the first timestamp each apparatus began moving (Speed > 0) when responding to a specific incident with fuzzy unit name matching. Useful for determining when units left station. Accepts natural language like 'ladder 5' or 'truck 2'.",
  inputSchema: z.object({
    jurisdiction: z.enum(["Franklin FD", "FKPD"]).describe("Jurisdiction: 'Franklin FD' (fire) or 'FKPD' (police)"),
    incidentId: z.string().describe("Incident ID (numeric portion, or full string with suffix like '2871690-FK' — will parse to integer)"),
    unit: z.string().optional().describe("Filter to a specific unit with fuzzy matching (e.g., 'ladder 5', 'engine 2', 'L5FK')"),
  }),
  handler: (async ({ jurisdiction, incidentId, unit }: { jurisdiction: string; incidentId: string; unit?: string }) => {
    try {
      const viewMap: Record<string, string> = {
        "Franklin FD": "[claude].[vw_AVL_FFD]",
        "FKPD": "[claude].[vw_AVL_FPD]",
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

      const parsedId = parseInt(incidentId.replace(/[^\d]/g, ""), 10)
      if (isNaN(parsedId)) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error: Could not parse incident ID '${incidentId}' as an integer.`,
            },
          ],
        }
      }

      // Fuzzy match unit name if provided. Unit call signs are distinct entities
      // (not subcategories), so pin to the single best match, not all qualifying ones.
      let unitMatchInfo = ""
      let unitFilter = ""

      if (unit) {
        const unitMatch = await fuzzyMatchUnit(unit, jurisdiction as "Franklin FD" | "FKPD", 0.65)
        const bestMatch = unitMatch.matches[0]

        if (bestMatch) {
          unitMatchInfo = `\nUnit Fuzzy Match: "${ unit }" → "${ bestMatch.value }" (confidence: ${ (bestMatch.score * 100).toFixed(0) }%)\n`
          unitFilter = `AND [Vehicle Name] = '${ bestMatch.value.replace(/'/g, "''") }'`
        } else {
          // Fallback to exact match if fuzzy fails
          unitFilter = `AND [Vehicle Name] = '${ unit.replace(/'/g, "''") }'`
          unitMatchInfo = `\nUnit: No fuzzy match found for "${ unit }", using exact match attempt.\n`
        }
      }

      const results = await executeQuery(
        `
        SELECT
          [Vehicle Name] AS unit,
          [Incident Number],
          [Incident ID],
          [Date / Time] AS first_movement_time,
          Speed,
          Heading,
          Location,
          Latitude,
          Longitude
        FROM (
          SELECT
            *,
            ROW_NUMBER() OVER (PARTITION BY [Vehicle Name] ORDER BY [Date / Time]) AS rn
          FROM ${viewName}
          WHERE [Incident Number] = '${parsedId}'
            AND Speed > 0
            ${unitFilter}
        ) ranked
        WHERE rn = 1
        ORDER BY first_movement_time
        `
      )

      if (results.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: `No units found that began moving on incident ${parsedId}${unit ? ` for unit ${unit}` : ""}.${unitMatchInfo}`,
            },
          ],
        }
      }

      return {
        content: [
          {
            type: "text" as const,
            text: `Unit Movement Start — Incident ${parsedId}${unitMatchInfo}\n${formatResults(results)}`,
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
