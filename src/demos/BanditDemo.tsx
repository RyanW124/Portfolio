"use client";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { K, LEARNERS, argmax, makeSim, stepSim, type LearnerId, type Sim } from "@/lib/ml/bandit";
import { ink } from "@/lib/colors";
import { DemoFrame } from "@/components/demo/DemoFrame";
import { KitButton, Readout, Segmented, Slider, StatePill, Toggle } from "@/components/demo/controls";
import { prepCanvas, useInView, useReducedMotion, useSize } from "@/components/demo/hooks";
import { Tex } from "@/components/Tex";
import { Icon } from "@/components/Icon";
import type { DemoProps } from "./registry";
import { BanditExplainer } from "./bandit/Explainer";
import { ARMS, LEARNER_META, MarkerSvg, TRUE_GRID, ToyChip, markerPath, regionLabels, rgb, trueOutline, type Label } from "./bandit/arms";

/** Rounds per run; the whole run costs well under a second of CPU. */
const T = 1500;
/** Resolution of the predicted-region field (cells per side): coarser while running. */
const GRID = 36;
const GRID_RUNNING = 24;
/** While running, the field is rebuilt at most this often (ms), whatever the speed. */
const FIELD_EVERY_MS = 200;
/** Top padding of the key strip (px); the square is placed below it. */
const STRIP_TOP = 10;
/** How many recent contexts are drawn on the plane. */
const TRAIL = 40;

/** The scoring rule of each learner, with the live value of the exploration slider c. */
function formula(id: LearnerId, c: number): { title: string; tex: string; note: string } {
  const cc = c.toFixed(1);
  if (id === "greedy")
    return {
      title: "Greedy",
      tex: "a_t = \\arg\\max_k f(x_t, k; \\theta)",
      note: "The same network as NeuralUCB, trained the same way, with no bonus, so c has no effect. It has no notion of what it has not seen, so its regions never look unsure.",
    };
  if (id === "linucb")
    return {
      title: "LinUCB, one ridge model per arm",
      tex: `\\hat\\theta_k^{\\top} z + ${cc}\\,\\alpha \\lVert z \\rVert_{A_k^{-1}},\\; z = [x, 1]`,
      note: `The bonus is scaled by c = ${cc}. Linear in the context, so it can only draw straight boundaries. Here the true regions are a disc, an XOR pattern and a strip.`,
    };
  return {
    title: "NeuralUCB, exact design matrix",
    tex: `\\begin{aligned} &f(x, k; \\theta) \\\\ &\\quad + ${cc}\\,\\nu \\sqrt{g^{\\top} Z^{-1} g / m} \\end{aligned}`,
    note: `The bonus is scaled by c = ${cc}. g is the network's gradient at its current weights; Z = λI + Σ ggᵀ/m over played arms, with Z⁻¹ kept exactly by Sherman–Morrison.`,
  };
}

type Phase = "ready" | "running" | "paused" | "done";

/** A predicted best-arm map with its confidence widths and one label per region. */
type Field = { best: Uint8Array; unsure: Float32Array; n: number; labels: Label[] };

/** The viewed learner's predicted best arm and relative confidence width on a grid. */
function computeField(sim: Sim, id: LearnerId, n: number, ref: number): Field {
  const L = sim.learners[id];
  const best = new Uint8Array(n * n);
  const unsure = new Float32Array(n * n);
  const mu = new Float64Array(K);
  for (let j = 0; j < n; j++) {
    const x2 = 1 - (2 * (j + 0.5)) / n;
    for (let i = 0; i < n; i++) {
      const x1 = -1 + (2 * (i + 0.5)) / n;
      for (let k = 0; k < K; k++) mu[k] = L.predict(x1, x2, k);
      const a = argmax(mu);
      best[j * n + i] = a;
      unsure[j * n + i] = id === "greedy" ? 0 : Math.min(1, L.estimate(x1, x2, a).width / ref);
    }
  }
  return { best, unsure, n, labels: regionLabels(best, n) };
}

