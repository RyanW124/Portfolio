/// <reference lib="webworker" />
/**
 * Runs the cube network (ONNX, exported by Rubiks/scripts/export_web.py) and
 * the beam search off the main thread. The onnxruntime-web runtime is loaded by
 * URL from /ort (copied there by scripts/copy-ort.mjs), so its large WASM files
 * never pass through the bundler.
 */
import { beamSearch } from "./search";
import { applyMove, prepare, toggleParity, type Cube, type CubeTables, type Manifest } from "./sim";
import { parityFromState } from "./state";
import type { WorkerIn, WorkerOut } from "./protocol";

type Ort = typeof import("onnxruntime-web");
type Session = import("onnxruntime-web").InferenceSession;

const ctx = self as unknown as DedicatedWorkerGlobalScope;
let ort: Ort | null = null;
type Backend = "webgpu" | "wasm";
/** One model per size, cached as a promise so overlapping requests share a single load. */
const loaded = new Map<number, Promise<{ cube: Cube; session: Session; backend: Backend }>>();
let manifest: Manifest | null = null;
let stopRequested = false;
let forceCpu = false;
let threadOverride = 0;
/** A phone or tablet: short on memory. */
let smallDevice = false;

function post(msg: WorkerOut) {
  ctx.postMessage(msg);
}

/** Whether this device will run the network on WebGPU (decided once, before ORT starts). */
let gpuChoice: Promise<boolean> | null = null;
function wantWebGpu(): Promise<boolean> {
  if (!gpuChoice) {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
    gpuChoice = forceCpu || !gpu ? Promise.resolve(false) : gpu.requestAdapter().then((a) => Boolean(a), () => false);
  }
  return gpuChoice;
}

async function loadOrt(): Promise<Ort> {
  if (ort) return ort;
  const useGpu = await wantWebGpu();
  // The WebGPU edition always loads a 29 MB WASM binary, even when it runs on the CPU; the
  // CPU-only edition loads the plain 15 MB one. Phones run on the CPU and are short on memory.
  const url = new URL(useGpu ? "/ort/ort.webgpu.min.mjs" : "/ort/ort.wasm.min.mjs", ctx.location.origin).href;
  const mod = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url)) as Ort;
  mod.env.wasm.wasmPaths = new URL("/ort/", ctx.location.origin).href;
  // CPU threads only help the WASM backend. On the WebGPU path they would only cost memory: each
  // thread loads and compiles its own copy of the 28 MB runtime, which pushed iPhones over
  // Safari's per-tab memory limit.
  mod.env.wasm.numThreads = threadOverride || (!useGpu && ctx.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1);
  mod.env.logLevel = "error";
  ort = mod;
  return mod;
}

function load(N: number, base: string) {
  let pending = loaded.get(N);
  if (!pending) {
    pending = createSession(N, base);
    pending.catch(() => loaded.delete(N));
    loaded.set(N, pending);
  }
  return pending;
}

// ---- Download progress, for the start screen on phones. The files are served compressed, so a
// response carries no usable length: totals come from the manifests (uncompressed sizes) and the
// bytes are counted as they stream in, after decompression.
const received = new Map<string, number>();
let expectedTotal = 0;
let lastProgress = 0;
function reportProgress(force = false) {
  const now = performance.now();
  if (!expectedTotal || (!force && now - lastProgress < 100)) return;
  lastProgress = now;
  let loaded = 0;
  for (const n of received.values()) loaded += n;
  post({ type: "loading", loaded: Math.min(loaded, expectedTotal), total: expectedTotal });
}

/**
 * Fetches a file, counting its bytes as they arrive. With `keep`, returns them in one buffer
 * (allocated at the expected size up front, so a phone never holds two copies); without, it only
 * warms the HTTP cache for a later fetch by someone else (the ONNX runtime) and keeps nothing.
 */
