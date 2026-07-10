import { z } from "zod"
import { getIncidentTypes } from "./cachedLookups"

export const listIncidentTypesTool = {
  name: "list_incident_types",
  description: "List all distinct incident types available in CAD data (cached, refreshed every 6 hours). Use this to understand valid incident types for filtering. Returns: array of incident type strings.",
  inputSchema: z.object({}),
  handler: (async () => {
    try {
      const types = await getIncidentTypes()

      if (types.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: "No incident types found in the database.",
            },
          ],
        }
      }

      return {
        content: [
          {
            type: "text" as const,
            text: `Available Incident Types (${ types.length } total):\n\n${ types.map((t, i) => `${ i + 1 }. ${ t }`).join("\n") }`,
          },
        ],
      }
    } catch (error) {
      return {
        content: [
          {
            type: "text" as const,
            text: `Error retrieving incident types: ${ error instanceof Error ? error.message : String(error) }`,
          },
        ],
      }
    }
  }) as any,
}
