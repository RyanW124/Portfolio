"use client";
/**
 * Details of one show, opened from a card, a list row or a map dot: cover, facts, why it was
 * picked, an add/remove action and its nearest neighbours by item vector (similar()).
 */
import { useEffect, useId, useMemo, useRef } from "react";
import type { AnimeRec, Entry, Rec } from "@/lib/animerec/engine";
import { Cover, RoundButton, becauseText, epsLabel, fmtMembers, fmtScore, groupOf, typeLabel } from "./shared";

export function ShowDetails({
  rec,
  i,
  list,
  picks,
  modelName,
  reduced,
  onClose,
  onOpen,
  onAdd,
  onRemove,
}: {
  rec: AnimeRec;
  i: number;
  list: Entry[];
  picks: Rec[];
  modelName: string;
  reduced: boolean;
  onClose: () => void;
  onOpen: (i: number) => void;
  onAdd: (i: number) => void;
  onRemove: (i: number) => void;
}) {
  const s = rec.shows[i];
  const similar = useMemo(() => rec.similar(i, 6), [rec, i]);
  const rank = picks.findIndex((r) => r.i === i);
  const why = rank >= 0 ? becauseText(rec, list, picks[rank].because) : null;
  const onList = list.some((e) => e.i === i);
  const g = groupOf(rec, i);
  const panelRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  const titleId = `${useId()}-title`;

  // Focus the title whenever a show opens, so screen readers hear it.
  useEffect(() => {
    headRef.current?.focus({ preventScroll: true });
  }, [i]);
  useEffect(() => {
    if (reduced) return;
    panelRef.current?.animate(
      [
        { transform: "translateX(24px)", opacity: 0 },
        { transform: "none", opacity: 1 },
      ],
      { duration: 200, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
    );
  }, [reduced]);

  const facts = [
    s.year > 0 ? `${s.season ? s.season[0].toUpperCase() + s.season.slice(1) + " " : ""}${s.year}` : "",
    typeLabel(s.type),
    epsLabel(s.eps),
  ].filter(Boolean);

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
      className="absolute inset-y-0 right-0 z-20 flex w-full flex-col overflow-y-auto border-ink bg-paper sm:w-[380px] sm:border-l-[3px]"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b-[2.5px] border-ink bg-board px-3 py-2">
        <span className="text-[0.8rem] font-bold text-ink-soft">{rank >= 0 ? `${modelName} pick #${rank + 1}` : onList ? "On your list" : "Show details"}</span>
        <RoundButton label="Close details" onClick={onClose}>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </RoundButton>
      </div>
      <div className="flex gap-3.5 p-3.5">
        <Cover show={s} rec={rec} className="h-[150px] w-[106px] shrink-0 rounded-[4px]" alt={`Cover of ${s.name}`} />
        <div className="min-w-0">
          <h4 ref={headRef} tabIndex={-1} id={titleId} className="font-display text-[1.2rem] leading-tight font-bold">
            {s.name}
          </h4>
          {s.en && s.title !== s.en && <p className="mt-0.5 text-[0.8rem] text-ink-soft italic">{s.title}</p>}
          <p className="mt-1.5 text-[0.82rem] text-ink-soft">{facts.join(" · ")}</p>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[0.82rem]">
            <dt className="text-ink-soft">MAL score</dt>
            <dd className="num font-medium">{fmtScore(s.score)}</dd>
            <dt className="text-ink-soft">Members</dt>
            <dd className="num font-medium">{fmtMembers(s.members)}</dd>
            <dt className="text-ink-soft">Map group</dt>
            <dd className="flex items-center gap-1.5">
              <span aria-hidden="true" className="inline-block size-2.5 rounded-full border border-ink" style={{ background: g.color }} />
              {g.name}
            </dd>
          </dl>
        </div>
      </div>
      {s.genres.length > 0 && (
        <ul aria-label="Genres and themes" className="m-0 list-none [&>li]:mt-0 flex flex-wrap gap-1 px-3.5">
          {s.genres.map((x) => (
            <li key={x} className="rounded-full border-[1.5px] border-ink-faint px-2 text-[0.74rem] font-bold">
              {x}
            </li>
          ))}
        </ul>
      )}
      {why && (
        <p className="mx-3.5 mt-3 rounded-[var(--radius-kit)] bg-mint-tint px-3 py-2 text-[0.84rem]">
          {why.lead} <b>{why.name}</b>
          {why.lead === "Because you liked" ? "." : " on your list."}
        </p>
      )}
      <div className="px-3.5 pt-3">
        {onList ? (
          <button
            type="button"
            onClick={() => onRemove(i)}
            className="inline-flex h-10 items-center gap-2 rounded-full border-[2.5px] border-ink bg-paper px-4 text-[0.92rem] font-bold transition-colors hover:bg-sun-tint"
          >
            Remove from my list
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onAdd(i)}
            className="inline-flex h-10 items-center gap-2 rounded-full border-[2.5px] border-ink bg-paper px-4 text-[0.92rem] font-bold transition-colors hover:bg-sun-tint"
          >
            <span aria-hidden="true" className="text-[1.1rem] leading-none">+</span> Add to my list
          </button>
        )}
        {!onList && <p className="mt-1.5 text-[0.76rem] text-ink-soft">Adds it as completed with a score of 8. The picks update at once.</p>}
      </div>
      <div className="mt-4 border-t-[2.5px] border-ink px-3.5 pt-3 pb-4">
        <p className="text-[0.86rem] font-bold">Closest shows in the model&rsquo;s item space</p>
        <p className="mb-2 text-[0.76rem] text-ink-soft">Cosine similarity of the two-tower item vectors.</p>
        <ul className="m-0 list-none [&>li]:mt-0 p-0 grid grid-cols-3 gap-2">
          {similar.map((r) => {
            const t = rec.shows[r.i];
            return (
              <li key={r.i} className="min-w-0">
                <button type="button" onClick={() => onOpen(r.i)} className="group block w-full text-left" aria-label={`${t.name}, similarity ${r.score.toFixed(2)}`}>
                  <Cover show={t} rec={rec} className="aspect-[5/7] w-full rounded-[4px]" />
                  <span className="mt-1 line-clamp-2 text-[0.74rem] leading-tight font-bold group-hover:underline">{t.name}</span>
                  <span className="num block text-[0.7rem] text-ink-soft">{r.score.toFixed(2)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
