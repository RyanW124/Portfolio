"use client";
import { Suspense } from "react";
import { demos } from "@/demos/registry";

function Loading({ title }: { title: string }) {
  return (
    <div className="grid h-full min-h-[260px] place-items-center bg-paper p-6 text-center text-ink-soft">
      <p><span className="font-bold text-ink">{title}</span><br />Loading the demo…</p>
    </div>
  );
}

/** Mounts a registered demo by id. Unknown ids render a visible authoring error. */
export function DemoMount({ id, compact }: { id: string; compact?: boolean }) {
  const entry = demos[id];
  if (!entry) {
    return (
      <div role="alert" className="bg-tomato-tint p-6 font-bold">
        No demo registered as “{id}”. Add it to src/demos/registry.ts.
      </div>
    );
  }
  const C = entry.component;
  return (
    <Suspense fallback={<Loading title={entry.title} />}>
      <C compact={compact} />
    </Suspense>
  );
}
