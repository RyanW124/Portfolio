"use client";
/**
 * "One round of ViT-UCB": a static diagram of a single round of the algorithm as it is analysed.
 * Candidates -> frozen ViT with LoRA (prediction) and, in parallel, the tangent-feature bonus ->
 * the UCB score and the arg-max pick -> one noisy reward -> the two updates -> round t+1.
 *
 * Method only: no numbers, no results. The drawing is aria-hidden; screen readers get the
 * ordered list of steps at the end. Wide frames lay the round out as a loop (container query
 * at 56rem); narrow ones stack it top to bottom.
 */
import { ink } from "@/lib/colors";
import { Tex } from "@/components/Tex";
import { BONUS, CARD, FROZEN, HArrow, HLine, PRED, StepBadge, TRAINS, VArrow } from "./parts";

/* ------------------------------------------------------------------ small drawings */

/** SVG math labels set in KaTeX's math italic, so they match the formulas beside them. */
const MATH = { fontFamily: "KaTeX_Math, 'Times New Roman', serif", fontStyle: "italic" } as const;

/** One candidate image: a framed landscape glyph. */
function Tile({ x, y, s, strong = false }: { x: number; y: number; s: number; strong?: boolean }) {
  const k = s / 24;
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x={0} y={0} width={s} height={s} rx={3} fill={strong ? undefined : ink.paper} style={strong ? { fill: "var(--color-cobalt-tint)" } : undefined} stroke={ink.ink} strokeWidth={2} />
      <circle cx={16.5 * k} cy={7.5 * k} r={2.6 * k} fill={ink.sun} stroke={ink.ink} strokeWidth={1.2} />
      <path d={`M${3 * k} ${20 * k} L${9.5 * k} ${12 * k} L${14 * k} ${17 * k} L${16.5 * k} ${14.5 * k} L${21 * k} ${20 * k} Z`} fill={ink.mint} stroke={ink.ink} strokeWidth={1.2} strokeLinejoin="round" />
    </g>
  );
}

function ArtCandidates() {
  return (
    <svg viewBox="0 0 96 40" className="block h-10 w-auto" aria-hidden="true">
      <Tile x={2} y={6} s={28} />
      <Tile x={34} y={6} s={28} />
      <Tile x={66} y={6} s={28} />
    </svg>
  );
}

/** W (frozen, locked) plus s·B·A: B tall and thin (m × r), A short and wide (r × n). */
function ArtLora() {
  return (
    <svg viewBox="0 0 150 66" className="block h-[66px] w-auto" aria-hidden="true">
      <rect x={2} y={4} width={44} height={44} rx={3} fill={FROZEN} stroke={ink.ink} strokeWidth={2} />
      <text x={24} y={32} textAnchor="middle" fontSize={18} fill={ink.ink} style={MATH}>W</text>
      {/* lock */}
      <g transform="translate(34 7)" stroke={ink.ink} strokeWidth={1.4} fill={ink.paper} strokeLinejoin="round">
        <path d="M2 5V3.4a2.6 2.6 0 0 1 5.2 0V5" fill="none" />
        <rect x={0.6} y={5} width={8} height={6} rx={1} />
      </g>
      <text x={58} y={31} textAnchor="middle" fontSize={16} fontWeight={700} fill={ink.ink}>+</text>
      <text x={74} y={31} textAnchor="middle" fontSize={17} fill={ink.ink} style={MATH}>s</text>
      <rect x={84} y={4} width={11} height={44} rx={2} fill={TRAINS} stroke={ink.ink} strokeWidth={2} />
      <text x={89.5} y={64} textAnchor="middle" fontSize={15} fill={ink.ink} style={MATH}>B</text>
      <rect x={100} y={4} width={44} height={11} rx={2} fill={TRAINS} stroke={ink.ink} strokeWidth={2} />
      <text x={122} y={32} textAnchor="middle" fontSize={15} fill={ink.ink} style={MATH}>A</text>
    </svg>
  );
}

