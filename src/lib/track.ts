/**
 * The browser side of the site's counters (POST /api/track). Every call is fire and forget:
 * it never throws and never delays the page. Each kind of event is sent at most once per page
 * visit; a reload or a new visit sends it again.
 */
import { pageKeyFor, type CubeBackend, type DemoRunId, type Failure } from "./demoRuns";

const sent = new Set<string>();

function send(dedupe: string, body: Record<string, string>): void {
  if (typeof window === "undefined" || sent.has(dedupe)) return;
  sent.add(dedupe);
  fetch("/api/track", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    keepalive: true,
  }).catch(() => {});
}

const currentPage = () => (typeof window === "undefined" ? null : pageKeyFor(window.location.pathname));

/**
 * One run of a demo, on the page it is on. What counts as a run is up to the caller (DemoMount
 * counts the first click or input in a demo; the cube solver counts Solve, with how it ran).
 */
export function reportDemoRun(id: DemoRunId, backend?: CubeBackend): void {
  const page = currentPage();
  const body: Record<string, string> = { kind: "run", id };
  if (page) body.page = page;
  if (backend) body.backend = backend;
  send(`run:${id}`, body);
}

/** A demo going wrong (see FAILURES in demoRuns.ts). */
export function reportDemoFailure(id: DemoRunId, failure: Failure): void {
  send(`fail:${id}:${failure}`, { kind: "fail", id, failure });
}

/** A visit to the current page, if it is one that is counted (home or an experiment). */
export function reportPageView(): void {
  const page = currentPage();
  if (page) send(`view:${page}`, { kind: "view", page });
}
