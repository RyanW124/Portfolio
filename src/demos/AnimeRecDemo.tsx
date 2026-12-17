"use client";
/**
 * The anime recommender, live: build a list (or start from a taste profile) and the trained
 * two-tower user tower, or EASE's item-to-item neighbours, ranks 6,000 shows in your browser.
 * "For you" shows the picks as cards; "Taste map" places them on a t-SNE map of the item
 * vectors. This is the retrieval stage only: no ranker and no re-rank rules.
 */
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Entry, ModelName, Rec } from "@/lib/animerec/engine";
import { DemoFrame } from "@/components/demo/DemoFrame";
import { KitButton, Readout, Segmented, StatePill } from "@/components/demo/controls";
import { useReducedMotion } from "@/components/demo/hooks";
import type { DemoProps } from "./registry";
import { reportDemoFailure, reportDemoRun } from "@/lib/track";
import { Cover, MODEL_NAME, ViewTabs, useAnimeRec } from "./animerec/shared";
import { ListPanel, PresetChips, activePreset, type AddNote } from "./animerec/ListPanel";
import { CompareView, RecGrid, isFallback } from "./animerec/Recs";
import { TasteMap } from "./animerec/TasteMap";
import { ShowDetails } from "./animerec/ShowDetails";

type Mode = ModelName | "compare";
type View = "foryou" | "map";
const VIEWS: { value: View; label: string }[] = [
  { value: "foryou", label: "For you" },
  { value: "map", label: "Taste map" },
];
const TITLE = "A two-tower recommender running in your browser: build a list, get recommendations";
/** The list the demo starts from: its picks (Code Geass, FMA:B, Steins;Gate 0...) show the model best. */
const DEFAULT_PRESET = "Mind games";

/** Below Tailwind's sm breakpoint the details panel covers the whole plot. */
function useNarrow(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia("(max-width: 639px)");
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia("(max-width: 639px)").matches,
    () => false,
  );
}

/** Grey cards while the model downloads. In compact mode, bare <li>s for the parent <ol>. */
function Skeleton({ n, compact }: { n: number; compact?: boolean }) {
  const items = Array.from({ length: n }, (_, k) => (
    <li
      key={k}
      aria-hidden="true"
      className={[
        "animate-pulse rounded-[var(--radius-kit)] border-[2.5px] border-ink-faint bg-board",
        compact ? "aspect-[5/7] lg:aspect-auto" : "h-[122px]",
      ].join(" ")}
    />
  ));
  if (compact) return <>{items}</>;
  return (
    <ul aria-hidden="true" className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3 p-3 sm:p-4 [&>li]:mt-0">
      {items}
    </ul>
  );
}

function LoadError({ error, retry }: { error: string; retry: () => void }) {
  return (
    <div role="alert" className="grid h-full place-items-center bg-tomato-tint p-6 text-center">
      <div className="max-w-[44ch]">
        <p className="font-display text-[1.15rem] font-bold">The model did not load</p>
        <p className="mt-1 text-[0.9rem] text-ink-soft">{error}</p>
        <div className="mt-3 flex justify-center">
          <KitButton icon="reset" onClick={retry}>
            Try again
          </KitButton>
        </div>
      </div>
    </div>
  );
}

const overlapOf = (a: Rec[], b: Rec[]) => {
  const s = new Set(b.map((r) => r.i));
  return a.filter((r) => s.has(r.i)).length;
};