/** The confidence ellipse: long where past features rarely point, with a new feature φ along it. */
function ArtTangent() {
  return (
    <svg viewBox="0 0 84 52" className="block h-[52px] w-auto" aria-hidden="true">
      <ellipse cx={36} cy={26} rx={32} ry={11} transform="rotate(-18 36 26)" style={{ fill: "var(--color-mint-tint)" }} stroke={ink.ink} strokeWidth={2} />
      <circle cx={36} cy={26} r={2.4} fill={ink.ink} />
      <path d="M36 26 L60.5 18" stroke={ink.ink} strokeWidth={2.2} strokeLinecap="round" />
      <path d="M57 14.6 L64.2 16.8 L59.2 22.4 Z" fill={ink.ink} />
      <text x={68} y={16} fontSize={16} fill={ink.ink} style={MATH}>ϕ</text>
    </svg>
  );
}

/** Three candidates' scores: prediction (cobalt) plus bonus (mint); the tallest is picked. */
function ArtScore() {
  const base = 50;
  const bars = [
    { f: 22, b: 8 },
    { f: 16, b: 24 },
    { f: 26, b: 6 },
  ];
  const best = 1;
  return (
    <svg viewBox="0 0 84 58" className="block h-[58px] w-auto" aria-hidden="true">
      {bars.map((v, i) => {
        const x = 8 + i * 26;
        return (
          <g key={i}>
            <rect x={x} y={base - v.f} width={16} height={v.f} fill={PRED} stroke={ink.ink} strokeWidth={2} />
            <rect x={x} y={base - v.f - v.b} width={16} height={v.b} fill={BONUS} stroke={ink.ink} strokeWidth={2} />
          </g>
        );
      })}
      <path d={`M${16 + best * 26 - 4.5} 2 h9 l-4.5 6 z`} fill={ink.ink} />
      <line x1={3} x2={81} y1={base + 1} y2={base + 1} stroke={ink.ink} strokeWidth={2.5} strokeLinecap="round" />
    </svg>
  );
}

/** The chosen image and one noisy reward. */
function ArtReward() {
  return (
    <svg viewBox="0 0 74 44" className="block h-11 w-auto" aria-hidden="true">
      <Tile x={2} y={8} s={28} strong />
      <path d="M36 22h10" stroke={ink.ink} strokeWidth={2.2} strokeLinecap="round" />
      <path d="M44.5 18 L50 22 L44.5 26 Z" fill={ink.ink} />
      <g stroke={ink.ink} strokeWidth={2} strokeLinecap="round">
        <line x1={62} x2={62} y1={8} y2={36} />
        <line x1={57.5} x2={66.5} y1={8} y2={8} />
        <line x1={57.5} x2={66.5} y1={36} y2={36} />
      </g>
      <circle cx={62} cy={17} r={5} fill={ink.sun} stroke={ink.ink} strokeWidth={2} />
    </svg>
  );
}

/** Z grows: the ellipse shrinks along the direction just seen. */
function ArtGrowZ() {
  return (
    <svg viewBox="0 0 64 48" className="block h-12 w-auto shrink-0" aria-hidden="true">
      <ellipse cx={32} cy={24} rx={28} ry={10} transform="rotate(-18 32 24)" fill="none" stroke={ink.soft} strokeWidth={1.6} strokeDasharray="3.5 3" />
      <ellipse cx={32} cy={24} rx={14} ry={9.5} transform="rotate(-18 32 24)" style={{ fill: "var(--color-mint-tint)" }} stroke={ink.ink} strokeWidth={2} />
      <circle cx={32} cy={24} r={2.2} fill={ink.ink} />
    </svg>
  );
}

/** Retraining stays inside a ball of radius ρ around the checkpoint θ₀. */
function ArtTrustRegion() {
  return (
    <svg viewBox="0 0 64 48" className="block h-12 w-auto shrink-0" aria-hidden="true">
      <circle cx={30} cy={24} r={20} style={{ fill: "var(--color-sun-tint)" }} stroke={ink.ink} strokeWidth={2} strokeDasharray="4 3" />
      <path d="M30 24 C 36 22, 38 16, 44 13" fill="none" stroke={ink.ink} strokeWidth={2} strokeLinecap="round" />
      <circle cx={30} cy={24} r={3} fill={ink.paper} stroke={ink.ink} strokeWidth={1.8} />
      <circle cx={44.5} cy={12.8} r={3.2} fill={TRAINS} stroke={ink.ink} strokeWidth={1.8} />
      <path d="M30 24 L30 4.5" stroke={ink.soft} strokeWidth={1.4} />
      <text x={27} y={16} textAnchor="end" fontSize={15} fill={ink.ink} style={MATH}>ρ</text>
    </svg>
  );
}

