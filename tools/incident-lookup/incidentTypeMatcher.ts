import { executeQuery } from "../mssql/connection"
import { findBestFuzzyMatch, findFuzzyMatches } from "../../utils/fuzzyMatch"

let cachedIncidentTypes: string[] | null = null
let cacheTimestamp: number = 0
const CACHE_TTL = 6 * 60 * 60 * 1000 // 6 hours in milliseconds

/**
 * Get all incident types from cache or database.
 * Maintains a 6-hour cache to minimize queries.
 */
export const getIncidentTypes = async (): Promise<string[]> => {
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

/**
 * Find the best fuzzy match for a user input incident type.
 * Returns the matched incident type string (in exact DB format) or null.
 * Threshold of 0.65 is reasonable for catching typos while avoiding false positives.
 */
export const fuzzyMatchIncidentType = async (
  userInput: string,
  threshold: number = 0.65
): Promise<{ matched: string | null; score: number; candidates: Array<{ type: string; score: number }> }> => {
  try {
    const allTypes = await getIncidentTypes()

    // Try exact match first (case-insensitive)
    const exactMatch = allTypes.find((t) => t.toLowerCase() === userInput.toLowerCase())
    if (exactMatch) {
      return { matched: exactMatch, score: 1.0, candidates: [] }
    }

    // Try fuzzy match
    const best = findBestFuzzyMatch(userInput, allTypes, threshold)

    // Also get top 3 candidates for diagnostics
    const topCandidates = findFuzzyMatches(userInput, allTypes, threshold * 0.9)
      .slice(0, 3)
      .map((item) => ({ type: item.candidate, score: parseFloat(item.score.toFixed(2)) }))

    return {
      matched: best.match,
      score: parseFloat(best.score.toFixed(2)),
      candidates: topCandidates,
    }
  } catch (error) {
    console.error("Error in fuzzyMatchIncidentType:", error)
    throw error
  }
}

/**
 * Similar fuzzy matcher for problem codes.
 */
let cachedProblemTypes: string[] | null = null
let problemCacheTimestamp: number = 0

export const getProblemTypes = async (): Promise<string[]> => {
  const now = Date.now()
  if (cachedProblemTypes && now - problemCacheTimestamp < CACHE_TTL) {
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
    problemCacheTimestamp = now
    return cachedProblemTypes
  } catch (error) {
    console.error("Error fetching problem types:", error)
    throw error
  }
}

export const fuzzyMatchProblem = async (
  userInput: string,
  threshold: number = 0.65
): Promise<{ matched: string | null; score: number; candidates: Array<{ type: string; score: number }> }> => {
  try {
    const allProblems = await getProblemTypes()

    const exactMatch = allProblems.find((p) => p.toLowerCase() === userInput.toLowerCase())
    if (exactMatch) {
      return { matched: exactMatch, score: 1.0, candidates: [] }
    }

    const best = findBestFuzzyMatch(userInput, allProblems, threshold)
    const topCandidates = findFuzzyMatches(userInput, allProblems, threshold * 0.9)
      .slice(0, 3)
      .map((item) => ({ type: item.candidate, score: parseFloat(item.score.toFixed(2)) }))

    return {
      matched: best.match,
      score: parseFloat(best.score.toFixed(2)),
      candidates: topCandidates,
    }
  } catch (error) {
    console.error("Error in fuzzyMatchProblem:", error)
    throw error
  }
}
