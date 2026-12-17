"use client";
import { Component, Suspense, type ReactNode } from "react";
import { demos } from "@/demos/registry";
import { isDemoRunId, type DemoRunId } from "@/lib/demoRuns";
import { describeError, reportDemoFailure, reportDemoRun } from "@/lib/track";

function Loading({ title }: { title: string }) {
  return (
    <div className="grid h-full min-h-[260px] place-items-center bg-paper p-6 text-center text-ink-soft">
      <p><span className="font-bold text-ink">{title}</span><br />Loading the demo…</p>
    </div>
  );
}

/** Keeps one broken demo (a render error, or its code chunk failing to load) from taking the page down, and reports it. */
class DemoBoundary extends Component<{ id: DemoRunId; title: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: unknown) {
    console.error(`demo "${this.props.id}" crashed`, err);
    reportDemoFailure(this.props.id, "crash", describeError(err));
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="grid h-full min-h-[260px] place-items-center bg-paper p-6 text-center">
        <p>
          <span className="font-bold">{this.props.title}</span>
          <br />
          This demo hit an error. Reload the page to try again.
        </p>
      </div>
    );
  }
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
    <DemoBoundary id={id} title={entry.title}>
      <Suspense fallback={<Loading title={entry.title} />}>
        <C compact={compact} />
      </Suspense>
    </DemoBoundary>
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