/* ------------------------------------------------------------------ layout pieces */

function Step({
  n,
  title,
  tag,
  art,
  artSide = false,
  children,
  className = "",
}: {
  n: number;
  title: string;
  tag?: { text: string; color: string };
  art?: React.ReactNode;
  /** On the wide loop layout, put the drawing beside the text instead of above it. */
  artSide?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`${CARD} flex min-w-0 flex-col p-3.5 ${className}`}>
      {/* Top-aligned, so badges in one row line up even when a title wraps; pt-1 centres the first line on the badge. */}
      <div className="flex items-start gap-2 font-bold leading-tight">
        <StepBadge n={n} />
        <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pt-1">
          <span>{title}</span>
          {tag && (
            <span className="inline-flex h-5 items-center gap-1 rounded-full border-[1.5px] border-ink px-1.5 text-[0.7rem] font-bold">
              <span className="block size-2 rounded-full border border-ink" style={{ background: tag.color }} />
              {tag.text}
            </span>
          )}
        </p>
      </div>
      <div className={artSide ? "@4xl:mt-3 @4xl:flex @4xl:items-start @4xl:gap-4" : undefined}>
        {art && <div className={`mt-3 shrink-0 ${artSide ? "@4xl:mt-0" : ""}`}>{art}</div>}
        <div className={`mt-2.5 min-w-0 text-[0.86rem] leading-snug text-ink-soft [&_.katex]:whitespace-nowrap [&_.katex]:text-ink ${artSide ? "@4xl:mt-0" : ""}`}>{children}</div>
      </div>
    </div>
  );
}

/** A formula on its own line, scrolling sideways rather than overflowing on very narrow screens. */
function Formula({ tex }: { tex: string }) {
  return (
    <div className="my-1.5 overflow-x-auto overflow-y-hidden py-0.5 text-[0.95rem] text-ink [&_.katex]:whitespace-nowrap">
      <Tex>{tex}</Tex>
    </div>
  );
}

/** Down arrow between stacked steps on narrow frames (hidden once the loop layout takes over). */
function DownConnector() {
  return (
    <div aria-hidden="true" className="flex justify-center py-1.5 @4xl:hidden">
      <VArrow length={22} />
    </div>
  );
}

/** Horizontal connector cells of the wide layout. Lane centres sit a quarter in from each end. */
const LANE_TOP = "calc((100% - 12px) / 4)";
const LANE_BOT = "calc(100% - (100% - 12px) / 4)";

function Fork() {
  return (
    <div aria-hidden="true" className="relative hidden @4xl:block">
      <HLine left="0px" right="50%" />
      <span className="absolute left-1/2 w-[2.5px] -translate-x-1/2 bg-ink" style={{ top: LANE_TOP, bottom: LANE_TOP }} />
      <HArrow left="calc(50% - 1px)" top={LANE_TOP} />
      <HArrow left="calc(50% - 1px)" top={LANE_BOT} />
    </div>
  );
}

function Merge() {
  return (
    <div aria-hidden="true" className="relative hidden @4xl:block">
      <HLine left="0px" right="calc(50% - 1px)" top={LANE_TOP} />
      <HLine left="0px" right="calc(50% - 1px)" top={LANE_BOT} />
      <span className="absolute left-1/2 w-[2.5px] -translate-x-1/2 bg-ink" style={{ top: LANE_TOP, bottom: LANE_TOP }} />
      <HArrow left="calc(50% - 1px)" />
    </div>
  );
}

function Straight() {
  return (
    <div aria-hidden="true" className="relative hidden @4xl:block">
      <HArrow />
    </div>
  );
}

