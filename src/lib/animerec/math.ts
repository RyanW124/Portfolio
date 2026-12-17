/**
 * The anime recommender's in-browser inference: the two-tower user tower, EASE neighbour
 * scoring, nearest-neighbour lookups and title search, built from the exported arrays in
 * public/models/animerec.
 *
 * No imports, no DOM and no fetch, so `node scripts/test-animerec.mjs` can build the model
 * from files on disk through exactly the same code the site runs. engine.ts adds the fetching.
 *
 * Layout of the exported data:
 * - catalogue.json: columnar arrays over the 6,000 most-listed shows; position = local index.
 * - model.bin + model.json: raw little-endian tensors at the byte offsets model.json lists.
 *   Item vectors are int8 rows times a per-row float32 scale (about unit norm); EASE keeps
 *   the 50 largest weights of each item's row, also int8 times a per-row scale.
 * - map.json: t-SNE coordinates quantised to uint16.
 */

export type Status = "completed" | "watching" | "on_hold" | "dropped" | "plan_to_watch";
/** One list entry: i = local show index, score 0 (unscored) or 1..10. Lists are newest first. */
export type Entry = { i: number; status: Status; score: number };
export type Show = {
  i: number;
  id: number;
  title: string;
  en: string;
  /** English title when there is one, else the romaji title. */
  name: string;
  year: number;
  season: string;
  type: string;
  eps: number;
  genres: string[];
  score: number;
  members: number;
  /** Same-origin cover URL (proxied through /mal-img/, see next.config.ts), or "" if none. */
  img: string;
};
export type ModelName = "two_tower" | "ease";
/** A recommendation. `because` is the local index of the list entry that contributes most. */
export type Rec = { i: number; score: number; because: number | null };
export type Metrics = Record<string, number>;
export type Results = { warm: Record<string, Metrics>; cold: Record<string, Metrics> };

export interface AnimeRec {
  shows: Show[];
  genreNames: string[];
  /** MAL id -> local index. */
  byId: Map<number, number>;
  /** Case-insensitive title search; empty query returns the most popular shows. */
  search(query: string, limit?: number): Show[];
  /** Top-k shows not on the list, best first. Deterministic; an empty list gives []. */
  recommend(entries: Entry[], model: ModelName, k?: number): Rec[];
  /** The two-tower user embedding (unit length), or null for an empty list. */
  userVector(entries: Entry[]): Float32Array | null;
  /** Nearest shows to show i by item-vector cosine (`because` = i). */
  similar(i: number, k?: number): Rec[];
  /** t-SNE coordinates [x0, y0, x1, y1, ...] in [0, 1]. */
  map: Float32Array;
  presets: { name: string; entries: Entry[] }[];
  results: Results;
}

// ---------------------------------------------------------------- exported file shapes

export type CatalogueJson = {
  id: number[];
  title: string[];
  en: string[];
  year: number[];
  season: string[];
  type: string[];
  eps: number[];
  genres: number[][];
  score: number[];
  members: number[];
  img: string[];
  imgPrefix?: string;
  genreNames: string[];
};
export type TensorInfo = { dtype: string; shape: number[]; offset: number };
export type ModelJson = {
  tensors: Record<string, TensorInfo>;
  n_items: number;
  dim: number;
  ease_k: number;
  status_to_emb?: Record<string, number>;
};
export type MapJson = { q: number[] };
export type PresetsJson = Record<string, { id: number; score: number }[]>;
/** Everything buildAnimeRec needs: the parsed JSON files plus model.bin's bytes. */
export type AnimeRecData = {
  catalogue: CatalogueJson;
  model: ModelJson;
  bin: ArrayBuffer;
  map: MapJson;
  presets: PresetsJson;
  results: Results;
};

/** Where cover images are served from: a same-origin rewrite of cdn.myanimelist.net/images/anime/. */
export const IMG_BASE = "/mal-img/";

// ---------------------------------------------------------------- scalar math

/**
 * Error function, Numerical Recipes' Chebyshev fit of erfc (fractional error < 1.2e-7
 * everywhere, so |erf error| < 1.2e-7).
 */
export function erf(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const erfc =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    );
  return x >= 0 ? 1 - erfc : erfc - 1;
}

/** Exact (erf) GELU, as PyTorch's nn.GELU() default. */
export const gelu = (x: number) => 0.5 * x * (1 + erf(x * Math.SQRT1_2));

/**
 * Residual MLP block v + W2 · gelu(W1 v + b1) + b2, with W stored [out, in] as in PyTorch.
 * fp64 accumulation.
 */
