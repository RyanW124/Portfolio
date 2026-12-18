/** The counter tables on /admin: visitors, visits and runs by page, runs by demo, failures, and how the cube solver ran. */
import { CUBE_BACKENDS, CUBE_BACKEND_IDS, DEMO_IDS, DEMO_LABELS, FAILURES, isFailure } from "@/lib/demoRuns";
import { lastDays, type ErrorEntry, type MetricCounts, type SiteStats, type Uniques } from "@/lib/demoRunStore";
import { getExperiments, getSideQuestPages } from "@/lib/projects";
import { DIM_LABELS, segmentLabel, type Dim } from "@/lib/segments";

const fmt = (n: number) => n.toLocaleString("en-US");
const pct = (num: number, den: number) => (den ? `${Math.round((num / den) * 100)}%` : "–");
const shortDay = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** How the charts are split: the top values of one dimension get their own colour, the rest share "Other". */
export type SplitView = { dim: Dim; values: string[]; others: string[] };

const PALETTE = ["bg-cobalt", "bg-tomato", "bg-sun", "bg-mint", "bg-bubble", "bg-ink-soft"];
const OTHER = "bg-[#a9b0c8]";
/** Counts from before split tracking started have no browser, device or country. */
const UNRECORDED = "bg-[#d9dce6]";
export const MAX_SPLIT_VALUES = PALETTE.length;

/** The colours and names of a split, for the legend. */
export function SplitLegend({ split, hasOthers }: { split: SplitView; hasOthers: boolean }) {
  const items: [string, string][] = [
    ...split.values.map((v, i): [string, string] => [PALETTE[i], segmentLabel(split.dim, v)]),
    ...(hasOthers ? [[OTHER, `Other ${DIM_LABELS[split.dim].toLowerCase()}s`] as [string, string]] : []),
    [UNRECORDED, "Not recorded (counted before splitting began)"],
  ];
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[0.88rem]" aria-label={`Chart colours by ${DIM_LABELS[split.dim].toLowerCase()}`}>
      {items.map(([cls, label]) => (
        <li key={label} className="inline-flex items-center gap-1.5">
          <span className={`inline-block h-3 w-3 rounded-[3px] border border-ink ${cls}`} aria-hidden />
          {label}
        </li>
      ))}
    </ul>
  );
}

/**
 * One bar per day. `parts` (when split) are each day's counts per split value then "other"; what
 * they leave of the day's total is drawn as "not recorded".
 */
function Bars({ totals, parts, label, tall }: { totals: number[]; parts?: number[][]; label: string; tall?: boolean }) {
  const max = Math.max(1, ...totals.map((t, i) => Math.max(t, parts ? parts[i].reduce((a, b) => a + b, 0) : 0)));
  return (
    <div className={`flex items-end ${tall ? "h-32 gap-[3px] border-b-[2.5px] border-ink" : "h-8 w-[150px] gap-px"}`} role="img" aria-label={label}>
      {totals.map((t, i) => {
        const p = parts?.[i];
        const sum = p ? p.reduce((a, b) => a + b, 0) : 0;
        const dayTotal = Math.max(t, sum);
        if (!dayTotal) return <span key={i} className="bg-ink-faint" style={{ flex: 1, height: "2px" }} />;
        const h = `${Math.max(tall ? 4 : 12, (dayTotal / max) * 100)}%`;
        if (!p) return <span key={i} className="bg-cobalt" style={{ flex: 1, height: h }} />;
        const unrecorded = Math.max(0, t - sum);
        return (
          <span key={i} className="flex flex-col-reverse" style={{ flex: 1, height: h }}>
            {p.map((n, j) =>
              n ? <span key={j} className={j < p.length - 1 ? PALETTE[j] : OTHER} style={{ height: `${(n / dayTotal) * 100}%` }} /> : null,
            )}
            {unrecorded > 0 && <span className={UNRECORDED} style={{ height: `${(unrecorded / dayTotal) * 100}%` }} />}
          </span>
        );
      })}
    </div>
  );
}

/** Per day: the total of `fields` (all plain fields when null), and, when split, its parts per split value. */
function series(m: MetricCounts, field: string | null, split: SplitView | null): { totals: number[]; parts?: number[][] } {
  const totals: number[] = [];
  const parts: number[][] = [];
  for (const d of m.days) {
    const fields = field ? [field] : Object.keys(d.counts);
    totals.push(fields.reduce((a, f) => a + (d.counts[f] ?? 0), 0));
    if (split) {
      const row = new Array(split.values.length + 1).fill(0);
      for (const f of fields) {
        for (const [v, n] of Object.entries(d.seg[split.dim][f] ?? {})) {
          const j = split.values.indexOf(v);
          row[j >= 0 ? j : split.values.length] += n;
        }
      }
      parts.push(row);
    }
  }
  return split ? { totals, parts } : { totals };
}

