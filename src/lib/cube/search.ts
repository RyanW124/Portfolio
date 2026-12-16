/**
 * Beam search in "policy_value" mode, a line-by-line port of
 * ncube.search.beam_search (Rubiks) with the settings the site uses:
 * single-move actions, dedup inside each beam and against every earlier beam
 * (dedup_visited), stable ordering, and the first solved child in
 * (beam slot, move) order ends the search.
 *
 * Each step scores the beam ONCE: a child (b, a) is ranked by
 *   value(b) - lambda * log_softmax(logits(b))[a]
 * so the network never scores children directly (FrugalCube, Eq. 1).
 */
import { applyMove, isSolved, type Cube } from "./sim";

export type Scorer = (states: Uint8Array, parity: Uint8Array, batch: number) => Promise<{ logits: Float32Array; value: Float32Array }>;

/**
 * One layer of the search tree, emitted per step: the network's estimates for the beam it just
 * scored (layer step - 1) and the children it kept (layer step), best-ranked first.
 */
export type TreeLayer = {
  step: number;
  /** Distance estimate of every state of layer step - 1, in that layer's order. */
  scoredValues: Float32Array;
  /** For each kept child: index of its parent in layer step - 1, its move, and its rank score. */
  parent: Int32Array;
  action: Int32Array;
  score: Float32Array;
  /** Candidates generated and left after removing repeats, before the beam cut. */
  generated: number;
  unique: number;
};

export type SearchOptions = {
  beam: number;
  maxSteps: number;
  lambda?: number;
  onStep?: (info: { step: number; beam: number; scored: number; best: number }) => void;
  onLayer?: (layer: TreeLayer) => void;
  shouldStop?: () => boolean;
};

/** `solvedFrom`: the beam slot (in the last layer) and move of the solved child. */
export type SearchResult = { solved: boolean; moves: number[]; steps: number; scored: number; stopped: boolean; solvedFrom?: { slot: number; action: number } };

/** 53-bit key of a state (two FNV-1a style hashes); collisions are negligible at these beam sizes. */
function stateKey(buf: Uint8Array, offset: number, n: number): number {
  let h1 = 0x811c9dc5 | 0, h2 = 0x9e3779b9 | 0;
  for (let i = 0; i < n; i++) {
    const v = buf[offset + i];
    h1 = Math.imul(h1 ^ v, 0x01000193);
    h2 = Math.imul(h2 ^ (v + i), 0x5bd1e995);
    h2 ^= h2 >>> 15;
  }
  return (h1 >>> 0) * 2097152 + ((h2 >>> 0) & 0x1fffff);
}

export async function beamSearch(cube: Cube, start: Uint8Array, startParity: Uint8Array, scorer: Scorer, opts: SearchOptions): Promise<SearchResult> {
  const S = cube.nStickers, A = cube.nMoves, D = cube.nDepths;
  const lambda = opts.lambda ?? 1;
  let states = start.slice();
  let parity = startParity.slice();
  let width = 1;
  const visited = new Set<number>([stateKey(states, 0, S)]);
  const history: { parent: Int32Array; action: Int32Array }[] = [];
  let scored = 0;

  if (isSolved(cube, states)) return { solved: true, moves: [], steps: 0, scored, stopped: false };
  const child = new Uint8Array(S);

  for (let step = 1; step <= opts.maxSteps; step++) {
    if (opts.shouldStop?.()) return { solved: false, moves: [], steps: step - 1, scored, stopped: true };

    // Children and their keys; the first solved child in (slot, move) order wins.
    const n = width * A;
    const keys = new Float64Array(n);
    const childStates = new Uint8Array(n * S);
    for (let b = 0; b < width; b++) {
      const parent = states.subarray(b * S, (b + 1) * S);
      for (let a = 0; a < A; a++) {
        applyMove(cube, parent, a, child);
        const idx = b * A + a;
        childStates.set(child, idx * S);
        if (isSolved(cube, child)) {
          const moves = reconstruct(history, b);
          moves.push(a);
          return { solved: true, moves, steps: step, scored, stopped: false, solvedFrom: { slot: b, action: a } };
        }
        keys[idx] = stateKey(child, 0, S);
      }
    }

    // Score the beam once: value and policy of every parent.
    const { logits, value } = await scorer(states, parity, width);
    scored += width;
    const score = new Float64Array(n);
    for (let b = 0; b < width; b++) {
      let max = -Infinity;
      for (let a = 0; a < A; a++) max = Math.max(max, logits[b * A + a]);
      let sum = 0;
      for (let a = 0; a < A; a++) sum += Math.exp(logits[b * A + a] - max);
      const lse = max + Math.log(sum);
      for (let a = 0; a < A; a++) score[b * A + a] = value[b] - lambda * (logits[b * A + a] - lse);
    }

    // Keep the best-ranked copy of every key (ties: lowest index), then drop visited keys.
    const byScore = Array.from({ length: n }, (_, i) => i).sort((i, j) => score[i] - score[j] || i - j);
    const seen = new Set<number>();
    const keep = new Uint8Array(n);
    for (const i of byScore) {
      if (seen.has(keys[i])) continue;
      seen.add(keys[i]);
      if (!visited.has(keys[i])) keep[i] = 1;
    }
    const kept: number[] = [];
    for (let i = 0; i < n; i++) if (keep[i]) kept.push(i);
    if (kept.length === 0) break;
    kept.sort((i, j) => score[i] - score[j] || i - j);
    const chosen = kept.slice(0, opts.beam);

    const nextStates = new Uint8Array(chosen.length * S);
    const nextParity = new Uint8Array(chosen.length * D);
    const parent = new Int32Array(chosen.length), action = new Int32Array(chosen.length);
    chosen.forEach((idx, k) => {
      const b = Math.floor(idx / A), a = idx % A;
      parent[k] = b;
      action[k] = a;
      nextStates.set(childStates.subarray(idx * S, (idx + 1) * S), k * S);
      for (let d = 0; d < D; d++) nextParity[k * D + d] = parity[b * D + d];
      const t = cube.moves.parityDepth[a];
      if (t >= 0) nextParity[k * D + t] ^= 1;
      visited.add(keys[idx]);
    });
    history.push({ parent, action });
    opts.onLayer?.({
      step,
      scoredValues: Float32Array.from(value.subarray(0, width)),
      parent: parent.slice(),
      action: action.slice(),
      score: Float32Array.from(chosen, (i) => score[i]),
      generated: n,
      unique: kept.length,
    });
    states = nextStates;
    parity = nextParity;
    width = chosen.length;
    opts.onStep?.({ step, beam: width, scored, best: score[chosen[0]] });
  }
  return { solved: false, moves: [], steps: history.length, scored, stopped: false };
}

function reconstruct(history: { parent: Int32Array; action: Int32Array }[], slot: number): number[] {
  const path: number[] = [];
  for (let t = history.length - 1; t >= 0; t--) {
    path.push(history[t].action[slot]);
    slot = history[t].parent[slot];
  }
  return path.reverse();
}
