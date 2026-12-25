/** Predetermined 4x4x4 to 8x8x8 scrambles (showcase.json, from Rubiks/scripts/export_web_showcase.py and
 *  export_web_showcase_extra.py / export_web_showcase_big.py). */
import type { Trace } from "./protocol";

export type ShowcaseEntry = {
  kind: "warmup" | "benchmark";
  label: string;
  scramble: number[];
  solution: number[];
  beam: number;
  trace: Trace;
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

export type Showcase = {
  siteCheckpoint: string;
  benchCheckpoint: string;
  sizes: Record<string, ShowcaseEntry[]>;
};
