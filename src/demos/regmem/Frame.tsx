"use client";

/**
 * Chrome for the RegMem demos: a content area and a control bar, like DemoFrame, but the
 * content keeps its natural height on the write-up page (these demos are text and cards,
 * not a plot) and scrolls only when a fixed-height parent, such as the home card, is shorter.
 * It also resets the write-up's prose styles (list padding, heading margins) inside it.
 */
export function Frame({ title, status, controls, children }: { title: string; status: string; controls: React.ReactNode; children: React.ReactNode }) {
  return (
    <figure
      aria-label={title}
      className="flex h-full min-h-0 flex-col bg-paper [&_h3]:mt-0 [&_ol]:m-0 [&_ol]:list-none [&_ol]:p-0 [&_ul]:m-0 [&_ul]:list-none [&_ul]:p-0 [&_li]:m-0"
    >
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-3 border-t-[3px] border-ink bg-board px-3 py-3 sm:px-4">{controls}</div>
      <p className="sr-only" aria-live="polite">{status}</p>
    </figure>
  );
}
