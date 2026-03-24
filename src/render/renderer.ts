import { Phase } from '../types.js';
import type { SimState, MatchingState, AP, UE } from '../types.js';

// Canvas colors (match CSS vars)
const BG        = '#0d1117';
const SURFACE   = '#161b22';
const BORDER    = '#30363d';
const TEXT      = '#c9d1d9';
const MUTED     = '#8b949e';
const ACCENT    = '#58a6ff';
const GREEN     = '#3fb950';
const ORANGE    = '#d29922';
const RED       = '#f85149';

const PANEL_TITLE_H = 24;
const PAD = 12;

// ── helpers ──────────────────────────────────────────────────────────────────
function fillText(
  ctx: CanvasRenderingContext2D,
  text: string, x: number, y: number,
  color = TEXT, size = 11, align: CanvasTextAlign = 'left'
) {
  ctx.fillStyle = color;
  ctx.font = `${size}px -apple-system, BlinkMacSystemFont, "Segoe UI", monospace`;
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
}

function panelHeader(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, title: string
) {
  ctx.fillStyle = SURFACE;
  ctx.fillRect(x, y, w, PANEL_TITLE_H);
  ctx.strokeStyle = BORDER;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, PANEL_TITLE_H - 1);
  fillText(ctx, title, x + 8, y + 15, MUTED, 10);
}

// ── Panel 1: Network Topology ────────────────────────────────────────────────
function drawTopology(
  ctx: CanvasRenderingContext2D,
  rx: number, ry: number, rw: number, rh: number,
  state: SimState
) {
  ctx.fillStyle = BG;
  ctx.fillRect(rx, ry, rw, rh);
  panelHeader(ctx, rx, ry, rw, 'Network Topology');

  const inner = { x: rx + PAD, y: ry + PANEL_TITLE_H + PAD, w: rw - 2 * PAD, h: rh - PANEL_TITLE_H - 2 * PAD };
  const toCanvas = (p: { x: number; y: number }) => ({
    x: inner.x + p.x * inner.w,
    y: inner.y + p.y * inner.h,
  });

  const active = state.active;

  // Draw links
  if (active) {
    for (const [k, apSet] of active.assignment) {
      const ue = state.ues[k];
      const ucp = toCanvas(ue.pos);
      for (const l of apSet) {
        const ap = state.aps[l];
        const acp = toCanvas(ap.pos);
        ctx.beginPath();
        ctx.moveTo(ucp.x, ucp.y);
        ctx.lineTo(acp.x, acp.y);
        ctx.strokeStyle = ap.color + '55';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }
  }

  // Draw APs
  for (const ap of state.aps) {
    const { x, y } = toCanvas(ap.pos);
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, 2 * Math.PI);
    ctx.fillStyle = ap.color;
    ctx.fill();
    ctx.strokeStyle = BG;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    fillText(ctx, `A${ap.id}`, x + 9, y + 4, ap.color, 9);
  }

  // Draw UEs
  for (const ue of state.ues) {
    const { x, y } = toCanvas(ue.pos);
    ctx.beginPath();
    ctx.rect(x - 5, y - 5, 10, 10);
    ctx.fillStyle = ACCENT;
    ctx.fill();
    ctx.strokeStyle = BG;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    fillText(ctx, `U${ue.id}`, x + 7, y + 4, ACCENT, 9);
  }

  // Legend
  const lx = rx + rw - 70, ly = ry + rh - 50;
  ctx.beginPath(); ctx.arc(lx, ly, 5, 0, 2 * Math.PI);
  ctx.fillStyle = '#58a6ff'; ctx.fill();
  fillText(ctx, 'AP', lx + 9, ly + 4, MUTED, 9);
  ctx.fillStyle = ACCENT;
  ctx.fillRect(lx - 4, ly + 14, 9, 9);
  fillText(ctx, 'UE', lx + 9, ly + 22, MUTED, 9);
}

