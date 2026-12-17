import { readAdminLog, type AdminAction } from "@/lib/adminLog";
import type { Namespace } from "@/lib/demoRunStore";

const LABEL: Record<AdminAction, string> = {
  "sign-in": "Signed in",
  "sign-in-failed": "Wrong key tried",
  "sign-out": "Signed out",
  "resume-upload": "Uploaded a résumé",
  "resume-restore": "Restored a résumé",
};

const when = (t: number) =>
  new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York", timeZoneName: "short" });

/** The newest admin actions in this namespace. */
export async function Activity({ ns }: { ns: Namespace }) {
  const log = await readAdminLog(ns, 50);
  if (!log) return <p className="mt-4 font-bold">The log needs the Redis store, which is not configured here.</p>;
  if (!log.length) return <p className="mt-4">Nothing logged yet.</p>;
  const failed24h = log.filter((e) => e.action === "sign-in-failed" && Date.now() - e.t < 86_400_000).length;
  return (
    <>
      {failed24h > 0 && (
        <p className="mt-4 font-bold text-[#b3261e]">
          {failed24h} wrong-key attempt{failed24h > 1 ? "s" : ""} in the last 24 hours. If they were not you, consider changing ADMIN_KEY.
        </p>
      )}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse border-t-[3px] border-ink text-left">
          <thead>
            <tr className="border-b-[3px] border-ink text-[0.9rem]">
              <th scope="col" className="py-3 pr-4">When</th>
              <th scope="col" className="py-3 pr-4">What</th>
              <th scope="col" className="py-3 pr-4">From</th>
              <th scope="col" className="py-3">Address</th>
            </tr>
          </thead>
          <tbody>
            {log.map((e, i) => (
              <tr key={`${e.t}-${i}`} className={`border-b-[1.5px] border-ink-faint ${e.action === "sign-in-failed" ? "bg-tomato-tint" : ""}`}>
                <td className="py-2 pr-4 whitespace-nowrap tabular-nums">{when(e.t)}</td>
                <td className="py-2 pr-4">
                  <span className="font-bold">{LABEL[e.action] ?? e.action}</span>
                  {e.detail && <span className="text-ink-soft"> ({e.detail})</span>}
                </td>
                <td className="py-2 pr-4">{[e.device, e.place].filter(Boolean).join(", ") || "–"}</td>
                <td className="py-2 font-mono text-[0.85rem]">{e.ip}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[0.9rem] text-ink-soft">Times are US Eastern. The last 200 entries are kept.</p>
    </>
  );
}
