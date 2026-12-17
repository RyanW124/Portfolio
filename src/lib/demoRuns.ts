/**
 * The demos whose runs are counted, with the short label the private stats page shows.
 * Shared by the browser (reportDemoRun), the API route and the stats page, so it imports
 * nothing. src/demos/registry.ts is typed against these ids: a demo added there without a
 * line here (or the reverse) fails the type check.
 */
export const DEMO_LABELS = {
  "cube-solve": "Cube solver",
  "cube-architecture": "Cube: architecture",
  "cube-tokens": "Cube: token inspector",
  bandit: "Bandit",
  "vitucb-round": "ViT-UCB: one round",
  "vitucb-testing": "ViT-UCB: testing design",
  animerec: "Anime recommender",
  "animerec-pipeline": "Anime: pipeline",
  regmem: "RegMem: two memories",
  "regmem-cycle": "RegMem: update cycle",
  "regmem-results": "RegMem: results",
} as const;

export type DemoRunId = keyof typeof DEMO_LABELS;

export const DEMO_IDS = Object.keys(DEMO_LABELS) as DemoRunId[];

export function isDemoRunId(id: unknown): id is DemoRunId {
  return typeof id === "string" && Object.hasOwn(DEMO_LABELS, id);
}