// ── Panel 2: Algorithm State Log ─────────────────────────────────────────────
function drawAlgoLog(
  ctx: CanvasRenderingContext2D,
  rx: number, ry: number, rw: number, rh: number,
  state: SimState
) {
  ctx.fillStyle = BG;
  ctx.fillRect(rx, ry, rw, rh);

  const phaseLabel = state.phase === Phase.Greedy ? 'Greedy Baseline'
    : state.phase === Phase.DA   ? 'Deferred Acceptance'
    : state.phase === Phase.Swap ? 'Swap Matching'
    : state.phase === Phase.Done ? 'Complete'
    : 'Idle';

  panelHeader(ctx, rx, ry, rw, `Algorithm: ${phaseLabel}`);

  const active = state.active;
  if (!active) return;

  // Show last N log lines
  const lineH = 14;
  const maxLines = Math.floor((rh - PANEL_TITLE_H - 2 * PAD) / lineH);
  const lines = active.log.slice(-maxLines);
  let ty = ry + PANEL_TITLE_H + PAD + 10;

  for (const line of lines) {
    const color = line.startsWith('[SWAP]')   ? ORANGE
      : line.startsWith('[DA]')    ? GREEN
      : line.startsWith('[GREEDY]')? ACCENT
      : line.startsWith('---')     ? MUTED
      : TEXT;
    const display = line.length > 44 ? line.slice(0, 42) + '…' : line;
    fillText(ctx, display, rx + PAD, ty, color, 10);
    ty += lineH;
  }

  // Bottom: show step count and current sum-SE
  const bline = ry + rh - 14;
  fillText(ctx, `Step ${active.step}`, rx + PAD, bline, MUTED, 10);
  fillText(ctx, `Sum-SE: ${active.sumSE.toFixed(3)} b/s/Hz`, rx + rw - PAD, bline, ACCENT, 10, 'right');
}

// ── Panel 3: SE History ───────────────────────────────────────────────────────
function drawSEHistory(
  ctx: CanvasRenderingContext2D,
  rx: number, ry: number, rw: number, rh: number,
  state: SimState
) {
  ctx.fillStyle = BG;
  ctx.fillRect(rx, ry, rw, rh);
  panelHeader(ctx, rx, ry, rw, 'Sum-SE Convergence');

  const hist = state.seHistory;
  if (hist.length < 2) {
    fillText(ctx, 'Waiting for data…', rx + rw / 2, ry + rh / 2, MUTED, 11, 'center');
    return;
  }

  const inner = {
    x: rx + PAD + 30, y: ry + PANEL_TITLE_H + PAD,
    w: rw - 2 * PAD - 35, h: rh - PANEL_TITLE_H - 2 * PAD - 20,
  };

  // Range
  const allSE = hist.flatMap(h => [h.greedy, h.da, h.swap].filter(v => v > 0));
  const minSE = 0;
  const maxSE = Math.max(...allSE) * 1.1 || 10;

  const toX = (step: number) => inner.x + (step / (hist.length - 1)) * inner.w;
  const toY = (se: number)   => inner.y + inner.h - ((se - minSE) / (maxSE - minSE)) * inner.h;

  // Axes
  ctx.strokeStyle = BORDER; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(inner.x, inner.y); ctx.lineTo(inner.x, inner.y + inner.h);
  ctx.lineTo(inner.x + inner.w, inner.y + inner.h);
  ctx.stroke();

  // Y ticks
  for (let i = 0; i <= 4; i++) {
    const v = minSE + (maxSE - minSE) * i / 4;
    const ty = toY(v);
    ctx.strokeStyle = BORDER + '66'; ctx.beginPath();
    ctx.moveTo(inner.x, ty); ctx.lineTo(inner.x + inner.w, ty); ctx.stroke();
    fillText(ctx, v.toFixed(1), inner.x - 4, ty + 4, MUTED, 8, 'right');
  }

  // Series
  const series: [string, string, (h: typeof hist[0]) => number][] = [
    ['Greedy', ACCENT,  h => h.greedy],
    ['DA',     GREEN,   h => h.da],
    ['Swap',   ORANGE,  h => h.swap],
  ];

  for (const [label, color, getter] of series) {
    const pts = hist.map((h, i) => ({ x: toX(i), y: toY(getter(h)) })).filter(p => p.y <= inner.y + inner.h && p.y >= inner.y - 5);
    if (pts.length < 2) continue;
    ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
    for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.stroke();
  }

  // Legend
  let lx = inner.x + 4, ly = inner.y + 10;
  for (const [label, color] of series) {
    ctx.fillStyle = color; ctx.fillRect(lx, ly - 6, 12, 2);
    fillText(ctx, label, lx + 16, ly, color, 9); lx += 55;
  }

  // Axis label
  fillText(ctx, 'Step', rx + rw / 2, ry + rh - 4, MUTED, 9, 'center');
}

