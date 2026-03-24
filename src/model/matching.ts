import { Phase } from '../types.js';
import type { MatchingState, DAState } from '../types.js';
import { networkSumSE, perUESEArr, cloneAssignment } from './channel.js';

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function emptyAssignment(K: number): Map<number, Set<number>> {
  const m = new Map<number, Set<number>>();
  for (let k = 0; k < K; k++) m.set(k, new Set());
  return m;
}

// ─────────────────────────────────────────────────────────────────────────────
// Greedy matching (one-shot, no stepping)
// ─────────────────────────────────────────────────────────────────────────────
export function greedyMatching(
  K: number, L: number,
  beta: number[][],
  q_u: number
): MatchingState {
  const assignment = emptyAssignment(K);
  const apLoad = new Array(L).fill(0);
  const log: string[] = ['[GREEDY] Assign each UE its top-q_u APs by β'];

  for (let k = 0; k < K; k++) {
    const ranked = Array.from({ length: L }, (_, l) => l)
      .sort((a, b) => beta[b][k] - beta[a][k]);
    let assigned = 0;
    for (const l of ranked) {
      if (assigned >= q_u) break;
      assignment.get(k)!.add(l);
      apLoad[l]++;
      assigned++;
    }
    log.push(`  UE${k} → APs [${[...assignment.get(k)!].join(',')}]`);
  }

  const sumSE = networkSumSE(assignment, beta);
  const perUE = perUESEArr(assignment, beta, K);
  log.push(`[GREEDY] Sum-SE = ${sumSE.toFixed(3)} bit/s/Hz`);
  return { assignment, sumSE, perUESE: perUE, log, phase: Phase.Greedy, step: 0 };
}

// ─────────────────────────────────────────────────────────────────────────────
// Deferred Acceptance — step-by-step
// ─────────────────────────────────────────────────────────────────────────────
export function initDA(K: number, L: number, beta: number[][]): MatchingState {
  const assignment = emptyAssignment(K);

  // Each UE's sorted preference list (by decreasing beta)
  const proposals = new Map<number, number>();
  for (let k = 0; k < K; k++) proposals.set(k, 0);

  const tentative = new Map<number, number[]>();
  for (let l = 0; l < L; l++) tentative.set(l, []);

  const queue = Array.from({ length: K }, (_, k) => k);

  return {
    assignment,
    sumSE: 0,
    perUESE: new Array(K).fill(0),
    log: ['[DA] Deferred Acceptance — UE-proposing, many-to-many'],
    phase: Phase.DA,
    step: 0,
    da: { proposals, tentative, queue, round: 0 },
  };
}

/** Sorted AP preference list for UE k (by decreasing beta) */
function uePrefList(k: number, L: number, beta: number[][]): number[] {
  return Array.from({ length: L }, (_, l) => l)
    .sort((a, b) => beta[b][k] - beta[a][k]);
}

/**
 * Advance the DA algorithm by one "round" (one proposal round for all queued UEs).
 * Returns updated state; done = true when queue is empty.
 */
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

  // Each UE in the queue proposes to its next un-proposed AP
  for (const k of da.queue) {
    const prefList = uePrefList(k, L, beta);
    const nextIdx = da.proposals.get(k) ?? 0;

    if (nextIdx >= prefList.length) {
      log.push(`  UE${k}: exhausted proposal list`);
      continue; // UE won't be re-queued
    }

    const l = prefList[nextIdx];
    da.proposals.set(k, nextIdx + 1);
    const tent = da.tentative.get(l)!;
    tent.push(k);
    log.push(`  UE${k} → AP${l} (β=${beta[l][k].toExponential(2)})`);

    // AP l trims to its best q_a UEs by beta
    if (tent.length > q_a) {
      tent.sort((a, b) => beta[l][b] - beta[l][a]);
      const rejected = tent.splice(q_a);
      for (const kr of rejected) {
        log.push(`  AP${l} rejects UE${kr}`);
        newQueue.push(kr);
      }
    }
  }

  // Rebuild assignment from tentative holds
  const assignment = emptyAssignment(K);
  for (const [l, ues] of da.tentative) {
    for (const k of ues) assignment.get(k)!.add(l);
  }

  // Enforce q_u per UE: trim excess APs (keep best beta)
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

  return {
    state: { ...state, assignment, sumSE, perUESE: perUE, log, step: state.step + 1, da },
    done,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Swap Matching — step-by-step
// ─────────────────────────────────────────────────────────────────────────────
export function initSwap(daState: MatchingState, K: number, beta: number[][]): MatchingState {
  const assignment = cloneAssignment(daState.assignment);
  const sumSE = networkSumSE(assignment, beta);
  const perUE = perUESEArr(assignment, beta, K);
  return {
    assignment,
    sumSE,
    perUESE: perUE,
    log: [
      '[SWAP] Starting from DA result',
      `[SWAP] Initial Sum-SE = ${sumSE.toFixed(3)}`,
    ],
    phase: Phase.Swap,
    step: 0,
  };
}

/**
 * One swap iteration: find the best improving pairwise swap among
 * (UE k1, AP l1∈assigned[k1]) × (UE k2, AP l2∈assigned[k2]) where l1∉assigned[k2]
 * and execute it if it improves network sum-SE.
 * Returns done=true when no improving swap exists.
 */
export function stepSwap(
  state: MatchingState,
  K: number,
  beta: number[][]
): { state: MatchingState; done: boolean } {
  const log = [...state.log];
  let bestDelta = 0;
  let bestSwap: [number, number, number, number] | null = null; // k1,l1,k2,l2

  const assignment = cloneAssignment(state.assignment);
  const baseSE = state.sumSE;

  for (let k1 = 0; k1 < K; k1++) {
    const aps1 = [...assignment.get(k1)!];
    for (const l1 of aps1) {
      for (let k2 = k1 + 1; k2 < K; k2++) {
        const aps2 = [...assignment.get(k2)!];
        for (const l2 of aps2) {
          if (l1 === l2) continue;
          if (assignment.get(k2)!.has(l1) || assignment.get(k1)!.has(l2)) continue;

          // try swap: k1 drops l1 gains l2, k2 drops l2 gains l1
          const trial = cloneAssignment(assignment);
          trial.get(k1)!.delete(l1); trial.get(k1)!.add(l2);
          trial.get(k2)!.delete(l2); trial.get(k2)!.add(l1);

          const trialSE = networkSumSE(trial, beta);
          const delta = trialSE - baseSE;
          if (delta > bestDelta) { bestDelta = delta; bestSwap = [k1, l1, k2, l2]; }
        }
      }
    }
  }

  if (bestSwap === null) {
    log.push('[SWAP] Swap-stable — no improving swap found');
    log.push(`[SWAP] Final Sum-SE = ${baseSE.toFixed(3)} bit/s/Hz`);
    const perUE = perUESEArr(assignment, beta, K);
    return { state: { ...state, log, perUESE: perUE }, done: true };
  }

  const [k1, l1, k2, l2] = bestSwap;
  assignment.get(k1)!.delete(l1); assignment.get(k1)!.add(l2);
  assignment.get(k2)!.delete(l2); assignment.get(k2)!.add(l1);

  const sumSE = networkSumSE(assignment, beta);
  const perUE = perUESEArr(assignment, beta, K);
  log.push(`  Swap UE${k1}:AP${l1}↔UE${k2}:AP${l2}  Δ=+${bestDelta.toFixed(3)}`);

  return {
    state: { ...state, assignment, sumSE, perUESE: perUE, log, step: state.step + 1 },
    done: false,
  };
}
