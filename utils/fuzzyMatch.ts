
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

// Strip non-alphanumerics and naively de-pluralize so "fires" lines up with "fire".
const tokenize = (s: string): string[] =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.endsWith("s") ? w.slice(0, -1) : w))

/**
 * Compare two strings word-by-word instead of as one long string, so a typo or
 * abbreviation in one word isn't diluted (or drowned out) by unrelated length in
 * other words — e.g. "strct fires" vs "Structure Fire Commercial" should score on
 * how well "strct"~"structure" and "fires"~"fire" match, not on the fact that
 * "Commercial" makes the whole candidate string much longer than the input.
 * Each input token is matched against its best-scoring candidate token, then
 * averaged, so tokens present in the candidate but not the input (like
 * "Commercial") don't drag the score down.
 */
const tokenSimilarity = (a: string, b: string): number => {
  const tokensA = tokenize(a)
  const tokensB = tokenize(b)
  if (tokensA.length === 0 || tokensB.length === 0) return 0

  const perTokenBest = tokensA.map((ta) => {
    let best = 0
    for (const tb of tokensB) {
      const dist = levenshteinDistance(ta, tb)
      const maxLen = Math.max(ta.length, tb.length)
      let score = maxLen === 0 ? 1 : 1 - dist / maxLen
      if (ta.length > 0 && tb.length > 0 && (ta.includes(tb) || tb.includes(ta))) {
        const minLen = Math.min(ta.length, tb.length)
        score = Math.max(score, 0.7 + 0.3 * (minLen / maxLen))
      }
      if (score > best) best = score
    }
    return best
  })

  return perTokenBest.reduce((sum, s) => sum + s, 0) / perTokenBest.length
}

/**
 * Calculate similarity score (0 to 1) between two strings.
 * Higher score = more similar. Combines a whole-string Levenshtein ratio
 * (boosted for substring/abbreviation containment) with a token-level
 * comparison, taking whichever scores higher — the whole-string check handles
 * single-word abbreviations well, the token check handles multi-word typos and
 * candidates with extra qualifier words.
 */
export const calculateSimilarity = (a: string, b: string): number => {
  const distance = levenshteinDistance(a, b)
  const maxLen = Math.max(a.length, b.length)
  let score = maxLen === 0 ? 1 : 1 - distance / maxLen

  const aLower = a.toLowerCase()
  const bLower = b.toLowerCase()
  if (aLower.length > 0 && bLower.length > 0 && (aLower.includes(bLower) || bLower.includes(aLower))) {
    const minLen = Math.min(a.length, b.length)
    score = Math.max(score, 0.7 + 0.3 * (minLen / maxLen))
  }

  return Math.max(score, tokenSimilarity(a, b))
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
  let bestScore = -Infinity

  for (const candidate of candidates) {
    const score = calculateSimilarity(userInput, candidate)
    if (score >= threshold && score > bestScore) {
      bestScore = score
      bestMatch = candidate
    }
  }

  return { match: bestMatch, score: bestMatch ? bestScore : 0 }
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

export interface FuzzyMatchResult {
  // All values scoring at or above the threshold, best first. A single generic
  // term (e.g. "structure fire") can legitimately match several DB values
  // (Structure Fire Commercial, Structure Fire Chimney, ...) — callers should
  // decide whether to filter on all of `matches` or just matches[0] depending
  // on whether the candidates are subcategories of one concept (match all) or
  // distinct/mutually-exclusive entities like jurisdictions or unit call signs
  // (match only the best one).
  matches: Array<{ value: string; score: number }>
  usedFallback: boolean
}

/**
 * Shared exact-match-then-fuzzy resolution used by every lookup (incident type,
 * problem, jurisdiction, unit name, ...): try an exact case-insensitive match
 * first, then fall back to fuzzy matches clearing the threshold.
 */
export const resolveFuzzyMatch = (userInput: string, candidates: string[], threshold: number): FuzzyMatchResult => {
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
