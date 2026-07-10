import { executeQuery } from "../mssql/connection"
import { fuzzyMatchUnit } from "../avl-lookup/unitMatcher"
import { z } from "zod"

export const avlUnitTrackTool = {
  name: "avl_unit_track",
  description: "Retrieve the complete breadcrumb trail (all AVL GPS pings) for one or more units on an incident with fuzzy unit name matching. Accepts natural language input like 'ladder 5' or 'truck 2' — automatically matches to correct unit IDs. Sorted by time. Useful for replaying unit movement and computing travel elapsed time.",
  inputSchema: z.object({
    jurisdiction: z.enum(["Franklin FD", "FKPD"]).describe("Jurisdiction: 'Franklin FD' (fire) or 'FKPD' (police)"),
    incidentId: z.string().describe("Incident ID (numeric portion, or full string with suffix like '2871690-FK' — will parse to integer)"),
    unit: z.string().optional().describe("Filter to a specific unit with fuzzy matching (e.g., 'ladder 5', 'truck 2', 'E2', 'L5FK'). Omit to show all units."),
    limit: z.number().optional().describe("Maximum number of breadcrumb records to return (default: 500, max: 5000)"),
  }),
  handler: (async ({
    jurisdiction,
    incidentId,
    unit,
    limit = 500,
  }: {
    jurisdiction: string
    incidentId: string
    unit?: string
    limit?: number
  }) => {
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

      const maxLimit = Math.min(Math.max(limit, 1), 5000)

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
        SELECT TOP ${maxLimit}
          [Date / Time] AS timestamp,
          [Vehicle Name] AS unit,
          [Incident Number],
          [Incident ID],
          Speed,
          Heading,
          Location,
          Latitude,
          Longitude,
          Agency,
          Jurisdiction
        FROM ${viewName}
        WHERE [Incident Number] = '${parsedId}'
          ${unitFilter}
        ORDER BY [Date / Time] ASC
        `
      )

      if (results.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: `No AVL records found for incident ${parsedId}${unit ? ` unit ${unit}` : ""}.${unitMatchInfo}`,
            },
          ],
        }
      }

      return {
        content: [
          {
            type: "text" as const,
            text: `Unit Breadcrumb Trail — Incident ${parsedId}${unit ? ` Unit ${unit}` : ""}\nRecords: ${results.length}${unitMatchInfo}\n${formatResults(results)}`,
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