async function fetchCounted(url: string, key: string, expected: number, keep: true): Promise<Uint8Array>;
async function fetchCounted(url: string, key: string, expected: number, keep: false): Promise<null>;
async function fetchCounted(url: string, key: string, expected: number, keep: boolean): Promise<Uint8Array | null> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`could not load ${key} (${r.status})`);
  if (!r.body) {
    const b = new Uint8Array(await r.arrayBuffer());
    received.set(key, b.byteLength);
    reportProgress();
    return keep ? b : null;
  }
  const reader = r.body.getReader();
  let buf = keep ? new Uint8Array(Math.max(expected, 1)) : null;
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (buf) {
      if (n + value.byteLength > buf.byteLength) {
        const grown = new Uint8Array(Math.max(buf.byteLength * 2, n + value.byteLength));
        grown.set(buf.subarray(0, n));
        buf = grown;
      }
      buf.set(value, n);
    }
    n += value.byteLength;
    received.set(key, n);
    reportProgress();
  }
  return buf ? (n === buf.byteLength ? buf : buf.slice(0, n)) : null;
}

let ortSizes: Promise<Record<string, number>> | null = null;
/** Sizes of the runtime's WASM binaries (public/ort/manifest.json, written by scripts/copy-ort.mjs). */
function ortWasmSizes(): Promise<Record<string, number>> {
  ortSizes ??= fetch(new URL("/ort/manifest.json", ctx.location.origin).href)
    .then((r) => (r.ok ? (r.json() as Promise<Record<string, number>>) : {}))
    .catch(() => ({}));
  return ortSizes;
}

let weightsPromise: Promise<Uint8Array> | null = null;
/** The shared weights, fetched once per page and reused by every size's session. */
function sharedWeights(base: string, file: string, bytes: number): Promise<Uint8Array> {
  if (!weightsPromise) {
    weightsPromise = fetchCounted(base + file, file, bytes, true);
    weightsPromise.catch(() => (weightsPromise = null));
  }
  return weightsPromise;
}

async function createSession(N: number, base: string) {
  if (!manifest) manifest = (await (await fetch(base + "manifest.json")).json()) as Manifest;
  const entry = manifest.sizes.find((s) => s.N === N);
  if (!entry) throw new Error(`no exported model for N = ${N}`);
  // The CPU runtime's binary is fetched here first, counted, so the progress bar covers the whole
  // download; the runtime's own fetch then comes from the HTTP cache. (The WebGPU edition picks
  // its binary itself, so on desktops only the model files are counted.)
  const wasmFile = "ort-wasm-simd-threaded.wasm";
  const wasmBytes = !ort && !(await wantWebGpu()) ? ((await ortWasmSizes())[wasmFile] ?? 0) : 0;
  const graphBytes = entry.graphBytes ?? 0;
  received.clear();
  expectedTotal = (weightsPromise ? 0 : manifest.weights.bytes) + graphBytes + wasmBytes;
  reportProgress(true);
  const [tables, model, weights] = await Promise.all([
    fetch(base + entry.tables).then((r) => r.json() as Promise<CubeTables>),
    fetchCounted(base + entry.model, entry.model, graphBytes, true),
    sharedWeights(base, manifest.weights.file, manifest.weights.bytes),
    wasmBytes ? fetchCounted(new URL(`/ort/${wasmFile}`, ctx.location.origin).href, wasmFile, wasmBytes, false) : null,
  ]);
  reportProgress(true);
  const o = await loadOrt();
  // Every size's graph points at the same weights file: one network, downloaded once.
  const externalData = [{ path: manifest.weights.file, data: weights }];
  let session: Session | null = null;
  let backend: Backend = "wasm";
  if (await wantWebGpu()) {
    try {
      session = await o.InferenceSession.create(model, { executionProviders: ["webgpu"], logSeverityLevel: 3, externalData });
      backend = "webgpu";
    } catch {
      session = null;
    }
  }
  if (!session) {
    session = await o.InferenceSession.create(model, { executionProviders: ["wasm"], logSeverityLevel: 3, externalData });
    backend = "wasm";
  }
  // The runtime copied the weights into its own memory; on phones drop this 10.7 MB JS copy
  // (another size re-fetches it from the HTTP cache).
  if (smallDevice) weightsPromise = null;
  return { cube: prepare(tables), session, backend };
}

/**
 * States per network call. One call needs about 2.8 MB per state (the attention bias and
 * scores are batch x 8 heads x 72 x 72 per block), so a whole 256-state beam at once peaks
 * near 700 MB and phones kill the tab. Every call uses exactly CHUNK states (a short chunk is
 * padded by repeating its last state), so the runtime sees ONE input shape and allocates its
 * buffers once instead of once per beam size. States are scored independently, so padding
 * and chunking leave the outputs unchanged.
 */
