import { z } from "zod"
import { getCapabilities } from "./cachedLookups"

export const listCapabilitiesTool = {
  name: "list_capabilities",
  description: "List all distinct vehicle capabilities available on CAD units (cached, refreshed every 6 hours). Use this to understand valid capabilities for filtering or finding units with specific equipment. Returns: array of capability codes with descriptions.",
  inputSchema: z.object({}),
  handler: (async () => {
    try {
      const capabilities = await getCapabilities()

      if (capabilities.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: "No capabilities found in the database.",
            },
          ],
        }
      }

      const formatted = capabilities
        .map((c) => `${c.capability.padEnd(15)} — ${c.description}`)
        .join("\n")

      return {
        content: [
          {
            type: "text" as const,
            text: `Available Vehicle Capabilities (${capabilities.length} total):\n\n${formatted}`,
          },
        ],
      }
    } catch (error) {
      return {
        content: [
          {
            type: "text" as const,
            text: `Error retrieving capabilities: ${error instanceof Error ? error.message : String(error)}`,
          },
        ],
      }
    }
  }) as any,
}
