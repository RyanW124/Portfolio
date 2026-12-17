/**
 * Site counters in Upstash Redis (store "portfolio-demo-runs", free plan, connected to the
 * Vercel project; it sets KV_REST_API_URL and KV_REST_API_TOKEN, which Redis.fromEnv reads).
 * Server only.
 *
 * Every metric is a pair of hashes under a namespace, so local dev and preview deploys never
 * touch production's numbers:
 *   dr:<ns>:<metric>:total            field -> count since the counter started
 *   dr:<ns>:<metric>:day:<YYYY-MM-DD> field -> count that UTC day (kept 120 days)
 * Metrics: runs (demo id), fails ("<demo>:<failure>"), backends (cube backend), views (page key),
 * pageruns (page key: visits in which a demo on that page was used).
 *
 * Dedupe flags dr:<ns>:seen:<what>:<who> stop one visitor counting twice in a window. <who> is a
 * truncated SHA-256 of the visitor's IP bucket: no address is stored.
 *
 * Unique visitors are HyperLogLogs (about 1% error, at most 12 KB each, and they cannot be read
 * back into a list of visitors) of a hash of the IP bucket plus the browser and OS:
 *   dr:<ns>:uv:day:<YYYY-MM-DD>              site-wide, per UTC day (kept 120 days)
 *   dr:<ns>:uv:page:<page>:day:<YYYY-MM-DD>  per page, per UTC day (kept 120 days)
 *   dr:<ns>:uv:all, dr:<ns>:uv:page:<page>:all  since the counter started
 * A 7- or 30-day figure is the union of the daily sets, so a visitor seen on several days counts once.
 */
import { createHash } from "node:crypto";
import { Redis } from "@upstash/redis";

export type Namespace = "prod" | "dev";
export type Metric = "runs" | "fails" | "backends" | "views" | "pageruns";
const METRICS: Metric[] = ["runs", "fails", "backends", "views", "pageruns"];

/** Production deploys count into "prod"; local dev and previews into "dev". */
export const currentNamespace = (): Namespace => (process.env.VERCEL_ENV === "production" ? "prod" : "dev");

/** A demo run counts once per visitor per demo per 10 minutes, however many times they press Solve. */
const RUN_DEDUPE_S = 10 * 60;
/** A page visit (and a run on that page) counts once per visitor per page per 30 minutes. */
const PAGE_DEDUPE_S = 30 * 60;
const FAIL_DEDUPE_S = 10 * 60;
const DAY_KEEP_S = 120 * 24 * 60 * 60;

let client: Redis | null | undefined;
/** The Redis client, or null when the store's env vars are missing (counting then does nothing). */
export function redis(): Redis | null {
  if (client === undefined) {
    const ok =
      (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL) &&
      (process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN);
    client = ok ? Redis.fromEnv() : null;
  }
  return client;
}

const utcDay = (d: Date) => d.toISOString().slice(0, 10);
export const visitorHash = (bucket: string) => createHash("sha256").update("demo-run:" + bucket).digest("hex").slice(0, 16);

/**
 * One visitor for unique counts: the IP bucket plus the browser and OS from the user agent, with
 * version numbers dropped so a browser update does not turn one visitor into two. Separates people
 * sharing a network (a campus, an office) as long as their browser or OS differs.
 */
export function uniqueVisitorId(bucket: string, userAgent: string): string {
  const family = userAgent.replace(/[\d._]+/g, "").replace(/\s+/g, " ").trim().slice(0, 300);
  return createHash("sha256").update(`uv:${bucket}|${family}`).digest("hex").slice(0, 20);
}

/** Crawlers and automated browsers, which are not visitors. */
export const isBot = (userAgent: string) => !userAgent || /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|monitor|curl|wget|python-requests|node-fetch/i.test(userAgent);

/** Sets the dedupe flag; true if it was not already set (so this event counts). */
async function firstTime(r: Redis, ns: Namespace, what: string, who: string, seconds: number): Promise<boolean> {
  return (await r.set(`dr:${ns}:seen:${what}:${visitorHash(who)}`, 1, { nx: true, ex: seconds })) === "OK";
}

function bump(p: ReturnType<Redis["pipeline"]>, ns: Namespace, metric: Metric, field: string) {
  const day = `dr:${ns}:${metric}:day:${utcDay(new Date())}`;
  p.hincrby(`dr:${ns}:${metric}:total`, field, 1);
  p.hincrby(day, field, 1);
  p.expire(day, DAY_KEEP_S);
}

/**
 * Counts a demo run (and, for the cube solver, how it ran). `page` is the page it ran on; the
 * first run on a page in a visit also counts that visit as one where a demo was used.
 */
export async function recordRun(id: string, page: string | null, backend: string | null, who: string): Promise<boolean> {
  const r = redis();
  if (!r) return false;
  const ns = currentNamespace();
  const p = r.pipeline();
  let any = false;
  if (await firstTime(r, ns, `run:${id}`, who, RUN_DEDUPE_S)) {
    bump(p, ns, "runs", id);
    if (backend) bump(p, ns, "backends", backend);
    any = true;
  }
  if (page && (await firstTime(r, ns, `pagerun:${page}`, who, PAGE_DEDUPE_S))) {
    bump(p, ns, "pageruns", page);
    any = true;
  }
  if (any) await p.exec();
  return any;
}

