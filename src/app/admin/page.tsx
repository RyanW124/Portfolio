/**
 * /admin: the site owner's page. Signed out it shows only the sign-in form (key: ADMIN_KEY);
 * signed in it shows the résumé (replace or restore it) and the demo-run counts. Not linked
 * from the site and not indexed.
 */
import type { Metadata } from "next";
import { isAdmin } from "@/lib/adminSession";
import type { Namespace } from "@/lib/demoRunStore";
import { archivedResumes, blobConfigured, currentResume, type ResumeInfo } from "@/lib/resumeBlob";
import { logout, restore } from "./actions";
import { DemoRuns } from "./DemoRuns";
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
        <p className="mt-4 max-w-[52ch] text-[1.05rem]">{signedIn ? "Résumé and demo runs." : "Sign in with the admin key."}</p>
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
  return (
    <div className="mx-auto max-w-[1344px] px-5 sm:px-8">
      <Header signedIn />
      <section aria-labelledby="resume" className="mt-10">
        <h2 id="resume" className="font-display text-title font-extrabold">Résumé</h2>
        <Resume />
      </section>
      <section aria-labelledby="demo-runs" className="mt-14">
        <h2 id="demo-runs" className="font-display text-title font-extrabold">Demo runs</h2>
        <DemoRuns ns={ns} />
      </section>
    </div>
  );
}
