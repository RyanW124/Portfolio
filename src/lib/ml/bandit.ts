/**
 * A toy contextual bandit for the browser: K arms whose mean rewards are smooth,
 * nonlinear functions of a 2-D context, and three learners that face the same
 * context and noise stream (common random numbers).
 *
 * - Greedy: a small tanh MLP on [x, onehot(k)], trained online, no bonus.
 * - LinUCB: disjoint ridge regression per arm on [x, 1] with an ellipsoid bonus.
 * - NeuralUCB: the same MLP plus the exact design matrix of its gradient features,
 *   Z = λI + Σ g gᵀ / m, kept as Z⁻¹ by Sherman–Morrison (no diagonal shortcut).
 *
 * Everything is deterministic for a given seed. fp64 throughout.
 */

export const K = 4;
/** Input to the network: two context coordinates plus a one-hot arm code. */
const D = 2 + K;
/** Hidden width of the tiny network; also the m in NeuralUCB's 1/m normalisation. */
export const HIDDEN = 16;
/** Number of network parameters. */
export const P = HIDDEN * D + HIDDEN + HIDDEN + 1;

export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gauss(rand: Rng): number {
  const u = Math.max(rand(), 1e-12), v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

/**
 * True mean reward of each arm at context (x1, x2), written into `out`.
 * Arm 0 peaks in a disc at the centre, arms 1 and 2 split the corners in an XOR
 * pattern, arm 3 owns a strip along the top. No per-arm linear model can draw
 * these regions, so LinUCB is misspecified by design.
 */
export function trueMeans(x1: number, x2: number, out: Float64Array): Float64Array {
  const r2 = x1 * x1 + x2 * x2;
  const xor = Math.tanh(4 * x1 * x2);
  out[0] = 0.35 + 0.6 * Math.exp(-r2 / 0.3);
  out[1] = 0.5 + 0.3 * xor;
  out[2] = 0.5 - 0.3 * xor;
  out[3] = 0.2 + 0.72 * sigmoid(10 * (x2 - 0.62));
  return out;
}

export function argmax(v: ArrayLike<number>): number {
  let best = 0;
  for (let i = 1; i < v.length; i++) if (v[i] > v[best]) best = i;
  return best;
}

/** Pre-drawn contexts and per-arm noise for every round, shared by all learners. */
export type Stream = { T: number; ctx: Float64Array; noise: Float64Array };

export function makeStream(seed: number, T: number): Stream {
  const rand = mulberry32(seed * 9973 + 1);
  const ctx = new Float64Array(2 * T);
  const noise = new Float64Array(K * T);
  for (let t = 0; t < T; t++) {
    ctx[2 * t] = rand() * 2 - 1;
    ctx[2 * t + 1] = rand() * 2 - 1;
  }
  for (let i = 0; i < K * T; i++) noise[i] = gauss(rand);
  return { T, ctx, noise };
}

/** A learner's view of one arm at one context: predicted mean and confidence width. */
export type Estimate = { mean: number; width: number };

export interface Learner {
  /** Index of the arm to play; `c` scales the exploration bonus (0 = greedy). */
  choose(x1: number, x2: number, c: number): number;
  observe(x1: number, x2: number, k: number, r: number): void;
  /** Predicted mean reward only (cheap). */
  predict(x1: number, x2: number, k: number): number;
  /** Predicted mean and confidence width (width is 0 for a learner without uncertainty). */
  estimate(x1: number, x2: number, k: number): Estimate;
}

// ---------------------------------------------------------------- LinUCB

/** Disjoint LinUCB on z = [x1, x2, 1]; A⁻¹ per arm by Sherman–Morrison. */
export class LinUCB implements Learner {
  static readonly alpha = 0.5;
  Ainv: Float64Array[] = [];
  b: Float64Array[] = [];
  private z = new Float64Array(3);
  private Az = new Float64Array(3);

  constructor(lambda = 1) {
    for (let k = 0; k < K; k++) {
      const A = new Float64Array(9);
      A[0] = A[4] = A[8] = 1 / lambda;
      this.Ainv.push(A);
      this.b.push(new Float64Array(3));
    }
  }

  estimate(x1: number, x2: number, k: number): Estimate {
    const z = this.z, Az = this.Az, A = this.Ainv[k], b = this.b[k];
    z[0] = x1; z[1] = x2; z[2] = 1;
    let mean = 0, q = 0;
    for (let i = 0; i < 3; i++) {
      let s = 0, th = 0;
      for (let j = 0; j < 3; j++) { s += A[i * 3 + j] * z[j]; th += A[i * 3 + j] * b[j]; }
      Az[i] = s;
      mean += th * z[i];
      q += z[i] * s;
    }
    return { mean, width: Math.sqrt(Math.max(q, 0)) };
  }

  predict(x1: number, x2: number, k: number): number {
    return this.estimate(x1, x2, k).mean;
  }

  choose(x1: number, x2: number, c: number): number {
    let best = 0, bestU = -Infinity;
    for (let k = 0; k < K; k++) {
      const e = this.estimate(x1, x2, k);
      const u = e.mean + c * LinUCB.alpha * e.width;
      if (u > bestU) { bestU = u; best = k; }
    }
    return best;
  }

  observe(x1: number, x2: number, k: number, r: number): void {
    const A = this.Ainv[k], z = this.z, Az = this.Az;
    z[0] = x1; z[1] = x2; z[2] = 1;
    let q = 0;
    for (let i = 0; i < 3; i++) {
      let s = 0;
      for (let j = 0; j < 3; j++) s += A[i * 3 + j] * z[j];
      Az[i] = s;
      q += z[i] * s;
    }
    const d = 1 + q;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) A[i * 3 + j] -= (Az[i] * Az[j]) / d;
    for (let i = 0; i < 3; i++) this.b[k][i] += r * z[i];
  }
}

