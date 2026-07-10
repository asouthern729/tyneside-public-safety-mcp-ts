import { findFuzzyMatches } from "../../utils/fuzzyMatch"
import { getCapabilities } from "./cachedLookups"

export interface CapabilityFuzzyMatchResult {
  matches: Array<{ capability: string; description: string; score: number }>
  usedFallback: boolean
}

const fuzzyMatch = async (userInput: string, candidates: Array<{ capability: string; description: string }>, threshold: number): Promise<CapabilityFuzzyMatchResult> => {
  // Try exact match on capability code first (case-insensitive)
  const exactMatch = candidates.find((c) => c.capability.toLowerCase() === userInput.toLowerCase())
  if (exactMatch) {
    return {
      matches: [{ ...exactMatch, score: 1.0 }],
      usedFallback: false,
    }
  }

  // Try fuzzy match on capability code
  const capabilityMatches = findFuzzyMatches(userInput, candidates.map((c) => c.capability), threshold)
  if (capabilityMatches.length > 0) {
    const matches = capabilityMatches.map((item) => {
      const original = candidates.find((c) => c.capability === item.candidate)!
      return {
        ...original,
        score: parseFloat(item.score.toFixed(2)),
      }
    })
    return { matches, usedFallback: false }
  }

  // Fallback: try fuzzy match on description
  const descMatches = findFuzzyMatches(userInput, candidates.map((c) => c.description), threshold)
  if (descMatches.length > 0) {
    const matches = descMatches.map((item) => {
      const original = candidates.find((c) => c.description === item.candidate)!
      return {
        ...original,
        score: parseFloat(item.score.toFixed(2)),
      }
    })
    return { matches, usedFallback: true }
  }

  return { matches: [], usedFallback: true }
}

/**
 * Find all fuzzy-matching capabilities for a user input.
 * Searches both capability codes and descriptions.
 * Threshold of 0.65 is reasonable for catching typos while avoiding false positives.
 */
export const fuzzyMatchCapability = async (userInput: string, threshold: number = 0.65): Promise<CapabilityFuzzyMatchResult> => {
  try {
    const allCapabilities = await getCapabilities()
    return await fuzzyMatch(userInput, allCapabilities, threshold)
  } catch (error) {
    console.error("Error in fuzzyMatchCapability:", error)
    throw error
  }
}
