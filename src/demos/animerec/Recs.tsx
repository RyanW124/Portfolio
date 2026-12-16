"use client";
/**
 * The "For you" views: a grid of recommendation cards that slide into their new places when
 * the list changes (with a rank-change tag for a couple of seconds), and the side-by-side
 * comparison of the two retrieval models.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AnimeRec, Entry, ModelName, Rec } from "@/lib/animerec/engine";
import { Cover, MODEL_NAME, becauseText, fmtScore, metaLine } from "./shared";

const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)";

/**
 * FLIP animation for keyed children: each item slides from where it was to where it is now,
 * and new items fade up, staggered by position. Positions are offsets inside the grid, so
 * scrolling does not disturb them; a resize re-measures without animating.
 */
function useFlip(keys: number[], reduced: boolean) {
  const els = useRef(new Map<number, HTMLElement>());
  const prev = useRef(new Map<number, { x: number; y: number }>());
  const measure = () => {
    const m = new Map<number, { x: number; y: number }>();
    els.current.forEach((el, k) => m.set(k, { x: el.offsetLeft, y: el.offsetTop }));
    return m;
  };
  const sig = keys.join(",");
  useLayoutEffect(() => {
    const now = measure();
    if (!reduced) {
      let fresh = 0;
      keys.forEach((k) => {
        const el = els.current.get(k);
        const p = now.get(k);
        if (!el || !p) return;
        const old = prev.current.get(k);
        if (old) {
          const dx = old.x - p.x;
          const dy = old.y - p.y;
          if (Math.abs(dx) + Math.abs(dy) > 1) {
            el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 320, easing: EASE_OUT });
          }
        } else {
          el.animate(
            [
              { opacity: 0, transform: "translateY(10px) scale(0.97)" },
              { opacity: 1, transform: "none" },
            ],
            { duration: 220, delay: Math.min(fresh++ * 25, 250), easing: EASE_OUT, fill: "backwards" },
          );
        }
      });
    }
    prev.current = now;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, reduced]);
  // Re-measure on resize, so the next change starts from the right place.
  const container = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      prev.current = measure();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const itemRef = (k: number) => (el: HTMLElement | null) => {
    if (el) els.current.set(k, el);
    else els.current.delete(k);
  };
  return { itemRef, container };
}

/**
 * True when EASE found no evidence in the list (no completed, watching or on-hold show with
 * EASE weights): the engine then returns the most-listed shows with score 0 and no "because".
 */
export const isFallback = (recs: Rec[]) => recs.length > 0 && recs.every((r) => r.because === null && r.score === 0);

export function FallbackNote({ className = "" }: { className?: string }) {
  return (
    <p className={`rounded-[var(--radius-kit)] bg-sun-tint px-3 py-2 text-[0.84rem] leading-snug ${className}`}>
      None of your completed or watching shows has EASE neighbours, so these are simply the most-listed shows.
    </p>
  );
}

/** How far each show moved since the previous list: +n = up n places, "new" = just entered. */
type Delta = number | "new";
const DELTA_MS = 2200;

/**
 * Rank changes caused by a list edit (not by switching the model or the number of picks),
 * kept for about two seconds so the reader can see what their edit did.
 */
function useRankDeltas(recs: Rec[], list: Entry[], model: ModelName) {
  const prev = useRef<{ list: Entry[]; model: ModelName; ranks: Map<number, number> } | null>(null);
  const [deltas, setDeltas] = useState<Map<number, Delta> | null>(null);
  useEffect(() => {
    const ranks = new Map(recs.map((r, k) => [r.i, k]));
    const p = prev.current;
    prev.current = { list, model, ranks };
    if (!p || p.list === list || p.model !== model) return;
    const d = new Map<number, Delta>();
    recs.forEach((r, k) => {
      const old = p.ranks.get(r.i);
      if (old === undefined) d.set(r.i, "new");
      else if (old !== k) d.set(r.i, old - k);
    });
    setDeltas(d.size ? d : null);
    if (!d.size) return;
    const t = window.setTimeout(() => setDeltas(null), DELTA_MS);
    return () => window.clearTimeout(t);
  }, [recs, list, model]);
  return deltas;
}