// ── Panel 4: Per-UE SE CDF ────────────────────────────────────────────────────
function drawCDF(
  ctx: CanvasRenderingContext2D,
  rx: number, ry: number, rw: number, rh: number,
  state: SimState
) {
  ctx.fillStyle = BG;
  ctx.fillRect(rx, ry, rw, rh);
  panelHeader(ctx, rx, ry, rw, 'Per-UE SE CDF');

  const inner = {
    x: rx + PAD + 30, y: ry + PANEL_TITLE_H + PAD,
    w: rw - 2 * PAD - 35, h: rh - PANEL_TITLE_H - 2 * PAD - 20,
  };

  // Axes
  ctx.strokeStyle = BORDER; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(inner.x, inner.y); ctx.lineTo(inner.x, inner.y + inner.h);
  ctx.lineTo(inner.x + inner.w, inner.y + inner.h);
  ctx.stroke();

  const datasets: [string, string, number[]][] = [];
  if (state.greedy) datasets.push(['Greedy', ACCENT,  state.greedy.perUESE]);
  if (state.da)     datasets.push(['DA',     GREEN,   state.da.perUESE]);
  if (state.swap)   datasets.push(['Swap',   ORANGE,  state.swap.perUESE]);
  if (datasets.length === 0) {
    fillText(ctx, 'No data yet', rx + rw / 2, ry + rh / 2, MUTED, 11, 'center');
    return;
  }

  const allVals = datasets.flatMap(([, , d]) => d);
  const maxX = Math.max(...allVals) * 1.1 || 5;

  const toX = (v: number) => inner.x + (v / maxX) * inner.w;
  const toY = (p: number) => inner.y + inner.h - p * inner.h; // p in [0,1]

  // X ticks
  for (let i = 0; i <= 4; i++) {
    const v = maxX * i / 4;
    const tx = toX(v);
    ctx.strokeStyle = BORDER + '66'; ctx.beginPath();
    ctx.moveTo(tx, inner.y); ctx.lineTo(tx, inner.y + inner.h); ctx.stroke();
    fillText(ctx, v.toFixed(1), tx, inner.y + inner.h + 10, MUTED, 8, 'center');
  }
  // Y ticks
  for (let i = 0; i <= 4; i++) {
    const p = i / 4;
    const ty = toY(p);
    ctx.strokeStyle = BORDER + '66'; ctx.beginPath();
    ctx.moveTo(inner.x, ty); ctx.lineTo(inner.x + inner.w, ty); ctx.stroke();
    fillText(ctx, p.toFixed(2), inner.x - 4, ty + 4, MUTED, 8, 'right');
  }

  for (const [label, color, data] of datasets) {
    const sorted = [...data].sort((a, b) => a - b);
    const n = sorted.length;
    const pts = sorted.map((v, i) => ({ x: toX(v), y: toY((i + 1) / n) }));
    ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
    for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.stroke();
  }

  // Legend
  let lx = inner.x + 4, ly = inner.y + 10;
  for (const [label, color] of datasets) {
    ctx.fillStyle = color; ctx.fillRect(lx, ly - 6, 12, 2);
    fillText(ctx, label, lx + 16, ly, color, 9); lx += 55;
  }

  fillText(ctx, 'SE [bit/s/Hz]', rx + rw / 2, ry + rh - 4, MUTED, 9, 'center');
  // rotate Y label manually
  ctx.save();
  ctx.translate(rx + 8, ry + rh / 2);
  ctx.rotate(-Math.PI / 2);
  fillText(ctx, 'CDF', 0, 0, MUTED, 9, 'center');
  ctx.restore();
}

// ── Main render call ──────────────────────────────────────────────────────────
export function render(canvas: HTMLCanvasElement, state: SimState) {
  const W = canvas.width, H = canvas.height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  const hw = Math.floor(W / 2), hh = Math.floor(H / 2);

  drawTopology   (ctx, 0,  0,  hw, hh, state);
  drawAlgoLog    (ctx, hw, 0,  W - hw, hh, state);
  drawSEHistory  (ctx, 0,  hh, hw, H - hh, state);
  drawCDF        (ctx, hw, hh, W - hw, H - hh, state);

  // Grid lines between panels
  ctx.strokeStyle = BORDER;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(hw, 0); ctx.lineTo(hw, H);
  ctx.moveTo(0, hh); ctx.lineTo(W, hh);
  ctx.stroke();
}
