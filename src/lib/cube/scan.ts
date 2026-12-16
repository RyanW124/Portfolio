/**
 * Turning camera samples into sticker colours. Runtime-free imports only, so
 * `node scripts/test-cube-scan.mjs` can run it directly.
 *
 * Each sticker contributes one RGB sample (the mean of the middle of its cell).
 * The six colours are then found jointly, not one sticker at a time:
 *  1. white balance: the most neutral bright samples are taken as white and the
 *     channel gains that make them grey are applied to every sample;
 *  2. CIELab, with lightness down-weighted so shadows matter less than hue;
 *  3. balanced clustering: every colour must get exactly N^2 stickers. Each
 *     round is an optimal assignment (Hungarian algorithm) of stickers to
 *     colour slots, then each colour's centre moves to the mean of its stickers.
 *     On odd cubes the face centres seed the clusters and keep their colour.
 * The balance constraint is what separates red from orange and white from
 * yellow under warm light, where the nearest-colour rule alone fails.
 */

export type RGB = [number, number, number];

/** Colour order of the model (CubeView FACE_NAMES): red, orange, white, yellow, green, blue. */
export const REFERENCE_RGB: RGB[] = [
  [200, 30, 45],
  [255, 115, 25],
  [240, 240, 240],
  [250, 215, 0],
  [0, 160, 85],
  [0, 80, 205],
];

const L_WEIGHT = 0.5;

function srgbToLinear(c: number) {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

/** sRGB (0-255) to CIELab (D65). */
export function rgbToLab([r, g, b]: RGB): [number, number, number] {
  return linearToLab([srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)]);
}

/** Linear RGB (0-1) to CIELab (D65). */
function linearToLab([R, G, B]: number[]): [number, number, number] {
  const x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
  const y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
  const z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const fx = f(x), fy = f(y), fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

const featureLin = (lin: number[]): number[] => {
  const [L, a, b] = linearToLab(lin);
  return [L * L_WEIGHT, a, b];
};
const feature = (rgb: RGB): number[] => featureLin(rgb.map(srgbToLinear));
const dist2 = (p: number[], q: number[]) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;

/**
 * Channel gains that turn the `count` most neutral bright samples grey: the samples above the
 * median brightness with the lowest saturation are taken to be the white stickers.
 */
export function whiteBalance(samples: RGB[], count: number): RGB[] {
  const value = samples.map((s) => Math.max(...s));
  const median = [...value].sort((a, b) => a - b)[Math.floor(value.length / 2)];
  const sat = samples.map((s, i) => (value[i] ? (value[i] - Math.min(...s)) / value[i] : 1));
  const whites = samples
    .map((s, i) => ({ s, i }))
    .filter(({ i }) => value[i] >= median)
    .sort((a, b) => sat[a.i] - sat[b.i])
    .slice(0, count);
  if (!whites.length) return samples;
  const mean = [0, 1, 2].map((k) => whites.reduce((t, w) => t + w.s[k], 0) / whites.length);
  const grey = (mean[0] + mean[1] + mean[2]) / 3;
  const gain = mean.map((m) => (m > 1 ? grey / m : 1));
  return samples.map((s) => s.map((v, k) => Math.max(0, Math.min(255, v * gain[k]))) as RGB);
}

/**
 * Minimum-cost assignment of rows to columns of a square cost matrix (Hungarian algorithm with
 * potentials, O(n^3)). Returns the column of every row.
 */
export function hungarian(cost: number[][]): number[] {
  const n = cost.length;
  const u = new Float64Array(n + 1), v = new Float64Array(n + 1);
  const p = new Int32Array(n + 1), way = new Int32Array(n + 1);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Float64Array(n + 1).fill(Infinity);
    const used = new Uint8Array(n + 1);
    do {
      used[j0] = 1;
      const i0 = p[j0];
      let delta = Infinity, j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0);
  }
  const rowToCol = new Array<number>(n);
  for (let j = 1; j <= n; j++) rowToCol[p[j] - 1] = j - 1;
  return rowToCol;
}

export type Classified = {
  /** Colour id of every sticker. */
  colours: Uint8Array;
  /** How much closer each sticker is to its colour than to the next best one (larger is surer). */
  margin: Float32Array;
};

/**
 * Colours of all 6N^2 stickers from their samples, `samples[i]` belonging to sticker i (face-major,
 * as in the model's state). `centres` lists the centre sticker of each face on odd cubes.
 */
