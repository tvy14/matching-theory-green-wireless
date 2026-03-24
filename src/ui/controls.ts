import type { SimConfig, SimState } from '../types.js';
import { Phase } from '../types.js';

type OnChange = (config: SimConfig) => void;
type OnPhase  = (phase: Phase) => void;

export function buildControls(
  container: HTMLElement,
  initialConfig: SimConfig,
  onChange: OnChange,
  onPhase: OnPhase
) {
  let cfg = { ...initialConfig };

  container.innerHTML = `
    <div class="ctrl-section">
      <h3>Network</h3>
      <div class="ctrl-row">
        <label>APs (L) <span id="lv">${cfg.L}</span></label>
        <input id="sl-L" type="range" min="4" max="20" value="${cfg.L}">
      </div>
      <div class="ctrl-row">
        <label>UEs (K) <span id="kv">${cfg.K}</span></label>
        <input id="sl-K" type="range" min="2" max="16" value="${cfg.K}">
      </div>
      <div class="ctrl-row">
        <label>Max APs/UE (q_u) <span id="quv">${cfg.q_u}</span></label>
        <input id="sl-qu" type="range" min="1" max="6" value="${cfg.q_u}">
      </div>
      <div class="ctrl-row">
        <label>Max UEs/AP (q_a) <span id="qav">${cfg.q_a}</span></label>
        <input id="sl-qa" type="range" min="1" max="8" value="${cfg.q_a}">
      </div>
      <div class="ctrl-row">
        <label>Seed <span id="sv">${cfg.seed}</span></label>
        <input id="sl-seed" type="range" min="0" max="99" value="${cfg.seed}">
      </div>
    </div>

    <div class="ctrl-section">
      <h3>Speed</h3>
      <div class="ctrl-row">
        <label>Step delay (ms) <span id="spv">${cfg.speed}</span></label>
        <input id="sl-speed" type="range" min="50" max="1000" step="50" value="${cfg.speed}">
      </div>
    </div>

    <div class="ctrl-section">
      <h3>Algorithm</h3>
      <div class="btn-row">
        <button class="btn primary" id="btn-run-da">Run DA</button>
        <button class="btn" id="btn-run-swap">Run Swap</button>
      </div>
      <button class="btn" id="btn-reset" style="margin-top:4px">Reset</button>
    </div>

    <div class="ctrl-section">
      <h3>Phase</h3>
      <div id="phase-greedy" class="phase-badge active">Greedy</div>
      <div id="phase-da"     class="phase-badge">DA</div>
      <div id="phase-swap"   class="phase-badge">Swap</div>
    </div>

    <div class="ctrl-section">
      <h3>About</h3>
      <div style="color:var(--muted);font-size:10px;line-height:1.5">
        Many-to-many matching for AP selection in cell-free massive MIMO.<br><br>
        Based on Tizikara &amp; So, GLOBECOM 2023.
      </div>
    </div>
  `;

  function bind(id: string, key: keyof SimConfig, display: string) {
    const input = document.getElementById(id) as HTMLInputElement;
    const span  = document.getElementById(display) as HTMLSpanElement;
    input.addEventListener('input', () => {
      const v = parseInt(input.value);
      (cfg as Record<string, number>)[key] = v;
      span.textContent = String(v);
      onChange({ ...cfg });
    });
  }

  bind('sl-L',     'L',     'lv');
  bind('sl-K',     'K',     'kv');
  bind('sl-qu',    'q_u',   'quv');
  bind('sl-qa',    'q_a',   'qav');
  bind('sl-seed',  'seed',  'sv');
  bind('sl-speed', 'speed', 'spv');

  document.getElementById('btn-run-da')!.addEventListener('click', () => onPhase(Phase.DA));
  document.getElementById('btn-run-swap')!.addEventListener('click', () => onPhase(Phase.Swap));
  document.getElementById('btn-reset')!.addEventListener('click', () => onPhase(Phase.Idle));
}

export function updatePhaseBadges(phase: Phase) {
  const ids: [string, Phase][] = [
    ['phase-greedy', Phase.Greedy],
    ['phase-da',     Phase.DA],
    ['phase-swap',   Phase.Swap],
  ];
  for (const [id, p] of ids) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.className = 'phase-badge';
    if (phase === p) el.classList.add('active');
    else if (
      (phase === Phase.Swap && p !== Phase.Swap) ||
      (phase === Phase.Done)
    ) el.classList.add('done');
  }
}

export function updateTopMetrics(state: SimState) {
  const el = document.getElementById('top-metrics');
  if (!el) return;

  const greedy = state.greedy?.sumSE ?? 0;
  const da     = state.da?.sumSE    ?? 0;
  const swap   = state.swap?.sumSE  ?? 0;
  const gain   = greedy > 0 && swap > 0 ? ((swap - greedy) / greedy * 100) : 0;

  el.innerHTML = `
    <div class="metric"><span class="label">Greedy SE</span><span class="value">${greedy.toFixed(2)}</span></div>
    <div class="metric"><span class="label">DA SE</span><span class="value" style="color:var(--green)">${da > 0 ? da.toFixed(2) : '—'}</span></div>
    <div class="metric"><span class="label">Swap SE</span><span class="value" style="color:var(--orange)">${swap > 0 ? swap.toFixed(2) : '—'}</span></div>
    <div class="metric"><span class="label">Gain</span><span class="value" style="color:${gain > 0 ? 'var(--green)' : 'var(--muted)'}">${gain > 0 ? '+' + gain.toFixed(1) + '%' : '—'}</span></div>
  `;
}