export default function AnimeRecDemo({ compact }: DemoProps) {
  const { status: load, rec, error, retry } = useAnimeRec();
  const reduced = useReducedMotion();
  const narrow = useNarrow();
  const uid = useId();
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [mode, setMode] = useState<Mode>("two_tower");
  const [k, setK] = useState(12);
  const [view, setView] = useState<View>("foryou");
  const [open, setOpen] = useState<number | null>(null);
  const [status, setStatus] = useState("Loading the recommender, about 3 MB.");
  // The show just added from the search box, for the "top pick is now" note on narrow screens.
  const [added, setAdded] = useState<number | null>(null);
  const lastAction = useRef("");
  const opener = useRef<HTMLElement | null>(null);
  const tabIds = (v: View) => ({ tab: `${uid}-tab-${v}`, panel: `${uid}-panel-${v}` });

  // Until the reader edits anything, the list is the default taste profile.
  const list = useMemo(
    () => entries ?? (rec?.presets.find((p) => p.name === DEFAULT_PRESET) ?? rec?.presets[0])?.entries ?? [],
    [entries, rec],
  );
  const kk = compact ? 6 : k;

  const out = useMemo(() => {
    if (!rec) return null;
    const t0 = performance.now();
    const tt = rec.recommend(list, "two_tower", kk);
    const t1 = performance.now();
    const ease = compact ? [] : rec.recommend(list, "ease", kk);
    const t2 = performance.now();
    return { tt, ease, ttMs: t1 - t0, easeMs: t2 - t1 };
  }, [rec, list, kk, compact]);

  const model: ModelName = mode === "ease" ? "ease" : "two_tower";
  const picks = out ? (model === "ease" ? out.ease : out.tt) : [];
  const other = out ? (model === "ease" ? out.tt : out.ease) : [];
  const otherRank = useMemo(() => new Map(other.map((r, j) => [r.i, j])), [other]);
  const overlap = out ? overlapOf(out.tt, out.ease) : 0;
  const ms = out ? (mode === "ease" ? out.easeMs : mode === "two_tower" ? out.ttMs : out.ttMs + out.easeMs) : 0;
  const preset = rec ? activePreset(rec, list) : null;

  // Announce each new set of picks once the model is ready.
  useEffect(() => {
    if (load === "error") {
      setStatus("The recommender failed to load.");
      reportDemoFailure("animerec", "load", error ?? undefined);
      return;
    }
    if (!rec || !out) return;
    const top = picks[0] ? rec.shows[picks[0].i].name : null;
    const easeFallback = !compact && isFallback(out.ease);
    const noEase = "None of your completed or watching shows has EASE neighbours, so EASE shows the most-listed shows.";
    const what =
      mode === "compare"
        ? `Comparing the two models: ${overlap} of ${kk} picks shared.${easeFallback ? ` ${noEase}` : ""}`
        : model === "ease" && easeFallback
          ? `${noEase} Top: ${top}.`
          : top
            ? `${MODEL_NAME[model]} suggests ${picks.length} shows. Top pick: ${top}.`
            : "No picks: your list is empty.";
    setStatus(`${lastAction.current} ${what}`.trim());
    lastAction.current = "";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [out, mode, load]);

  /** Announces a message when nothing else changes (the list effect would never run). */
  const say = (msg: string) => setStatus(msg);
  const setList = (next: Entry[], why: string, addedShow?: number) => {
    if (next === list) {
      say(why);
      return;
    }
    reportDemoRun("animerec");
    lastAction.current = why;
    setAdded(addedShow ?? null);
    setEntries(next);
  };
  const pickPreset = (name: string, e: Entry[]) => setList(e, `Loaded the ${name} taste profile.`);
  const openShow = (i: number) => {
    if (open === null) opener.current = document.activeElement as HTMLElement | null;
    setOpen(i);
  };
  const closeShow = () => {
    setOpen(null);
    const el = opener.current;
    opener.current = null;
    requestAnimationFrame(() => (el && el.isConnected ? el : document.getElementById(tabIds(view).panel))?.focus());
  };
  const addShow = (i: number) => {
    if (!rec || list.some((e) => e.i === i)) return;
    setList([{ i, status: "completed", score: 8 }, ...list], `Added ${rec.shows[i].name} as completed, scored 8.`, i);
  };
  const removeShow = (i: number) => {
    if (!rec) return;
    setList(
      list.filter((e) => e.i !== i),
      `Removed ${rec.shows[i].name}.`,
    );
  };

  const pill =
    load === "ready" ? { word: "Live", tone: "good" as const } : load === "error" ? { word: "Failed", tone: "bad" as const } : { word: "Loading 3 MB", tone: "busy" as const };

  // ------------------------------------------------------------ home card
  if (compact) {
    const name = preset ?? "your list";
    return (
      <DemoFrame
        compact
        title={TITLE}
        status={status}
        plot={
          load === "error" ? (
            <LoadError error={error ?? ""} retry={retry} />
          ) : (
            <div className="flex flex-col gap-2 p-3 sm:p-4 lg:absolute lg:inset-0">
              <p className="text-[0.86rem] leading-tight text-ink-soft">
                <span className="font-bold text-ink">Two-tower picks</span> for a fan of <span className="font-bold text-ink">{name}</span>, from
                6,000 shows
                {out && (
                  <>
                    {" "}
                    in <span className="num text-ink">{out.ttMs.toFixed(1)} ms</span>
                  </>
                )}
              </p>
              <ol
                aria-label="Top six recommendations"
                aria-busy={!out}
                className="m-0 list-none [&>li]:mt-0 p-0 grid min-h-0 flex-1 grid-cols-3 gap-2 sm:gap-3 lg:grid-rows-2"
              >
                {!rec || !out ? (
                  <Skeleton n={6} compact />
                ) : (
                  out.tt.slice(0, 6).map((r, j) => {
                    const s = rec.shows[r.i];
                    return (
                      <li key={r.i} className="relative flex min-h-0 flex-col overflow-hidden rounded-[var(--radius-kit)] border-[2.5px] border-ink bg-paper">
                        <Cover show={s} rec={rec} frame={false} alt={s.name} className="aspect-[5/7] w-full lg:aspect-auto lg:min-h-0 lg:flex-1" />
                        <span
                          className="block shrink-0 border-t-[2.5px] border-ink px-1.5 py-0.5 text-[0.7rem] leading-[1.15] font-bold sm:text-[0.76rem]"
                          aria-hidden="true"
                          title={s.name}
                        >
                          <span className="line-clamp-2 min-h-[2.3em]">{s.name}</span>
                        </span>
                        <span
                          aria-hidden="true"
                          className="num absolute top-1.5 left-1.5 grid size-6 place-items-center rounded-full border-[2px] border-ink bg-sun text-[0.74rem] font-bold"
                        >
                          {j + 1}
                        </span>
                      </li>
                    );
                  })
                )}
              </ol>
            </div>
          )
        }
        controls={
          <>
            {rec ? <PresetChips rec={rec} list={list} onPick={pickPreset} label="Taste profile" showLabel={false} /> : <span className="text-[0.88rem] text-ink-soft">Downloading the model…</span>}
            {load !== "ready" && (
              <div className="ml-auto">
                <StatePill state={pill.word} tone={pill.tone} />
              </div>
            )}
          </>
        }
      />
    );
  }

  // ------------------------------------------------------------ full demo
  const summary =
    load === "error"
      ? "The model did not load"
      : load !== "ready"
        ? "Downloading the item vectors, user tower and EASE neighbours…"
        : list.length === 0
          ? "Add a show to get picks"
          : view === "map"
            ? `Each dot is a show, placed by a t-SNE of the two-tower item vectors: nearby dots are shows the model treats as alike.${mode === "compare" ? " Numbers are the two-tower picks." : ""}`
            : mode === "compare"
              ? `Both models, top ${kk}, for your list of ${list.length}`
              : `${MODEL_NAME[model]} · top ${kk} of 6,000 shows · your list of ${list.length}`;

  // On narrow screens the list editor sits below the controls: a pill at the top jumps to it,
  // and after an add a note under the search says what the add did.
  const searchId = `${uid}-search`;
  const plotId = `${uid}-plot`;
  const scrollBehavior: ScrollBehavior = reduced ? "auto" : "smooth";
  const editList = () => {
    const el = document.getElementById(searchId);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: scrollBehavior });
    el.focus({ preventScroll: true });
  };
  const addNote: AddNote | null =
    rec && added !== null && list.some((e) => e.i === added) && picks[0]
      ? {
          text: `Added ${rec.shows[added].name}. Top pick is now ${rec.shows[picks[0].i].name}.`,
          onShow: () => document.getElementById(plotId)?.scrollIntoView({ block: "start", behavior: scrollBehavior }),
        }
      : null;
  // While the details panel is open it covers the plot: on phones all of it (so the content
  // under it is made inert), from sm up a 380px column (so the content reflows beside it).
  const covered = open !== null && narrow;

  let body: React.ReactNode;
  if (load === "error") body = <LoadError error={error ?? ""} retry={retry} />;
  else if (!rec || !out) body = <Skeleton n={9} />;
  else if (list.length === 0)
    body = (
      <div className="grid h-full place-items-center p-6 text-center">
        <div className="max-w-[42ch]">
          <p className="font-display text-[1.2rem] font-bold">Your list is empty</p>
          <p className="mt-1 mb-3 text-[0.92rem] text-ink-soft">Add shows you have seen with the search box, or start from a taste profile:</p>
          <div className="flex justify-center">
            <PresetChips rec={rec} list={list} onPick={pickPreset} showLabel={false} center />
          </div>
        </div>
      </div>
    );
  else if (view === "map")
    body = <TasteMap rec={rec} list={list} recs={picks} model={model} reduced={reduced} onOpen={openShow} />;
  else if (mode === "compare") body = <CompareView rec={rec} tt={out.tt} ease={out.ease} onOpen={openShow} />;
  else body = <RecGrid rec={rec} recs={picks} list={list} model={model} reduced={reduced} onOpen={openShow} other={otherRank} />;

  const otherLabel = mode === "ease" ? "Shared with two-tower" : mode === "compare" ? "Shared picks" : "Shared with EASE";

  return (
    <div className="[&_.plot]:h-[560px]! lg:[&_.plot]:h-[620px]!">
      <DemoFrame
        title={TITLE}
        status={status}
        plot={
          <div id={plotId} className="absolute inset-0 flex scroll-mt-4 flex-col">
            <div
              inert={covered}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b-[3px] border-ink bg-board px-3 py-2 sm:px-4"
            >
              <div className="flex items-center gap-2">
                <ViewTabs label="Recommendation view" value={view} options={VIEWS} onChange={setView} ids={tabIds} />
                {rec && (
                  <button
                    type="button"
                    onClick={editList}
                    aria-label={`Edit your list: ${preset ? `the ${preset} profile, ` : ""}${list.length} ${list.length === 1 ? "show" : "shows"}`}
                    className="inline-flex h-10 items-center gap-1 rounded-full border-[2.5px] border-ink bg-paper px-3 text-[0.84rem] font-bold whitespace-nowrap transition-colors hover:bg-sun-tint lg:hidden"
                  >
                    Your list <span className="num font-medium text-ink-soft">({list.length})</span> · Edit
                  </button>
                )}
              </div>
              <p className="text-[0.82rem] text-ink-soft">{summary}</p>
            </div>
            {VIEWS.map((v) => (
              <div
                key={v.value}
                id={tabIds(v.value).panel}
                role="tabpanel"
                aria-labelledby={tabIds(v.value).tab}
                hidden={view !== v.value}
                inert={covered}
                tabIndex={-1}
                className={[
                  "relative min-h-0 flex-1 outline-none",
                  // Only desktops contain overscroll; on a phone a swipe at the end of the
                  // grid hands off to the page.
                  v.value === "foryou" ? "overflow-y-auto lg:overscroll-contain" : "overflow-hidden",
                  open !== null ? "sm:pr-[380px]" : "",
                ].join(" ")}
              >
                {view === v.value && body}
                {/* fade at the bottom edge: more picks below */}
                {view === v.value && v.value === "foryou" && <div aria-hidden="true" className="pointer-events-none sticky bottom-0 h-6" style={{ background: "linear-gradient(to top, var(--color-paper), transparent)" }} />}
              </div>
            ))}
            {rec && open !== null && (
              <ShowDetails
                key="details"
                rec={rec}
                i={open}
                list={list}
                picks={picks}
                modelName={MODEL_NAME[model]}
                reduced={reduced}
                onClose={closeShow}
                onOpen={openShow}
                onAdd={addShow}
                onRemove={removeShow}
              />
            )}
          </div>
        }
        side={
          rec ? (
            <ListPanel
              rec={rec}
              list={list}
              setList={setList}
              say={say}
              onPreset={pickPreset}
              onOpen={openShow}
              searchId={searchId}
              addNote={addNote}
            />
          ) : (
            <div className="flex flex-col gap-3" aria-hidden={load !== "error"}>
              <p className="font-display text-[1.15rem] font-bold">Your list</p>
              <p className="text-[0.86rem] text-ink-soft">{load === "error" ? "Unavailable until the model loads." : "Loading the catalogue of 6,000 shows…"}</p>
            </div>
          )
        }
        controls={
          <>
            {rec && (
              <>
                <Segmented
                  label="Model"
                  value={mode}
                  onChange={(v) => {
                    lastAction.current = v === "compare" ? "" : `Switched to ${MODEL_NAME[v]}.`;
                    setMode(v);
                  }}
                  options={[
                    { value: "two_tower", label: "Two-tower" },
                    { value: "ease", label: "EASE" },
                    { value: "compare", label: "Compare" },
                  ]}
                />
                <Segmented
                  label="How many picks"
                  value={String(k) as "12" | "24"}
                  onChange={(v) => {
                    lastAction.current = `Showing the top ${v}.`;
                    setK(Number(v));
                  }}
                  options={[
                    { value: "12", label: "Top 12" },
                    { value: "24", label: "Top 24" },
                  ]}
                />
              </>
            )}
            <div className="ml-auto flex flex-wrap items-center gap-x-5 gap-y-2">
              <Readout label="On your list" value={rec ? String(list.length).padStart(2, " ") : "–"} />
              <Readout label="Compute" value={out ? `${ms.toFixed(1).padStart(4, " ")} ms` : "–"} />
              <Readout label={otherLabel} value={out ? `${String(overlap).padStart(2, " ")}/${kk}` : "–"} />
              <StatePill state={pill.word} tone={pill.tone} />
            </div>
          </>
        }
      />
    </div>
  );
}
