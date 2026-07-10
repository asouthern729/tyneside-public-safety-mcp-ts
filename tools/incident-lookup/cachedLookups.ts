import { executeQuery } from "../mssql/connection"

const CACHE_TTL = 6 * 60 * 60 * 1000 // 6 hours in milliseconds

let cachedIncidentTypes: string[] | null = null
let incidentTypesCacheTimestamp: number = 0

export const getIncidentTypes = async (): Promise<string[]> => {
  const now = Date.now()
  if (cachedIncidentTypes && now - incidentTypesCacheTimestamp < CACHE_TTL) {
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
    incidentTypesCacheTimestamp = now
    return cachedIncidentTypes
  } catch (error) {
    console.error("Error fetching incident types:", error)
    throw error
  }
}

let cachedProblemTypes: string[] | null = null
let problemTypesCacheTimestamp: number = 0

export const getProblemTypes = async (): Promise<string[]> => {
  const now = Date.now()
  if (cachedProblemTypes && now - problemTypesCacheTimestamp < CACHE_TTL) {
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
    problemTypesCacheTimestamp = now
    return cachedProblemTypes
  } catch (error) {
    console.error("Error fetching problem types:", error)
    throw error
  }
}

let cachedJurisdictions: string[] | null = null
let jurisdictionsCacheTimestamp: number = 0

export const getJurisdictions = async (): Promise<string[]> => {
  const now = Date.now()
  if (cachedJurisdictions && now - jurisdictionsCacheTimestamp < CACHE_TTL) {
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
    jurisdictionsCacheTimestamp = now
    return cachedJurisdictions
  } catch (error) {
    console.error("Error fetching jurisdictions:", error)
    throw error
  }
}
