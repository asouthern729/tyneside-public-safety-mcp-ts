import { executeQuery } from "../mssql/connection"
import { z } from "zod"

let cachedJurisdictions: string[] | null = null
let cacheTimestamp: number = 0
const CACHE_TTL = 6 * 60 * 60 * 1000 // 6 hours in milliseconds

const getJurisdictions = async (): Promise<string[]> => {
  const now = Date.now()
  if (cachedJurisdictions && now - cacheTimestamp < CACHE_TTL) {
    return cachedJurisdictions
  }

  try {
    const results = await executeQuery(`
      SELECT DISTINCT [Jurisdiction]
      FROM [claude].[vw_CAD_All]
      WHERE [Jurisdiction] IS NOT NULL AND [Jurisdiction] != ''
      ORDER BY [Jurisdiction] ASC
    `)

    cachedJurisdictions = results.map((row) => row["Jurisdiction"]).filter(Boolean)
    cacheTimestamp = now
    return cachedJurisdictions
  } catch (error) {
    console.error("Error fetching jurisdictions:", error)
    throw error
  }
}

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
