type CacheEntry<T> = {
  data: T
  savedAtMs: number
}

const MAX_CACHE_ENTRIES = 16
const store = new Map<string, CacheEntry<unknown>>()

export function readClubCache<T>(key: string): CacheEntry<T> | null {
  const entry = store.get(key)
  if (!entry) return null
  return entry as CacheEntry<T>
}

export function writeClubCache<T>(key: string, data: T, nowMs = Date.now()): void {
  if (store.size >= MAX_CACHE_ENTRIES && !store.has(key)) {
    const oldest = store.keys().next().value
    if (oldest) store.delete(oldest)
  }
  store.set(key, { data, savedAtMs: nowMs })
}

export function clearClubCacheForTests(): void {
  store.clear()
}

export function clubCacheSizeForTests(): number {
  return store.size
}
