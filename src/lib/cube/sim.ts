/**
 * N x N x N cube on sticker arrays, driven entirely by tables exported from the
 * Python project (Rubiks/scripts/export_web.py), so this file holds no cube
 * geometry of its own and cannot disagree with the simulator the model was
 * trained on.
 *
 * Conventions (ncube.cube): state[i] is the colour (0..5) of the sticker at
 * position i; faces are 0:+x 1:-x 2:+y 3:-y 4:+z 5:-z; a move is a GATHER
 * permutation, next[i] = state[perm[i]]; move (axis a, layer l, dir d) turns
 * the cubies of layer l by d * 90 degrees about +a (right-hand rule), and the
 * inverse of move m is m ^ 1.
 */

export type CubeTables = {
  N: number;
  nStickers: number;
  nMoves: number;
  nDepths: number;
  solved: number[];
  /** Doubled cubie coordinates of every sticker, each in {-(N-1), ..., N-1}. */
  pos: [number, number, number][];
  /** Outward unit normal of every sticker. */
  normal: [number, number, number][];
  moves: {
    perm: number[][];
    axis: number[];
    layer: number[];
    dir: number[];
    /** The depth_inv parity entry each move toggles, or -1. */
    parityDepth: number[];
  };
};

export type Manifest = {
  checkpoint: string;
  step: number;
  ema: boolean;
  loops: number;
  params: number;
  exported: string;
  /** The ONE weights file every size's graph references (the network is shared across sizes). */
  weights: { file: string; bytes: number; tensors: number };
  sizes: { N: number; model: string; tables: string; golden: string; beam: number; maxSteps: number; referenceSolved: [number, number]; graphBytes?: number }[];
};

export type Cube = CubeTables & { permFlat: Int32Array[] };

/** A byte array backed by a plain ArrayBuffer (what every function here returns). */
export type Bytes = Uint8Array<ArrayBuffer>;

export function prepare(t: CubeTables): Cube {
  return { ...t, permFlat: t.moves.perm.map((p) => Int32Array.from(p)) };
}

export function solvedState(c: Cube): Bytes {
  return Uint8Array.from(c.solved);
}

export function applyMove(c: Cube, state: Uint8Array, move: number, out: Bytes = new Uint8Array(c.nStickers)): Bytes {
  const perm = c.permFlat[move];
  for (let i = 0; i < perm.length; i++) out[i] = state[perm[i]];
  return out;
}

export function applyMoves(c: Cube, state: Uint8Array, moves: number[]): Bytes {
  let s: Bytes = Uint8Array.from(state);
  for (const m of moves) s = applyMove(c, s, m);
  return s;
}

export function toggleParity(c: Cube, parity: Uint8Array, move: number): Bytes {
  const out: Bytes = Uint8Array.from(parity);
  const d = c.moves.parityDepth[move];
  if (d >= 0) out[d] ^= 1;
  return out;
}

/** Parity of a state reached from the canonical solved state by `moves`. */
export function parityOf(c: Cube, moves: number[]): Bytes {
  let p: Bytes = new Uint8Array(c.nDepths);
  for (const m of moves) p = toggleParity(c, p, m);
  return p;
}

/** Solved iff every face shows one colour (centres are not fixed). */
export function isSolved(c: Cube, state: Uint8Array, offset = 0): boolean {
  const per = c.N * c.N;
  for (let f = 0; f < 6; f++) {
    const base = offset + f * per, colour = state[base];
    for (let i = 1; i < per; i++) if (state[base + i] !== colour) return false;
  }
  return true;
}

/** Random walk without immediate inverses (the exporter draws its reference scrambles the same way). */
export function randomScramble(c: Cube, length: number, rand: () => number = Math.random): number[] {
  const moves: number[] = [];
  while (moves.length < length) {
    const m = Math.floor(rand() * c.nMoves);
    if (moves.length && m === (moves[moves.length - 1] ^ 1)) continue;
    moves.push(m);
  }
  return moves;
}

/**
 * Standard notation for N = 2 and 3 (WCA letters, M/E/S slices), and a
 * layer-numbered fallback for larger cubes. Axis x points at R, y at U, z at F.
 * A clockwise turn of the R, U or F face is -90 degrees about its +axis.
 */
export function moveName(c: Cube, move: number): string {
  const a = c.moves.axis[move], l = c.moves.layer[move], d = c.moves.dir[move];
  const [pos, neg, mid] = [["R", "L", "M"], ["U", "D", "E"], ["F", "B", "S"]][a];
  if (l === c.N - 1) return pos + (d === -1 ? "" : "'");
  if (l === 0) return neg + (d === 1 ? "" : "'");
  if (c.N % 2 === 1 && 2 * l === c.N - 1) {
    // The middle layer of an odd cube: M follows L, E follows D, S follows F.
    const clockwise = a === 2 ? d === -1 : d === 1;
    return mid + (clockwise ? "" : "'");
  }
  // Inner slices, numbered from the nearer face (SiGN): 2R is the second layer from R.
  if (2 * l > c.N - 1) return `${c.N - l}${pos}` + (d === -1 ? "" : "'");
  return `${l + 1}${neg}` + (d === 1 ? "" : "'");
}

/** Cancels adjacent inverse pairs in a move list for display (the search never produces them). */
export function simplify(moves: number[]): number[] {
  const out: number[] = [];
  for (const m of moves) {
    if (out.length && out[out.length - 1] === (m ^ 1)) out.pop();
    else out.push(m);
  }
  return out;
}
