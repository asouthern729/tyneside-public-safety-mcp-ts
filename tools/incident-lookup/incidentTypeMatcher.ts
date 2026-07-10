import { resolveFuzzyMatch, FuzzyMatchResult } from "../../utils/fuzzyMatch"
import { getIncidentTypes, getProblemTypes, getJurisdictions } from "./cachedLookups"

export type { FuzzyMatchResult }

/**
 * Find all fuzzy-matching incident types for a user input, in exact DB format.
 * Threshold of 0.65 is reasonable for catching typos while avoiding false positives.
 */
export const fuzzyMatchIncidentType = async (userInput: string, threshold: number = 0.65): Promise<FuzzyMatchResult> => {
  try {
    const allTypes = await getIncidentTypes()
    return resolveFuzzyMatch(userInput, allTypes, threshold)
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
    return resolveFuzzyMatch(userInput, allProblems, threshold)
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
    return resolveFuzzyMatch(userInput, allJurisdictions, threshold)
  } catch (error) {
    console.error("Error in fuzzyMatchJurisdiction:", error)
    throw error
  }
}
