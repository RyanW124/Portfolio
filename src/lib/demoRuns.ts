/**
 * What the site counts about its demos and pages, with the labels /admin shows. Shared by the
 * browser (src/lib/track.ts), the API route (/api/track) and /admin, so it imports nothing.
 * src/demos/registry.ts is typed against DEMO_LABELS: a demo added there without a line here
 * (or the reverse) fails the type check.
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
  loops: "Loops: explorer",
  "loops-method": "Loops: how it is measured",
  "loops-shapes": "Loops: three tasks",
  "loops-ends": "Loops: where to read",
  "loops-settle": "Loops: Huginn settling",
} as const;

export type DemoRunId = keyof typeof DEMO_LABELS;

export const DEMO_IDS = Object.keys(DEMO_LABELS) as DemoRunId[];

export function isDemoRunId(id: unknown): id is DemoRunId {
  return typeof id === "string" && Object.hasOwn(DEMO_LABELS, id);
}

/**
 * Ways a demo can go wrong. "Visitor" ones are the visitor's input (a private MAL list), not a
 * fault of the site; /admin shows them apart.
 */
export const FAILURES = {
  crash: { label: "Crashed (the demo threw while rendering)", visitor: false },
  error: { label: "Error (model or data failed to load, or the solver failed)", visitor: false },
  load: { label: "Model failed to load", visitor: false },
  "no-solution": { label: "No solution within the step limit", visitor: false },
  "no-webgl": { label: "No WebGL in this browser (cube demo disabled)", visitor: true },
  "mal-busy": { label: "MAL import: too many imports at once", visitor: false },
  "mal-rate_limited": { label: "MAL import: rate-limited", visitor: false },
  "mal-unavailable": { label: "MAL import: MAL unavailable", visitor: false },
  "mal-forbidden": { label: "MAL import: refused by MAL", visitor: false },
  "mal-http": { label: "MAL import: unexpected HTTP error", visitor: false },
  "mal-network": { label: "MAL import: could not reach the site", visitor: false },
  "mal-bad_username": { label: "MAL import: invalid username", visitor: true },
  "mal-not_found": { label: "MAL import: no such user", visitor: true },
  "mal-private": { label: "MAL import: list is private", visitor: true },
} as const;

export type Failure = keyof typeof FAILURES;
export const FAILURE_IDS = Object.keys(FAILURES) as Failure[];
export const isFailure = (f: unknown): f is Failure => typeof f === "string" && Object.hasOwn(FAILURES, f);

/** How the cube solver ran each counted solve. */
export const CUBE_BACKENDS = {
  webgpu: "Live, on the GPU (WebGPU)",
  wasm: "Live, on the CPU (WebAssembly)",
  recorded: "Replayed a recording (no live solve on this device)",
  starting: "Solve pressed before the model finished loading",
} as const;

export type CubeBackend = keyof typeof CUBE_BACKENDS;
export const CUBE_BACKEND_IDS = Object.keys(CUBE_BACKENDS) as CubeBackend[];
export const isCubeBackend = (b: unknown): b is CubeBackend => typeof b === "string" && Object.hasOwn(CUBE_BACKENDS, b);

/** A page whose visits are counted: "home", an experiment slug or a side quest slug. Checked against the content on the server. */
export const PAGE_KEY_RE = /^[a-z0-9][a-z0-9-]{0,59}$/;

/** The page key for a path: "home" for /, the slug for /experiments/<slug> or /side-quests/<slug>, else null (not counted). */
export function pageKeyFor(pathname: string): string | null {
  if (pathname === "/" || pathname === "") return "home";
  const m = pathname.match(/^\/(?:experiments|side-quests)\/([^/?#]+)\/?$/);
  return m && PAGE_KEY_RE.test(m[1]) ? m[1] : null;
}
