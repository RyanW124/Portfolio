/**
 * /admin: the site owner's page. Signed out it shows only the sign-in form (key: ADMIN_KEY);
 * signed in it shows a health check, the résumé (replace or restore it), visits and demo runs,
 * demo failures and the admin activity log. Not linked
 * from the site and not indexed.
 */
import type { Metadata } from "next";
import { isAdmin } from "@/lib/adminSession";
import { Suspense, type ReactNode } from "react";
import { readStats, readUniques, type Namespace } from "@/lib/demoRunStore";
import { getExperiments } from "@/lib/projects";
import { archivedResumes, blobConfigured, currentResume, type ResumeInfo } from "@/lib/resumeBlob";
import { logout, restore } from "./actions";
import { Activity } from "./Activity";
import { Health } from "./Health";
import { BackendsTable, FailuresTable, PagesTable, RunsTable, VisitorsPanel } from "./Stats";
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

function Section({ id, title, note, children }: { id: string; title: string; note?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-14 scroll-mt-6">
      <h2 id={id} className="font-display text-title font-extrabold">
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
  const ns: Namespace = one((await searchParams).env) === "dev" ? "dev" : "prod";
  let stats: Awaited<ReturnType<typeof readStats>> = null;
  let uniques: Awaited<ReturnType<typeof readUniques>> = null;
  let statsError = "";
  try {
    [stats, uniques] = await Promise.all([readStats(ns, 30), readUniques(ns, ["home", ...getExperiments().map((e) => e.slug)], 30)]);
  } catch (err) {
    statsError = err instanceof Error ? err.message : "Could not read the counters.";
  }
  const noStats = <p className="mt-4 font-bold">{statsError || "The counter store is not configured in this environment (no KV_REST_API_URL / KV_REST_API_TOKEN)."}</p>;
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
  return (
    <div className="mx-auto max-w-[1344px] px-5 sm:px-8">
      <Header signedIn />
      <nav aria-label="On this page" className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 font-bold">
        {sections.map(([id, label]) => (
          <a key={id} href={`#${id}`}>{label}</a>
        ))}
        <span className="ml-auto flex flex-wrap gap-2" role="group" aria-label="Which counts">
          {(["prod", "dev"] as const).map((env) => (
            <a
              key={env}
              href={env === "dev" ? "/admin?env=dev" : "/admin"}
              aria-current={env === ns ? "page" : undefined}
              className={`inline-flex h-9 items-center rounded-full border-[2.5px] border-ink px-4 text-[0.92rem] no-underline ${env === ns ? "bg-ink text-paper" : "bg-paper text-ink hover:bg-sun-tint"}`}
            >
              {env === "prod" ? "Production" : "Dev and previews"}
            </a>
          ))}
        </span>
      </nav>
      <Section id="health" title="Health">
        <Suspense fallback={<p className="mt-4">Running checks…</p>}>
          <Health />
        </Suspense>
      </Section>
      <Section id="resume" title="Résumé">
        <Resume />
      </Section>
      <Section id="visitors" title="Unique visitors" note={ns === "dev" ? "Dev and previews" : undefined}>
        {uniques ? <VisitorsPanel u={uniques} /> : noStats}
      </Section>
      <Section id="pages" title="Pages" note={ns === "dev" ? "Dev and previews" : undefined}>
        {stats ? <PagesTable stats={stats} uniques={uniques} /> : noStats}
      </Section>
      <Section id="demo-runs" title="Demo runs" note={ns === "dev" ? "Dev and previews" : undefined}>
        {stats ? <RunsTable stats={stats} /> : noStats}
      </Section>
      <Section id="failures" title="Failures" note={ns === "dev" ? "Dev and previews" : undefined}>
        {stats ? <FailuresTable stats={stats} /> : noStats}
      </Section>
      <Section id="cube" title="How the cube solver ran" note={ns === "dev" ? "Dev and previews" : undefined}>
        {stats ? <BackendsTable stats={stats} /> : noStats}
      </Section>
      <Section id="activity" title="Activity" note={ns === "dev" ? "Dev and previews" : undefined}>
        <Activity ns={ns} />
      </Section>
    </div>
  );
}
