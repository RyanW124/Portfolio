"use client";
/**
 * Shared pieces of the anime recommender demos: model loading, genre groups and their
 * colours, cover art with a placeholder, small formatters and the view tabs.
 */
import { useEffect, useRef, useState } from "react";
import { loadAnimeRec, type AnimeRec, type Entry, type ModelName, type Show, type Status } from "@/lib/animerec/engine";

// ---------------------------------------------------------------- loading

export type LoadState =
  | { status: "loading"; rec?: undefined; error?: undefined }
  | { status: "ready"; rec: AnimeRec; error?: undefined }
  | { status: "error"; rec?: undefined; error: string };

/**
 * Loads the model (about 3 MB) once `active` has been true; a failed load can be retried.
 * loadAnimeRec caches the promise, so every demo on a page shares one download.
 */
export function useAnimeRec(active = true) {
  const [started, setStarted] = useState(active);
  if (active && !started) setStarted(true);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<LoadState>({ status: "loading" });
  useEffect(() => {
    if (!started) return;
    let live = true;
    loadAnimeRec().then(
      (rec) => live && setState({ status: "ready", rec }),
      (e: unknown) => live && setState({ status: "error", error: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      live = false;
    };
  }, [started, attempt]);
  const retry = () => {
    setState({ status: "loading" });
    setAttempt((a) => a + 1);
  };
  return { ...state, retry };
}

// ---------------------------------------------------------------- genre groups

/**
 * Ten genre groups for colouring the map, checked in this order (the most specific first),
 * so a fantasy romance counts as romance and an action comedy as comedy. The rest is "Other".
 */
export const GROUPS: { name: string; color: string; genres: string[] }[] = [
  { name: "Sports", color: "#c98f00", genres: ["Sports", "Team Sports", "Combat Sports", "Racing"] },
  { name: "Sci-fi & mecha", color: "#12a4b6", genres: ["Mecha", "Sci-Fi", "Space"] },
  { name: "Horror", color: "#a3261a", genres: ["Horror", "Gore", "Vampire"] },
  { name: "Mystery & thriller", color: "#3a2178", genres: ["Mystery", "Suspense", "Psychological", "Detective"] },
  { name: "Romance", color: "#ff8fb1", genres: ["Romance", "Love Polygon", "Love Status Quo", "Boys Love", "Girls Love"] },
  { name: "Slice of life", color: "#3dbe8b", genres: ["Slice of Life", "Iyashikei", "CGDCT"] },
  { name: "Fantasy", color: "#2457e0", genres: ["Fantasy", "Isekai", "Supernatural", "Mythology"] },
  { name: "Comedy", color: "#ffc93c", genres: ["Comedy", "Gag Humor", "Parody"] },
  { name: "Drama", color: "#8a5cf0", genres: ["Drama"] },
  { name: "Action & adventure", color: "#ff5a47", genres: ["Action", "Adventure"] },
];
export const OTHER = { name: "Other", color: "#c9cedc" };
export const OTHER_GROUP = 255;

const groupCache = new WeakMap<AnimeRec, Uint8Array>();
/** Group index of every show (OTHER_GROUP when none applies), computed once per model. */
export function showGroups(rec: AnimeRec): Uint8Array {
  let g = groupCache.get(rec);
  if (!g) {
    g = new Uint8Array(rec.shows.length).fill(OTHER_GROUP);
    for (const s of rec.shows) {
      const k = GROUPS.findIndex((grp) => grp.genres.some((x) => s.genres.includes(x)));
      if (k >= 0) g[s.i] = k;
    }
    groupCache.set(rec, g);
  }
  return g;
}
export const groupOf = (rec: AnimeRec, i: number) => {
  const k = showGroups(rec)[i];
  return k === OTHER_GROUP ? OTHER : GROUPS[k];
};

// ---------------------------------------------------------------- formatting

const TYPE_LABEL: Record<string, string> = {
  tv: "TV",
  movie: "Movie",
  ova: "OVA",
  ona: "ONA",
  special: "Special",
  tv_special: "TV special",
  music: "Music",
  pv: "PV",
  cm: "CM",
};
export const typeLabel = (t: string) => TYPE_LABEL[t] ?? t.toUpperCase();
export const epsLabel = (n: number) => (n > 0 ? `${n} ep${n === 1 ? "" : "s"}` : "");
/** "2011 · TV · 24 eps" (parts that are unknown are left out). */
export const metaLine = (s: Show) => [s.year > 0 ? String(s.year) : "", typeLabel(s.type), epsLabel(s.eps)].filter(Boolean).join(" · ");
export const fmtMembers = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));
export const fmtScore = (x: number) => (x > 0 ? x.toFixed(2) : "–");

