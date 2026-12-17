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
 * Each count also adds to "<field>|<dim>|<value>" for the visitor's browser, device and country
 * (src/lib/segments.ts), which is what /admin splits its charts by.
 *
 * Dedupe flags dr:<ns>:seen:<what>:<who> stop one visitor counting twice in a window. <who> is a
 * truncated SHA-256 of the visitor's IP bucket: no address is stored.
 *
 * Unique visitors are HyperLogLogs (about 1% error, at most 12 KB each, and they cannot be read
 * back into a list of visitors) of a hash of the IP bucket plus the browser and OS:
 *   dr:<ns>:uv:day:<YYYY-MM-DD>              site-wide, per UTC day (kept 120 days)
 *   dr:<ns>:uv:day:<YYYY-MM-DD>|<dim>|<value>  the same, per browser, device and country
 *   dr:<ns>:uv:page:<page>:day:<YYYY-MM-DD>  per page, per UTC day (kept 120 days)
 *   dr:<ns>:uv:all, dr:<ns>:uv:page:<page>:all  since the counter started
 * A 7- or 30-day figure is the union of the daily sets, so a visitor seen on several days counts once.
 *
 * dr:<ns>:errors keeps the last 100 counted failures with their error message.
 */
import { createHash } from "node:crypto";
import { Redis } from "@upstash/redis";
import { DIMS, type Dim, type Segment } from "./segments";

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
const ERRORS_KEPT = 100;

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
export const isBot = (userAgent: string) =>
  !userAgent || /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|monitor|curl|wget|python-requests|node-fetch/i.test(userAgent);

/** Sets the dedupe flag; true if it was not already set (so this event counts). */
async function firstTime(r: Redis, ns: Namespace, what: string, who: string, seconds: number): Promise<boolean> {
  return (await r.set(`dr:${ns}:seen:${what}:${visitorHash(who)}`, 1, { nx: true, ex: seconds })) === "OK";
}

const segField = (field: string, dim: Dim, value: string) => `${field}|${dim}|${value}`;

function bump(p: ReturnType<Redis["pipeline"]>, ns: Namespace, metric: Metric, field: string, seg: Segment) {
  const total = `dr:${ns}:${metric}:total`;
  const day = `dr:${ns}:${metric}:day:${utcDay(new Date())}`;
  for (const f of [field, ...DIMS.map((d) => segField(field, d, seg[d]))]) {
    p.hincrby(total, f, 1);
    p.hincrby(day, f, 1);
  }
  p.expire(day, DAY_KEEP_S);
}

/**
 * Counts a demo run (and, for the cube solver, how it ran). `page` is the page it ran on; the
 * first run on a page in a visit also counts that visit as one where a demo was used.
 */
export async function recordRun(id: string, page: string | null, backend: string | null, who: string, seg: Segment): Promise<boolean> {
  const r = redis();
  if (!r) return false;
  const ns = currentNamespace();
  const p = r.pipeline();
  let any = false;
  if (await firstTime(r, ns, `run:${id}`, who, RUN_DEDUPE_S)) {
    bump(p, ns, "runs", id, seg);
    if (backend) bump(p, ns, "backends", backend, seg);
    any = true;
  }
  if (page && (await firstTime(r, ns, `pagerun:${page}`, who, PAGE_DEDUPE_S))) {
    bump(p, ns, "pageruns", page, seg);
    any = true;
  }
  if (any) await p.exec();
  return any;
}

export type ErrorEntry = {
  t: number;
  demo: string;
  failure: string;
  message?: string;
  page?: string;
} & Segment;

/** Keeps the message readable and bounded: no control characters, at most 600 characters. */
const cleanMessage = (m: string) =>
  m
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim()
    .slice(0, 600);

export async function recordFailure(id: string, failure: string, who: string, seg: Segment, page: string | null, message: string | null): Promise<boolean> {
  const r = redis();
  if (!r) return false;
  const ns = currentNamespace();
  const field = `${id}:${failure}`;
  if (!(await firstTime(r, ns, `fail:${field}`, who, FAIL_DEDUPE_S))) return false;
  const p = r.pipeline();
  bump(p, ns, "fails", field, seg);
  const entry: ErrorEntry = { t: Date.now(), demo: id, failure, ...seg, ...(page ? { page } : {}), ...(message ? { message: cleanMessage(message) } : {}) };
  p.lpush(`dr:${ns}:errors`, JSON.stringify(entry));
  p.ltrim(`dr:${ns}:errors`, 0, ERRORS_KEPT - 1);
  await p.exec();
  return true;
}

export async function recordView(page: string, who: string, userAgent: string, seg: Segment): Promise<boolean> {
  const r = redis();
  if (!r) return false;
  const ns = currentNamespace();
  const p = r.pipeline();
  // Unique visitors first, on every visit: two people behind one address within the visit window
  // count as one visit but, with different browsers, as two visitors.
  const visitor = uniqueVisitorId(who, userAgent);
  const day = utcDay(new Date());
  const siteDay = `dr:${ns}:uv:day:${day}`;
  for (const k of [siteDay, ...DIMS.map((d) => segField(siteDay, d, seg[d])), `dr:${ns}:uv:page:${page}:day:${day}`]) {
    p.pfadd(k, visitor);
    p.expire(k, DAY_KEEP_S);
  }
  p.pfadd(`dr:${ns}:uv:all`, visitor);
  p.pfadd(`dr:${ns}:uv:page:${page}:all`, visitor);
  const counted = await firstTime(r, ns, `view:${page}`, who, PAGE_DEDUPE_S);
  if (counted) bump(p, ns, "views", page, seg);
  await p.exec();
  return counted;
}

