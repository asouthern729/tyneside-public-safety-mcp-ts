import { executeQuery } from "../mssql/connection"
import { fuzzyMatchCapability } from "../capabilities-lookup/capabilitiesMatcher"
import { z } from "zod"

export const cadCapabilityUnitsTool = {
  name: "cad_capability_units",
  description: "Find all units equipped with a specific capability with fuzzy capability matching. Accepts natural language like 'rescue', 'backup', 'ALS' (Advanced Life Support). Groups results by jurisdiction.",
  inputSchema: z.object({
    capability: z.string().describe("Capability name or code with fuzzy matching (e.g., 'rescue', 'backup', 'ALS')"),
    jurisdiction: z.enum(["Franklin FD", "FKPD"]).optional().describe("Optional: filter to a specific jurisdiction"),
  }),
  handler: (async ({ capability, jurisdiction }: { capability: string; jurisdiction?: string }) => {
    try {
      // Fuzzy match capability
      const capMatch = await fuzzyMatchCapability(capability, 0.65)

      if (capMatch.matches.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: `No capability match found for "${capability}".`,
            },
          ],
        }
      }

      const matched = capMatch.matches[0]
      const capMatchInfo = `Capability Fuzzy Match: "${capability}" → "${matched.capability}" (${matched.description})\nConfidence: ${(matched.score * 100).toFixed(0)}%\n\n`

      // Build jurisdictionFilter if provided
      let jurisdictionFilter = ""
      if (jurisdiction) {
        jurisdictionFilter = `AND [Jurisdiction] = '${jurisdiction.replace(/'/g, "''")}'`
      }

      const results = await executeQuery(
        `
        SELECT DISTINCT
          [Name] AS unit,
          [Jurisdiction],
          [UnitName_ID]
        FROM [dbo].[VehicleCapabilities_vw]
        WHERE [Capability] = '${matched.capability.replace(/'/g, "''")}'
          ${jurisdictionFilter}
        ORDER BY [Jurisdiction] ASC, [Name] ASC
        `
      )

      if (results.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: `${capMatchInfo}No units found with capability "${matched.capability}"${jurisdiction ? ` in ${jurisdiction}` : ""}.`,
            },
          ],
        }
      }

      // Group by jurisdiction
      const byJurisdiction: Record<string, string[]> = {}
      results.forEach((row) => {
        const j = row["Jurisdiction"]
        if (!byJurisdiction[j]) {
          byJurisdiction[j] = []
        }
        byJurisdiction[j].push(row["Name"])
      })

      const formatted = Object.entries(byJurisdiction)
        .map(([j, units]) => `${j}: ${units.join(", ")}`)
        .join("\n")

      return {
        content: [
          {
            type: "text" as const,
            text: `${capMatchInfo}Units with Capability "${matched.capability}" (${results.length} total):\n\n${formatted}`,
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
