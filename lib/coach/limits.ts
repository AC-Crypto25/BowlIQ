/** Daily limits for the AI coach: per visitor (salted hash of the IP) and for the whole site. */
import { createHmac } from "node:crypto";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { COACH_LIMITS } from "../config";

export interface Limiter {
  /** Uses up one report, or says which limit has been reached. */
  take(ip: string): Promise<"ok" | "ip" | "site">;
}

export function hashIp(ip: string, salt: string): string {
  return createHmac("sha256", salt).update(ip).digest("hex");
}

export function upstashLimiter(url: string, token: string, salt: string): Limiter {
  const redis = new Redis({ url, token });
  const perIp = new Ratelimit({
    redis,
    limiter: Ratelimit.fixedWindow(COACH_LIMITS.perIpPerDay, "1 d"),
    prefix: "bowlsense:ip",
    analytics: false,
  });
  const site = new Ratelimit({
    redis,
    limiter: Ratelimit.fixedWindow(COACH_LIMITS.sitePerDay, "1 d"),
    prefix: "bowlsense:site",
    analytics: false,
  });
  // The library lets a request through when Redis is slow. A spending limit must not.
  const allowed = (r: { success: boolean; reason?: string }) => r.success && r.reason !== "timeout";
  return {
    async take(ip) {
      if (!allowed(await perIp.limit(hashIp(ip, salt)))) return "ip";
      if (!allowed(await site.limit("all"))) return "site";
      return "ok";
    },
  };
}

/** For local development only. It resets whenever the server restarts. */
export function memoryLimiter(
  perIp: number = COACH_LIMITS.perIpPerDay,
  perSite: number = COACH_LIMITS.sitePerDay,
  now: () => number = Date.now,
): Limiter {
  const counts = new Map<string, number>();
  let day = "";
  return {
    async take(ip) {
      const today = new Date(now()).toISOString().slice(0, 10);
      if (today !== day) {
        counts.clear();
        day = today;
      }
      const key = hashIp(ip, "local");
      if ((counts.get(key) ?? 0) >= perIp) return "ip";
      if ((counts.get("site") ?? 0) >= perSite) return "site";
      counts.set(key, (counts.get(key) ?? 0) + 1);
      counts.set("site", (counts.get("site") ?? 0) + 1);
      return "ok";
    },
  };
}
