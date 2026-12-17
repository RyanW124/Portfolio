import type { DemoRunId } from "./demoRuns";

/** Demos already reported in this page visit: a reload or a new visit counts again. */
const reported = new Set<DemoRunId>();

/**
 * Reports one run of a demo to /api/demo-run, at most once per demo per page visit. Fire and
 * forget: never throws, never delays the demo. What counts as a run is up to the caller
 * (DemoMount counts the first click or input in a demo; the cube solver counts Solve, the
 * recommender counts the reader's first change to the list).
 */
export function reportDemoRun(id: DemoRunId): void {
  if (typeof window === "undefined" || reported.has(id)) return;
  reported.add(id);
  fetch("/api/demo-run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
    keepalive: true,
  }).catch(() => {});
}