// ---------------------------------------------------------------- tiny network

/** Parameter layout in one flat vector: W1 (HIDDEN×D), b1, w2, b2. */
const OFF_B1 = HIDDEN * D, OFF_W2 = OFF_B1 + HIDDEN, OFF_B2 = OFF_W2 + HIDDEN;

export function initParams(seed: number): Float64Array {
  const rand = mulberry32(seed * 7919 + 3);
  const th = new Float64Array(P);
  for (let i = 0; i < HIDDEN * D; i++) th[i] = gauss(rand) * 1.4;
  for (let j = 0; j < HIDDEN; j++) th[OFF_B1 + j] = gauss(rand) * 0.5;
  for (let j = 0; j < HIDDEN; j++) th[OFF_W2 + j] = gauss(rand) / Math.sqrt(HIDDEN);
  th[OFF_B2] = 0.5;
  return th;
}

/**
 * Network output f(x, k; θ). If `g` is given, also writes ∇_θ f into it.
 * `h` is scratch space of length HIDDEN.
 */
export function netForward(th: Float64Array, x1: number, x2: number, k: number, h: Float64Array, g?: Float64Array): number {
  let f = th[OFF_B2];
  for (let j = 0; j < HIDDEN; j++) {
    const row = j * D;
    // Input is [x1, x2, e_k]: only three weights per hidden unit are touched.
    const s = th[OFF_B1 + j] + th[row] * x1 + th[row + 1] * x2 + th[row + 2 + k];
    const a = Math.tanh(s);
    h[j] = a;
    f += th[OFF_W2 + j] * a;
  }
  if (g) {
    g.fill(0);
    for (let j = 0; j < HIDDEN; j++) {
      const row = j * D;
      const da = th[OFF_W2 + j] * (1 - h[j] * h[j]);
      g[row] = da * x1;
      g[row + 1] = da * x2;
      g[row + 2 + k] = da;
      g[OFF_B1 + j] = da;
      g[OFF_W2 + j] = h[j];
    }
    g[OFF_B2] = 1;
  }
  return f;
}

