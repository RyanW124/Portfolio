export type RowStatus = "ok" | "warn" | "fail" | "pending";

const DOT: Record<RowStatus, { cls: string; word: string }> = {
  ok: { cls: "bg-mint", word: "OK" },
  warn: { cls: "bg-sun", word: "Check" },
  fail: { cls: "bg-tomato", word: "Problem" },
  pending: { cls: "bg-ink-faint", word: "Checking" },
};

/** One health-check line: a coloured status word, the thing checked, and what was found. */
export function StatusRow({ status, name, detail, href }: { status: RowStatus; name: string; detail: string; href?: string }) {
  const d = DOT[status];
  return (
    <li className="grid grid-cols-[auto_1fr] items-baseline gap-x-3 border-b-[1.5px] border-ink-faint py-2 sm:grid-cols-[auto_minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <span className={`inline-flex h-6 min-w-[4.6rem] items-center justify-center rounded-full border-2 border-ink px-2 text-[0.78rem] font-bold ${d.cls}`}>{d.word}</span>
      <span className="min-w-0 font-bold break-words">
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer">
            {name}
          </a>
        ) : (
          name
        )}
      </span>
      <span className="col-start-2 min-w-0 text-[0.92rem] break-words text-ink-soft sm:col-start-3">{detail}</span>
    </li>
  );
}
