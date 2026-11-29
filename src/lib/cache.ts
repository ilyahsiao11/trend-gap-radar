export const CACHE_TTL_MS = 15 * 60 * 1000;
export const RETRY_TTL_MS = 30 * 1000;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

// Concurrent refreshes share one upstream request. A rejected load leaves the
// preceding entry intact, including its original expiration.
export function createCache<T>(
  load: (previous?: T) => Promise<T>,
  ttl: (value: T) => number = () => CACHE_TTL_MS,
  clock: () => number = Date.now,
) {
  let entry: CacheEntry<T> | undefined;
  let inFlight: Promise<CacheEntry<T>> | undefined;

  async function read(refresh = false) {
    if (inFlight) return { ...(await inFlight), status: "shared" as const };
    if (!refresh && entry && clock() < entry.expiresAt) {
      return { ...entry, status: "hit" as const };
    }
    inFlight = load(entry?.value).then((value) => {
      entry = { value, expiresAt: clock() + ttl(value) };
      return entry;
    }).finally(() => { inFlight = undefined; });
    return { ...(await inFlight), status: "miss" as const };
  }
  return Object.assign(read, {
    peek: (): Readonly<CacheEntry<T>> | undefined => entry,
    isCurrent(expected: T) { return !inFlight && entry !== undefined && entry.value === expected; },
    replace(expected: T, value: T) {
      if (!entry || entry.value !== expected) return;
      entry = { ...entry, value };
    },
  });
}