/** Mean confidence width over the grid at round 0: the "fully unsure" reference. */
function widthReference(sim: Sim, id: LearnerId): number {
  if (id === "greedy") return 1;
  const L = sim.learners[id];
  let s = 0, c = 0;
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) for (let k = 0; k < K; k++) {
    s += L.estimate(-1 + (2 * (i + 0.5)) / 8, 1 - (2 * (j + 0.5)) / 8, k).width;
    c++;
  }
  return s / c || 1;
}

/** Cumulative regret on a linear axis, styled like the kit's LossChart. */
function RegretChart({ sim, t, viewed }: { sim: Sim; t: number; viewed: LearnerId }) {
  const W = 248, H = 132, padL = 4, padB = 18, padT = 8;
  const stride = 5;
  const top = Math.max(10, ...LEARNERS.map((id) => sim.regret[id][t]));
  const nice = 10 ** Math.floor(Math.log10(top));
  const yMax = Math.ceil(top / (nice / 2)) * (nice / 2);
  const x = (i: number) => padL + (i / T) * (W - padL - 4);
  const y = (v: number) => padT + (1 - v / yMax) * (H - padT - padB);
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-[0.82rem]">
        <span className="font-bold">Cumulative regret</span>
        <span className="num text-ink-soft">0 to {yMax}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label={`Cumulative regret of the three learners over ${t} of ${T} rounds.`}>
        <line x1={padL} x2={W - 4} y1={H - padB} y2={H - padB} stroke={ink.ink} strokeWidth={2} />
        <line x1={padL} x2={W - 4} y1={y(yMax / 2)} y2={y(yMax / 2)} stroke={ink.faint} strokeWidth={1} />
        {t > 1 &&
          LEARNERS.map((id) => {
            const m = LEARNER_META[id];
            const r = sim.regret[id];
            const pts: string[] = [];
            for (let i = 0; i <= t; i += stride) pts.push(`${x(i).toFixed(1)},${y(r[i]).toFixed(1)}`);
            if (t % stride) pts.push(`${x(t).toFixed(1)},${y(r[t]).toFixed(1)}`);
            return (
              <polyline
                key={id}
                fill="none"
                stroke={m.color}
                strokeWidth={id === viewed ? 3.5 : 2.5}
                strokeLinejoin="round"
                strokeDasharray={m.dash ? "5 4" : undefined}
                points={pts.join(" ")}
              />
            );
          })}
        <text x={padL} y={H - 3} fontSize={11} fill={ink.soft}>0</text>
        <text x={W - 4} y={H - 3} fontSize={11} fill={ink.soft} textAnchor="end">{T} rounds</text>
      </svg>
      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[0.8rem]">
        {LEARNERS.map((id) => (
          <li key={id} className="flex items-center gap-1.5">
            <svg width="18" height="6" aria-hidden="true">
              <line x1="0" x2="18" y1="3" y2="3" stroke={LEARNER_META[id].color} strokeWidth="3" strokeDasharray={LEARNER_META[id].dash ? "4 3" : undefined} />
            </svg>
            {LEARNER_META[id].name}
          </li>
        ))}
      </ul>
    </div>
  );
}

const PALE_SWATCH = { background: `linear-gradient(90deg, ${ink.paper}, ${rgb(ARMS[0].fill)})` };

/** Full key to the context plane: arm colours, shapes and the marks drawn on it. */
function PlaneLegend() {
  return (
    <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[0.8rem] leading-tight" aria-label="Key to the context plane">
      {ARMS.map((a, k) => (
        <li key={a.name} className="flex items-center gap-2">
          <MarkerSvg arm={k} />
          <span><span className="font-bold">{a.name}</span> <span className="text-ink-soft">{a.where}</span></span>
        </li>
      ))}
      <li className="mt-1 flex items-center gap-2">
        <svg width="14" height="6" aria-hidden="true" className="shrink-0"><line x1="0" x2="14" y1="3" y2="3" stroke={ink.ink} strokeWidth="2" strokeDasharray="4 3" /></svg>
        <span className="text-ink-soft">True best arm</span>
      </li>
      <li className="flex items-center gap-2">
        <MarkerSvg arm={0} hollow />
        <span className="text-ink-soft">Hollow = wrong arm played</span>
      </li>
      <li className="flex items-center gap-2">
        <span aria-hidden="true" className="inline-block h-3.5 w-3.5 shrink-0 rounded-[4px] border-[1.5px] border-ink" style={PALE_SWATCH} />
        <span className="text-ink-soft">Paler = less sure</span>
      </li>
    </ul>
  );
}

