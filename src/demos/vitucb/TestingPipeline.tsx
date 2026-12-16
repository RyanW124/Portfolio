"use client";
/**
 * "How it is being tested": the order of the testing design, as seven stages plus four
 * annotations for checks that run through it. Wide frames (container 56rem and up) lay the
 * stages out in two rows, the four stages before the freeze and then the freeze and the two
 * after it, joined by a connector that wraps from the end of row one to the start of row two.
 * Narrower frames stack every stage top to bottom with a down arrow between each pair.
 *
 * Design only, by the owner's rule: no status, no results, no progress marker. Every stage is
 * drawn the same way so none reads as "current".
 */
import { CARD, HArrow, HLine, KitIcon, StepBadge, VArrow, type KitIconName } from "./parts";

type Phase = "before" | "freeze" | "after";

const PHASE_LABEL: Record<Phase, string> = {
  before: "Before the freeze",
  freeze: "The freeze",
  after: "After the freeze",
};

type Stage = { title: string; icon: KitIconName; phase: Phase; line: string };

/** Row one: everything before the freeze, in running order. */
const BEFORE: Stage[] = [
  {
    title: "Planted-bandit gate",
    icon: "planted",
    phase: "before",
    line: "Rewards are planted exactly in the tangent model, so the confidence band must hold as often as the theory says, or everything stops.",
  },
  {
    title: "Headroom audit",
    icon: "audit",
    phase: "before",
    line: "Checks that each environment really depends on the image, with permuted-label and trivial-feature controls and leak checks.",
  },
  {
    title: "Power pilot",
    icon: "pilot",
    phase: "before",
    line: "A pilot on development environments sets how many paired runs each test needs.",
  },
  {
    title: "Leakage-free tuning",
    icon: "tuning",
    phase: "before",
    line: "Tuned only on development environments that are never evaluated, with the same trial budget for every method.",
  },
];

/** Row two: the freeze and what follows it. */
const AFTER: Stage[] = [
  {
    title: "Pre-registration freeze",
    icon: "freeze",
    phase: "freeze",
    line: "Hypotheses, decision rules and the analysis code are fixed in writing before the main runs.",
  },
  {
    title: "Confirmatory runs",
    icon: "runs",
    phase: "after",
    line: "Each confirmatory family is tested with false positives controlled. Every method sees the same contexts and noise.",
  },
  {
    title: "Analysis",
    icon: "analysis",
    phase: "after",
    line: "The frozen code applies the pre-registered rules. Everything else is labelled exploratory.",
  },
];

const NOTES: { title: string; icon: KitIconName; where: string; line: string }[] = [
  {
    title: "Baseline trace check",
    icon: "trace",
    where: "before the freeze",
    line: "The CNN-UCB port and its authors’ code run from identical seeds, and their per-round predictions, bonuses and actions are compared.",
  },
  {
    title: "Matched ablation ladder",
    icon: "ladder",
    where: "after the freeze",
    line: "Matched controls separate the pretrained features, the adaptation and the bonus.",
  },
  {
    title: "Real-feedback environment",
    icon: "person",
    where: "after the freeze, exploratory",
    line: "One environment returns recorded human quality ratings of photos (KonIQ-10k).",
  },
  {
    title: "Analysed vs implemented",
    icon: "gap",
    where: "after the freeze, descriptive",
    line: "The algorithm from the proof runs next to the practical one, and the gap between them is measured.",
  },
];

/* Wide-layout geometry. Tailwind needs literal class names, so the breakpoint is spelled out
   as @min-[56rem] in each class below. */

/** Centre of the last of four equal columns with 24px gaps, from the left edge of row one. */
const ROW1_LAST = "calc(100% - (100% - 72px) / 8)";
/** Distance from that centre to the right edge. */
const ROW1_LAST_FROM_RIGHT = "calc((100% - 72px) / 8)";
/** The wrap connector's lane in the left gutter, just outside both rows. */
const GUTTER = -16;
/** Half the 40px gap between the rows: where the connector runs back along the gap. */
const HALF_GAP = 20;
/** Where the connector enters stage 5: the bracket row (36px), the card's border and padding, half a badge. */
const ENTRY = 36 + 2.5 + 14 + 14;
/** Half the line width, so joined segments meet without a notch. */
const HW = 1.25;

