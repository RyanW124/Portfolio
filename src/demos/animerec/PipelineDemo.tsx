"use client";
/**
 * The full recommendation pipeline as a clickable funnel (the catalogue as input, then
 * candidate sources, ranker and re-rank as stages 1 to 3, as in the write-up), with the offline
 * results of every model on the test users and on cold-start shows below it. Results come from
 * results.json (2 KB, fetched on its own, so this demo never downloads the model).
 */
import { useEffect, useId, useRef, useState } from "react";
import { loadResults, type Results } from "@/lib/animerec/engine";
import { KitButton, Segmented } from "@/components/demo/controls";

type StageId = "catalogue" | "candidates" | "ranker" | "rerank";
type Stage = { id: StageId; title: string; count: string; n: number; unit: string; blurb: string };

/** The catalogue is the unnumbered input; the three stages after it are numbered 1 to 3. */
const STAGES: Stage[] = [
  { id: "catalogue", title: "Catalogue", count: "24,678", n: 24678, unit: "shows", blurb: "Everything a user could be shown" },
  { id: "candidates", title: "Candidates", count: "~1,000", n: 1000, unit: "per user", blurb: "Five cheap sources, merged" },
  { id: "ranker", title: "Ranker", count: "~1,000", n: 1000, unit: "ranked", blurb: "LightGBM LambdaRank, 54 features" },
  { id: "rerank", title: "Re-rank", count: "20", n: 20, unit: "shows", blurb: "Rules make it a list worth reading" },
];

const SOURCES: { name: string; key: string; line: string; browser?: boolean }[] = [
  { name: "EASE", key: "ease", line: "Closed-form item-to-item weights (λ = 500) over 13,159 shows.", browser: true },
  { name: "Two-tower", key: "two_tower", line: "User tower over the list, item tower over ID, genres, studios and synopsis.", browser: true },
  { name: "Content", key: "content", line: "MiniLM synopsis embeddings plus genres and studios.", browser: false },
  { name: "Seasonal popular", key: "seasonal_popular", line: "What was popular in the seasons just before the cutoff." },
  { name: "Franchise next", key: "franchise_next", line: "The next entry in a franchise the user has started." },
];

const RULES = [
  ["On-list removal", "Shows already on the list go; plan-to-watch shows move to a separate shelf."],
  ["Filters", "No NSFW, nothing unaired, no recaps, and no specials under 60 minutes in total."],
  ["Sequel gate", "A sequel whose prequel is unfinished becomes the franchise's next entry for this user."],
  ["One per franchise", "At most one show per franchise; crossover specials no longer fuse separate franchises."],
  ["MMR", "Trades a little score for variety, so the top is not ten shows of one kind."],
] as const;

type Split = "warm" | "cold";
type Metric = "recall@20" | "recall@100" | "recall@300" | "ndcg@20";
const METRICS: { value: Metric; label: string }[] = [
  { value: "recall@20", label: "Recall@20" },
  { value: "recall@100", label: "Recall@100" },
  { value: "recall@300", label: "Recall@300" },
  { value: "ndcg@20", label: "NDCG@20" },
];
const MODELS: { key: string; name: string; browser?: boolean; ranked?: boolean }[] = [
  { key: "ranked", name: "Sources + ranker", ranked: true },
  { key: "two_tower", name: "Two-tower", browser: true },
  { key: "ease", name: "EASE", browser: true },
  { key: "itemknn", name: "Item-kNN" },
  { key: "seasonal_popular", name: "Seasonal popular" },
  { key: "most_popular", name: "Most popular" },
  { key: "content", name: "Content" },
  { key: "franchise_next", name: "Franchise next" },
];

/**
 * Shown when results.json cannot be fetched, so the chart still renders. Same numbers as the
 * write-up's tables (two values that end in a 5 carry a fifth decimal so they round the same).
 */
