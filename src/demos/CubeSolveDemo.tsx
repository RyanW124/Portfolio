"use client";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DemoFrame } from "@/components/demo/DemoFrame";
import { KitButton, Readout, Segmented, Slider, StatePill } from "@/components/demo/controls";
import { useInView, useReducedMotion } from "@/components/demo/hooks";
import { Icon } from "@/components/Icon";
import { CubeEditor } from "@/lib/cube/CubeEditor";
import { CubePreview, StartGate, isPhoneLike, rememberStarted, startedThisSession } from "@/lib/cube/StartGate";
import { CubeView, FACE_COLOURS } from "@/lib/cube/CubeView";
import { SearchTree } from "@/lib/cube/SearchTree";
import { applyMove, moveName, prepare, randomScramble, type Cube, type CubeTables, type Manifest } from "@/lib/cube/sim";
import type { Trace, WorkerIn, WorkerOut } from "@/lib/cube/protocol";
import type { TreeLayer } from "@/lib/cube/search";
import type { RecordedTrace, ShowcaseEntry } from "@/lib/cube/showcase";
import type { DemoProps } from "./registry";
import { describeError, reportDemoFailure, reportDemoRun } from "@/lib/track";
import { NO_WEBGL_MESSAGE, hasWebGL2 } from "@/lib/cube/webgl";

const BASE = "/models/cubenet/";
const BEAMS = [32, 64, 128, 256, 512, 1024];
/** Playback speeds, as multiples of the normal one. */
const SPEEDS = ["0.5", "1", "2", "4", "8"] as const;
type Speed = (typeof SPEEDS)[number];
/** One turn at normal speed (ms). */
const TURN_MS = 360;
/** The shortest turn that still shows: two frames. Faster playback puts several moves into one drawn turn. */
const MIN_TURN_MS = 30;
const SIZES = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "11"] as const;
type Size = (typeof SIZES)[number];
type View = "cube" | "tree";
type Phase = "loading" | "ready" | "scrambling" | "searching" | "solved" | "failed" | "error";

