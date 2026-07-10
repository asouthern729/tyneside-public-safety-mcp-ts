import { executeQuery } from "../mssql/connection"
import { z } from "zod"

let cachedIncidentTypes: string[] | null = null
let cacheTimestamp: number = 0
const CACHE_TTL = 6 * 60 * 60 * 1000 // 6 hours in milliseconds

const getIncidentTypes = async (): Promise<string[]> => {
  const now = Date.now()
  if (cachedIncidentTypes && now - cacheTimestamp < CACHE_TTL) {
    return cachedIncidentTypes
  }

  try {
    const results = await executeQuery(`
      SELECT DISTINCT [Incident Type]
      FROM [claude].[vw_CAD_All]
      WHERE [Incident Type] IS NOT NULL AND [Incident Type] != ''
      ORDER BY [Incident Type] ASC
    `)

    cachedIncidentTypes = results.map((row) => row["Incident Type"]).filter(Boolean)
    cacheTimestamp = now
    return cachedIncidentTypes
  } catch (error) {
    console.error("Error fetching incident types:", error)
    throw error
  }
}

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