export function residualMlp(
  v: Float64Array,
  w1: Float32Array,
  b1: Float32Array,
  w2: Float32Array,
  b2: Float32Array,
): Float64Array {
  const d = v.length;
  const h = b1.length;
  const hidden = new Float64Array(h);
  for (let r = 0; r < h; r++) {
    let s = b1[r];
    const o = r * d;
    for (let c = 0; c < d; c++) s += w1[o + c] * v[c];
    hidden[r] = gelu(s);
  }
  const out = new Float64Array(d);
  for (let r = 0; r < d; r++) {
    let s = b2[r];
    const o = r * h;
    for (let c = 0; c < h; c++) s += w2[o + c] * hidden[c];
    out[r] = v[r] + s;
  }
  return out;
}

/**
 * Indices of the k largest scores, best first; ties go to the lower index (the more
 * popular show, since the catalogue is in list-count order). Skips -Infinity and NaN, and
 * any index where skip[i] is set.
 */
export function topK(scores: ArrayLike<number>, k: number, skip?: Uint8Array): number[] {
  const n = scores.length;
  const better = (a: number, b: number) => scores[a] > scores[b] || (scores[a] === scores[b] && a < b);
  if (k <= 0) return [];
  if (k > 64) {
    const idx: number[] = [];
    for (let i = 0; i < n; i++) if (!(skip && skip[i]) && scores[i] > -Infinity) idx.push(i);
    idx.sort((a, b) => (better(a, b) ? -1 : better(b, a) ? 1 : 0));
    return idx.slice(0, k);
  }
  const best: number[] = [];
  for (let i = 0; i < n; i++) {
    if ((skip && skip[i]) || !(scores[i] > -Infinity)) continue;
    if (best.length === k && !better(i, best[k - 1])) continue;
    let p = best.length < k ? best.length : k - 1;
    if (best.length < k) best.push(i);
    while (p > 0 && better(i, best[p - 1])) {
      best[p] = best[p - 1];
      p--;
    }
    best[p] = i;
  }
  return best;
}

// ---------------------------------------------------------------- search

/** Lower case, accents stripped, apostrophes dropped, any other punctuation turned into spaces. */
export function normalise(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
const initials = (s: string) =>
  s
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0])
    .join("");

/**
 * How well a normalised field matches a normalised query; lower is better, Infinity = no
 * match. 0 exact, 1 prefix, 2 word-start or exact acronym ("aot"), 3 every query word starts
 * a word in any order, or an acronym prefix, 4 plain substring.
 */
export function matchTier(field: string, acronym: string, q: string): number {
  if (!field) return Infinity;
  if (field === q) return 0;
  if (field.startsWith(q)) return 1;
  const padded = " " + field;
  if (padded.includes(" " + q)) return 2;
  const compact = !q.includes(" ") && q.length >= 2;
  if (compact && acronym === q) return 2;
  const words = q.split(" ");
  if (words.length > 1 && words.every((w) => padded.includes(" " + w))) return 3;
  if (compact && acronym.startsWith(q)) return 3;
  if (field.includes(q)) return 4;
  return Infinity;
}

// ---------------------------------------------------------------- tensors

type TypedArrayCtor<T> = { new (buffer: ArrayBuffer, byteOffset: number, length: number): T; BYTES_PER_ELEMENT: number };

function tensor<T>(data: AnimeRecData, name: string, ctor: TypedArrayCtor<T>): T {
  const info = data.model.tensors[name];
  if (!info) throw new Error(`model.json has no tensor ${name}`);
  const n = info.shape.reduce((a, b) => a * b, 1);
  const bytes = ctor.BYTES_PER_ELEMENT;
  if (info.offset + n * bytes > data.bin.byteLength) throw new Error(`tensor ${name} runs past the end of model.bin`);
  // A typed-array view needs an aligned offset; copy the bytes out when it is not.
  if (info.offset % bytes === 0) return new ctor(data.bin, info.offset, n);
  return new ctor(data.bin.slice(info.offset, info.offset + n * bytes), 0, n);
}

const DEFAULT_STATUS_EMB: Record<Status, number> = { watching: 1, completed: 2, on_hold: 3, dropped: 4, plan_to_watch: 5 };
/** The user tower reads at most this many entries: training fed it each user's 300 most recent. */
export const MAX_HISTORY = 300;
/** Statuses that count as a positive signal for EASE (the training input used the same set). */
const EASE_STATUSES = new Set<Status>(["watching", "completed", "on_hold"]);

/**
 * Whether an entry says the user liked the show, for picking the "because" entry: not
 * dropped or plan-to-watch, and either unscored or scored 6 or more.
 */
export const isPositive = (e: Entry) =>
  e.status !== "dropped" && e.status !== "plan_to_watch" && (e.score === 0 || e.score >= 6);

// ---------------------------------------------------------------- the model

