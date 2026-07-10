import { executeQuery } from "../mssql/connection"
import { findBestFuzzyMatch, findFuzzyMatches } from "../../utils/fuzzyMatch"

let cachedUnitsByJurisdiction: Record<string, string[]> = {}
let cacheTimestamp: number = 0
const CACHE_TTL = 6 * 60 * 60 * 1000 // 6 hours in milliseconds

/**
 * Get all unit names for a specific jurisdiction from cache or database.
 * Maintains a 6-hour cache to minimize queries.
 */
export const getUnits = async (jurisdiction: "Franklin FD" | "FKPD"): Promise<string[]> => {
  const now = Date.now()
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
    cacheTimestamp = now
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
 * Find the best fuzzy match for a user input unit name.
 * Returns the matched unit name (in exact DB format) or null.
 */
export const fuzzyMatchUnit = async (
  userInput: string,
  jurisdiction: "Franklin FD" | "FKPD",
  threshold: number = 0.65
): Promise<{ matched: string | null; score: number; candidates: Array<{ unit: string; score: number }> }> => {
  try {
    const allUnits = await getUnits(jurisdiction)

    // Try exact match first (case-insensitive)
    const exactMatch = allUnits.find((u) => u.toLowerCase() === userInput.toLowerCase())
    if (exactMatch) {
      return { matched: exactMatch, score: 1.0, candidates: [] }
    }

    // Try fuzzy match
    const best = findBestFuzzyMatch(userInput, allUnits, threshold)

    // Also get top 3 candidates for diagnostics
    const topCandidates = findFuzzyMatches(userInput, allUnits, threshold * 0.9)
      .slice(0, 3)
      .map((item) => ({ unit: item.candidate, score: parseFloat(item.score.toFixed(2)) }))

    return {
      matched: best.match,
      score: parseFloat(best.score.toFixed(2)),
      candidates: topCandidates,
    }
  } catch (error) {
    console.error("Error in fuzzyMatchUnit:", error)
    throw error
  }
}