/** Wide layout columns: step 1 · fork · steps 2/3 · merge · step 4 · arrow · step 5. */
const COLS = "@4xl:grid-cols-[minmax(0,0.72fr)_34px_minmax(0,1.9fr)_34px_minmax(0,1.15fr)_34px_minmax(0,0.8fr)]";

const LEGEND = [
  { label: "frozen", color: FROZEN },
  { label: "trains", color: TRAINS },
  { label: "prediction", color: PRED },
  { label: "bonus", color: BONUS },
];

/* ------------------------------------------------------------------ the figure */

export default function RoundDiagram() {
  return (
    <figure aria-label="One round of ViT-UCB" className="@container m-0 bg-paper text-[0.95rem] leading-snug">
      <div aria-hidden="true">
        {/* Title band in the experiment's tint, with the colour key. */}
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b-[3px] border-ink bg-cobalt-tint px-4 py-3 @2xl:px-6">
          <div className="min-w-0">
            <p className="font-display text-[1.08rem] font-bold">One round of ViT-UCB</p>
            <p className="text-[0.86rem] text-ink-soft">
              Round <Tex>t</Tex>, as the algorithm is analysed. Steps 2 and 3 run for every candidate.
            </p>
          </div>
          <ul className="m-0 flex list-none flex-wrap gap-x-3 gap-y-1 p-0 text-[0.8rem] font-bold [&_li]:mt-0">
            {LEGEND.map((l) => (
              <li key={l.label} className="flex items-center gap-1.5">
                <span className="block h-3 w-4 rounded-[4px] border-[1.5px] border-ink" style={{ background: l.color }} />
                {l.label}
              </li>
            ))}
          </ul>
        </div>

        <div className="px-4 py-5 @2xl:px-6 @2xl:py-6">
          <div className={`grid ${COLS}`}>
            <Step n={1} title="Candidates arrive" art={<ArtCandidates />}>
              <Tex>K</Tex> candidate images, <Tex>{"x_{t,1},\\dots,x_{t,K}"}</Tex>. Only one of them will be shown.
            </Step>

            <DownConnector />
            <Fork />

            <div className="grid min-w-0 gap-3 @xl:grid-cols-2 @4xl:grid-cols-1 @4xl:grid-rows-2">
              <Step n={2} title="Predict the reward" tag={{ text: "prediction", color: PRED }} art={<ArtLora />} artSide>
                The pretrained ViT stays frozen. Each query and value matrix of every attention layer gets a low-rank adapter, and only <Tex>A</Tex> and <Tex>B</Tex> train <span className="whitespace-nowrap">(<Tex>B</Tex> starts</span> at zero). A linear head on the class token gives
                <Formula tex={"f(x_{t,a};\\,\\theta_{t-1})"} />
              </Step>
              <Step n={3} title="Measure how unsure it is" tag={{ text: "bonus", color: BONUS }} art={<ArtTangent />} artSide>
                Each image&rsquo;s tangent feature is the gradient at the pretrained checkpoint, <Tex>{"\\phi(x)=\\nabla_\\theta f(x;\\theta_0)"}</Tex>. The bonus is large where past features rarely point:
                <Formula tex={"\\gamma\\sqrt{\\phi(x_{t,a})^{\\top} Z_{t-1}^{-1}\\,\\phi(x_{t,a})}"} />
                <span className="mt-1 block border-t-[1.5px] border-ink-faint pt-1.5 text-[0.78rem]">
                  <Tex>Z</Tex> is kept exact, in dual form: the bonus comes from the Gram matrix of the features played so far.
                </span>
              </Step>
            </div>

            <DownConnector />
            <Merge />

            <Step n={4} title="Score and pick" art={<ArtScore />}>
              Prediction plus bonus, for each candidate:
              <Formula tex={"U_{t,a} = f + \\gamma\\sqrt{\\phi^{\\top} Z_{t-1}^{-1}\\,\\phi}"} />
              Show the image with the highest score,
              <Formula tex={"a_t = \\arg\\max_a U_{t,a}"} />
            </Step>

            <DownConnector />
            <Straight />

            <Step n={5} title="One noisy reward" art={<ArtReward />}>
              A reward <Tex>{"r_t"}</Tex> comes back for the chosen image only: its true reward plus noise. The other <Tex>{"K-1"}</Tex> stay unseen.
            </Step>
          </div>

          {/* Wide: down from step 5 into the update, up from the update to step 1. */}
          <div className={`hidden ${COLS} @4xl:grid`}>
            <div className="flex items-center justify-center gap-2 py-1.5">
              <VArrow up length={30} />
              <span className="text-[0.8rem] font-bold">
                round <Tex>{"t+1"}</Tex>
              </span>
            </div>
            <div className="col-start-7 flex justify-center py-1.5">
              <VArrow length={30} />
            </div>
          </div>
          <DownConnector />

          {/* Step 6: the two updates. */}
          <div className="rounded-[var(--radius-kit)] border-[2.5px] border-ink bg-board p-3.5">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-bold leading-tight">
              <StepBadge n={6} />
              <span>Learn from the new reward</span>
              <span className="font-normal text-ink-soft">two updates, then the next round</span>
            </p>
            <div className="mt-3 grid gap-3 @xl:grid-cols-2">
              <div className={`${CARD} flex min-w-0 flex-col gap-3 p-3 @md:flex-row`}>
                <ArtGrowZ />
                <div className="min-w-0 text-[0.86rem] leading-snug text-ink-soft">
                  <p className="font-bold text-ink">Grow the design matrix</p>
                  <Formula tex={"Z_t = Z_{t-1} + \\phi(x_{t,a_t})\\,\\phi(x_{t,a_t})^{\\top}"} />
                  The bonus shrinks along the direction just seen.
                </div>
              </div>
              <div className={`${CARD} flex min-w-0 flex-col gap-3 p-3 @md:flex-row`}>
                <ArtTrustRegion />
                <div className="min-w-0 text-[0.86rem] leading-snug text-ink-soft">
                  <p className="font-bold text-ink">Retrain the adapters</p>
                  Starting from the checkpoint each round, on all rewards so far, with a regularised squared loss kept inside a trust region around it:
                  <Formula tex={"\\lVert \\theta_t - \\theta_0 \\rVert_2 \\le \\rho"} />
                </div>
              </div>
            </div>
          </div>

          {/* Narrow: the loop closes in words. */}
          <p className="mt-3 flex items-center gap-2 text-[0.86rem] font-bold @4xl:hidden">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={ink.ink} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
              <path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v5h5" />
            </svg>
            <span>
              Then round <Tex>{"t+1"}</Tex> starts again at step 1.
            </span>
          </p>
        </div>
      </div>

      {/* The same round in words, for screen readers. */}
      <ol className="sr-only">
        <li>Candidates arrive: K candidate images for round t. Only one will be shown.</li>
        <li>
          Predict the reward: a frozen pretrained vision transformer reads each image. The query and value matrices of every attention layer carry low-rank adapters, W plus s times B times A, where only A and B train and B starts at zero. A linear head on the class token gives the prediction f of x with the current weights theta t minus 1.
        </li>
        <li>
          In parallel, measure how unsure it is: the tangent feature phi of x is the gradient of the prediction at the pretrained checkpoint theta 0. The bonus is gamma times the square root of phi transposed, times the inverse of the design matrix Z, times phi. It is large where past features rarely point. Z is kept exact in dual form, through the Gram matrix of the features played so far.
        </li>
        <li>Score and pick: each candidate&rsquo;s score U is its prediction plus its bonus, and the image with the highest score is shown.</li>
        <li>One noisy reward: a reward comes back for the chosen image only, its true reward plus noise. The other images stay unseen.</li>
        <li>
          Learn from the new reward, with two updates: add phi times phi transposed for the chosen image to the design matrix Z, so the bonus shrinks in that direction; and retrain the adapters from the checkpoint on all rewards so far, with a regularised squared loss, kept inside a trust region of radius rho around the checkpoint. Then round t plus 1 starts again at step 1.
        </li>
      </ol>
    </figure>
  );
}
