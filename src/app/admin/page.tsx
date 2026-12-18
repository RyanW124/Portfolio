/**
 * /admin: the site owner's page. Signed out it shows only the sign-in form (key: ADMIN_KEY);
 * signed in it shows a health check, the résumé (replace or restore it), visitors, visits and
 * demo runs, demo failures with their error messages, and the admin activity log. Every chart can
 * be split by browser, device or country (?split=). Not linked from the site and not indexed.
 */
import type { Metadata } from "next";
import { isAdmin } from "@/lib/adminSession";
import { Suspense, type ReactNode } from "react";
import { readErrors, readStats, readUniques, type Namespace, type SiteStats } from "@/lib/demoRunStore";
import { DIMS, DIM_LABELS, isDim, type Dim } from "@/lib/segments";
import { getExperiments, getSideQuestPages } from "@/lib/projects";
import { archivedResumes, blobConfigured, currentResume, type ResumeInfo } from "@/lib/resumeBlob";
import { logout, restore } from "./actions";
import { Activity } from "./Activity";
import { Health } from "./Health";
import { BackendsTable, FailuresTable, MAX_SPLIT_VALUES, PagesTable, RecentErrors, RunsTable, SplitLegend, VisitorsPanel, type SplitView } from "./Stats";
import { LoginForm } from "./LoginForm";
import { ResumeUpload } from "./ResumeUpload";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const kb = (n: number) => `${Math.round(n / 1024).toLocaleString("en-US")} KB`;
const when = (d: Date) =>
  d.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York", timeZoneName: "short" });

function Header({ signedIn }: { signedIn: boolean }) {
  return (
    <header className="ink-box flex flex-wrap items-end justify-between gap-4 bg-mint p-5 text-ink sm:p-8">
      <div>
        <h1 className="font-display text-[2.1rem] leading-[1] font-extrabold sm:text-display">Admin</h1>
        <p className="mt-4 max-w-[52ch] text-[1.05rem]">{signedIn ? "Health, résumé, visitors and demos, and who signed in." : "Sign in with the admin key."}</p>
      </div>
      {signedIn && (
        <form action={logout}>
          <button type="submit" className="inline-flex h-10 items-center rounded-full border-[2.5px] border-ink bg-paper px-4 font-bold hover:bg-sun-tint">
            Sign out
          </button>
        </form>
      )}
    </header>
  );
}