/** One-row key over the plot, for the home card and narrow layouts where the full key does not fit beside the square. */
function PlaneKeyStrip({ showTrue }: { showTrue: boolean }) {
  return (
    <ul className="m-0 flex list-none flex-wrap items-center justify-center gap-x-3 gap-y-1 p-0 text-[0.75rem] leading-tight" aria-label="Key to the context plane">
      <li className="flex"><ToyChip /></li>
      {ARMS.map((a, k) => (
        <li key={a.name} className="flex items-center gap-1">
          <MarkerSvg arm={k} size={12} />
          <span className="font-bold">{k + 1}</span>
          <span className="sr-only">{`${a.name}, ${a.where}`}</span>
        </li>
      ))}
      <li className="flex items-center gap-1 text-ink-soft">
        <MarkerSvg arm={0} hollow size={12} />
        wrong arm
      </li>
      <li className="flex items-center gap-1 text-ink-soft">
        <span aria-hidden="true" className="inline-block size-3 shrink-0 rounded-[4px] border-[1.5px] border-ink" style={PALE_SWATCH} />
        pale = unsure
      </li>
      {showTrue && (
        <li className="flex items-center gap-1 text-ink-soft">
          <svg width="14" height="6" aria-hidden="true" className="shrink-0"><line x1="0" x2="14" y1="3" y2="3" stroke={ink.ink} strokeWidth="2" strokeDasharray="4 3" /></svg>
          true best
        </li>
      )}
    </ul>
  );
}

/** Body font for canvas text, read once (canvas cannot use CSS variables). */
let canvasFont = "";
const bodyFont = () => (canvasFont ||= getComputedStyle(document.body).fontFamily);

type Tab = "play" | "explain";
const TABS: { value: Tab; label: string; icon: "play" | "flask" }[] = [
  { value: "play", label: "Play", icon: "play" },
  { value: "explain", label: "How it works", icon: "flask" },
];

