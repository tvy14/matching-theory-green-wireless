import type { SimConfig, SimState } from '../types.js';
import { Phase, SocialMode } from '../types.js';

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
      <h3>Social Mode</h3>
      <div style="display:flex;flex-direction:column;gap:5px">
        <label class="radio-row">
          <input type="radio" name="mode" value="SELFISH" ${cfg.socialMode === SocialMode.Selfish ? 'checked' : ''}>
          <span>Purely Selfish</span>
        </label>
        <label class="radio-row">
          <input type="radio" name="mode" value="PARTIAL" ${cfg.socialMode === SocialMode.Partial ? 'checked' : ''}>
          <span>Partially Selfish</span>
        </label>
        <label class="radio-row">
          <input type="radio" name="mode" value="ALTRUISTIC" ${cfg.socialMode === SocialMode.Altruistic ? 'checked' : ''}>
          <span>Fully Altruistic</span>
        </label>
      </div>
      <div class="ctrl-row" style="margin-top:6px">
        <label>Neighbor threshold <span id="ntv">${cfg.neighborThreshold.toFixed(2)}</span></label>
        <input id="sl-nt" type="range" min="0.05" max="0.5" step="0.05" value="${cfg.neighborThreshold}">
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
      <h3>Reference</h3>
      <div style="color:var(--muted);font-size:9.5px;line-height:1.6">
        D.K. Tizikara, D.K.C. So, J. Tang,<br>
        <em>"A Socially Aware Many-to-Many Matching Approach for AP Selection in CF-mMIMO,"</em><br>
        <span style="color:var(--accent)">IEEE Trans. Wireless Commun.</span>,
        vol. 24, no. 7, pp. 5477–5492, Jul. 2025.<br>
        DOI: 10.1109/TWC.2025.3547620
      </div>
    </div>
  `;

  // Numeric sliders
  function bind(id: string, key: keyof SimConfig, display: string, float = false) {
    const input = document.getElementById(id) as HTMLInputElement;
    const span  = document.getElementById(display) as HTMLSpanElement;
    input.addEventListener('input', () => {
      const v = float ? parseFloat(input.value) : parseInt(input.value);
      (cfg as unknown as Record<string, number>)[key] = v;
      span.textContent = float ? v.toFixed(2) : String(v);
      onChange({ ...cfg });
    });
  }

  bind('sl-L',     'L',                 'lv');
  bind('sl-K',     'K',                 'kv');
  bind('sl-qu',    'q_u',               'quv');
  bind('sl-qa',    'q_a',               'qav');
  bind('sl-seed',  'seed',              'sv');
  bind('sl-speed', 'speed',             'spv');
  bind('sl-nt',    'neighborThreshold', 'ntv', true);

  // Social mode radio buttons
  document.querySelectorAll<HTMLInputElement>('input[name="mode"]').forEach(radio => {
    radio.addEventListener('change', () => {
      cfg.socialMode = radio.value as SocialMode;
      onChange({ ...cfg });
    });
  });

  document.getElementById('btn-run-da')!.addEventListener('click',    () => onPhase(Phase.DA));
  document.getElementById('btn-run-swap')!.addEventListener('click',  () => onPhase(Phase.Swap));
  document.getElementById('btn-reset')!.addEventListener('click',     () => onPhase(Phase.Idle));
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
    else if (phase === Phase.Done || (phase === Phase.Swap && p !== Phase.Swap))
      el.classList.add('done');
  }
}

export function updateTopMetrics(state: SimState) {
  const el = document.getElementById('top-metrics');
  if (!el) return;

  const greedy = state.greedy?.sumSE ?? 0;
  const da     = state.da?.sumSE    ?? 0;
  const swap   = state.swap?.sumSE  ?? 0;
  const ee     = state.swap?.ee ?? state.da?.ee ?? state.greedy?.ee ?? 0;
  const gain   = greedy > 0 && swap > 0 ? ((swap - greedy) / greedy * 100) : 0;
  const modeLabel = state.config.socialMode === SocialMode.Selfish    ? 'Selfish'
                  : state.config.socialMode === SocialMode.Altruistic  ? 'Altruistic'
                  : 'Partial';

  el.innerHTML = `
    <div class="metric"><span class="label">Mode</span><span class="value" style="color:var(--purple);font-size:11px">${modeLabel}</span></div>
    <div class="metric"><span class="label">Greedy SE</span><span class="value">${greedy.toFixed(2)}</span></div>
    <div class="metric"><span class="label">DA SE</span><span class="value" style="color:var(--green)">${da > 0 ? da.toFixed(2) : '—'}</span></div>
    <div class="metric"><span class="label">Swap SE</span><span class="value" style="color:var(--orange)">${swap > 0 ? swap.toFixed(2) : '—'}</span></div>
    <div class="metric"><span class="label">EE (Mb/J)</span><span class="value" style="color:var(--accent)">${ee > 0 ? ee.toFixed(1) : '—'}</span></div>
    <div class="metric"><span class="label">Gain</span><span class="value" style="color:${gain > 0 ? 'var(--green)' : 'var(--muted)'}">${gain > 0 ? '+' + gain.toFixed(1) + '%' : '—'}</span></div>
  `;
}
