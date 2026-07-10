import { executeQuery } from "../mssql/connection"
import { fuzzyMatchUnit } from "../avl-lookup/unitMatcher"
import { z } from "zod"

export const cadUnitCapabilitiesTool = {
  name: "cad_unit_capabilities",
  description: "Get all on-board capabilities for a specific unit with fuzzy unit name matching. Accepts natural language like 'engine 2', 'ladder 5', or 'E2FK'. Returns each capability with its description.",
  inputSchema: z.object({
    jurisdiction: z.enum(["Franklin FD", "FKPD"]).describe("Jurisdiction: 'Franklin FD' (fire) or 'FKPD' (police)"),
    unit: z.string().describe("Unit name with fuzzy matching (e.g., 'engine 2', 'ladder 5', 'E2FK')"),
  }),
  handler: (async ({ jurisdiction, unit }: { jurisdiction: string; unit: string }) => {
    try {
      // Fuzzy match unit name
      const unitMatch = await fuzzyMatchUnit(unit, jurisdiction as "Franklin FD" | "FKPD", 0.65)

      if (unitMatch.matches.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: `No unit match found for "${unit}" in ${jurisdiction}.`,
            },
          ],
        }
      }

      const matchedUnit = unitMatch.matches[0].value
      const unitMatchInfo = `Unit Fuzzy Match: "${unit}" → "${matchedUnit}" (confidence: ${(unitMatch.matches[0].score * 100).toFixed(0)}%)\n\n`

      const results = await executeQuery(
        `
        SELECT
          [Capability],
          [CapabilityDesc]
        FROM [dbo].[VehicleCapabilities_vw]
        WHERE [Name] = '${matchedUnit.replace(/'/g, "''")}'
        ORDER BY [Capability] ASC
        `
      )

      if (results.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: `${unitMatchInfo}No capabilities found for unit ${matchedUnit}.`,
            },
          ],
        }
      }

      const formatted = results
        .map((row) => `${row["Capability"].padEnd(15)} — ${row["CapabilityDesc"]}`)
        .join("\n")

      return {
        content: [
          {
            type: "text" as const,
            text: `${unitMatchInfo}Capabilities for ${matchedUnit} (${results.length} total):\n\n${formatted}`,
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