let CHUNK = 32;

/**
 * Every network call goes through this queue, one at a time. A scramble's reading and a solve
 * can be requested back to back, and concurrent runs on one onnxruntime-web session can hang.
 */
let runQueue: Promise<unknown> = Promise.resolve();
function runExclusive<T>(job: () => Promise<T>): Promise<T> {
  const next = runQueue.then(job, job);
  runQueue = next.catch(() => undefined);
  return next;
}

/**
 * Lets queued messages (a Stop) run. On the WASM backend `session.run` computes synchronously, so
 * without this the worker never reads a Stop until the whole search is over. A MessageChannel
 * task, unlike setTimeout, has no minimum delay, so the WebGPU path does not slow down.
 */
const yieldChannel = new MessageChannel();
const yieldWaiters: (() => void)[] = [];
yieldChannel.port1.onmessage = () => yieldWaiters.shift()?.();
function yieldToEvents(): Promise<void> {
  return new Promise((resolve) => {
    yieldWaiters.push(resolve);
    yieldChannel.port2.postMessage(0);
  });
}

/** Thrown out of a search's scorer when Stop arrives mid-step. */
const STOPPED = Symbol("stopped");

/** `stoppable`: check for Stop after every network call (searches only, not one-off readings). */
function scorerFor(cube: Cube, session: Session, stoppable = false) {
  const o = ort!;
  const S = cube.nStickers, D = cube.nDepths, A = cube.nMoves;
  const chunkStates = new Uint8Array(CHUNK * S), chunkParity = new Uint8Array(CHUNK * D);
  const statesTensor = new o.Tensor("uint8", chunkStates, [CHUNK, S]);
  const parityTensor = new o.Tensor("uint8", chunkParity, [CHUNK, D]);
  return (states: Uint8Array, parity: Uint8Array, batch: number) => runExclusive(async () => {
    const logits = new Float32Array(batch * A), value = new Float32Array(batch);
    for (let start = 0; start < batch; start += CHUNK) {
      const n = Math.min(CHUNK, batch - start);
      chunkStates.set(states.subarray(start * S, (start + n) * S));
      chunkParity.set(parity.subarray(start * D, (start + n) * D));
      for (let i = n; i < CHUNK; i++) {
        chunkStates.copyWithin(i * S, (n - 1) * S, n * S);
        chunkParity.copyWithin(i * D, (n - 1) * D, n * D);
      }
      const out = await session.run({ states: statesTensor, parity: parityTensor });
      logits.set((out.logits.data as Float32Array).subarray(0, n * A), start * A);
      value.set((out.value.data as Float32Array).subarray(0, n), start);
      out.logits.dispose();
      out.value.dispose();
      if (stoppable) {
        await yieldToEvents();
        if (stopRequested) throw STOPPED;
      }
    }
    return { logits, value };
  });
}

/**
 * The state and parity a search starts from: `scramble` applied to the solved cube, or to a cube
 * entered by hand. A hand-entered cube's parity is read from its colours (the network needs it
 * and there is no move history); a scramble's is tracked move by move, as in training.
 */
function startOf(cube: Cube, start: number[] | undefined, scramble: number[]) {
  let s = start ? Uint8Array.from(start) : Uint8Array.from(cube.solved);
  let p = start ? parityFromState(cube, s) : new Uint8Array(cube.nDepths);
  for (const m of scramble) {
    s = applyMove(cube, s, m);
    p = toggleParity(cube, p, m);
  }
  return { s, p };
}

/** Value and policy of every state along a move path (start included). */
async function evaluatePath(cube: Cube, session: Session, start: number[] | undefined, scramble: number[], path: number[]) {
  const S = cube.nStickers, D = cube.nDepths, n = path.length + 1;
  const states = new Uint8Array(n * S), parity = new Uint8Array(n * D);
  let { s, p } = startOf(cube, start, scramble);
  states.set(s, 0);
  parity.set(p, 0);
  path.forEach((m, i) => {
    s = applyMove(cube, s, m);
    p = toggleParity(cube, p, m);
    states.set(s, (i + 1) * S);
    parity.set(p, (i + 1) * D);
  });
  const { logits, value } = await scorerFor(cube, session)(states, parity, n);
  return { value: Array.from(value), logits: Array.from(logits) };
}

