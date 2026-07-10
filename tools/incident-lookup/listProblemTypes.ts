import { executeQuery } from "../mssql/connection"
import { z } from "zod"

let cachedProblemTypes: string[] | null = null
let cacheTimestamp: number = 0
const CACHE_TTL = 6 * 60 * 60 * 1000 // 6 hours in milliseconds

const getProblemTypes = async (): Promise<string[]> => {
  const now = Date.now()
  if (cachedProblemTypes && now - cacheTimestamp < CACHE_TTL) {
    return cachedProblemTypes
  }

  try {
    const results = await executeQuery(`
      SELECT DISTINCT [Problem]
      FROM [claude].[vw_CAD_All]
      WHERE [Problem] IS NOT NULL AND [Problem] != ''
      ORDER BY [Problem] ASC
    `)

    cachedProblemTypes = results.map((row) => row["Problem"]).filter(Boolean)
    cacheTimestamp = now
    return cachedProblemTypes
  } catch (error) {
    console.error("Error fetching problem types:", error)
    throw error
  }
}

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