async function Resume() {
  if (!blobConfigured()) return <p className="mt-4 font-bold">Blob is not configured in this environment (no BLOB_READ_WRITE_TOKEN).</p>;
  let cur: ResumeInfo | null = null;
  let archive: ResumeInfo[] = [];
  let error = "";
  try {
    [cur, archive] = await Promise.all([currentResume(), archivedResumes(8)]);
  } catch (err) {
    error = err instanceof Error ? err.message : "Could not read the Blob store.";
  }
  return (
    <>
      {error ? (
        <p className="mt-4 font-bold text-[#b3261e]">{error}</p>
      ) : cur ? (
        <p className="mt-4">
          Live: <a href="/Ryan_Wong_Resume.pdf" target="_blank" rel="noopener noreferrer" className="font-bold">Ryan_Wong_Resume.pdf</a>,{" "}
          {kb(cur.size)}, uploaded {when(cur.uploadedAt)}.
        </p>
      ) : (
        <p className="mt-4 font-bold">No résumé is uploaded yet.</p>
      )}
      <ResumeUpload />
      {archive.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer font-bold">Earlier versions ({archive.length})</summary>
          <p className="mt-2 text-[0.92rem] text-ink-soft">Each upload or restore keeps the copy it replaces here.</p>
          <ul className="mt-2 border-t-[1.5px] border-ink-faint">
            {archive.map((a) => (
              <li key={a.url} className="flex flex-wrap items-center justify-between gap-3 border-b-[1.5px] border-ink-faint py-2">
                <span>
                  <a href={a.url} target="_blank" rel="noopener noreferrer" className="font-bold">Version of {when(a.uploadedAt)}</a>{" "}
                  <span className="text-ink-soft">{kb(a.size)}</span>
                </span>
                <form action={restore}>
                  <input type="hidden" name="url" value={a.url} />
                  <button type="submit" className="inline-flex h-9 items-center rounded-full border-[2.5px] border-ink bg-paper px-3 text-[0.9rem] font-bold hover:bg-sun-tint">
                    Make live again
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

/** The split's colours go to the values with the most visits (then runs and failures); the rest share "Other". */
function splitFor(stats: SiteStats, dim: Dim): SplitView {
  const weight = new Map<string, number>();
  const add = (m: SiteStats[keyof SiteStats], scale: number) => {
    for (const byValue of Object.values(m.totalSeg[dim])) for (const [v, n] of Object.entries(byValue)) weight.set(v, (weight.get(v) ?? 0) + n * scale);
  };
  add(stats.views, 1_000_000);
  add(stats.runs, 1_000);
  add(stats.fails, 1);
  add(stats.backends, 1);
  add(stats.pageruns, 1);
  const ranked = [...weight.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([v]) => v);
  return { dim, values: ranked.slice(0, MAX_SPLIT_VALUES), others: ranked.slice(MAX_SPLIT_VALUES) };
}

function Section({ id, title, note, children }: { id: string; title: string; note?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-14">
      <h2 id={id} className="scroll-mt-32 font-display text-title font-extrabold">
        {title}
        {note && <span className="ml-3 align-middle font-sans text-[0.9rem] font-bold text-ink-soft">{note}</span>}
      </h2>
      {children}
    </section>
  );
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const signedIn = await isAdmin();
  if (!signedIn) {
    return (
      <div className="mx-auto max-w-[1344px] px-5 sm:px-8">
        <Header signedIn={false} />
        <LoginForm />
      </div>
    );
  }
  const sp = await searchParams;
  const ns: Namespace = one(sp.env) === "dev" ? "dev" : "prod";
  const dimParam = one(sp.split);
  const dim: Dim | null = isDim(dimParam) ? dimParam : null;
  const pages = ["home", ...getExperiments().map((e) => e.slug), ...getSideQuestPages().map((e) => e.slug)];
  let stats: SiteStats | null = null;
  let uniques: Awaited<ReturnType<typeof readUniques>> = null;
  let errors: Awaited<ReturnType<typeof readErrors>> = null;
  let split: SplitView | null = null;
  let statsError = "";
  try {
    [stats, errors] = await Promise.all([readStats(ns, 30), readErrors(ns, 20)]);
    split = dim && stats ? splitFor(stats, dim) : null;
    uniques = await readUniques(ns, pages, 30, split ?? undefined);
  } catch (err) {
    statsError = err instanceof Error ? err.message : "Could not read the counters.";
  }
  const noStats = <p className="mt-4 font-bold">{statsError || "The counter store is not configured in this environment (no KV_REST_API_URL / KV_REST_API_TOKEN)."}</p>;
  const href = (o: { env?: Namespace; split?: Dim | null }) => {
    const q = new URLSearchParams();
    const e = o.env ?? ns;
    const d = o.split === undefined ? dim : o.split;
    if (e === "dev") q.set("env", "dev");
    if (d) q.set("split", d);
    const s = q.toString();
    return s ? `/admin?${s}` : "/admin";
  };
  const pill = (active: boolean) =>
    `inline-flex h-9 items-center rounded-full border-[2.5px] border-ink px-4 text-[0.92rem] no-underline ${active ? "bg-ink text-paper" : "bg-paper text-ink hover:bg-sun-tint"}`;
  const sections: [string, string][] = [
    ["health", "Health"],
    ["resume", "Résumé"],
    ["visitors", "Visitors"],
    ["pages", "Pages"],
    ["demo-runs", "Demo runs"],
    ["failures", "Failures"],
    ["cube", "Cube solver"],
    ["activity", "Activity"],
  ];
  const note = ns === "dev" ? "Dev and previews" : undefined;
  return (
    <div className="mx-auto max-w-[1344px] px-5 sm:px-8">
      <Header signedIn />
      <nav aria-label="On this page" className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 font-bold">
        {sections.map(([id, label]) => (
          <a key={id} href={`#${id}`}>{label}</a>
        ))}
        <span className="ml-auto flex flex-wrap gap-2" role="group" aria-label="Which counts">
          {(["prod", "dev"] as const).map((env) => (
            <a key={env} href={href({ env })} aria-current={env === ns ? "page" : undefined} className={pill(env === ns)}>
              {env === "prod" ? "Production" : "Dev and previews"}
            </a>
          ))}
        </span>
      </nav>
      <div className="sticky top-0 z-10 -mx-5 mt-4 border-y-[2.5px] border-ink bg-paper px-5 py-3 sm:-mx-8 sm:px-8">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Split charts by">
          <span className="mr-1 font-bold">Split charts by</span>
          <a href={href({ split: null })} aria-current={!dim ? "page" : undefined} className={pill(!dim)}>Nothing</a>
          {DIMS.map((d) => (
            <a key={d} href={href({ split: d })} aria-current={dim === d ? "page" : undefined} className={pill(dim === d)}>
              {DIM_LABELS[d]}
            </a>
          ))}
        </div>
        {split && (
          <div className="mt-3">
            <SplitLegend split={split} hasOthers={split.others.length > 0} />
          </div>
        )}
      </div>
      <Section id="health" title="Health">
        <Suspense fallback={<p className="mt-4">Running checks…</p>}>
          <Health />
        </Suspense>
      </Section>
      <Section id="resume" title="Résumé">
        <Resume />
      </Section>
      <Section id="visitors" title="Unique visitors" note={note}>
        {uniques ? <VisitorsPanel u={uniques} stats={stats} split={split} /> : noStats}
      </Section>
      <Section id="pages" title="Pages" note={note}>
        {stats ? <PagesTable stats={stats} uniques={uniques} split={split} /> : noStats}
      </Section>
      <Section id="demo-runs" title="Demo runs" note={note}>
        {stats ? <RunsTable stats={stats} split={split} /> : noStats}
      </Section>
      <Section id="failures" title="Failures" note={note}>
        {stats ? <FailuresTable stats={stats} split={split} /> : noStats}
        <RecentErrors errors={errors} />
      </Section>
      <Section id="cube" title="How the cube solver ran" note={note}>
        {stats ? <BackendsTable stats={stats} split={split} /> : noStats}
      </Section>
      <Section id="activity" title="Activity" note={note}>
        <Activity ns={ns} />
      </Section>
    </div>
  );
}
