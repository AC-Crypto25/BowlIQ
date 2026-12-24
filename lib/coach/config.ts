/** Server-side switches for the AI coach, read from the environment. */
import { COACH_LIMITS } from "../config";

export type Env = Record<string, string | undefined>;

export interface CoachConfig {
  apiKey: string;
  model: string;
  upstash: { url: string; token: string; salt: string } | null;
}

/** Null when the AI coach must stay off. */
export function coachConfig(env: Env): CoachConfig | null {
  if (env.AI_COACH_ENABLED !== "true" || !env.GEMINI_API_KEY) return null;
  const { UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token, RATE_LIMIT_SALT: salt } = env;
  const upstash = url && token && salt ? { url, token, salt } : null;
  // Without shared limits in production there is no cap on spending.
  if (!upstash && env.NODE_ENV === "production") return null;
  return { apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL || COACH_LIMITS.defaultModel, upstash };
}
