/**
 * POST /api/track: the browser's counters (src/lib/track.ts; stored by src/lib/demoRunStore.ts).
 *   {"kind": "run",  "id": <demo>, "page"?: <page key>, "backend"?: <cube backend>}
 *   {"kind": "fail", "id": <demo>, "failure": <failure>, "page"?: <page key>, "message"?: <error text>}
 *   {"kind": "view", "page": <page key>}
 *
 * Guards against inflated counts:
 * - only known demos, failures, cube backends and pages ("home", an experiment or a side quest) are accepted;
 * - crawlers and automated browsers (by user agent) are ignored;
 * - each visitor (IPv4 address or IPv6 /64, hashed) counts once per demo per 10 minutes and once
 *   per page per 30 minutes;
 * - per server instance, 60 requests a minute per visitor reach Redis, so a script hammering the
 *   route cannot burn through the store's free monthly command quota from one address.
 * Answers 204 for every well-formed request, counted or not, so the response reveals nothing.
 */
import { NextResponse } from "next/server";
import { SlidingWindowLimiter } from "@/lib/animerec/malImport";
import { clientKeyFromHeaders } from "@/lib/clientIp";
import { PAGE_KEY_RE, isCubeBackend, isDemoRunId, isFailure } from "@/lib/demoRuns";
import { isBot, recordFailure, recordRun, recordView } from "@/lib/demoRunStore";
import { segmentOf } from "@/lib/segments";
import { getExperiments, getSideQuestPages } from "@/lib/projects";

export const dynamic = "force-dynamic";

const limiter = new SlidingWindowLimiter([{ max: 60, windowMs: 60_000 }]);

let pages: Set<string> | null = null;
function isPage(p: unknown): p is string {
  if (typeof p !== "string" || !PAGE_KEY_RE.test(p)) return false;
  pages ??= new Set(["home", ...getExperiments().map((e) => e.slug), ...getSideQuestPages().map((e) => e.slug)]);
  return pages.has(p);
}

const noContent = () => new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    const b = await req.json();
    if (!b || typeof b !== "object") return bad("bad_request");
    body = b as Record<string, unknown>;
  } catch {
    return bad("bad_request");
  }

  const seg = segmentOf(req.headers);
  let record: (who: string) => Promise<unknown>;
  if (body.kind === "run") {
    const { id, page, backend } = body;
    if (!isDemoRunId(id)) return bad("unknown_demo");
    if (page !== undefined && !isPage(page)) return bad("unknown_page");
    if (backend !== undefined && (id !== "cube-solve" || !isCubeBackend(backend))) return bad("unknown_backend");
    record = (who) => recordRun(id, (page as string | undefined) ?? null, (backend as string | undefined) ?? null, who, seg);
  } else if (body.kind === "fail") {
    const { id, failure, page, message } = body;
    if (!isDemoRunId(id)) return bad("unknown_demo");
    if (!isFailure(failure)) return bad("unknown_failure");
    if (page !== undefined && !isPage(page)) return bad("unknown_page");
    if (message !== undefined && (typeof message !== "string" || message.length > 2000)) return bad("bad_message");
    record = (who) => recordFailure(id, failure, who, seg, (page as string | undefined) ?? null, (message as string | undefined) ?? null);
  } else if (body.kind === "view") {
    const { page } = body;
    if (!isPage(page)) return bad("unknown_page");
    record = (who) => recordView(page, who, req.headers.get("user-agent") ?? "", seg);
  } else {
    return bad("unknown_kind");
  }

  // Crawlers that run scripts would otherwise count as visitors.
  if (isBot(req.headers.get("user-agent") ?? "")) return noContent();
  const who = clientKeyFromHeaders(req.headers);
  if (limiter.take(who) > 0) return noContent();
  try {
    await record(who);
  } catch (err) {
    // A counter outage must never surface to the reader.
    console.error("track: failed to record", body.kind, err);
  }
  return noContent();
}
