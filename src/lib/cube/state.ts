/**
 * A cube entered by hand (or scanned): where each sticker sits on a flat net,
 * whether the colours form a cube that can be solved, and the network's parity
 * input read from the colours alone. 2x2x2 and 3x3x3 only.
 *
 * Colours are the model's colour ids, which are also the physical colours of a
 * standard cube (FACE_NAMES in CubeView: red R, orange L, white U, yellow D,
 * green F, blue B). A cube held in any orientation is a valid input: the
 * network is invariant to whole-cube rotations, and its move set (every layer)
 * reaches every orientation. Only the checks below rotate it to a reference
 * orientation first.
 *
 * Only runtime-free imports here, so `node src/lib/cube/state.test.ts` can run
 * this file directly.
 */
import type { Cube } from "./sim";

/** Face order of the sticker array: 0 R (+x), 1 L (-x), 2 U (+y), 3 D (-y), 4 F (+z), 5 B (-z). */
export const FACE_LETTERS = ["R", "L", "U", "D", "F", "B"] as const;

type V3 = [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * How each face is drawn in the net, seen from outside: the direction that points right and
 * the one that points down on the page. U is seen from above with F at the bottom, D from
 * below with F at the top, and L F R B in a row, all upright.
 */
const VIEW: Record<number, { right: V3; down: V3 }> = {
  0: { right: [0, 0, -1], down: [0, -1, 0] },
  1: { right: [0, 0, 1], down: [0, -1, 0] },
  2: { right: [1, 0, 0], down: [0, 0, 1] },
  3: { right: [1, 0, 0], down: [0, 0, -1] },
  4: { right: [1, 0, 0], down: [0, -1, 0] },
  5: { right: [-1, 0, 0], down: [0, -1, 0] },
};
/** Where each face's N x N block goes in the cross-shaped net, in face-sized cells. */
export const NET_CELL: Record<number, { col: number; row: number }> = {
  2: { col: 1, row: 0 },
  1: { col: 0, row: 1 },
  4: { col: 1, row: 1 },
  0: { col: 2, row: 1 },
  5: { col: 3, row: 1 },
  3: { col: 1, row: 2 },
};

/** Row and column of every sticker inside its face, as drawn in the net. */
export function netLayout(c: Cube): { face: number; row: number; col: number }[] {
  const per = c.N * c.N;
  return c.pos.map((p, i) => {
    const face = Math.floor(i / per);
    const v = VIEW[face];
    return {
      face,
      col: (dot(p as V3, v.right) + (c.N - 1)) / 2,
      row: (dot(p as V3, v.down) + (c.N - 1)) / 2,
    };
  });
}

// ---------------------------------------------------------------- pieces

type Sticker = { index: number; axis: number; sign: number };
type Slot = { stickers: Sticker[]; key: string };
type Pieces = { corners: Slot[]; edges: Slot[]; centres: Slot[] };

const axisOf = (n: number[]) => (n[0] !== 0 ? 0 : n[1] !== 0 ? 1 : 2);
const pieceCache = new WeakMap<Cube, Pieces>();

/** Corner, edge and centre slots of a 2x2x2 or 3x3x3, each with its stickers. */
function pieces(c: Cube): Pieces {
  const hit = pieceCache.get(c);
  if (hit) return hit;
  const groups = new Map<string, Sticker[]>();
  c.pos.forEach((p, i) => {
    const key = p.join(",");
    const axis = axisOf(c.normal[i]);
    const list = groups.get(key) ?? [];
    list.push({ index: i, axis, sign: Math.sign(c.normal[i][axis]) });
    groups.set(key, list);
  });
  const out: Pieces = { corners: [], edges: [], centres: [] };
  for (const [key, stickers] of groups) {
    stickers.sort((a, b) => a.axis - b.axis);
    const slot = { key, stickers };
    if (stickers.length === 3) out.corners.push(slot);
    else if (stickers.length === 2) out.edges.push(slot);
    else out.centres.push(slot);
  }
  pieceCache.set(c, out);
  return out;
}

/**
 * The stickers of a corner slot in one consistent turning sense (counter-clockwise seen from
 * outside), starting with its U/D sticker. With right-handed axes the order x, y, z is
 * counter-clockwise at a corner whose coordinate signs multiply to +1 and clockwise otherwise.
 */
function cornerCycle(slot: Slot): Sticker[] {
  const [x, y, z] = slot.stickers; // sorted by axis
  const product = x.sign * y.sign * z.sign;
  const cycle = product > 0 ? [x, y, z] : [x, z, y];
  const start = cycle.indexOf(y);
  return [...cycle.slice(start), ...cycle.slice(0, start)];
}

/** Corner id from its three colours: one bit per axis, set when the colour is the negative face. */
const cornerId = (colours: number[]) => colours.reduce((id, col) => id | ((col & 1) << (col >> 1)), 0);

function inversionParity(seq: number[]): number {
  let p = 0;
  for (let i = 0; i < seq.length; i++) for (let j = i + 1; j < seq.length; j++) if (seq[i] > seq[j]) p ^= 1;
  return p;
}

// ---------------------------------------------------------------- parity input

/**
 * The network's `depth_inv` parity input, read from the colours (Python:
 * GpuCube.parity_of_states). For N <= 3 the only non-zero entry is the outer one: the
 * permutation parity of the 8 corners (the middle entry of an odd cube is always 0).
 * Equal to parityOf(moves) for a state reached by `moves` from the solved cube.
 */
export function parityFromState(c: Cube, state: Uint8Array): Uint8Array {
  if (c.N > 3) throw new Error("parity from colours is implemented for 2x2x2 and 3x3x3 only");
  const { corners } = pieces(c);
  const solvedId = (s: Slot) => cornerId(s.stickers.map((t) => c.solved[t.index]));
  const slots = [...corners].sort((a, b) => solvedId(a) - solvedId(b));
  const ids = slots.map((s) => cornerId(s.stickers.map((t) => state[t.index])));
  const out = new Uint8Array(c.nDepths);
  out[c.nDepths - 1] = inversionParity(ids);
  return out;
}

// ---------------------------------------------------------------- rotations

/** The 24 whole-cube rotations as gather permutations (rotated[i] = state[perm[i]]). */
const rotationCache = new WeakMap<Cube, Int32Array[]>();
function rotations(c: Cube): Int32Array[] {
  const hit = rotationCache.get(c);
  if (hit) return hit;
  const S = c.nStickers;
  // A whole-cube quarter turn about an axis is every layer of that axis turned the same way.
  const quarter = (axis: number) => {
    let perm = Int32Array.from({ length: S }, (_, i) => i);
    for (let m = 0; m < c.nMoves; m++) {
      if (c.moves.axis[m] !== axis || c.moves.dir[m] !== 1) continue;
      const p = c.moves.perm[m];
      perm = Int32Array.from(p, (src) => perm[src]);
    }
    return perm;
  };
  const gens = [quarter(0), quarter(1)];
  const seen = new Map<string, Int32Array>();
  const queue = [Int32Array.from({ length: S }, (_, i) => i)];
  while (queue.length) {
    const r = queue.shift()!;
    const key = r.join(",");
    if (seen.has(key)) continue;
    seen.set(key, r);
    for (const g of gens) queue.push(Int32Array.from(g, (src) => r[src]));
  }
  const out = [...seen.values()];
  if (out.length !== 24) throw new Error(`expected 24 rotations, found ${out.length}`);
  rotationCache.set(c, out);
  return out;
}

// ---------------------------------------------------------------- validation

export type Check =
  | { ok: true }
  | { ok: false; message: string; /** sticker indices to point at */ stickers: number[] };

const NAMES = ["red", "orange", "white", "yellow", "green", "blue"];
const names = (cols: number[]) => cols.map((x) => NAMES[x]).join("–");

/**
 * Whether `state` is a cube that can be solved, and if not, a short reason that points at the
 * stickers to look at. A state passes exactly when it is some orientation of a state reachable
 * from the solved cube.
 */
export function validate(c: Cube, state: Uint8Array): Check {
  const N = c.N;
  if (N > 3) return { ok: false, message: "Entering a cube by hand works for 2×2 and 3×3 only.", stickers: [] };
  const per = N * N;
  const counts = Array(6).fill(0);
  for (const x of state) counts[x]++;
  const bad = counts.map((n, col) => ({ n, col })).filter((e) => e.n !== per);
  if (bad.length) {
    const desc = bad.map((e) => `${e.n} ${NAMES[e.col]}`).join(", ");
    return { ok: false, message: `Each colour needs exactly ${per} stickers. Now: ${desc}.`, stickers: [] };
  }
  const { corners, edges, centres } = pieces(c);

  // Every corner must have one colour from each opposite pair (red/orange, white/yellow, green/blue).
  for (const slot of corners) {
    const cols = slot.stickers.map((t) => state[t.index]);
    if (new Set(cols.map((x) => x >> 1)).size !== 3)
      return { ok: false, message: `No corner is ${names(cols)}: a corner never has two opposite colours.`, stickers: slot.stickers.map((t) => t.index) };
  }
  for (const slot of edges) {
    const cols = slot.stickers.map((t) => state[t.index]);
    if ((cols[0] >> 1) === (cols[1] >> 1))
      return { ok: false, message: `No edge is ${names(cols)}: an edge never has ${cols[0] === cols[1] ? "the same colour twice" : "two opposite colours"}.`, stickers: slot.stickers.map((t) => t.index) };
  }

  // Rotate to the reference orientation: centres home (3x3), or the orange-yellow-blue corner
  // home (2x2). rotated[i] = state[r[i]], so a problem at rotated sticker i is raw sticker r[i].
  const ref = N === 3 ? centres : [corners.find((s) => s.stickers.every((t) => t.sign < 0))!];
  let r: Int32Array | null = null;
  let s = state;
  for (const rot of rotations(c)) {
    const t = Uint8Array.from(rot, (src) => state[src]);
    if (ref.every((slot) => slot.stickers.every((st) => t[st.index] === c.solved[st.index]))) {
      r = rot;
      s = t;
      break;
    }
  }
  if (!r) {
    if (N === 3) {
      const cols = centres.map((slot) => state[slot.stickers[0].index]);
      if (new Set(cols).size < 6) return { ok: false, message: "Two centres have the same colour.", stickers: centres.map((slot) => slot.stickers[0].index) };
      return { ok: false, message: "The centres are not arranged like a standard cube (white opposite yellow, red opposite orange, green opposite blue, with white up and green in front putting red on the right).", stickers: centres.map((slot) => slot.stickers[0].index) };
    }
    return { ok: false, message: "The orange–yellow–blue corner is missing or its colours are in mirror order.", stickers: [] };
  }
  const raw = (i: number) => r![i];

  // Corners: each piece once, never mirrored; twists sum to 0 mod 3.
  const home = new Map<number, Slot>();
  for (const slot of corners) home.set(cornerId(slot.stickers.map((t) => c.solved[t.index])), slot);
  const seenCorner = new Map<number, Slot>();
  let twist = 0;
  const cornerPerm: number[] = [];
  for (const slot of corners) {
    const cycle = cornerCycle(slot);
    const cols = cycle.map((t) => s[t.index]);
    const id = cornerId(cols);
    const prev = seenCorner.get(id);
    if (prev)
      return { ok: false, message: `There are two ${names(cols)} corners.`, stickers: [...prev.stickers, ...slot.stickers].map((t) => raw(t.index)) };
    seenCorner.set(id, slot);
    const j = cols.findIndex((x) => x >> 1 === 1);
    twist += j;
    const mine = [...cols.slice(j), ...cols.slice(0, j)];
    const theirs = cornerCycle(home.get(id)!).map((t) => c.solved[t.index]);
    if (mine.join() !== theirs.join())
      return { ok: false, message: `The ${names(cols)} corner has its colours in mirror order: two of its stickers are swapped.`, stickers: slot.stickers.map((t) => raw(t.index)) };
    // Permutations are slot -> home slot (both indexed in slot order), so the solved cube is the identity.
    cornerPerm.push(corners.indexOf(home.get(id)!));
  }
  if (twist % 3 !== 0)
    return { ok: false, message: "One corner is twisted in place: re-check the corner stickers (a real cube can't be in this state).", stickers: [] };
  if (N === 2) return { ok: true };

  // Edges (3x3): each piece once; flips even; edge and corner permutation parities agree.
  // Orientation: the U/D colour, else the F/B colour, is the edge's reference colour, and the
  // slot's U/D face, else its F/B face, is the reference face.
  const prio = (axis: number) => [0, 2, 1][axis];
  const edgeKey = (cols: number[]) => [...cols].sort((a, b) => a - b).join(",");
  const edgeHome = edges.map((slot) => edgeKey(slot.stickers.map((t) => c.solved[t.index])));
  const seenEdge = new Map<string, Slot>();
  let flips = 0;
  const edgePerm: number[] = [];
  for (const slot of edges) {
    const cols = slot.stickers.map((t) => s[t.index]);
    const key = edgeKey(cols);
    const prev = seenEdge.get(key);
    if (prev)
      return { ok: false, message: `There are two ${names(cols)} edges.`, stickers: [...prev.stickers, ...slot.stickers].map((t) => raw(t.index)) };
    seenEdge.set(key, slot);
    const refSticker = prio(slot.stickers[0].axis) > prio(slot.stickers[1].axis) ? 0 : 1;
    const refColour = prio(cols[0] >> 1) > prio(cols[1] >> 1) ? cols[0] : cols[1];
    if (cols[refSticker] !== refColour) flips++;
    edgePerm.push(edgeHome.indexOf(key));
  }
  if (flips % 2 !== 0)
    return { ok: false, message: "One edge is flipped in place: re-check the edge stickers (a real cube can't be in this state).", stickers: [] };
  if (inversionParity(cornerPerm) !== inversionParity(edgePerm))
    return { ok: false, message: "Two pieces are swapped: re-check the stickers (a real cube can't be in this state).", stickers: [] };
  return { ok: true };
}

/**
 * Fixes a scan that is one colour swap away from a valid cube. A misread sticker usually swaps
 * colours with another (the classifier keeps every colour at N^2 stickers), so this tries swapping
 * pairs among the `k` least certain stickers, least certain first, and returns the first state that
 * validates, or null.
 */
export function repairSwap(c: Cube, colours: Uint8Array, margin: ArrayLike<number>, k = 12): { state: Uint8Array; swapped: [number, number] } | null {
  const order = Array.from({ length: colours.length }, (_, i) => i).sort((a, b) => margin[a] - margin[b]).slice(0, k);
  const pairs: [number, number, number][] = [];
  for (let x = 0; x < order.length; x++)
    for (let y = x + 1; y < order.length; y++) {
      const i = order[x], j = order[y];
      if (colours[i] !== colours[j]) pairs.push([i, j, margin[i] + margin[j]]);
    }
  pairs.sort((a, b) => a[2] - b[2]);
  for (const [i, j] of pairs) {
    const t = Uint8Array.from(colours);
    [t[i], t[j]] = [t[j], t[i]];
    if (validate(c, t).ok) return { state: t, swapped: [i, j] };
  }
  return null;
}