const FALLBACK: Results = {
  warm: {
    most_popular: { "recall@20": 0.1216, "ndcg@20": 0.0898, "recall@100": 0.2375, "recall@300": 0.4125, n_users: 4947 },
    seasonal_popular: { "recall@20": 0.13448, "ndcg@20": 0.1014, "recall@100": 0.2159, "recall@300": 0.2802, n_users: 4947 },
    itemknn: { "recall@20": 0.1455, "ndcg@20": 0.1077, "recall@100": 0.3228, "recall@300": 0.5191, n_users: 4947 },
    ease: { "recall@20": 0.2101, "ndcg@20": 0.1576, "recall@100": 0.3944, "recall@300": 0.5794, n_users: 4947 },
    two_tower: { "recall@20": 0.1995, "ndcg@20": 0.151, "recall@100": 0.3957, "recall@300": 0.5975, n_users: 4947 },
    content: { "recall@20": 0.0286, "ndcg@20": 0.0196, "recall@100": 0.0788, "recall@300": 0.1663, n_users: 4947 },
    franchise_next: { "recall@20": 0.0643, "ndcg@20": 0.0469, "recall@100": 0.0955, "recall@300": 0.0992, n_users: 4947 },
    ranked: { "recall@20": 0.4032, "ndcg@20": 0.3411, "recall@100": 0.6202, "recall@300": 0.7686, n_users: 4947 },
  },
  cold: {
    most_popular: { "recall@20": 0, "ndcg@20": 0, "recall@100": 0, "recall@300": 0, n_users: 3457 },
    seasonal_popular: { "recall@20": 0, "ndcg@20": 0, "recall@100": 0, "recall@300": 0, n_users: 3457 },
    ease: { "recall@20": 0, "ndcg@20": 0, "recall@100": 0, "recall@300": 0, n_users: 3457 },
    two_tower: { "recall@20": 0.2061, "ndcg@20": 0.11953, "recall@100": 0.4167, "recall@300": 0.8801, n_users: 3457 },
    content: { "recall@20": 0.1626, "ndcg@20": 0.08, "recall@100": 0.4507, "recall@300": 0.8547, n_users: 3457 },
    ranked: { "recall@20": 0.2872, "ndcg@20": 0.2826, "recall@100": 0.2931, "recall@300": 0.2931, n_users: 3457 },
  },
};

const LOG_MAX = Math.log10(24678);

function InBrowserTag() {
  return (
    <span className="inline-flex h-5 items-center rounded-full border-[1.5px] border-ink bg-cobalt-tint px-1.5 text-[0.66rem] font-bold whitespace-nowrap">
      in your browser
    </span>
  );
}

