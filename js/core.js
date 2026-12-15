// Core theme, high-DPI Canvas engine, shared drawing helpers, syntax highlighters, clipboard utils
'use strict';

const rootEl = document.documentElement;
let isDark = false;
let globalPaused = false;

function getInitialTheme() {
  try {
    const saved = localStorage.getItem('ptoas-guide-theme');
    if (saved === 'dark' || saved === 'light') return saved;
  } catch (_) {}
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme(theme) {
  isDark = theme === 'dark';
  rootEl.setAttribute('data-theme', theme);
  const lbl = document.getElementById('themeLbl');
  const icon = document.getElementById('themeIcon');
  if (lbl) lbl.textContent = isDark ? '浅色' : '深色';
  if (icon) {
    icon.innerHTML = isDark
      ? '<circle cx="12" cy="12" r="4"/><line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="4.22" y1="4.22" x2="6.34" y2="6.34"/><line x1="17.66" y1="17.66" x2="19.78" y2="19.78"/><line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/><line x1="4.22" y1="19.78" x2="6.34" y2="17.66"/><line x1="17.66" y1="6.34" x2="19.78" y2="4.22"/>'
      : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';
  }
  try { localStorage.setItem('ptoas-guide-theme', theme); } catch (_) {}
  redrawAllCanvases();
}

function T() {
  if (isDark) {
    return {
      bg: '#0d121c',
      grid: 'rgba(148, 163, 184, 0.06)',
      panel: '#141b29',
      panel2: '#1b2436',
      panelBorder: '#313e56',
      ink: '#f1f5f9',
      ink2: '#cbd5e1',
      muted: '#8b99b0',
      blue: '#60a5fa', blueFill: '#172540', blueText: '#bfdbfe',
      green: '#34d399', greenFill: '#0c2922', greenText: '#a7f3d0',
      amber: '#fbbf24', amberFill: '#2c200b', amberText: '#fde68a',
      violet: '#a78bfa', violetFill: '#21153b', violetText: '#ddd6fe',
      rose: '#fb7185', roseFill: '#351019', roseText: '#fecdd3',
      teal: '#2dd4bf', tealFill: '#0b2928', tealText: '#99f6e4',
      slotFill: '#182133', slotBorder: '#334155',
      pillBg: '#0b101a', pillInk: '#f8fafc',
      peColors: ['#60a5fa', '#34d399', '#fbbf24', '#a78bfa'],
      peFills: ['rgba(96,165,250,0.18)', 'rgba(52,211,153,0.18)', 'rgba(251,191,36,0.18)', 'rgba(167,139,250,0.18)']
    };
  }
  return {
    bg: '#fbfbf9',
    grid: 'rgba(22, 25, 34, 0.045)',
    panel: '#ffffff',
    panel2: '#f4f3ee',
    panelBorder: '#d6d2c7',
    ink: '#161922',
    ink2: '#334155',
    muted: '#64748b',
    blue: '#2563eb', blueFill: '#eff6ff', blueText: '#1e40af',
    green: '#059669', greenFill: '#ecfdf5', greenText: '#065f46',
    amber: '#d97706', amberFill: '#fffbeb', amberText: '#92400e',
    violet: '#7c3aed', violetFill: '#f5f3ff', violetText: '#5b21b6',
    rose: '#e11d48', roseFill: '#fff1f2', roseText: '#9f1239',
    teal: '#0d9488', tealFill: '#f0fdfa', tealText: '#115e59',
    slotFill: '#f8fafc', slotBorder: '#cbd5e1',
    pillBg: '#161922', pillInk: '#ffffff',
    peColors: ['#2563eb', '#059669', '#d97706', '#7c3aed'],
    peFills: ['#dbeafe', '#d1fae5', '#fef3c7', '#ede9fe']
  };
}

// ================= HIGH-DPI CANVAS ENGINE =================
const DPR = Math.min(window.devicePixelRatio || 1, 2);
const canvases = {};
const OP_VIZ_W = 760, OP_VIZ_H = 248;

function initCanvas(id, w, h, drawFn) {
  const el = document.getElementById(id);
  if (!el) return null;
  el.width = w * DPR;
  el.height = h * DPR;
  const ctx = el.getContext('2d');
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const entry = { el, ctx, w, h, drawFn, visible: true, t: 0, paused: false, speed: 1 };
  canvases[id] = entry;
  return entry;
}

function redrawAllCanvases() {
  for (const id in canvases) {
    const c = canvases[id];
    if (!c || !c.el || !document.body.contains(c.el)) continue;
    c.ctx.clearRect(0, 0, c.w, c.h);
    c.drawFn(c.ctx, c.t, c);
  }
}

function drawGridBg(ctx, w, h, step = 28) {
  const th = T();
  ctx.fillStyle = th.bg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = th.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = step; x < w; x += step) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); }
  for (let y = step; y < h; y += step) { ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); }
  ctx.stroke();
}

