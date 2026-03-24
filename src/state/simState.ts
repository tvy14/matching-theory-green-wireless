import { Phase } from '../types.js';
import type { SimConfig, SimState } from '../types.js';
import { SeededRNG, placeNodes, computeBeta } from '../model/channel.js';
import { greedyMatching } from '../model/matching.js';

export const DEFAULT_CONFIG: SimConfig = {
  L: 12,
  K: 8,
  q_u: 3,
  q_a: 4,
  seed: 42,
  speed: 300,
};

export function buildState(config: SimConfig): SimState {
  const rng = new SeededRNG(config.seed);
  const { ues, aps } = placeNodes(config.L, config.K, rng);
  const rng2 = new SeededRNG(config.seed + 1); // separate seed for fading
  const beta = computeBeta(ues, aps, rng2);

  const greedy = greedyMatching(config.K, config.L, beta, config.q_u);

  return {
    config,
    ues, aps, beta,
    greedy,
    da:   null,
    swap: null,
    active: greedy,
    phase: Phase.Greedy,
    seHistory: [{ step: 0, greedy: greedy.sumSE, da: 0, swap: 0 }],
  };
}

export function makeInitialState(): SimState {
  return buildState(DEFAULT_CONFIG);
}
