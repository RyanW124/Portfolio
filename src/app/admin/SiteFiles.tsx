"use client";
import { useEffect, useState } from "react";
import { StatusRow, type RowStatus } from "./StatusRow";

type File = { name: string; href: string; type?: string };
type Result = { status: RowStatus; detail: string };

/** Checks the site's own files from this browser, the way a visitor's browser fetches them. */
export function SiteFiles({ files }: { files: File[] }) {
  const [results, setResults] = useState<Record<string, Result>>({});

  useEffect(() => {
    let cancelled = false;
    for (const f of files) {
      fetch(f.href, { method: "HEAD", cache: "no-store" })
        .then((res) => {
          const type = res.headers.get("content-type") ?? "";
          const size = Number(res.headers.get("content-length") ?? 0);
          const kb = size ? `, ${size >= 1_048_576 ? `${(size / 1_048_576).toFixed(1)} MB` : `${Math.round(size / 1024)} KB`}` : "";
          if (!res.ok) return { status: "fail", detail: `HTTP ${res.status}` } as Result;
          if (f.type && !type.startsWith(f.type)) return { status: "warn", detail: `HTTP ${res.status}, but served as ${type || "unknown type"}` } as Result;
          return { status: "ok", detail: `HTTP ${res.status}${kb}` } as Result;
        })
        .catch((e: unknown) => ({ status: "fail", detail: e instanceof Error ? e.message : "request failed" }) as Result)
        .then((r) => {
          if (!cancelled) setResults((prev) => ({ ...prev, [f.href]: r }));
        });
    }
    return () => {
      cancelled = true;
    };
  }, [files]);

  const done = Object.keys(results).length;
  const bad = Object.values(results).filter((r) => r.status !== "ok").length;
  return (
    <details open={bad > 0} className="mt-6">
      <summary className="cursor-pointer font-bold">
        Site files, checked from this browser:{" "}
        {done < files.length ? `checking ${done} of ${files.length}…` : bad ? `${bad} of ${files.length} with problems` : `all ${files.length} reachable`}
      </summary>
      <ul className="mt-2 border-t-[1.5px] border-ink-faint">
        {files.map((f) => {
          const r = results[f.href];
          return <StatusRow key={f.href} status={r?.status ?? "pending"} name={f.name} detail={r?.detail ?? "Checking…"} href={f.href} />;
        })}
      </ul>
    </details>
  );
}
