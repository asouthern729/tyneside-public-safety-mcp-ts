import { getUnitsByType } from "./unitMatcher"
import { z } from "zod"

export const listUnitsByTypeTool = {
  name: "list_units_by_type",
  description: "List all units grouped by type (Engine, Truck, Ladder, Rescue, etc.) for a specific jurisdiction. Use this to filter units by operational type. Types are inferred from unit name prefixes (E=Engine, T=Truck, L=Ladder, etc.).",
  inputSchema: z.object({
    jurisdiction: z.enum(["Franklin FD", "FKPD"]).describe("Jurisdiction: 'Franklin FD' (fire) or 'FKPD' (police)"),
    type: z.string().optional().describe("Optional: Filter to specific type (e.g., 'Engine', 'Truck', 'Ladder', 'Rescue'). Omit to see all types."),
  }),
  handler: (async ({ jurisdiction, type }: { jurisdiction: "Franklin FD" | "FKPD"; type?: string }) => {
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
      let output = `Units by Type for ${jurisdiction}:\n\n`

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