function rrect(ctx, x, y, w, h, r, fill, stroke, lw = 1.5) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
  } else {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

function txt(ctx, text, x, y, color, size = 12, align = 'center', weight = '600', mono = false) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${mono ? "'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace" : "'Inter','PingFang SC','Noto Sans SC',-apple-system,sans-serif"}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
  ctx.restore();
}

function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
function lerp(a, b, t) { return a + (b - a) * t; }
function quadPt(p0, p1, p2, t) {
  const u = 1 - t;
  return { x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x, y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y };
}

function drawPacket(ctx, p0, p1, p2, progress, color, label) {
  const th = T();
  const t = Math.max(0, Math.min(1, progress));
  const e = easeInOut(t);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.quadraticCurveTo(p1.x, p1.y, p2.x, p2.y);
  ctx.strokeStyle = color;
  ctx.globalAlpha = isDark ? 0.25 : 0.22;
  ctx.lineWidth = 2;
  ctx.stroke();

  for (let i = 0; i < 7; i++) {
    const tt = Math.max(0, e - i * 0.022);
    const pt = quadPt(p0, p1, p2, tt);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, Math.max(1.8, 5.2 - i * 0.55), 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.globalAlpha = (1 - i / 7) * 0.55;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const head = quadPt(p0, p1, p2, e);
  ctx.beginPath();
  ctx.arc(head.x, head.y, 5.5, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = color;
  ctx.stroke();

  if (label) {
    const maxW = (ctx.canvas.width / DPR) - 4;
    const tw = Math.max(50, label.length * 7 + 16);
    const lx = Math.max(tw / 2 + 4, Math.min(maxW - tw / 2, head.x));
    const ly = Math.max(24, head.y - 23);
    rrect(ctx, lx - tw / 2, ly - 10, tw, 20, 6, th.pillBg, color, 1.3);
    txt(ctx, label, lx, ly, th.pillInk, 10.5, 'center', '700', true);
  }
  ctx.restore();
}

function drawRipple(ctx, x, y, progress, color) {
  if (progress <= 0 || progress >= 1) return;
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, 8 + progress * 34, 0, Math.PI * 2);
  ctx.strokeStyle = color;
  ctx.globalAlpha = (1 - progress) * 0.85;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.restore();
}

function drawMatrix(ctx, x, y, cw, ch, gap, rows, cols, vals, cfg = {}) {
  const th = T();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = x + c * (cw + gap);
      const cy = y + r * (ch + gap);
      const st = cfg.cellStyle ? cfg.cellStyle(r, c) : {};
      rrect(ctx, cx, cy, cw, ch, st.r || 6, st.fill || th.panel2, st.stroke || th.panelBorder, st.lw || 1.2);
      const v = typeof vals === 'function' ? vals(r, c) : (vals && vals[r] ? vals[r][c] : '');
      if (v !== '' && v != null) {
        txt(ctx, String(v), cx + cw / 2, cy + ch / 2, st.text || th.ink, st.size || 11, 'center', st.weight || '700', st.mono !== false);
      }
    }
  }
}