export type Counts = Record<string, number>;
/** dim -> base field -> segment value -> count */
export type SegCounts = Record<Dim, Record<string, Counts>>;
export type MetricCounts = {
  total: Counts;
  totalSeg: SegCounts;
  /** Oldest first: one entry per UTC day. */
  days: { day: string; counts: Counts; seg: SegCounts }[];
};
export type SiteStats = Record<Metric, MetricCounts>;

const emptySeg = (): SegCounts => ({ browser: {}, device: {}, country: {} });

/** Splits a hash into its plain fields and its "<field>|<dim>|<value>" segment fields. */
function parseHash(h: Record<string, unknown> | null): { counts: Counts; seg: SegCounts } {
  const counts: Counts = {};
  const seg = emptySeg();
  for (const [k, v] of Object.entries(h ?? {})) {
    const n = Number(v) || 0;
    const parts = k.split("|");
    if (parts.length === 1) counts[k] = n;
    else if (parts.length === 3 && (DIMS as readonly string[]).includes(parts[1])) {
      const [field, dim, value] = parts as [string, Dim, string];
      ((seg[dim][field] ??= {})[value] = n);
    }
  }
  return { counts, seg };
}

/** Every metric's totals and its per-day counts for the last `days` UTC days, or null when the store is not configured. */
export async function readStats(ns: Namespace, days = 30): Promise<SiteStats | null> {
  const r = redis();
  if (!r) return null;
  const dayKeys = lastDayKeys(days);
  const p = r.pipeline();
  for (const m of METRICS) {
    p.hgetall(`dr:${ns}:${m}:total`);
    for (const d of dayKeys) p.hgetall(`dr:${ns}:${m}:day:${d}`);
  }
  const res = (await p.exec()) as (Record<string, unknown> | null)[];
  const out = {} as SiteStats;
  METRICS.forEach((m, mi) => {
    const base = mi * (days + 1);
    const total = parseHash(res[base]);
    out[m] = {
      total: total.counts,
      totalSeg: total.seg,
      days: dayKeys.map((day, i) => {
        const h = parseHash(res[base + 1 + i]);
        return { day, counts: h.counts, seg: h.seg };
      }),
    };
  });
  return out;
}

function lastDayKeys(days: number): string[] {
  const now = Date.now();
  return Array.from({ length: days }, (_, i) => utcDay(new Date(now - (days - 1 - i) * 86_400_000)));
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
  /**
   * When split: unique visitors each day for each value in `split.values`, then for every other
   * value together (the last number). Oldest first.
   */
  dailySplit?: number[][];
};

/**
 * Unique visitors, site-wide (per day, 7 and 30 days, all time) and per page; null when the store
 * is not configured. With `split`, also per day for each of `values`, plus all of `others` together.
 */
export async function readUniques(
  ns: Namespace,
  pages: string[],
  days = 30,
  split?: { dim: Dim; values: string[]; others: string[] },
): Promise<Uniques | null> {
  const r = redis();
  if (!r) return null;
  const dayKeys = lastDayKeys(days);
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
  if (split) {
    for (const k of site) {
      for (const v of split.values) p.pfcount(segField(k, split.dim, v));
      // Every other value as one union (one command per day however many there are).
      if (split.others.length) {
        const keys = split.others.map((v) => segField(k, split.dim, v));
        p.pfcount(keys[0], ...keys.slice(1));
      } else p.pfcount(`dr:${ns}:uv:none`);
    }
  }
  const res = (await p.exec()) as number[];
  const num = (x: unknown) => Number(x) || 0;
  let i = days;
  const out: Uniques = {
    daily: dayKeys.map((day, j) => ({ day, n: num(res[j]) })),
    last7: num(res[i++]),
    last30: num(res[i++]),
    all: num(res[i++]),
    pages: {},
  };
  for (const pg of pages) out.pages[pg] = { last7: num(res[i++]), last30: num(res[i++]), all: num(res[i++]) };
  if (split) {
    const width = split.values.length + 1;
    out.dailySplit = dayKeys.map(() => {
      const row = res.slice(i, i + width).map(num);
      i += width;
      return row;
    });
  }
  return out;
}

export async function readErrors(ns: Namespace, limit = 20): Promise<ErrorEntry[] | null> {
  const r = redis();
  if (!r) return null;
  const raw = await r.lrange<unknown>(`dr:${ns}:errors`, 0, limit - 1);
  return raw
    .map((x) => {
      try {
        return (typeof x === "string" ? JSON.parse(x) : x) as ErrorEntry;
      } catch {
        return null;
      }
    })
    .filter((x): x is ErrorEntry => !!x && typeof x.t === "number");
}
