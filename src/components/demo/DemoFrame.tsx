"use client";

/**
 * Shared chrome for every interactive demo: a plot area, an optional side panel
 * of linked views, a control bar and a live status line for screen readers.
 * Phones read plot → controls → side panel, so the action sits right under the plot.
 */
export function DemoFrame({
  title,
  plot,
  side,
  controls,
  status,
  compact,
}: {
  title: string;
  plot: React.ReactNode;
  side?: React.ReactNode;
  controls: React.ReactNode;
  status: string;
  compact?: boolean;
}) {
  const withSide = Boolean(side) && !compact;
  return (
    <figure
      aria-label={title}
      className={[
        "grid h-full min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] bg-paper",
        withSide ? "lg:grid-cols-[minmax(0,1fr)_280px] lg:grid-rows-[1fr_auto]" : "",
      ].join(" ")}
    >
      <div className="plot relative min-h-[260px]">{plot}</div>
      <div
        className={[
          "flex flex-wrap items-center gap-x-3 gap-y-3 border-t-[3px] border-ink bg-board px-3 py-3 sm:px-4",
          withSide ? "lg:col-span-2 lg:row-start-2" : "",
        ].join(" ")}
      >
        {controls}
      </div>
      {withSide && (
        <div className="flex flex-col gap-5 border-t-[3px] border-ink p-4 lg:col-start-2 lg:row-start-1 lg:border-t-0 lg:border-l-[3px]">
          {side}
        </div>
      )}
      <p className="sr-only" aria-live="polite">{status}</p>
    </figure>
  );
}
