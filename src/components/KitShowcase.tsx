"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import type { ExperimentMeta } from "@/lib/projects";
import { kitColors } from "@/lib/colors";
import { DemoMount } from "./mdx/DemoMount";
import { Icon } from "./Icon";
import { SampleTag } from "./SampleTag";
import { WipTag } from "./WipTag";
import { Headline } from "./Headline";
import { GitHubLink } from "./GitHubLink";

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Largest font size at which a title's longest word still fits its column: 100cqi over the word's
 * width in em (characters times 0.62, a little above the display face's widest measured average,
 * about 0.6). Titles with short words keep the full display size.
 */
const longestWord = (title: string) => Math.max(...title.split(/\s+/).map((w) => w.length));
const fitTitle = (title: string) => ({ "--fit": `calc(100cqi / ${(longestWord(title) * 0.62).toFixed(2)})` }) as React.CSSProperties;
/** Tab minimum width (sm and up) that keeps the title's longest word inside the tab. */
const tabMin = (title: string) => `max(190px, calc(${(longestWord(title) * 0.62).toFixed(2)} * 1.05rem + 84px))`;

/**
 * The first viewport: one experiment card at a time (color panel + live demo),
 * with the rest of the kit as index tabs underneath.
 */
export function KitShowcase({ experiments, initial }: { experiments: ExperimentMeta[]; initial: number }) {
  const [idx, setIdx] = useState(initial);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const e = experiments[idx];
  const c = kitColors[e.color];

  const onKey = (ev: React.KeyboardEvent, i: number) => {
    const n = experiments.length;
    const to = ev.key === "ArrowRight" ? (i + 1) % n : ev.key === "ArrowLeft" ? (i - 1 + n) % n : ev.key === "Home" ? 0 : ev.key === "End" ? n - 1 : -1;
    if (to < 0) return;
    ev.preventDefault();
    setIdx(to);
    tabs.current[to]?.focus();
  };

  return (
    <section aria-label="Experiments" className="mx-auto max-w-[1344px] px-5 sm:px-8">
      <div
        id={`panel-${e.slug}`}
        role="tabpanel"
        aria-labelledby={`tab-${e.slug}`}
        className="ink-box grid overflow-hidden bg-paper lg:min-h-[clamp(540px,calc(100svh-210px),680px)] lg:grid-cols-[minmax(340px,36%)_1fr] lg:grid-rows-[auto_1fr]"
      >
        {/* Title block. On phones the demo follows it directly so it lands in the first screen. */}
        <div className="@container px-5 pt-5 pb-5 sm:px-8 sm:pt-8 lg:col-start-1 lg:row-start-1 lg:border-r-[3px] lg:border-ink lg:pb-0" style={{ background: c.bg, color: c.on }}>
          <h1
            className="font-display text-[length:min(2.1rem,var(--fit))] leading-[1] font-extrabold hyphens-auto sm:text-[length:min(var(--text-display),var(--fit))]"
            style={fitTitle(e.title)}
          >
            <span className="sr-only">Experiment </span>
            <span className="mr-[0.22em] tabular-nums font-light">{pad(e.number)}</span>
            {e.title}
          </h1>
          {e.headline && <p className="mt-4"><Headline text={e.headline} note={e.headlineNote} /></p>}
          <p className="mt-4 hidden max-w-[36ch] text-lede sm:block">{e.wip && <><WipTag onColor />{" "}</>}{e.summary}</p>
        </div>

        <div className="flex min-h-[420px] flex-col border-t-[3px] border-ink [&_.plot]:min-h-[250px] sm:[&_.plot]:min-h-[320px] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:min-h-0 lg:border-t-0">
          {e.demo ? (
            <DemoMount key={e.slug} id={e.demo} compact />
          ) : (
            <div className="grid flex-1 place-items-center p-8 text-center" style={{ background: c.tint }}>
              <p className="max-w-[30ch] text-lede">This experiment is a write-up with charts and tables. <Link href={`/experiments/${e.slug}`} className="font-bold">Open it</Link> to read the results.</p>
            </div>
          )}
        </div>

        <div className="flex flex-col border-t-[3px] border-ink px-5 pt-5 pb-6 sm:px-8 sm:pb-8 lg:col-start-1 lg:row-start-2 lg:justify-end lg:border-t-0 lg:border-r-[3px]" style={{ background: c.bg, color: c.on }}>
          <p className="max-w-[36ch] text-lede sm:hidden">{e.wip && <><WipTag onColor />{" "}</>}{e.summary}</p>
          {e.needs.length > 0 && (
            <div className="mt-5 border-t-[2.5px] border-dashed border-current pt-4 sm:mt-0">
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-bold">You&rsquo;ll need {e.sample && <SampleTag onColor />}</p>
              <ul className="mt-1 flex flex-wrap gap-x-2 text-[0.98rem]">
                {e.needs.map((n, i) => (
                  <li key={n}>{n}{i < e.needs.length - 1 && <span aria-hidden="true" className="ml-2">·</span>}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="mt-5 flex flex-wrap gap-2">
            <Link
              href={`/experiments/${e.slug}`}
              className="inline-flex h-11 w-fit items-center gap-2 rounded-full border-[2.5px] border-ink bg-paper px-5 font-bold text-ink no-underline transition-colors hover:bg-board"
            >
              Read how it works <Icon name="arrowRight" size={18} />
            </Link>
            {e.github && <GitHubLink href={e.github} title={e.title} />}
          </div>
        </div>
      </div>

      <div role="tablist" aria-label="Choose an experiment" className="mt-3 grid grid-cols-2 gap-2 sm:-mt-[3px] sm:flex sm:gap-3 sm:overflow-x-auto sm:pb-2">
        {experiments.map((x, i) => {
          const on = i === idx;
          const xc = kitColors[x.color];
          return (
            <button
              key={x.slug}
              ref={(el) => { tabs.current[i] = el; }}
              id={`tab-${x.slug}`}
              role="tab"
              type="button"
              aria-selected={on}
              aria-controls={`panel-${x.slug}`}
              tabIndex={on ? 0 : -1}
              onClick={() => setIdx(i)}
              onKeyDown={(ev) => onKey(ev, i)}
              style={{ background: xc.bg, color: xc.on, "--tab-bg": xc.bg, "--tab-min": tabMin(x.title) } as React.CSSProperties}
              data-edge={[i === 0 && "start", i === experiments.length - 1 && "end"].filter(Boolean).join(" ") || undefined}
              className={[
                "flex items-start gap-2.5 rounded-[var(--radius-kit)] border-[3px] border-ink px-3 py-3 text-left transition-[padding,margin] duration-200 ease-[var(--ease-out-expo)] sm:min-w-[var(--tab-min)] sm:flex-1 sm:px-4",
                // On phones a title with a very long word takes the whole row of the two-column grid.
                longestWord(x.title) >= 12 ? "col-span-2 sm:col-span-1" : "",
                on
                  ? "folder-tab outline-[3px] outline-offset-2 outline-ink sm:rounded-t-none sm:border-t-0 sm:pt-4 sm:pb-5 sm:outline-0"
                  : "sm:mt-3 sm:hover:mt-2",
              ].join(" ")}
            >
              <span className="num pt-0.5 text-[0.85rem] font-bold">{pad(x.number)}</span>
              <span className="min-w-0 font-display text-[0.98rem] leading-tight font-bold hyphens-auto [overflow-wrap:anywhere] sm:text-[1.05rem]">{x.title}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