function softmax(logits: number[]): number[] {
  const m = Math.max(...logits);
  const e = logits.map((x) => Math.exp(x - m));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((x) => x / s);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** How this device runs the network. Every phone and tablet uses the CPU by default: iOS Safari's
 *  WebGPU killed the tab mid-search in testing (iPhone, Safari 26.6), and mobile GPUs share the
 *  phone's small memory budget. Phones also use ONE CPU thread: each extra thread compiles its own
 *  copy of the 29 MB runtime, and two threads still crashed an iPhone mid-search where one did not
 *  (2026-12-16). Desktops use WebGPU. ?cubegpu / ?cubecpu / &threads=N are debug overrides only. */
function devicePlan() {
  const q = new URLSearchParams(location.search);
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const mobile = ios || /Android|Mobi/i.test(ua) || matchMedia("(pointer: coarse) and (hover: none)").matches;
  return {
    cpu: q.has("cubecpu") || (mobile && !q.has("cubegpu")),
    small: mobile || matchMedia("(pointer: coarse)").matches,
    threads: Number(q.get("threads")) || (mobile ? 1 : undefined),
    selftest: q.has("cubetest"),
  };
}

export default function CubeSolveDemo({ compact }: DemoProps) {
  const reduced = useReducedMotion();
  const plotRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const inView = useInView(plotRef);

  const [size, setSize] = useState<Size>("3");
  const N = Number(size);
  const big = N >= 4;
  /** 4x4x4 to 11x11x11 only replay recorded solves (our three shortest of each size), so no network is loaded for them. */
  const replayOnly = big;
  const [cube, setCube] = useState<Cube | null>(null);
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [showcase, setShowcase] = useState<Partial<Record<Size, ShowcaseEntry[]>>>({});
  const [pick, setPick] = useState(0);
  const [backend, setBackend] = useState<"webgpu" | "wasm" | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [error, setError] = useState("");
  const [scramble, setScramble] = useState<number[]>([]);
  /** A cube entered by hand: the path starts here instead of the solved cube (2x2 / 3x3). */
  const [customStart, setCustomStart] = useState<Uint8Array | null>(null);
  const [editing, setEditing] = useState(false);
  const [solution, setSolution] = useState<number[] | null>(null);
  const [trace, setTrace] = useState<Trace | RecordedTrace | null>(null);
  const [startTrace, setStartTrace] = useState<Trace | RecordedTrace | null>(null);
  const [recorded, setRecorded] = useState<ShowcaseEntry | null>(null);
  const [layers, setLayers] = useState<TreeLayer[]>([]);
  const [solvedFrom, setSolvedFrom] = useState<{ slot: number; action: number } | undefined>();
  const [view, setView] = useState<View>("cube");
  const viewChosen = useRef(false);
  const [k, setK] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<Speed>("1");
  const [beamIndex, setBeamIndex] = useState(3);
  const beamTouched = useRef(false);
  const [progress, setProgress] = useState<{ step: number; scored: number; seconds: number } | null>(null);
  const [stats, setStats] = useState<{ seconds: number; scored: number; beam: number } | null>(null);
  const [status, setStatus] = useState("");

  const workerRef = useRef<Worker | null>(null);
  const evalId = useRef(0);
  const replayTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backendRef = useRef(backend);
  backendRef.current = backend;
  const [searchBeam, setSearchBeam] = useState(BEAMS[3]);
  const searchBeamRef = useRef(searchBeam);
  searchBeamRef.current = searchBeam;
  const viewRef = useRef<CubeView | null>(null);
  const requestId = useRef(0);
  const animating = useRef(false);
  const kRef = useRef(0);
  kRef.current = k;
  const stripRef = useRef<HTMLDivElement>(null);
  const beamIndexRef = useRef(beamIndex);
  beamIndexRef.current = beamIndex;

  const entries = showcase[size] ?? [];
  const entry = big ? entries[pick] ?? null : null;
  const beam = BEAMS[beamIndex];
  const sizeInfo = manifest?.sizes.find((s) => s.N === N);
  const maxSteps = entry?.maxSteps ?? sizeInfo?.maxSteps ?? (N === 2 ? 20 : 40);
  const rate = Number(speed);
  /** One step by hand: never faster than 2×, so that it can be followed. */
  const turnMs = reduced ? 0 : TURN_MS / Math.min(rate, 2);
  /** Playback of a solution above 700 moves (9x9x9 and up) is sped up, so that it takes minutes and not a quarter of an hour. */
  const pace = Math.min(1, 700 / (solution?.length || 1));
  /** Time for one move in playback, the turn and the pause after it (ms). */
  const perMove = ((view === "tree" ? 260 : TURN_MS + (big && (solution?.length ?? 0) > 60 ? 25 : 70)) * pace) / rate;
  /** Too quick for the move strip to glide along. */
  const quick = playing && perMove < 150;
  // Big-cube warm-ups default to the beam they were verified at.
  useEffect(() => {
    if (entry?.kind === "warmup" && !beamTouched.current) {
      const i = BEAMS.indexOf(entry.beam);
      if (i >= 0) setBeamIndex(i);
    }
  }, [entry]);
  /** Whether a solve of the current scramble runs live in this browser (else it replays a recording). */
  const live = !big || (entry?.kind === "warmup" && backend === "webgpu");

  useEffect(() => {
    const strip = stripRef.current;
    const chip = strip?.querySelector<HTMLElement>(`[data-move="${Math.min(k, (solution?.length ?? 1) - 1)}"]`);
    if (strip && chip) strip.scrollTo({ left: chip.offsetLeft - strip.clientWidth / 2 + chip.clientWidth / 2, behavior: reduced || quick ? "auto" : "smooth" });
  }, [k, solution, reduced, quick]);

  // States along the current path: start (scrambled) then one per solution move.
  const path = useMemo(() => {
    if (!cube) return [];
    let s = Uint8Array.from(customStart ?? cube.solved);
    for (const m of scramble) s = applyMove(cube, s, m);
    const out = [s];
    for (const m of solution ?? []) out.push((s = applyMove(cube, s, m)));
    return out;
  }, [cube, customStart, scramble, solution]);
  const L = solution?.length ?? 0;
  /** Room for the longest move number, so that the readouts stay in place while it counts. */
  const digits = Math.max(3, String(L).length);
  /** The hand-entered start, as the worker messages carry it. */
  const startMsg = customStart ? Array.from(customStart) : undefined;

  // ---- Lazy start: the first time the demo scrolls into view. After that the worker, model and
  // 3D view live until the page unmounts; leaving the viewport only pauses rendering. (Tearing
  // them down on every scroll leaked a model copy and a WebGL context each time and crashed phones.)
  // On phones it waits for the reader to press Start (StartGate): nothing downloads and no WebGL
  // context is made for someone who only scrolls past. Once started, later pages in the same tab
  // start on their own. "unknown" until mounted, so the server render never shows the gate.
  const [gate, setGate] = useState<"unknown" | "gated" | "starting" | "open">("unknown");
  const [download, setDownload] = useState<{ loaded: number; total: number } | null>(null);
  useEffect(() => {
    const forced = new URLSearchParams(location.search).has("cubegpu");
    setGate(isPhoneLike() && !forced && !startedThisSession() ? "gated" : "open");
  }, []);
  const startSolver = () => {
    rememberStarted();
    setGate("starting");
  };
  // ---- WebGL: without it there is no 3D cube, so the whole demo is disabled before anything
  // downloads (reported as "no-webgl", a visitor-side failure). "unknown" until mounted.
  const [webgl, setWebgl] = useState<"unknown" | "yes" | "no">("unknown");
  useEffect(() => {
    setWebgl(hasWebGL2() ? "yes" : "no");
  }, []);
  useEffect(() => {
    if (webgl !== "no") return;
    reportDemoFailure("cube-solve", "no-webgl");
    workerRef.current?.terminate();
    workerRef.current = null;
  }, [webgl]);

  const [activated, setActivated] = useState(false);
  useEffect(() => {
    if (webgl === "yes" && (gate === "starting" || (inView && gate === "open"))) setActivated(true);
  }, [inView, gate, webgl]);

  useEffect(() => {
    if (gate === "starting" && phase !== "loading") setGate("open");
  }, [gate, phase]);

  // ---- Worker: one per page, created on first view so the model downloads only when needed.
  useEffect(() => {
    if (!activated || workerRef.current) return;
    const w = new Worker(new URL("../lib/cube/solver.worker.ts", import.meta.url), { type: "module" });
    workerRef.current = w;
    w.onmessage = (e: MessageEvent<WorkerOut>) => {
      const msg = e.data;
      if (msg.type === "loading") {
        setDownload({ loaded: msg.loaded, total: msg.total });
      } else if (msg.type === "ready") {
        setManifest(msg.manifest);
        setBackend(msg.backend);
        setPhase((p) => (p === "loading" ? "ready" : p));
        if (!beamTouched.current && msg.backend === "wasm") setBeamIndex(msg.N === 2 ? 1 : 2);
        if (devicePlan().selftest) w.postMessage({ type: "selftest", N: msg.N, base: BASE } satisfies WorkerIn);
      } else if (msg.type === "progress") {
        if (msg.id === requestId.current) setProgress({ step: msg.step, scored: msg.scored, seconds: msg.seconds });
      } else if (msg.type === "layer") {
        if (msg.id === requestId.current) setLayers((ls) => [...ls, msg.layer]);
      } else if (msg.type === "result") {
        if (msg.id !== requestId.current) return;
        setProgress(null);
        setStats({ seconds: msg.seconds, scored: msg.scored, beam: searchBeamRef.current });
        setBackend(msg.backend);
        if (msg.stopped) {
          setPhase("ready");
          setStatus("Search stopped.");
        } else if (msg.solved) {
          setSolution(msg.moves);
          setSolvedFrom(msg.solvedFrom);
          setTrace(msg.trace);
          setK(0);
          setPhase("solved");
          setStatus(`Solved in ${msg.moves.length} moves after ${msg.seconds.toFixed(1)} seconds of search. Playing the solution.`);
          // Let the finished tree show its path for a moment, then replay on the cube.
          replayTimer.current = setTimeout(() => {
            if (!viewChosen.current) setView("cube");
            setPlaying(true);
          }, viewChosen.current ? 0 : 1400);
        } else {
          setPhase("failed");
          setStatus("No solution within the step limit. Try a wider beam.");
        }
      } else if (msg.type === "evaluated") {
        if (msg.id === evalId.current) setStartTrace(msg.trace);
      } else if (msg.type === "selftest") {
        (window as unknown as { __cubeSelfTest: unknown }).__cubeSelfTest = msg.report;
        console.info("cube self-test", JSON.stringify(msg.report));
      } else if (msg.type === "error") {
        // Errors of superseded requests (an old search or reading) are dropped.
        if (msg.id !== undefined && msg.id !== requestId.current && msg.id !== evalId.current) return;
        setProgress(null);
        setPhase("error");
        setError(msg.message);
      }
    };
    return () => {
      w.terminate();
      workerRef.current = null;
      if (replayTimer.current) clearTimeout(replayTimer.current);
    };
  }, [activated]);

  // ---- Predetermined 4x4x4 to 11x11x11 scrambles, one file a size, fetched the first time that size is chosen.
  useEffect(() => {
    if (!big || showcase[size]) return;
    let current = true;
    fetch(`${BASE}showcase_n${size}.json`)
      .then((r) => (r.ok ? (r.json() as Promise<ShowcaseEntry[]>) : Promise.reject(new Error(`the recorded ${size}×${size} solves are missing`))))
      .then((list) => setShowcase((s) => ({ ...s, [size]: list })))
      .catch((err: Error) => {
        if (!current) return;
        setPhase("error");
        setError(err.message);
      });
    return () => {
      current = false;
    };
  }, [big, size, showcase]);

  // ---- Tables + view for the chosen size. The worker loads the matching graph (the weights are
  // shared by every size); phones on the CPU path never load a 4x4x4 / 5x5x5 graph, since every
  // big-cube solve there replays a recording.
  useEffect(() => {
    if (!activated) return;
    let cancelled = false;
    setError("");
    setPhase("loading");
    fetch(`${BASE}cube_n${N}.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`cube tables for N = ${N} are missing (run Rubiks/scripts/export_web.py)`);
        return r.json() as Promise<CubeTables>;
      })
      .then((t) => {
        if (cancelled) return;
        setCube(prepare(t));
        resetSolution();
        setScramble([]);
        setCustomStart(null);
        setEditing(false);
        setPick(0);
        const plan = devicePlan();
        // Big cubes only search live on WebGPU, so a device known to run on the CPU never loads them.
        const cpuOnly = plan.cpu || backendRef.current === "wasm";
        if (!replayOnly && (!big || !cpuOnly)) workerRef.current?.postMessage({ type: "init", N, base: BASE, cpu: plan.cpu, small: plan.small, threads: plan.threads } satisfies WorkerIn);
        if (manifest || (big && cpuOnly) || replayOnly) setPhase("ready");
      })
      .catch((err: Error) => {
        setPhase("error");
        setError(err.message);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [N, activated]);

  useEffect(() => {
    if (!cube || !hostRef.current) return;
    let v: CubeView;
    try {
      v = new CubeView(hostRef.current, cube);
    } catch (err) {
      // The up-front check passed but the context still could not be made (e.g. the GPU process gave up).
      reportDemoFailure("cube-solve", "no-webgl", describeError(err));
      setWebgl("no");
      return;
    }
    viewRef.current = v;
    // On narrow plots the view switch shares the top row with the cube: keep the cube below it.
    v.setTopInset(48, 560);
    v.setState(Uint8Array.from(cube.solved));
    return () => {
      v.dispose();
      viewRef.current = null;
    };
  }, [cube]);

  useEffect(() => {
    viewRef.current?.setBottomInset(solution ? 60 : 0);
  }, [solution, cube]);

  useEffect(() => {
    const v = viewRef.current;
    if (!v) return;
    if (inView && view === "cube") v.start();
    else v.stop();
  }, [inView, cube, view]);

  // ---- Model reading of a fresh scramble (value and policy before any search).
  const evaluateStart = useCallback(
    (moves: number[], start?: Uint8Array | null) => {
      if (!workerRef.current || (!moves.length && !start) || (big && backend !== "webgpu") || replayOnly) return;
      const id = (evalId.current = 1_000_000 + ++requestId.current);
      workerRef.current.postMessage({ type: "evaluate", id, N, base: BASE, start: start ? Array.from(start) : undefined, scramble: moves, path: [] } satisfies WorkerIn);
    },
    [N, big, backend, replayOnly],
  );

  // ---- Actions
  function resetSolution() {
    if (replayTimer.current) clearTimeout(replayTimer.current);
    setSolution(null);
    setSolvedFrom(undefined);
    setTrace(null);
    setStartTrace(null);
    setRecorded(null);
    setLayers([]);
    setStats(null);
    setPlaying(false);
    setK(0);
  }

  /** Animates a scramble from the solved cube; long benchmark scrambles turn faster. */
  const playScramble = async (moves: number[]) => {
    if (!cube || !viewRef.current) return false;
    if (animating.current) {
      // A replay turn is mid-animation: stop playback and snap it to its end instead of ignoring the tap.
      setPlaying(false);
      viewRef.current.finish();
      await sleep(0);
      if (animating.current) return false;
    }
    resetSolution();
    setPhase("scrambling");
    if (!viewChosen.current) setView("cube");
    animating.current = true;
    const v = viewRef.current;
    let s = Uint8Array.from(cube.solved);
    v.setState(s);
    const ms = reduced ? 0 : moves.length > 400 ? 8 : moves.length > 60 ? 18 : moves.length > 30 ? 55 : 95;
    // Even the fastest turn takes two frames, so at most 300 turns are drawn: 6x6x6 and up draw every second to fourth one.
    const stride = Math.ceil(moves.length / 300);
    for (const [i, m] of moves.entries()) {
      s = applyMove(cube, s, m);
      if ((i + 1) % stride === 0 || i === moves.length - 1) await v.turn(m, s, ms);
    }
    animating.current = false;
    setCustomStart(null);
    setScramble(moves);
    setPhase(manifest || big ? "ready" : "loading");
    return true;
  };

  /** Loads a cube entered by hand as the new start. */
  const loadOwnCube = (state: Uint8Array) => {
    if (!cube) return;
    resetSolution();
    setEditing(false);
    setScramble([]);
    setCustomStart(state);
    viewRef.current?.setState(state);
    if (!viewChosen.current) setView("cube");
    const solved = state.every((x, i) => x === cube.solved[i]);
    setPhase(manifest ? "ready" : "loading");
    setStatus(solved ? "That is the solved cube. Paint your cube's colours to solve it." : "Your cube is loaded. Press Solve.");
    evaluateStart([], state);
  };

  const doScramble = async () => {
    if (!cube) return;
    if (big) {
      if (!entry) return;
      if (!(await playScramble(entry.scramble))) return;
      setStartTrace(entry.trace);
      setStatus(`Scrambled: ${entry.label}.`);
      return;
    }
    const moves = randomScramble(cube, N === 2 ? 14 : 25);
    if (!(await playScramble(moves))) return;
    setStatus(`Scrambled with ${moves.length} random moves.`);
    evaluateStart(moves);
  };

  const turnManually = async (m: number) => {
    if (!cube || !viewRef.current || animating.current || phase === "searching" || big) return;
    const base = solution ? path[k] : path[0] ?? Uint8Array.from(cube.solved);
    // A manual turn starts a new scramble from the state on screen.
    const moves = [...(solution ? [...scramble, ...solution.slice(0, k)] : scramble), m];
    resetSolution();
    animating.current = true;
    await viewRef.current.turn(m, applyMove(cube, base, m), turnMs);
    animating.current = false;
    setScramble(moves);
    if (phase === "failed" || phase === "solved") setPhase("ready");
    evaluateStart(moves, customStart);
  };

  const solve = () => {
    if (!cube) return;
    reportDemoRun("cube-solve", !live && entry ? "recorded" : (backend ?? "starting"));
    if (phase === "searching") {
      workerRef.current?.postMessage({ type: "stop" } satisfies WorkerIn);
      return;
    }
    if (solution) {
      // Already solved: the go button plays and pauses the replay.
      if (k >= L) jumpTo(0);
      setPlaying((p) => !p);
      return;
    }
    if (!live && entry) {
      // Recorded solve: benchmarks (found on a GPU), or a warm-up on a device without WebGPU.
      setRecorded(entry);
      setSolution(entry.solution);
      setTrace(entry.trace);
      setK(0);
      setPhase("solved");
      setStatus(`Recorded solution: ${entry.solution.length} moves. Playing it.`);
      if (!viewChosen.current) setView("cube");
      setPlaying(true);
      return;
    }
    if (!workerRef.current) return;
    const id = ++requestId.current;
    setSearchBeam(beam);
    setLayers([]);
    setSolvedFrom(undefined);
    setPhase("searching");
    setProgress({ step: 0, scored: 0, seconds: 0 });
    setStatus(`Searching with a beam of ${beam} states.`);
    if (!viewChosen.current && !compact) setView("tree");
    workerRef.current.postMessage({ type: "solve", id, N, base: BASE, start: startMsg, scramble, beam, maxSteps } satisfies WorkerIn);
  };

  const jumpTo = useCallback(
    (target: number) => {
      const v = viewRef.current;
      if (!v || !path.length) return;
      v.finish();
      const t = Math.max(0, Math.min(L, target));
      v.setState(path[t]);
      setK(t);
    },
    [path, L],
  );

  /** Goes `delta` moves on, or one back, in one drawn turn: of several moves only the last is seen turning. */
  const stepBy = useCallback(
    async (delta: number, ms = turnMs) => {
      const v = viewRef.current;
      if (!v || !solution || animating.current) return;
      const from = kRef.current, to = from + delta;
      if (to < 0 || to > L) return;
      animating.current = true;
      const move = delta > 0 ? solution[to - 1] : solution[to] ^ 1;
      setK(to);
      kRef.current = to; // playback may ask again before the next render
      await v.turn(move, path[to], view === "cube" ? ms : 0, delta > 1 ? path[to - 1] : undefined);
      animating.current = false;
    },
    [solution, path, L, turnMs, view],
  );

  /** The solution in runs of RUN moves, so that a step re-renders one run of the strip and not thousands of buttons. */
  const runs = useMemo(() => {
    const all = solution ?? [];
    return Array.from({ length: Math.ceil(all.length / RUN) }, (_, r) => all.slice(r * RUN, (r + 1) * RUN));
  }, [solution]);
  const pickMove = useCallback((i: number) => { setPlaying(false); jumpTo(i + 1); }, [jumpTo]);

  // ---- Playback loop: it follows the clock, so 8× is eight times 1× on a slow device and on a solution of thousands of moves too.
  useEffect(() => {
    if (!playing || !solution) return;
    let cancelled = false;
    // One drawn turn: as long as the speed allows, less a frame for the work between two turns. Reduced motion jumps instead, three times a second at most.
    const drawn = reduced ? 300 : Math.max(MIN_TURN_MS, Math.min((TURN_MS * pace) / rate, perMove - 17));
    (async () => {
      await sleep(reduced ? 0 : 250);
      let due = performance.now(); // when the move on screen had to be there
      while (!cancelled && kRef.current < L) {
        const now = performance.now();
        if (now - due > 500) due = now; // after a break (a hidden tab) go on from here instead of leaping ahead
        const moves = Math.min(L - kRef.current, Math.max(1, Math.round((now + drawn - due) / perMove)));
        due += moves * perMove;
        await stepBy(moves, reduced ? 0 : drawn);
        const wait = due - performance.now();
        // A step that was not drawn (hidden tab, search tree, reduced motion) still has to give the browser a moment.
        if (wait > 0 || performance.now() - now < 10) await sleep(Math.max(0, wait));
      }
      if (!cancelled) setPlaying(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [playing, solution, L, stepBy, reduced, pace, rate, perMove]);

  useEffect(() => {
    if (solution && k === L && L > 0) setStatus(`Solved. ${L} moves.`);
  }, [k, L, solution]);

  // Count failures (each kind once per page visit).
  useEffect(() => {
    if (phase === "error") reportDemoFailure("cube-solve", "error", error || undefined);
    else if (phase === "failed") reportDemoFailure("cube-solve", "no-solution");
  }, [phase, error]);

  const chooseView = (v: View) => {
    viewChosen.current = true;
    setView(v);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!solution) return;
    if (e.key === "ArrowRight") { e.preventDefault(); setPlaying(false); void stepBy(1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); setPlaying(false); void stepBy(-1); }
    else if (e.key === " ") { e.preventDefault(); setPlaying((p) => !p); }
    else if (e.key === "Home") { e.preventDefault(); setPlaying(false); jumpTo(0); }
    else if (e.key === "End") { e.preventDefault(); setPlaying(false); jumpTo(L); }
  };

  // ---- Network reading at the state on screen
  const reading = useMemo(() => {
    if (!cube) return null;
    const t = solution ? trace : startTrace;
    const idx = solution ? k : 0;
    if (!t || idx >= t.value.length) return null;
    const A = cube.nMoves;
    const top = "top" in t
      ? [0, 2, 4].map((j) => ({ m: t.top[6 * idx + j], p: t.top[6 * idx + j + 1] / 1000 }))
      : softmax(t.logits.slice(idx * A, (idx + 1) * A)).map((p, m) => ({ m, p })).sort((a, b) => b.p - a.p).slice(0, 3);
    return { value: t.value[idx], top, next: solution && k < L ? solution[k] : null };
  }, [cube, solution, trace, startTrace, k, L]);

  const customSolved = !!(cube && customStart && customStart.every((x, i) => x === cube.solved[i]));
  const isScrambled = scramble.length > 0 || (!!customStart && !customSolved);
  const state =
    phase === "loading" ? { word: "Loading model", tone: "busy" as const }
    : phase === "scrambling" ? { word: "Scrambling", tone: "busy" as const }
    : phase === "searching" ? { word: "Searching", tone: "busy" as const }
    : phase === "failed" ? { word: "No solution", tone: "bad" as const }
    : phase === "error" ? { word: "Error", tone: "bad" as const }
    : phase === "solved" ? (k === L ? { word: "Solved", tone: "good" as const } : playing ? { word: "Replaying", tone: "busy" as const } : { word: "Paused", tone: "idle" as const })
    : { word: isScrambled ? "Scrambled" : "Solved cube", tone: "idle" as const };

  const goLabel =
    phase === "searching" ? "Stop"
    : solution ? (playing ? "Pause" : k >= L ? "Replay" : "Play")
    : live ? "Solve" : "Play solve";
  const goIcon = phase === "searching" ? "stop" : solution && playing ? "pause" : "play";
  const goDisabled = !isScrambled || phase === "loading" || phase === "scrambling" || phase === "error";
  const busy = phase === "scrambling" || phase === "searching";

  const controls = (
    <>
      <KitButton variant="go" icon={goIcon} onClick={solve} disabled={goDisabled && !(solution && phase === "solved")}>
        {goLabel}
      </KitButton>
      {big ? (
        <>
          <KitButton icon="shuffle" onClick={() => void doScramble()} disabled={!cube || cube.N !== N || busy || !entry || phase === "loading"}>Scramble</KitButton>
          <label className="sr-only" htmlFor="cube-pick">Predetermined scramble</label>
          <select
            id="cube-pick"
            value={pick}
            disabled={busy || !entries.length}
            onChange={(e) => { setPick(Number(e.target.value)); resetSolution(); setScramble([]); if (cube) viewRef.current?.setState(Uint8Array.from(cube.solved)); setPhase((p) => (p === "loading" || p === "error" ? p : "ready")); }}
            className="h-10 min-w-0 max-w-[13rem] rounded-full border-[2.5px] border-ink bg-paper px-3 text-[0.9rem] font-bold"
          >
            {entries.map((e, i) => <option key={i} value={i}>{e.kind === "warmup" ? `Warm-up · ${e.scramble.length} moves` : `#${e.problem} · solved in ${e.solution.length.toLocaleString("en-US")}`}</option>)}
          </select>
        </>
      ) : (
        <>
          <KitButton icon="shuffle" onClick={() => void doScramble()} disabled={!cube || cube.N !== N || busy || phase === "loading" || editing}>Scramble</KitButton>
          <KitButton onClick={() => { setPlaying(false); setEditing(true); }} pressed={editing} disabled={!cube || cube.N !== N || busy || editing}>Your cube</KitButton>
        </>
      )}
      <Segmented
        label="Cube size"
        value={size}
        onChange={(v) => { if (!busy) { setPlaying(false); setSize(v); } }}
        options={SIZES.map((n) => ({ value: n, label: `${n}×${n}` }))}
      />
      {solution && (
        <div className="flex items-center gap-1.5" role="group" aria-label="Step through the solution">
          <IconPill label="Back to the scramble" icon="reset" onClick={() => { setPlaying(false); jumpTo(0); }} disabled={k === 0} />
          <IconPill label="Previous move" icon="stepBack" onClick={() => { setPlaying(false); void stepBy(-1); }} disabled={k === 0} />
          <IconPill label="Next move" icon="step" onClick={() => { setPlaying(false); void stepBy(1); }} disabled={k >= L} />
        </div>
      )}
      {solution && !compact && (
        <Slider label="Move" value={k} min={0} max={L} step={1} onChange={(v) => { setPlaying(false); jumpTo(v); }} format={(v) => `${String(v).padStart(digits, " ")} / ${L}`} />
      )}
      {!compact && (
        <Segmented label="Playback speed" value={speed} onChange={setSpeed} options={SPEEDS.map((s) => ({ value: s, label: `${s}×` }))} />
      )}
      <div className="ml-auto flex items-center gap-5">
        {phase === "searching" && progress ? (
          <Readout label="Search step" value={`${String(progress.step).padStart(2, " ")}/${maxSteps}`} />
        ) : solution ? (
          <Readout label="Moves" value={`${String(k).padStart(digits, " ")}/${L}`} />
        ) : null}
        <StatePill state={state.word} tone={state.tone} />
      </div>
    </>
  );

  const benchNote = recorded?.kind === "benchmark" || (big && entry?.kind === "benchmark");
  const shown = recorded ?? entry;
  const side = (
    <>
      <div>
        <p className="mb-2 text-[0.82rem] font-bold">What the network sees</p>
        <dl className="grid grid-cols-2 gap-x-4">
          <Readout label="Its estimate" value={reading ? `${reading.value.toFixed(1).padStart(5, " ")} moves` : "   – "} />
          <Readout label="Really left" value={solution ? `${String(L - k).padStart(digits, " ")} moves` : "  – "} />
        </dl>
        <div className="mt-3 flex flex-col gap-1.5" role="list" aria-label="The network's three favourite next moves">
          {solution && k === L ? (
            <p className="text-[0.85rem] leading-snug text-ink-soft">Back to solved. Every face shows one colour, and the network agrees.</p>
          ) : (reading?.top ?? []).map(({ m, p }) => {
            const chosen = reading?.next === m;
            return (
              <div role="listitem" key={m} className="grid grid-cols-[2.8rem_1fr_2.6rem] items-center gap-2 text-[0.85rem]">
                <span
                  title={chosen ? "The move the solution played next" : undefined}
                  className={["num inline-flex h-6 items-center justify-center rounded-full border-[2px] border-ink font-bold", chosen ? "bg-sun" : "bg-paper"].join(" ")}
                >
                  {cube ? moveName(cube, m) : ""}
                </span>
                <span className="h-2.5 overflow-hidden rounded-full border-[2px] border-ink bg-paper">
                  <span className="block h-full bg-ink" style={{ width: `${(p * 100).toFixed(1)}%` }} />
                </span>
                <span className="num text-right text-ink-soft">{(p * 100).toFixed(0).padStart(3, " ")}%</span>
              </div>
            );
          })}
          {!reading && <p className="text-[0.85rem] leading-snug text-ink-soft">Scramble to see its distance estimate and favourite next moves.</p>}
        </div>
      </div>

      {big && shown ? (
        <div className="rounded-[6px] border-[2.5px] border-ink bg-board p-3 text-[0.82rem] leading-snug">
          {benchNote ? (
            <>
              <p className="font-bold">Recorded on an {shown.gpu ?? "H100"}</p>
              <p className="mt-1 text-ink-soft">
                The same network, {shown.network ?? "fine-tuned on 4×4 and 5×5,"} found this {shown.solution.length.toLocaleString("en-US")}-move solution with a beam of{" "}
                <span className="num">{shown.beam.toLocaleString("en-US")}</span> states in{" "}
                {shown.seconds !== undefined && shown.seconds >= 600
                  ? <><span className="num">{Math.round(shown.seconds / 60)}</span> minutes.</>
                  : <><span className="num">{shown.seconds}</span> s.</>}
                {shown.cayleypy && (
                  <> At equal compute, CayleyPy&apos;s size-specific network {shown.cayleypy.solved ? <>found {shown.cayleypy.length} moves</> : <>found no solution</>}.</>
                )}
              </p>
              {shown.trace.value[0] < 0.8 * shown.solution.length && (
                <p className="mt-1 text-ink-soft">On states this deep, its distance estimate runs well below the moves the solution still needs.</p>
              )}
            </>
          ) : (
            <>
              <p className="font-bold">{live ? "Solved live in your browser" : "Recorded warm-up"}</p>
              <p className="mt-1 text-ink-soft">
                {live
                  ? <>A short scramble the network solves at a beam of <span className="num">{shown.beam}</span>. Watch the search tree grow.</>
                  : <>This device runs the network on its CPU, where a {N}×{N} search would take minutes, so this replays the solve the same network finds at a beam of <span className="num">{shown.beam}</span>.</>}
              </p>
            </>
          )}
        </div>
      ) : null}

      {live && (
        <div className="flex">
          <Slider
            label="Beam width"
            value={beamIndex}
            min={0}
            max={BEAMS.length - 1}
            step={1}
            onChange={(v) => {
              beamTouched.current = true;
              setBeamIndex(v);
              // A new beam re-opens the same scramble for another search.
              if (solution && !recorded && phase !== "searching") {
                resetSolution();
                if (path[0]) viewRef.current?.setState(path[0]);
                setPhase("ready");
              }
            }}
            format={(v) => `${BEAMS[v]} states`}
          />
        </div>
      )}
      {live && (progress || stats) && (
        <p className="num -mt-3 text-[0.8rem] text-ink-soft">
          Last search: {(progress?.seconds ?? stats?.seconds ?? 0).toFixed(1)} s, {(progress?.scored ?? stats?.scored ?? 0).toLocaleString("en-US")} states scored{backend ? ` on ${backend === "webgpu" ? "WebGPU" : "CPU"}` : ""}
        </p>
      )}

      {!big && (
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between text-[0.82rem] font-bold">
            Turn faces yourself
            <span aria-hidden="true" className="text-ink-soft transition-transform group-open:rotate-90"><Icon name="step" size={14} /></span>
          </summary>
          <div className="mt-2 grid grid-cols-6 gap-1" role="group" aria-label="Turn a face">
            {cube && outerMoves(cube).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => void turnManually(m)}
                disabled={busy}
                className="num h-8 rounded-full border-[2px] border-ink bg-paper text-[0.82rem] font-bold transition-colors hover:bg-sun-tint disabled:border-ink-faint disabled:text-ink-soft"
              >
                {moveName(cube, m)}
              </button>
            ))}
          </div>
        </details>
      )}
    </>
  );

  const treeNote = !live
    ? "This solve was recorded, so there is no search tree to grow here. The tree appears for searches that run in your browser."
    : null;

  if (webgl === "no") return <NoWebGL />;

  const gated = gate === "gated" || gate === "starting";
  return (
    <div className="relative h-full">
    <div className="h-full" inert={gated}>
    <DemoFrame
      title="A transformer solving a Rubik's cube in your browser"
      compact={compact}
      status={status}
      plot={
        <div
          ref={plotRef}
          className="absolute inset-0 outline-none"
          tabIndex={0}
          onKeyDown={onKeyDown}
          role="group"
          aria-label={`A ${N} by ${N} cube. ${state.word}.${solution ? ` Move ${k} of ${L}. Use the arrow keys to step through the solution and space to play or pause.` : ""}`}
        >
          <div ref={hostRef} className="absolute inset-0" style={{ visibility: view === "cube" ? "visible" : "hidden" }} />
          {!cube && (gate === "gated" || gate === "starting") && (
            <CubePreview className="pointer-events-none absolute top-1/2 left-1/2 h-[58%] max-h-[260px] -translate-x-1/2 -translate-y-1/2" />
          )}
          {view === "tree" && cube && (
            <SearchTree
              layers={layers}
              beam={live ? searchBeam : 1}
              maxSteps={maxSteps}
              solution={solution}
              solvedFrom={solvedFrom}
              k={k}
              moveName={(m) => moveName(cube, m)}
            />
          )}
          {view === "tree" && treeNote && (
            <div className="absolute inset-x-6 top-1/2 -translate-y-1/2 rounded-[6px] border-[2.5px] border-ink bg-paper p-4 text-center text-[0.9rem] leading-snug">{treeNote}</div>
          )}
          <div className="absolute top-3 left-3 flex items-center gap-2">
            {!compact && (
              <Segmented label="View" value={view} onChange={chooseView} options={[{ value: "cube", label: "Cube" }, { value: "tree", label: "Search tree" }]} />
            )}
            {view === "cube" && (
              <span className="pointer-events-none hidden h-7 items-center gap-1.5 rounded-full border-[2.5px] border-ink bg-paper px-2.5 text-[0.8rem] font-bold sm:inline-flex">
                <span aria-hidden="true" className="flex gap-0.5">
                  {FACE_COLOURS.map((c) => <span key={c} className="size-2 rounded-full" style={{ background: c }} />)}
                </span>
                Drag to look around
              </span>
            )}
          </div>
          {view === "cube" && backend && manifest && (
            <span className="pointer-events-none absolute top-3 right-3 hidden h-7 items-center rounded-full border-[2.5px] border-ink bg-paper px-2.5 text-[0.78rem] font-bold lg:inline-flex">
              one {(manifest.params / 1e6).toFixed(1)}M-param network · {backend === "webgpu" ? "WebGPU" : "CPU"}
            </span>
          )}
          {solution && cube && view === "cube" && (
            <div className="absolute inset-x-3 bottom-3">
              <div ref={stripRef} className="flex gap-1 overflow-x-auto rounded-full border-[2.5px] border-ink bg-paper p-1 [scrollbar-width:none]" role="list" aria-label="Solution moves; select one to jump there">
                {runs.map((moves, r) => (
                  <MoveRun key={r} cube={cube} moves={moves} from={r * RUN} k={Math.max(-1, Math.min(RUN + 1, k - r * RUN))} onPick={pickMove} />
                ))}
              </div>
            </div>
          )}
          {phase === "searching" && progress && view === "cube" && (
            <div className="pointer-events-none absolute right-3 bottom-3 rounded-[6px] border-[2.5px] border-ink bg-paper px-3 py-2 text-[0.85rem]">
              <span className="font-bold">Searching</span>{" "}
              <span className="num text-ink-soft">step {progress.step} · {progress.scored.toLocaleString("en-US")} states{backend ? ` · ${backend === "webgpu" ? "WebGPU" : "CPU"}` : ""}</span>
            </div>
          )}
          {phase === "failed" && (
            <div className="absolute right-3 bottom-24 left-3 rounded-[6px] border-[2.5px] border-ink bg-tomato-tint px-3 py-2 text-[0.85rem] leading-snug sm:bottom-9 sm:left-auto sm:max-w-[18rem]">
              No solution within {maxSteps} steps at beam {searchBeam}. Widen the beam and press Solve again.
            </div>
          )}
          {phase === "error" && (
            <div role="alert" className="absolute inset-x-3 bottom-3 rounded-[6px] border-[2.5px] border-ink bg-tomato-tint px-3 py-2 text-[0.85rem]">
              {error}
            </div>
          )}
          {!isScrambled && view === "cube" && phase !== "loading" && phase !== "error" && (
            <div className="pointer-events-none absolute inset-x-0 bottom-4 text-center text-[0.9rem] font-bold text-ink-soft">
              {big ? "Pick a scramble, press Scramble, then Solve." : "Press Scramble, or enter your own cube, then Solve."}
            </div>
          )}
          {editing && cube && !big && (
            <CubeEditor
              cube={cube}
              initial={solution ? path[k] : path[0] ?? Uint8Array.from(cube.solved)}
              onUse={loadOwnCube}
              onCancel={() => setEditing(false)}
            />
          )}
        </div>
      }
      side={side}
      controls={controls}
    />
    </div>
    <StartGate state={gate === "gated" ? "gated" : "starting"} progress={download} visible={gated} compact={compact} onStart={startSolver} />
    </div>
  );
}

