"use client";
/**
 * Huginn, loop by loop. Every dot is one prompt's state after a loop, drawn in the two leading
 * components of the last loop. On modulo seven, lines join copies of the same prompt, which
 * start from different random states. On ages, the prompts ending in "I was n" are marked.
 * Measured values from scripts/loops-export.py.
 */
import { useEffect, useRef, useState } from "react";
import type { DemoProps } from "../registry";
import data from "./data/settle.json";
import { ink } from "@/lib/colors";
import { KitButton, Segmented, Slider } from "@/components/demo/controls";
import { useInView, useReducedMotion } from "@/components/demo/hooks";
import { DepthChart, Frame, Legend, PLOT, RED_TEXT, Scroll, type Series } from "./shared";

type View = "mod7" | "age";
const LOOPS = data.mod7.xy.length;
/** The ages view measures distance left relative to loop 4, so it starts there (index 3). */
const FIRST: Record<View, number> = { mod7: 0, age: 3 };
const S = 320, PAD = 18;

/** Positions between two loops, so playback glides from one to the next. Safe for any t. */
function blend(frames: number[][][], t: number): number[][] {
  const c = Math.min(Math.max(t, 0), frames.length - 1);
  const i = Math.floor(c), f = c - i;
  const a = frames[i], b = frames[Math.min(i + 1, frames.length - 1)];
  return f === 0 ? a : a.map((p, k) => [p[0] + (b[k][0] - p[0]) * f, p[1] + (b[k][1] - p[1]) * f]);
}

/**
 * The view follows the cloud: it is centred on the prompts and zoomed so they fill the frame at
 * every loop. In these directions the cloud is small after loop 1 and grows, so a fixed view
 * would show the early loops as one dot. `zoom` is how much the current loop is enlarged
 * compared with the last one.
 */
function viewOf(frames: number[][][], pts: number[][]) {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const half = Math.max(...pts.map((p) => Math.max(Math.abs(p[0] - cx), Math.abs(p[1] - cy)))) || 1;
  const end = frames[frames.length - 1];
  const ex = end.reduce((s, p) => s + p[0], 0) / end.length, ey = end.reduce((s, p) => s + p[1], 0) / end.length;
  const endHalf = Math.max(...end.map((p) => Math.max(Math.abs(p[0] - ex), Math.abs(p[1] - ey))));
  return {
    px: (v: number) => S / 2 + ((v - cx) / half) * (S / 2 - PAD),
    py: (v: number) => S / 2 - ((v - cy) / half) * (S / 2 - PAD),
    zoom: endHalf / half,
  };
}

function Zoom({ zoom }: { zoom: number }) {
  return (
    <text x={S - 6} y={S - 7} textAnchor="end" fontSize={11.5} fill={ink.soft} fontFamily="var(--font-jetbrains)">
      zoom ×{zoom.toFixed(1)}
    </text>
  );
}

function Mod7({ t }: { t: number }) {
  const d = data.mod7;
  const pts = blend(d.xy, t);
  const { px, py, zoom } = viewOf(d.xy, pts);
  // The mean position of the prompts with each answer, to label the clusters.
  const centers = Array.from({ length: 7 }, (_, a) => {
    const mine = pts.filter((_, i) => d.answer[i] === a);
    return [mine.reduce((s, p) => s + p[0], 0) / mine.length, mine.reduce((s, p) => s + p[1], 0) / mine.length];
  });
  return (
    <svg viewBox={`0 0 ${S} ${S}`} className="mx-auto block w-full max-w-[360px]" role="img" aria-label={`Huginn on modulo seven after loop ${Math.round(t) + 1}: ${d.n} prompts, with lines joining copies of the same prompt`}>
      {d.pairs.map(([a, b]) => (
        <line key={`${a}-${b}`} x1={px(pts[a][0])} y1={py(pts[a][1])} x2={px(pts[b][0])} y2={py(pts[b][1])} stroke={PLOT.red} strokeWidth={2} />
      ))}
      {pts.map((p, i) => (
        <circle key={i} cx={px(p[0])} cy={py(p[1])} r={2.7} fill={ink.tintA} stroke={PLOT.cobalt} strokeWidth={1.25} />
      ))}
      {centers.map((c, a) => (
        <text key={a} x={px(c[0])} y={py(c[1]) + 5} textAnchor="middle" fontSize={13.5} fontWeight={800} fill={ink.ink} stroke={ink.paper} strokeWidth={4} paintOrder="stroke">
          {a}
        </text>
      ))}
      <Zoom zoom={zoom} />
    </svg>
  );
}