/** Right-pointing arrow in the 24px gap after a stage (wide rows only). */
function GapArrow() {
  return (
    <span aria-hidden="true" className="absolute top-1/2 -right-[19px] z-10 hidden size-[14px] -translate-y-1/2 @min-[56rem]:block">
      <svg viewBox="0 0 14 14" className="block size-full">
        <path d="M2 7h9M7.5 3l4 4-4 4" fill="none" stroke="#1b2440" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

/** A vertical ink line from `top` to `bottom` (CSS lengths inside a positioned box), centred on `left`. */
function VLine({ left, top, bottom }: { left: string; top: string; bottom: string }) {
  return <span aria-hidden="true" className="absolute w-[2.5px] -translate-x-1/2 bg-ink" style={{ left, top, bottom }} />;
}

/** Phase bracket over a run of stages (wide rows only): 28px, plus its 8px margin below. */
function Bracket({ label }: { label: string }) {
  return (
    <div className="min-w-0">
      <p className="h-4 text-[0.78rem] leading-4 font-bold whitespace-nowrap text-ink-soft">{label}</p>
      <div className="mt-1 h-2 rounded-t-[4px] border-x-[2px] border-t-[2px] border-ink" />
    </div>
  );
}

function StageCard({ s, n, last }: { s: Stage; n: number; last: boolean }) {
  return (
    <li className={`${CARD} relative flex min-w-0 flex-col p-3.5`}>
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2.5">
        <StepBadge n={n} />
        <div className="min-w-0 pt-1">
          {/* Wide rows carry the phase on their brackets; the stacked column says it on each card. */}
          <p className="text-[0.75rem] font-bold leading-tight text-ink-soft @min-[56rem]:sr-only">{PHASE_LABEL[s.phase]}</p>
          <p className="font-bold leading-tight">{s.title}</p>
        </div>
        <span className="pt-0.5">
          <KitIcon name={s.icon} />
        </span>
      </div>
      <p className="mt-1.5 text-[0.86rem] leading-snug text-ink-soft">{s.line}</p>

      {!last && (
        <>
          {/* Stacked: down to the next card. Wide: across to the next card in the row. */}
          <span aria-hidden="true" className="absolute -bottom-[29px] left-1/2 -translate-x-1/2 @min-[56rem]:hidden">
            <VArrow length={26} />
          </span>
          <GapArrow />
        </>
      )}
    </li>
  );
}

export default function TestingPipeline() {
  return (
    <figure aria-label="How ViT-UCB is being tested: the stages of the testing design, in order" className="@container m-0 bg-paper text-[0.95rem] leading-snug">
      {/* Title band. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b-[3px] border-ink bg-cobalt-tint px-4 py-3 @2xl:px-6">
        <p className="font-display text-[1.08rem] font-bold">The testing design, in order</p>
        <p className="text-[0.86rem] text-ink-soft">From the first gate to the final analysis, with the checks built in alongside.</p>
      </div>

      <div className="px-4 py-5 @2xl:px-6 @2xl:py-6">
        {/* Row one: before the freeze. */}
        <div aria-hidden="true" className="hidden @min-[56rem]:mb-2 @min-[56rem]:block">
          <Bracket label={PHASE_LABEL.before} />
        </div>
        <ol className="m-0 grid list-none gap-x-6 gap-y-8 p-0 [&_li]:mt-0 @min-[56rem]:grid-cols-4">
          {BEFORE.map((s, i) => (
            <StageCard key={s.title} s={s} n={i + 1} last={i === BEFORE.length - 1} />
          ))}
        </ol>

        {/* Between the rows. Stacked: a plain down arrow. Wide: down from stage 4, then back along the gap to the gutter. */}
        <div aria-hidden="true" className="relative flex h-8 items-center justify-center @min-[56rem]:block @min-[56rem]:h-10">
          <span className="@min-[56rem]:hidden">
            <VArrow length={26} />
          </span>
          <span className="absolute inset-0 hidden @min-[56rem]:block">
            <VLine left={ROW1_LAST} top="0px" bottom={`calc(50% - ${HW}px)`} />
            <HLine left={`${GUTTER - HW}px`} right={`calc(${ROW1_LAST_FROM_RIGHT} - ${HW}px)`} />
          </span>
        </div>

        {/* Row two: the freeze, then after it. The connector comes down the gutter and enters stage 5. */}
        <div className="relative">
          <span aria-hidden="true" className="hidden @min-[56rem]:block">
            <VLine left={`${GUTTER}px`} top={`${-HALF_GAP - HW}px`} bottom={`calc(100% - ${ENTRY + HW}px)`} />
            <HArrow left={`${GUTTER - HW}px`} right="calc(100% - 1px)" top={`${ENTRY}px`} />
          </span>
          <div aria-hidden="true" className="hidden gap-x-6 @min-[56rem]:mb-2 @min-[56rem]:grid @min-[56rem]:grid-cols-3">
            <Bracket label={PHASE_LABEL.freeze} />
            <div className="col-span-2 min-w-0">
              <Bracket label={PHASE_LABEL.after} />
            </div>
          </div>
          <ol start={BEFORE.length + 1} className="m-0 grid list-none gap-x-6 gap-y-8 p-0 [&_li]:mt-0 @min-[56rem]:grid-cols-3">
            {AFTER.map((s, i) => (
              <StageCard key={s.title} s={s} n={BEFORE.length + i + 1} last={i === AFTER.length - 1} />
            ))}
          </ol>
        </div>

        {/* Annotations: checks that run through the stages. */}
        <div className="mt-6 border-t-[1.5px] border-ink-faint pt-5">
          <p className="mb-3 font-bold">Also built into the design</p>
          <ul className="m-0 grid list-none gap-3 p-0 [&_li]:mt-0 @xl:grid-cols-2 @min-[60rem]:grid-cols-4">
            {NOTES.map((n) => (
              <li key={n.title} className="flex min-w-0 flex-col rounded-[var(--radius-kit)] border-[2.5px] border-ink bg-board p-3">
                <div className="flex items-start gap-2.5">
                  <KitIcon name={n.icon} size={20} />
                  <p className="min-w-0 font-bold leading-tight">{n.title}</p>
                </div>
                <p className="mt-1.5 text-[0.84rem] leading-snug text-ink-soft">{n.line}</p>
                <p className="mt-auto pt-2">
                  <span className="inline-flex h-6 items-center rounded-full border-[2px] border-ink bg-paper px-2 text-[0.72rem] font-bold">
                    {n.where}
                  </span>
                </p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </figure>
  );
}