export function classify(samples: RGB[], N: number, centres: number[] = []): Classified {
  const S = samples.length, per = N * N;
  const balanced = whiteBalance(samples, per);
  // Each face is a separate photo, and phone cameras re-expose for every shot: fit one
  // brightness gain per face (in linear light) alongside the clustering.
  const lin = balanced.map((s) => s.map(srgbToLinear));
  const faceGain = new Float64Array(6).fill(1);
  const corrected = (i: number) => lin[i].map((v) => v / faceGain[Math.floor(i / per)]);
  let feats = lin.map((_, i) => featureLin(corrected(i)));
  const refs = REFERENCE_RGB.map(feature);

  // Initial cluster centres: the reference colours, or on odd cubes the six face centres,
  // matched to the references by an optimal assignment.
  let protos = refs.map((r) => [...r]);
  const centreColour = new Map<number, number>();
  if (centres.length === 6) {
    const match = hungarian(centres.map((i) => refs.map((r) => dist2(feats[i], r))));
    centres.forEach((i, k) => {
      centreColour.set(i, match[k]);
      protos[match[k]] = [...feats[i]];
    });
  }

  const BIG = 1e9;
  let assign = new Array<number>(S).fill(0);
  for (let round = 0; round < 20; round++) {
    // Slot j belongs to colour floor(j / per).
    const cost = feats.map((f, i) => {
      const fixed = centreColour.get(i);
      const byColour = protos.map((pr, col) => (fixed !== undefined && fixed !== col ? BIG : dist2(f, pr)));
      return Array.from({ length: S }, (_, j) => byColour[Math.floor(j / per)]);
    });
    const next = hungarian(cost).map((j) => Math.floor(j / per));
    const changed = next.some((c, i) => c !== assign[i]);
    assign = next;
    // Mean colour of each cluster, in linear light; then each face's gain is the least-squares
    // scale between its samples and their cluster means, normalised to a geometric mean of 1.
    const meanLin = [0, 1, 2, 3, 4, 5].map((col) => {
      const members = lin.map((_, i) => i).filter((i) => assign[i] === col).map(corrected);
      return members.length ? [0, 1, 2].map((k) => members.reduce((t, m) => t + m[k], 0) / members.length) : null;
    });
    for (let f = 0; f < 6; f++) {
      let xp = 0, pp = 0;
      for (let i = f * per; i < (f + 1) * per; i++) {
        const m = meanLin[assign[i]];
        if (!m) continue;
        const x = corrected(i);
        for (let k = 0; k < 3; k++) {
          xp += x[k] * m[k];
          pp += m[k] * m[k];
        }
      }
      if (pp > 0 && xp > 0) faceGain[f] *= xp / pp;
    }
    const geo = Math.exp(faceGain.reduce((t, g) => t + Math.log(g), 0) / 6);
    for (let f = 0; f < 6; f++) faceGain[f] /= geo;
    feats = lin.map((_, i) => featureLin(corrected(i)));
    protos = protos.map((pr, col) => {
      const members = feats.filter((_, i) => assign[i] === col);
      return members.length ? [0, 1, 2].map((k) => members.reduce((t, m) => t + m[k], 0) / members.length) : pr;
    });
    if (!changed && round > 1) break;
  }

  const margin = new Float32Array(S);
  feats.forEach((f, i) => {
    const d = protos.map((pr) => Math.sqrt(dist2(f, pr)));
    const own = d[assign[i]];
    margin[i] = Math.min(...d.filter((_, col) => col !== assign[i])) - own;
  });
  return { colours: Uint8Array.from(assign), margin };
}

/**
 * The scanning order and how to hold the cube for each face, matching the editor's net: side
 * faces upright with U on top; U seen with F at the bottom; D seen with F at the top.
 * `face` is the model's face index (0 R, 1 L, 2 U, 3 D, 4 F, 5 B).
 */
export const SCAN_STEPS: { face: number; name: string; hold3: string; hold2: string }[] = [
  { face: 4, name: "Front", hold3: "Green centre facing you, white centre on top.", hold2: "Pick a front and a top, and hold the cube that way." },
  { face: 0, name: "Right", hold3: "Turn the cube a quarter to the left: red facing you, white still on top.", hold2: "Turn the cube a quarter to the left, same top." },
  { face: 5, name: "Back", hold3: "Another quarter to the left: blue facing you, white on top.", hold2: "Another quarter to the left." },
  { face: 1, name: "Left", hold3: "Another quarter to the left: orange facing you, white on top.", hold2: "Another quarter to the left." },
  { face: 2, name: "Top", hold3: "Back to green facing you, then tip the top toward you: white facing you, green at the bottom.", hold2: "Back to the front, then tip the top toward you: front edge at the bottom." },
  { face: 3, name: "Bottom", hold3: "Back to green facing you, then tip the bottom toward you: yellow facing you, green at the top.", hold2: "Back to the front, then tip the bottom toward you: front edge at the top." },
];
