import { isIP } from "node:net";

// Only trust forwarding headers when the edge proxy replaces client-supplied values.
export function clientIp(headers: Headers) {
  const first = headers.get("x-forwarded-for")?.split(",", 1)[0];
  for (const candidate of [first, headers.get("x-real-ip")]) {
    const ip = candidate?.trim();
    if (!ip || ip.includes("%")) continue;
    if (isIP(ip) === 4) return ip;
    if (isIP(ip) === 6) return new URL("http://[" + ip + "]").hostname;
  }
  return "unknown";
}

export function createRateLimiter(limit = 20, windowMs = 600_000, maxEntries = 2000) {
  const buckets = new Map<string, number[]>();
  let nextSweep = 0;
  return (ip: string, now = Date.now()) => {
    const cutoff = now - windowMs;
    if (now >= nextSweep) {
      for (const [key, hits] of buckets) {
        if (hits[hits.length - 1] <= cutoff) buckets.delete(key);
      }
      nextSweep = now + Math.min(windowMs, 60_000);
    }
    const hits = (buckets.get(ip) ?? []).filter(t => t > cutoff);
    if (hits.length >= limit) {
      return { allowed: false, retryAfter: Math.ceil((hits[0] - cutoff) / 1000) };
    }
    if (!buckets.has(ip) && buckets.size >= maxEntries) {
      const oldest = buckets.keys().next().value;
      if (oldest !== undefined) buckets.delete(oldest);
    }
    hits.push(now);
    buckets.set(ip, hits);
    return { allowed: true, retryAfter: 0 };
  };
}

function positiveInt(value: string | undefined, fallback: number) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : fallback;
}

export const checkRateLimit = createRateLimiter(
  positiveInt(process.env.ANALYZE_RATE_LIMIT, 20),
  positiveInt(process.env.ANALYZE_WINDOW_MS, 600_000),
);
