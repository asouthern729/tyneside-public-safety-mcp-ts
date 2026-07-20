import { executeQuery } from "../postgres/connection"
import { resolveFuzzyMatch, FuzzyMatchResult } from "../../utils/fuzzyMatch"

export type { FuzzyMatchResult }

const ALL_JURISDICTIONS_KEY = "__all__"

const cachedUnitsByJurisdiction: Record<string, string[]> = {}
// Keyed by jurisdiction (or ALL_JURISDICTIONS_KEY), not shared, so refreshing one
// jurisdiction's cache doesn't reset the staleness clock for another.
const cacheTimestampByJurisdiction: Record<string, number> = {}
const CACHE_TTL = 6 * 60 * 60 * 1000 // 6 hours in milliseconds

/**
 * Get all unit names from AVL data, optionally filtered to a jurisdiction.
 * Maintains a 6-hour cache per jurisdiction (or "all") to minimize queries.
 */
export const getUnits = async (jurisdiction?: string): Promise<string[]> => {
  const cacheKey = jurisdiction ?? ALL_JURISDICTIONS_KEY
  const now = Date.now()
  const cacheTimestamp = cacheTimestampByJurisdiction[cacheKey] ?? 0
  if (cachedUnitsByJurisdiction[cacheKey] && now - cacheTimestamp < CACHE_TTL) {
    return cachedUnitsByJurisdiction[cacheKey]
  }

  try {
    const params: any[] = []
    let jurisdictionFilter = ""
    if (jurisdiction) {
      params.push(jurisdiction)
      jurisdictionFilter = `AND jurisdiction = $1`
    }

    const results = await executeQuery(
      `
      SELECT DISTINCT vehicle_name
      FROM avl
      WHERE vehicle_name IS NOT NULL AND vehicle_name != ''
        ${ jurisdictionFilter }
      ORDER BY vehicle_name ASC
      `,
      params
    )

    const units = results.map((row) => row.vehicle_name).filter(Boolean)
    cachedUnitsByJurisdiction[cacheKey] = units
    cacheTimestampByJurisdiction[cacheKey] = now
    return units
  } catch (error) {
    console.error(`Error fetching units for jurisdiction '${ jurisdiction ?? "all" }':`, error)
    throw error
  }
}

/**
 * Get all units grouped by type/prefix (Engine, Truck, Rescue, etc.), optionally
 * filtered to a jurisdiction. Infers type from unit name prefix: E=Engine, T=Truck,
 * L=Ladder, R=Rescue, etc.
 */
export const getUnitsByType = async (jurisdiction?: string): Promise<Record<string, string[]>> => {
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
 * Find fuzzy-matching unit names for a user input, in exact DB format. Optionally
 * scoped to a jurisdiction; omit to match against all known units.
 * Unit call signs are distinct/mutually-exclusive entities (not subcategories of
 * one concept), so callers should generally use only `matches[0]` (the single
 * best match) rather than filtering on every qualifying value.
 */
export const fuzzyMatchUnit = async (
  userInput: string,
  jurisdiction?: string,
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
