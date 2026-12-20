"use client";
/**
 * Scrub through every block of every loop and watch where a model puts its answers. The data is
 * measured, not simulated: answer centroids from five models on three tasks, exported by
 * scripts/loops-export.py. Each frame is a 2-D view of that depth's own centroids, rotated to
 * line up with the next frame so the picture moves smoothly.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { DemoProps } from "../registry";
import data from "./data/explorer.json";
import { KitButton, Readout, Segmented, Slider } from "@/components/demo/controls";
import { useInView, useReducedMotion } from "@/components/demo/hooks";
import { CentroidMap, DepthChart, Frame, Legend, PLOT, RED_TEXT, Scroll, type Series } from "./shared";

type ModelId = keyof typeof data.models;
type TaskId = keyof typeof data.labels;
type Metric = "shape" | "tight" | "dim";

const MODELS: { value: ModelId; label: string }[] = [
  { value: "llama", label: "Llama" },
  { value: "qwen", label: "Qwen" },
  { value: "ouro", label: "Ouro" },
  { value: "huginn", label: "Huginn" },
  { value: "inkling", label: "Inkling" },
];
const TASKS: { value: TaskId; label: string }[] = [
  { value: "weekdays", label: "Weekdays" },
  { value: "mod7", label: "Mod 7" },
  { value: "age", label: "Ages" },
];
const TASK_NAME: Record<TaskId, string> = { weekdays: "weekdays", mod7: "arithmetic modulo seven", age: "ages" };

const NOTE: Record<Metric, string> = {
  shape: "Cycle fit near 1 means the answers are spaced like a ring. Line fit near 1 means a number line.",
  tight: "Within/between ratio. Lower means prompts with the same answer sit closer together, compared with how far apart the answers are.",
  dim: "Participation ratio: roughly how many directions the activations spread over.",
};

/** Pads a counter with figure spaces to the width of its largest value, so the line does not shift. */
const fig = (v: number, max: number) => String(v).padStart(String(max).length, " ");

