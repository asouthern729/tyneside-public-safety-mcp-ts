// pg's DatabaseError carries richer diagnostics than .message alone — .detail often
// has the actual constraint/column context, .hint suggests a fix. Surface both when present.
export const describeError = (error: unknown): string => {
  if (error instanceof Error) {
    const pgError = error as Error & { detail?: string; hint?: string }
    const parts = [pgError.message || pgError.toString()]
    if (pgError.detail) parts.push(pgError.detail)
    if (pgError.hint) parts.push(pgError.hint)
    return parts.join(" — ")
  }
  return String(error)
}