function drawArrow(ctx, x1, y1, x2, y2, color, lw = 1.8, dashed = false) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lw;
  if (dashed) ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.setLineDash([]);
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const hl = 7;
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - hl * Math.cos(ang - 0.45), y2 - hl * Math.sin(ang - 0.45));
  ctx.lineTo(x2 - hl * Math.cos(ang + 0.45), y2 - hl * Math.sin(ang + 0.45));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawStageNote(ctx, text, color) {
  const th = T();
  const w = ctx.canvas.width / DPR;
  const h = ctx.canvas.height / DPR;
  rrect(ctx, 18, h - 34, w - 36, 24, 7, th.panel, th.panelBorder, 1);
  txt(ctx, text, w / 2, h - 22, color || th.ink2, 11, 'center', '600');
}

const visObs = new IntersectionObserver(entries => {
  entries.forEach(en => {
    const c = canvases[en.target.id];
    if (c) c.visible = en.isIntersecting;
  });
}, { threshold: 0.02 });

let lastTs = null;
function masterLoop(now) {
  const dt = lastTs == null ? 0 : Math.min((now - lastTs) / 1000, 0.05);
  lastTs = now;
  for (const id in canvases) {
    const c = canvases[id];
    if (!c || !c.visible || !c.el || !document.body.contains(c.el)) continue;
    if (!globalPaused && !c.paused) c.t += dt * c.speed;
    c.ctx.clearRect(0, 0, c.w, c.h);
    c.drawFn(c.ctx, c.t, c);
  }
  requestAnimationFrame(masterLoop);
}

// ================= SYNTAX HIGHLIGHTING =================
function escHtml(s) {
  return String(s).replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
}

function highlightPto(line) {
  const cmIdx = line.indexOf('//');
  const code = cmIdx >= 0 ? line.slice(0, cmIdx) : line;
  const cm = cmIdx >= 0 ? line.slice(cmIdx) : '';
  const tokRe = /("[^"]*"|!pto\.[A-Za-z0-9_.]+(?:<[^>\n]*>)?|#pto\.[A-Za-z0-9_.]+(?:<[^>\n]*>)?|#pto<[^>\n]*>|pto\.[A-Za-z0-9_.]+|func\.func|scf\.[a-z_]+|arith\.[a-z_]+|memref\.[a-z_]+|llvm\.[a-z_.]+|module|attributes|return|ins|outs|init|workspace|scratch|destinations|segments|sources|session|dst|peer|unit_flag|pre_quant|pre_relu|nz2dn|atomic|%[A-Za-z0-9_]+|@[A-Za-z0-9_]+|![A-Za-z0-9_]+|\b(?:f16|bf16|f32|f64|i1|i8|ui8|i16|ui16|i32|ui32|i64|ui64|index|f8E4M3FN|f8E5M2|f8E8M0FNU|f4E2M1FN|hifloat8)\b|\b\d+(?:\.\d+)?\b)/g;
  let out = '', last = 0, m;
  while ((m = tokRe.exec(code)) !== null) {
    if (m.index > last) out += escHtml(code.slice(last, m.index));
    const tok = m[0];
    let cls = '';
    if (tok[0] === '"') cls = 'syn-str';
    else if (tok.startsWith('!pto.') || tok[0] === '!') cls = 'syn-type';
    else if (tok.startsWith('#pto')) cls = 'syn-attr';
    else if (tok.startsWith('pto.') || tok.startsWith('scf.') || tok.startsWith('arith.') || tok.startsWith('memref.') || tok.startsWith('llvm.')) cls = 'syn-op';
    else if (tok[0] === '%') cls = 'syn-ssa';
    else if (tok[0] === '@') cls = 'syn-fn';
    else if (/^(func\.func|module|attributes|return|ins|outs|init|workspace|scratch|destinations|segments|sources|session|dst|peer|unit_flag|pre_quant|pre_relu|nz2dn|atomic)$/.test(tok)) cls = 'syn-kw';
    else if (/^(f16|bf16|f32|f64|i1|i8|ui8|i16|ui16|i32|ui32|i64|ui64|index|f8E4M3FN|f8E5M2|f8E8M0FNU|f4E2M1FN|hifloat8)$/.test(tok)) cls = 'syn-type';
    else if (/^\d/.test(tok)) cls = 'syn-num';
    out += cls ? `<span class="${cls}">${escHtml(tok)}</span>` : escHtml(tok);
    last = tokRe.lastIndex;
  }
  if (last < code.length) out += escHtml(code.slice(last));
  if (cm) out += `<span class="syn-cm">${escHtml(cm)}</span>`;
  return out || '&nbsp;';
}

