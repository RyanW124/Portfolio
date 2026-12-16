"use client";
/**
 * The "How it works" tab of the bandit demo: the four reward maps, one round, how regret is
 * scored and how to read the Play plane. Every number on it is computed from trueMeans, so it
 * stays exact if the toy changes.
 */
import { useEffect, useId, useMemo, useRef } from "react";
import { K, argmax, trueMeans, type LearnerId } from "@/lib/ml/bandit";
import { ink } from "@/lib/colors";
import { Tex } from "@/components/Tex";
import { KitButton } from "@/components/demo/controls";
import { useSize } from "@/components/demo/hooks";
import { ARMS, LEARNER_META, MarkerSvg, TRUE_GRID, ToyChip, regionLabels, rgb, towardWhite, trueOutline } from "./arms";

/** Shared value range of the four reward maps. */
const LO = 0.2;
const HI = 0.95;
/** Most canvas pixels per side of a map (displayed width × device pixel ratio, capped). */
const MAX_RES = 400;

/** Dark end of each arm's single-hue ramp (light = pays little, dark = pays a lot). */
const DEEP = ["#163a9c", "#a87700", "#1f0f45", "#167a52"];
/** Where on the ramp the arm's own colour sits. */
const MID = 0.62;

function mixRgb(a: readonly number[], b: readonly number[], t: number) {
  return [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t));
}
const hexRgb = (hex: string) => towardWhite(hex, 0);

/** Colour of `value` on arm k's ramp. */
function ramp(k: number, value: number): number[] {
  const t = Math.min(1, Math.max(0, (value - LO) / (HI - LO)));
  const low = towardWhite(ARMS[k].stroke, 0.93);
  const mid = hexRgb(ARMS[k].stroke);
  return t < MID ? mixRgb(low, mid, t / MID) : mixRgb(mid, hexRgb(DEEP[k]), (t - MID) / (1 - MID));
}
const rampCss = (k: number) =>
  `linear-gradient(90deg, ${rgb(ramp(k, LO))}, ${rgb(ramp(k, LO + MID * (HI - LO)))} ${MID * 100}%, ${rgb(ramp(k, HI))})`;

/** The two marked points: A deep inside a region, B close to a boundary. */
const POINTS = [
  { id: "A", x1: 0.8, x2: -0.8, where: "deep inside a region" },
  { id: "B", x1: 0.36, x2: -0.36, where: "near a boundary" },
] as const;

const fmt = (v: number) => (v < -0.0049 ? "−" : "") + Math.abs(v).toFixed(2);
const at = (x1: number, x2: number) => Array.from(trueMeans(x1, x2, new Float64Array(K)));

/** Map coordinates [-1,1]² to the 0..100 box of the SVG overlays (x₂ points up). */
const sx = (x1: number) => ((x1 + 1) / 2) * 100;
const sy = (x2: number) => ((1 - x2) / 2) * 100;

/**
 * A reward map (arm k) or the best-arm map (arm = null), drawn at the displayed size times the
 * device pixel ratio (capped), so the region edges stay as crisp as the SVG drawn over them.
 */
