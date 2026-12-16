/**
 * Shared pieces of the two static ViT-UCB figures (the round diagram and the testing strip):
 * step badges, connector arrows and the authored icon set. Everything here is decorative and
 * aria-hidden; each figure carries its own plain-language text alternative.
 */
import { ink } from "@/lib/colors";

/** Thin kit card used for steps and stages (2.5px ink outline, 6px corners). */
export const CARD = "rounded-[var(--radius-kit)] border-[2.5px] border-ink bg-paper";

/** Frozen weights: faint ink, the kit's "not active" colour. */
export const FROZEN = ink.faint;
/** Trainable adapters: sun. */
export const TRAINS = ink.sun;
/** The prediction f: cobalt. */
export const PRED = ink.classA;
/** The exploration bonus: mint. */
export const BONUS = ink.mint;

/** Round step number in a sun badge, as in the bandit demo's "One round". */
export function StepBadge({ n, size = "md" }: { n: number | string; size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden="true"
      className={[
        "num grid shrink-0 place-items-center rounded-full border-[2.5px] border-ink bg-sun font-bold",
        size === "sm" ? "size-6 text-[0.75rem]" : "size-7 text-[0.82rem]",
      ].join(" ")}
    >
      {n}
    </span>
  );
}

/** Filled arrowhead pointing right, 9 by 14. */
function HeadRight() {
  return (
    <svg width="9" height="14" viewBox="0 0 9 14" className="block shrink-0" aria-hidden="true">
      <path d="M0 1.2 L8.6 7 L0 12.8 Z" fill={ink.ink} />
    </svg>
  );
}

/** A horizontal arrow from `left` to `right` (CSS lengths inside a positioned box), centred on `top`. */
export function HArrow({ left = "0px", right = "0px", top = "50%" }: { left?: string; right?: string; top?: string }) {
  return (
    <span aria-hidden="true" className="absolute flex -translate-y-1/2 items-center" style={{ left, right, top }}>
      <span className="h-[2.5px] flex-1 bg-ink" />
      <HeadRight />
    </span>
  );
}

/** A plain horizontal line (no head), for the forks and merges. */
export function HLine({ left = "0px", right = "0px", top = "50%" }: { left?: string; right?: string; top?: string }) {
  return <span aria-hidden="true" className="absolute h-[2.5px] -translate-y-1/2 bg-ink" style={{ left, right, top }} />;
}

/** A vertical arrow of fixed length, centred in its box; `up` flips it. */
export function VArrow({ up = false, length = 28 }: { up?: boolean; length?: number }) {
  return (
    <svg width="14" height={length} viewBox={`0 0 14 ${length}`} className="block shrink-0" aria-hidden="true">
      {up ? (
        <>
          <path d="M1.2 9 L7 0.4 L12.8 9 Z" fill={ink.ink} />
          <rect x={5.75} y={8} width={2.5} height={length - 8} fill={ink.ink} />
        </>
      ) : (
        <>
          <rect x={5.75} y={0} width={2.5} height={length - 8} fill={ink.ink} />
          <path d={`M1.2 ${length - 9} L7 ${length - 0.4} L12.8 ${length - 9} Z`} fill={ink.ink} />
        </>
      )}
    </svg>
  );
}

/* ------------------------------------------------------------------ icons (24px grid, 2.5px round strokes) */

const ICONS = {
  audit: (
    <>
      <circle cx="10" cy="10" r="6.5" />
      <path d="M15 15l5.5 5.5" />
      <path d="M6.6 12.4l2.3-2.6 1.8 1.6 1.9-2.2" />
    </>
  ),
  planted: (
    <>
      <path d="M4.5 20.5h15" />
      <path d="M12 20.5v-8" />
      <path d="M12 12.5c0-3.6-2.4-6.2-6.5-6.2 0 3.6 2.4 6.2 6.5 6.2z" />
      <path d="M12 15c0-3 2-5.2 5.6-5.2 0 3-2 5.2-5.6 5.2z" />
    </>
  ),
  pilot: (
    <>
      <path d="M2.5 20.5h19" />
      <path d="M3 20c4.2 0 5.2-14 9-14s4.8 14 9 14" />
    </>
  ),
  tuning: (
    <>
      <path d="M4 6h16M4 12h16M4 18h16" />
      <circle cx="9" cy="6" r="2.2" fill="#fff" />
      <circle cx="15.5" cy="12" r="2.2" fill="#fff" />
      <circle cx="7.5" cy="18" r="2.2" fill="#fff" />
    </>
  ),
  freeze: (
    <>
      <rect x="5.5" y="10.5" width="13" height="10" rx="1.6" />
      <path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3" />
      <path d="M12 14.5v2.5" />
    </>
  ),
  runs: <path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3M7.5 15h9" />,
  analysis: (
    <>
      <path d="M10.5 6.5h9.5M10.5 12h9.5M10.5 17.5h9.5" />
      <path d="M3.8 6.6l1.5 1.5 2.6-2.8M3.8 12.1l1.5 1.5 2.6-2.8M3.8 17.6l1.5 1.5 2.6-2.8" />
    </>
  ),
  trace: (
    <>
      <path d="M2.5 9c2.4-3.6 4.6-3.6 7 0s4.6 3.6 7 0 3.6-3.6 5 -1.6" />
      <path d="M2.5 16c2.4-3.6 4.6-3.6 7 0s4.6 3.6 7 0 3.6-3.6 5 -1.6" />
    </>
  ),
  ladder: <path d="M7 3v18M17 3v18M7 7.5h10M7 12h10M7 16.5h10" />,
  person: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20.5c.9-3.6 3.9-6 7.5-6s6.6 2.4 7.5 6" />,
  gap: (
    <>
      <path d="M4 16.5L16.5 4l3.5 3.5L7.5 20z" />
      <path d="M9 11.5l1.6 1.6M12 8.5l1.6 1.6M6 14.5l1.6 1.6" />
    </>
  ),
} as const;

export type KitIconName = keyof typeof ICONS;

export function KitIcon({ name, size = 22 }: { name: KitIconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={ink.ink}
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="block shrink-0"
    >
      {ICONS[name]}
    </svg>
  );
}