function highlightCpp(line) {
  const cmIdx = line.indexOf('//');
  const code = cmIdx >= 0 ? line.slice(0, cmIdx) : line;
  const cm = cmIdx >= 0 ? line.slice(cmIdx) : '';
  const tokRe = /("[^"]*"|#[a-z]+|\b(?:void|auto|const|constexpr|static|inline|struct|using|namespace|template|typename|return|for|if|else|true|false|int32_t|uint32_t|int64_t|uint64_t|uint8_t|int8_t|float|half|bfloat16_t|bool|__global__|__gm__|__ubuf__|AICORE|__aicore__)\b|\b(?:Tile|GlobalTensor|ConvTile|TPipe|Shape|Stride|AsyncSession|AsyncEvent|GatherSegment|ParallelGroup)\b|\b(?:T[A-Z0-9_]{2,}|MGATHER|MSCATTER|SETFMATRIX|SET_QUANT_[A-Z]+|SYNCALL|set_flag|wait_flag|pipe_barrier|get_buf|rls_buf|BuildAsyncSession|PTOAS__[A-Z0-9_]+)\b|\b(?:PIPE_[A-Z0-9]+|EVENT_ID\d|DmaEngine|UrmaCqePolicy|AsyncSubmitMode|QuantType|RoundMode|PadValue|BLayout|SLayout|TileType)\b|\b(?:0x[0-9a-fA-F]+|\d+(?:\.\d+)?[uUlLfF]*)\b)/g;
  let out = '', last = 0, m;
  while ((m = tokRe.exec(code)) !== null) {
    if (m.index > last) out += escHtml(code.slice(last, m.index));
    const tok = m[0];
    let cls = '';
    if (tok[0] === '"') cls = 'syn-str';
    else if (tok[0] === '#') cls = 'syn-kw';
    else if (/^(void|auto|const|constexpr|static|inline|struct|using|namespace|template|typename|return|for|if|else|true|false|__global__|__gm__|__ubuf__|AICORE|__aicore__)$/.test(tok)) cls = 'syn-kw';
    else if (/^(int32_t|uint32_t|int64_t|uint64_t|uint8_t|int8_t|float|half|bfloat16_t|bool|Tile|GlobalTensor|ConvTile|TPipe|Shape|Stride|AsyncSession|AsyncEvent|GatherSegment|ParallelGroup)$/.test(tok)) cls = 'syn-type';
    else if (/^(PIPE_|EVENT_ID|DmaEngine|UrmaCqePolicy|AsyncSubmitMode|QuantType|RoundMode|PadValue|BLayout|SLayout|TileType)/.test(tok)) cls = 'syn-attr';
    else if (/^(0x|\d)/.test(tok)) cls = 'syn-num';
    else cls = 'syn-fn';
    out += `<span class="${cls}">${escHtml(tok)}</span>`;
    last = tokRe.lastIndex;
  }
  if (last < code.length) out += escHtml(code.slice(last));
  if (cm) out += `<span class="syn-cm">${escHtml(cm)}</span>`;
  return out || '&nbsp;';
}