function MapCanvas({ arm }: { arm: number | null }) {
  const [boxRef, size] = useSize<HTMLDivElement>();
  const ref = useRef<HTMLCanvasElement>(null);
  // Snapped to 16 px steps so small layout shifts do not trigger a redraw.
  const res = size.w > 0 ? Math.min(MAX_RES, Math.ceil((size.w * Math.min(window.devicePixelRatio || 1, 2)) / 16) * 16) : 0;
  useEffect(() => {
    const c = ref.current;
    if (!c || res === 0) return;
    c.width = c.height = res;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const img = ctx.createImageData(res, res);
    const mu = new Float64Array(K);
    for (let j = 0; j < res; j++) {
      const x2 = 1 - (2 * (j + 0.5)) / res;
      for (let i = 0; i < res; i++) {
        trueMeans(-1 + (2 * (i + 0.5)) / res, x2, mu);
        const col = arm === null ? ARMS[argmax(mu)].fill : ramp(arm, mu[arm]);
        const q = (j * res + i) * 4;
        img.data[q] = col[0];
        img.data[q + 1] = col[1];
        img.data[q + 2] = col[2];
        img.data[q + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [arm, res]);
  return (
    <div ref={boxRef} className="absolute inset-0">
      <canvas ref={ref} aria-hidden="true" className="block size-full" />
    </div>
  );
}

/** Ring radius of a marked point, in the 0..100 units of the map overlay. */
const MARK_R = 4.6;

type Mark = { x1: number; x2: number; id: string; side?: "left" | "right" };

/** A marked point on a map: a paper ring with an ink centre (its letter is an HTML chip). */
function PointMark({ x1, x2 }: { x1: number; x2: number }) {
  const cx = sx(x1), cy = sy(x2);
  return (
    <g>
      <circle cx={cx} cy={cy} r={MARK_R} fill={ink.paper} stroke={ink.ink} strokeWidth={1.6} />
      <circle cx={cx} cy={cy} r={1.7} fill={ink.ink} />
    </g>
  );
}

/**
 * The letter beside a marked point, as a small paper badge in CSS pixels, so it stays readable
 * however small the map is drawn.
 */
function PointChip({ x1, x2, id, side = "left" }: Mark) {
  const cx = sx(x1), cy = sy(x2);
  return (
    <span
      aria-hidden="true"
      className="absolute grid size-[19px] place-items-center rounded-full border-[1.5px] border-ink bg-paper text-[0.75rem] leading-none font-bold"
      style={
        side === "left"
          ? { left: `calc(${cx - MARK_R}% - 3px)`, top: `${cy}%`, transform: "translate(-100%, -50%)" }
          : { left: `calc(${cx + MARK_R}% + 3px)`, top: `${cy}%`, transform: "translate(0, -50%)" }
      }
    >
      {id}
    </span>
  );
}

/** Square map frame: the canvas, a crisp SVG layer for numbers and boundaries, and the marked points. */
function MapBox({ arm, label, marks = [], children }: { arm: number | null; label: string; marks?: Mark[]; children?: React.ReactNode }) {
  return (
    <div role="img" aria-label={label} className="relative aspect-square w-full overflow-hidden rounded-[var(--radius-kit)] border-[2.5px] border-ink bg-paper">
      <MapCanvas arm={arm} />
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden="true">
        {children}
        {marks.map((m) => <PointMark key={m.id} x1={m.x1} x2={m.x2} />)}
      </svg>
      {marks.map((m) => <PointChip key={m.id} {...m} />)}
    </div>
  );
}

const FORMULAS = [
  "\\mu_1(x) = 0.35 + 0.6\\,e^{-\\lVert x \\rVert^2 / 0.3}",
  "\\mu_2(x) = 0.5 + 0.3\\tanh(4x_1x_2)",
  "\\mu_3(x) = 0.5 - 0.3\\tanh(4x_1x_2)",
  "\\mu_4(x) = 0.2 + 0.72\\,S(10x_2 - 6.2)",
];

const SHAPE_WORD = { circle: "circle", square: "square", triangle: "triangle", diamond: "diamond" } as const;

/** Section heading with its step number in a cobalt badge, as on the kit's contents index. */
function SectionHead({ id, n, title, lede }: { id: string; n: number; title: string; lede?: string }) {
  return (
    <div className="mb-5 flex items-start gap-3">
      <span aria-hidden="true" className="num grid size-9 shrink-0 place-items-center rounded-full border-[2.5px] border-ink bg-cobalt text-[0.95rem] font-bold text-white">
        {n}
      </span>
      <div className="min-w-0 pt-0.5">
        {/* h2: the panel sits directly under the page h1, before the write-up's first h2. Subhead size. */}
        <h2 id={id} className="my-0 font-display text-[1.375rem] leading-[1.2] font-bold">{title}</h2>
        {lede && <p className="mt-1 max-w-[62ch] text-[0.95rem] leading-snug text-ink-soft">{lede}</p>}
      </div>
    </div>
  );
}

/** Thin card used for the steps and the worked example. */
const CARD = "rounded-[var(--radius-kit)] border-[2.5px] border-ink";

/** A pill-shaped bar from 0 to 1 filled in an arm's colour. */
function MeanBar({ arm, value, strong }: { arm: number; value: number; strong?: boolean }) {
  return (
    <span className="relative block h-4 w-full overflow-hidden rounded-full border-[2.5px] border-ink bg-paper">
      <span
        className="absolute inset-y-0 left-0 block"
        style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, background: strong ? ARMS[arm].stroke : rgb(ARMS[arm].fill) }}
      />
    </span>
  );
}

/* ------------------------------------------------------------------ step graphics */

function StepPoint() {
  const p = POINTS[0];
  return (
    <svg viewBox="0 0 64 64" className="size-16 shrink-0" aria-hidden="true">
      <rect x={4} y={4} width={56} height={56} rx={3} fill={ink.paper} stroke={ink.ink} strokeWidth={2.5} />
      <line x1={32} x2={32} y1={6} y2={58} stroke={ink.faint} strokeWidth={1.5} />
      <line x1={6} x2={58} y1={32} y2={32} stroke={ink.faint} strokeWidth={1.5} />
      <circle cx={4 + (sx(p.x1) / 100) * 56} cy={4 + (sy(p.x2) / 100) * 56} r={5.5} fill={ink.paper} stroke={ink.ink} strokeWidth={2} />
      <circle cx={4 + (sx(p.x1) / 100) * 56} cy={4 + (sy(p.x2) / 100) * 56} r={2} fill={ink.ink} />
    </svg>
  );
}

function StepPick({ chosen }: { chosen: number }) {
  return (
    <svg viewBox="0 0 64 64" className="size-16 shrink-0" aria-hidden="true">
      {ARMS.map((_, k) => {
        const x = 8 + (k % 2) * 30, y = 8 + Math.floor(k / 2) * 30;
        return (
          <g key={k}>
            <rect x={x} y={y} width={24} height={24} rx={4} fill={k === chosen ? ink.ink : ink.paper} stroke={ink.ink} strokeWidth={2} />
            <svg x={x + 5} y={y + 5} width={14} height={14} viewBox="0 0 14 14">
              <MarkerInline arm={k} onInk={k === chosen} />
            </svg>
          </g>
        );
      })}
    </svg>
  );
}

/** Marker without its own <svg> wrapper, for nesting inside the step graphics. */
function MarkerInline({ arm, onInk }: { arm: number; onInk: boolean }) {
  const a = ARMS[arm];
  const p = { fill: a.stroke, stroke: onInk ? ink.paper : ink.ink, strokeWidth: 1.4 };
  return a.shape === "circle" ? <circle cx={7} cy={7} r={5} {...p} />
    : a.shape === "square" ? <rect x={2.5} y={2.5} width={9} height={9} {...p} />
    : a.shape === "triangle" ? <polygon points="7,1.2 12.6,11.2 1.4,11.2" {...p} strokeLinejoin="round" />
    : <polygon points="7,1 13,7 7,13 1,7" {...p} strokeLinejoin="round" />;
}

function StepReward({ arm, mean, sigma }: { arm: number; mean: number; sigma: number }) {
  const y = (v: number) => 56 - v * 46;
  const top = Math.min(1.08, mean + sigma), bot = Math.max(0, mean - sigma);
  const r = Math.min(1.08, mean + 0.7 * sigma);
  return (
    <svg viewBox="0 0 64 64" className="size-16 shrink-0" aria-hidden="true">
      <rect x={10} y={y(mean)} width={20} height={56 - y(mean)} fill={ARMS[arm].stroke} stroke={ink.ink} strokeWidth={2} />
      {sigma > 0 && (
        <g stroke={ink.ink} strokeWidth={2} strokeLinecap="round">
          <line x1={46} x2={46} y1={y(top)} y2={y(bot)} />
          <line x1={41} x2={51} y1={y(top)} y2={y(top)} />
          <line x1={41} x2={51} y1={y(bot)} y2={y(bot)} />
        </g>
      )}
      <line x1={30} x2={46} y1={y(mean)} y2={y(mean)} stroke={ink.ink} strokeWidth={1.5} strokeDasharray="2 2" />
      <circle cx={46} cy={y(r)} r={4.5} fill={ink.sun} stroke={ink.ink} strokeWidth={2} />
      <line x1={4} x2={60} y1={57} y2={57} stroke={ink.ink} strokeWidth={2.5} strokeLinecap="round" />
    </svg>
  );
}

function StepUpdate() {
  const pale = rgb(towardWhite(ARMS[2].stroke, 0.82));
  return (
    <svg viewBox="0 0 64 64" className="size-16 shrink-0" aria-hidden="true">
      <rect x={3} y={21} width={22} height={22} rx={3} fill={pale} stroke={ink.ink} strokeWidth={2} />
      <path d="M28 32h8M32.5 28l4 4-4 4" fill="none" stroke={ink.ink} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
      <rect x={39} y={21} width={22} height={22} rx={3} fill={rgb(ARMS[2].fill)} stroke={ink.ink} strokeWidth={2} />
    </svg>
  );
}

/** A made-up corner of the Play plane showing all four marks at once. */
function MiniPlane() {
  const clip = useId();
  const guess = rgb(ARMS[0].fill), other = rgb(ARMS[2].fill);
  const paleOther = rgb(towardWhite(ARMS[2].stroke, 0.82));
  // The learner's guessed edge; the truth (dashed) runs about 20 units to its left, so the
  // band between them, true arm 3 but guessed arm 1, is wide enough to hold a whole marker.
  const guessEdge = "M62 0 C 56 35, 70 60, 64 100 L100 100 L100 0 Z";
  return (
    <svg viewBox="0 0 100 100" className="block w-full max-w-[132px]" role="img" aria-label="Example of the Play plane: a blue region the learner guesses is arm 1, a violet region it guesses is arm 3 that turns pale where it is unsure, a dashed true boundary that does not quite match, a filled dot where it picked the best arm and a hollow dot where it picked the wrong one.">
      <defs>
        <clipPath id={clip}><path d={guessEdge} /></clipPath>
      </defs>
      <rect x={0} y={0} width={100} height={100} fill={guess} />
      <path d={guessEdge} fill={other} />
      <rect x={0} y={0} width={100} height={40} fill={paleOther} clipPath={`url(#${clip})`} />
      <path d="M34 0 C 40 30, 36 62, 60 100" fill="none" stroke={ink.ink} strokeWidth={2.2} strokeDasharray="5 4" />
      <circle cx={20} cy={30} r={5} fill={ARMS[0].stroke} stroke={ink.ink} strokeWidth={1.4} />
      <circle cx={26} cy={74} r={5} fill={ARMS[0].stroke} stroke={ink.ink} strokeWidth={1.4} />
      {/* Right of the dashed line arm 3 is best, so playing arm 1 here is a wrong pick. */}
      <circle cx={53.3} cy={58} r={6.7} fill="none" stroke={ink.ink} strokeWidth={1.3} />
      <circle cx={53.3} cy={58} r={5} fill={ink.paper} stroke={ARMS[0].stroke} strokeWidth={2.2} />
      <polygon points="80,64 86.5,75 73.5,75" fill={ARMS[2].stroke} stroke={ink.ink} strokeWidth={1.4} strokeLinejoin="round" />
      <rect x={1.25} y={1.25} width={97.5} height={97.5} rx={3} fill="none" stroke={ink.ink} strokeWidth={2.5} />
    </svg>
  );
}

/* ------------------------------------------------------------------ regret bars */

/** Arms whose solid colour takes paper text (cobalt, violet); the light ones (sun, mint) take ink. */
const DARK_ARM = [true, false, true, false];

/**
 * The best arm's mean next to the runner-up's, with the gap (the regret of picking the
 * runner-up) drawn as a dashed box and labelled with its size by a bracket.
 */
function RegretBars({ id, best, picked, mu }: { id: string; best: number; picked: number; mu: number[] }) {
  const W = 172, H = 124, base = 100, scale = 84;
  const y = (v: number) => base - v * scale;
  const gap = mu[best] - mu[picked];
  const yb = y(mu[best]), yp = y(mu[picked]);
  const mid = (yb + yp) / 2;
  // The runner-up's value sits inside the top of its own bar when the bar is tall enough.
  const inside = base - yp >= 22;
  return (
    <figure className="m-0 min-w-0">
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full max-w-[240px]" role="img" aria-label={`At ${id}: the best arm, ${ARMS[best].name}, pays ${fmt(mu[best])}; the runner-up, ${ARMS[picked].name}, pays ${fmt(mu[picked])}. Picking the runner-up costs ${fmt(gap)}.`}>
        <rect x={10} y={yb} width={42} height={base - yb} fill={ARMS[best].stroke} stroke={ink.ink} strokeWidth={2.5} />
        <rect x={66} y={yp} width={42} height={base - yp} fill={ARMS[picked].stroke} stroke={ink.ink} strokeWidth={2.5} />
        {gap > 0.005 && (
          <rect x={66} y={yb} width={42} height={Math.max(1.5, yp - yb)} style={{ fill: "var(--color-tomato-tint)" }} stroke={ink.ink} strokeWidth={1.5} strokeDasharray="4 3" />
        )}
        <line x1={52} x2={66} y1={yb} y2={yb} stroke={ink.ink} strokeWidth={1.5} strokeDasharray="2 2" />
        <text x={31} y={yb - 6} textAnchor="middle" fontSize={12} fontWeight={700} fill={ink.ink} className="num">{fmt(mu[best])}</text>
        <text x={87} y={inside ? yp + 16 : yp - 4} textAnchor="middle" fontSize={12} fontWeight={700} fill={inside && DARK_ARM[picked] ? ink.paper : ink.ink} className="num">
          {fmt(mu[picked])}
        </text>
        {/* Bracket from the best arm's height down to the runner-up's: the regret. */}
        <path d={`M112 ${yb}h4V${yp}h-4`} fill="none" stroke={ink.ink} strokeWidth={1.5} strokeLinejoin="round" />
        <text x={121} y={mid - 2} fontSize={11.5} fill={ink.soft}>regret</text>
        <text x={121} y={mid + 11} fontSize={12} fontWeight={700} fill={ink.ink} className="num">{fmt(gap)}</text>
        <line x1={4} x2={W - 4} y1={base} y2={base} stroke={ink.ink} strokeWidth={2.5} strokeLinecap="round" />
        <text x={31} y={base + 16} textAnchor="middle" fontSize={11.5} fill={ink.soft}>best</text>
        <text x={87} y={base + 16} textAnchor="middle" fontSize={11.5} fill={ink.soft}>runner-up</text>
      </svg>
      <figcaption className="mt-1 text-[0.85rem] leading-snug">
        <span className="font-bold">{id}</span>, {POINTS.find((p) => p.id === id)!.where}:{" "}
        <span className="num font-bold whitespace-nowrap">{fmt(mu[best])} − {fmt(mu[picked])} = {fmt(gap)}</span>
      </figcaption>
    </figure>
  );
}

/* ------------------------------------------------------------------ the panel */

const LEARNER_LINES: Record<LearnerId, string> = {
  greedy: "A small network that always plays its best guess. No bonus, so it never looks unsure.",
  linucb: "One straight-line model per arm, plus a bonus where its data is thin. Its borders are always straight.",
  neuralucb: "The same kind of network as Greedy (same start, trained on its own picks), plus a bonus from its gradients, using the exact matrix Z.",
};

export function BanditExplainer({ sigma, rounds, onPlay }: { sigma: number; rounds: number; onPlay: () => void }) {
  const uid = useId();
  const outlinePath = useMemo(() => {
    const g = TRUE_GRID - 1;
    return trueOutline(TRUE_GRID)
      .map(([a, b, c, d]) => `M${((a / g) * 100).toFixed(2)} ${((b / g) * 100).toFixed(2)}L${((c / g) * 100).toFixed(2)} ${((d / g) * 100).toFixed(2)}`)
      .join("");
  }, []);
  const bestLabels = useMemo(() => {
    const n = 40;
    const best = new Uint8Array(n * n);
    const mu = new Float64Array(K);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      best[j * n + i] = argmax(trueMeans(-1 + (2 * (i + 0.5)) / n, 1 - (2 * (j + 0.5)) / n, mu));
    }
    const marks = POINTS.map((p) => [sx(p.x1), sy(p.x2)]);
    const nudges = [[0, 0], [-20, 12], [14, -10], [-14, 8], [-14, 0], [0, 12], [-8, 14], [10, -12], [-20, 4]];
    return regionLabels(best, n).map((l) => {
      const x0 = ((l.i + 0.5) / n) * 100, y0 = ((l.j + 0.5) / n) * 100;
      for (const [dx, dy] of nudges) {
        const x = x0 + dx, y = y0 + dy;
        const clear = marks.every(([mx, my]) => Math.hypot(x - mx, y - my) >= 20);
        const inside = argmax(trueMeans(x / 50 - 1, 1 - y / 50, mu)) === l.arm;
        if (clear && inside && x > 6 && x < 94 && y > 6 && y < 94) return { arm: l.arm, x, y };
      }
      return { arm: l.arm, x: x0, y: y0 };
    });
  }, []);

  const pts = useMemo(
    () =>
      POINTS.map((p) => {
        const mu = at(p.x1, p.x2);
        const order = mu.map((_, k) => k).sort((a, b) => mu[b] - mu[a]);
        return { ...p, mu, best: order[0], second: order[1] };
      }),
    [],
  );
  const A = pts[0];

  return (
    <div className="@container bg-paper text-[0.95rem] leading-snug [&_h2]:my-0 [&_li]:mt-0">
      {/* Intro band, in the experiment's own tint. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b-[3px] border-ink bg-cobalt-tint px-4 py-3 @2xl:px-7">
        <ToyChip />
        <p className="min-w-0 flex-1 basis-[240px]">
          Everything the Play tab does, in four parts. It is a toy built to show the idea, not a result.
        </p>
      </div>

      {/* 1. Reward maps */}
      <section aria-labelledby={`${uid}-maps`} className="px-4 py-6 @2xl:px-7 @2xl:py-7">
        <SectionHead id={`${uid}-maps`}
          n={1}
          title="Four arms, four reward maps"
          lede="Each arm pays a different amount depending on where the point lands in the square. Within each map, darker means that arm pays more."
        />
        <ul className="m-0 grid list-none gap-4 p-0 @xl:grid-cols-2 @4xl:grid-cols-4 @4xl:gap-5">
          {ARMS.map((a, k) => (
            <li key={a.name} className="grid grid-cols-[104px_minmax(0,1fr)] content-start items-start gap-3 @4xl:grid-cols-1 @4xl:gap-2.5">
              <MapBox arm={k} label={`${a.name}'s mean reward over the square: highest in the ${a.where}. At point A it pays ${fmt(A.mu[k])}.`} marks={[{ x1: A.x1, x2: A.x2, id: "A" }]} />
              <div className="min-w-0">
                <p className="flex items-center gap-1.5">
                  <MarkerSvg arm={k} size={15} />
                  <span className="font-bold">{a.name}</span>
                  <span className="text-ink-soft">{a.where}</span>
                  <span className="sr-only">, drawn as a {SHAPE_WORD[a.shape]}</span>
                </p>
                <div className="mt-1 max-w-full overflow-x-auto overflow-y-hidden text-[0.74rem] whitespace-nowrap @4xl:text-[0.82rem]">
                  <Tex>{FORMULAS[k]}</Tex>
                  {k === 3 && (
                    <span className="mt-0.5 block text-[0.92em] text-ink-soft">
                      <Tex>{"S(z) = 1/(1 + e^{-z})"}</Tex>
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-[0.82rem] text-ink-soft">
                  at A: <span className="num font-bold text-ink">{fmt(A.mu[k])}</span>
                </p>
              </div>
            </li>
          ))}
        </ul>

        {/* The fifth panel: which arm is best where. */}
        <div className="mt-6 grid items-center gap-5 border-t-[1.5px] border-ink-faint pt-6 @xl:grid-cols-[minmax(0,210px)_minmax(0,1fr)] @4xl:grid-cols-[230px_minmax(0,1fr)] @4xl:gap-8">
          <figure className="m-0 w-full max-w-[230px]">
            <MapBox
              arm={null}
              label="The true best arm at each point: arm 1 in a disc at the centre, arms 2 and 3 in opposite corners, arm 4 along the top. Point A is in arm 3's lower-right corner; point B sits just inside it, near the edge of the centre disc."
              marks={[
                { x1: pts[0].x1, x2: pts[0].x2, id: "A" },
                { x1: pts[1].x1, x2: pts[1].x2, id: "B", side: "right" },
              ]}
            >
              <path d={outlinePath} fill="none" stroke={ink.ink} strokeWidth={1.1} strokeDasharray="3 2.4" />
              {bestLabels.map((l, i) => (
                <text key={i} x={l.x} y={l.y + 3.5} textAnchor="middle" fontSize={10} fontWeight={800} fill={ink.ink} stroke={ink.paper} strokeWidth={3} paintOrder="stroke" strokeLinejoin="round">
                  {l.arm + 1}
                </text>
              ))}
            </MapBox>
            <figcaption className="mt-2 text-[0.88rem] font-bold">best arm = the region your point falls in</figcaption>
          </figure>
          <div className="min-w-0">
            <p className="max-w-[52ch]">
              Lay the four maps on top of each other and keep, at every spot, the arm that pays most. That is the <span className="font-bold">best arm</span> there. The dashed lines are where it changes, the same lines you see on the Play tab.
            </p>
            <div className="mt-4 max-w-[340px]" role="group" aria-label="Colour scale of the four maps">
              <p className="mb-1.5 text-[0.78rem] font-bold text-ink-soft">Same numbers on every map (0.20 to 0.95), each arm in its own colour</p>
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {ARMS.map((a, k) => (
                  <li key={a.name} className="flex items-center gap-2">
                    <MarkerSvg arm={k} size={12} />
                    <span aria-hidden="true" className="block h-2.5 flex-1 rounded-full border-[1.5px] border-ink" style={{ background: rampCss(k) }} />
                  </li>
                ))}
              </ul>
              <div className="num mt-1 flex justify-between pl-5 text-[0.75rem] text-ink-soft">
                <span>{LO.toFixed(2)} low</span>
                <span>high {HI.toFixed(2)}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. One round */}
      <section aria-labelledby={`${uid}-round`} className="border-t-[3px] border-ink px-4 py-6 @2xl:px-7 @2xl:py-7">
        <SectionHead id={`${uid}-round`} n={2} title="One round" lede={`This happens ${rounds.toLocaleString("en-GB")} times per run, for all three learners at once, on the same points and the same noise.`} />
        <ol className="m-0 grid list-none gap-3 p-0 @xl:grid-cols-2 @5xl:grid-cols-4 @5xl:gap-6">
          {[
            { title: "A point appears", body: <>A point <Tex>x</Tex> lands somewhere in the square, at random.</>, art: <StepPoint /> },
            { title: "Each learner picks an arm", body: <>Using only what it has learned so far, each learner picks one of the four arms.</>, art: <StepPick chosen={A.best} /> },
            {
              title: "It sees one reward",
              body: (
                <>
                  Only for that arm: its mean plus noise. The noise size is the <span className="font-bold">Noise σ</span> slider, now{" "}
                  <span className="num font-bold">{sigma.toFixed(2)}</span>. The other arms stay hidden.
                </>
              ),
              art: <StepReward arm={A.best} mean={A.mu[A.best]} sigma={sigma} />,
            },
            {
              title: "It updates",
              body: (
                <>
                  It adds that reward to its data and updates its model: a few gradient steps for the networks, an exact ridge update for LinUCB. For the two UCB learners the bonus near that point shrinks.
                </>
              ),
              art: <StepUpdate />,
            },
          ].map((s, i, all) => (
            <li key={s.title} className={`${CARD} relative flex flex-col bg-paper p-3.5`}>
              <p className="flex items-center gap-2 font-bold">
                <span className="num grid size-6 shrink-0 place-items-center rounded-full border-[2.5px] border-ink bg-sun text-[0.78rem]">{i + 1}</span>
                {s.title}
              </p>
              <div className="mt-2.5 flex items-start gap-3">
                {s.art}
                <p className="min-w-0 text-[0.88rem] leading-snug text-ink-soft">{s.body}</p>
              </div>
              {i < all.length - 1 && (
                <span aria-hidden="true" className="absolute top-1/2 -right-[19px] z-10 hidden size-[14px] -translate-y-1/2 @5xl:block">
                  <svg viewBox="0 0 14 14" className="size-full"><path d="M2 7h9M7.5 3l4 4-4 4" fill="none" stroke={ink.ink} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" /></svg>
                </span>
              )}
            </li>
          ))}
        </ol>

        {/* Worked example at A, from the real formulas. */}
        <div className={`${CARD} mt-5 bg-sun-tint p-4 @2xl:p-5`}>
          <p className="font-display text-[1.08rem] font-bold">
            Worked example at A = <span className="num whitespace-nowrap">({fmt(A.x1)}, {fmt(A.x2)})</span>
          </p>
          <div className="mt-3 grid gap-5 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] @3xl:items-center">
            <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Mean reward of each arm at A">
              {ARMS.map((a, k) => {
                const best = k === A.best;
                return (
                  <li key={a.name} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5">
                    <span className="flex w-[64px] items-center gap-1.5">
                      <MarkerSvg arm={k} size={13} />
                      <span className={best ? "font-bold" : ""}>{a.name}</span>
                    </span>
                    <MeanBar arm={k} value={A.mu[k]} strong={best} />
                    <span className="flex w-[78px] items-center gap-1.5">
                      <span className={`num ${best ? "font-bold" : ""}`}>{fmt(A.mu[k])}</span>
                      {best && <span className="inline-flex h-5 items-center rounded-full bg-ink px-1.5 text-[0.7rem] font-bold text-paper">best</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="max-w-[44ch]">
              {ARMS[A.best].name} pays most here, so it is the best arm at A. A learner that picks it gets{" "}
              <span className="whitespace-nowrap"><span className="num">{fmt(A.mu[A.best])}</span> + noise</span>. It never sees the other three numbers.
            </p>
          </div>
        </div>
      </section>

      {/* 3 and 4, side by side on wide frames. */}
      <div className="grid border-t-[3px] border-ink @4xl:grid-cols-2">
        <section aria-labelledby={`${uid}-regret`} className="px-4 py-6 @2xl:px-7 @2xl:py-7">
          <SectionHead id={`${uid}-regret`} n={3} title="How regret is scored" />
          <p className="max-w-[56ch]">
            Each round, regret is the <span className="font-bold">best arm’s mean minus the chosen arm’s mean</span>. Noise is left out, so luck neither helps nor hurts. Picking the best arm costs nothing.
          </p>
          <div className="my-4 overflow-x-auto overflow-y-hidden text-[0.9rem]">
            <Tex>{"\\text{regret}_t = \\mu_{\\text{best}}(x_t) - \\mu_{\\text{chosen}}(x_t)"}</Tex>
          </div>
          <div className="grid grid-cols-1 gap-5 @md:grid-cols-2 @md:gap-4">
            {pts.map((p) => (
              <RegretBars key={p.id} id={p.id} best={p.best} picked={p.second} mu={p.mu} />
            ))}
          </div>
          <p className="mt-4 max-w-[56ch] text-ink-soft">
            Near a boundary the top two arms pay almost the same, so picking the runner-up costs little. Deep inside a region it costs a lot, and any other arm costs more still. The Play tab adds this up over every round: lower is better.
          </p>
        </section>

        <section aria-labelledby={`${uid}-read`} className="border-t-[3px] border-ink px-4 py-6 @2xl:px-7 @2xl:py-7 @4xl:border-t-0 @4xl:border-l-[3px]">
          <SectionHead id={`${uid}-read`} n={4} title="Reading the Play plane" lede="Here colour means something new: the arm the learner guesses is best, not the reward. Pale means the learner is unsure, not that the arm pays little." />
          <div className="grid items-center gap-x-6 gap-y-4 @md:grid-cols-[132px_minmax(0,1fr)]">
          <MiniPlane />
          <ul className="m-0 grid list-none gap-y-2.5 p-0">
            <li className="flex items-center gap-2.5">
              <svg width="28" height="14" aria-hidden="true" className="shrink-0"><line x1="1" x2="27" y1="7" y2="7" stroke={ink.ink} strokeWidth="2.5" strokeDasharray="6 4" /></svg>
              <span><span className="font-bold">Dashed</span> = the truth</span>
            </li>
            <li className="flex items-center gap-2.5">
              <span aria-hidden="true" className="block h-[18px] w-7 shrink-0 rounded-[var(--radius-kit)] border-[1.5px] border-ink" style={{ background: rgb(ARMS[0].fill) }} />
              <span><span className="font-bold">Colour</span> = the learner’s guess</span>
            </li>
            <li className="flex items-center gap-2.5">
              <span aria-hidden="true" className="block h-[18px] w-7 shrink-0 rounded-[var(--radius-kit)] border-[1.5px] border-ink" style={{ background: rgb(towardWhite(ARMS[0].stroke, 0.9)) }} />
              <span><span className="font-bold">Pale</span> = unsure</span>
            </li>
            <li className="flex items-center gap-2.5">
              <span className="flex w-7 shrink-0 justify-center"><MarkerSvg arm={0} hollow size={16} /></span>
              <span><span className="font-bold">Hollow dot</span> = wrong arm</span>
            </li>
          </ul>
          </div>
          <ul className="m-0 mt-5 flex list-none flex-col gap-3 border-t-[1.5px] border-ink-faint p-0 pt-4">
            {(Object.keys(LEARNER_LINES) as LearnerId[]).map((id) => {
              const m = LEARNER_META[id];
              return (
                <li key={id} className="grid grid-cols-[28px_minmax(0,1fr)] items-baseline gap-2.5">
                  <svg width="28" height="8" aria-hidden="true" className="shrink-0 self-center">
                    <line x1="1" x2="27" y1="4" y2="4" stroke={m.color} strokeWidth="3.5" strokeLinecap="round" strokeDasharray={m.dash ? "4 4" : undefined} />
                  </svg>
                  <p>
                    <span className="font-bold">{id === "neuralucb" ? "NeuralUCB, exact Z" : m.name}.</span>{" "}
                    <span className="text-ink-soft">{LEARNER_LINES[id]}</span>
                  </p>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t-[3px] border-ink bg-board px-4 py-3 @2xl:px-7">
        <KitButton icon="play" onClick={onPlay}>
          Back to Play
        </KitButton>
        <p className="text-[0.88rem] text-ink-soft">Then try the Noise σ and Exploration c sliders.</p>
      </div>
    </div>
  );
}
