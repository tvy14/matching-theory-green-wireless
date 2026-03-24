import { Phase, SocialMode } from '../types.js';
import type { MatchingState, DAState } from '../types.js';
import {
  networkSumSE, perUESEArr, cloneAssignment, computeEE,
  perceivedUtility,
} from './channel.js';

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
function emptyAssignment(K: number): Map<number, Set<number>> {
  const m = new Map<number, Set<number>>();
  for (let k = 0; k < K; k++) m.set(k, new Set());
  return m;
}

function uePrefList(k: number, L: number, beta: number[][]): number[] {
  return Array.from({ length: L }, (_, l) => l).sort((a, b) => beta[b][k] - beta[a][k]);
}

// ─────────────────────────────────────────────────────────────────────────────
// Greedy (one-shot)
// ─────────────────────────────────────────────────────────────────────────────
export function greedyMatching(
  K: number, L: number, beta: number[][], q_u: number
): MatchingState {
  const assignment = emptyAssignment(K);
  const log: string[] = ['[GREEDY] Assign each UE its top-q_u APs by β'];

  for (let k = 0; k < K; k++) {
    const ranked = uePrefList(k, L, beta);
    let assigned = 0;
    for (const l of ranked) {
      if (assigned >= q_u) break;
      assignment.get(k)!.add(l);
      assigned++;
    }
    log.push(`  UE${k} → APs [${[...assignment.get(k)!].join(',')}]`);
  }

  const sumSE = networkSumSE(assignment, beta);
  const perUE = perUESEArr(assignment, beta, K);
  const ee    = computeEE(assignment, beta, K, L);
  log.push(`[GREEDY] Sum-SE = ${sumSE.toFixed(3)} b/s/Hz  EE = ${ee.toFixed(2)} Mb/J`);
  return { assignment, sumSE, perUESE: perUE, ee, log, phase: Phase.Greedy, step: 0 };
}

// ─────────────────────────────────────────────────────────────────────────────
// Deferred Acceptance (Algorithm 1, TWC 2025)
// ─────────────────────────────────────────────────────────────────────────────
export function initDA(K: number, L: number, beta: number[][]): MatchingState {
  const assignment = emptyAssignment(K);
  const proposals  = new Map<number, number>(Array.from({ length: K }, (_, k) => [k, 0]));
  const tentative  = new Map<number, number[]>(Array.from({ length: L }, (_, l) => [l, []]));
  const queue = Array.from({ length: K }, (_, k) => k);
  return {
    assignment, sumSE: 0, perUESE: new Array(K).fill(0), ee: 0,
    log: ['[DA] Deferred Acceptance — UE-proposing, many-to-many (Alg. 1, TWC 2025)'],
    phase: Phase.DA, step: 0,
    da: { proposals, tentative, queue, round: 0 },
  };
}

export function stepDA(
  state: MatchingState,
  K: number, L: number,
  beta: number[][],
  q_u: number, q_a: number
): { state: MatchingState; done: boolean } {
  const da = state.da!;
  if (da.queue.length === 0) return { state, done: true };

  const log = [...state.log];
  const newQueue: number[] = [];
  da.round++;
  log.push(`--- Round ${da.round} ---`);

  for (const k of da.queue) {
    const prefList = uePrefList(k, L, beta);
    const nextIdx = da.proposals.get(k) ?? 0;
    if (nextIdx >= prefList.length) continue;

    const l = prefList[nextIdx];
    da.proposals.set(k, nextIdx + 1);
    const tent = da.tentative.get(l)!;
    tent.push(k);
    log.push(`  UE${k} → AP${l} (β=${beta[l][k].toExponential(2)})`);

    if (tent.length > q_a) {
      tent.sort((a, b) => beta[l][b] - beta[l][a]);
      const rejected = tent.splice(q_a);
      for (const kr of rejected) { log.push(`  AP${l} rejects UE${kr}`); newQueue.push(kr); }
    }
  }

  const assignment = emptyAssignment(K);
  for (const [l, ues] of da.tentative) for (const k of ues) assignment.get(k)!.add(l);

  for (let k = 0; k < K; k++) {
    const aps = [...assignment.get(k)!];
    if (aps.length > q_u) {
      aps.sort((a, b) => beta[b][k] - beta[a][k]);
      const keep = new Set(aps.slice(0, q_u));
      const drop = aps.filter(l => !keep.has(l));
      assignment.set(k, keep);
      for (const l of drop) {
        const tent = da.tentative.get(l)!;
        const idx = tent.indexOf(k);
        if (idx !== -1) { tent.splice(idx, 1); newQueue.push(k); }
      }
    }
  }

  da.queue = [...new Set(newQueue)].filter(k => (da.proposals.get(k) ?? 0) < L);
  const done = da.queue.length === 0;
  if (done) log.push('[DA] Stable matching reached');

  const sumSE = networkSumSE(assignment, beta);
  const perUE = perUESEArr(assignment, beta, K);
  const ee    = computeEE(assignment, beta, K, L);
  return { state: { ...state, assignment, sumSE, perUESE: perUE, ee, log, step: state.step + 1, da }, done };
}

