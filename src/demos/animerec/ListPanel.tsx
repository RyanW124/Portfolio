"use client";
/**
 * "Your list": a title search with a keyboard typeahead, the list itself (score, status,
 * remove), the taste-profile presets and the MyAnimeList import. Everything the recommenders
 * read lives here.
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { AnimeRec, Entry, Status } from "@/lib/animerec/engine";
import { MAX_HISTORY } from "@/lib/animerec/math";
import { USERNAME_RE, toDemoList, type MalErrorResponse, type MalListResponse } from "@/lib/animerec/malImport";
import { Cover, LIST_STATUSES, STATUS_LABEL, metaLine } from "./shared";
import { isFailure } from "@/lib/demoRuns";
import { reportDemoFailure } from "@/lib/track";

/** The preset whose entries match the list exactly, if any. */
export function activePreset(rec: AnimeRec, list: Entry[]): string | null {
  for (const p of rec.presets) {
    if (p.entries.length !== list.length) continue;
    const by = new Map(list.map((e) => [e.i, e]));
    if (p.entries.every((e) => by.get(e.i)?.score === e.score && by.get(e.i)?.status === e.status)) return p.name;
  }
  return null;
}

/**
 * Taste-profile chips: a group of toggle buttons (aria-pressed marks the profile the list
 * matches), with a visible label or, with showLabel = false, an aria-label only.
 */