function DeltaTag({ d, reduced }: { d: Delta; reduced: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (reduced) return;
    ref.current?.animate(
      [
        { opacity: 0, transform: "translateY(4px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 200, easing: EASE_OUT },
    );
  }, [reduced]);
  const [text, cls] =
    d === "new"
      ? ["new", "bg-sun text-ink"]
      : d > 0
        ? [`\u25B2${d}`, "bg-paper text-[#167a52]"]
        : [`\u25BC${-d}`, "bg-paper text-[#c2321f]"];
  return (
    <span
      ref={ref}
      aria-hidden="true"
      className={`num absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-full border-[2px] border-ink px-1 text-[0.68rem] leading-[1.25] font-bold whitespace-nowrap ${cls}`}
    >
      {text}
    </span>
  );
}

function MatchBar({ value, label }: { value: number; label: string }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-1.5" title={label}>
      <span aria-hidden="true" className="relative h-2 min-w-[40px] flex-1 overflow-hidden rounded-full border-[1.5px] border-ink bg-paper">
        <span className="absolute inset-y-0 left-0 bg-mint transition-[width] duration-200" style={{ width: `${Math.max(4, Math.min(100, value * 100))}%` }} />
      </span>
    </span>
  );
}

export function RecGrid({
  rec,
  recs,
  list,
  model,
  reduced,
  onOpen,
  other,
}: {
  rec: AnimeRec;
  recs: Rec[];
  list: Entry[];
  model: ModelName;
  reduced: boolean;
  onOpen: (i: number) => void;
  /** Ranks of the same shows in the other model's list, to mark agreement. */
  other: Map<number, number>;
}) {
  const { itemRef, container } = useFlip(
    recs.map((r) => r.i),
    reduced,
  );
  const deltas = useRankDeltas(recs, list, model);
  const fallback = isFallback(recs);
  const top = recs[0]?.score ?? 1;
  const bottom = recs[recs.length - 1]?.score ?? 0;
  const otherName = MODEL_NAME[model === "ease" ? "two_tower" : "ease"];
  return (
    <>
    {fallback && <FallbackNote className="mx-3 mt-3 sm:mx-4 sm:mt-4" />}
    <ol
      ref={(el) => {
        container.current = el;
      }}
      aria-label={`${MODEL_NAME[model]} recommendations, best first`}
      className="relative m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3 p-3 sm:p-4 [&>li]:mt-0"
    >
      {recs.map((r, k) => {
        const s = rec.shows[r.i];
        const why = becauseText(rec, list, r.because);
        // Match: the score placed between the 12th-or-so pick (40%) and the first (100%).
        const rel = top === bottom ? 1 : 0.4 + (0.6 * (r.score - bottom)) / (top - bottom);
        const agree = other.get(r.i);
        const delta = deltas?.get(r.i);
        return (
          <li key={r.i} ref={itemRef(r.i)} className="min-w-0">
            <button
              type="button"
              onClick={() => onOpen(r.i)}
              aria-label={`${k + 1}. ${s.name}, ${metaLine(s)}. ${why ? `${why.lead} ${why.name}. ` : ""}${agree !== undefined ? `Also number ${agree + 1} for ${otherName}. ` : ""}Show details`}
              className="group flex h-full w-full gap-3 rounded-[var(--radius-kit)] border-[2.5px] border-ink bg-paper p-2.5 text-left transition-colors hover:bg-sun-tint"
            >
              <span className="relative shrink-0">
                <Cover show={s} rec={rec} className="h-[96px] w-[68px] rounded-[4px]" />
                <span
                  aria-hidden="true"
                  className="num absolute -top-2 -left-2 grid size-7 place-items-center rounded-full border-[2.5px] border-ink bg-sun text-[0.8rem] font-bold"
                >
                  {k + 1}
                </span>
                {delta !== undefined && <DeltaTag d={delta} reduced={reduced} />}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="line-clamp-2 text-[0.93rem] leading-tight font-bold group-hover:underline">{s.name}</span>
                <span className="text-[0.76rem] leading-tight text-ink-soft">
                  {metaLine(s)}
                  {s.score > 0 && (
                    <>
                      {" · "}
                      <span className="num font-medium text-ink">★{fmtScore(s.score)}</span>
                    </>
                  )}
                </span>
                {(s.genres.length > 0 || agree !== undefined) && (
                  <span className="flex flex-wrap gap-1">
                    {s.genres.slice(0, 3).map((g) => (
                      <span key={g} className="rounded-full border-[1.5px] border-ink-faint px-1.5 text-[0.68rem] leading-[1.35] font-bold whitespace-nowrap">
                        {g}
                      </span>
                    ))}
                    {agree !== undefined && (
                      <span
                        title={`Also number ${agree + 1} for ${otherName}`}
                        className="num rounded-full border-[1.5px] border-dashed border-ink-soft px-1.5 text-[0.68rem] leading-[1.35] whitespace-nowrap text-ink-soft"
                      >
                        {otherName} #{agree + 1}
                      </span>
                    )}
                  </span>
                )}
                {!fallback && (
                  <span className="mt-auto flex items-center gap-2 text-[0.72rem]">
                    <span className="font-bold text-ink-soft">match</span>
                    <MatchBar value={rel} label={`Model score ${r.score.toFixed(3)}`} />
                    <span className="num text-ink-soft">{r.score.toFixed(2)}</span>
                  </span>
                )}
                {why && (
                  <span title={`${why.lead} ${why.name}`} className="line-clamp-2 text-[0.74rem] leading-tight text-ink-soft">
                    {why.lead} <span className="font-bold text-ink">{why.name}</span>
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
    </>
  );
}

/** The two models' top lists side by side; shows both picked are filled mint and cross-referenced. */
export function CompareView({
  rec,
  tt,
  ease,
  onOpen,
}: {
  rec: AnimeRec;
  tt: Rec[];
  ease: Rec[];
  onOpen: (i: number) => void;
}) {
  const rankTT = new Map(tt.map((r, k) => [r.i, k]));
  const rankE = new Map(ease.map((r, k) => [r.i, k]));
  const both = tt.filter((r) => rankE.has(r.i)).length;
  const fallback = isFallback(ease);
  const col = (name: ModelName, recs: Rec[], other: Map<number, number>, note: string) => (
    <section className="min-w-0" aria-label={`${MODEL_NAME[name]} picks`}>
      <div className="mb-2 flex items-baseline justify-between gap-2 border-b-[3px] border-ink pb-1.5">
        <h4 className="font-display text-[1.05rem] font-bold">{MODEL_NAME[name]}</h4>
        <span className="text-[0.76rem] text-ink-soft">{note}</span>
      </div>
      <ol className="m-0 list-none [&>li]:mt-0 p-0 flex flex-col gap-1.5">
        {recs.map((r, k) => {
          const s = rec.shows[r.i];
          const o = other.get(r.i);
          const shared = o !== undefined;
          return (
            <li key={r.i}>
              <button
                type="button"
                onClick={() => onOpen(r.i)}
                className={[
                  "flex w-full items-center gap-2.5 rounded-[var(--radius-kit)] border-[2px] px-2 py-1.5 text-left transition-colors",
                  shared ? "border-ink bg-mint-tint hover:bg-sun-tint" : "border-ink-faint bg-paper hover:bg-sun-tint",
                ].join(" ")}
              >
                <span className="num w-6 shrink-0 text-right text-[0.85rem] font-bold">{k + 1}</span>
                <Cover show={s} rec={rec} className="h-[42px] w-[30px] shrink-0 rounded-[4px] text-[0.65rem]" />
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="line-clamp-1 text-[0.86rem] font-bold">{s.name}</span>
                  <span className="block text-[0.72rem] text-ink-soft">{metaLine(s)}</span>
                </span>
                {shared ? (
                  <span className="num shrink-0 rounded-full border-[2px] border-ink bg-mint px-1.5 text-[0.7rem] font-bold whitespace-nowrap">
                    both · #{o + 1}
                  </span>
                ) : (
                  <span className="sr-only">only {MODEL_NAME[name]}</span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
  return (
    <div className="p-3 sm:p-4">
      <p className="mb-3 text-[0.86rem] text-ink-soft">
        <span className="num font-bold text-ink">{both}</span> of {tt.length} picks are shared. Filled rows are picked by both; the tag gives
        the other model&rsquo;s rank.
      </p>
      {fallback && <FallbackNote className="mb-3" />}
      <div className="grid gap-4 sm:grid-cols-2">
        {col("two_tower", tt, rankE, "user tower · 128-d")}
        {col("ease", ease, rankTT, fallback ? "most-listed (no evidence)" : "item-to-item · 50 neighbours")}
      </div>
    </div>
  );
}
