import "server-only";

import { isIP } from "node:net";

const policies = {
  brief: { limit: 12, variable: "TRENDGAP_RATE_LIMIT_BRIEF" },
  "digest-intro": { limit: 6, variable: "TRENDGAP_RATE_LIMIT_DIGEST" },
  translate: { limit: 30, variable: "TRENDGAP_RATE_LIMIT_TRANSLATE" },
  "semantic-cluster": { limit: 6, variable: "TRENDGAP_RATE_LIMIT_SEMANTIC" },
} as const;

type Scope = keyof typeof policies;
type Policy = { limit: number; windowMs: number };
type Bucket = { times: number[]; expiresAt: number };
type Decision = { allowed: true } | { allowed: false; retryAfterSeconds: number };

function canonicalIp(raw: string) {
  const ip = raw.trim();
  if (ip.includes("%")) return undefined;
  const version = isIP(ip);
  if (version === 4) return ip;
  if (version !== 6) return undefined;
  const normalized = new URL(`http://[${ip}]/`).hostname.slice(1, -1);
  const mapped = /^::ffff:([a-f0-9]+):([a-f0-9]+)$/u.exec(normalized);
  if (!mapped) return normalized;
  return mapped.slice(1).flatMap(hex => {
    const bits = Number.parseInt(hex, 16);
    return [bits >> 8, bits & 255];
  }).join(".");
}

export function clientIp(request: Request) {
  for (const part of request.headers.get("x-forwarded-for")?.split(",") ?? []) {
    const ip = canonicalIp(part);
    if (ip) return ip;
  }
  return canonicalIp(request.headers.get("x-real-ip") ?? "") ?? "local";
}

function blocked(waitMs: number): Decision {
  return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)) };
}

export function createRateLimiter({ now = () => Date.now(), maxEntries = 10_000, cleanupIntervalMs = 30_000 } = {}) {
  const buckets = new Map<string, Bucket>();
  let nextCleanup = 0;
  let firstExpiry = Infinity;
  let lastSeen = 0;

  function cleanup(at: number) {
    firstExpiry = Infinity;
    for (const [key, bucket] of buckets) {
      if (bucket.expiresAt <= at) buckets.delete(key);
      else firstExpiry = Math.min(firstExpiry, bucket.expiresAt);
    }
    nextCleanup = at + cleanupIntervalMs;
  }

  function consume(scope: string, ip: string, { limit, windowMs }: Policy): Decision {
    const at = Math.max(lastSeen, now());
    lastSeen = at;
    const key = `${scope}:${ip}`;
    if (at >= nextCleanup || (buckets.size >= maxEntries && at >= firstExpiry)) cleanup(at);
    let bucket = buckets.get(key);
    if (!bucket) {
      // Keep active quotas intact even when many different IPs arrive at once.
      if (buckets.size >= maxEntries) return blocked(firstExpiry - at);
      bucket = { times: [], expiresAt: at + windowMs };
      buckets.set(key, bucket);
    }
    const cutoff = at - windowMs;
    while (bucket.times.length && bucket.times[0] <= cutoff) bucket.times.shift();
    if (bucket.times.length >= limit) {
      const firstFree = bucket.times[bucket.times.length - limit];
      return blocked(firstFree + windowMs - at);
    }
    bucket.times.push(at);
    bucket.expiresAt = at + windowMs;
    firstExpiry = Math.min(firstExpiry, bucket.expiresAt);
    return { allowed: true };
  }

  return { consume, get size() { return buckets.size; }, reset() {
    buckets.clear();
    nextCleanup = lastSeen = 0;
    firstExpiry = Infinity;
  } };
}

export class RateLimitError extends Error {
  constructor(public readonly retryAfterSeconds: number) {
    super(`请求过于频繁，请 ${retryAfterSeconds} 秒后再试。`);
    this.name = "RateLimitError";
  }
}

const runtime = globalThis as typeof globalThis & { trendGapRateLimiter?: ReturnType<typeof createRateLimiter> };
const limiter = runtime.trendGapRateLimiter ??= createRateLimiter();

function envInteger(name: string, fallback: number, maximum: number) {
  const value = process.env[name]?.trim() ?? "";
  const number = Number(value);
  return /^\d+$/u.test(value) && number >= 1 && number <= maximum ? number : fallback;
}

export function assertRateLimit(scope: Scope, request: Request) {
  const { limit, variable } = policies[scope];
  const decision = limiter.consume(scope, clientIp(request), {
    limit: envInteger(variable, limit, 1000),
    windowMs: envInteger("TRENDGAP_RATE_LIMIT_WINDOW_SECONDS", 600, 86_400) * 1000,
  });
  if (!decision.allowed) throw new RateLimitError(decision.retryAfterSeconds);
}

export function resetRateLimits() {
  limiter.reset();
}

export function rateLimitResponse(error: unknown) {
  if (!(error instanceof RateLimitError)) return null;
  return Response.json({ error: error.message, retryAfterSeconds: error.retryAfterSeconds }, {
    status: 429, headers: { "Retry-After": String(error.retryAfterSeconds), "Cache-Control": "no-store" },
  });
}
