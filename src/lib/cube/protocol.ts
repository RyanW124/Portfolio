import type { Manifest } from "./sim";
import type { TreeLayer } from "./search";

/** Network outputs along a path: value[k] and logits[k * nMoves .. (k + 1) * nMoves) for state k. */
export type Trace = { value: number[]; logits: number[] };

export type WorkerIn =
  | { type: "init"; N: number; base: string; cpu?: boolean; small?: boolean; threads?: number }
  /** `start` is a cube entered by hand (sticker colours, 2x2x2 / 3x3x3); `scramble` is applied on top of it,
   *  or of the solved cube when `start` is absent. */
  | { type: "solve"; id: number; N: number; base: string; start?: number[]; scramble: number[]; beam: number; maxSteps: number }
  | { type: "stop" }
  | { type: "evaluate"; id: number; N: number; base: string; start?: number[]; scramble: number[]; path: number[] }
  | { type: "selftest"; N: number; base: string };

export type WorkerOut =
  | { type: "ready"; N: number; backend: "webgpu" | "wasm"; manifest: Manifest }
  /** Download progress while a network loads: bytes received so far out of the expected total. */
  | { type: "loading"; loaded: number; total: number }
  | { type: "progress"; id: number; step: number; beam: number; scored: number; best: number; seconds: number }
  | { type: "layer"; id: number; layer: TreeLayer }
  | {
      type: "result";
      id: number;
      solved: boolean;
      moves: number[];
      steps: number;
      scored: number;
      stopped: boolean;
      seconds: number;
      trace: Trace | null;
      backend: "webgpu" | "wasm";
      solvedFrom?: { slot: number; action: number };
    }
  | { type: "evaluated"; id: number; trace: Trace }
  | { type: "selftest"; report: unknown }
  | { type: "error"; id?: number; message: string };