export function PresetChips({
  rec,
  list,
  onPick,
  label = "Try a taste profile",
  showLabel = true,
  center = false,
}: {
  rec: AnimeRec;
  list: Entry[];
  onPick: (name: string, entries: Entry[]) => void;
  label?: string;
  showLabel?: boolean;
  center?: boolean;
}) {
  const active = activePreset(rec, list);
  const id = useId();
  return (
    <div>
      {showLabel && (
        <p id={id} className="mb-1.5 text-[0.82rem] font-bold">
          {label}
        </p>
      )}
      <div role="group" aria-labelledby={showLabel ? id : undefined} aria-label={showLabel ? undefined : label} className={`flex flex-wrap gap-1.5 ${center ? "justify-center" : ""}`}>
        {rec.presets.map((p) => {
          const on = p.name === active;
          return (
            <button
              key={p.name}
              type="button"
              aria-pressed={on}
              onClick={() => onPick(p.name, p.entries)}
              className={[
                "inline-flex h-8 items-center rounded-full border-[2.5px] border-ink px-3 text-[0.84rem] font-bold whitespace-nowrap transition-colors",
                on ? "bg-ink text-paper" : "bg-paper hover:bg-sun-tint",
              ].join(" ")}
            >
              {p.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** What happened after the last add, shown under the search on narrow screens. */
export type AddNote = { text: string; onShow: () => void };

/** Title search as an ARIA 1.2 combobox: type, arrow through matches, Enter adds. */
function SearchBox({
  rec,
  list,
  onAdd,
  inputId,
  note,
}: {
  rec: AnimeRec;
  list: Entry[];
  onAdd: (i: number) => void;
  inputId?: string;
  note?: AddNote | null;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const autoId = useId();
  const id = inputId ?? autoId;
  const inputRef = useRef<HTMLInputElement>(null);
  const hits = useMemo(() => (q.trim() ? rec.search(q, 8) : []), [rec, q]);
  const onList = useMemo(() => new Set(list.map((e) => e.i)), [list]);
  const shown = open && hits.length > 0;
  const noHits = open && q.trim() !== "" && hits.length === 0;

  // Keep the highlighted option in view as the arrow keys move through the list.
  useEffect(() => {
    if (shown && active >= 0) document.getElementById(`${id}-opt-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, shown, id]);

  const pick = (i: number) => {
    onAdd(i);
    setQ("");
    setOpen(false);
    setActive(-1);
    inputRef.current?.focus();
  };

  const onKey = (ev: React.KeyboardEvent<HTMLInputElement>) => {
    if (ev.key === "ArrowDown") {
      ev.preventDefault();
      setOpen(true);
      setActive((a) => (hits.length ? (a + 1) % hits.length : -1));
    } else if (ev.key === "ArrowUp") {
      ev.preventDefault();
      setOpen(true);
      setActive((a) => (hits.length ? (a <= 0 ? hits.length - 1 : a - 1) : -1));
    } else if (ev.key === "Enter") {
      // Enter with nothing highlighted takes the best match.
      if (shown && hits.length) {
        ev.preventDefault();
        pick(hits[Math.max(0, active)].i);
      }
    } else if (ev.key === "Escape") {
      if (open) {
        ev.preventDefault();
        setOpen(false);
      } else setQ("");
    }
  };

  return (
    <div className="relative">
      <label htmlFor={id} className="mb-1.5 block text-[0.82rem] font-bold">
        Add a show you have seen
      </label>
      <div className="relative">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round">
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="M15.5 15.5 20 20" />
        </svg>
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={shown}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={shown && active >= 0 ? `${id}-opt-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder="Search titles, e.g. frieren"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onKeyDown={onKey}
          onBlur={() => setOpen(false)}
          onFocus={() => q && setOpen(true)}
          className="h-10 w-full rounded-full border-[2.5px] border-ink bg-paper pr-3 pl-9 text-[0.92rem] placeholder:text-ink-soft"
        />
      </div>
      <ul
        id={`${id}-list`}
        role="listbox"
        aria-label="Matching shows"
        hidden={!shown}
        className="list-none [&>li]:mt-0 absolute inset-x-0 top-full z-30 mt-1 max-h-[340px] overflow-auto rounded-[var(--radius-kit)] border-[2.5px] border-ink bg-paper py-1"
      >
        {hits.map((s, k) => {
          const listed = onList.has(s.i);
          return (
            <li
              key={s.i}
              id={`${id}-opt-${k}`}
              role="option"
              aria-selected={k === active}
              // Keep focus in the input: pick on mousedown, before the blur closes the list.
              onMouseDown={(e) => {
                e.preventDefault();
                pick(s.i);
              }}
              onMouseMove={() => setActive(k)}
              className={["flex cursor-pointer items-center gap-2.5 px-2 py-1.5", k === active ? "bg-sun-tint" : ""].join(" ")}
            >
              <Cover show={s} rec={rec} className="h-[42px] w-[30px] shrink-0 rounded-[4px] text-[0.7rem]" />
              <span className="min-w-0 flex-1 leading-tight">
                <span className="line-clamp-2 text-[0.88rem] font-bold">{s.name}</span>
                <span className="block text-[0.76rem] text-ink-soft">
                  {metaLine(s)}
                  {listed && <span className="font-bold text-ink"> · on your list</span>}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      {noHits && <p className="mt-1 text-[0.8rem] text-ink-soft">No title matches “{q.trim()}” in the 6,000 most-listed shows.</p>}
      <p role="status" className="sr-only">
        {noHits ? "No matches" : shown ? `${hits.length} ${hits.length === 1 ? "match" : "matches"}` : ""}
      </p>
      {note && !open && (
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-[var(--radius-kit)] bg-sun-tint px-2.5 py-1.5 text-[0.8rem] leading-snug lg:hidden">
          <span>{note.text}</span>
          <button type="button" onClick={note.onShow} className="font-bold underline decoration-cobalt underline-offset-2 hover:decoration-ink">
            See picks <span aria-hidden="true">↑</span>
          </button>
        </p>
      )}
    </div>
  );
}

const fmt = (n: number) => n.toLocaleString("en-US");
/** Rows shown before "Show all": the user tower's history length, so the visible rows are what it reads. */
const ROW_CAP = MAX_HISTORY;

/**
 * Import a public MyAnimeList list by username, through this site's server route
 * (src/app/api/animerec/mal-list/route.ts, which holds the MAL Client ID and the rate limits).
 * The imported list replaces the current one; shows outside the 6,000 are skipped.
 */
function MalImport({ rec, setList }: { rec: AnimeRec; setList: (next: Entry[], why: string) => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Whether the error is about the name itself (so the input is marked invalid), not the service.
  const [badName, setBadName] = useState(false);
  const id = useId();
  const noteId = `${id}-note`;
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const user = name.trim();
    if (busy) return;
    if (!USERNAME_RE.test(user)) {
      setError("Enter a MyAnimeList username: 2 to 16 letters, digits, _ or -.");
      setBadName(true);
      return;
    }
    setBusy(true);
    setError("");
    setBadName(false);
    const ctl = new AbortController();
    abort.current = ctl;
    try {
      const res = await fetch(`/api/animerec/mal-list?user=${encodeURIComponent(user)}`, { signal: ctl.signal, cache: "no-store" });
      const body = (await res.json().catch(() => null)) as MalListResponse | MalErrorResponse | null;
      if (!res.ok || !body || "error" in body) {
        if (body && "error" in body) {
          const failure = `mal-${body.error}`;
          reportDemoFailure("animerec", isFailure(failure) ? failure : "mal-http");
          setBadName(body.error === "bad_username" || body.error === "not_found");
          const wait = body.retryAfter ? ` Try again in ${body.retryAfter < 90 ? `${body.retryAfter} s` : `${Math.ceil(body.retryAfter / 60)} min`}.` : "";
          setError(body.retryAfter ? body.message.replace(/ Try again.*$/, "") + wait : body.message);
        } else {
          reportDemoFailure("animerec", "mal-http");
          setError(`The import failed (HTTP ${res.status}).`);
        }
        return;
      }
      const total = body.entries.length;
      const { list, skipped } = toDemoList(body.entries, rec.byId);
      if (!total) {
        setError(`${body.user}'s list is empty.`);
        return;
      }
      if (!list.length) {
        setError(`None of the ${fmt(total)} shows on ${body.user}'s list are among the 6,000 in this demo.`);
        return;
      }
      const parts = [`Imported ${body.user}'s list: ${fmt(list.length)} of ${fmt(total)}${body.truncated ? "+" : ""} shows`];
      if (skipped) parts.push(`, ${fmt(skipped)} not among the demo's 6,000`);
      setList(list, `${parts.join("")}.`);
      setName("");
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") {
        reportDemoFailure("animerec", "mal-network");
        setError("Couldn't reach the import. Check your connection and try again.");
      }
    } finally {
      if (abort.current === ctl) {
        abort.current = null;
        setBusy(false);
      }
    }
  };

  return (
    <form onSubmit={submit} className="mt-3" noValidate>
      <label htmlFor={id} className="mb-1.5 block text-[0.82rem] font-bold">
        Or import your MyAnimeList list
      </label>
      <div className="flex gap-1.5">
        <input
          id={id}
          type="text"
          inputMode="text"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder="MAL username"
          aria-describedby={error ? `${noteId} ${id}-error` : noteId}
          aria-invalid={badName ? true : undefined}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (error) setError("");
            setBadName(false);
          }}
          className="h-9 min-w-0 flex-1 rounded-full border-[2.5px] border-ink bg-paper px-3 text-[0.9rem] placeholder:text-ink-soft"
        />
        <button
          type="submit"
          disabled={busy || !name.trim()}
          className="h-9 shrink-0 rounded-full border-[2.5px] border-ink bg-tomato px-3.5 text-[0.84rem] font-bold text-ink transition-[background-color,transform] duration-150 ease-out hover:bg-[#ff7363] active:translate-y-px disabled:cursor-not-allowed disabled:border-ink-faint disabled:bg-paper disabled:text-ink-soft disabled:active:translate-y-0"
        >
          {busy ? "Importing…" : "Import"}
        </button>
      </div>
      <p id={noteId} className="mt-1 text-[0.74rem] leading-snug text-ink-soft">
        Public lists only, via the MyAnimeList API. Replaces the list above; nothing is stored.
      </p>
      <p id={`${id}-error`} role="alert" className="text-[0.8rem] leading-snug font-bold empty:hidden">
        {error}
      </p>
    </form>
  );
}

const SELECT =
  "h-8 rounded-full border-[2px] border-ink bg-paper pl-2 pr-1 text-[0.8rem] font-bold hover:bg-sun-tint cursor-pointer";

function ListRow({
  rec,
  entry,
  onChange,
  onRemove,
  onOpen,
}: {
  rec: AnimeRec;
  entry: Entry;
  onChange: (e: Entry) => void;
  onRemove: () => void;
  onOpen: () => void;
}) {
  const s = rec.shows[entry.i];
  return (
    <li className="flex gap-2.5 border-b-[1.5px] border-ink-faint py-2 last:border-b-0">
      <Cover show={s} rec={rec} className="h-[50px] w-[36px] shrink-0 rounded-[4px] text-[0.75rem]" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-1">
          <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left text-[0.86rem] leading-tight font-bold hover:underline">
            <span className="line-clamp-2">{s.name}</span>
          </button>
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remove ${s.name} from your list`}
            title="Remove"
            className="-mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-ink-soft transition-colors hover:bg-tomato-tint hover:text-ink"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        <div className="mt-1 flex flex-wrap gap-1.5">
          <select
            aria-label={`Your score for ${s.name}`}
            value={entry.score}
            onChange={(e) => onChange({ ...entry, score: Number(e.target.value) })}
            className={`${SELECT} num`}
          >
            <option value={0}>★ –</option>
            {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((v) => (
              <option key={v} value={v}>
                {`★ ${v}`}
              </option>
            ))}
          </select>
          <select
            aria-label={`Status of ${s.name}`}
            value={entry.status}
            onChange={(e) => onChange({ ...entry, status: e.target.value as Status })}
            className={SELECT}
          >
            {LIST_STATUSES.map((st) => (
              <option key={st} value={st}>
                {STATUS_LABEL[st]}
              </option>
            ))}
          </select>
        </div>
      </div>
    </li>
  );
}

export function ListPanel({
  rec,
  list,
  setList,
  say,
  onPreset,
  onOpen,
  searchId,
  addNote,
}: {
  rec: AnimeRec;
  list: Entry[];
  /** Replace the list; `added` names a show that was just added. */
  setList: (next: Entry[], why: string, added?: number) => void;
  /** Announce a message when nothing changes. */
  say: (msg: string) => void;
  onPreset: (name: string, entries: Entry[]) => void;
  onOpen: (i: number) => void;
  searchId?: string;
  addNote?: AddNote | null;
}) {
  const headingId = useId();
  // A long imported list renders its newest ROW_CAP rows until the reader asks for the rest.
  const [showAll, setShowAll] = useState(false);
  const rows = showAll ? list : list.slice(0, ROW_CAP);
  const add = (i: number) => {
    const s = rec.shows[i];
    if (list.some((e) => e.i === i)) {
      say(`${s.name} is already on your list.`);
      return;
    }
    setList([{ i, status: "completed", score: 8 }, ...list], `Added ${s.name} as completed, scored 8.`, i);
  };
  return (
    <div className="flex min-h-0 flex-col gap-3 lg:h-0 lg:min-h-full">
      <div className="flex items-baseline justify-between gap-2">
        <h3 id={headingId} className="mt-0 font-display text-[1.15rem] font-bold">
          Your list <span className="num text-[0.9rem] font-medium text-ink-soft">({list.length})</span>
        </h3>
        <button
          type="button"
          onClick={() => setList([], "Cleared your list.")}
          disabled={list.length === 0}
          className="h-7 rounded-full border-[2px] border-ink px-2.5 text-[0.78rem] font-bold transition-colors hover:bg-sun-tint disabled:cursor-not-allowed disabled:border-ink-faint disabled:text-ink-soft disabled:hover:bg-transparent"
        >
          Clear
        </button>
      </div>
      <SearchBox rec={rec} list={list} onAdd={add} inputId={searchId} note={addNote} />
      {list.length > 0 ? (
        <ul aria-labelledby={headingId} className="list-none [&>li]:mt-0 -mx-1 min-h-[120px] flex-1 overflow-y-auto px-1 lg:min-h-0">
          {rows.map((e, k) => (
            <ListRow
              key={e.i}
              rec={rec}
              entry={e}
              onOpen={() => onOpen(e.i)}
              onChange={(next) => {
                const copy = list.slice();
                copy[k] = next;
                const s = rec.shows[e.i].name;
                setList(copy, next.status !== e.status ? `${s} marked ${STATUS_LABEL[next.status]?.toLowerCase()}.` : `${s} scored ${next.score || "none"}.`);
              }}
              onRemove={() => setList(list.filter((x) => x.i !== e.i), `Removed ${rec.shows[e.i].name}.`)}
            />
          ))}
          {rows.length < list.length && (
            <li className="py-2 text-center">
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className="h-8 rounded-full border-[2px] border-ink px-4 text-[0.8rem] font-bold whitespace-nowrap transition-colors hover:bg-sun-tint"
              >
                Show all {fmt(list.length)} shows
              </button>
              <p className="mt-1 text-[0.74rem] leading-snug text-ink-soft">The two-tower reads the newest {fmt(ROW_CAP)}.</p>
            </li>
          )}
          {/* fade at the bottom edge when the list scrolls */}
          <li aria-hidden="true" className="pointer-events-none sticky bottom-0 h-5" style={{ background: "linear-gradient(to top, var(--color-paper), transparent)" }} />
        </ul>
      ) : (
        <p className="flex-1 rounded-[var(--radius-kit)] border-[2.5px] border-dashed border-ink-faint p-3 text-[0.86rem] text-ink-soft">
          Your list is empty. Search for a show above or start from a taste profile.
        </p>
      )}
      <div className="border-t-[1.5px] border-ink-faint pt-3">
        <PresetChips rec={rec} list={list} onPick={onPreset} />
        <MalImport rec={rec} setList={setList} />
      </div>
    </div>
  );
}
