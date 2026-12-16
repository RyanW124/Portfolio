// Checks the colour classifier (src/lib/cube/scan.ts) on synthetic scans: run `node scripts/test-cube-scan.mjs`.
// Each trial scrambles a cube, renders every sticker's colour under a random light (colour
// temperature, brightness per face, a shadow gradient, sensor noise) and checks how many
// stickers the classifier gets right. Real stickers vary; these lights are deliberately harsh.
import fs from "node:fs";
import { classify, REFERENCE_RGB } from "../src/lib/cube/scan.ts";
import { repairSwap, validate } from "../src/lib/cube/state.ts";

function rng(seed) {
  return () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
}
const gauss = (rand) => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());

/** Sticker colours of real cubes vary by brand: jitter each colour once per cube. */
function cubePalette(rand) {
  return REFERENCE_RGB.map((c) => c.map((v) => Math.max(0, Math.min(255, v + 18 * gauss(rand)))));
}
/** A light: warm or cool tint, overall brightness. */
function light(rand, harsh) {
  const temp = (rand() - 0.5) * (harsh ? 0.7 : 0.4); // + warm, - cool
  return { gain: [1 + temp, 1, 1 - temp], level: harsh ? 0.45 + 0.6 * rand() : 0.7 + 0.35 * rand() };
}

let failures = 0;
for (const N of [2, 3]) {
  const t = JSON.parse(fs.readFileSync(`public/models/cubenet/cube_n${N}.json`, "utf8"));
  const per = N * N, S = 6 * per;
  const centres = N % 2 ? [0, 1, 2, 3, 4, 5].map((f) => f * per + (per - 1) / 2) : [];
  for (const harsh of [false, true]) {
    const rand = rng(N * 100 + (harsh ? 7 : 3));
    const trials = 300;
    let perfect = 0, wrong = 0, afterRepair = 0;
    for (let k = 0; k < trials; k++) {
      // A random reachable state.
      let s = Uint8Array.from(t.solved);
      for (let m = 0; m < 30; m++) {
        const mv = Math.floor(rand() * t.nMoves);
        s = Uint8Array.from(t.moves.perm[mv], (src) => s[src]);
      }
      const palette = cubePalette(rand);
      const L = light(rand, harsh);
      const samples = [];
      for (let f = 0; f < 6; f++) {
        // Each face is photographed separately: its own brightness and a shadow across it.
        const faceLevel = L.level * (0.8 + 0.4 * rand());
        const shadow = harsh ? 0.35 * rand() : 0.15 * rand();
        for (let j = 0; j < per; j++) {
          const i = f * per + j;
          const across = (j % N) / Math.max(1, N - 1);
          const lvl = faceLevel * (1 - shadow * across);
          samples.push(palette[s[i]].map((v, c) => Math.max(0, Math.min(255, v * L.gain[c] * lvl + 6 * gauss(rand)))));
        }
      }
      const { colours, margin } = classify(samples, N, centres);
      let bad = 0;
      for (let i = 0; i < S; i++) if (colours[i] !== s[i]) bad++;
      if (!bad) perfect++;
      wrong += bad;
      // What the visitor gets: the scan as is when it validates, else the one-swap repair.
      const cube = { ...t, N };
      const final = validate(cube, colours).ok ? colours : repairSwap(cube, colours, margin)?.state;
      if (final && final.every((x, i) => x === s[i])) afterRepair++;
    }
    const rate = perfect / trials;
    console.log(`N=${N} ${harsh ? "harsh" : "normal"} light: ${perfect}/${trials} scans perfect, ${(wrong / trials).toFixed(2)} wrong stickers per scan; ${afterRepair}/${trials} correct after the one-swap repair`);
    if (!harsh && rate < 0.95) failures++;
  }
}
console.log(failures ? `${failures} FAILED (normal light must be >= 95% perfect)` : "all checks passed");
process.exit(failures ? 1 : 0);