// ─────────────────────────────────────────────────────────────────────────────
// Socially-Aware Swap Matching (Algorithm 2, TWC 2025)
// ─────────────────────────────────────────────────────────────────────────────
export function initSwap(daState: MatchingState, K: number, beta: number[][], L: number): MatchingState {
  const assignment = cloneAssignment(daState.assignment);
  const sumSE = networkSumSE(assignment, beta);
  const perUE = perUESEArr(assignment, beta, K);
  const ee    = computeEE(assignment, beta, K, L);
  return {
    assignment, sumSE, perUESE: perUE, ee,
    log: ['[SWAP] Modified Socially-Aware Swap (Alg. 2, TWC 2025)', `[SWAP] Init Sum-SE = ${sumSE.toFixed(3)}`],
    phase: Phase.Swap, step: 0,
  };
}

/**
 * One swap iteration implementing Algorithm 2 (TWC 2025):
 *  - Phase 1: UE-AP swaps including UE-∅ (un-matching)
 *  - Phase 2: UE-UE swaps restricted to N_k1 (neighbor set)
 * Swap approved if perceived utility satisfies Definition 4.
 */
export function stepSwap(
  state: MatchingState,
  K: number, L: number,
  beta: number[][],
  q_u: number,
  socialMode: SocialMode,
  c: number[][],
  neighbors: number[][]
): { state: MatchingState; done: boolean } {
  const log = [...state.log];
  const assignment = cloneAssignment(state.assignment);
  const mode = socialMode as string as 'SELFISH' | 'PARTIAL' | 'ALTRUISTIC';

  const baseSeArr = perUESEArr(assignment, beta, K);

  let bestDelta = 0;
  let bestAssignment: Map<number, Set<number>> | null = null;
  let bestLog = '';

  // Helper: check if swap is approved under Definition 4 (TWC 2025)
  const swapApproved = (
    trial: Map<number, Set<number>>,
    involved: number[]  // UE indices involved
  ): { approved: boolean; deltaU: number } => {
    const trialSE = perUESEArr(trial, beta, K);
    let allWeak = true, someStrict = false;
    let deltaU = 0;
    for (const k of involved) {
      const uBefore = perceivedUtility(k, baseSeArr, c, neighbors[k], mode, K);
      const uAfter  = perceivedUtility(k, trialSE,  c, neighbors[k], mode, K);
      if (uAfter < uBefore - 1e-9) { allWeak = false; break; }
      if (uAfter > uBefore + 1e-9)   someStrict = true;
      deltaU += uAfter - uBefore;
    }
    return { approved: allWeak && someStrict, deltaU };
  };

  // ── Phase 2: UE-UE swaps (search k2 ∈ N_k1 for partial; all for others) ──
  for (let k1 = 0; k1 < K; k1++) {
    const aps1 = [...assignment.get(k1)!];

    // Determine search set for k2
    const searchSet: number[] = mode === 'PARTIAL'
      ? neighbors[k1]
      : Array.from({ length: K }, (_, i) => i).filter(i => i !== k1);

    for (const k2 of searchSet) {
      if (k2 === k1) continue;
      const aps2 = [...assignment.get(k2)!];

      for (const l1 of aps1) {
        for (const l2 of aps2) {
          if (l1 === l2) continue;
          if (assignment.get(k2)!.has(l1) || assignment.get(k1)!.has(l2)) continue;

          // Standard UE-UE swap: k1 gets l2, k2 gets l1
          const trial = cloneAssignment(assignment);
          trial.get(k1)!.delete(l1); trial.get(k1)!.add(l2);
          trial.get(k2)!.delete(l2); trial.get(k2)!.add(l1);

          const { approved, deltaU } = swapApproved(trial, [k1, k2]);
          if (approved && deltaU > bestDelta) {
            bestDelta = deltaU;
            bestAssignment = trial;
            bestLog = `  UE-UE swap UE${k1}:AP${l1}↔UE${k2}:AP${l2}  ΔU=+${deltaU.toFixed(3)}`;
          }
        }

        // ── UE-∅ swap: k1 gives up l1, k2 (with vacancy) gains l1 ──────────
        if (aps1.length > 1 && (assignment.get(k2)?.size ?? 0) < q_u) {
          if (!assignment.get(k2)!.has(l1)) {
            const trial = cloneAssignment(assignment);
            trial.get(k1)!.delete(l1);
            trial.get(k2)!.add(l1);

            const { approved, deltaU } = swapApproved(trial, [k1, k2]);
            if (approved && deltaU > bestDelta) {
              bestDelta = deltaU;
              bestAssignment = trial;
              bestLog = `  UE-∅ swap UE${k1} gives AP${l1} to UE${k2}  ΔU=+${deltaU.toFixed(3)}`;
            }
          }
        }
      }
    }
  }

  if (bestAssignment === null) {
    log.push('[SWAP] Socially-aware stable — no improving swap found');
    log.push(`[SWAP] Final Sum-SE = ${state.sumSE.toFixed(3)} b/s/Hz`);
    log.push(`[SWAP] Final EE = ${state.ee.toFixed(2)} Mbit/Joule`);
    return { state: { ...state, log }, done: true };
  }

  log.push(bestLog);
  const sumSE = networkSumSE(bestAssignment, beta);
  const perUE = perUESEArr(bestAssignment, beta, K);
  const ee    = computeEE(bestAssignment, beta, K, L);

  return {
    state: { ...state, assignment: bestAssignment, sumSE, perUESE: perUE, ee, log, step: state.step + 1 },
    done: false,
  };
}
