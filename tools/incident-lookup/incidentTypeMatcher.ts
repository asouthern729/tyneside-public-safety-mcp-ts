import { findFuzzyMatches } from "../../utils/fuzzyMatch"
import { getIncidentTypes, getProblemTypes, getJurisdictions } from "./cachedLookups"

export interface FuzzyMatchResult {
  // All values scoring at or above the threshold, best first. A single generic
  // term (e.g. "structure fire") can legitimately match several DB values
  // (Structure Fire Commercial, Structure Fire Chimney, ...) — callers should
  // filter on all of `matches`, not just the top one, or they'll silently drop
  // real incidents that happen to be a different variant than the "best" match.
  matches: Array<{ value: string; score: number }>
  usedFallback: boolean
}

const fuzzyMatch = async (userInput: string, candidates: string[], threshold: number): Promise<FuzzyMatchResult> => {
  // Try exact match first (case-insensitive)
  const exactMatch = candidates.find((c) => c.toLowerCase() === userInput.toLowerCase())
  if (exactMatch) {
    return { matches: [{ value: exactMatch, score: 1.0 }], usedFallback: false }
  }

  const qualifying = findFuzzyMatches(userInput, candidates, threshold).map((item) => ({
    value: item.candidate,
    score: parseFloat(item.score.toFixed(2)),
  }))

  return { matches: qualifying, usedFallback: qualifying.length === 0 }
}

/**
 * Find all fuzzy-matching incident types for a user input, in exact DB format.
 * Threshold of 0.65 is reasonable for catching typos while avoiding false positives.
 */
export const fuzzyMatchIncidentType = async (userInput: string, threshold: number = 0.65): Promise<FuzzyMatchResult> => {
  try {
    const allTypes = await getIncidentTypes()
    return await fuzzyMatch(userInput, allTypes, threshold)
  } catch (error) {
    console.error("Error in fuzzyMatchIncidentType:", error)
    throw error
  }
}

/**
 * Similar fuzzy matcher for problem codes.
 */
export const fuzzyMatchProblem = async (userInput: string, threshold: number = 0.65): Promise<FuzzyMatchResult> => {
  try {
    const allProblems = await getProblemTypes()
    return await fuzzyMatch(userInput, allProblems, threshold)
  } catch (error) {
    console.error("Error in fuzzyMatchProblem:", error)
    throw error
  }
}

/**
 * Similar fuzzy matcher for jurisdictions (e.g. "Franklin Fire" -> "Franklin FD").
 */
export const fuzzyMatchJurisdiction = async (userInput: string, threshold: number = 0.65): Promise<FuzzyMatchResult> => {
  try {
    const allJurisdictions = await getJurisdictions()
    return await fuzzyMatch(userInput, allJurisdictions, threshold)
  } catch (error) {
    console.error("Error in fuzzyMatchJurisdiction:", error)
    throw error
  }
}