const sumAll = (c: Record<string, number>) => Object.values(c).reduce((a, b) => a + b, 0);

const TH = "py-3 pr-4";
const NUM = "py-3 pr-4 text-right";

function Table({ head, children, foot }: { head: string[]; children: React.ReactNode; foot?: React.ReactNode }) {
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse border-t-[3px] border-ink text-left tabular-nums">
        <thead>
          <tr className="border-b-[3px] border-ink text-[0.9rem]">
            {head.map((h, i) => (
              <th key={h} scope="col" className={i === 0 || i === head.length - 1 ? TH : `${TH} text-right`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
        {foot && <tfoot>{foot}</tfoot>}
      </table>
    </div>
  );
}

/** Unique visitors: headline numbers and one bar per day; when split, also last-30-day visits per value. */
export function VisitorsPanel({ u, stats, split }: { u: Uniques; stats: SiteStats | null; split: SplitView | null }) {
  const peak = Math.max(0, ...u.daily.map((d) => d.n));
  const today = u.daily[u.daily.length - 1]?.n ?? 0;
  const tiles: [string, number][] = [["Today (UTC)", today], ["Last 7 days", u.last7], ["Last 30 days", u.last30], ["All time", u.all]];

  // Visits in the last 30 days per split value (visits add up, unlike unique visitors over several days).
  let shares: { label: string; n: number; cls: string }[] = [];
  if (split && stats) {
    const row = new Array(split.values.length + 1).fill(0);
    for (const d of stats.views.days)
      for (const f of Object.keys(d.counts))
        for (const [v, n] of Object.entries(d.seg[split.dim][f] ?? {})) {
          const j = split.values.indexOf(v);
          row[j >= 0 ? j : split.values.length] += n;
        }
    shares = row
      .map((n, j) => ({ n, label: j < split.values.length ? segmentLabel(split.dim, split.values[j]) : "Other", cls: j < split.values.length ? PALETTE[j] : OTHER }))
      .filter((s) => s.n > 0);
  }
  const sharesTotal = shares.reduce((a, s) => a + s.n, 0);

  return (
    <>
      <p className="mt-4 max-w-[70ch] text-ink-soft">
        People who opened the home page or an experiment. One visitor is one address plus one browser and OS, so two people on
        the same network with different browsers count as two. Counts over several days count each visitor once. Estimates, accurate to about 1%; crawlers are left out.
      </p>
      <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map(([label, n]) => (
          <div key={label} className="rounded-[14px] border-[2.5px] border-ink bg-paper p-4">
            <dt className="text-[0.9rem] font-bold text-ink-soft">{label}</dt>
            <dd className="mt-1 font-display text-[2rem] leading-none font-extrabold tabular-nums">{fmt(n)}</dd>
          </div>
        ))}
      </dl>
      <figure className="mt-6">
        <Bars
          tall
          totals={u.daily.map((d) => d.n)}
          parts={split ? u.dailySplit : undefined}
          label={`Unique visitors per day: ${u.daily.map((d) => `${shortDay(d.day)} ${d.n}`).join(", ")}`}
        />
        <figcaption className="mt-2 flex justify-between text-[0.85rem] text-ink-soft tabular-nums">
          <span>{shortDay(u.daily[0].day)}</span>
          <span>Unique visitors per day, peak {fmt(peak)}</span>
          <span>{shortDay(u.daily[u.daily.length - 1].day)}</span>
        </figcaption>
      </figure>
      {split && sharesTotal > 0 && (
        <div className="mt-5">
          <p className="font-bold">Visits in the last 30 days by {DIM_LABELS[split.dim].toLowerCase()}</p>
          <div className="mt-2 flex h-4 overflow-hidden rounded-full border-2 border-ink" role="img" aria-label={shares.map((s) => `${s.label} ${pct(s.n, sharesTotal)}`).join(", ")}>
            {shares.map((s) => (
              <span key={s.label} className={s.cls} style={{ width: `${(s.n / sharesTotal) * 100}%` }} />
            ))}
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[0.92rem] tabular-nums">
            {shares.map((s) => (
              <li key={s.label}>
                <span className="font-bold">{s.label}</span> {pct(s.n, sharesTotal)} ({fmt(s.n)})
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

/** Visits per page, and how many of them used a demo on that page. */
export function PagesTable({ stats, uniques, split }: { stats: SiteStats; uniques: Uniques | null; split: SplitView | null }) {
  const titles = new Map([...getExperiments().map((e): [string, string] => [e.slug, e.title]), ...getSideQuestPages().map((e): [string, string] => [e.slug, `${e.title} (side quest)`])]);
  const keys = [...new Set(["home", ...titles.keys(), ...Object.keys(stats.views.total)])].filter((k) => k === "home" || titles.has(k));
  const rows = keys
    .map((k) => ({
      k,
      label: k === "home" ? "Home page" : titles.get(k)!,
      visits: stats.views.total[k] ?? 0,
      used: stats.pageruns.total[k] ?? 0,
      visits30: lastDays(stats.views, k, 30),
      used30: lastDays(stats.pageruns, k, 30),
    }))
    .sort((a, b) => b.visits - a.visits || a.label.localeCompare(b.label));
  return (
    <>
      <p className="mt-4 max-w-[70ch] text-ink-soft">
        A visit counts once per visitor per page per 30 minutes. &ldquo;Used a demo&rdquo; is how many of those visits clicked into any demo on the page.
      </p>
      <Table head={["Page", "Visitors, 30 days", "Visits", "Used a demo", "Rate", "30-day visits", "30-day rate", "Visits, last 30 days"]}>
        {rows.map((r) => (
          <tr key={r.k} className="border-b-[1.5px] border-ink-faint">
            <th scope="row" className={`${TH} font-bold`}>{r.label}</th>
            <td className={`${NUM} text-[1.1rem] font-bold`}>{uniques ? fmt(uniques.pages[r.k]?.last30 ?? 0) : "–"}</td>
            <td className={NUM}>{fmt(r.visits)}</td>
            <td className={NUM}>{fmt(r.used)}</td>
            <td className={`${NUM} font-bold`}>{pct(r.used, r.visits)}</td>
            <td className={NUM}>{fmt(r.visits30)}</td>
            <td className={NUM}>{pct(r.used30, r.visits30)}</td>
            <td className="py-3"><Bars {...series(stats.views, r.k, split)} label={`${r.label}: ${fmt(r.visits30)} visits in the last 30 days`} /></td>
          </tr>
        ))}
      </Table>
    </>
  );
}

/** Runs per demo. */
export function RunsTable({ stats, split }: { stats: SiteStats; split: SplitView | null }) {
  const m = stats.runs;
  const rows = DEMO_IDS.map((id) => ({ id, label: DEMO_LABELS[id], total: m.total[id] ?? 0, week: lastDays(m, id, 7), month: lastDays(m, id, 30) })).sort(
    (a, b) => b.total - a.total || a.label.localeCompare(b.label),
  );
  const sum = (k: "total" | "week" | "month") => rows.reduce((a, r) => a + r[k], 0);
  return (
    <>
      <p className="mt-4 max-w-[70ch] text-ink-soft">
        One run is one visitor using a demo: at most once per demo per page visit, and once per 10 minutes per address.
        The cube solver counts Solve, the recommender counts a change to the list, every other demo counts its first click.
      </p>
      <Table
        head={["Demo", "All time", "7 days", "30 days", "Last 30 days, daily"]}
        foot={
          <tr className="border-t-[3px] border-ink font-bold">
            <th scope="row" className={TH}>All demos</th>
            <td className={`${NUM} text-[1.1rem]`}>{fmt(sum("total"))}</td>
            <td className={NUM}>{fmt(sum("week"))}</td>
            <td className={NUM}>{fmt(sum("month"))}</td>
            <td className="py-3"><Bars {...series(m, null, split)} label={`All demos: ${fmt(sum("month"))} runs in the last 30 days`} /></td>
          </tr>
        }
      >
        {rows.map((r) => (
          <tr key={r.id} className="border-b-[1.5px] border-ink-faint">
            <th scope="row" className={`${TH} font-bold`}>
              {r.label} <span className="ml-1 font-mono text-[0.78rem] font-normal text-ink-soft">{r.id}</span>
            </th>
            <td className={`${NUM} text-[1.1rem] font-bold`}>{fmt(r.total)}</td>
            <td className={NUM}>{fmt(r.week)}</td>
            <td className={NUM}>{fmt(r.month)}</td>
            <td className="py-3"><Bars {...series(m, r.id, split)} label={`${r.label}: ${fmt(r.month)} runs in the last 30 days`} /></td>
          </tr>
        ))}
      </Table>
      <p className="mt-3 text-[0.9rem] text-ink-soft">
        Days are UTC, {shortDay(m.days[0].day)} to {shortDay(m.days[m.days.length - 1].day)}. Daily counts are kept 120 days; all-time totals are kept for good.
      </p>
    </>
  );
}

/** How the cube solver's counted solves ran. */
export function BackendsTable({ stats, split }: { stats: SiteStats; split: SplitView | null }) {
  const m = stats.backends;
  const all = sumAll(m.total);
  return (
    <Table head={["How it ran", "Solves", "Share", "30 days", "Last 30 days, daily"]}>
      {CUBE_BACKEND_IDS.map((b) => (
        <tr key={b} className="border-b-[1.5px] border-ink-faint">
          <th scope="row" className={`${TH} font-bold`}>{CUBE_BACKENDS[b]}</th>
          <td className={`${NUM} text-[1.1rem] font-bold`}>{fmt(m.total[b] ?? 0)}</td>
          <td className={NUM}>{pct(m.total[b] ?? 0, all)}</td>
          <td className={NUM}>{fmt(lastDays(m, b, 30))}</td>
          <td className="py-3"><Bars {...series(m, b, split)} label={`${CUBE_BACKENDS[b]}: ${fmt(lastDays(m, b, 30))} in the last 30 days`} /></td>
        </tr>
      ))}
    </Table>
  );
}

const failureInfo = (field: string) => {
  const [id, failure] = field.split(":");
  const known = isFailure(failure) ? FAILURES[failure] : { label: failure, visitor: false };
  return { demo: DEMO_LABELS[id as keyof typeof DEMO_LABELS] ?? id, label: known.label, visitor: known.visitor };
};

/** Failures by demo and kind, site faults first. */
export function FailuresTable({ stats, split }: { stats: SiteStats; split: SplitView | null }) {
  const m = stats.fails;
  const rows = Object.keys(m.total)
    .map((field) => ({ field, ...failureInfo(field), total: m.total[field], week: lastDays(m, field, 7), month: lastDays(m, field, 30) }))
    .sort((a, b) => Number(a.visitor) - Number(b.visitor) || b.month - a.month || b.total - a.total);
  if (!rows.length) return <p className="mt-4 font-bold">No failures recorded.</p>;
  return (
    <>
      <p className="mt-4 max-w-[70ch] text-ink-soft">
        Each kind counts once per visitor per demo per 10 minutes. Rows marked &ldquo;visitor&rdquo; are the visitor&rsquo;s input (a private or misspelled MAL list), not a fault of the site.
      </p>
      <Table head={["Demo and problem", "All time", "7 days", "30 days", "Last 30 days, daily"]}>
        {rows.map((r) => (
          <tr key={r.field} className="border-b-[1.5px] border-ink-faint">
            <th scope="row" className={TH}>
              <span className="font-bold">{r.demo}</span>: {r.label}
              {r.visitor && <span className="ml-2 rounded-full border-2 border-ink-soft px-2 text-[0.75rem] font-bold text-ink-soft">visitor</span>}
            </th>
            <td className={`${NUM} text-[1.1rem] font-bold`}>{fmt(r.total)}</td>
            <td className={NUM}>{fmt(r.week)}</td>
            <td className={NUM}>{fmt(r.month)}</td>
            <td className="py-3"><Bars {...series(m, r.field, split)} label={`${r.demo}, ${r.label}: ${fmt(r.month)} in the last 30 days`} /></td>
          </tr>
        ))}
      </Table>
    </>
  );
}

const when = (t: number) =>
  new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York", timeZoneName: "short" });

/** The newest counted failures, with the error message the browser reported. */
export function RecentErrors({ errors }: { errors: ErrorEntry[] | null }) {
  if (!errors) return null;
  return (
    <div className="mt-8">
      <h3 className="font-display text-[1.4rem] font-extrabold">Recent failures</h3>
      {!errors.length ? (
        <p className="mt-2 text-ink-soft">None with details yet. Failures from now on are listed here with their error message.</p>
      ) : (
        <ol className="mt-3 border-t-[3px] border-ink">
          {errors.map((e, i) => {
            const info = failureInfo(`${e.demo}:${e.failure}`);
            return (
              <li key={`${e.t}-${i}`} className="border-b-[1.5px] border-ink-faint py-3">
                <p className="flex flex-wrap items-baseline gap-x-3">
                  <span className="font-bold">{info.demo}: {info.label}</span>
                  <span className="text-[0.9rem] text-ink-soft tabular-nums">{when(e.t)}</span>
                  <span className="text-[0.9rem] text-ink-soft">
                    {[e.browser, e.device, segmentLabel("country", e.country ?? "Unknown"), e.page ? `on ${e.page === "home" ? "the home page" : `/experiments/${e.page}`}` : ""].filter(Boolean).join(" · ")}
                  </span>
                </p>
                {e.message ? (
                  <pre className="mt-2 overflow-x-auto rounded-[10px] border-2 border-ink-faint bg-paper p-3 font-mono text-[0.82rem] leading-relaxed whitespace-pre-wrap">{e.message}</pre>
                ) : (
                  <p className="mt-1 text-[0.9rem] text-ink-soft">No error message for this kind of failure.</p>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