export default function LoopExplorer(_: DemoProps) {
  const [model, setModel] = useState<ModelId>("ouro");
  const [task, setTask] = useState<TaskId>("weekdays");
  const [metric, setMetric] = useState<Metric>("shape");
  const m = data.models[model];
  const d = m.tasks[task];
  const n = d.xy.length;
  // Opens on the last recorded depth, where the arrangement is the one the write-up describes.
  const [step, setStep] = useState(n - 1);
  const [playing, setPlaying] = useState(false);
  const [played, setPlayed] = useState(false);
  const s = Math.min(step, n - 1);
  const atEnd = s >= n - 1;

  const box = useRef<HTMLDivElement>(null);
  const inView = useInView(box);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!playing || !inView) return;
    // A full pass takes about 12 seconds, never faster than 60 ms or slower than 250 ms a step.
    // Reduced motion: two frames a second, in larger strides.
    const ms = reduced ? 500 : Math.min(250, Math.max(60, 12000 / n));
    const stride = reduced ? Math.max(1, Math.round(n / 24)) : 1;
    const id = setInterval(() => setStep((v) => Math.min(n - 1, v + stride)), ms);
    return () => clearInterval(id);
  }, [playing, inView, n, reduced]);
  useEffect(() => {
    if (atEnd) setPlaying(false);
  }, [atEnd]);

  const scrub = (v: number) => {
    setStep(v);
    setPlaying(false);
  };
  const pickModel = (v: ModelId) => {
    setModel(v);
    setPlaying(false);
    setPlayed(false);
    setStep(data.models[v].tasks[task].xy.length - 1);
  };

  // One view size for the whole run, so the map does not rescale while scrubbing.
  const extent = useMemo(() => Math.max(...d.xy.flat(2).map(Math.abs)) * 1.12, [d]);
  const labels = data.labels[task];
  const looped = m.loops > 0;
  const loop = Math.floor(s / m.perLoop), block = s % m.perLoop;
  const where = looped ? `Loop ${loop + 1} of ${m.loops}, block ${block + 1} of ${m.perLoop}` : `Layer ${s + 1} of ${n}`;
  const whereShown = looped ? `Loop ${fig(loop + 1, m.loops)} of ${m.loops}, block ${fig(block + 1, m.perLoop)} of ${m.perLoop}` : `Layer ${fig(s + 1, n)} of ${n}`;

  const series: Series[] =
    metric === "shape"
      ? [
          { name: "Cycle fit", values: d.cyc, color: PLOT.cobalt },
          { name: "Line fit", values: d.lin, color: PLOT.red, dashed: true },
        ]
      : metric === "tight"
        ? [{ name: "Within/between ratio", values: d.wb, color: PLOT.cobalt }]
        : [{ name: "Participation ratio", values: d.pr, color: PLOT.cobalt }];
  const ends = looped && m.loops <= 4 ? Array.from({ length: m.loops }, (_, k) => (k + 1) * m.perLoop - 1) : undefined;
  const unarranged = Math.round(200 / (labels.length - 1));
  const replay = atEnd && played;

  const controls = (
    <>
      <KitButton
        variant="go"
        icon={playing ? "pause" : replay ? "reset" : "play"}
        onClick={() => {
          if (!playing && atEnd) setStep(0);
          setPlayed(true);
          setPlaying(!playing);
        }}
      >
        {playing ? "Pause" : replay ? "Replay" : "Play"}
      </KitButton>
      <Scroll>
        <Segmented label="Model" value={model} onChange={pickModel} options={MODELS} />
      </Scroll>
      <Segmented
        label="Task"
        value={task}
        onChange={(v) => {
          setTask(v);
          setPlaying(false);
        }}
        options={TASKS}
      />
      <Scroll>
        <Segmented
          label="Measurement"
          value={metric}
          onChange={setMetric}
          options={[
            { value: "shape", label: "Shape" },
            { value: "tight", label: "Tightness" },
            { value: "dim", label: "Dimension" },
          ]}
        />
      </Scroll>
    </>
  );

  return (
    <Frame title="Answer centroids at every block of every loop" status={playing ? "Playing" : `${m.name}, ${TASK_NAME[task]}. ${where}.`} controls={controls}>
      <div ref={box} className="@container p-4 sm:p-5">
        <div className="grid gap-4 @[44rem]:grid-cols-[minmax(0,330px)_minmax(0,1fr)] @[44rem]:gap-7">
          <div>
            <CentroidMap
              xy={d.xy[s]}
              labels={labels}
              closed={task !== "age"}
              extent={extent}
              size={330}
              title={`${m.name}: where the ${labels.length} answers for ${TASK_NAME[task]} sit, ${where}`}
              className="mx-auto block w-full max-w-[330px]"
            />
            <p className="mx-auto max-w-[330px] text-[0.8rem] leading-snug text-ink-soft">
              {task !== "age" && (
                <>
                  <span className="font-bold" style={{ color: RED_TEXT }}>Dashed:</span> from the last answer back to the first.{" "}
                </>
              )}
              These two axes hold <span className="num font-bold text-ink">{Math.round(d.ev[s] * 100)}%</span> of the spread between answers ({unarranged}% would mean
              no arrangement at all).
            </p>
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            <div>
              <p className="font-display text-[1.2rem] leading-tight font-bold">
                {m.name}, {TASK_NAME[task]}
              </p>
              <p className="num text-[0.88rem] text-ink-soft">{whereShown}</p>
            </div>
            <div className="grid grid-cols-2 gap-x-5 gap-y-2 @[28rem]:grid-cols-4">
              <Readout label="Cycle fit" value={d.cyc[s].toFixed(2)} />
              <Readout label="Line fit" value={d.lin[s].toFixed(2)} />
              <Readout label="Within/between" value={d.wb[s].toFixed(2)} />
              <Readout label="Dimension" value={d.pr[s].toFixed(1).padStart(4, " ")} />
            </div>
            <div>
              <Legend series={series} />
              <DepthChart
                series={series}
                loops={m.loops}
                perLoop={m.perLoop}
                cursor={s}
                onScrub={scrub}
                marks={ends}
                domain={metric === "shape" ? [0, 1] : undefined}
                xLabel={m.loops > 4 ? "loop" : looped ? undefined : "layer"}
                label={`${series.map((x) => x.name).join(" and ")} at each of ${n} depths for ${m.name} on ${TASK_NAME[task]}`}
              />
            </div>
            <div className="flex">
              <Slider label={looped ? "Block" : "Layer"} value={s + 1} min={1} max={n} step={1} onChange={(v) => scrub(v - 1)} format={(v) => `${v} / ${n}`} />
            </div>
            <p className="text-[0.84rem] leading-snug text-ink-soft">
              {NOTE[metric]}
              {metric === "tight" && task === "weekdays" && " On weekdays it leaves out prompts with an offset of zero."}
              {ends && " Yellow dots mark the end of each loop."}
              {model === "inkling" && " For Inkling the recording is a running sum that restarts every six blocks, so read its curves six blocks at a time."}
            </p>
          </div>
        </div>
      </div>
    </Frame>
  );
}
