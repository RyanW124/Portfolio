import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import type { DemoRunId } from "@/lib/demoRuns";

/**
 * The single place demos are registered. A new interactive demo is a new file in
 * src/demos plus one line here; MDX then embeds it with <Demo id="..." />.
 * Projects that need no custom demo use the generic MDX components instead
 * (<Figure>, <LinePlot>, equations) and touch no code at all.
 */
export type DemoProps = { compact?: boolean; initialState?: string };

type Entry = {
  component: LazyExoticComponent<ComponentType<DemoProps>>;
  /** Accessible name of the figure. */
  title: string;
};

/** Keyed by the ids in src/lib/demoRuns.ts, so every demo has a run counter and a stats label. */
export const demos: Record<DemoRunId, Entry> = {
  "cube-solve": { title: "A transformer solving a Rubik's cube in your browser", component: lazy(() => import("./CubeSolveDemo")) },
  "cube-architecture": { title: "How the network reads a cube: from stickers to tokens to a move", component: lazy(() => import("./ArchitectureDemo")) },
  "cube-tokens": { title: "Inspect one token of a scrambled 3x3: its vector and its attention bias", component: lazy(() => import("./TokenInspectorDemo")) },
  bandit: { title: "A toy contextual bandit: greedy, LinUCB and NeuralUCB on the same contexts", component: lazy(() => import("./BanditDemo")) },
  "vitucb-round": { title: "One round of ViT-UCB: predict, add a gradient bonus, pick, observe, update", component: lazy(() => import("./vitucb/RoundDiagram")) },
  "vitucb-testing": { title: "How ViT-UCB is being tested: the stages of the testing design", component: lazy(() => import("./vitucb/TestingPipeline")) },
  animerec: { title: "A two-tower recommender running in your browser: build a list, get recommendations", component: lazy(() => import("./AnimeRecDemo")) },
  "animerec-pipeline": { title: "The full pipeline: candidate sources, ranker and re-rank, with offline results", component: lazy(() => import("./animerec/PipelineDemo")) },
  regmem: { title: "One user, two memories: append-only storage and RegMem under the same memory cap", component: lazy(() => import("./regmem/MemoryDemo")) },
  "regmem-cycle": { title: "One RegMem update: build a candidate, run the test gate, then commit, repair, fall back or reject", component: lazy(() => import("./regmem/UpdateCycle")) },
  "regmem-results": { title: "RegMem's MemConflict results at a 2,000-token memory cap", component: lazy(() => import("./regmem/ResultsDemo")) },
  loops: { title: "Inside a looped transformer: where the answers sit at every block of every loop", component: lazy(() => import("./loops/LoopExplorer")) },
  "loops-method": { title: "How a manifold is extracted: run the prompt, read after every block, group by answer, average, join in order", component: lazy(() => import("./loops/MethodDemo")) },
  "loops-shapes": { title: "Weekdays, modulo seven and ages: the same digits get a similar layout", component: lazy(() => import("./loops/ShapesDemo")) },
  "loops-ends": { title: "Ouro at every block, and what four readings at the loop ends would show", component: lazy(() => import("./loops/EndsDemo")) },
  "loops-settle": { title: "Huginn over 32 loops: copies of a prompt converge, and one phrasing settles late", component: lazy(() => import("./loops/SettleDemo")) },
};

export type DemoId = keyof typeof demos;
