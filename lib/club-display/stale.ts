export function isClubCacheStale(
  savedAtMs: number | null | undefined,
  nowMs: number,
  staleAfterMs: number,
): boolean {
  if (savedAtMs == null) return true
  return nowMs - savedAtMs > staleAfterMs
}
