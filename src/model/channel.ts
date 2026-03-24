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
  /** uniform [a, b) */
  uniform(a = 0, b = 1): number { return a + (b - a) * this.next(); }
  /** Box-Muller normal */
  normal(mu = 0, sigma = 1): number {
    const u = 1 - this.next(), v = this.next();
    return mu + sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
}

// ── Node placement ────────────────────────────────────────────────────────────
/** Returns AP/UE positions in [0,1]² */
export function placeNodes(
  L: number, K: number, rng: SeededRNG
): { ues: UE[]; aps: AP[] } {
  const AP_COLORS = [
    '#58a6ff', '#3fb950', '#d29922', '#f85149',
    '#bc8cff', '#79c0ff', '#56d364', '#ffa657',
    '#ff7b72', '#d2a8ff', '#7ee787', '#ffa28b',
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

// ── Large-scale fading (3GPP-inspired path loss) ──────────────────────────────
/**
 * beta[l][k] = 10^( (PL_dB + shadowing) / 10 )
 * PL_dB = -30.5 - 36.7 * log10(d_3d / 1m)  (3GPP UMa simplified, d in m)
 * Area modelled as 200 m × 200 m square.
 */
export function computeBeta(
  ues: UE[], aps: AP[], rng: SeededRNG, areaSide = 200
): number[][] {
  const L = aps.length, K = ues.length;
  const beta: number[][] = Array.from({ length: L }, () => new Array(K).fill(0));
  for (let l = 0; l < L; l++) {
    for (let k = 0; k < K; k++) {
      const dx = (aps[l].pos.x - ues[k].pos.x) * areaSide;
      const dy = (aps[l].pos.y - ues[k].pos.y) * areaSide;
      const d3d = Math.max(Math.sqrt(dx * dx + dy * dy), 1);
      const pl_dB = -30.5 - 36.7 * Math.log10(d3d);
      const shadow_dB = rng.normal(0, 4);
      beta[l][k] = Math.pow(10, (pl_dB + shadow_dB) / 10);
    }
  }
  return beta;
}

// ── SINR & SE (MRC, single-antenna APs) ──────────────────────────────────────
const P_UE   = 0.1;   // W transmit power per UE
const NOISE  = 1e-10; // noise power (−100 dBW)

/** MRC-combining SINR for UE k given its serving AP set */
export function sinrK(
  k: number,
  servedByK: number[],   // AP ids serving UE k
  allAssignment: Map<number, Set<number>>,
  beta: number[][]
): number {
  if (servedByK.length === 0) return 0;
  const signal = servedByK.reduce((s, l) => s + beta[l][k], 0);
  let interference = NOISE;
  for (const [kp, aps] of allAssignment) {
    if (kp === k) continue;
    for (const l of aps) {
      if (servedByK.includes(l)) {
        interference += P_UE * beta[l][kp];
      }
    }
  }
  return (P_UE * signal * signal) / (P_UE * signal + interference);
}

/** Spectral efficiency of UE k [bit/s/Hz] */
export function seK(sinr: number): number {
  return Math.log2(1 + sinr);
}

/** Network sum-SE from an assignment map */
export function networkSumSE(
  assignment: Map<number, Set<number>>,
  beta: number[][]
): number {
  let sum = 0;
  for (const [k, aps] of assignment) {
    const sinr = sinrK(k, [...aps], assignment, beta);
    sum += seK(sinr);
  }
  return sum;
}

/** Per-UE SE array */
export function perUESEArr(
  assignment: Map<number, Set<number>>,
  beta: number[][],
  K: number
): number[] {
  return Array.from({ length: K }, (_, k) => {
    const aps = assignment.get(k) ?? new Set<number>();
    const sinr = sinrK(k, [...aps], assignment, beta);
    return seK(sinr);
  });
}

/** Clone an assignment map (deep copy) */
export function cloneAssignment(
  m: Map<number, Set<number>>
): Map<number, Set<number>> {
  const out = new Map<number, Set<number>>();
  for (const [k, s] of m) out.set(k, new Set(s));
  return out;
}