function StageDetail({ id, results }: { id: StageId; results: Results }) {
  if (id === "catalogue")
    return (
      <div className="grid gap-4 @3xl:grid-cols-[1.2fr_1fr]">
        <div className="space-y-2">
          <p>
            Every show in the MyAnimeList catalogue. The sample is <b>45.2 million list entries</b> from 300,000 users (of about 8 million), each
            with between 10 and 5,000 entries; the models train on the 30.0 million pre-cutoff rows of the train users.
          </p>
          <p className="text-ink-soft">
            Users are hashed into train (70%), ranker (20%) and test (10%), so no test user&rsquo;s list is ever used to train a model. Time is cut at{" "}
            <b className="num text-ink">2025-07-01</b>: a test user&rsquo;s input is their list before it, and the target is what they started or
            finished after it.
          </p>
        </div>
        <dl className="grid grid-cols-[auto_1fr] content-start gap-x-4 gap-y-1 text-[0.88rem]">
          <dt className="text-ink-soft">Train users</dt>
          <dd className="num">205,082</dd>
          <dt className="text-ink-soft">Ranker users</dt>
          <dd className="num">9,810</dd>
          <dt className="text-ink-soft">Test users</dt>
          <dd className="num">4,947</dd>
          <dt className="text-ink-soft">Positive</dt>
          <dd>watching or completed after the cutoff, unscored or at most 1 point below the user&rsquo;s own mean; graded 1 to 3</dd>
        </dl>
      </div>
    );
  if (id === "candidates")
    return (
      <div>
        <p className="mb-3">
          Each source proposes shows; together about <b>1,000 per user</b>. Recall@300 is the share of a test user&rsquo;s later shows that each
          source finds on its own. Only the two marked sources run in the demo above.
        </p>
        <ul className="m-0 list-none [&>li]:mt-0 p-0 grid gap-2 @2xl:grid-cols-2 @5xl:grid-cols-3">
          {SOURCES.map((s) => {
            const r = results.warm[s.key]?.["recall@300"] ?? 0;
            return (
              <li key={s.key} className="rounded-[var(--radius-kit)] border-[2px] border-ink bg-paper p-2.5">
                <p className="flex flex-wrap items-center gap-2 font-bold">
                  {s.name} {s.browser && <InBrowserTag />}
                </p>
                <p className="mt-0.5 text-[0.82rem] leading-snug text-ink-soft">{s.line}</p>
                <p className="mt-1.5 flex items-center gap-2 text-[0.76rem]">
                  <span className="font-bold text-ink-soft">recall@300</span>
                  <span aria-hidden="true" className="relative h-2 flex-1 overflow-hidden rounded-full border-[1.5px] border-ink">
                    <span className="absolute inset-y-0 left-0 bg-mint" style={{ width: `${r * 100}%` }} />
                  </span>
                  <span className="num">{r.toFixed(3)}</span>
                </p>
              </li>
            );
          })}
        </ul>
      </div>
    );
  if (id === "ranker")
    return (
      <div className="grid gap-4 @3xl:grid-cols-[1.2fr_1fr]">
        <div className="space-y-2">
          <p>
            A <b>LightGBM LambdaRank</b> model, trained on the 9,810 ranker users, orders each user&rsquo;s candidates. Label gains of 0, 1, 3 and 7
            make a loved show worth far more near the top than a weak positive.
          </p>
          <p className="text-ink-soft">
            The strongest features are a show&rsquo;s recent popularity and mean score before the cutoff, about 52% of the total gain. Every show
            statistic is computed from pre-cutoff training rows only, and unaired shows are masked, which rules out the obvious leak.
          </p>
        </div>
        <ul className="m-0 list-none [&>li]:mt-0 p-0 space-y-1.5 text-[0.88rem]">
          {[
            ["Source signals", "each source's score, rank and gap"],
            ["Show statistics", "popularity, recent popularity, mean score, completion and drop rates"],
            ["User statistics", "computed from the user's own list"],
            ["Franchise", "such as whether the user finished the prequel"],
          ].map(([a, b]) => (
            <li key={a} className="flex gap-2">
              <span aria-hidden="true" className="mt-[0.45em] size-2 shrink-0 rounded-full border border-ink bg-sun" />
              <span>
                <b>{a}</b> <span className="text-ink-soft">{b}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <div>
      <p className="mb-3">
        Plain rules turn the ranking into a list a person would want. Two of them, the franchise rule and the recap filter, were fixed after
        failures described in the write-up.
      </p>
      <ol className="m-0 list-none [&>li]:mt-0 p-0 grid gap-2 @2xl:grid-cols-2 @5xl:grid-cols-3">
        {RULES.map(([t, d], k) => (
          <li key={t} className="flex gap-2.5 rounded-[var(--radius-kit)] border-[2px] border-ink bg-paper p-2.5">
            <span aria-hidden="true" className="num grid size-6 shrink-0 place-items-center rounded-full border-[2px] border-ink bg-sun text-[0.74rem] font-bold">
              {k + 1}
            </span>
            <span className="text-[0.86rem] leading-snug">
              <b>{t}.</b> <span className="text-ink-soft">{d}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function ResultsChart({ results }: { results: Results }) {
  const [split, setSplit] = useState<Split>("warm");
  const [metric, setMetric] = useState<Metric>("recall@20");
  const data = results[split];
  const rows = MODELS.filter((m) => data[m.key]);
  const users = Object.values(data)[0]?.n_users ?? (split === "warm" ? 4947 : 3457);
  const label = METRICS.find((m) => m.value === metric)!.label;
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-y-[3px] border-ink bg-board px-4 py-3 @2xl:px-6">
        <Segmented
          label="Evaluation set"
          value={split}
          onChange={setSplit}
          options={[
            { value: "warm", label: "Test users" },
            { value: "cold", label: "Cold start" },
          ]}
        />
        {/* Narrow frames get short metric names so the pill fits on one line. */}
        <span className="hidden @lg:inline-flex">
          <Segmented label="Metric" value={metric} onChange={setMetric} options={METRICS} />
        </span>
        <span className="inline-flex @lg:hidden">
          <Segmented label="Metric" value={metric} onChange={setMetric} options={METRICS.map((m) => ({ value: m.value, label: m.label.replace("Recall", "R") }))} />
        </span>
      </div>
      <div className="px-4 py-5 @2xl:px-6">
        <p className="mb-1 font-display text-[1.08rem] font-bold">
          {label} {split === "warm" ? "on held-out test users" : "on new shows"}
        </p>
        <p className="mb-4 max-w-[78ch] text-[0.86rem] leading-snug text-ink-soft">
          {split === "warm" ? (
            <>
              <span className="num text-ink">{users.toLocaleString("en-US")}</span> test users the models never saw, scored on what they started or
              finished after <span className="num text-ink">2025-07-01</span>.
            </>
          ) : (
            <>
              All <span className="num text-ink">939</span> shows that started in the 4 seasons before the cutoff were hidden during training, and
              each model ranks only those. <span className="num text-ink">704</span> of them are among the later shows of{" "}
              <span className="num text-ink">{users.toLocaleString("en-US")}</span> test users. With only 939 shows to rank, a top 300 is a third of
              the pool, so Recall@300 is easy here.
            </>
          )}{" "}
          Higher is better.
        </p>
        {split === "cold" && metric !== "recall@20" && metric !== "ndcg@20" && data.ranked && (
          <p className="mb-4 max-w-[78ch] rounded-[var(--radius-kit)] bg-sun-tint px-3 py-2 text-[0.84rem] leading-snug">
            On new shows, sources + ranker gain almost nothing past the top 20 (recall{" "}
            <span className="num">{data.ranked["recall@20"].toFixed(3)}</span> at 20,{" "}
            <span className="num">{data.ranked[metric].toFixed(3)}</span> at {metric.split("@")[1]}). The ranker can only reorder its candidate
            set, so deep in the list the two-tower and content sources alone find more of them.
          </p>
        )}
        <div className="relative">
          {/* Grid lines on the bar track (wide frames only; narrow frames label every bar). */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-[4rem] left-[11rem] hidden @xl:block">
            {ticks.map((t) => (
              <span key={t} className="absolute inset-y-0 border-l-[1.5px] border-dashed border-ink-faint" style={{ left: `${t * 100}%` }} />
            ))}
          </div>
          <ul className="relative m-0 flex list-none flex-col gap-2.5 p-0 @xl:gap-2 [&>li]:mt-0" aria-label={`${label}, ${split === "warm" ? "test users" : "cold start"}`}>
            {rows.map((m) => {
              const v = data[m.key][metric] ?? 0;
              return (
                <li key={m.key} className="grid items-center gap-y-1 @xl:grid-cols-[11rem_1fr]">
                  <span className={`flex flex-wrap items-center gap-x-1.5 pr-2 text-[0.86rem] leading-tight ${m.ranked ? "font-extrabold" : "font-bold"}`}>
                    {m.name}
                    {m.browser && <InBrowserTag />}
                  </span>
                  <span className="relative mr-[4rem] h-7">
                    <span
                      className={[
                        "absolute inset-y-0 left-0 rounded-r-full border-ink transition-[width] duration-200 ease-out",
                        v === 0 ? "border-l-[2.5px]" : "border-[2.5px]",
                        m.ranked ? "bg-mint" : m.browser ? "bg-cobalt-tint" : "bg-paper",
                      ].join(" ")}
                      style={{ width: v === 0 ? 0 : `max(6px, ${v * 100}%)` }}
                    />
                    <span
                      className="absolute inset-y-0 flex items-center pl-2 whitespace-nowrap transition-[left] duration-200 ease-out"
                      style={{ left: `${v * 100}%` }}
                    >
                      <span className={`num bg-paper px-0.5 text-[0.9rem] ${m.ranked ? "font-bold" : ""}`}>{v.toFixed(3)}</span>
                      {v === 0 && <span className="ml-2 text-[0.76rem] text-ink-soft">cannot score unseen shows</span>}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
          <div aria-hidden="true" className="relative mt-1 mr-[4rem] ml-[11rem] hidden h-4 @xl:block">
            {ticks.map((t) => (
              <span key={t} className="num absolute -translate-x-1/2 text-[0.7rem] text-ink-soft" style={{ left: `${t * 100}%` }}>
                {t === 0 ? "0" : t.toFixed(2)}
              </span>
            ))}
          </div>
        </div>
        <ul className="list-none [&>li]:mt-0 p-0 mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[0.78rem] text-ink-soft">
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block h-3 w-5 rounded-r-full border-[2px] border-ink bg-mint" /> Sources + ranker (the evaluation does not apply the re-rank
            rules)
          </li>
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block h-3 w-5 rounded-r-full border-[2px] border-ink bg-cobalt-tint" /> Retrieval models that run in
            the demo above
          </li>
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block h-3 w-5 rounded-r-full border-[2px] border-ink bg-paper" /> Other single models
          </li>
        </ul>
        <p className="mt-3 max-w-[78ch] text-[0.82rem] leading-snug text-ink-soft">
          Offline evaluation on logged lists, not a test with live users. The browser demo above runs only the retrieval stage (two-tower or EASE);
          the ranker and re-rank are not in it.
        </p>
      </div>
    </div>
  );
}

/** results.json on its own (shared with the main demo's download when both are on the page). */
function useResults() {
  const [state, setState] = useState<{ results: Results | null; failed: boolean }>({ results: null, failed: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    loadResults().then(
      (results) => live && setState({ results, failed: false }),
      () => live && setState({ results: null, failed: true }),
    );
    return () => {
      live = false;
    };
  }, [attempt]);
  return { ...state, retry: () => setAttempt((a) => a + 1) };
}

export default function PipelineDemo() {
  const [stage, setStage] = useState<StageId>("candidates");
  const { results: loaded, failed, retry } = useResults();
  const results = loaded ?? FALLBACK;
  const uid = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (ev: React.KeyboardEvent, i: number) => {
    const n = STAGES.length;
    const to =
      ev.key === "ArrowRight" || ev.key === "ArrowDown"
        ? (i + 1) % n
        : ev.key === "ArrowLeft" || ev.key === "ArrowUp"
          ? (i - 1 + n) % n
          : ev.key === "Home"
            ? 0
            : ev.key === "End"
              ? n - 1
              : -1;
    if (to < 0) return;
    ev.preventDefault();
    setStage(STAGES[to].id);
    refs.current[to]?.focus();
  };
  const current = STAGES.find((s) => s.id === stage)!;

  return (
    <figure aria-label="The full pipeline: candidate sources, ranker and re-rank, with offline results" className="@container m-0 bg-paper text-[0.95rem] leading-snug">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b-[3px] border-ink bg-mint-tint px-4 py-3 @2xl:px-6">
        <div className="min-w-0">
          <p className="font-display text-[1.08rem] font-bold">From 24,678 shows to a list of 20</p>
          <p className="text-[0.86rem] text-ink-soft">Pick a stage to see what it does. Counts are per user.</p>
        </div>
        <span className="flex items-center gap-2 text-[0.8rem] text-ink-soft">
          <InBrowserTag /> = part of the live demo above
        </span>
      </div>

      <div className="px-4 pt-5 @2xl:px-6">
        <div role="tablist" aria-label="Pipeline stages" className="grid grid-cols-2 gap-2 @3xl:grid-cols-4 @3xl:gap-6">
          {STAGES.map((s, i) => {
            const on = s.id === stage;
            const w = (Math.log10(s.n) / LOG_MAX) * 100;
            const input = s.id === "catalogue";
            return (
              <div key={s.id} className="relative">
                <button
                  ref={(el) => {
                    refs.current[i] = el;
                  }}
                  id={`${uid}-tab-${s.id}`}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  aria-controls={`${uid}-panel`}
                  tabIndex={on ? 0 : -1}
                  onClick={() => setStage(s.id)}
                  onKeyDown={(e) => onKey(e, i)}
                  className={[
                    "flex h-full w-full flex-col gap-1 rounded-[var(--radius-kit)] border-[3px] border-ink p-3 text-left transition-[background-color,transform] duration-150",
                    on ? "bg-mint" : "bg-paper hover:-translate-y-0.5 hover:bg-sun-tint",
                  ].join(" ")}
                >
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {input ? (
                      <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center">
                        <span className="size-2.5 rounded-full bg-ink" />
                      </span>
                    ) : (
                      <span aria-hidden="true" className="num grid size-6 shrink-0 place-items-center rounded-full border-[2px] border-ink bg-sun text-[0.74rem] font-bold">
                        {i}
                      </span>
                    )}
                    <span className="font-display text-[1.05rem] font-bold">
                      <span className="sr-only">{input ? "Input: " : `Stage ${i}: `}</span>
                      {s.title}
                    </span>
                    {s.id === "candidates" && (
                      <span className="ml-auto">
                        <InBrowserTag />
                      </span>
                    )}
                  </span>
                  <span className="flex flex-wrap items-baseline gap-x-1.5">
                    <span className="num text-[1.45rem] leading-none font-bold @sm:text-[1.6rem]">{s.count}</span>
                    <span className="text-[0.82rem] font-bold">{s.unit}</span>
                  </span>
                  <span className={`text-[0.8rem] leading-tight ${on ? "text-ink" : "text-ink-soft"}`}>{s.blurb}</span>
                  {/* How many shows are still in play, on a log scale. */}
                  <span aria-hidden="true" className="mt-1.5 block h-2.5 w-full overflow-hidden rounded-full border-[1.5px] border-ink bg-paper">
                    <span className="block h-full bg-ink" style={{ width: `${w}%` }} />
                  </span>
                </button>
                {i < STAGES.length - 1 && (
                  <span aria-hidden="true" className="absolute top-1/2 -right-[22px] z-10 hidden -translate-y-1/2 @3xl:block">
                    <svg width="20" height="16" viewBox="0 0 20 16">
                      <path d="M1 8h14" stroke="#1b2440" strokeWidth="2.5" strokeLinecap="round" />
                      <path d="M12 2.5 18.5 8 12 13.5Z" fill="#1b2440" />
                    </svg>
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-[0.74rem] text-ink-soft">Bars: shows still in play, on a log scale.</p>
      </div>

      <div
        id={`${uid}-panel`}
        role="tabpanel"
        aria-labelledby={`${uid}-tab-${stage}`}
        tabIndex={0}
        className="mx-4 mt-3 mb-5 rounded-[var(--radius-kit)] border-[2.5px] border-dashed border-ink bg-board p-4 @2xl:mx-6"
      >
        <p className="mb-2 font-display text-[1.02rem] font-bold">
          {current.id === "catalogue" ? "The input: the catalogue" : `Stage ${STAGES.indexOf(current)}: ${current.title}`}
        </p>
        <StageDetail id={stage} results={results} />
      </div>

      <ResultsChart results={results} />
      {failed && (
        <div className="flex flex-wrap items-center gap-3 border-t-[3px] border-ink bg-tomato-tint px-4 py-2 text-[0.82rem] @2xl:px-6">
          results.json did not load; showing the numbers from the write-up.
          <KitButton icon="reset" onClick={retry}>
            Try again
          </KitButton>
        </div>
      )}
    </figure>
  );
}
