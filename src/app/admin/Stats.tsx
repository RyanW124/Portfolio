/** The counter tables on /admin: visits and runs by page, runs by demo, failures, and how the cube solver ran. */
import { CUBE_BACKENDS, CUBE_BACKEND_IDS, DEMO_IDS, DEMO_LABELS, FAILURES, isFailure } from "@/lib/demoRuns";
import { lastDays, type MetricCounts, type SiteStats, type Uniques } from "@/lib/demoRunStore";
import { getExperiments } from "@/lib/projects";

const fmt = (n: number) => n.toLocaleString("en-US");
const pct = (num: number, den: number) => (den ? `${Math.round((num / den) * 100)}%` : "–");
const shortDay = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function Spark({ values, label }: { values: number[]; label: string }) {
  const max = Math.max(1, ...values);
  return (
    <div className="flex h-8 w-[150px] items-end gap-px" role="img" aria-label={label}>
      {values.map((v, i) => (
        <span key={i} className={v ? "bg-cobalt" : "bg-ink-faint"} style={{ height: v ? `${Math.max(12, (v / max) * 100)}%` : "2px", flex: 1 }} />
      ))}
    </div>
  );
}

const daily = (m: MetricCounts, field: string) => m.days.map((d) => d.counts[field] ?? 0);
const dailyAll = (m: MetricCounts) => m.days.map((d) => Object.values(d.counts).reduce((a, b) => a + b, 0));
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

/** Unique visitors: headline numbers and one bar per day. */
export function VisitorsPanel({ u }: { u: Uniques }) {
  const peak = Math.max(0, ...u.daily.map((d) => d.n));
  const max = Math.max(1, peak);
  const today = u.daily[u.daily.length - 1]?.n ?? 0;
  const tiles: [string, number][] = [["Today (UTC)", today], ["Last 7 days", u.last7], ["Last 30 days", u.last30], ["All time", u.all]];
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
        <div className="flex h-32 items-end gap-[3px] border-b-[2.5px] border-ink" role="img" aria-label={`Unique visitors per day: ${u.daily.map((d) => `${shortDay(d.day)} ${d.n}`).join(", ")}`}>
          {u.daily.map((d) => (
            <span
              key={d.day}
              title={`${shortDay(d.day)}: ${fmt(d.n)}`}
              className={d.n ? "bg-cobalt" : "bg-ink-faint"}
              style={{ flex: 1, height: d.n ? `${Math.max(4, (d.n / max) * 100)}%` : "2px" }}
            />
          ))}
        </div>
        <figcaption className="mt-2 flex justify-between text-[0.85rem] text-ink-soft tabular-nums">
          <span>{shortDay(u.daily[0].day)}</span>
          <span>Unique visitors per day, peak {fmt(peak)}</span>
          <span>{shortDay(u.daily[u.daily.length - 1].day)}</span>
        </figcaption>
      </figure>
    </>
  );
}

/** Visits per page, and how many of them used a demo on that page. */
export function PagesTable({ stats, uniques }: { stats: SiteStats; uniques: Uniques | null }) {
  const titles = new Map(getExperiments().map((e) => [e.slug, e.title]));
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
            <td className="py-3"><Spark values={daily(stats.views, r.k)} label={`${r.label}: ${fmt(r.visits30)} visits in the last 30 days`} /></td>
          </tr>
        ))}
      </Table>
    </>
  );
}

/** Runs per demo. */
export function RunsTable({ stats }: { stats: SiteStats }) {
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
            <td className="py-3"><Spark values={dailyAll(m)} label={`All demos: ${fmt(sum("month"))} runs in the last 30 days`} /></td>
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
            <td className="py-3"><Spark values={daily(m, r.id)} label={`${r.label}: ${fmt(r.month)} runs in the last 30 days`} /></td>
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
export function BackendsTable({ stats }: { stats: SiteStats }) {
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
          <td className="py-3"><Spark values={daily(m, b)} label={`${CUBE_BACKENDS[b]}: ${fmt(lastDays(m, b, 30))} in the last 30 days`} /></td>
        </tr>
      ))}
    </Table>
  );
}

/** Failures by demo and kind, site faults first. */
export function FailuresTable({ stats }: { stats: SiteStats }) {
  const m = stats.fails;
  const rows = Object.keys(m.total)
    .map((field) => {
      const [id, failure] = field.split(":");
      const known = isFailure(failure) ? FAILURES[failure] : { label: failure, visitor: false };
      return {
        field,
        demo: DEMO_LABELS[id as keyof typeof DEMO_LABELS] ?? id,
        label: known.label,
        visitor: known.visitor,
        total: m.total[field],
        week: lastDays(m, field, 7),
        month: lastDays(m, field, 30),
      };
    })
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
            <td className="py-3"><Spark values={daily(m, r.field)} label={`${r.demo}, ${r.label}: ${fmt(r.month)} in the last 30 days`} /></td>
          </tr>
        ))}
      </Table>
    </>
  );
}
