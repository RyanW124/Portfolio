"use client";
/**
 * How a manifold is extracted, step by step, on one real case: Huginn on arithmetic modulo seven.
 * A prompt runs through the model, the hidden state at its answer token is read after every
 * block of every loop, one reading is taken from all 100 prompts, the prompts are grouped by
 * answer and averaged, and the averages are joined in order. The dots are measured (the two
 * leading principal components of the last loop, from scripts/loops-export.py); the diagram of
 * the model and the grid of readings are drawings.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { DemoProps } from "../registry";
import settle from "./data/settle.json";
import shapes from "./data/shapes.json";
import { ink } from "@/lib/colors";
import { KitButton } from "@/components/demo/controls";
import { useInView, useReducedMotion } from "@/components/demo/hooks";
import { StepBadge } from "../vitucb/parts";
import { Frame, PLOT } from "./shared";

const D = settle.mod7;
const LOOPS = D.xy.length; // 32
const BLOCKS = 4;
const EXAMPLE = D.prompts.indexOf("(5+5) mod 7 = 3");
const FIT = shapes.huginn.mod7;
const SPREAD = Math.round((D.ev[0] + D.ev[1]) * 100);

const STEPS = [
  {
    title: "One prompt, answer included",
    text: "We take a prompt like (5+5) mod 7 = 3 with the correct answer already written in, and follow the hidden state at its last token: the answer.",
  },
  {
    title: "Run it, reading after every block",
    text: "Huginn passes the prompt through 2 prelude layers, then runs a block of 4 layers 32 times, feeding the prompt back in at the start of each loop. After every block of every loop we copy the hidden state at the answer token: 128 readings, each a list of 5,280 numbers.",
  },
  {
    title: "Take one reading from every prompt",
    text: `Take the same reading, here after the last block of loop 32, from all ${D.n} prompts. Each one becomes a dot. To draw 5,280 numbers on a page, we use the two directions in which these readings vary most, which hold ${SPREAD}% of the spread.`,
  },
  {
    title: "Group by answer",
    text: "Prompts with the same answer land close together. Here the groups are the seven possible answers, 0 to 6.",
  },
  {
    title: "Average each group",
    text: "Each group's average gives one point per answer. Averaging the dots on screen gives the same point as averaging the full readings and drawing them afterwards, because the drawing is a straight projection.",
  },
  {
    title: "Join the answers in order",
    text: `Joining 0, 1, 2 … 6 in order, and 6 back to 0, shows the shape. Measured on the full readings, a line fits these answers better than a ring (line fit ${FIT.lin.toFixed(2)}, cycle fit ${FIT.cyc.toFixed(2)}), even though counting on from 6 wraps around to 0.`,
  },
  {
    title: "Repeat at every reading",
    text: "Do this at each of the 128 readings, for five models and three tasks, and you get the explorer at the top of the page.",
  },
] as const;

/** How long each step stays up while playing, in ms. Step 1 waits for its run to finish first. */
const DWELL = [3200, 1600, 4200, 3200, 3200, 5200, 0];

/** The run in step 1: prelude, then two slow loops so you can follow them, then the other 30 fast. */
const T_PRE = 700, T_SLOW = 1300, T_FAST = 90;
const T_RUN = T_PRE + 2 * T_SLOW + (LOOPS - 2) * T_FAST;
function runAt(ms: number) {
  if (ms < T_PRE) return { loop: -1, block: -1, done: 0 };
  let t = ms - T_PRE;
  for (let k = 0; k < LOOPS; k++) {
    const len = k < 2 ? T_SLOW : T_FAST;
    if (t < len) {
      const block = Math.min(BLOCKS - 1, Math.floor((t / len) * BLOCKS));
      return { loop: k, block, done: k * BLOCKS + block };
    }
    t -= len;
  }
  return { loop: LOOPS - 1, block: BLOCKS - 1, done: LOOPS * BLOCKS };
}

