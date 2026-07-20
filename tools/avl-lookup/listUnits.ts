import { getUnits } from "./unitMatcher"
import { z } from "zod"

export const listUnitsTool = {
  name: "list_units",
  description: "List all distinct unit/vehicle names available in AVL data, optionally filtered to a jurisdiction (cached, refreshed every 6 hours). Use this to understand valid unit names before querying. Useful for discovering exact unit IDs (e.g., E2FK, L5FK, T1FK).",
  inputSchema: z.object({
    jurisdiction: z.string().optional().describe("Filter by jurisdiction (e.g., 'Franklin FD', 'FKPD'). Omit to list units across all jurisdictions."),
  }),
  handler: (async ({ jurisdiction }: { jurisdiction?: string }) => {
    try {
      const units = await getUnits(jurisdiction)

      if (units.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: `No units found${ jurisdiction ? ` for jurisdiction '${jurisdiction}'` : "" }.`,
            },
          ],
        }
      }

      // Group by type for better readability
      const typeMap: Record<string, string> = {
        "E": "Engine",
        "T": "Truck",
        "L": "Ladder",
        "R": "Rescue",
        "M": "Medic/Medical",
        "A": "Ambulance",
        "C": "Chief",
        "B": "Brush",
        "W": "Water",
        "S": "Support",
      }

      const grouped: Record<string, string[]> = {}
      for (const unit of units) {
        const prefix = unit.charAt(0).toUpperCase()
        const type = typeMap[prefix] || "Other"
        if (!grouped[type]) {
          grouped[type] = []
        }
        grouped[type].push(unit)
      }

      let output = `Available Units${ jurisdiction ? ` for ${jurisdiction}` : "" } (${ units.length } total):\n\n`

      // Sort by type and display
      const sortedTypes = Object.keys(grouped).sort()
      for (const type of sortedTypes) {
        output += `${type}:\n`
        grouped[type].forEach((unit) => {
          output += `  • ${unit}\n`
        })
        output += "\n"
      }

      return {
        content: [
          {
            type: "text" as const,
            text: output,
          },
        ],
      }
    } catch (error) {
      return {
        content: [
          {
            type: "text" as const,
            text: `Error retrieving units: ${ error instanceof Error ? error.message : String(error) }`,
          },
        ],
      }
    }
  }) as any,
}