function Age({ t }: { t: number }) {
  const d = data.age;
  const pts = blend(d.xy, t);
  const end = d.xy[LOOPS - 1];
  const { px, py, zoom } = viewOf(d.xy, pts);
  return (
    <svg viewBox={`0 0 ${S} ${S}`} className="mx-auto block w-full max-w-[360px]" role="img" aria-label={`Huginn on ages after loop ${Math.round(t) + 1}: ${d.n} prompts, the ${d.nWas} ending in "I was n" marked, each with a line to where it ends up`}>
      {pts.map((p, i) => (d.was[i] ? <line key={`l${i}`} x1={px(p[0])} y1={py(p[1])} x2={px(end[i][0])} y2={py(end[i][1])} stroke={PLOT.red} strokeWidth={1} opacity={0.4} /> : null))}
      {/* Hollow rings in soft ink: lighter than the filled red dots, still readable on paper. */}
      {pts.map((p, i) => (d.was[i] ? null : <circle key={i} cx={px(p[0])} cy={py(p[1])} r={2.3} fill={ink.paper} stroke={ink.soft} strokeWidth={1.1} />))}
      {pts.map((p, i) => (d.was[i] ? <circle key={i} cx={px(p[0])} cy={py(p[1])} r={3.3} fill={PLOT.red} stroke={ink.ink} strokeWidth={0.9} /> : null))}
      <Zoom zoom={zoom} />
    </svg>
  );
}

