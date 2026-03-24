export interface Vec2 { x: number; y: number; }

export interface UE { id: number; pos: Vec2; }
export interface AP { id: number; pos: Vec2; color: string; }

export enum Phase {
  Idle   = 'IDLE',
  Greedy = 'GREEDY',
  DA     = 'DA',
  Swap   = 'SWAP',
  Done   = 'DONE',
}

export enum SocialMode {
  Selfish  = 'SELFISH',
  Partial  = 'PARTIAL',
  Altruistic = 'ALTRUISTIC',
}

export interface SimConfig {
  L: number;          // number of APs
  K: number;          // number of UEs
  q_u: number;        // max APs per UE
  q_a: number;        // max UEs per AP
  seed: number;
  speed: number;      // ms per algorithm step
  socialMode: SocialMode;
  neighborThreshold: number;  // friendship threshold (default 0.2)
}

export interface MatchingState {
  assignment: Map<number, Set<number>>;
  sumSE: number;
  perUESE: number[];
  ee: number;         // energy efficiency [Mbit/Joule]
  log: string[];
  phase: Phase;
  step: number;
  da?: DAState;
}

export interface DAState {
  proposals: Map<number, number>;
  tentative: Map<number, number[]>;
  queue: number[];
  round: number;
}

export interface SimState {
  config: SimConfig;
  ues: UE[];
  aps: AP[];
  beta: number[][];      // [L][K] large-scale fading

  /** c[k][k'] ∈ [0,1] friendship weight between UE k and k' */
  friendship: number[][];
  /** neighbors[k] = array of neighbor UE ids for UE k */
  neighbors: number[][];

  greedy: MatchingState | null;
  da:     MatchingState | null;
  swap:   MatchingState | null;
  active: MatchingState | null;
  phase: Phase;

  seHistory: { step: number; greedy: number; da: number; swap: number }[];
}
