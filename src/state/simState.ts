import { Phase, SocialMode } from '../types.js';
import type { SimConfig, SimState } from '../types.js';
import { SeededRNG, placeNodes, computeBeta, computeFriendship } from '../model/channel.js';
import { greedyMatching } from '../model/matching.js';

export const DEFAULT_CONFIG: SimConfig = {
  L: 12,
  K: 8,
  q_u: 3,
  q_a: 4,
  seed: 42,
  speed: 300,
  socialMode: SocialMode.Partial,
  neighborThreshold: 0.2,
};

export function buildState(config: SimConfig): SimState {
  const rng  = new SeededRNG(config.seed);
  const { ues, aps } = placeNodes(config.L, config.K, rng);
  const rng2 = new SeededRNG(config.seed + 1);
  const beta = computeBeta(ues, aps, rng2);

  const { c, neighbors } = computeFriendship(beta, config.L, config.K, config.neighborThreshold);

  const greedy = greedyMatching(config.K, config.L, beta, config.q_u);

  return {
    config,
    ues, aps, beta,
    friendship: c,
    neighbors,
    greedy,
    da:     null,
    swap:   null,
    active: greedy,
    phase: Phase.Greedy,
    seHistory: [{ step: 0, greedy: greedy.sumSE, da: 0, swap: 0 }],
  };
}

export function makeInitialState(): SimState {
  return buildState(DEFAULT_CONFIG);
}
