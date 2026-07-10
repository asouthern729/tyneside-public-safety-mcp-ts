import { executeQuery } from "../mssql/connection"

const CACHE_TTL = 6 * 60 * 60 * 1000 // 6 hours in milliseconds

let cachedCapabilities: Array<{ capability: string; description: string }> | null = null
let capabilitiesCacheTimestamp: number = 0

export const getCapabilities = async (): Promise<Array<{ capability: string; description: string }>> => {
  const now = Date.now()
  if (cachedCapabilities && now - capabilitiesCacheTimestamp < CACHE_TTL) {
    return cachedCapabilities
  }

  try {
    const results = await executeQuery(`
      SELECT DISTINCT [Capability], [CapabilityDesc]
      FROM [dbo].[VehicleCapabilities_vw]
      WHERE [Capability] IS NOT NULL AND [Capability] != ''
      ORDER BY [Capability] ASC
    `)

    cachedCapabilities = results.map((row) => ({
      capability: row["Capability"],
      description: row["CapabilityDesc"],
    }))
    capabilitiesCacheTimestamp = now
    return cachedCapabilities
  } catch (error) {
    console.error("Error fetching capabilities:", error)
    throw error
  }
}
