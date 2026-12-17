/**
 * Demo-run counts in Upstash Redis (store "portfolio-demo-runs", free plan, connected to the
 * Vercel project; it sets KV_REST_API_URL and KV_REST_API_TOKEN, which Redis.fromEnv reads).
 * Server only.
 *
 * Keys, under a namespace so local dev and preview deploys never touch production's counts:
 *   dr:<ns>:total            hash  demo id -> runs since the counter started
 *   dr:<ns>:day:<YYYY-MM-DD> hash  demo id -> runs that UTC day (kept 120 days)
 *   dr:<ns>:seen:<id>:<who>  flag  this visitor already counted for this demo (10 minutes)
 * <who> is a truncated SHA-256 of the visitor's IP bucket: no address is stored.
 */
import { createHash } from "node:crypto";
import { Redis } from "@upstash/redis";
import { DEMO_IDS, type DemoRunId } from "./demoRuns";

export type Namespace = "prod" | "dev";

/** Production deploys count into "prod"; local dev and previews into "dev". */
export const currentNamespace = (): Namespace => (process.env.VERCEL_ENV === "production" ? "prod" : "dev");

/** One run per visitor per demo per this many seconds, however many times they press Solve. */
const DEDUPE_SECONDS = 10 * 60;
const DAY_KEEP_SECONDS = 120 * 24 * 60 * 60;

let client: Redis | null | undefined;
/** The Redis client, or null when the store's env vars are missing (the counter then does nothing). */
function redis(): Redis | null {
  if (client === undefined) {
    const ok = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL) && (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN);
    client = ok ? Redis.fromEnv() : null;
  }
  return client;
}

const utcDay = (d: Date) => d.toISOString().slice(0, 10);
const visitorHash = (bucket: string) => createHash("sha256").update("demo-run:" + bucket).digest("hex").slice(0, 16);

/** Counts one run unless this visitor already counted one for this demo in the last 10 minutes. */
export async function recordRun(id: DemoRunId, clientBucket: string): Promise<"counted" | "duplicate" | "disabled"> {
  const r = redis();
  if (!r) return "disabled";
  const ns = currentNamespace();
  const fresh = await r.set(`dr:${ns}:seen:${id}:${visitorHash(clientBucket)}`, 1, { nx: true, ex: DEDUPE_SECONDS });
  if (fresh !== "OK") return "duplicate";
  const day = `dr:${ns}:day:${utcDay(new Date())}`;
  const p = r.pipeline();
  p.hincrby(`dr:${ns}:total`, id, 1);
  p.hincrby(day, id, 1);
  p.expire(day, DAY_KEEP_SECONDS);
  await p.exec();
  return "counted";
}

export type RunCounts = {
  /** Runs per demo since the counter started. */
  total: Record<DemoRunId, number>;
  /** Oldest first: the last `days` UTC days, each with runs per demo. */
  days: { day: string; runs: Record<DemoRunId, number> }[];
};

const zeros = () => Object.fromEntries(DEMO_IDS.map((id) => [id, 0])) as Record<DemoRunId, number>;
function toCounts(h: Record<string, unknown> | null): Record<DemoRunId, number> {
  const out = zeros();
  for (const id of DEMO_IDS) out[id] = Number(h?.[id] ?? 0) || 0;
  return out;
}

/** Totals and the per-day counts for the last `days` days, or null when the store is not configured. */
export async function readCounts(ns: Namespace, days = 30): Promise<RunCounts | null> {
  const r = redis();
  if (!r) return null;
  const now = Date.now();
  const dayKeys = Array.from({ length: days }, (_, i) => utcDay(new Date(now - (days - 1 - i) * 86_400_000)));
  const p = r.pipeline();
  p.hgetall(`dr:${ns}:total`);
  for (const d of dayKeys) p.hgetall(`dr:${ns}:day:${d}`);
  const [total, ...perDay] = (await p.exec()) as (Record<string, unknown> | null)[];
  return { total: toCounts(total), days: dayKeys.map((day, i) => ({ day, runs: toCounts(perDay[i]) })) };
}
