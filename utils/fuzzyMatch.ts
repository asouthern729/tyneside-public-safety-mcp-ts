
/**
 * Calculate Levenshtein distance between two strings.
 * Measures the minimum number of single-character edits (insertions, deletions, substitutions).
 * Used for fuzzy matching incident types, problem codes, etc.
 */
export const levenshteinDistance = (a: string, b: string): number => {
  const aLower = a.toLowerCase()
  const bLower = b.toLowerCase()
  const aLen = aLower.length
  const bLen = bLower.length

  if (aLen === 0) return bLen
  if (bLen === 0) return aLen

  const matrix: number[][] = Array(bLen + 1)
    .fill(null)
    .map(() => Array(aLen + 1).fill(0))

  for (let i = 0; i <= aLen; i++) matrix[0][i] = i
  for (let j = 0; j <= bLen; j++) matrix[j][0] = j

  for (let j = 1; j <= bLen; j++) {
    for (let i = 1; i <= aLen; i++) {
      const indicator = aLower[i - 1] === bLower[j - 1] ? 0 : 1
      matrix[j][i] = Math.min(
        matrix[j][i - 1] + 1, // deletion
        matrix[j - 1][i] + 1, // insertion
        matrix[j - 1][i - 1] + indicator // substitution
      )
    }
  }

  return matrix[bLen][aLen]
}

/**
 * Calculate similarity score (0 to 1) between two strings.
 * Higher score = more similar.
 * Formula: 1 - (levenshteinDistance / maxLength)
 */
export const calculateSimilarity = (a: string, b: string): number => {
  const distance = levenshteinDistance(a, b)
  const maxLen = Math.max(a.length, b.length)
  if (maxLen === 0) return 1
  return 1 - distance / maxLen
}

/**
 * Find the best fuzzy match from a list of candidates.
 * Returns the candidate with the highest similarity score above the threshold.
 */
export const findBestFuzzyMatch = (
  userInput: string,
  candidates: string[],
  threshold: number = 0.6
): { match: string | null; score: number } => {
  if (!userInput || candidates.length === 0) {
    return { match: null, score: 0 }
  }

  let bestMatch = null
  let bestScore = threshold

  for (const candidate of candidates) {
    const score = calculateSimilarity(userInput, candidate)
    if (score > bestScore) {
      bestScore = score
      bestMatch = candidate
    }
  }

  return { match: bestMatch, score: bestScore }
}

/**
 * Find all fuzzy matches above a threshold, sorted by score (highest first).
 * Returns candidates with their similarity scores.
 */
export const findFuzzyMatches = (
  userInput: string,
  candidates: string[],
  threshold: number = 0.6
): Array<{ candidate: string; score: number }> => {
  if (!userInput || candidates.length === 0) {
    return []
  }

  const matches = candidates
    .map((candidate) => ({
      candidate,
      score: calculateSimilarity(userInput, candidate),
    }))
    .filter((item) => item.score >= threshold)
    .sort((a, b) => b.score - a.score)

  return matches
}

/**
 * Quick substring match (for fallback when fuzzy returns nothing).
 * Case-insensitive, partial match.
 */
export const substringMatch = (userInput: string, candidate: string): boolean => {
  return candidate.toLowerCase().includes(userInput.toLowerCase())
}