function highlightPython(line) {
  const cmIdx = line.indexOf('#');
  const code = cmIdx >= 0 ? line.slice(0, cmIdx) : line;
  const cm = cmIdx >= 0 ? line.slice(cmIdx) : '';
  const tokRe = /("[^"]*"|'[^']*'|@[A-Za-z0-9_.]+|\b(?:def|return|from|import|as|for|in|with|if|else|True|False|None|class)\b|\b(?:pto\.[A-Za-z0-9_.]+)\b|\b\d+(?:\.\d+)?\b)/g;
  let out = '', last = 0, m;
  while ((m = tokRe.exec(code)) !== null) {
    if (m.index > last) out += escHtml(code.slice(last, m.index));
    const tok = m[0];
    let cls = '';
    if (tok[0] === '"' || tok[0] === "'") cls = 'syn-str';
    else if (tok[0] === '@') cls = 'syn-attr';
    else if (tok.startsWith('pto.')) cls = 'syn-op';
    else if (/^\d/.test(tok)) cls = 'syn-num';
    else cls = 'syn-kw';
    out += `<span class="${cls}">${escHtml(tok)}</span>`;
    last = tokRe.lastIndex;
  }
  if (last < code.length) out += escHtml(code.slice(last));
  if (cm) out += `<span class="syn-cm">${escHtml(cm)}</span>`;
  return out || '&nbsp;';
}

function highlightBash(line) {
  const trimmed = line.trim();
  if (trimmed.startsWith('#')) return `<span class="syn-cm">${escHtml(line)}</span>`;
  const tokRe = /("[^"]*"|'[^']*'|`[^`]*`|\$[A-Za-z0-9_{}]+|--?[A-Za-z0-9_-]+(?:=[^\s\\]+)?|\b(?:ptoas|pto-test-opt|bisheng|pip|python3|pytest|cmake|bash|g\+\+|git|llvm-lit|export|cd)\b)/g;
  let out = '', last = 0, m;
  while ((m = tokRe.exec(line)) !== null) {
    if (m.index > last) out += escHtml(line.slice(last, m.index));
    const tok = m[0];
    let cls = '';
    if (tok[0] === '"' || tok[0] === "'") cls = 'syn-str';
    else if (tok[0] === '$') cls = 'syn-ssa';
    else if (tok[0] === '-') cls = 'syn-attr';
    else cls = 'syn-fn';
    out += `<span class="${cls}">${escHtml(tok)}</span>`;
    last = tokRe.lastIndex;
  }
  if (last < line.length) out += escHtml(line.slice(last));
  return out || '&nbsp;';
}

function renderCodeLines(text, lang, hlLineIdx = -1) {
  const hl = lang === 'cpp' ? highlightCpp : (lang === 'bash' ? highlightBash : (lang === 'py' ? highlightPython : highlightPto));
  return String(text || '').split('\n').map((line, i) =>
    `<div class="code-ln${i === hlLineIdx ? ' is-hl' : ''}"><span class="code-lno">${i + 1}</span><span class="code-ltxt">${hl(line)}</span></div>`
  ).join('');
}

function copyText(text, btn, okText = '✓ 已复制') {
  const done = () => {
    if (!btn) return;
    const prev = btn.textContent;
    btn.textContent = okText;
    btn.classList.add('copied');
    setTimeout(() => { btn.textContent = prev; btn.classList.remove('copied'); }, 1500);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
  } else {
    fallbackCopy(text, done);
  }
}

function fallbackCopy(text, cb) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); } catch (_) {}
  document.body.removeChild(ta);
  if (cb) cb();
}

function renderInlineMd(text) {
  return escHtml(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

// Static Pages serves the editable JSON directly. A failed group must not hide its siblings.
async function loadGuideCatalogs(kind, groups) {
  const base = document.body.dataset.root;
  const pairs = await Promise.all(groups.map(async group => {
    const path = `content/${kind}/${group}.json`;
    try {
      const response = await fetch(base + path, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return [group, await response.json()];
    } catch (error) {
      console.error(path, error);
      const notice = document.createElement('p');
      notice.className = 'callout warn no-term-link';
      notice.textContent = `部分内容加载失败，请刷新重试（${path}）。`;
      document.querySelector('main')?.prepend(notice);
      return [group, {}];
    }
  }));
  return Object.fromEntries(pairs);
}
