import { executeQuery } from "../mssql/connection"
import { resolveFuzzyMatch, FuzzyMatchResult } from "../../utils/fuzzyMatch"

export type { FuzzyMatchResult }

const cachedUnitsByJurisdiction: Record<string, string[]> = {}
// Keyed by jurisdiction, not shared, so refreshing one jurisdiction's cache
// doesn't reset the staleness clock for the other.
const cacheTimestampByJurisdiction: Record<string, number> = {}
const CACHE_TTL = 6 * 60 * 60 * 1000 // 6 hours in milliseconds

/**
 * Get all unit names for a specific jurisdiction from cache or database.
 * Maintains a 6-hour cache per jurisdiction to minimize queries.
 */
export const getUnits = async (jurisdiction: "Franklin FD" | "FKPD"): Promise<string[]> => {
  const now = Date.now()
  const cacheTimestamp = cacheTimestampByJurisdiction[jurisdiction] ?? 0
  if (cachedUnitsByJurisdiction[jurisdiction] && now - cacheTimestamp < CACHE_TTL) {
    return cachedUnitsByJurisdiction[jurisdiction]
  }

  try {
    const viewMap: Record<string, string> = {
      "Franklin FD": "[claude].[vw_AVL_FFD]",
      "FKPD": "[claude].[vw_AVL_FPD]",
    }

    const viewName = viewMap[jurisdiction]
    if (!viewName) {
      throw new Error(`Invalid jurisdiction: ${jurisdiction}`)
    }

    const results = await executeQuery(`
      SELECT DISTINCT [Vehicle Name]
      FROM ${viewName}
      WHERE [Vehicle Name] IS NOT NULL AND [Vehicle Name] != ''
      ORDER BY [Vehicle Name] ASC
    `)

    const units = results.map((row) => row["Vehicle Name"]).filter(Boolean)
    cachedUnitsByJurisdiction[jurisdiction] = units
    cacheTimestampByJurisdiction[jurisdiction] = now
    return units
  } catch (error) {
    console.error(`Error fetching units for ${jurisdiction}:`, error)
    throw error
  }
}

/**
 * Get all units grouped by type/prefix (Engine, Truck, Rescue, etc.)
 * Infers type from unit name prefix: E=Engine, T=Truck, L=Ladder, R=Rescue, etc.
 */
export const getUnitsByType = async (jurisdiction: "Franklin FD" | "FKPD"): Promise<Record<string, string[]>> => {
  const allUnits = await getUnits(jurisdiction)

  const grouped: Record<string, string[]> = {}

  for (const unit of allUnits) {
    const prefix = unit.charAt(0).toUpperCase()
    const typeMap: Record<string, string> = {
      "E": "Engine",
      "T": "Truck",
      "L": "Ladder",
      "R": "Rescue",
      "M": "Medic/Medical",
      "A": "Ambulance",
      "C": "Chief",
      "B": "Brush",
      "W": "Water",
      "S": "Support",
    }

    const type = typeMap[prefix] || "Other"
    if (!grouped[type]) {
      grouped[type] = []
    }
    grouped[type].push(unit)
  }

  return grouped
}

/**
 * Find fuzzy-matching unit names for a user input, in exact DB format.
 * Unit call signs are distinct/mutually-exclusive entities (not subcategories of
 * one concept), so callers should generally use only `matches[0]` (the single
 * best match) rather than filtering on every qualifying value.
 */
export const fuzzyMatchUnit = async (
  userInput: string,
  jurisdiction: "Franklin FD" | "FKPD",
  threshold: number = 0.65
): Promise<FuzzyMatchResult> => {
  try {
    const allUnits = await getUnits(jurisdiction)
    return resolveFuzzyMatch(userInput, allUnits, threshold)
  } catch (error) {
    console.error("Error in fuzzyMatchUnit:", error)
    throw error
  }
}
