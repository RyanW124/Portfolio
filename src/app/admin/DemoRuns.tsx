import { DEMO_IDS, DEMO_LABELS, type DemoRunId } from "@/lib/demoRuns";
import { readCounts, type Namespace } from "@/lib/demoRunStore";

const DAYS = 30;
const fmt = (n: number) => n.toLocaleString("en-US");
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

/** Demo-run counts (src/lib/demoRunStore.ts) for production or for dev and previews. */
export async function DemoRuns({ ns }: { ns: Namespace }) {
  const counts = await readCounts(ns, DAYS);

  const nav = (
    <nav aria-label="Which counts" className="mt-3 flex flex-wrap gap-2">
      {(["prod", "dev"] as const).map((env) => (
        <a
          key={env}
          href={env === "dev" ? "/admin?env=dev#demo-runs" : "/admin#demo-runs"}
          aria-current={env === ns ? "page" : undefined}
          className={`inline-flex h-9 items-center rounded-full border-[2.5px] border-ink px-4 text-[0.92rem] font-bold no-underline ${env === ns ? "bg-ink text-paper" : "bg-paper text-ink hover:bg-sun-tint"}`}
        >
          {env === "prod" ? "Production" : "Dev and previews"}
        </a>
      ))}
    </nav>
  );

  if (!counts) {
    return (
      <>
        {nav}
        <p className="mt-6 font-bold">The counter store is not configured in this environment (no KV_REST_API_URL / KV_REST_API_TOKEN).</p>
      </>
    );
  }

  const rows = DEMO_IDS.map((id: DemoRunId) => {
    const daily = counts.days.map((d) => d.runs[id]);
    return { id, label: DEMO_LABELS[id], total: counts.total[id], week: daily.slice(-7).reduce((a, b) => a + b, 0), month: daily.reduce((a, b) => a + b, 0), daily };
  }).sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
  const sum = (k: "total" | "week" | "month") => rows.reduce((a, r) => a + r[k], 0);
  const perDay = counts.days.map((d) => DEMO_IDS.reduce((a, id) => a + d.runs[id], 0));

  return (
    <>
      {nav}
      <p className="mt-4 max-w-[70ch] text-ink-soft">
        One run is one visitor using a demo: at most once per demo per page visit, and once per 10 minutes per address.
        The cube solver counts Solve, the recommender counts a change to the list, every other demo counts its first click.
      </p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse border-t-[3px] border-ink text-left tabular-nums">
          <thead>
            <tr className="border-b-[3px] border-ink text-[0.9rem]">
              <th scope="col" className="py-3 pr-4">Demo</th>
              <th scope="col" className="py-3 pr-4 text-right">All time</th>
              <th scope="col" className="py-3 pr-4 text-right">7 days</th>
              <th scope="col" className="py-3 pr-4 text-right">30 days</th>
              <th scope="col" className="py-3">Last 30 days, daily</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b-[1.5px] border-ink-faint">
                <th scope="row" className="py-3 pr-4 font-bold">
                  {r.label} <span className="ml-1 font-mono text-[0.78rem] font-normal text-ink-soft">{r.id}</span>
                </th>
                <td className="py-3 pr-4 text-right text-[1.1rem] font-bold">{fmt(r.total)}</td>
                <td className="py-3 pr-4 text-right">{fmt(r.week)}</td>
                <td className="py-3 pr-4 text-right">{fmt(r.month)}</td>
                <td className="py-3"><Spark values={r.daily} label={`${r.label}: ${fmt(r.month)} runs in the last 30 days`} /></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-[3px] border-ink font-bold">
              <th scope="row" className="py-3 pr-4">All demos</th>
              <td className="py-3 pr-4 text-right text-[1.1rem]">{fmt(sum("total"))}</td>
              <td className="py-3 pr-4 text-right">{fmt(sum("week"))}</td>
              <td className="py-3 pr-4 text-right">{fmt(sum("month"))}</td>
              <td className="py-3"><Spark values={perDay} label={`All demos: ${fmt(sum("month"))} runs in the last 30 days`} /></td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mt-3 text-[0.9rem] text-ink-soft">
        Days are UTC, {shortDay(counts.days[0].day)} to {shortDay(counts.days[DAYS - 1].day)}. Daily counts are kept 120 days; all-time totals are kept for good.
      </p>
    </>
  );
}
