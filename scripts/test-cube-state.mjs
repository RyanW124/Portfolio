// Checks src/lib/cube/state.ts against the exported cube tables: run `node scripts/test-cube-state.mjs`.
// Every random scramble must validate and its parity from colours must equal the parity tracked
// along its moves; hand-made impossible cubes (a twisted corner, a flipped edge, two swapped
// pieces, a mirrored corner, a wrong colour count) must be rejected.
import fs from "node:fs";
import { netLayout, parityFromState, validate } from "../src/lib/cube/state.ts";

let failures = 0;
const check = (cond, what) => {
  if (!cond) {
    failures++;
    console.error("FAIL", what);
  }
};

function load(N) {
  const t = JSON.parse(fs.readFileSync(`public/models/cubenet/cube_n${N}.json`, "utf8"));
  return { ...t, permFlat: t.moves.perm.map((p) => Int32Array.from(p)) };
}
const apply = (c, s, m) => Uint8Array.from(c.moves.perm[m], (src) => s[src]);
function scramble(c, len, rand) {
  let s = Uint8Array.from(c.solved);
  const p = new Uint8Array(c.nDepths);
  const moves = [];
  while (moves.length < len) {
    const m = Math.floor(rand() * c.nMoves);
    if (moves.length && m === (moves.at(-1) ^ 1)) continue;
    moves.push(m);
    s = apply(c, s, m);
    const d = c.moves.parityDepth[m];
    if (d >= 0) p[d] ^= 1;
  }
  return { s, p, moves };
}
function rng(seed) {
  return () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
}
/** Sticker groups by cubie, each sorted by axis. */
function cubies(c) {
  const g = new Map();
  c.pos.forEach((p, i) => {
    const k = p.join(",");
    g.set(k, [...(g.get(k) ?? []), i]);
  });
  const axis = (i) => c.normal[i].findIndex((x) => x !== 0);
  return [...g.values()].map((l) => l.sort((a, b) => axis(a) - axis(b)));
}

for (const N of [2, 3]) {
  const c = load(N);
  const rand = rng(12345 + N);
  check(validate(c, Uint8Array.from(c.solved)).ok, `N=${N} solved validates`);

  // Net layout: every face is an N x N grid with no two stickers in one cell.
  const net = netLayout(c);
  const cells = new Set(net.map((e) => `${e.face}:${e.row}:${e.col}`));
  check(cells.size === c.nStickers && net.every((e) => e.row >= 0 && e.row < N && e.col >= 0 && e.col < N), `N=${N} net layout`);

  let ok = 0, parityOk = 0;
  const trials = 400;
  for (let k = 0; k < trials; k++) {
    const { s, p } = scramble(c, 1 + Math.floor(rand() * 40), rand);
    const v = validate(c, s);
    if (v.ok) ok++;
    else console.error(`N=${N} scramble rejected: ${v.message}`);
    if (parityFromState(c, s).join() === p.join()) parityOk++;
  }
  check(ok === trials, `N=${N} all ${trials} scrambles validate (${ok})`);
  check(parityOk === trials, `N=${N} parity from colours matches tracked parity (${parityOk}/${trials})`);

  const groups = cubies(c);
  const corners = groups.filter((g) => g.length === 3);
  const edges = groups.filter((g) => g.length === 2);
  let twistRejected = 0, mirrorRejected = 0, cornerSwap = 0, edgeFlip = 0, edgeSwap = 0, countRejected = 0;
  for (let k = 0; k < 100; k++) {
    const { s } = scramble(c, 30, rand);
    // Twist one corner in place: cycle its three colours.
    const [a, b, d] = corners[k % corners.length];
    let t = Uint8Array.from(s);
    [t[a], t[b], t[d]] = [s[b], s[d], s[a]];
    if (!validate(c, t).ok) twistRejected++;
    // Mirror a corner: swap two of its colours.
    t = Uint8Array.from(s);
    [t[a], t[b]] = [s[b], s[a]];
    if (!validate(c, t).ok) mirrorRejected++;
    // Swap two whole corners (same orientation): legal on a 2x2, a parity error on a 3x3.
    const [e1, e2] = [corners[k % 8], corners[(k + 3) % 8]];
    t = Uint8Array.from(s);
    for (let j = 0; j < 3; j++) [t[e1[j]], t[e2[j]]] = [s[e2[j]], s[e1[j]]];
    if (validate(c, t).ok) cornerSwap++;
    // Change one sticker's colour: the counts no longer match.
    t = Uint8Array.from(s);
    t[a] = (s[a] + 2) % 6;
    if (!validate(c, t).ok) countRejected++;
    if (N === 3) {
      const [x, y] = edges[k % edges.length];
      t = Uint8Array.from(s);
      [t[x], t[y]] = [s[y], s[x]];
      if (!validate(c, t).ok) edgeFlip++;
      const [f1, f2] = [edges[k % 12], edges[(k + 5) % 12]];
      t = Uint8Array.from(s);
      for (let j = 0; j < 2; j++) [t[f1[j]], t[f2[j]]] = [s[f2[j]], s[f1[j]]];
      if (!validate(c, t).ok) edgeSwap++;
    }
  }
  check(twistRejected === 100, `N=${N} twisted corner rejected (${twistRejected}/100)`);
  check(mirrorRejected === 100, `N=${N} mirrored corner rejected (${mirrorRejected}/100)`);
  check(countRejected === 100, `N=${N} wrong colour count rejected (${countRejected}/100)`);
  // Swapping two corners keeps the stickers' axes only when both slots share an orientation frame;
  // on a 2x2 a valid swap must still pass when it is legal, so only report the count there.
  if (N === 3) {
    check(cornerSwap === 0, `N=3 two swapped corners rejected (${100 - cornerSwap}/100)`);
    check(edgeFlip === 100, `N=3 flipped edge rejected (${edgeFlip}/100)`);
    check(edgeSwap === 100, `N=3 two swapped edges rejected (${edgeSwap}/100)`);
  } else console.log(`N=2 corner swaps accepted: ${cornerSwap}/100 (legal when the swap keeps each corner's chirality)`);
  console.log(`N=${N}: ${ok}/${trials} scrambles valid, parity ${parityOk}/${trials}`);
}
console.log(failures ? `${failures} FAILED` : "all checks passed");
process.exit(failures ? 1 : 0);
