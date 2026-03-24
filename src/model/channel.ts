import type { Vec2, UE, AP } from '../types.js';

// ── Seeded PRNG (mulberry32) ─────────────────────────────────────────────────
export class SeededRNG {
  private s: number;
  constructor(seed: number) { this.s = seed >>> 0; }
  next(): number {
    this.s |= 0; this.s = this.s + 0x6d2b79f5 | 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = t + Math.imul(t ^ (t >>> 7), 61 | t) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  uniform(a = 0, b = 1): number { return a + (b - a) * this.next(); }
  normal(mu = 0, sigma = 1): number {
    const u = 1 - this.next(), v = this.next();
    return mu + sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
}

// ── Node placement ────────────────────────────────────────────────────────────
export function placeNodes(L: number, K: number, rng: SeededRNG): { ues: UE[]; aps: AP[] } {
  const AP_COLORS = [
    '#58a6ff','#3fb950','#d29922','#f85149',
    '#bc8cff','#79c0ff','#56d364','#ffa657',
    '#ff7b72','#d2a8ff','#7ee787','#ffa28b',
    '#39d353','#f0883e','#a371f7','#76e3ea',
    '#ff9a8b','#a8ff78','#ffb347','#b19cd9',
  ];
  const ues: UE[] = Array.from({ length: K }, (_, id) => ({
    id, pos: { x: rng.uniform(0.05, 0.95), y: rng.uniform(0.05, 0.95) },
  }));
  const aps: AP[] = Array.from({ length: L }, (_, id) => ({
    id,
    pos: { x: rng.uniform(0.05, 0.95), y: rng.uniform(0.05, 0.95) },
    color: AP_COLORS[id % AP_COLORS.length],
  }));
  return { ues, aps };
}

// ── Large-scale fading (3GPP path loss, Eq. 30 of TWC 2025) ──────────────────
// β_mk [dB] = −30.5 − 36.7 log10(d_mk) + σ_sh * Z_mk
// Area: 200 m × 200 m
export function computeBeta(ues: UE[], aps: AP[], rng: SeededRNG, areaSide = 200): number[][] {
  const L = aps.length, K = ues.length;
  const beta: number[][] = Array.from({ length: L }, () => new Array(K).fill(0));
  for (let l = 0; l < L; l++) {
    for (let k = 0; k < K; k++) {
      const dx = (aps[l].pos.x - ues[k].pos.x) * areaSide;
      const dy = (aps[l].pos.y - ues[k].pos.y) * areaSide;
      const d = Math.max(Math.sqrt(dx * dx + dy * dy), 1);
      const pl_dB = -30.5 - 36.7 * Math.log10(d);
      const shadow_dB = rng.normal(0, 4);
      beta[l][k] = Math.pow(10, (pl_dB + shadow_dB) / 10);
    }
  }
  return beta;
}

// ── Friendship network (Eq. 25–26, TWC 2025) ─────────────────────────────────
/**
 * Candidate set C_k = top L/2 APs by β for UE k.
 * N_k = { k' ≠ k : |C_k ∩ C_k'| / (L/2) ≥ threshold }
 * c[k][k'] = |C_k ∩ C_k'| / (L/2)  if k' ∈ N_k, else 0
 */
export function computeFriendship(
  beta: number[][], L: number, K: number, threshold = 0.2
): { c: number[][]; neighbors: number[][] } {
  const halfL = Math.max(1, Math.floor(L / 2));

  // Candidate set for each UE: top halfL AP indices by beta
  const candidates: Set<number>[] = Array.from({ length: K }, (_, k) => {
    const ranked = Array.from({ length: L }, (_, l) => l)
      .sort((a, b) => beta[b][k] - beta[a][k])
      .slice(0, halfL);
    return new Set(ranked);
  });

  const c: number[][] = Array.from({ length: K }, () => new Array(K).fill(0));
  const neighbors: number[][] = Array.from({ length: K }, () => []);

  for (let k = 0; k < K; k++) {
    c[k][k] = 1; // self-weight always 1
    for (let kp = 0; kp < K; kp++) {
      if (kp === k) continue;
      // intersection size
      let shared = 0;
      for (const l of candidates[k]) { if (candidates[kp].has(l)) shared++; }
      const w = shared / halfL;
      if (w >= threshold) {
        c[k][kp] = w;
        neighbors[k].push(kp);
      }
    }
  }
  return { c, neighbors };
}

// ── SINR & SE (MRC, single-antenna APs) ──────────────────────────────────────
export const P_UE  = 0.1;    // W transmit power per UE
export const NOISE = 1e-10;  // noise power (−100 dBW)

export function sinrK(
  k: number,
  servedByK: number[],
  allAssignment: Map<number, Set<number>>,
  beta: number[][]
): number {
  if (servedByK.length === 0) return 0;
  const signal = servedByK.reduce((s, l) => s + beta[l][k], 0);
  let interference = NOISE;
  for (const [kp, aps] of allAssignment) {
    if (kp === k) continue;
    for (const l of aps) {
      if (servedByK.includes(l)) interference += P_UE * beta[l][kp];
    }
  }
  return (P_UE * signal * signal) / (P_UE * signal + interference);
}

export function seK(sinr: number): number { return Math.log2(1 + sinr); }

export function networkSumSE(assignment: Map<number, Set<number>>, beta: number[][]): number {
  let sum = 0;
  for (const [k, aps] of assignment) sum += seK(sinrK(k, [...aps], assignment, beta));
  return sum;
}

export function perUESEArr(assignment: Map<number, Set<number>>, beta: number[][], K: number): number[] {
  return Array.from({ length: K }, (_, k) => {
    const aps = assignment.get(k) ?? new Set<number>();
    return seK(sinrK(k, [...aps], assignment, beta));
  });
}

// ── Energy Efficiency (Eq. 9–12, TWC 2025, Table I) ──────────────────────────
// Single-antenna APs; simplified power model
const B_HZ    = 20e6;   // bandwidth 20 MHz
const RHO_M   = 0.4;    // PA efficiency
const P_TC    = 0.2;    // W per antenna (internal circuit power)
const P_0     = 0.825;  // W per AP (traffic-independent backhaul)
const P_BT    = 0.25e-9;// W/(bit/s) traffic-dependent backhaul

export function computeEE(
  assignment: Map<number, Set<number>>,
  beta: number[][],
  K: number,
  L: number
): number {
  const seArr = perUESEArr(assignment, beta, K);
  const sumSE = seArr.reduce((a, b) => a + b, 0);

  // Reverse map: AP l → UEs it serves
  const apServes: Set<number>[] = Array.from({ length: L }, () => new Set<number>());
  for (const [k, aps] of assignment) for (const l of aps) apServes[l].add(k);

  let pTotal = 0;
  for (let l = 0; l < L; l++) {
    const kSet = apServes[l];
    const pm = (1 / RHO_M) * kSet.size * P_UE + P_TC;         // Eq. 10
    const apSE = [...kSet].reduce((s, k) => s + seArr[k], 0);
    const pbh = P_0 + B_HZ * apSE * P_BT;                     // Eq. 11
    pTotal += pm + pbh;
  }
  if (pTotal === 0) return 0;
  return (B_HZ * sumSE) / pTotal / 1e6; // Mbit/Joule
}

/** Perceived utility for UE k (Eq. 14–17, TWC 2025) */
export function perceivedUtility(
  k: number,
  seArr: number[],
  c: number[][],
  neighbors: number[],
  mode: 'SELFISH' | 'PARTIAL' | 'ALTRUISTIC',
  K: number
): number {
  if (mode === 'SELFISH')    return seArr[k];
  if (mode === 'ALTRUISTIC') return seArr.reduce((a, b) => a + b, 0);
  // PARTIAL: SE_k + Σ_{k'∈N_k} c_kk' · SE_k'
  return seArr[k] + neighbors.reduce((s, kp) => s + c[k][kp] * seArr[kp], 0);
}

export function cloneAssignment(m: Map<number, Set<number>>): Map<number, Set<number>> {
  const out = new Map<number, Set<number>>();
  for (const [k, s] of m) out.set(k, new Set(s));
  return out;
}