async function selfTest(base: string, N: number) {
  const { cube, session, backend } = await load(N, base);
  const entry = manifest!.sizes.find((s) => s.N === N)!;
  const golden = await (await fetch(base + entry.golden)).json();
  const B = golden.states.length;
  const states = Uint8Array.from(golden.states.flat() as number[]);
  const parity = Uint8Array.from(golden.parity.flat() as number[]);
  const { logits, value } = await scorerFor(cube, session)(states, parity, B);
  let maxLogit = 0, maxValue = 0;
  (golden.logits.flat() as number[]).forEach((v, i) => (maxLogit = Math.max(maxLogit, Math.abs(v - logits[i]))));
  (golden.value as number[]).forEach((v, i) => (maxValue = Math.max(maxValue, Math.abs(v - value[i]))));
  // Reference solves: the browser search must reproduce Python's moves exactly.
  const solves = [];
  for (const ref of golden.solves as { scramble: number[]; solved: boolean; moves: number[] }[]) {
    const { s: start, p: startParity } = startOf(cube, undefined, ref.scramble);
    const t0 = performance.now();
    const res = await beamSearch(cube, start, startParity, scorerFor(cube, session), {
      beam: golden.search.beam,
      maxSteps: golden.search.maxSteps,
      lambda: golden.search.lambda,
    });
    solves.push({
      pythonSolved: ref.solved,
      browserSolved: res.solved,
      pythonLength: ref.moves.length,
      browserLength: res.moves.length,
      identical: JSON.stringify(ref.moves) === JSON.stringify(res.moves),
      seconds: (performance.now() - t0) / 1000,
    });
  }
  return { N, backend, maxLogit, maxValue, solves };
}

ctx.onmessage = async (e: MessageEvent<WorkerIn>) => {
  const msg = e.data;
  try {
    if (msg.type === "init") {
      forceCpu = Boolean(msg.cpu);
      threadOverride = msg.threads ?? 0;
      // Phones: 8 states per call (about 21 MB at peak instead of 85) keeps the tab's total
      // memory under mobile Safari's limit. Fixed per page, so the input shape stays constant.
      if (msg.small && !loaded.size) CHUNK = 8;
      smallDevice = Boolean(msg.small);
      const { backend } = await load(msg.N, msg.base);
      post({ type: "ready", N: msg.N, backend, manifest: manifest! });
    } else if (msg.type === "stop") {
      stopRequested = true;
    } else if (msg.type === "solve") {
      stopRequested = false;
      const { cube, session, backend } = await load(msg.N, msg.base);
      const { s: start, p: startParity } = startOf(cube, msg.start, msg.scramble);
      const t0 = performance.now();
      let lastStep = 0, lastScored = 0;
      const res = await beamSearch(cube, start, startParity, scorerFor(cube, session, true), {
        beam: msg.beam,
        maxSteps: msg.maxSteps,
        shouldStop: () => stopRequested,
        onStep: (info) => {
          lastStep = info.step;
          lastScored = info.scored;
          post({ type: "progress", id: msg.id, ...info, seconds: (performance.now() - t0) / 1000 });
        },
        onLayer: (layer) =>
          ctx.postMessage({ type: "layer", id: msg.id, layer } satisfies WorkerOut, [
            layer.scoredValues.buffer, layer.parent.buffer, layer.action.buffer, layer.score.buffer,
          ]),
      }).catch((err) => {
        if (err === STOPPED) return { solved: false, moves: [], steps: lastStep, scored: lastScored, stopped: true };
        throw err;
      });
      const seconds = (performance.now() - t0) / 1000;
      const trace = res.solved ? await evaluatePath(cube, session, msg.start, msg.scramble, res.moves) : null;
      post({ type: "result", id: msg.id, ...res, seconds, trace, backend });
    } else if (msg.type === "evaluate") {
      const { cube, session } = await load(msg.N, msg.base);
      const trace = await evaluatePath(cube, session, msg.start, msg.scramble, msg.path);
      post({ type: "evaluated", id: msg.id, trace });
    } else if (msg.type === "selftest") {
      post({ type: "selftest", report: await selfTest(msg.base, msg.N) });
    }
  } catch (err) {
    post({ type: "error", id: "id" in msg ? msg.id : undefined, message: err instanceof Error ? err.message : String(err) });
  }
};
