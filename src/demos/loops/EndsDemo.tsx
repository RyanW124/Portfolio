"use client";
/**
 * Ouro at all 192 blocks, and what you would conclude from four readings instead: one at the
 * end of each loop, or one block earlier. Measured values from scripts/loops-export.py.
 */
import { useState } from "react";
import type { DemoProps } from "../registry";
import data from "./data/explorer.json";
import { Segmented } from "@/components/demo/controls";
import { DepthChart, Frame, PLOT, Scroll } from "./shared";

type TaskId = keyof typeof data.labels;
type Metric = "dim" | "tight";
type Read = "all" | "ends" | "before";

const ouro = data.models.ouro;
const ENDS = Array.from({ length: ouro.loops }, (_, k) => (k + 1) * ouro.perLoop - 1);
const BEFORE = ENDS.map((i) => i - 1);
const TASK_NAME: Record<TaskId, string> = { weekdays: "weekdays", mod7: "modulo seven", age: "ages" };

function verdict(metric: Metric, read: Read, task: TaskId): string {
  if (metric === "dim") {
    if (read === "all") return "Inside every loop the dimension rises and falls. The last block of loops 1 and 2 cuts it to roughly a quarter to a half, and one block into the next loop most of that is back.";
    if (read === "ends") return "Read only at the end of each loop, the dimension seems to grow as the model loops.";
    return task === "weekdays"
      ? "One block earlier, loop 1 is still lower than the rest, so on this task the reading point explains only part of the rise."
      : "One block earlier it is nearly flat. Most of the apparent growth came from where we read, not from looping.";
  }
  // On ages the last block loosens the classes by a similar, small amount in every loop, so the
  // sentences about loops 1 and 2 standing out apply only to modulo seven and weekdays.
  const age = task === "age";
  if (read === "all")
    return age
      ? "Every loop after the first starts by tightening the answer classes and then loosens them again. The step up at the very end of each loop is the last block."
      : "Every loop after the first starts by tightening the answer classes and then loosens them again. The spikes at the end of loops 1 and 2 are the last block.";
  if (read === "ends")
    return age
      ? "Read only at the end of each loop, the answer classes look tightest after loop 1 and loosest after loops 2 and 3."
      : "Read only at the end of each loop, the answer classes look loosest in the first two loops.";
  return age
    ? "One block earlier the classes are tighter in every loop. The last block loosens them each time, by 6 to 12%."
    : "One block earlier the classes are tighter in every loop. The last block loosens them each time, most in loops 1 and 2.";
}

export default function EndsDemo(_: DemoProps) {
  const [task, setTask] = useState<TaskId>("age");
  const [metric, setMetric] = useState<Metric>("dim");
  const [read, setRead] = useState<Read>("ends");
  const d = ouro.tasks[task];
  const values = metric === "dim" ? d.pr : d.wb;
  const digits = metric === "dim" ? 1 : 2;
  const name = metric === "dim" ? "Participation ratio" : "Within/between ratio";
  const steps = read === "ends" ? ENDS : read === "before" ? BEFORE : undefined;
  const reading = steps?.map((i) => values[i].toFixed(digits)).join(" → ");

  const controls = (
    <>
      <Scroll>
        <Segmented
          label="Where to read"
          value={read}
          onChange={setRead}
          options={[
            { value: "ends", label: "Loop ends" },
            { value: "before", label: "One block earlier" },
            { value: "all", label: "Every block" },
          ]}
        />
      </Scroll>
      <Segmented
        label="Task"
        value={task}
        onChange={setTask}
        options={[
          { value: "age", label: "Ages" },
          { value: "mod7", label: "Mod 7" },
          { value: "weekdays", label: "Weekdays" },
        ]}
      />
      <Segmented
        label="Measurement"
        value={metric}
        onChange={setMetric}
        options={[
          { value: "dim", label: "Dimension" },
          { value: "tight", label: "Tightness" },
        ]}
      />
    </>
  );

  return (
    <Frame
      title="Ouro at every block, and at four readings"
      status={`${name} on ${TASK_NAME[task]}. ${reading ? `Readings: ${reading}. ` : ""}${verdict(metric, read, task)}`}
      controls={controls}
    >
      <div className="@container p-4 sm:p-5">
        <p className="text-[0.88rem] text-ink-soft">
          <span className="font-bold text-ink">Ouro-2.6B, {TASK_NAME[task]}.</span> {name} after each of its 192 blocks (48 blocks, run 4 times).
          {metric === "tight" && " Lower means tighter answer classes."}
        </p>
        <div className="mt-2">
          <DepthChart
            series={[{ name, values, color: PLOT.cobalt }]}
            loops={ouro.loops}
            perLoop={ouro.perLoop}
            marks={ENDS}
            sample={steps && { steps, digits }}
            height={230}
            label={`${name} after each of Ouro's 192 blocks on ${TASK_NAME[task]}${reading ? `. Highlighted readings: ${reading}` : ""}`}
          />
        </div>
        <div className="mt-3 rounded-[var(--radius-kit)] border-[2.5px] border-ink bg-sun-tint px-3 py-2 text-[0.92rem] leading-snug">
          {reading && (
            <p className="num text-[1.15rem] font-bold text-balance" aria-hidden="true">
              {reading}
            </p>
          )}
          <p>{verdict(metric, read, task)}</p>
        </div>
      </div>
    </Frame>
  );
}