export async function recordFailure(id: string, failure: string, who: string): Promise<boolean> {
  const r = redis();
  if (!r) return false;
  const ns = currentNamespace();
  const field = `${id}:${failure}`;
  if (!(await firstTime(r, ns, `fail:${field}`, who, FAIL_DEDUPE_S))) return false;
  const p = r.pipeline();
  bump(p, ns, "fails", field);
  await p.exec();
  return true;
}

export async function recordView(page: string, who: string, userAgent: string): Promise<boolean> {
  const r = redis();
  if (!r) return false;
  const ns = currentNamespace();
  const p = r.pipeline();
  // Unique visitors first, on every visit: two people behind one address within the visit window
  // count as one visit but, with different browsers, as two visitors.
  const visitor = uniqueVisitorId(who, userAgent);
  const day = utcDay(new Date());
  for (const k of [`dr:${ns}:uv:day:${day}`, `dr:${ns}:uv:page:${page}:day:${day}`]) {
    p.pfadd(k, visitor);
    p.expire(k, DAY_KEEP_S);
  }
  p.pfadd(`dr:${ns}:uv:all`, visitor);
  p.pfadd(`dr:${ns}:uv:page:${page}:all`, visitor);
  const counted = await firstTime(r, ns, `view:${page}`, who, PAGE_DEDUPE_S);
  if (counted) bump(p, ns, "views", page);
  await p.exec();
  return counted;
}

export type Counts = Record<string, number>;
export type MetricCounts = {
  total: Counts;
  /** Oldest first: one entry per UTC day. */
  days: { day: string; counts: Counts }[];
};
export type SiteStats = Record<Metric, MetricCounts>;

const toCounts = (h: Record<string, unknown> | null): Counts =>
  Object.fromEntries(Object.entries(h ?? {}).map(([k, v]) => [k, Number(v) || 0]));

/** Every metric's totals and its per-day counts for the last `days` UTC days, or null when the store is not configured. */
export async function readStats(ns: Namespace, days = 30): Promise<SiteStats | null> {
  const r = redis();
  if (!r) return null;
  const now = Date.now();
  const dayKeys = Array.from({ length: days }, (_, i) => utcDay(new Date(now - (days - 1 - i) * 86_400_000)));
  const p = r.pipeline();
  for (const m of METRICS) {
    p.hgetall(`dr:${ns}:${m}:total`);
    for (const d of dayKeys) p.hgetall(`dr:${ns}:${m}:day:${d}`);
  }
  const res = (await p.exec()) as (Record<string, unknown> | null)[];
  const out = {} as SiteStats;
  METRICS.forEach((m, mi) => {
    const base = mi * (days + 1);
    out[m] = {
      total: toCounts(res[base]),
      days: dayKeys.map((day, i) => ({ day, counts: toCounts(res[base + 1 + i]) })),
    };
  });
  return out;
}

/** Sum of one field over the last `n` days of a metric. */
export const lastDays = (m: MetricCounts, field: string, n: number) =>
  m.days.slice(-n).reduce((a, d) => a + (d.counts[field] ?? 0), 0);

export type Uniques = {
  /** Oldest first: unique visitors each UTC day. */
  daily: { day: string; n: number }[];
  last7: number;
  last30: number;
  all: number;
  /** Per page key. */
  pages: Record<string, { last7: number; last30: number; all: number }>;
};

/** Unique visitors, site-wide (per day, 7 and 30 days, all time) and per page; null when the store is not configured. */
export async function readUniques(ns: Namespace, pages: string[], days = 30): Promise<Uniques | null> {
  const r = redis();
  if (!r) return null;
  const now = Date.now();
  const dayKeys = Array.from({ length: days }, (_, i) => utcDay(new Date(now - (days - 1 - i) * 86_400_000)));
  const site = dayKeys.map((d) => `dr:${ns}:uv:day:${d}`);
  const p = r.pipeline();
  for (const k of site) p.pfcount(k);
  p.pfcount(site[site.length - 7], ...site.slice(-6));
  p.pfcount(site[0], ...site.slice(1));
  p.pfcount(`dr:${ns}:uv:all`);
  for (const pg of pages) {
    const keys = dayKeys.map((d) => `dr:${ns}:uv:page:${pg}:day:${d}`);
    p.pfcount(keys[keys.length - 7], ...keys.slice(-6));
    p.pfcount(keys[0], ...keys.slice(1));
    p.pfcount(`dr:${ns}:uv:page:${pg}:all`);
  }
  const res = (await p.exec()) as number[];
  let i = days;
  const out: Uniques = {
    daily: dayKeys.map((day, j) => ({ day, n: Number(res[j]) || 0 })),
    last7: Number(res[i++]) || 0,
    last30: Number(res[i++]) || 0,
    all: Number(res[i++]) || 0,
    pages: {},
  };
  for (const pg of pages) out.pages[pg] = { last7: Number(res[i++]) || 0, last30: Number(res[i++]) || 0, all: Number(res[i++]) || 0 };
  return out;
}
