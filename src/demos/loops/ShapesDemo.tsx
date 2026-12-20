"use client";
/**
 * Three tasks side by side at each model's last recorded depth: weekdays (a cycle, written as
 * day names), arithmetic modulo seven (a cycle, written as digits) and ages 0 to 6 (the same
 * digits, no cycle). Measured values, exported by scripts/loops-export.py.
 */
import { useState } from "react";
import type { DemoProps } from "../registry";
import shapes from "./data/shapes.json";
import { Segmented } from "@/components/demo/controls";
import { CentroidMap, Frame, PLOT, Scroll } from "./shared";

type ModelId = keyof typeof shapes;

const MODELS: { value: ModelId; label: string }[] = [
  { value: "llama", label: "Llama" },
  { value: "qwen", label: "Qwen" },
  { value: "ouro", label: "Ouro" },
  { value: "huginn", label: "Huginn" },
  { value: "inkling", label: "Inkling" },
];

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DIGITS = ["0", "1", "2", "3", "4", "5", "6"];

const PANELS = [
  { key: "weekdays", name: "Weekdays", kind: "A cycle, written as day names", labels: DAYS, closed: true, gap: "Sunday back to Monday" },
  { key: "mod7", name: "Modulo seven", kind: "A cycle, written as digits", labels: DIGITS, closed: true, gap: "6 back to 0" },
  { key: "age", name: "Ages 0 to 6", kind: "No cycle, the same digits", labels: DIGITS, closed: false, gap: "" },
] as const;

function Bar({ name, v, color }: { name: string; v: number; color: string }) {
  return (
    <div className="grid grid-cols-[4.6rem_1fr_2.6rem] items-center gap-2 text-[0.82rem]">
      <span className="font-bold">{name}</span>
      <span className="relative h-3 rounded-full border-[2px] border-ink bg-paper" aria-hidden="true">
        <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(0, Math.min(1, v)) * 100}%`, background: color }} />
      </span>
      <span className="num text-right font-bold">{v.toFixed(2)}</span>
    </div>
  );
}

export default function ShapesDemo(_: DemoProps) {
  const [model, setModel] = useState<ModelId>("ouro");
  const m = shapes[model];

  return (
    <Frame
      title="Weekdays, arithmetic modulo seven and ages: how each model arranges the answers"
      status={`${m.name}. Cycle fit: weekdays ${m.weekdays.cyc.toFixed(2)}, modulo seven ${m.mod7.cyc.toFixed(2)}. Digit layouts on modulo seven and ages agree at ${m.agree.toFixed(2)}.`}
      controls={
        <Scroll>
          <Segmented label="Model" value={model} onChange={setModel} options={MODELS} />
        </Scroll>
      }
    >
      <div className="@container p-4 sm:p-5">
        <p className="text-[0.88rem] text-ink-soft">
          <span className="font-bold text-ink">{m.name}</span>, last recorded depth. Each map is drawn from that task&rsquo;s own seven answer centroids.
        </p>
        <div className="mt-3 grid gap-3 @[52rem]:grid-cols-3">
          {PANELS.map((p) => {
            const d = m[p.key];
            const extent = Math.max(...d.xy.flat().map(Math.abs)) * 1.14;
            return (
              <div key={p.key} className="flex flex-col rounded-[var(--radius-kit)] border-[2.5px] border-ink p-3">
                <p className="font-display text-[1.1rem] leading-tight font-bold">{p.name}</p>
                <p className="text-[0.8rem] text-ink-soft">{p.kind}</p>
                <CentroidMap
                  xy={d.xy}
                  labels={[...p.labels]}
                  closed={p.closed}
                  extent={extent}
                  title={`${m.name}, ${p.name}: answer centroids. Cycle fit ${d.cyc.toFixed(2)}, line fit ${d.lin.toFixed(2)}.`}
                  size={250}
                  className="mx-auto block w-full max-w-[250px]"
                />
                <div className="grid gap-1.5">
                  <Bar name="Cycle fit" v={d.cyc} color={PLOT.cobalt} />
                  <Bar name="Line fit" v={d.lin} color={PLOT.red} />
                  <p className="text-[0.78rem] leading-snug text-ink-soft">
                    {p.gap && (
                      <>
                        {p.gap}: <span className="num font-bold text-ink">{d.gap.toFixed(2)}×</span> a normal step.{" "}
                      </>
                    )}
                    Two axes hold <span className="num font-bold text-ink">{Math.round(d.ev * 100)}%</span> of the spread.
                  </p>
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-3 rounded-[var(--radius-kit)] border-[2.5px] border-ink bg-sun-tint px-3 py-2 text-[0.9rem] leading-snug">
          <span className="font-bold">
            Same digits, similar layout: the distances between digits on modulo seven and on ages agree at <span className="num">{m.agree.toFixed(2)}</span>.
          </span>{" "}
          Modulo seven and weekdays share a cycle but not their tokens: they agree at <span className="num">{m.agreeWeek.toFixed(2)}</span>. (Rank correlation over
          the 21 pairs of answers; 1 is a perfect match.)
        </p>
      </div>
    </Frame>
  );
}
