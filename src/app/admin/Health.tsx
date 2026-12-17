import { runServerChecks, siteFiles, type Check } from "@/lib/health";
import { SiteFiles } from "./SiteFiles";
import { StatusRow } from "./StatusRow";

function Group({ title, checks }: { title: string; checks: Check[] }) {
  const bad = checks.filter((c) => c.status !== "ok").length;
  return (
    <details open={bad > 0} className="mt-4">
      <summary className="cursor-pointer font-bold">
        {title}: {bad ? `${bad} of ${checks.length} need a look` : `all ${checks.length} OK`}
      </summary>
      <ul className="mt-2 border-t-[1.5px] border-ink-faint">
        {checks.map((c) => (
          <StatusRow key={c.group + c.name + (c.href ?? "")} status={c.status} name={c.name} detail={c.detail} href={c.href} />
        ))}
      </ul>
    </details>
  );
}

/** Runs on every load of /admin (streams in after the rest of the page). */
export async function Health() {
  const checks = await runServerChecks();
  const groups = [...new Set(checks.map((c) => c.group))];
  const fails = checks.filter((c) => c.status === "fail").length;
  const warns = checks.filter((c) => c.status === "warn").length;
  return (
    <>
      <p className={`mt-4 font-bold ${fails ? "text-[#b3261e]" : ""}`}>
        {fails || warns
          ? `${fails ? `${fails} problem${fails > 1 ? "s" : ""}` : ""}${fails && warns ? " and " : ""}${warns ? `${warns} to check` : ""} on the server side.`
          : `All ${checks.length} server-side checks passed.`}
      </p>
      {groups.map((g) => (
        <Group key={g} title={g} checks={checks.filter((c) => c.group === g)} />
      ))}
      <SiteFiles files={siteFiles()} />
    </>
  );
}