export const MODEL_NAME: Record<ModelName, string> = { two_tower: "Two-tower", ease: "EASE" };

export const STATUS_LABEL: Record<Status, string> = {
  completed: "Completed",
  watching: "Watching",
  on_hold: "On hold",
  dropped: "Dropped",
  plan_to_watch: "Plan to watch",
};
export const LIST_STATUSES: Status[] = ["completed", "watching", "on_hold", "dropped", "plan_to_watch"];

/** Whether a list entry reads as "liked" (the engine's rule for picking the because-entry). */
export const liked = (e: Entry) => e.status !== "dropped" && e.status !== "plan_to_watch" && (e.score === 0 || e.score >= 6);

/** "Because you liked X" for a recommendation, worded by how the list entry was rated. */
export function becauseText(rec: AnimeRec, list: Entry[], because: number | null, similarTo = false): { lead: string; name: string } | null {
  if (because === null) return null;
  const name = rec.shows[because].name;
  if (similarTo) return { lead: "Like", name };
  const e = list.find((x) => x.i === because);
  return { lead: e && !liked(e) ? "Near" : "Because you liked", name };
}

// ---------------------------------------------------------------- cover art

const initials = (s: string) =>
  s
    .split(/[\s:;,.!?\-–]+/)
    .filter((w) => /^\p{L}/u.test(w))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");

/**
 * A show's cover from MyAnimeList (lazy loaded), or a tinted card with its initials when
 * there is none or it fails to load. Decorative by default (alt = "").
 */
export function Cover({
  show,
  rec,
  className = "",
  alt = "",
  frame = true,
}: {
  show: Show;
  rec: AnimeRec;
  className?: string;
  alt?: string;
  /** Draw the thin ink outline (off when the parent already frames the cover). */
  frame?: boolean;
}) {
  const edge = frame ? "border-[1.5px] border-ink" : "";
  const [failed, setFailed] = useState<string | null>(null);
  const color = groupOf(rec, show.i).color;
  if (!show.img || failed === show.img) {
    return (
      <span
        role={alt ? "img" : undefined}
        aria-label={alt || undefined}
        aria-hidden={alt ? undefined : true}
        className={`grid place-items-center overflow-hidden ${edge} font-display font-extrabold text-ink ${className}`}
        style={{ background: `color-mix(in srgb, ${color} 35%, white)` }}
      >
        <span className="text-[1.05rem] leading-none">{initials(show.name) || "?"}</span>
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={show.img}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(show.img)}
      className={`${edge} object-cover ${className}`}
      style={{ background: `color-mix(in srgb, ${color} 25%, white)` }}
    />
  );
}

// ---------------------------------------------------------------- view tabs

/** A tablist in the kit's segmented-pill look, with arrow-key movement (as in the bandit demo). */
export function ViewTabs<T extends string>({
  label,
  value,
  options,
  onChange,
  ids,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  ids: (v: T) => { tab: string; panel: string };
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (ev: React.KeyboardEvent, i: number) => {
    const n = options.length;
    const to = ev.key === "ArrowRight" ? (i + 1) % n : ev.key === "ArrowLeft" ? (i - 1 + n) % n : ev.key === "Home" ? 0 : ev.key === "End" ? n - 1 : -1;
    if (to < 0) return;
    ev.preventDefault();
    onChange(options[to].value);
    refs.current[to]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className="inline-flex h-10 items-center rounded-full border-[2.5px] border-ink bg-paper p-[3px]">
      {options.map((t, i) => {
        const on = t.value === value;
        return (
          <button
            key={t.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            id={ids(t.value).tab}
            type="button"
            role="tab"
            aria-selected={on}
            aria-controls={ids(t.value).panel}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.value)}
            onKeyDown={(ev) => onKey(ev, i)}
            className={[
              "inline-flex h-full items-center rounded-full px-3 text-[0.9rem] font-bold whitespace-nowrap transition-colors",
              on ? "bg-ink text-paper" : "hover:bg-sun-tint",
            ].join(" ")}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

/** Small round icon-ish button used on the map and in panels (32px, ink outline). */
export function RoundButton({ label, onClick, children, className = "" }: { label: string; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`grid size-8 shrink-0 place-items-center rounded-full border-[2.5px] border-ink bg-paper text-[1.05rem] leading-none font-bold transition-colors hover:bg-sun-tint ${className}`}
    >
      {children}
    </button>
  );
}