const RUN = 50;

/** One run of the solution strip: the moves from number `from` on, with `k` counted from there. */
const MoveRun = memo(function MoveRun({ cube, moves, from, k, onPick }: { cube: Cube; moves: number[]; from: number; k: number; onPick: (i: number) => void }) {
  return moves.map((m, i) => (
    <button
      key={i}
      role="listitem"
      type="button"
      data-move={from + i}
      onClick={() => onPick(from + i)}
      aria-current={i === k - 1 ? "step" : undefined}
      aria-label={`Move ${from + i + 1}: ${moveName(cube, m)}`}
      className={[
        "num h-7 min-w-9 shrink-0 rounded-full border-[2px] px-1.5 text-[0.8rem] font-bold transition-colors",
        i < k ? "border-ink bg-ink text-paper" : i === k ? "border-ink bg-sun" : "border-transparent bg-paper text-ink-soft hover:border-ink",
      ].join(" ")}
    >
      {moveName(cube, m)}
    </button>
  ));
});

/** Shown in place of the whole demo when the browser cannot make a WebGL context. */
function NoWebGL() {
  return (
    <div role="status" className="grid h-full min-h-[260px] place-items-center bg-paper p-6 text-center">
      <p>
        <span className="font-bold">A transformer solving a Rubik's cube in your browser</span>
        <br />
        {NO_WEBGL_MESSAGE}
      </p>
    </div>
  );
}

/** The 6 outer faces, clockwise then counter-clockwise: R L U D F B, R' L' U' D' F' B'. */
function outerMoves(cube: Cube): number[] {
  const order = ["R", "L", "U", "D", "F", "B"];
  const all = Array.from({ length: cube.nMoves }, (_, m) => m);
  const byName = new Map(all.map((m) => [moveName(cube, m), m]));
  return [...order, ...order.map((f) => f + "'")].map((n) => byName.get(n)!).filter((m) => m !== undefined);
}

function IconPill({ label, icon, onClick, disabled }: { label: string; icon: "reset" | "stepBack" | "step"; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="inline-flex size-10 items-center justify-center rounded-full border-[2.5px] border-ink bg-paper transition-[background-color,transform] duration-150 ease-out hover:bg-sun-tint active:translate-y-px disabled:cursor-not-allowed disabled:border-ink-faint disabled:text-ink-soft"
    >
      <Icon name={icon} size={16} />
    </button>
  );
}