/** Online regression of rewards with a few SGD steps on a replay buffer each round. */
class OnlineNet {
  static readonly cap = 2000;
  th: Float64Array;
  private bx1 = new Float64Array(OnlineNet.cap);
  private bx2 = new Float64Array(OnlineNet.cap);
  private bk = new Int8Array(OnlineNet.cap);
  private br = new Float64Array(OnlineNet.cap);
  n = 0;
  protected h = new Float64Array(HIDDEN);
  private gs = new Float64Array(P);
  private grad = new Float64Array(P);
  private rand: Rng;
  /** SGD steps per round, minibatch size, learning rate and weight decay. */
  steps = 4;
  batch = 16;
  lr = 0.15;
  wd = 1e-4;

  constructor(seed: number) {
    // Same seed for every network learner: they start from identical weights.
    this.th = initParams(seed);
    this.rand = mulberry32(seed * 104729 + 11);
  }

  predict(x1: number, x2: number, k: number): number {
    return netForward(this.th, x1, x2, k, this.h);
  }

  train(x1: number, x2: number, k: number, r: number): void {
    const i = this.n % OnlineNet.cap;
    this.bx1[i] = x1; this.bx2[i] = x2; this.bk[i] = k; this.br[i] = r;
    this.n++;
    const size = Math.min(this.n, OnlineNet.cap);
    const B = Math.min(this.batch, size);
    for (let s = 0; s < this.steps; s++) {
      this.grad.fill(0);
      for (let b = 0; b < B; b++) {
        // The newest observation is always in the batch; the rest are replayed.
        const j = b === 0 ? i : Math.floor(this.rand() * size);
        const f = netForward(this.th, this.bx1[j], this.bx2[j], this.bk[j], this.h, this.gs);
        const e = f - this.br[j];
        for (let p = 0; p < P; p++) this.grad[p] += e * this.gs[p];
      }
      for (let p = 0; p < P; p++) this.th[p] -= this.lr * (this.grad[p] / B + this.wd * this.th[p]);
    }
  }
}

/** Greedy: play the arm with the highest predicted reward. */
export class GreedyNet extends OnlineNet implements Learner {
  estimate(x1: number, x2: number, k: number): Estimate {
    return { mean: this.predict(x1, x2, k), width: 0 };
  }
  choose(x1: number, x2: number): number {
    let best = 0, bestF = -Infinity;
    for (let k = 0; k < K; k++) {
      const f = this.predict(x1, x2, k);
      if (f > bestF) { bestF = f; best = k; }
    }
    return best;
  }
  observe(x1: number, x2: number, k: number, r: number): void {
    this.train(x1, x2, k, r);
  }
}

/** Sherman–Morrison: M ← M − (M v)(M v)ᵀ / (1 + vᵀ M v), for symmetric M (n×n). */
export function shermanMorrison(M: Float64Array, v: Float64Array, Mv: Float64Array, n: number): void {
  quadForm(M, v, Mv, n);
  let q = 0;
  for (let i = 0; i < n; i++) q += v[i] * Mv[i];
  const d = 1 + q;
  for (let i = 0; i < n; i++) {
    const a = Mv[i] / d, row = i * n;
    for (let j = 0; j < n; j++) M[row + j] -= a * Mv[j];
  }
}

/** Writes M v into `out` and returns vᵀ M v. */
export function quadForm(M: Float64Array, v: Float64Array, out: Float64Array, n: number): number {
  let q = 0;
  for (let i = 0; i < n; i++) {
    let s = 0;
    const row = i * n;
    for (let j = 0; j < n; j++) s += M[row + j] * v[j];
    out[i] = s;
    q += v[i] * s;
  }
  return q;
}