// ------------------------------------------------------------------ the model, drawn

const MW = 250, MH = 430;
const CORE_X = 46, CORE_W = 150;
const blockY = (b: number) => 262 - b * 42; // top edge of block b (0 = first)
const BH = 30;

function Model({ step, run, reduced }: { step: number; run: ReturnType<typeof runAt>; reduced: boolean }) {
  const chips = ["(5+5)", "mod", "7", "=", "3"];
  const widths = chips.map((c) => 14 + c.length * 8.2);
  const total = widths.reduce((s, w) => s + w, 0) + (chips.length - 1) * 5;
  let x = (MW - total) / 2;
  const chipX = widths.map((w) => {
    const at = x;
    x += w + 5;
    return at;
  });

  const running = step === 1 && run.done < LOOPS * BLOCKS;
  const finished = step >= 2 || (step === 1 && run.done >= LOOPS * BLOCKS);
  const pulseY = run.loop < 0 ? 342 : blockY(run.block) + BH / 2;
  const loopLabel = step === 1 && run.loop >= 0 ? `loop ${String(run.loop + 1).padStart(2, " ")} of ${LOOPS}` : `× ${LOOPS} loops`;

  return (
    <svg viewBox={`0 0 ${MW} ${MH}`} className="mx-auto block w-full max-w-[210px] @[44rem]:max-w-[250px]" role="img" aria-label={`Huginn: a 2-layer prelude, a block of 4 layers run ${LOOPS} times, and a 2-layer coda. The hidden state at the answer token is read after every block of every loop.`}>
      <defs>
        <marker id="mt-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill={ink.ink} />
        </marker>
        <marker id="mt-arrow-soft" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" fill={ink.soft} />
        </marker>
      </defs>

      {/* coda and output: not read, so drawn in soft ink with a dashed outline */}
      <text x={CORE_X + CORE_W / 2} y={22} textAnchor="middle" fontSize={12} fill={ink.soft}>next token</text>
      <line x1={CORE_X + CORE_W / 2} y1={64} x2={CORE_X + CORE_W / 2} y2={32} stroke={ink.soft} strokeWidth={2} markerEnd="url(#mt-arrow-soft)" />
      <rect x={CORE_X} y={66} width={CORE_W} height={26} rx={6} fill={ink.paper} stroke={ink.soft} strokeWidth={2} strokeDasharray="5 4" />
      <text x={CORE_X + CORE_W / 2} y={83} textAnchor="middle" fontSize={12} fontWeight={700} fill={ink.soft}>Coda · 2 layers</text>
      <line x1={CORE_X + CORE_W / 2} y1={118} x2={CORE_X + CORE_W / 2} y2={95} stroke={ink.soft} strokeWidth={2} markerEnd="url(#mt-arrow-soft)" />

      {/* the looped core */}
      <rect x={CORE_X - 10} y={118} width={CORE_W + 20} height={186} rx={6} fill={running ? ink.tintA : "none"} stroke={ink.ink} strokeWidth={2} strokeDasharray="6 5" style={{ transition: "fill 200ms" }} />
      <text x={CORE_X + CORE_W / 2 + 8} y={112} fontSize={11.5} fontWeight={700} fill={ink.ink} fontFamily="var(--font-jetbrains)">
        {loopLabel}
      </text>
      {/* loop-back arrow on the left */}
      <path d={`M ${CORE_X - 10} ${blockY(3) + 6} C ${CORE_X - 34} ${blockY(3) + 6}, ${CORE_X - 34} ${blockY(0) + BH - 6}, ${CORE_X - 12} ${blockY(0) + BH - 6}`} fill="none" stroke={ink.ink} strokeWidth={2} markerEnd="url(#mt-arrow)" />
      {Array.from({ length: BLOCKS }, (_, b) => {
        const lit = (step === 1 && run.loop >= 0 && run.block === b) || (finished && b === BLOCKS - 1 && step >= 2 && step < 6);
        const tapLit = (step === 1 && run.loop >= 0 && run.block === b) || (step >= 2 && step < 6 && b === BLOCKS - 1) || step === 6;
        const y = blockY(b);
        return (
          <g key={b}>
            <rect x={CORE_X} y={y} width={CORE_W} height={BH} rx={6} fill={lit ? ink.sun : ink.paper} stroke={ink.ink} strokeWidth={2.5} style={{ transition: "fill 120ms" }} />
            <text x={CORE_X + CORE_W / 2} y={y + 19.5} textAnchor="middle" fontSize={12.5} fontWeight={700} fill={ink.ink}>Block {b + 1}</text>
            {/* the reading taken after this block */}
            <line x1={CORE_X + CORE_W} y1={y + BH / 2} x2={CORE_X + CORE_W + 26} y2={y + BH / 2} stroke={ink.ink} strokeWidth={1.75} strokeDasharray={tapLit ? undefined : "3 3"} />
            <circle cx={CORE_X + CORE_W + 32} cy={y + BH / 2} r={6} fill={tapLit ? PLOT.cobalt : ink.paper} stroke={ink.ink} strokeWidth={2} style={{ transition: "fill 120ms" }} />
            {b < BLOCKS - 1 && <line x1={CORE_X + CORE_W / 2} y1={y} x2={CORE_X + CORE_W / 2} y2={blockY(b + 1) + BH + 1} stroke={ink.ink} strokeWidth={2} markerEnd="url(#mt-arrow)" />}
          </g>
        );
      })}
      <text x={CORE_X + CORE_W + 32} y={blockY(0) + BH + 22} textAnchor="middle" fontSize={11} fill={ink.soft}>read</text>

      {/* prelude */}
      <line x1={CORE_X + CORE_W / 2} y1={330} x2={CORE_X + CORE_W / 2} y2={blockY(0) + BH + 2} stroke={ink.ink} strokeWidth={2} markerEnd="url(#mt-arrow)" />
      <rect x={CORE_X} y={330} width={CORE_W} height={26} rx={6} fill={step === 1 && run.loop < 0 ? ink.sun : ink.paper} stroke={ink.ink} strokeWidth={2.5} />
      <text x={CORE_X + CORE_W / 2} y={347} textAnchor="middle" fontSize={12} fontWeight={700} fill={ink.ink}>Prelude · 2 layers</text>
      <line x1={CORE_X + CORE_W / 2} y1={384} x2={CORE_X + CORE_W / 2} y2={359} stroke={ink.ink} strokeWidth={2} markerEnd="url(#mt-arrow)" />

      {/* the prompt */}
      {chips.map((c, i) => {
        const ans = i === chips.length - 1;
        return (
          <g key={c}>
            <rect x={chipX[i]} y={388} width={widths[i]} height={26} rx={13} fill={ans ? ink.sun : ink.paper} stroke={ink.ink} strokeWidth={ans ? 2.5 : 1.75} />
            <text x={chipX[i] + widths[i] / 2} y={405.5} textAnchor="middle" fontSize={12.5} fontWeight={ans ? 800 : 600} fill={ink.ink} fontFamily="var(--font-jetbrains)">{c}</text>
          </g>
        );
      })}
      <text x={chipX[chips.length - 1] + widths[chips.length - 1] / 2} y={MH - 1} textAnchor="middle" fontSize={11} fontWeight={700} fill={ink.ink} opacity={step === 0 ? 1 : 0.6}>
        answer token
      </text>

      {/* the moving reading point during the run */}
      {step === 1 && !reduced && run.done < LOOPS * BLOCKS && <circle cx={CORE_X + 16} cy={pulseY} r={6.5} fill={PLOT.red} stroke={ink.ink} strokeWidth={1.5} />}
    </svg>
  );
}

