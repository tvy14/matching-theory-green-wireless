export interface Vec2 { x: number; y: number; }

export interface UE {
  id: number;
  pos: Vec2;
}

export interface AP {
  id: number;
  pos: Vec2;
  color: string;
}

export enum Phase {
  Idle       = 'IDLE',
  Greedy     = 'GREEDY',
  DA         = 'DA',
  Swap       = 'SWAP',
  Done       = 'DONE',
}

export interface SimConfig {
  L: number;       // number of APs
  K: number;       // number of UEs
  q_u: number;     // max APs per UE
  q_a: number;     // max UEs per AP
  seed: number;
  speed: number;   // ms per algorithm step (lower = faster)
}

export interface MatchingState {
  /** assignment[k] = Set of AP ids serving UE k */
  assignment: Map<number, Set<number>>;
  sumSE: number;
  perUESE: number[];
  /** text log for the algorithm panel */
  log: string[];
  phase: Phase;
  step: number;
  /** DA internal state */
  da?: DAState;
}

export interface DAState {
  proposals: Map<number, number>;   // UE k -> next proposal index into sorted AP list
  tentative: Map<number, number[]>; // AP l -> tentatively held UE ids
  queue: number[];                  // UEs still needing to propose
  round: number;
}

export interface SimState {
  config: SimConfig;
  ues: UE[];
  aps: AP[];
  beta: number[][];   // [L][K] large-scale fading

  greedy: MatchingState | null;
  da:     MatchingState | null;
  swap:   MatchingState | null;

  active: MatchingState | null;
  phase: Phase;

  /** running SE history for the history panel */
  seHistory: { step: number; greedy: number; da: number; swap: number }[];
}
