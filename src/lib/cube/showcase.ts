/** Predetermined 4x4x4 to 11x11x11 scrambles with our three shortest recorded solves of each size
 *  (showcase_n<N>.json, from Rubiks/scripts/export_web_showcase_shortest.py). */

/** The network's readings along a recorded solution. At state i: its estimate value[i] and its three
 *  favourite moves, each followed by its probability in thousandths, in top[6i .. 6i + 6). */
export type RecordedTrace = { value: number[]; top: number[] };

export type ShowcaseEntry = {
  kind: "warmup" | "benchmark";
  label: string;
  scramble: number[];
  solution: number[];
  beam: number;
  trace: RecordedTrace;
  /** warm-up: step limit of the live search. */
  maxSteps?: number;
  /** benchmark: a recorded GPU solve. */
  problem?: number;
  loops?: number;
  seconds?: number;
  gpu?: string;
  /** benchmark: how the finding network was trained, completing "The same network, … found" (default: 4x4/5x5 fine-tune). */
  network?: string;
  cayleypy?: { solved: boolean; length: number | null; beam: number; seconds: number } | null;
};
