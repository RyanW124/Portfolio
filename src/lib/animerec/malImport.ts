/**
 * Importing a public MyAnimeList list into the anime demo: username checks, the parsing of MAL
 * API v2 list pages, the sliding-window rate limiter the server route uses, and the mapping of
 * an imported list onto the demo's 6,000-show catalogue.
 *
 * No imports and no DOM, so `node scripts/test-animerec-import.mjs` tests exactly this code.
 * The route itself is src/app/api/animerec/mal-list/route.ts.
 */

import type { Entry, Status } from "./math";

/** MAL usernames: 2 to 16 letters, digits, underscores or hyphens. */
export const USERNAME_RE = /^[A-Za-z0-9_-]{2,16}$/;

export const MAL_STATUSES: readonly Status[] = ["watching", "completed", "on_hold", "dropped", "plan_to_watch"];
const STATUS_SET = new Set<string>(MAL_STATUSES);

/** One list entry as the route returns it: MAL anime id, status, score 0..10, updated (ms, 0 if unknown). */
export type MalEntry = { id: number; status: Status; score: number; updated: number };

/** What the route returns on success. `truncated`: the list was longer than the page cap. */
export type MalListResponse = { user: string; entries: MalEntry[]; truncated: boolean };
/** What the route returns on failure. */
export type MalErrorCode = "bad_username" | "not_found" | "private" | "rate_limited" | "busy" | "unavailable" | "forbidden";
export type MalErrorResponse = { error: MalErrorCode; message: string; retryAfter?: number };

/**
 * The entries of one MAL API page (`GET /users/{name}/animelist?fields=list_status`), keeping
 * only what the recommender reads. Malformed items are skipped.
 */
export function parseListPage(page: unknown): MalEntry[] {
  const data = (page as { data?: unknown })?.data;
  if (!Array.isArray(data)) return [];
  const out: MalEntry[] = [];
  for (const item of data) {
    const id = item?.node?.id;
    const ls = item?.list_status;
    if (!Number.isInteger(id) || id <= 0 || !ls || !STATUS_SET.has(ls.status)) continue;
    const score = Number.isFinite(ls.score) ? Math.min(Math.max(Math.round(ls.score), 0), 10) : 0;
    const t = typeof ls.updated_at === "string" ? Date.parse(ls.updated_at) : NaN;
    out.push({ id, status: ls.status as Status, score, updated: Number.isFinite(t) ? t : 0 });
  }
  return out;
}

/** Newest first (unknown dates last), one entry per show: the newest wins. */
export function newestFirst(entries: MalEntry[]): MalEntry[] {
  const sorted = entries.slice().sort((a, b) => b.updated - a.updated);
  const seen = new Set<number>();
  return sorted.filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)));
}

/**
 * An imported list on the demo's catalogue, newest first. Shows outside the catalogue are
 * dropped and counted in `skipped`.
 */
export function toDemoList(entries: MalEntry[], byId: Map<number, number>): { list: Entry[]; skipped: number } {
  const list: Entry[] = [];
  let skipped = 0;
  for (const e of newestFirst(entries)) {
    const i = byId.get(e.id);
    if (i === undefined) skipped++;
    else list.push({ i, status: e.status, score: e.score });
  }
  return { list, skipped };
}

/**
 * The rate-limit key for a client address: IPv4 addresses as they are, IPv6 addresses by their
 * /64 prefix (one home or server network usually holds a whole /64).
 */
export function clientBucket(ip: string): string {
  const addr = ip.trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  if (!addr.includes(":")) return addr;
  const v4 = addr.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) return v4[1];
  const [head, tail] = addr.split("::");
  const h = head ? head.split(":") : [];
  const t = tail !== undefined && tail !== "" ? tail.split(":") : [];
  const groups = tail === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t];
  return groups.slice(0, 4).map((g) => (g.replace(/^0+(?=.)/, "") || "0")).join(":") + "::/64";
}

/**
 * A sliding-window rate limiter over several windows at once (for example 4 a minute and 20 an
 * hour). In memory, so on a serverless host each instance counts separately: a backstop against
 * one client hammering the route, not a global quota.
 */
export class SlidingWindowLimiter {
  private readonly limits: { max: number; windowMs: number }[];
  private readonly maxKeys: number;
  private readonly longest: number;
  private readonly hits = new Map<string, number[]>();

  constructor(limits: { max: number; windowMs: number }[], maxKeys = 10_000) {
    this.limits = limits;
    this.maxKeys = maxKeys;
    this.longest = Math.max(...limits.map((l) => l.windowMs));
  }

  /** The ms `key` must wait before its next hit is allowed (0: allowed now). Records nothing. */
  wait(key: string, now = Date.now()): number {
    const recent = this.recent(key, now);
    let wait = 0;
    for (const l of this.limits) {
      const inWindow = recent.filter((t) => now - t < l.windowMs);
      if (inWindow.length >= l.max) wait = Math.max(wait, inWindow[inWindow.length - l.max] + l.windowMs - now);
    }
    return wait > 0 ? Math.max(1, wait) : 0;
  }

  /** Records a hit for `key` (whether or not it was allowed: check `wait` first). */
  record(key: string, now = Date.now()): void {
    const recent = this.recent(key, now);
    recent.push(now);
    this.hits.delete(key); // re-insert so the Map's order is least recently used first
    this.hits.set(key, recent);
    if (this.hits.size > this.maxKeys) this.prune(now);
  }

  /** Records a hit for `key` and returns 0 if every window allows it, else the ms to wait (nothing is recorded). */
  take(key: string, now = Date.now()): number {
    const wait = this.wait(key, now);
    if (!wait) this.record(key, now);
    return wait;
  }

  private recent(key: string, now: number): number[] {
    return (this.hits.get(key) ?? []).filter((t) => now - t < this.longest);
  }

  /** Number of keys tracked (for tests). */
  get size(): number {
    return this.hits.size;
  }

  private prune(now: number): void {
    for (const [k, ts] of this.hits) if (!ts.length || now - ts[ts.length - 1] >= this.longest) this.hits.delete(k);
    // Still too many: drop the least recently used keys.
    for (const k of this.hits.keys()) {
      if (this.hits.size <= this.maxKeys) break;
      this.hits.delete(k);
    }
  }
}
