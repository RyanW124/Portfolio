/**
 * POST /api/demo-run  {"id": "<demo id>"}: counts one run of a demo (see src/lib/demoRunStore.ts).
 *
 * The browser calls it once per demo per page visit (src/lib/reportDemoRun.ts). Guards against
 * inflated counts:
 * - only ids in src/lib/demoRuns.ts are accepted;
 * - each visitor (IPv4 address or IPv6 /64, hashed) counts at most once per demo per 10 minutes;
 * - per server instance, 30 requests a minute per visitor are let through to Redis, so a script
 *   hammering the route cannot burn through the store's free monthly command quota from one address.
 * Always answers 204 for a well-formed request, counted or not, so the response reveals nothing.
 */
import { NextResponse } from "next/server";
import { SlidingWindowLimiter, clientBucket } from "@/lib/animerec/malImport";
import { isDemoRunId } from "@/lib/demoRuns";
import { recordRun } from "@/lib/demoRunStore";

export const dynamic = "force-dynamic";

const limiter = new SlidingWindowLimiter([{ max: 30, windowMs: 60_000 }]);

/** The caller's IP bucket as the hosting proxy reports it (Vercel sets both headers itself). */
function clientKey(req: Request): string {
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return clientBucket(real);
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd ? clientBucket(fwd) : "local";
}

const noContent = () => new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  let id: unknown;
  try {
    const body = await req.json();
    id = body && typeof body === "object" ? (body as { id?: unknown }).id : undefined;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  if (!isDemoRunId(id)) return NextResponse.json({ error: "unknown_demo" }, { status: 400 });

  const who = clientKey(req);
  if (limiter.take(who) > 0) return noContent();
  try {
    await recordRun(id, who);
  } catch (err) {
    // A counter outage must never surface to the reader; the demo already ran.
    console.error("demo-run: failed to record", id, err);
  }
  return noContent();
}