/** "Play" | "How it works": a tablist in the kit's segmented-pill look, with arrow-key movement. */
function ViewTabs({ value, onChange, ids }: { value: Tab; onChange: (v: Tab) => void; ids: (t: Tab) => { tab: string; panel: string } }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (ev: React.KeyboardEvent, i: number) => {
    const n = TABS.length;
    const to = ev.key === "ArrowRight" ? (i + 1) % n : ev.key === "ArrowLeft" ? (i - 1 + n) % n : ev.key === "Home" ? 0 : ev.key === "End" ? n - 1 : -1;
    if (to < 0) return;
    ev.preventDefault();
    onChange(TABS[to].value);
    refs.current[to]?.focus();
  };
  return (
    <div role="tablist" aria-label="Demo view" className="inline-flex h-10 items-center rounded-full border-[2.5px] border-ink bg-paper p-[3px]">
      {TABS.map((t, i) => {
        const on = t.value === value;
        return (
          <button
            key={t.value}
            ref={(el) => { refs.current[i] = el; }}
            id={ids(t.value).tab}
            type="button"
            role="tab"
            aria-selected={on}
            aria-controls={ids(t.value).panel}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(t.value)}
            onKeyDown={(ev) => onKey(ev, i)}
            className={[
              "inline-flex h-full items-center gap-1.5 rounded-full px-3 text-[0.9rem] font-bold whitespace-nowrap transition-colors",
              on ? "bg-ink text-paper" : "hover:bg-sun-tint",
            ].join(" ")}
          >
            <Icon name={t.icon} size={15} />
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

const isLearner = (v: unknown): v is LearnerId => typeof v === "string" && (LEARNERS as readonly string[]).includes(v);

export default function BanditDemo({ compact, initialState }: DemoProps) {
  const [seed, setSeed] = useState(1);
  const [viewed, setViewed] = useState<LearnerId>(isLearner(initialState) ? initialState : "neuralucb");
  const [c, setC] = useState(1);
  const [sigma, setSigma] = useState(0.1);
  const [speed, setSpeed] = useState(6);
  const [showTrue, setShowTrue] = useState(true);
  const [phase, setPhase] = useState<Phase>("ready");
  const [t, setT] = useState(0);
  const [status, setStatus] = useState("");
  // "How it works" pauses the run (the loop below only ticks on the Play tab); coming back resumes it.
  const [tab, setTab] = useState<Tab>("play");
  const onPlayTab = compact || tab === "play";
  const uid = useId();
  const tabIds = (v: Tab) => ({ tab: `${uid}-tab-${v}`, panel: `${uid}-panel-${v}` });

  const reduced = useReducedMotion();
  const [boxRef, size] = useSize<HTMLDivElement>();
  const [stripRef, strip] = useSize<HTMLDivElement>();
  const inView = useInView(boxRef);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // The simulation is mutable and lives outside React state; `t` is the render trigger.
  // A new seed or a replay builds a fresh one (same seed = same contexts, noise and weights).
  const [runId, setRunId] = useState(0);
  const sim = useMemo(() => makeSim(seed, T), [seed, runId]); // eslint-disable-line react-hooks/exhaustive-deps
  const refWidth = useMemo(
    () => ({ greedy: 1, linucb: widthReference(sim, "linucb"), neuralucb: widthReference(sim, "neuralucb") }),
    [sim],
  );
  const simRef = useRef(sim);
  simRef.current = sim;
  const fieldRef = useRef<{ field: Field; t: number; id: LearnerId; sim: Sim; at: number } | null>(null);
  const autoStarted = useRef(false);
  const settings = useRef({ c, sigma, speed });
  settings.current = { c, sigma, speed };

  const outline = useMemo(() => trueOutline(TRUE_GRID), []);

  // Square plane centred in the plot area.
  // The full key sits beside the square when there is room; otherwise a one-row key strip
  // takes a band at the top of the plot and the square fits below it.
  const view = useMemo(() => {
    const w = size.w || 1, h = size.h || 1;
    const pad = w < 420 ? 14 : 22;
    const fullSide = Math.max(40, Math.min(w, h) - 2 * pad);
    const legendInPlot = (w - fullSide) / 2 >= 190;
    // The observer reports the strip's content height, without its top padding.
    // Under the strip only a small gap is needed above the square.
    const band = legendInPlot ? 0 : Math.max(0, STRIP_TOP + strip.h + 6 - pad);
    const side = Math.max(40, Math.min(w, h - band) - 2 * pad);
    return { w, h, side, left: (w - side) / 2, top: band + (h - band - side) / 2, legendInPlot };
  }, [size, strip.h]);

  // Hidden (the How it works tab is open): the observer reports 0×0. Skip drawing so the canvas
  // keeps its last frame and is correct the moment the Play tab comes back.
  const hidden = size.w === 0 || size.h === 0;

  const draw = useCallback(
    (running: boolean) => {
      if (hidden) return;
      const ctx = prepCanvas(canvasRef.current, view.w, view.h);
      if (!ctx) return;
      // The field costs far more than a round, so while running it is rebuilt on a coarser grid
      // and at most every FIELD_EVERY_MS, however many rounds each frame plays.
      const n = running && sim.t < T ? GRID_RUNNING : GRID;
      const now = performance.now();
      const cached = fieldRef.current;
      const fresh = !cached || cached.sim !== sim || cached.id !== viewed;
      const stale = fresh || cached.t !== sim.t || cached.field.n !== n;
      const due = fresh || !running || sim.t >= T || now - cached.at >= FIELD_EVERY_MS;
      if (stale && due) {
        fieldRef.current = { field: computeField(sim, viewed, n, refWidth[viewed]), t: sim.t, id: viewed, sim, at: now };
      }
      const { field } = fieldRef.current!;
      const { side, left, top } = view;

      // Predicted best arm; paler where the learner is unsure (wide bonus).
      const img = ctx.createImageData(field.n, field.n);
      for (let q = 0; q < field.n * field.n; q++) {
        const col = ARMS[field.best[q]].fill;
        // Fully pale at about half the starting width or more; full colour as the width shrinks.
        const s = 1 - 0.88 * Math.min(1, field.unsure[q] / 0.55);
        img.data[q * 4] = 255 + (col[0] - 255) * s;
        img.data[q * 4 + 1] = 255 + (col[1] - 255) * s;
        img.data[q * 4 + 2] = 255 + (col[2] - 255) * s;
        img.data[q * 4 + 3] = 255;
      }
      const off = new OffscreenCanvas(field.n, field.n);
      off.getContext("2d")!.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(off, left, top, side, side);

      // True best-arm regions.
      if (showTrue) {
        const g = TRUE_GRID - 1;
        ctx.strokeStyle = ink.ink;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        for (const [a, b, cc, d] of outline) {
          ctx.moveTo(left + (a / g) * side, top + (b / g) * side);
          ctx.lineTo(left + (cc / g) * side, top + (d / g) * side);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Arm numbers on each predicted region, so the map does not rely on colour alone.
      ctx.font = `800 ${view.w < 420 ? 12 : 14}px ${bodyFont()}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = ink.paper;
      ctx.fillStyle = ink.ink;
      for (const lb of field.labels) {
        const lx = left + ((lb.i + 0.5) / field.n) * side;
        const ly = top + ((lb.j + 0.5) / field.n) * side;
        ctx.strokeText(String(lb.arm + 1), lx, ly);
        ctx.fillText(String(lb.arm + 1), lx, ly);
      }
      ctx.textBaseline = "alphabetic";

      // Recent contexts, marked with the shape and colour of the arm the viewed learner played.
      // Hollow = not the best arm; hollow marks get an ink ring so they read on any fill.
      const { ctx: xs } = sim.stream;
      const played = sim.played[viewed], correct = sim.correct[viewed];
      const r = view.w < 420 ? 3.5 : 4.5;
      for (let s = Math.max(0, sim.t - TRAIL); s < sim.t; s++) {
        const px = left + ((xs[2 * s] + 1) / 2) * side;
        const py = top + ((1 - xs[2 * s + 1]) / 2) * side;
        const newest = s === sim.t - 1;
        const rr = newest ? r + 2.5 : r;
        const arm = ARMS[played[s]];
        if (correct[s]) {
          markerPath(ctx, arm.shape, px, py, rr);
          ctx.fillStyle = arm.stroke;
          ctx.fill();
          ctx.lineWidth = newest ? 2.5 : 1.25;
          ctx.strokeStyle = ink.ink;
          ctx.stroke();
        } else {
          markerPath(ctx, arm.shape, px, py, rr + 1.7);
          ctx.lineWidth = newest ? 2 : 1.25;
          ctx.strokeStyle = ink.ink;
          ctx.stroke();
          markerPath(ctx, arm.shape, px, py, rr);
          ctx.fillStyle = ink.paper;
          ctx.fill();
          ctx.lineWidth = newest ? 3 : 2.25;
          ctx.strokeStyle = arm.stroke;
          ctx.stroke();
        }
      }

      // Frame and axis names.
      ctx.strokeStyle = ink.ink;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(left, top, side, side);
      // Axis names only where there is room outside the frame.
      if (view.h - (top + side) >= 18 && left >= 18) {
        ctx.font = `700 13px ${bodyFont()}`;
        ctx.fillStyle = ink.soft;
        ctx.textAlign = "right";
        ctx.fillText("x₁ →", left + side, top + side + 16);
        ctx.textAlign = "left";
        ctx.save();
        ctx.translate(left - 8, top + side);
        ctx.rotate(-Math.PI / 2);
        ctx.fillText("x₂ →", 0, 0);
        ctx.restore();
      }
    },
    [hidden, view, viewed, sim, refWidth, showTrue, outline],
  );

  // Redraw on every change of round, view or settings.
  const running = phase === "running";
  useEffect(() => { draw(running); }, [draw, t, running]);

  const announceEnd = useCallback(() => {
    const s = simRef.current!;
    setStatus(
      `Round ${s.t} of ${T}. Cumulative regret: ` +
        LEARNERS.map((id) => `${LEARNER_META[id].name} ${s.regret[id][s.t].toFixed(1)}`).join(", ") + ".",
    );
  }, []);

  const runToEnd = useCallback(() => {
    const s = simRef.current!;
    while (stepSim(s, settings.current.c, settings.current.sigma));
    setT(s.t);
    setPhase("done");
    announceEnd();
  }, [announceEnd]);

  // Animation loop: a few rounds per frame, paused when the demo is off screen.
  useEffect(() => {
    if (phase !== "running" || !onPlayTab) return;
    if (reduced) { runToEnd(); return; }
    if (!inView) return;
    let raf = 0;
    const tick = () => {
      const s = simRef.current!;
      for (let k = 0; k < settings.current.speed; k++) if (!stepSim(s, settings.current.c, settings.current.sigma)) break;
      setT(s.t);
      if (s.t >= T) { setPhase("done"); announceEnd(); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, inView, reduced, runToEnd, announceEnd, onPlayTab]);

  // Start once on first sight, unless the reader prefers reduced motion.
  useEffect(() => {
    if (inView && onPlayTab && !reduced && !autoStarted.current && phase === "ready") {
      autoStarted.current = true;
      setPhase("running");
    }
  }, [inView, onPlayTab, reduced, phase]);

  const play = () => {
    autoStarted.current = true;
    if (phase === "running") { setPhase("paused"); announceEnd(); return; }
    if (phase === "done") {
      // Same seed, from the start: the same contexts and noise play out again.
      setRunId((r) => r + 1);
      setT(0);
    }
    setStatus("Running.");
    setPhase("running");
  };

  const step = () => {
    autoStarted.current = true;
    const s = simRef.current!;
    if (phase === "running") setPhase("paused");
    if (stepSim(s, c, sigma)) {
      setT(s.t);
      const id = viewed;
      const a = s.played[id][s.t - 1];
      setStatus(`Round ${s.t}: ${LEARNER_META[id].name} played ${ARMS[a].name}${s.correct[id][s.t - 1] ? ", the best arm" : ", not the best arm"}.`);
      if (s.t >= T) setPhase("done");
      else if (phase === "ready") setPhase("paused");
    }
  };

  const newSeed = () => {
    autoStarted.current = true;
    const next = seed + 1;
    setSeed(next);
    setT(0);
    setPhase("ready");
    setStatus(`New seed ${next}: fresh contexts, noise and network weights. Press Play.`);
  };

  const state =
    phase === "ready" ? { word: "Ready", tone: "idle" as const }
    : phase === "running" ? { word: "Running", tone: "busy" as const }
    : phase === "paused" ? { word: "Paused", tone: "idle" as const }
    : { word: "Done", tone: "good" as const };

  const reg = (id: LearnerId) => sim.regret[id][sim.t].toFixed(1).padStart(5, " ");

  const controls = (
    <>
      <KitButton variant="go" icon={phase === "running" ? "pause" : "play"} onClick={play}>
        {phase === "running" ? "Pause" : phase === "paused" ? "Resume" : phase === "done" ? "Replay" : "Play"}
      </KitButton>
      {!compact && (
        <KitButton icon="step" onClick={step} disabled={sim.t >= T} label="Step one round">
          Step
        </KitButton>
      )}
      <KitButton icon="shuffle" onClick={newSeed}>
        New seed
      </KitButton>
      <Segmented
        label="Learner shown on the plane"
        value={viewed}
        onChange={(v) => {
          setViewed(v);
          setStatus(`Showing ${LEARNER_META[v].name}'s predicted best arm.`);
        }}
        options={LEARNERS.map((id) => ({ value: id, label: LEARNER_META[id].name }))}
      />
      {!compact && (
        <>
          <Slider label="Exploration c" value={c} min={0} max={3} step={0.1} onChange={setC} format={(v) => `${v.toFixed(1)}×`} />
          <Slider label="Noise σ" value={sigma} min={0} max={0.3} step={0.01} onChange={setSigma} format={(v) => v.toFixed(2)} />
          <Slider label="Speed" value={speed} min={1} max={25} step={1} onChange={setSpeed} format={(v) => `${v} / frame`} />
          <Toggle label="True regions" checked={showTrue} onChange={setShowTrue} />
        </>
      )}
      <div className="ml-auto flex flex-wrap items-center gap-x-5 gap-y-2">
        <Readout label="Round" value={String(sim.t).padStart(4, " ")} />
        {/* The home card has room for one row: there it shows the viewed learner only. */}
        {(compact ? [viewed] : LEARNERS).map((id) => (
          <Readout key={id} label={`${LEARNER_META[id].name} ${compact ? "toy regret" : "regret"}`} value={reg(id)} />
        ))}
        {!compact && <StatePill state={state.word} tone={state.tone} />}
      </div>
    </>
  );

  // The full key sits beside the square when there is room; else a key strip tops the plot
  // (and the full key also goes in the side panel).
  const { legendInPlot } = view;
  const f = formula(viewed, c);
  const ok = sim.t > 0 ? sim.correct[viewed].subarray(Math.max(0, sim.t - 100), sim.t) : null;
  const hit = ok ? ok.reduce((a, b) => a + b, 0) / ok.length : 0;

  const frame = (
    <DemoFrame
      title="A toy contextual bandit: three learners on the same stream of contexts"
      compact={compact}
      status={status}
      plot={
        <div ref={boxRef} className="absolute inset-0">
          {legendInPlot && (
            <>
              <div className="pointer-events-none absolute top-4 left-4 w-[170px]">
                <PlaneLegend />
              </div>
              <div className="pointer-events-none absolute top-4 right-4">
                <ToyChip />
              </div>
            </>
          )}
          <div ref={stripRef} className={legendInPlot ? "hidden" : "pointer-events-none absolute inset-x-0 top-0 px-3"} style={{ paddingTop: STRIP_TOP }}>
            <PlaneKeyStrip showTrue={showTrue} />
          </div>
          <canvas
            ref={canvasRef}
            className="block h-full w-full"
            role="img"
            aria-label={`Context plane, round ${sim.t} of ${T}. Colored regions show the arm ${LEARNER_META[viewed].name} predicts is best; paler means less sure. ${showTrue ? "Dashed lines mark the true best-arm regions. " : ""}Dots are the last ${TRAIL} contexts, filled when the best arm was played. ${ok ? `Best arm played in ${(hit * 100).toFixed(0)}% of the last ${ok.length} rounds.` : ""}`}
          />
        </div>
      }
      side={
        <>
          <RegretChart sim={sim} t={sim.t} viewed={viewed} />
          <div className="text-[0.95rem]">
            <p className="mb-1 text-[0.82rem] font-bold">{f.title}</p>
            <Tex display>{f.tex}</Tex>
            <p className="mt-2 text-[0.85rem] leading-snug text-ink-soft">{f.note}</p>
          </div>
          {!legendInPlot && <PlaneLegend />}
        </>
      }
      controls={controls}
    />
  );

  // The home card keeps the Play view only; the tab bar would push its controls off the card.
  if (compact) return frame;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b-[3px] border-ink bg-board px-3 py-2.5 sm:px-4">
        <ViewTabs value={tab} onChange={setTab} ids={tabIds} />
        <p className="hidden text-[0.85rem] text-ink-soft sm:block">A toy contextual bandit: 4 arms, 3 learners</p>
      </div>
      <div id={tabIds("play").panel} role="tabpanel" aria-labelledby={tabIds("play").tab} hidden={tab !== "play"}>
        {frame}
      </div>
      <div id={tabIds("explain").panel} role="tabpanel" aria-labelledby={tabIds("explain").tab} hidden={tab !== "explain"} tabIndex={0}>
        {tab === "explain" && (
          <BanditExplainer
            sigma={sigma}
            rounds={T}
            onPlay={() => {
              setTab("play");
              document.getElementById(tabIds("play").tab)?.focus();
            }}
          />
        )}
      </div>
    </div>
  );
}