// ------------------------------------------------------------------ what we collect

const PW = 330, PH = 380;
const GRID_Y = 26, CELL = 10;
const PLOT_TOP = 96, PLOT_PAD = 26;

/** Convex hull (monotone chain) of a few points. */
function hull(p: number[][]): number[][] {
  const s = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (s.length < 3) return s;
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: number[][] = [], upper: number[][] = [];
  for (const q of s) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  for (const q of [...s].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

function Collect({ step, run, reduced }: { step: number; run: ReturnType<typeof runAt>; reduced: boolean }) {
  // Measured positions after the last block of loop 32, fitted into the plot area.
  const geo = useMemo(() => {
    const raw = D.xy[LOOPS - 1];
    const xs = raw.map((p) => p[0]), ys = raw.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const w = PW - 2 * PLOT_PAD, h = PH - PLOT_TOP - 2 * PLOT_PAD;
    const k = Math.min(w / (x1 - x0), h / (y1 - y0));
    const ox = PLOT_PAD + (w - k * (x1 - x0)) / 2, oy = PLOT_TOP + PLOT_PAD + (h - k * (y1 - y0)) / 2;
    const pts = raw.map(([x, y]) => [ox + (x - x0) * k, oy + (y1 - y) * k]);
    const groups = Array.from({ length: 7 }, (_, a) => pts.filter((_, i) => D.answer[i] === a));
    const cent = groups.map((g) => [g.reduce((s, p) => s + p[0], 0) / g.length, g.reduce((s, p) => s + p[1], 0) / g.length]);
    const hulls = groups.map((g) => {
      const h = hull(g);
      // Pad the hull outward from the group's centre so dots sit inside its outline.
      const c = cent[groups.indexOf(g)];
      return h.map(([x, y]) => {
        const dx = x - c[0], dy = y - c[1], d = Math.hypot(dx, dy) || 1;
        return [x + (dx / d) * 7, y + (dy / d) * 7];
      });
    });
    const path = cent.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
    let len = 0;
    for (let i = 1; i < cent.length; i++) len += Math.hypot(cent[i][0] - cent[i - 1][0], cent[i][1] - cent[i - 1][1]);
    return { pts, cent, hulls, path, len };
  }, []);

  const showGrid = step >= 1;
  const filled = step === 1 ? run.done : LOOPS * BLOCKS;
  const showDots = step >= 2;
  const avg = step >= 4;
  const ease = reduced ? undefined : "transform 700ms cubic-bezier(0.16, 1, 0.3, 1), opacity 300ms";
  const ex = geo.pts[EXAMPLE];

  return (
    <svg viewBox={`0 0 ${PW} ${PH}`} className="mx-auto block w-full max-w-[340px]" role="img" aria-label={STEPS[step].title}>
      {/* the 128 readings: 4 blocks (rows) by 32 loops (columns) */}
      <g opacity={showGrid ? 1 : 0} style={{ transition: "opacity 250ms" }}>
        <text x={0} y={14} fontSize={11.5} fontWeight={700} fill={ink.ink}>128 readings per prompt</text>
        <text x={PW} y={14} textAnchor="end" fontSize={11} fill={ink.soft} fontFamily="var(--font-jetbrains)">
          {step === 1 ? `${String(Math.min(filled, 128)).padStart(3, " ")} / 128` : "4 blocks × 32 loops"}
        </text>
        {Array.from({ length: LOOPS * BLOCKS }, (_, i) => {
          const k = Math.floor(i / BLOCKS), b = i % BLOCKS;
          const chosen = step >= 2 && step < 6 && k === LOOPS - 1 && b === BLOCKS - 1;
          const on = i < filled || (step === 1 && i === filled);
          return (
            <rect
              key={i}
              x={k * (PW / LOOPS) + 0.6}
              y={GRID_Y + (BLOCKS - 1 - b) * CELL}
              width={PW / LOOPS - 1.6}
              height={CELL - 1.6}
              rx={1.5}
              fill={chosen ? PLOT.red : on ? (step >= 2 && step < 6 ? ink.tintA : PLOT.cobalt) : ink.paper}
              stroke={chosen ? ink.ink : ink.faint}
              strokeWidth={chosen ? 1.5 : 1}
            />
          );
        })}
        <text x={0} y={GRID_Y + BLOCKS * CELL + 13} fontSize={10.5} fill={ink.soft}>loop 1</text>
        <text x={PW} y={GRID_Y + BLOCKS * CELL + 13} textAnchor="end" fontSize={10.5} fill={ink.soft}>loop 32</text>
        {step >= 2 && step < 6 && (
          <line x1={PW - PW / LOOPS / 2} y1={GRID_Y + CELL} x2={PW - PW / LOOPS / 2} y2={PLOT_TOP - 4} stroke={PLOT.red} strokeWidth={1.75} strokeDasharray="4 3" />
        )}
      </g>

      {/* step 1: the latest reading, drawn as a strip of bars */}
      <Reading step={step} run={run} />

      {/* step 0: the prompt itself */}
      <g opacity={step === 0 ? 1 : 0} style={{ transition: "opacity 250ms" }}>
        <text x={PW / 2} y={190} textAnchor="middle" fontSize={26} fontWeight={700} fill={ink.ink} fontFamily="var(--font-jetbrains)">
          (5+5) mod 7 = <tspan fill={ink.ink} style={{ textDecoration: "underline" }}>3</tspan>
        </text>
        <text x={PW / 2} y={222} textAnchor="middle" fontSize={13} fill={ink.soft}>the answer is written in, and we read at it</text>
      </g>

      {/* steps 2 to 6: the prompts as dots */}
      <g opacity={showDots ? 1 : 0} style={{ transition: "opacity 300ms" }}>
        <rect x={0.75} y={PLOT_TOP} width={PW - 1.5} height={PH - PLOT_TOP - 0.75} rx={6} fill="none" stroke={ink.faint} strokeWidth={1.5} />
        {geo.hulls.map((h, a) => (
          <polygon key={a} points={h.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")} fill={ink.tintA} stroke={PLOT.cobalt} strokeWidth={1.5} strokeLinejoin="round" opacity={step === 3 ? 1 : 0} style={{ transition: "opacity 300ms" }} />
        ))}
        {geo.pts.map((p, i) => {
          const c = geo.cent[D.answer[i]];
          const [x, y] = avg ? c : p;
          return (
            <circle key={i} cx={0} cy={0} r={3.2} fill={i === EXAMPLE && step === 2 ? PLOT.red : ink.paper} stroke={ink.ink} strokeWidth={1.25} opacity={avg ? 0 : 1} style={{ transform: `translate(${x}px, ${y}px)`, transition: ease }} />
          );
        })}
        {/* the example prompt, picked out in step 2 */}
        <g opacity={step === 2 ? 1 : 0} style={{ transition: "opacity 250ms" }}>
          <circle cx={ex[0]} cy={ex[1]} r={8} fill="none" stroke={PLOT.red} strokeWidth={2} />
          <text x={ex[0] + (ex[0] > PW / 2 ? -12 : 12)} y={ex[1] + 4} textAnchor={ex[0] > PW / 2 ? "end" : "start"} fontSize={11.5} fontWeight={700} fill={ink.ink} fontFamily="var(--font-jetbrains)" stroke={ink.paper} strokeWidth={4} paintOrder="stroke">
            (5+5) mod 7 = 3
          </text>
        </g>
        {/* group labels in step 3 */}
        {geo.cent.map(([x, y], a) => (
          <text key={a} x={x} y={y + 5} textAnchor="middle" fontSize={14} fontWeight={800} fill={ink.ink} stroke={ink.paper} strokeWidth={4} paintOrder="stroke" opacity={step === 3 ? 1 : 0} style={{ transition: "opacity 300ms" }}>
            {a}
          </text>
        ))}
        {/* the averages and the shape */}
        <polyline points={geo.path} fill="none" stroke={ink.ink} strokeWidth={2.5} strokeLinejoin="round" strokeDasharray={geo.len} strokeDashoffset={step >= 5 ? 0 : geo.len} style={{ transition: reduced ? undefined : "stroke-dashoffset 1100ms ease-in-out" }} />
        <line x1={geo.cent[6][0]} y1={geo.cent[6][1]} x2={geo.cent[0][0]} y2={geo.cent[0][1]} stroke={PLOT.red} strokeWidth={2.5} strokeDasharray="6 5" opacity={step >= 5 ? 1 : 0} style={{ transition: reduced ? undefined : "opacity 300ms 900ms" }} />
        {geo.cent.map(([x, y], a) => (
          <g key={a} opacity={avg ? 1 : 0} style={{ transition: reduced ? undefined : "opacity 300ms 450ms" }}>
            <circle cx={x} cy={y} r={11.5} fill={ink.paper} stroke={ink.ink} strokeWidth={2.5} />
            <text x={x} y={y + 4.5} textAnchor="middle" fontSize={13} fontWeight={700} fill={ink.ink}>{a}</text>
          </g>
        ))}
        <text x={PW - 8} y={PH - 9} textAnchor="end" fontSize={10.5} fill={ink.soft}>two strongest directions of loop 32</text>
      </g>
    </svg>
  );
}

/** A made-up but stable value for bar i of the reading at (loop, block): the strip is a drawing, not data. */
function fake(loop: number, block: number, i: number) {
  const v = Math.sin(i * 12.9898 + block * 78.233 + loop * 0.37) * 43758.5453;
  const base = Math.sin(i * 0.45 + block) * 0.55;
  // Rounded, so the server and the browser draw the same bars (their Math.sin can differ in the last digits).
  return Math.round(Math.max(-1, Math.min(1, base + (v - Math.floor(v) - 0.5) * 0.9)) * 100) / 100;
}

function Reading({ step, run }: { step: number; run: ReturnType<typeof runAt> }) {
  const show = step === 1 && run.loop >= 0;
  const loop = Math.max(run.loop, 0), block = Math.max(run.block, 0);
  const N = 44, top = PLOT_TOP + 40, mid = top + 70, w = PW / N;
  return (
    <g opacity={show ? 1 : 0} style={{ transition: "opacity 250ms" }}>
      <text x={0} y={PLOT_TOP + 18} fontSize={11.5} fontWeight={700} fill={ink.ink} fontFamily="var(--font-jetbrains)">
        {`Reading: loop ${String(loop + 1).padStart(2, "\u2007")}, block ${block + 1}`}
      </text>
      <line x1={0} x2={PW} y1={mid} y2={mid} stroke={ink.faint} strokeWidth={1.5} />
      {Array.from({ length: N }, (_, i) => {
        const v = Math.round(fake(loop, block, i) * 58);
        return <rect key={i} x={i * w + 1} y={v > 0 ? mid - v : mid} width={w - 2} height={Math.abs(v)} rx={1} fill={PLOT.cobalt} />;
      })}
      <text x={0} y={mid + 84} fontSize={11.5} fill={ink.soft}>
        5,280 numbers. A few are drawn here, as an illustration.
      </text>
      <text x={0} y={mid + 101} fontSize={11.5} fill={ink.soft}>
        Each reading fills one square of the grid above.
      </text>
    </g>
  );
}

// ------------------------------------------------------------------ the demo

export default function MethodDemo(_: DemoProps) {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ms, setMs] = useState(0);
  const reduced = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const inView = useInView(box);
  const last = STEPS.length - 1;
  const runDone = ms >= T_RUN;

  // Step 1 runs the model whenever it is entered (instantly with reduced motion).
  useEffect(() => {
    if (step !== 1) return;
    if (reduced) {
      setMs(T_RUN);
      return;
    }
    if (!inView || runDone) return;
    let raf = 0;
    let prev: number | null = null;
    const tick = (now: number) => {
      const dt = prev === null ? 0 : Math.min(Math.max(now - prev, 0), 100);
      prev = now;
      setMs((v) => Math.min(T_RUN, v + dt));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [step, reduced, inView, runDone]);

  // While playing, move on after each step's dwell (step 1 waits for its run).
  useEffect(() => {
    if (!playing || !inView) return;
    if (step >= last) {
      setPlaying(false);
      return;
    }
    if (step === 1 && !runDone) return;
    const id = setTimeout(() => setStep((s) => s + 1), DWELL[step]);
    return () => clearTimeout(id);
  }, [playing, inView, step, runDone, last]);

  const go = (s: number) => {
    setStep(s);
    if (s === 1) setMs(0);
  };
  const pick = (s: number) => {
    setPlaying(false);
    go(s);
  };
  const run = runAt(step === 1 ? ms : T_RUN);
  const atEnd = step >= last;

  const controls = (
    <>
      <KitButton
        variant="go"
        icon={playing ? "pause" : atEnd ? "reset" : "play"}
        onClick={() => {
          if (playing) return setPlaying(false);
          if (atEnd) go(0);
          setPlaying(true);
        }}
      >
        {playing ? "Pause" : atEnd ? "Replay" : "Play"}
      </KitButton>
      <KitButton icon="stepBack" onClick={() => pick(Math.max(0, step - 1))} disabled={step === 0} label="Previous step">
        Back
      </KitButton>
      <KitButton icon="step" onClick={() => pick(Math.min(last, step + 1))} disabled={atEnd} label="Next step">
        Next
      </KitButton>
      <span className="num text-[0.88rem] text-ink-soft">
        Step {step + 1} of {STEPS.length}
      </span>
    </>
  );

  return (
    <Frame title="How a manifold is extracted, step by step" status={`Step ${step + 1}: ${STEPS[step].title}. ${STEPS[step].text}`} controls={controls}>
      <div ref={box} className="@container p-4 sm:p-5">
        <div className="grid items-start gap-5 @[44rem]:grid-cols-[minmax(0,250px)_minmax(0,1fr)] @[44rem]:gap-8">
          <div>
            <p className="mb-1 text-center text-[0.8rem] font-bold text-ink-soft">The model (Huginn)</p>
            <Model step={step} run={run} reduced={reduced} />
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            <ol className="m-0 flex list-none flex-wrap gap-1.5 p-0" aria-label="Steps">
              {STEPS.map((s, i) => (
                <li key={s.title} className="m-0">
                  <button
                    type="button"
                    onClick={() => pick(i)}
                    aria-current={i === step ? "step" : undefined}
                    aria-label={`Step ${i + 1}: ${s.title}`}
                    className={`num grid size-8 place-items-center rounded-full border-[2.5px] border-ink text-[0.85rem] font-bold transition-colors ${i === step ? "bg-ink text-paper" : i < step ? "bg-sun-tint hover:bg-sun" : "bg-paper hover:bg-sun-tint"}`}
                  >
                    {i + 1}
                  </button>
                </li>
              ))}
            </ol>
            <div className="rounded-[var(--radius-kit)] border-[2.5px] border-ink bg-board px-4 py-3">
              <p className="flex items-center gap-2 font-display text-[1.05rem] leading-tight font-bold">
                <StepBadge n={step + 1} size="sm" /> {STEPS[step].title}
              </p>
              <p className="mt-1.5 text-[0.92rem] leading-relaxed">{STEPS[step].text}</p>
            </div>
            <Collect step={step} run={run} reduced={reduced} />
          </div>
        </div>
      </div>
    </Frame>
  );
}
