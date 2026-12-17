"use client";
import { Suspense } from "react";
import { demos } from "@/demos/registry";
import { isDemoRunId, type DemoRunId } from "@/lib/demoRuns";
import { reportDemoRun } from "@/lib/reportDemoRun";

function Loading({ title }: { title: string }) {
  return (
    <div className="grid h-full min-h-[260px] place-items-center bg-paper p-6 text-center text-ink-soft">
      <p><span className="font-bold text-ink">{title}</span><br />Loading the demo…</p>
    </div>
  );
}

/**
 * Demos that report their own run at a specific action (the cube solver on Solve, the
 * recommender on the reader's first change to the list). Every other demo counts a run at its
 * first click or input change.
 */
const REPORTS_OWN_RUN = new Set<DemoRunId>(["cube-solve", "animerec"]);

/** Mounts a registered demo by id. Unknown ids render a visible authoring error. */
export function DemoMount({ id, compact }: { id: string; compact?: boolean }) {
  const entry = isDemoRunId(id) ? demos[id] : undefined;
  if (!isDemoRunId(id) || !entry) {
    return (
      <div role="alert" className="bg-tomato-tint p-6 font-bold">
        No demo registered as “{id}”. Add it to src/demos/registry.ts.
      </div>
    );
  }
  const C = entry.component;
  const demo = (
    <Suspense fallback={<Loading title={entry.title} />}>
      <C compact={compact} />
    </Suspense>
  );
  if (REPORTS_OWN_RUN.has(id)) return demo;
  // display: contents keeps the wrapper out of layout; events still pass through it.
  const run = () => reportDemoRun(id);
  return (
    <div className="contents" onClickCapture={run} onChangeCapture={run}>
      {demo}
    </div>
  );
}
