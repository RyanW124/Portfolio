/** Predetermined 4x4x4 / 5x5x5 scrambles (showcase.json, from Rubiks/scripts/export_web_showcase.py). */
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
  /** benchmark: the equal-FLOP H100 run. */
  problem?: number;
  loops?: number;
  seconds?: number;
  gpu?: string;
  cayleypy?: { solved: boolean; length: number | null; beam: number; seconds: number } | null;
};

export type Showcase = {
  siteCheckpoint: string;
  benchCheckpoint: string;
  sizes: Record<string, ShowcaseEntry[]>;
};
