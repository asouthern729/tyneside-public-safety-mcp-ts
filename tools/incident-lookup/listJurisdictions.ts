import { z } from "zod"
import { getJurisdictions } from "./cachedLookups"

export const listJurisdictionsTool = {
  name: "list_jurisdictions",
  description: "List all distinct jurisdictions/departments available in CAD data (cached, refreshed every 6 hours). Use this to understand valid jurisdiction values for filtering. Returns: array of jurisdiction strings.",
  inputSchema: z.object({}),
  handler: (async () => {
    try {
      const jurisdictions = await getJurisdictions()

      if (jurisdictions.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: "No jurisdictions found in the database.",
            },
          ],
        }
      }

      return {
        content: [
          {
            type: "text" as const,
            text: `Available Jurisdictions (${ jurisdictions.length } total):\n\n${ jurisdictions.map((j, i) => `${ i + 1 }. ${ j }`).join("\n") }`,
          },
        ],
      }
    } catch (error) {
      return {
        content: [
          {
            type: "text" as const,
            text: `Error retrieving jurisdictions: ${ error instanceof Error ? error.message : String(error) }`,
          },
        ],
      }
    }
  }) as any,
}
