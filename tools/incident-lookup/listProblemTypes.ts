import { z } from "zod"
import { getProblemTypes } from "./cachedLookups"

export const listProblemTypesTool = {
  name: "list_problem_types",
  description: "List all distinct problem codes/types available in CAD data (cached, refreshed every 6 hours). Use this to understand valid problem codes for detailed filtering. Returns: array of problem code strings.",
  inputSchema: z.object({}),
  handler: (async () => {
    try {
      const types = await getProblemTypes()

      if (types.length === 0) {
        return {
          content: [
            {
              type: "text" as const,
              text: "No problem types found in the database.",
            },
          ],
        }
      }

      return {
        content: [
          {
            type: "text" as const,
            text: `Available Problem Types (${ types.length } total):\n\n${ types.map((t, i) => `${ i + 1 }. ${ t }`).join("\n") }`,
          },
        ],
      }
    } catch (error) {
      return {
        content: [
          {
            type: "text" as const,
            text: `Error retrieving problem types: ${ error instanceof Error ? error.message : String(error) }`,
          },
        ],
      }
    }
  }) as any,
}