/**
 * NeuralUCB with the exact design matrix: score f + c·ν·sqrt(gᵀ Z⁻¹ g / m), where
 * g = ∇_θ f at the current weights and Z = λI + Σ g gᵀ / m over played arms.
 */
export class NeuralUCB extends OnlineNet implements Learner {
  static readonly nu = 2;
  Zinv: Float64Array;
  private g = new Float64Array(P);
  private gPlayed = new Float64Array(P);
  private v = new Float64Array(P);
  private Mv = new Float64Array(P);

  constructor(seed: number, lambda = 1) {
    super(seed);
    this.Zinv = new Float64Array(P * P);
    for (let i = 0; i < P; i++) this.Zinv[i * P + i] = 1 / lambda;
  }

  estimate(x1: number, x2: number, k: number): Estimate {
    const mean = netForward(this.th, x1, x2, k, this.h, this.g);
    const q = quadForm(this.Zinv, this.g, this.Mv, P);
    return { mean, width: Math.sqrt(Math.max(q, 0) / HIDDEN) };
  }

  choose(x1: number, x2: number, c: number): number {
    let best = 0, bestU = -Infinity;
    for (let k = 0; k < K; k++) {
      const e = this.estimate(x1, x2, k);
      const u = e.mean + c * NeuralUCB.nu * e.width;
      if (u > bestU) { bestU = u; best = k; this.gPlayed.set(this.g); }
    }
    return best;
  }

  observe(x1: number, x2: number, k: number, r: number): void {
    // Rank-one update with the gradient of the arm that was played, scaled by 1/sqrt(m).
    const s = 1 / Math.sqrt(HIDDEN);
    for (let p = 0; p < P; p++) this.v[p] = this.gPlayed[p] * s;
    shermanMorrison(this.Zinv, this.v, this.Mv, P);
    this.train(x1, x2, k, r);
  }
}

// ---------------------------------------------------------------- simulation

export const LEARNERS = ["greedy", "linucb", "neuralucb"] as const;
export type LearnerId = (typeof LEARNERS)[number];

export type Sim = {
  seed: number;
  stream: Stream;
  t: number;
  learners: Record<LearnerId, Learner>;
  /** Cumulative pseudo-regret after each round, per learner (index 0 = before round 1). */
  regret: Record<LearnerId, Float64Array>;
  /** Arm played in each round, per learner; and whether it was the best arm. */
  played: Record<LearnerId, Int8Array>;
  correct: Record<LearnerId, Uint8Array>;
};

export function makeSim(seed: number, T: number): Sim {
  const rec = <A>(f: () => A) => ({ greedy: f(), linucb: f(), neuralucb: f() });
  return {
    seed,
    stream: makeStream(seed, T),
    t: 0,
    learners: { greedy: new GreedyNet(seed), linucb: new LinUCB(), neuralucb: new NeuralUCB(seed) },
    regret: rec(() => new Float64Array(T + 1)),
    played: rec(() => new Int8Array(T)),
    correct: rec(() => new Uint8Array(T)),
  };
}

const meansScratch = new Float64Array(K);

/** Plays one round for every learner on the same context and noise. Returns false when done. */
export function stepSim(sim: Sim, c: number, sigma: number): boolean {
  const { stream, t } = sim;
  if (t >= stream.T) return false;
  const x1 = stream.ctx[2 * t], x2 = stream.ctx[2 * t + 1];
  const mu = trueMeans(x1, x2, meansScratch);
  const best = mu[argmax(mu)];
  for (const id of LEARNERS) {
    const L = sim.learners[id];
    const a = L.choose(x1, x2, id === "greedy" ? 0 : c);
    const r = mu[a] + sigma * stream.noise[t * K + a];
    L.observe(x1, x2, a, r);
    const gap = best - mu[a];
    sim.regret[id][t + 1] = sim.regret[id][t] + gap;
    sim.played[id][t] = a;
    sim.correct[id][t] = gap < 1e-9 ? 1 : 0;
  }
  sim.t = t + 1;
  return true;
}
