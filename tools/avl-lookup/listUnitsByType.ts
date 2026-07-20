import { getUnitsByType } from "./unitMatcher"
import { z } from "zod"

export const listUnitsByTypeTool = {
  name: "list_units_by_type",
  description: "List all units grouped by type (Engine, Truck, Ladder, Rescue, etc.), optionally filtered to a jurisdiction. Types are inferred from unit name prefixes (E=Engine, T=Truck, L=Ladder, etc.).",
  inputSchema: z.object({
    jurisdiction: z.string().optional().describe("Filter by jurisdiction (e.g., 'Franklin FD', 'FKPD'). Omit to list units across all jurisdictions."),
    type: z.string().optional().describe("Optional: Filter to specific type (e.g., 'Engine', 'Truck', 'Ladder', 'Rescue'). Omit to see all types."),
  }),
  handler: (async ({ jurisdiction, type }: { jurisdiction?: string; type?: string }) => {
    try {
      const allByType = await getUnitsByType(jurisdiction)

      // Filter by type if specified
      let filtered = allByType
      if (type) {
        const normalizedType = type.charAt(0).toUpperCase() + type.slice(1).toLowerCase()
        if (!filtered[normalizedType]) {
          return {
            content: [
              {
                type: "text" as const,
                text: `No units found for type '${normalizedType}'. Available types: ${Object.keys(allByType).join(", ")}`,
              },
            ],
          }
        }
        filtered = { [normalizedType]: filtered[normalizedType] }
      }

      // Format output
      let output = `Units by Type${ jurisdiction ? ` for ${jurisdiction}` : "" }:\n\n`

      const sortedTypes = Object.keys(filtered).sort()
      for (const t of sortedTypes) {
        output += `${t} (${filtered[t].length}):\n`
        filtered[t].forEach((unit) => {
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
            text: `Error retrieving units by type: ${ error instanceof Error ? error.message : String(error) }`,
          },
        ],
      }
    }
  }) as any,
}