export function buildAnimeRec(data: AnimeRecData): AnimeRec {
  const cat = data.catalogue;
  const n = cat.id.length;
  const D = data.model.dim;
  const EK = data.model.ease_k;
  if (data.model.n_items !== n) throw new Error(`model has ${data.model.n_items} items, catalogue ${n}`);

  const statusEmb = tensor(data, "status_emb.weight", Float32Array);
  const scoreEmb = tensor(data, "score_emb.weight", Float32Array);
  const e1w = tensor(data, "entry_mlp.0.weight", Float32Array);
  const e1b = tensor(data, "entry_mlp.0.bias", Float32Array);
  const e2w = tensor(data, "entry_mlp.2.weight", Float32Array);
  const e2b = tensor(data, "entry_mlp.2.bias", Float32Array);
  const u1w = tensor(data, "user_mlp.0.weight", Float32Array);
  const u1b = tensor(data, "user_mlp.0.bias", Float32Array);
  const u2w = tensor(data, "user_mlp.2.weight", Float32Array);
  const u2b = tensor(data, "user_mlp.2.bias", Float32Array);
  const itemQ = tensor(data, "item_q", Int8Array);
  const itemScale = tensor(data, "item_scale", Float32Array);
  const easeIdx = tensor(data, "ease_idx", Uint16Array);
  const easeQ = tensor(data, "ease_q", Int8Array);
  const easeScale = tensor(data, "ease_scale", Float32Array);
  const statusIndex = { ...DEFAULT_STATUS_EMB, ...(data.model.status_to_emb ?? {}) } as Record<Status, number>;
  const nScores = scoreEmb.length / D;

  // Dequantise the item vectors once; keep their norms for cosine lookups.
  const items = new Float32Array(n * D);
  const norms = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const s = itemScale[i];
    let sq = 0;
    for (let d = 0; d < D; d++) {
      const v = itemQ[i * D + d] * s;
      items[i * D + d] = v;
      sq += v * v;
    }
    norms[i] = Math.sqrt(sq);
  }
  const dotItems = (a: number, b: number) => {
    let s = 0;
    const oa = a * D;
    const ob = b * D;
    for (let d = 0; d < D; d++) s += items[oa + d] * items[ob + d];
    return s;
  };
  const easeWeight = (j: number, k: number) => easeQ[j * EK + k] * easeScale[j];

  // ---- catalogue
  const genreNames = cat.genreNames;
  const shows: Show[] = cat.id.map((id, i) => ({
    i,
    id,
    title: cat.title[i],
    en: cat.en[i] ?? "",
    name: cat.en[i] || cat.title[i],
    year: cat.year[i],
    season: cat.season[i] ?? "",
    type: cat.type[i],
    eps: cat.eps[i],
    genres: (cat.genres[i] ?? []).map((g) => genreNames[g]),
    score: cat.score[i],
    members: cat.members[i],
    img: cat.img[i] ? IMG_BASE + cat.img[i] : "",
  }));
  const byId = new Map<number, number>(cat.id.map((id, i) => [id, i]));
  const searchFields = shows.map((s) =>
    [...new Set([s.name, s.en, s.title].map(normalise))].filter(Boolean).map((f) => ({ f, a: initials(f) })),
  );
  const byPopularity = shows.map((_, i) => i).sort((a, b) => shows[b].members - shows[a].members || a - b);

  function search(query: string, limit = 20): Show[] {
    const q = normalise(query);
    if (!q) return byPopularity.slice(0, limit).map((i) => shows[i]);
    const hits: { i: number; tier: number }[] = [];
    for (let i = 0; i < n; i++) {
      let tier = Infinity;
      for (const { f, a } of searchFields[i]) tier = Math.min(tier, matchTier(f, a, q));
      if (tier < Infinity) hits.push({ i, tier });
    }
    hits.sort((x, y) => x.tier - y.tier || shows[y.i].members - shows[x.i].members || x.i - y.i);
    return hits.slice(0, limit).map((h) => shows[h.i]);
  }

  // ---- entries
  /** Valid, de-duplicated entries (the last entry for a show wins). */
  function clean(entries: Entry[]): Entry[] {
    const seen = new Map<number, Entry>();
    for (const e of entries) {
      if (!Number.isInteger(e.i) || e.i < 0 || e.i >= n || !Object.prototype.hasOwnProperty.call(statusIndex, e.status)) continue;
      seen.delete(e.i);
      seen.set(e.i, e);
    }
    return [...seen.values()];
  }
  function listedMask(entries: Entry[]): Uint8Array {
    const m = new Uint8Array(n);
    for (const e of entries) m[e.i] = 1;
    return m;
  }

  // ---- two-tower user tower
  function userVector(raw: Entry[]): Float32Array | null {
    // Lists are newest first; like the trained model, read only the most recent entries.
    const entries = clean(raw).slice(0, MAX_HISTORY);
    if (!entries.length) return null;
    const pooled = new Float64Array(D);
    const x = new Float64Array(D);
    for (const e of entries) {
      const s = statusIndex[e.status];
      const sc = Math.min(Math.max(Math.round(e.score) || 0, 0), 10) + 1;
      const c = Math.min(sc, nScores - 1);
      for (let d = 0; d < D; d++) x[d] = items[e.i * D + d] + statusEmb[s * D + d] + scoreEmb[c * D + d];
      const h = residualMlp(x, e1w, e1b, e2w, e2b);
      for (let d = 0; d < D; d++) pooled[d] += h[d];
    }
    for (let d = 0; d < D; d++) pooled[d] /= entries.length;
    const u = residualMlp(pooled, u1w, u1b, u2w, u2b);
    let norm = 0;
    for (let d = 0; d < D; d++) norm += u[d] * u[d];
    norm = Math.sqrt(norm) || 1;
    const out = new Float32Array(D);
    for (let d = 0; d < D; d++) out[d] = u[d] / norm;
    return out;
  }

  function scoreTwoTower(entries: Entry[]): Float64Array | null {
    const u = userVector(entries);
    if (!u) return null;
    const scores = new Float64Array(n);
    for (let j = 0; j < n; j++) {
      let s = 0;
      const o = j * D;
      for (let d = 0; d < D; d++) s += u[d] * items[o + d];
      scores[j] = s;
    }
    return scores;
  }

  function scoreEase(entries: Entry[]): Float64Array {
    const scores = new Float64Array(n);
    const touched = new Uint8Array(n);
    let any = false;
    for (const e of entries) {
      if (!EASE_STATUSES.has(e.status)) continue;
      for (let k = 0; k < EK; k++) {
        const w = easeWeight(e.i, k);
        if (w === 0) continue;
        const j = easeIdx[e.i * EK + k];
        scores[j] += w;
        touched[j] = 1;
        any = true;
      }
    }
    // Shows no list entry points at have no evidence; if none has any, every score stays 0 and
    // the ranking falls back to catalogue (popularity) order.
    if (any) for (let j = 0; j < n; j++) if (!touched[j]) scores[j] = -Infinity;
    return scores;
  }

  function becauseTwoTower(entries: Entry[], j: number): number | null {
    const pool = entries.filter(isPositive);
    let best: number | null = null;
    let bestDot = -Infinity;
    for (const e of pool.length ? pool : entries) {
      const s = dotItems(e.i, j);
      if (s > bestDot) {
        bestDot = s;
        best = e.i;
      }
    }
    return best;
  }

  function becauseEase(entries: Entry[], j: number): number | null {
    let best: number | null = null;
    let bestW = 0;
    for (const e of entries) {
      if (!EASE_STATUSES.has(e.status)) continue;
      for (let k = 0; k < EK; k++) {
        if (easeIdx[e.i * EK + k] !== j) continue;
        const w = easeWeight(e.i, k);
        if (w > bestW) {
          bestW = w;
          best = e.i;
        }
        break;
      }
    }
    return best;
  }

  function recommend(raw: Entry[], model: ModelName, k = 20): Rec[] {
    const entries = clean(raw);
    if (!entries.length) return [];
    const scores = model === "ease" ? scoreEase(entries) : scoreTwoTower(entries);
    if (!scores) return [];
    const top = topK(scores, k, listedMask(entries));
    const because = model === "ease" ? becauseEase : becauseTwoTower;
    return top.map((i) => ({ i, score: scores[i], because: because(entries, i) }));
  }

  function similar(i: number, k = 12): Rec[] {
    if (!Number.isInteger(i) || i < 0 || i >= n) return [];
    const scores = new Float64Array(n);
    const ni = norms[i] || 1;
    for (let j = 0; j < n; j++) scores[j] = dotItems(i, j) / (ni * (norms[j] || 1));
    const skip = new Uint8Array(n);
    skip[i] = 1;
    return topK(scores, k, skip).map((j) => ({ i: j, score: scores[j], because: i }));
  }

  // ---- map, presets
  const map = new Float32Array(data.map.q.length);
  for (let t = 0; t < map.length; t++) map[t] = data.map.q[t] / 65535;

  const presets = Object.entries(data.presets).map(([name, list]) => ({
    name,
    entries: list
      .filter((p) => byId.has(p.id))
      .map((p): Entry => ({ i: byId.get(p.id)!, status: "completed", score: p.score })),
  }));

  return { shows, genreNames, byId, search, recommend, userVector, similar, map, presets, results: data.results };
}
