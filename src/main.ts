import './index.css';
import { Phase } from './types.js';
import type { SimState, SimConfig } from './types.js';
import { buildState, makeInitialState } from './state/simState.js';
import { initDA, stepDA, initSwap, stepSwap } from './model/matching.js';
import { render } from './render/renderer.js';
import { buildControls, updatePhaseBadges, updateTopMetrics } from './ui/controls.js';

// ── App state ─────────────────────────────────────────────────────────────────
let simState: SimState = makeInitialState();
let animId: number | null = null;
let lastStepTime = 0;
let running = false;

// DA / Swap internal stepping state is stored inside simState.da / simState.swap
// but we use these flags to know what to advance next tick:
let daRunning   = false;
let swapRunning = false;

// ── Canvas setup ──────────────────────────────────────────────────────────────
const canvas = document.getElementById('sim-canvas') as HTMLCanvasElement;
const wrap   = document.getElementById('canvas-wrap') as HTMLDivElement;

function resizeCanvas() {
  canvas.width  = wrap.clientWidth;
  canvas.height = wrap.clientHeight;
  renderFrame();
}

window.addEventListener('resize', resizeCanvas);

// ── Render loop ───────────────────────────────────────────────────────────────
function renderFrame() {
  render(canvas, simState);
}

function tick(now: number) {
  animId = requestAnimationFrame(tick);
  if (!running) { renderFrame(); return; }

  const delay = simState.config.speed;
  if (now - lastStepTime < delay) return;
  lastStepTime = now;

  if (daRunning) {
    const { state, done } = stepDA(
      simState.da!,
      simState.config.K, simState.config.L,
      simState.beta,
      simState.config.q_u, simState.config.q_a
    );
    simState = {
      ...simState,
      da: state,
      active: state,
      phase: Phase.DA,
      seHistory: [
        ...simState.seHistory,
        {
          step:   simState.seHistory.length,
          greedy: simState.greedy?.sumSE ?? 0,
          da:     state.sumSE,
          swap:   0,
        },
      ],
    };
    if (done) {
      daRunning = false;
      running   = false;
      simState  = { ...simState, phase: Phase.DA };
      updatePhaseBadges(Phase.DA);
    }
  } else if (swapRunning) {
    const { state, done } = stepSwap(
      simState.swap!,
      simState.config.K,
      simState.beta
    );
    simState = {
      ...simState,
      swap: state,
      active: state,
      phase: Phase.Swap,
      seHistory: [
        ...simState.seHistory,
        {
          step:   simState.seHistory.length,
          greedy: simState.greedy?.sumSE ?? 0,
          da:     simState.da?.sumSE     ?? 0,
          swap:   state.sumSE,
        },
      ],
    };
    if (done) {
      swapRunning = false;
      running     = false;
      simState    = { ...simState, phase: Phase.Done };
      updatePhaseBadges(Phase.Done);
    }
  }

  updateTopMetrics(simState);
  renderFrame();
}

// ── Phase transitions ─────────────────────────────────────────────────────────
function handlePhase(phase: Phase) {
  if (phase === Phase.Idle) {
    // Reset
    daRunning = swapRunning = running = false;
    simState = buildState(simState.config);
    updatePhaseBadges(Phase.Greedy);
    updateTopMetrics(simState);
    renderFrame();
    return;
  }

  if (phase === Phase.DA) {
    if (daRunning || swapRunning) return; // already running something
    const daInit = initDA(simState.config.K, simState.config.L, simState.beta);
    simState = { ...simState, da: daInit, active: daInit, phase: Phase.DA };
    daRunning = true;
    running   = true;
    updatePhaseBadges(Phase.DA);
    return;
  }

  if (phase === Phase.Swap) {
    if (!simState.da) {
      // Auto-run DA first then start swap (or warn)
      alert('Run DA first before Swap.');
      return;
    }
    if (swapRunning) return;
    const swInit = initSwap(simState.da, simState.config.K, simState.beta);
    simState = { ...simState, swap: swInit, active: swInit, phase: Phase.Swap };
    swapRunning = true;
    running     = true;
    updatePhaseBadges(Phase.Swap);
    return;
  }
}

// ── Config change ─────────────────────────────────────────────────────────────
function handleConfigChange(newConfig: SimConfig) {
  daRunning = swapRunning = running = false;
  simState = buildState(newConfig);
  updatePhaseBadges(Phase.Greedy);
  updateTopMetrics(simState);
  renderFrame();
}

// ── Bootstrap ─────────────────────────────────────────────────────────────────
buildControls(
  document.getElementById('controls-panel')!,
  simState.config,
  handleConfigChange,
  handlePhase
);

updateTopMetrics(simState);
resizeCanvas();
animId = requestAnimationFrame(tick);
