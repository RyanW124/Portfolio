"use client";
import { useEffect, useRef, useState } from "react";
import { DemoFrame } from "@/components/demo/DemoFrame";
import { KitButton, Segmented } from "@/components/demo/controls";
import { useInView, useReducedMotion } from "@/components/demo/hooks";
import { ArchAnimation, entryFor, STAGES, type ArchData } from "@/lib/arch/animation";
import type { DemoProps } from "./registry";

let dataPromise: Promise<ArchData> | null = null;
export function loadArchData(): Promise<ArchData> {
  if (!dataPromise) {
    dataPromise = fetch("/models/cubenet/arch.json").then((r) => (r.ok ? r.json() : Promise.reject(new Error("arch.json is missing"))));
    dataPromise.catch(() => (dataPromise = null));
  }
  return dataPromise;
}

type Size = "2" | "3" | "4" | "5";

/** "How a cube becomes tokens": ten stages from stickers to the network's answer, all real activations. */
export default function ArchitectureDemo({ compact }: DemoProps) {
  const reduced = useReducedMotion();
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inView = useInView(boxRef);
  const animRef = useRef<ArchAnimation | null>(null);
  const [data, setData] = useState<ArchData | null>(null);
  const [error, setError] = useState("");
  const [stage, setStage] = useState(0);
  const [playing, setPlaying] = useState(!reduced);
  const [size, setSize] = useState<Size>("3");
  const sizeRef = useRef(size);
  sizeRef.current = size;

  useEffect(() => {
    if (!inView || data) return;
    loadArchData().then(setData, (e: Error) => setError(e.message));
  }, [inView, data]);

  useEffect(() => {
    if (!data || !canvasRef.current) return;
    const a = new ArchAnimation(canvasRef.current, data, setStage, reduced);
    animRef.current = a;
    a.setPlaying(!reduced);
    const ro = new ResizeObserver(() => a.resize());
    ro.observe(canvasRef.current);
    a.n = Number(sizeRef.current); // a size picked while the data was loading
    a.resize();
    a.go(0);
    return () => {
      ro.disconnect();
      a.stop();
      animRef.current = null;
    };
  }, [data, reduced]);

  useEffect(() => {
    const a = animRef.current;
    if (!a) return;
    a.setPlaying(playing && inView);
    if (!inView) a.stop();
  }, [playing, inView]);

  useEffect(() => {
    animRef.current?.setSize(Number(size));
  }, [size]);

  const go = (i: number) => {
    setPlaying(false);
    animRef.current?.go(i);
  };
  const s = STAGES[stage];
  const e = data ? entryFor(data, Number(size)) : null;
  const v = e ? s[2](e) : null;
  const headline = v === null ? "" : Number.isInteger(v) ? v.toLocaleString("en-US") : v.toFixed(1);

  const controls = (
    <>
      <KitButton variant="go" icon={playing ? "pause" : "play"} onClick={() => setPlaying((p) => !p)} disabled={!data}>
        {playing ? "Pause" : "Play"}
      </KitButton>
      <KitButton icon="stepBack" onClick={() => go(stage - 1)} disabled={!data}>Back</KitButton>
      <KitButton icon="step" onClick={() => go(stage + 1)} disabled={!data}>Next</KitButton>
      <Segmented label="Cube size" value={size} onChange={setSize} options={[{ value: "2", label: "2×2" }, { value: "3", label: "3×3" }, { value: "4", label: "4×4" }, { value: "5", label: "5×5" }]} />
      {!compact && (
        <div className="ml-auto flex flex-wrap gap-1" role="group" aria-label="Jump to a stage">
          {STAGES.map((st, i) => (
            <button
              key={i}
              type="button"
              onClick={() => go(i)}
              aria-current={i === stage ? "step" : undefined}
              aria-label={`Stage ${i + 1}: ${st[0]}`}
              title={st[0]}
              className={["num size-8 rounded-full border-[2px] text-[0.8rem] font-bold transition-colors", i === stage ? "border-ink bg-ink text-paper" : "border-ink bg-paper hover:bg-sun-tint"].join(" ")}
            >
              {i + 1}
            </button>
          ))}
        </div>
      )}
    </>
  );

  const side = (
    <>
      <div aria-live="polite">
        <p className="text-[0.82rem] font-bold text-ink-soft">Stage {stage + 1}</p>
        <h3 className="font-display text-[1.25rem] leading-tight font-extrabold">{s[0]}</h3>
        <p className="num mt-2 text-[1.6rem] font-medium leading-none">{headline}</p>
        <p className="text-[0.8rem] text-ink-soft">{s[3]}</p>
        <p className="mt-2 text-[0.88rem] leading-snug">{s[1]}</p>
      </div>
    </>
  );

  return (
    <DemoFrame
      title="How the network reads a cube: from stickers to tokens to a move"
      compact={compact}
      status={`Stage ${stage + 1}: ${s[0]}`}
      plot={
        <div ref={boxRef} className="absolute inset-0">
          <canvas
            ref={canvasRef}
            className="block h-full w-full"
            tabIndex={0}
            role="img"
            aria-label={`Animation, stage ${stage + 1} of ${STAGES.length}: ${s[0]}. ${s[1]}`}
            onKeyDown={(ev) => {
              if (ev.key === "ArrowRight") go(stage + 1);
              if (ev.key === "ArrowLeft") go(stage - 1);
              if (ev.key === " ") { ev.preventDefault(); setPlaying((p) => !p); }
            }}
          />
          {!data && (
            <div className="absolute inset-0 grid place-items-center text-ink-soft">{error || "Loading the network's activations…"}</div>
          )}
        </div>
      }
      side={side}
      controls={controls}
    />
  );
}