export default function SettleDemo(_: DemoProps) {
  const [view, setView] = useState<View>("mod7");
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const reduced = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const inView = useInView(box);
  const first = FIRST[view];

  useEffect(() => {
    if (!playing || !inView) return;
    if (reduced) {
      // No gliding: one loop at a time.
      const id = setInterval(() => setT((v) => Math.min(LOOPS - 1, Math.floor(v) + 1)), 450);
      return () => clearInterval(id);
    }
    let raf = 0;
    let last: number | null = null;
    const tick = (now: number) => {
      // A frame's timestamp can be earlier than a clock read taken before it, so never step back.
      const dt = last === null ? 0 : Math.min(Math.max(now - last, 0), 100);
      last = now;
      setT((v) => Math.min(LOOPS - 1, Math.max(0, v + (dt / 1000) * 3)));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, inView, reduced]);
  const atEnd = t >= LOOPS - 1;
  useEffect(() => {
    if (atEnd) setPlaying(false);
  }, [atEnd]);

  const loop = Math.round(t);
  const m = data.mod7, a = data.age;
  const ratio = m.ratio[loop];
  const pct = (v: number) => `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%`;

  const series: Series[] =
    view === "mod7"
      ? [{ name: "Distance between copies, as a share of the distance between different prompts with the same answer", values: m.ratio, color: PLOT.red }]
      : [
          { name: "Prompts ending in “I was n”", values: a.medWas, color: PLOT.red },
          { name: "All other prompts", values: a.medRest, color: PLOT.cobalt, dashed: true },
        ];

  const controls = (
    <>
      <KitButton
        variant="go"
        icon={playing ? "pause" : atEnd ? "reset" : "play"}
        onClick={() => {
          if (!playing && atEnd) setT(first);
          setPlaying(!playing);
        }}
      >
        {playing ? "Pause" : atEnd ? "Replay" : "Play"}
      </KitButton>
      <Scroll>
        <Segmented
          label="Task"
          value={view}
          onChange={(v) => {
            setView(v);
            setPlaying(false);
            setT((x) => Math.max(x, FIRST[v]));
          }}
          options={[
            { value: "mod7", label: "Mod 7" },
            { value: "age", label: "Ages" },
          ]}
        />
      </Scroll>
      <Slider label="Loop" value={loop + 1} min={first + 1} max={LOOPS} step={1} onChange={(v) => { setT(v - 1); setPlaying(false); }} format={(v) => `${v} / ${LOOPS}`} />
    </>
  );

  return (
    <Frame
      title="Huginn's states over 32 loops"
      status={
        playing
          ? "Playing"
          : view === "mod7"
            ? `After loop ${loop + 1}, copies of a prompt are ${pct(ratio)} as far apart as different prompts with the same answer.`
            : `After loop ${loop + 1}, prompts ending in I was n have ${pct(a.medWas[loop])} of their loop-4 distance to the final state left; the others have ${pct(a.medRest[loop])}.`
      }
      controls={controls}
    >
      <div ref={box} className="@container p-4 sm:p-5">
        <div className="grid gap-4 @[44rem]:grid-cols-[minmax(0,360px)_minmax(0,1fr)] @[44rem]:gap-7">
          <div>
            {view === "mod7" ? <Mod7 t={t} /> : <Age t={t} />}
            <p className="mx-auto max-w-[360px] text-[0.8rem] leading-snug text-ink-soft">
              {view === "mod7" ? (
                <>
                  Each dot is one of {m.n} prompts. <span className="font-bold" style={{ color: RED_TEXT }}>Red lines</span> join copies of the same prompt. Digits mark the
                  middle of each answer&rsquo;s prompts. The view zooms to keep the prompts in frame.
                </>
              ) : (
                <>
                  Each dot is one of {a.n} prompts. <span className="font-bold" style={{ color: RED_TEXT }}>Red, filled</span>: the {a.nWas} that end in &ldquo;I was n&rdquo;, with a
                  faint line to where each ends up at loop 32. The view zooms to keep the prompts in frame.
                </>
              )}
            </p>
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            <p className="font-display text-[1.2rem] leading-tight font-bold">
              Huginn, {view === "mod7" ? "arithmetic modulo seven" : "ages"}
              <span className="num block text-[0.88rem] font-normal text-ink-soft">
                After loop {String(loop + 1).padStart(2, " ")} of {LOOPS}
              </span>
            </p>
            {view === "mod7" ? (
              <p className="text-[0.95rem] leading-snug">
                <span className="num block text-[2rem] leading-none font-extrabold">{pct(ratio).padEnd(5, " ")}</span>
                Two copies of a prompt are this far apart, compared with two different prompts that share an answer.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3 text-[0.88rem] leading-snug">
                <p>
                  <span className="num block text-[1.7rem] leading-none font-extrabold" style={{ color: RED_TEXT }}>{pct(a.medWas[loop]).padEnd(4, " ")}</span>
                  of the way still to go for prompts ending in &ldquo;I was n&rdquo;
                </p>
                <p>
                  <span className="num block text-[1.7rem] leading-none font-extrabold">{pct(a.medRest[loop]).padEnd(4, " ")}</span>
                  for all other prompts
                </p>
              </div>
            )}
            <div>
              {view === "age" && <Legend series={series} />}
              <DepthChart
                series={series}
                loops={0}
                perLoop={LOOPS}
                cursor={loop}
                onScrub={(v) => {
                  setT(v);
                  setPlaying(false);
                }}
                domain={view === "mod7" ? [0.01, 1] : [0, 1]}
                log={view === "mod7"}
                from={first}
                ticks={view === "age" ? [3, 7, 15, 23, 31] : [0, 7, 15, 23, 31]}
                refLine={view === "age" ? { y: 0.5, label: "halfway" } : undefined}
                xLabel="loop"
                height={170}
                label={
                  view === "mod7"
                    ? `Distance between copies of a prompt relative to different prompts with the same answer, by loop: ${pct(m.ratio[0])} after loop 1, ${pct(m.ratio[LOOPS - 1])} after loop 32`
                    : `Median distance to the final state, relative to loop 4, by loop. Prompts ending in I was n reach halfway at loop ${a.halfWas}; the others at loop ${a.halfRest}`
                }
              />
            </div>
            <p className="text-[0.84rem] leading-snug text-ink-soft">
              {view === "mod7"
                ? `Huginn starts every prompt from a random state, so two copies of a prompt begin apart. The chart shows their distance on a log scale: it falls from ${pct(m.ratio[0])} to ${pct(m.ratio[LOOPS - 1])}.`
                : `Distance left to the final state, as a share of the distance at loop 4 (median over prompts), so this view starts at loop 4. The “I was n” prompts are halfway there at loop ${a.halfWas}, the rest at loop ${a.halfRest}.`}
            </p>
          </div>
        </div>
      </div>
    </Frame>
  );
}
