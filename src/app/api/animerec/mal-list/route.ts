/**
 * GET /api/animerec/mal-list?user=NAME: a MyAnimeList user's public anime list, for the anime
 * recommender demo's import.
 *
 * The browser cannot call the MAL API itself (it needs the site's Client ID, which must stay
 * server-side, and MAL sends no CORS headers), so this route asks MAL and passes the list
 * through. The list is reduced to (anime id, status, score, updated) and sent straight back:
 * nothing is stored, cached or logged. Recommendations are computed in the browser.
 *
 * Abuse limits, in memory per server instance (see SlidingWindowLimiter):
 * - per client (IPv4 address or IPv6 /64): 4 imports a minute, 20 an hour;
 * - for the whole instance: 30 imports a minute and 3 at a time;
 * - after MAL throttles us (429, or a 403 that is not a private list), no MAL calls for a minute;
 * - at most 5 pages of 1,000 entries per list (newest first, so a cut drops the oldest), 8 seconds per MAL call.
 * A request refused for any reason uses up none of the client's quota.
 *
 * The per-instance limits do not add up across instances: for a hard per-IP limit, add a Vercel
 * Firewall rate-limit rule on this path.
 *
 * Needs MAL_CLIENT_ID (from https://myanimelist.net/apiconfig) in the server environment.
 */
import { SlidingWindowLimiter, USERNAME_RE, clientBucket, newestFirst, parseListPage } from "@/lib/animerec/malImport";
import type { MalEntry, MalErrorCode, MalErrorResponse, MalListResponse } from "@/lib/animerec/malImport";

export const dynamic = "force-dynamic";
/** Worst case: 5 pages and a probe at 8 s each. */
export const maxDuration = 60;

const MAL_API = "https://api.myanimelist.net/v2";
const PAGE_SIZE = 1000;
const MAX_PAGES = 5;
const TIMEOUT_MS = 8000;
const MAX_IN_FLIGHT = 3;
const COOLDOWN_MS = 60_000;

const perClient = new SlidingWindowLimiter([
  { max: 4, windowMs: 60_000 },
  { max: 20, windowMs: 3_600_000 },
]);
const everyone = new SlidingWindowLimiter([{ max: 30, windowMs: 60_000 }]);
let inFlight = 0;
let coolUntil = 0;

class Upstream extends Error {
  readonly code: MalErrorCode;
  /** MAL is throttling this Client ID: back off for everyone. */
  readonly throttled: boolean;
  constructor(code: MalErrorCode, throttled = false) {
    super(code);
    this.code = code;
    this.throttled = throttled;
  }
}

const MESSAGES: Record<MalErrorCode, string> = {
  bad_username: "That isn't a MyAnimeList username: use 2 to 16 letters, digits, _ or -.",
  not_found: "No MyAnimeList user has that name.",
  private: "That list is private on MyAnimeList, so it can't be read.",
  rate_limited: "Too many imports from here. Try again shortly.",
  busy: "MyAnimeList is busy. Try again in a minute.",
  unavailable: "List import isn't available right now.",
  forbidden: "Not allowed.",
};
const STATUS_CODE: Record<MalErrorCode, number> = {
  bad_username: 400,
  not_found: 404,
  private: 403,
  rate_limited: 429,
  busy: 503,
  unavailable: 503,
  forbidden: 403,
};

function reply(body: MalListResponse | MalErrorResponse, status = 200, retryAfterMs?: number): Response {
  const headers: Record<string, string> = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
  };
  if (retryAfterMs) headers["Retry-After"] = String(Math.ceil(retryAfterMs / 1000));
  return Response.json(body, { status, headers });
}

function fail(code: MalErrorCode, retryAfterMs?: number): Response {
  const body: MalErrorResponse = { error: code, message: MESSAGES[code] };
  if (retryAfterMs) body.retryAfter = Math.ceil(retryAfterMs / 1000);
  return reply(body, STATUS_CODE[code], retryAfterMs);
}

/** The caller's IP as the hosting proxy reports it (Vercel sets both headers itself). */
function clientKey(req: Request): string {
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return clientBucket(real);
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd ? clientBucket(fwd) : "local";
}

async function malGet(path: string, params: Record<string, string>, clientId: string): Promise<Response> {
  const url = new URL(MAL_API + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  try {
    return await fetch(url, {
      headers: { "X-MAL-CLIENT-ID": clientId },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new Upstream("busy"); // timeout or network error
  }
}

/** A 403 on a user list means a private list, a bad Client ID or throttling: ask a public endpoint which. */
async function whyForbidden(clientId: string): Promise<Upstream> {
  const probe = await malGet("/anime/1", { fields: "id" }, clientId);
  if (probe.ok) {
    await probe.body?.cancel();
    return new Upstream("private");
  }
  // MAL names a bad or revoked Client ID in a JSON error body; a throttle has no such body.
  const text = await probe.text().catch(() => "");
  if (probe.status === 401 || /invalid_client|invalid client/i.test(text)) return new Upstream("unavailable");
  return new Upstream("busy", probe.status === 403 || probe.status === 429);
}

async function fetchList(user: string, clientId: string): Promise<{ entries: MalEntry[]; truncated: boolean }> {
  const entries: MalEntry[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await malGet(
      `/users/${encodeURIComponent(user)}/animelist`,
      { fields: "list_status", sort: "list_updated_at", limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE), nsfw: "true" },
      clientId,
    );
    if (!res.ok) {
      await res.body?.cancel();
      if (res.status === 404) throw new Upstream("not_found");
      if (res.status === 400) throw new Upstream("bad_username");
      if (res.status === 401) throw new Upstream("unavailable");
      if (res.status === 403) throw await whyForbidden(clientId);
      throw new Upstream("busy", res.status === 429); // 429 and 5xx
    }
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      throw new Upstream("busy");
    }
    const got = parseListPage(body);
    entries.push(...got);
    const raw = (body as { data?: unknown[] }).data;
    const more = Boolean((body as { paging?: { next?: string } }).paging?.next) && Array.isArray(raw) && raw.length > 0;
    if (!more) return { entries, truncated: false };
  }
  return { entries, truncated: true };
}

export async function GET(req: Request): Promise<Response> {
  // Browsers say where a request comes from: only this site's own pages may use the import.
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return fail("forbidden");

  const user = new URL(req.url).searchParams.get("user")?.trim() ?? "";
  if (!USERNAME_RE.test(user)) return fail("bad_username");

  const clientId = process.env.MAL_CLIENT_ID?.trim();
  if (!clientId) return fail("unavailable");

  // Check every limit before recording anything, so a refused request costs no quota.
  const now = Date.now();
  if (now < coolUntil) return fail("busy", coolUntil - now);
  const key = clientKey(req);
  const wait = perClient.wait(key, now);
  if (wait) return fail("rate_limited", wait);
  if (inFlight >= MAX_IN_FLIGHT) return fail("busy", 5_000);
  const globalWait = everyone.wait("*", now);
  if (globalWait) return fail("busy", globalWait);
  perClient.record(key, now);
  everyone.record("*", now);

  inFlight++;
  try {
    const { entries, truncated } = await fetchList(user, clientId);
    return reply({ user, entries: newestFirst(entries), truncated });
  } catch (err) {
    const up = err instanceof Upstream ? err : new Upstream("busy");
    if (up.throttled) coolUntil = Date.now() + COOLDOWN_MS;
    return fail(up.code, up.code === "busy" ? (up.throttled ? COOLDOWN_MS : 10_000) : undefined);
  } finally {
    inFlight--;
  }
}
