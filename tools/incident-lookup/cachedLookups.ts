import { executeQuery } from "../postgres/connection"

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
      SELECT DISTINCT incident_type
      FROM cad
      WHERE incident_type IS NOT NULL AND incident_type != ''
      ORDER BY incident_type ASC
    `)

    cachedIncidentTypes = results.map((row) => row.incident_type).filter(Boolean)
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
      SELECT DISTINCT problem
      FROM cad
      WHERE problem IS NOT NULL AND problem != ''
      ORDER BY problem ASC
    `)

    cachedProblemTypes = results.map((row) => row.problem).filter(Boolean)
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
      SELECT DISTINCT jurisdiction
      FROM cad
      WHERE jurisdiction IS NOT NULL AND jurisdiction != ''
      ORDER BY jurisdiction ASC
    `)

    cachedJurisdictions = results.map((row) => row.jurisdiction).filter(Boolean)
    jurisdictionsCacheTimestamp = now
    return cachedJurisdictions
  } catch (error) {
    console.error("Error fetching jurisdictions:", error)
    throw error
  }
}
