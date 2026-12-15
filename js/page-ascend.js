// Dedicated Ascend EmitC Backend Page Controller
// (5 Precision Sims: A2/A3 Arch, A5 Arch, 32B Align, PlanMemory/PingPong, 4-Mode Sync + 118-Op Workbench + 3 Labs)
'use strict';

const ASIM_W = 900;
const ASIM_H = 436;
const ARCH_W = 920;
const A3_H = 592;
const A5_H = 640;
const SYNC_W = 920;
const SYNC_H = 496;

// =========================================================================
// SHARED HARDWARE DIAGRAM DRAWING PRIMITIVES
// =========================================================================
function drawOrthoPath(ctx, pts, color, lw = 1.8, dashed = false, arrowEnd = true) {
  if (!pts || pts.length < 2) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lw;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (dashed) ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();
  ctx.setLineDash([]);
  if (arrowEnd) {
    const a = pts[pts.length - 2];
    const b = pts[pts.length - 1];
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const hl = 6.8;
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - hl * Math.cos(ang - 0.44), b.y - hl * Math.sin(ang - 0.44));
    ctx.lineTo(b.x - hl * Math.cos(ang + 0.44), b.y - hl * Math.sin(ang + 0.44));
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function pointOnPoly(pts, t) {
  const segs = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const dx = pts[i + 1].x - pts[i].x;
    const dy = pts[i + 1].y - pts[i].y;
    const len = Math.hypot(dx, dy);
    segs.push({ a: pts[i], b: pts[i + 1], len });
    total += len;
  }
  if (total === 0) return pts[0];
  let d = Math.max(0, Math.min(1, t)) * total;
  for (const s of segs) {
    if (d <= s.len || s === segs[segs.length - 1]) {
      const f = s.len > 0 ? Math.max(0, Math.min(1, d / s.len)) : 0;
      return { x: s.a.x + (s.b.x - s.a.x) * f, y: s.a.y + (s.b.y - s.a.y) * f };
    }
    d -= s.len;
  }
  return pts[pts.length - 1];
}

function drawPathPacket(ctx, pts, progress, color, label, opts = {}) {
  const th = T();
  const clamped = Math.max(0, Math.min(1, progress));
  const e = easeInOut(clamped);
  const r = opts.radius || 4.8;
  ctx.save();
  for (let i = 0; i < 6; i++) {
    const tt = Math.max(0, e - i * 0.025);
    const pt = pointOnPoly(pts, tt);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, Math.max(1.6, r - i * 0.55), 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.globalAlpha = (1 - i / 6) * 0.55;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const head = pointOnPoly(pts, e);
  ctx.beginPath();
  ctx.arc(head.x, head.y, r, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = color;
  ctx.stroke();

  if (label) {
    const maxW = (ctx.canvas.width / DPR) - 6;
    const tw = Math.max(46, label.length * 6.5 + 14);
    const lx = Math.max(tw / 2 + 6, Math.min(maxW - tw / 2, head.x));
    const ly = opts.labelBelow ? head.y + 18 : Math.max(22, head.y - 18);
    rrect(ctx, lx - tw / 2, ly - 9, tw, 18, 5, th.pillBg, color, 1.2);
    txt(ctx, label, lx, ly, th.pillInk, 9.6, 'center', '700', true);
  }
  ctx.restore();
}

function drawUnitBadge(ctx, cx, cy, text, col, fill, w = 48, h = 18) {
  rrect(ctx, cx - w / 2, cy - h / 2, w, h, 4.5, fill, col, 1.25);
  txt(ctx, text, cx, cy + 0.5, col, 8.8, 'center', '800', true);
}

function drawDiamond(ctx, cx, cy, rx, ry, fill, stroke, text, textColor) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, cy - ry);
  ctx.lineTo(cx + rx, cy);
  ctx.lineTo(cx, cy + ry);
  ctx.lineTo(cx - rx, cy);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  txt(ctx, text, cx, cy + 0.5, textColor, 9.2, 'center', '800');
  ctx.restore();
}

function drawLegend(ctx, xRight, y, items) {
  const th = T();
  let x = xRight;
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    const tw = it.label.length * 9.5 + (it.kind === 'line' ? 28 : 20);
    x -= tw;
    if (it.kind === 'line') {
      ctx.save();
      ctx.strokeStyle = it.color;
      ctx.lineWidth = 2;
      if (it.dashed) ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 18, y);
      ctx.stroke();
      ctx.restore();
      txt(ctx, it.label, x + 22, y + 0.5, th.muted, 9.2, 'left', '700');
    } else {
      rrect(ctx, x, y - 5.5, 11, 11, 3, it.fill, it.color, 1.3);
      txt(ctx, it.label, x + 15, y + 0.5, th.muted, 9.2, 'left', '700');
    }
    x -= 8;
  }
}

// =========================================================================
// SHARED OPERATOR STEPPER & SYNC VISUALIZATION HELPERS (SIM A1 / SIM A2)
// =========================================================================
const OP_CYCLE_SEC = 8.5;

function drawSyncCallout(ctx, cx, cy, text, col, fill, w = 138, h = 20) {
  const maxW = (ctx.canvas.width / DPR) - 8;
  const x = Math.max(8, Math.min(maxW - w, cx - w / 2));
  const y = Math.max(36, cy - h / 2);
  rrect(ctx, x, y, w, h, 5.5, fill, col, 1.6);
  txt(ctx, text, x + w / 2, y + h / 2 + 0.5, col, 8.8, 'center', '800', true);
}

function drawQueueBox(ctx, x, y, w, h, label, state, tag) {
  const th = T();
  let fill = th.panel2, stroke = th.panelBorder, tc = th.ink2, lw = 1.2;
  if (state === 'run') { fill = th.greenFill; stroke = th.green; tc = th.greenText; lw = 1.7; }
  else if (state === 'wait') { fill = th.amberFill; stroke = th.amber; tc = th.amberText; lw = 1.7; }
  else if (state === 'stall') { fill = th.roseFill; stroke = th.rose; tc = th.roseText; lw = 1.8; }
  else if (state === 'sync') { fill = th.violetFill; stroke = th.violet; tc = th.violetText; lw = 1.7; }
  rrect(ctx, x, y, w, h, 6, fill, stroke, lw);
  if (tag) {
    txt(ctx, label, x + 8, y + h / 2 + 0.5, tc, 8.8, 'left', '700');
    txt(ctx, tag, x + w - 7, y + h / 2 + 0.5, tc, 8.2, 'right', '800', true);
  } else {
    txt(ctx, label, x + w / 2, y + h / 2 + 0.5, tc, 9.3, 'center', '700');
  }
}

function getStepRects(steps, y) {
  const totalW = ARCH_W - 36;
  const gap = 8;
  const w = (totalW - gap * (steps.length - 1)) / steps.length;
  return steps.map((s, i) => ({
    id: `step_${i}`,
    stepIdx: i,
    x: 18 + i * (w + gap),
    y,
    w,
    h: 40,
    title: s.title,
    sync: s.sync,
    desc: s.desc
  }));
}

function drawStepBar(ctx, y, steps, activeIdx, localU, accentCol, accentFill, accentText) {
  const th = T();
  const rects = getStepRects(steps, y);
  rects.forEach((r, i) => {
    const isAct = i === activeIdx;
    const isDone = i < activeIdx;
    const bg = isAct ? accentFill : (isDone ? th.panel2 : th.panel);
    const bd = isAct ? accentCol : (isDone ? th.panelBorder : th.panelBorder);
    rrect(ctx, r.x, r.y, r.w, r.h, 7, bg, bd, isAct ? 1.8 : 1.1);
    txt(ctx, r.title, r.x + r.w / 2, r.y + 13.5, isAct ? accentText : (isDone ? th.ink2 : th.muted), 9.3, 'center', isAct ? '800' : '700');
    txt(ctx, r.sync, r.x + r.w / 2, r.y + 28.5, isAct ? accentCol : th.muted, 8.2, 'center', '700', true);
    if (isAct) {
      const pw = Math.max(6, (r.w - 10) * Math.max(0, Math.min(1, localU)));
      rrect(ctx, r.x + 5, r.y + r.h - 4.5, pw, 2.5, 1.2, accentCol, null, 0);
    }
  });
}

const STEP_GLYPHS = ['①', '②', '③', '④', '⑤'];
const simIrLastStep = {};
const simIrRawText = {};

function renderSimIrPanel(cfg) {
  const body = document.getElementById(cfg.bodyId);
  const titleEl = document.getElementById(cfg.titleId);
  if (!body || !cfg.irDef) return;
  if (titleEl) titleEl.textContent = cfg.irDef.title;
  simIrRawText[cfg.bodyId] = cfg.irDef.lines.map(r => r[0]).join('\n');
  simIrLastStep[cfg.bodyId] = -2;

  body.innerHTML = cfg.irDef.lines.map(([code, st]) => {
    const isStatic = st < 0;
    const glyph = isStatic ? '·' : STEP_GLYPHS[st];
    return `<button type="button" class="sim-ir-line${isStatic ? ' is-static' : ''}" data-ir-step="${st}"><span class="sim-ir-step">${glyph}</span><span class="sim-ir-code">${highlightPto(code)}</span></button>`;
  }).join('');

  body.querySelectorAll('.sim-ir-line:not(.is-static)').forEach(btn => {
    btn.addEventListener('click', () => {
      const st = parseInt(btn.getAttribute('data-ir-step'), 10);
      const c = canvases[cfg.canvasId];
      if (c) c.t = (st + 0.15) * (OP_CYCLE_SEC / 5);
      if (cfg.onSelectStep) cfg.onSelectStep(st);
      if (cfg.steps && cfg.steps[st]) {
        const info = document.getElementById(cfg.infoId);
        if (info) info.innerHTML = cfg.steps[st].desc;
      }
      redrawAllCanvases();
    });
  });
}

function initSimSplitter(splitId, storageKey, defaultPct = 60.5) {
  const split = document.getElementById(splitId);
  if (!split) return;
  const handle = split.querySelector('.sim-splitter');
  const badge = split.querySelector('.sim-splitter-badge');
  if (!handle) return;

  const clampPct = pct => {
    const rect = split.getBoundingClientRect();
    let minPct = 32;
    let maxPct = 78;
    if (rect.width > 640) {
      minPct = Math.max(30, (320 / rect.width) * 100);
      maxPct = Math.min(80, ((rect.width - 260) / rect.width) * 100);
      if (minPct > maxPct) { minPct = 50; maxPct = 50; }
    }
    return Math.max(minPct, Math.min(maxPct, pct));
  };

  let currentPct = defaultPct;
  const applyPct = (pct, persist = false) => {
    currentPct = clampPct(pct);
    split.style.setProperty('--sim-left', `${currentPct.toFixed(2)}%`);
    const leftInt = Math.round(currentPct);
    const rightInt = 100 - leftInt;
    if (badge) badge.textContent = `${leftInt}% / ${rightInt}%`;
    handle.setAttribute('aria-valuenow', String(leftInt));
    handle.setAttribute('aria-valuemin', '30');
    handle.setAttribute('aria-valuemax', '80');
    if (persist) {
      try { localStorage.setItem(storageKey, currentPct.toFixed(2)); } catch (_) {}
    }
  };

  // Restore saved ratio if available
  try {
    const saved = parseFloat(localStorage.getItem(storageKey));
    if (!Number.isNaN(saved) && saved >= 25 && saved <= 85) {
      applyPct(saved, false);
    } else {
      applyPct(defaultPct, false);
    }
  } catch (_) {
    applyPct(defaultPct, false);
  }

  let dragging = false;
  let activePointerId = null;

  const onPointerMove = e => {
    if (!dragging || (activePointerId !== null && e.pointerId !== activePointerId)) return;
    const rect = split.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((e.clientX - rect.left) / rect.width) * 100;
    applyPct(pct, false);
  };

  const stopDrag = e => {
    if (!dragging) return;
    if (activePointerId !== null && e && e.pointerId !== undefined && e.pointerId !== activePointerId) return;
    dragging = false;
    split.classList.remove('is-dragging');
    document.body.classList.remove('sim-resizing');
    try {
      if (activePointerId !== null && handle.hasPointerCapture(activePointerId)) {
        handle.releasePointerCapture(activePointerId);
      }
    } catch (_) {}
    activePointerId = null;
    applyPct(currentPct, true);
  };

  handle.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    dragging = true;
    activePointerId = e.pointerId;
    split.classList.add('is-dragging');
    document.body.classList.add('sim-resizing');
    try { handle.setPointerCapture(e.pointerId); } catch (_) {}
  });
  handle.addEventListener('pointermove', onPointerMove);
  handle.addEventListener('pointerup', stopDrag);
  handle.addEventListener('pointercancel', stopDrag);
  window.addEventListener('blur', () => stopDrag());

  // Double-click restores default ratio
  handle.addEventListener('dblclick', () => {
    applyPct(defaultPct, true);
  });

  // Keyboard accessibility
  handle.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); applyPct(currentPct - 2.5, true); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); applyPct(currentPct + 2.5, true); }
    else if (e.key === 'Home' || e.key === 'Enter' || e.key === '0') { e.preventDefault(); applyPct(defaultPct, true); }
  });
}

function syncSimIrStep(bodyId, stepIdx) {
  if (simIrLastStep[bodyId] === stepIdx) return;
  simIrLastStep[bodyId] = stepIdx;
  const body = document.getElementById(bodyId);
  if (!body) return;
  let firstActive = null;
  let lastActive = null;
  body.querySelectorAll('.sim-ir-line').forEach(el => {
    const st = parseInt(el.getAttribute('data-ir-step'), 10);
    const active = st === stepIdx;
    el.classList.toggle('is-active', active);
    if (active) {
      if (!firstActive) firstActive = el;
      lastActive = el;
    }
  });
  // Container-only scroll so outer page never jumps
  if (firstActive && lastActive && body.scrollHeight > body.clientHeight + 2) {
    const top = firstActive.offsetTop;
    const bottom = lastActive.offsetTop + lastActive.offsetHeight;
    if (top < body.scrollTop + 8) {
      body.scrollTop = Math.max(0, top - 10);
    } else if (bottom > body.scrollTop + body.clientHeight - 8) {
      body.scrollTop = Math.min(body.scrollHeight - body.clientHeight, bottom - body.clientHeight + 10);
    }
  }
}

const A3_IRS = {
  softmax: {
    title: 'EQUIVALENT PTO IR · SOFTMAX (A3)',
    lines: [
      ['// A2/A3 Softmax: UB-to-UB + EventID/Barrier', -1],
      ['%ub_x = pto.alloc_tile : !pto.tile_buf<vec, 32x64xf32>', -1],
      ['%rmax = pto.alloc_tile : !pto.tile_buf<vec, 32x1xf32, blayout=col_major>', -1],
      ['%rsum = pto.alloc_tile : !pto.tile_buf<vec, 32x1xf32, blayout=col_major>', -1],
      ['%ub_y = pto.alloc_tile : !pto.tile_buf<vec, 32x64xf32>', -1],
      ['// ① MTE2 搬入 X→UB + RAW EventID0', 0],
      ['pto.tload ins(%gm_x) outs(%ub_x)', 0],
      ['pto.set_flag[<PIPE_MTE2>, <PIPE_V>, <EVENT_ID0>]', 0],
      ['pto.wait_flag[<PIPE_MTE2>, <PIPE_V>, <EVENT_ID0>]', 0],
      ['// ② UB-to-UB 归约与减法（须 pipe_barrier）', 1],
      ['pto.trowmax ins(%ub_x) outs(%rmax)', 1],
      ['pto.barrier <PIPE_V>', 1],
      ['pto.trowexpandsub ins(%ub_x, %rmax) outs(%ub_x)', 1],
      ['// ③ texp/rowsum/div（每步落 UB）+ 发 E1', 2],
      ['pto.barrier <PIPE_V>', 2],
      ['pto.texp ins(%ub_x) outs(%ub_x)', 2],
      ['pto.barrier <PIPE_V>', 2],
      ['pto.trowsum ins(%ub_x) outs(%rsum)', 2],
      ['pto.barrier <PIPE_V>', 2],
      ['pto.trowexpanddiv ins(%ub_x, %rsum) outs(%ub_y)', 2],
      ['pto.set_flag[<PIPE_V>, <PIPE_MTE3>, <EVENT_ID1>]', 2],
      ['// ④ MTE3 等 E1 后写出结果 Y→GM', 3],
      ['pto.wait_flag[<PIPE_V>, <PIPE_MTE3>, <EVENT_ID1>]', 3],
      ['pto.tstore ins(%ub_y) outs(%gm_y)', 3],
      ['// ⑤ 显式 WAR EventID2 归还 UB 槽位', 4],
      ['pto.set_flag[<PIPE_MTE3>, <PIPE_MTE2>, <EVENT_ID2>]', 4],
      ['pto.wait_flag[<PIPE_MTE3>, <PIPE_MTE2>, <EVENT_ID2>]', 4]
    ]
  },
  tmatmul: {
    title: 'EQUIVALENT PTO IR · TMATMUL (A3)',
    lines: [
      ['// A2/A3 TMatmul: EventID + Unit Flag (K-loop)', -1],
      ['%l1_a = pto.alloc_tile : !pto.tile_buf<mat, 64x64xf16>', -1],
      ['%l0a  = pto.alloc_tile : !pto.tile_buf<left, 64x64xf16>', -1],
      ['%l0b  = pto.alloc_tile : !pto.tile_buf<right, 64x64xf16>', -1],
      ['%bt   = pto.alloc_tile : !pto.tile_buf<bias, 1x64xf32>', -1],
      ['%l0c  = pto.alloc_tile : !pto.tile_buf<acc, 64x64xf32>', -1],
      ['// ① MTE2 搬入 A/B→L1(512KB) + RAW E0', 0],
      ['pto.tload ins(%gm_a) outs(%l1_a)', 0],
      ['pto.tload ins(%gm_b) outs(%l1_b)', 0],
      ['pto.set_flag[<PIPE_MTE2>, <PIPE_MTE1>, <EVENT_ID0>]', 0],
      ['// ② MTE1 搬入 L0A/L0B/BT(1KB) + RAW E1', 1],
      ['pto.wait_flag[<PIPE_MTE2>, <PIPE_MTE1>, <EVENT_ID0>]', 1],
      ['pto.tmov ins(%l1_a) outs(%l0a)', 1],
      ['pto.tmov ins(%l1_b) outs(%l0b)', 1],
      ['pto.tmov ins(%l1_bias) outs(%bt)', 1],
      ['pto.set_flag[<PIPE_MTE1>, <PIPE_M>, <EVENT_ID1>]', 1],
      ['// ③ Cube 累加→L0C(128KB) + 置位 Unit Flag', 2],
      ['pto.wait_flag[<PIPE_MTE1>, <PIPE_M>, <EVENT_ID1>]', 2],
      ['pto.tmatmul.bias ins(%l0a, %l0b, %bt) outs(%l0c)', 2],
      ['// Unit Flag M→FIX (check_and_set)：2-bit 硬件控制域', 2],
      ['// ④ FixPipe 融合 FP(2KB) 写出并清零 Unit Flag', 3],
      ['pto.tstore ins(%l0c) outs(%gm_c)  // PIPE_FIX (check_and_clear)', 3],
      ['// ⑤ K-loop WAR：释放 L0A/L0B 供下轮预取', 4],
      ['pto.set_flag[<PIPE_M>, <PIPE_MTE1>, <EVENT_ID2>]', 4],
      ['pto.wait_flag[<PIPE_M>, <PIPE_MTE1>, <EVENT_ID2>]', 4]
    ]
  },
  attention: {
    title: 'EQUIVALENT PTO IR · FLASHATTENTION (A3)',
    lines: [
      ['// A2/A3 FlashAttention: L2G2L GM FIFO + FFTS+', -1],
      ['// ① AIC 算 Q@Kᵀ；同时 AIV wait_flag_dev 整核冻结', 0],
      ['pto.section.cube {', 0],
      ['  pto.tmatmul ins(%l0a_q, %l0b_k) outs(%l0c_s)', 0],
      ['  // ② 无 L0C→UB：FixPipe 强制写回 GM RingFIFO', 1],
      ['  pto.tstore ins(%l0c_s) outs(%gm_fifo_s) // L2G2L', 1],
      ['  // ③ FFTS+ mode2 (ID=0) 广播唤醒 AIV0 + AIV1', 2],
      ['  // ffts_cross_core_sync<PIPE_FIX>(mode=2, id=0)', 2],
      ['}', 2],
      ['pto.section.vector {', 3],
      ['  // ④ wait_flag_dev(0) 解冻后：拉 S→Softmax→写 GM', 3],
      ['  pto.tload ins(%gm_fifo_s) outs(%ub_s)', 3],
      ['  pto.set_flag[<PIPE_MTE2>, <PIPE_V>, <EVENT_ID0>]', 3],
      ['  pto.wait_flag[<PIPE_MTE2>, <PIPE_V>, <EVENT_ID0>]', 3],
      ['  pto.trowmax ins(%ub_s) outs(%rmax)', 3],
      ['  pto.barrier <PIPE_V>', 3],
      ['  pto.texp ins(%ub_s) outs(%ub_p) // + sub/sum/div', 3],
      ['  pto.set_flag[<PIPE_V>, <PIPE_MTE3>, <EVENT_ID1>]', 3],
      ['  pto.wait_flag[<PIPE_V>, <PIPE_MTE3>, <EVENT_ID1>]', 3],
      ['  pto.tstore ins(%ub_p) outs(%gm_fifo_p) // 2× GM!', 3],
      ['  // ⑤ FFTS+ (ID=1) 归约唤醒 AIC 重新拉 P 算 P@V', 4],
      ['  // ffts_cross_core_sync<PIPE_MTE3>(mode=2, id=1)', 4],
      ['}', 4],
      ['pto.section.cube {', 4],
      ['  pto.tload ins(%gm_fifo_p) outs(%l1_p) // 回读 GM', 4],
      ['  pto.tmatmul ins(%l0a_p, %l0b_v) outs(%l0c_o)', 4],
      ['}', 4]
    ]
  }
};

const A5_IRS = {
  softmax: {
    title: 'EQUIVALENT PTO IR · SOFTMAX (A5)',
    lines: [
      ['// A5 Softmax: 32-VReg 融合 + BufID + mem_bar', -1],
      ['%ub_x = pto.alloc_tile : !pto.tile_buf<vec, 32x64xf32>', -1],
      ['%ub_y = pto.alloc_tile : !pto.tile_buf<vec, 32x64xf32>', -1],
      ['// ① MTE2 凭硬件 BufID B0 搬入 X→UB 并移交 V', 0],
      ['pto.get_buf["PIPE_MTE2", 0, 0]', 0],
      ['pto.tload ins(%gm_x) outs(%ub_x)', 0],
      ['pto.rls_buf["PIPE_MTE2", 0, 0]', 0],
      ['// ② Vector 取 B0，通过 vlds 载入 32×256B VReg', 1],
      ['pto.get_buf["PIPE_V", 0, 0]', 1],
      ['pto.strict_vecscope {', 1],
      ['  %vx = pto.vlds %ptr_x : !pto.vreg<64xf32>', 1],
      ['  // ③ 全链融合驻留 VReg↔SIMD（0 UB 写回·免 barrier）', 2],
      ['  %vm  = pto.vcgmax %vx          : !pto.vreg<64xf32>', 2],
      ['  %vs  = pto.vsub %vx, %vm       : !pto.vreg<64xf32>', 2],
      ['  %ve  = pto.vexp %vs            : !pto.vreg<64xf32>', 2],
      ['  %vsm = pto.vcgadd %ve          : !pto.vreg<64xf32>', 2],
      ['  %vy  = pto.vdiv %ve, %vsm      : !pto.vreg<64xf32>', 2],
      ['  // ④ 仅最终 Y 经 vsts 写回 UB + mem_bar 保序', 3],
      ['  pto.vsts %vy, %ptr_y : !pto.vreg<64xf32>', 3],
      ['  pto.mem_bar "VST_VLD"', 3],
      ['}', 3],
      ['pto.rls_buf["PIPE_V", 0, 0]', 3],
      ['// ⑤ MTE3 凭 B0 写出 Y→GM，rls_buf 自动 WAR', 4],
      ['pto.get_buf["PIPE_MTE3", 0, 0]', 4],
      ['pto.tstore ins(%ub_y) outs(%gm_y)', 4],
      ['pto.rls_buf["PIPE_MTE3", 0, 0]', 4]
    ]
  },
  tmatmul: {
    title: 'EQUIVALENT PTO IR · TMATMUL.MX (A5)',
    lines: [
      ['// A5 TMatmul.mx: MXFP8/4 + BufID + Unit Flag', -1],
      ['%l0a = pto.alloc_tile : !pto.tile_buf<left, 64x128xf8E4M3FN>', -1],
      ['%sa  = pto.alloc_tile : !pto.tile_buf<scaling, 64x4x!pto.f8E8M0, blayout=row_major, slayout=row_major, fractal=32>', -1],
      ['%l0b = pto.alloc_tile : !pto.tile_buf<right, 128x64xf8E4M3FN>', -1],
      ['%sb  = pto.alloc_tile : !pto.tile_buf<scaling, 4x64x!pto.f8E8M0, blayout=col_major, slayout=col_major, fractal=32>', -1],
      ['%l0c = pto.alloc_tile : !pto.tile_buf<acc, 64x64xf32>', -1],
      ['// ① MTE2 统一经 L2→L1 搬入数据与 E8M0 (BufID B0)', 0],
      ['pto.get_buf["PIPE_MTE2", 0, 0]', 0],
      ['pto.tload ins(%gm_a) outs(%l1_a)', 0],
      ['pto.tload ins(%gm_sa) outs(%l1_sa)', 0],
      ['pto.rls_buf["PIPE_MTE2", 0, 0]', 0],
      ['// ② MTE1 搬入 L0A(NZ)/L0B(ZN) + ScaleL/R(4KB)', 1],
      ['pto.get_buf["PIPE_MTE1", 0, 0]', 1],
      ['pto.tmov ins(%l1_a) outs(%l0a)', 1],
      ['pto.tmov ins(%l1_sa) outs(%sa)', 1],
      ['pto.tmov ins(%l1_b) outs(%l0b)', 1],
      ['pto.tmov ins(%l1_sb) outs(%sb)', 1],
      ['pto.rls_buf["PIPE_MTE1", 1, 0]', 1],
      ['// ③ Cube MX 原生微缩放乘加→256KB L0C + Unit Flag', 2],
      ['pto.get_buf["PIPE_M", 1, 0]', 2],
      ['pto.tmatmul.mx ins(%l0a, %sa, %l0b, %sb) outs(%l0c)', 2],
      ['// Unit Flag M→FIX (check_and_set)', 2],
      ['// ④ FixPipe 融合 4KB FP Buffer 写出并清零 Unit Flag', 3],
      ['pto.tstore ins(%l0c) outs(%gm_c)  // PIPE_FIX (check_and_clear)', 3],
      ['// ⑤ rls_buf(B1) 自动 WAR · 下轮 K-slice 无缝重叠', 4],
      ['pto.rls_buf["PIPE_M", 1, 0]', 4]
    ]
  },
  attention: {
    title: 'EQUIVALENT PTO IR · FLASHATTENTION (A5)',
    lines: [
      ['// A5 FlashAttention: 片上 L2L 直通 + SC 单流阻塞', -1],
      ['// ① AIC 算 Q@Kᵀ；AIV 仅 V 阻塞，MTE2 并发预取✓', 0],
      ['pto.section.cube {', 0],
      ['  %slot_s = pto.talloc_to_aiv {id = 0 : i32, split = 1 : i32} : !pto.tensor_view<32x64xf32>', 0],
      ['  pto.tmatmul ins(%l0a_q, %l0b_k) outs(%l0c_s)', 0],
      ['  // ② FixPipe L0C→UB 片上直通 (Dual SplitM/N)', 1],
      ['  pto.tpush_to_aiv {id = 0 : i32, split = 1 : i32} // ★ 0× GM!', 1],
      ['}', 1],
      ['pto.section.vector {', 2],
      ['  // ③ SC set_intra_block(sem0)→wait_intra_block(PIPE_V, sem0)', 2],
      ['  %ub_s = pto.tpop_from_aic {id = 0 : i32, split = 1 : i32} : !pto.tensor_view<32x64xf32>', 2],
      ['  // ④ vlds→32×256B VReg 融合 Softmax→vsts+mem_bar', 3],
      ['  pto.strict_vecscope {', 3],
      ['    %vs = pto.vlds %ptr_s : !pto.vreg<64xf32>', 3],
      ['    %ve = pto.vexp %vs    : !pto.vreg<64xf32>', 3],
      ['    %vp = pto.vdiv %ve, %vsum : !pto.vreg<64xf32>', 3],
      ['    pto.vsts %vp, %ptr_p : !pto.vreg<64xf32>', 3],
      ['    pto.mem_bar "VST_VLD"', 3],
      ['  }', 3],
      ['  pto.tfree_from_aic {id = 0 : i32, split = 1 : i32}', 3],
      ['  // ⑤ UB→L1 片上回流(ND→NZ) + SC sem1 算 P@V', 4],
      ['  %slot_p = pto.talloc_to_aic {id = 1 : i32, split = 1 : i32} : !pto.tensor_view<32x64xf16>', 4],
      ['  pto.tpush_to_aic {id = 1 : i32, split = 1 : i32} // ★ 0× GM!', 4],
      ['}', 4],
      ['pto.section.cube {', 4],
      ['  %l1_p = pto.tpop_from_aiv {id = 1 : i32, split = 1 : i32} : !pto.tensor_view<32x64xf16>', 4],
      ['  pto.tmatmul ins(%l0a_p, %l0b_v) outs(%l0c_o)', 4],
      ['  pto.tfree_from_aiv {id = 1 : i32, split = 1 : i32}', 4],
      ['}', 4]
    ]
  }
};

// =========================================================================
// SIM A1: Ascend A2 / A3 Real Operator & Sync Flow
// =========================================================================
let a3Mode = 'softmax';
let a3Sel = null;

const A3_STEPS = {
  softmax: [
    { title: '① MTE2 tload X', sync: 'set_flag(MTE2→V, E0)', desc: '<strong>Softmax 步骤 ①（MTE2 搬入 + RAW 同步）</strong>：AIV <code>PIPE_S</code> 超前发射 <code>tload(X → UB)</code>，随后插入 <code>set_flag(MTE2→V, E0)</code>；<code>Vector</code> 队列在收到 <code>E0</code> 前挂起（<code>WAIT E0</code>），防止读到未就绪数据。' },
    { title: '② trowmax + sub', sync: 'pipe_barrier(PIPE_V)', desc: '<strong>Softmax 步骤 ②（UB-to-UB 归约与减法）</strong>：A3 无 VReg，<code>trowmax</code> 与 <code>trowexpandsub</code> 均直接读写 192KB UB；相邻同管道算子间必须插入 <code>pipe_barrier(PIPE_V)</code> 确保 UB 写后读可见。' },
    { title: '③ texp / sum / div', sync: 'pipe_barrier(V) ×2 + E1', desc: '<strong>Softmax 步骤 ③（多轮 UB 往返 + 写完信号）</strong>：<code>texp → pipe_barrier(V) → trowsum → pipe_barrier(V) → trowexpanddiv</code> 多次往返 UB；最后发 <code>set_flag(V→MTE3, E1)</code> 通知 <code>MTE3</code> 启动写出。' },
    { title: '④ MTE3 tstore Y', sync: 'wait_flag(V→MTE3, E1)', desc: '<strong>Softmax 步骤 ④（MTE3 写回 GM）</strong>：<code>MTE3</code> 收到 <code>E1</code> 后解锁执行 <code>tstore(UB → GM)</code>，将 Softmax 结果 <code>Y</code> 经 L2 写回 Global Memory。' },
    { title: '⑤ WAR 释放 UB', sync: 'set_flag(MTE3→MTE2, E2)', desc: '<strong>Softmax 步骤 ⑤（显式 WAR EventID）</strong>：A3 无硬件 BufID，<code>MTE3</code> 必须显式发反向 <code>set_flag(MTE3→MTE2, E2)</code> 归还 UB 槽位，下一轮 <code>MTE2 tload(X[k+1])</code> 才能安全覆盖（需循环前 Prime / 循环后 Drain）。' }
  ],
  tmatmul: [
    { title: '① MTE2 搬入 L1', sync: 'set_flag(MTE2→MTE1, E0)', desc: '<strong>TMatmul 步骤 ①（GM/L2 → L1 512KB）</strong>：<code>MTE2</code> 搬入左矩阵 <code>A</code>、右矩阵 <code>B</code> 至 L1（ND→NZ），完成后发 <code>set_flag(MTE2→MTE1, E0)</code> 解除 <code>MTE1</code> 队列等待。' },
    { title: '② MTE1→L0A/B+BT', sync: 'set_flag(MTE1→M, E1)', desc: '<strong>TMatmul 步骤 ②（L1 → L0A/L0B/BT）</strong>：<code>MTE1</code> 将分形块搬入 <code>L0A (64KB ZZ)</code>、<code>L0B (64KB ZN)</code> 与 <code>BT (1KB Bias)</code>，完成后发 <code>set_flag(MTE1→M, E1)</code> 唤醒 Cube。' },
    { title: '③ Cube 矩阵乘加', sync: 'Unit Flag M→FIX (SET)', desc: '<strong>TMatmul 步骤 ③（PIPE_M 累加至 L0C）</strong>：<code>Cube 16×16×16</code> 执行 <code>tmatmul.acc</code> 累加至 <code>L0C (128KB FP32)</code>，结束后翻转硬件 <strong>1-bit Unit Flag (SET)</strong> 通知 FixPipe（替代双 EventID）。' },
    { title: '④ FixPipe 写出', sync: 'Unit Flag FIX→M (CLR)', desc: '<strong>TMatmul 步骤 ④（FixPipe 随路融合写出）</strong>：<code>FixPipe</code> 消费 <code>Unit Flag</code> 并读取 <code>FP (2KB)</code> 随路量化/NZ→ND 写回 L2/GM，完成后清零 <strong>Unit Flag (CLR)</strong> 自动放行下一块累加。' },
    { title: '⑤ K-loop WAR', sync: 'set_flag(M→MTE1, E2)', desc: '<strong>TMatmul 步骤 ⑤（K 维循环 WAR 复用）</strong>：<code>Cube</code> 消费完 <code>L0A/L0B</code> 后发 <code>set_flag(M→MTE1, E2)</code>，<code>MTE1</code> 立刻预取下一 K 切片与当前写出重叠。' }
  ],
  attention: [
    { title: '① AIC 算 Q@Kᵀ', sync: '⚠ AIV SU 整核停顿', desc: '<strong>FlashAttention 步骤 ①（AIC 算 Q@Kᵀ · AIV 整核阻塞）</strong>：AIC 执行 <code>Q @ Kᵀ → L0C(S)</code>；同时 AIV 执行 <code>wait_flag_dev(0)</code> 等待跨核信号，<strong>整个 AIV Scalar SU 冻结</strong>（MTE2/V/MTE3 全停顿！）。' },
    { title: '② FixPipe→GM FIFO', sync: 'L2G2L 绕道显存', desc: '<strong>FlashAttention 步骤 ②（L2G2L 强制绕道 GM）</strong>：由于 A3 <strong>无片上 L0C→UB 直通</strong>，AIC 必须经 FixPipe 将中间注意力分数 <code>S = QKᵀ</code> 写回 <code>GM RingFIFO</code>。' },
    { title: '③ FFTS+ 广播唤醒', sync: 'ffts_cross_core mode2', desc: '<strong>FlashAttention 步骤 ③（FFTS+ C→V 硬件广播）</strong>：AIC 发 <code>ffts_cross_core_sync(mode2, ID=0)</code> 广播信号同时唤醒 <code>AIV0 + AIV1</code>，AIV SU 解冻恢复发射。' },
    { title: '④ AIV Softmax→GM', sync: 'E0 + barrier(V) + MTE3', desc: '<strong>FlashAttention 步骤 ④（拉回 UB 算 Softmax 再写 GM）</strong>：AIV 用 <code>MTE2</code> 从 <code>GM FIFO</code> 拉入 <code>S→UB</code>，UB-to-UB 算 <code>P = Softmax(S)</code>（插 <code>pipe_barrier(V)</code>），再用 <code>MTE3</code> 把 <code>P</code> 写回 <code>GM FIFO</code>。' },
    { title: '⑤ FFTS+ V→C & P@V', sync: '2× GM 往返完成', desc: '<strong>FlashAttention 步骤 ⑤（再次经 GM 回流算 P@V）</strong>：AIV 发 <code>FFTS+ (ID=1)</code> 归约唤醒 AIC，AIC <code>MTE2</code> 从 <code>GM FIFO</code> 重新拉取 <code>P → L1 → L0A</code> 执行 <code>P @ V</code>（整轮经历 <strong>2 次 GM 往返</strong>）。' }
  ]
};

const A3_BOXES = [
  { id: 'gm', x: 18, y: 50, w: 62, h: 452, desc: '<strong>Global Memory（HBM / DDR）</strong>：全芯片所有 AI Core 共享的外部高带宽显存。AIV/AIC 访问 GM 除大块张量走 <code>MTE2 / MTE3 / FixPipe</code> 外，标量核也可经 <code>DCache</code> 直接读写小块标量/控制数据（写后需 <code>dcci + dsb</code> 刷出全局可见）。A2/A3 上 AIC 与 AIV 无片上直通，FlashAttention 须经 GM RingFIFO（<code>L2G2L</code>）中转。' },
  { id: 'l2', x: 94, y: 50, w: 58, h: 452, desc: '<strong>L2 Cache（片上共享二级缓存）</strong>：位于 GM 与所有 AIC/AIV 核之间，缓存高频访问的权重、输入张量、Scalar <code>DCache</code> 读写行以及 L2G2L 跨核 RingFIFO 槽位，显著降低 HBM 带宽压力。' },
  { id: 'l1', x: 286, y: 88, w: 94, h: 96, desc: '<strong>L1 Buffer（512 KB · <code>loc=mat</code> · <code>__cbuf__</code>）</strong>：AIC 一级片上矩阵缓存，32B 对齐，推荐 FRACTAL_NZ 排布。MTE2 从 L2/GM 搬入（支持 ND→NZ），同时支持 FixPipe 将 L0C 写回 L1（<code>TMovCcToCb</code>）。' },
  { id: 'l0a', x: 462, y: 68, w: 104, h: 32, desc: '<strong>L0A Buffer（64 KB · <code>loc=left</code> · <code>__ca__</code>）</strong>：Cube 左矩阵输入缓存，512B 对齐，ZZ 分形。在 A2/A3 上既可经 <code>MTE1</code> 从 L1 搬入，也保留了 <code>MTE2</code> 从 L2/GM 直连通路。' },
  { id: 'l0b', x: 462, y: 106, w: 104, h: 30, desc: '<strong>L0B Buffer（64 KB · <code>loc=right</code> · <code>__cb__</code>）</strong>：Cube 右矩阵输入缓存，512B 对齐，ZN 分形。由 <code>MTE1</code> 从 L1（或 <code>MTE2</code> 从 L2/GM）加载。' },
  { id: 'bt', x: 462, y: 142, w: 104, h: 23, desc: '<strong>BT Buffer（BiasTable · 1 KB · <code>loc=bias</code>）</strong>：存放矩阵乘偏置（Bias）的专用小缓存，64B 对齐，由 <code>MTE1</code> 从 L1 搬入后直接馈送给 Cube 累加器。' },
  { id: 'fp', x: 462, y: 171, w: 104, h: 23, desc: '<strong>FP Buffer（FixPipe Buffer · 2 KB · <code>loc=scaling</code>）</strong>：存放随路量化/反量化 Scale 参数，128B 对齐，由 <code>FixPipe</code> 从 L1 搬入并在 L0C 写出时实时生效。' },
  { id: 'cube', x: 598, y: 72, w: 76, h: 110, desc: '<strong>Cube 计算阵列（<code>PIPE_M</code>）</strong>：16×16×16 脉动矩阵乘单元，支持 FP16 / BF16 / INT8 / FP32 乘加（A2/A3 不支持 FP8/FP4 与 OCP MX），单周期完成数千次 MAC 并累加到 L0C。' },
  { id: 'l0c', x: 706, y: 82, w: 108, h: 76, desc: '<strong>L0C Buffer（128 KB · <code>loc=acc</code> · <code>__cc__</code>）</strong>：64B 对齐，存放 FP32/INT32 高精度矩阵乘累加结果。经 <code>FixPipe</code> 融合量化/ReLU/NZ→ND 写回 L1 或 L2/GM；<strong>A2/A3 无 L0C→UB 直通</strong>。' },
  { id: 'aic_dcache', x: 286, y: 224, w: 76, h: 28, desc: '<strong>AIC Scalar DCache（双向 R/W）</strong>：AIC 标量核访问 L2/GM 的私有数据缓存，支持读写标量参数、Tiling 元数据与同步计数；写入后需通过 <code>dcci</code>（数据缓存清刷/失效）+ <code>dsb</code> 保证写回 L2/GM 对外可见。' },
  { id: 'aic_scalar', x: 402, y: 230, w: 86, h: 52, desc: '<strong>AIC Scalar 调度单元（<code>PIPE_S</code>）</strong>：从 ICache 取指、经 <code>DCache</code> 双向读写 L2/GM 标量数据（不经 UB/L1），独立负责循环控制、地址计算，并向 <code>Cube / FixPipe / MTE1 / MTE2</code> 四条硬件指令序列异步发射指令。' },
  { id: 'ub', x: 286, y: 348, w: 276, h: 52, desc: '<strong>Unified Buffer（UB · 192 KB · <code>loc=vec</code> · <code>__ubuf__</code>）</strong>：AIV 向量核片上 SRAM，由 <strong>16 Bank Group × 3 Bank × 4KB</strong> 组成，32B 对齐。Softmax 等向量算子的所有输入、中间结果与输出都必须驻留 UB，由 <code>MTE2 / MTE3</code> 批量往返 GM。' },
  { id: 'vec', x: 628, y: 348, w: 256, h: 52, desc: '<strong>AIV Vector 单元（<code>PIPE_V</code> · UB-to-UB SIMD）</strong>：A2/A3 <strong>没有向量寄存器文件</strong>，每条向量指令（256B/repeat，64-lane mask）直接从 UB 读源操作数并将结果写回 UB，同管道写后读需 <code>pipe_barrier(PIPE_V)</code>。' },
  { id: 'aiv_dcache', x: 286, y: 418, w: 76, h: 28, desc: '<strong>AIV Scalar DCache（双向 R/W · 另一条 AIV↔GM 通路）</strong>：除了大块张量走的 <code>MTE2 / MTE3</code> 外，AIV <code>Scalar</code> 可直接通过 <code>DCache</code> 读写 GM（如写 SDMA 64B SQE 任务单、同步标志位与小块标量参数），完全不经过 UB；写后须执行 <code>dcci + dsb</code> 刷盘，确保外部硬件引擎或其它核读到最新值。' },
  { id: 'aiv_scalar', x: 402, y: 424, w: 86, h: 52, desc: '<strong>AIV Scalar 调度单元（<code>PIPE_S</code>）</strong>：与 AIC 完全独立的标量核（1 AIC 配 2 个 AIV），一方面向 <code>Vector / MTE2 / MTE3</code> 三条指令序列发射指令，另一方面可通过 <code>DCache</code> 直接读写 L2/GM（配合 <code>dcci + dsb</code>）；跨核同步时 <code>wait_flag_dev</code> 会阻塞整个 SU。' },
  { id: 'ffts', x: 748, y: 454, w: 136, h: 28, desc: '<strong>FFTS+ 跨核同步（A2/A3 <code>mode2</code>）</strong>：AIC 用 <code>ffts_cross_core_sync</code> 一次广播同时唤醒 AIV0 + AIV1（需先设 <code>set_ffts_base_addr</code>）；AIV 执行 <code>wait_flag_dev</code> 时<strong>整核 SU 停顿</strong>（MTE2/V/MTE3 全暂停）。' }
];

function drawAscendA3(ctx, t) {
  const th = T();
  drawGridBg(ctx, ARCH_W, A3_H);
  const p = (t % OP_CYCLE_SEC) / OP_CYCLE_SEC;
  const stepIdx = Math.min(4, Math.floor(p * 5));
  const u = (p * 5) - stepIdx;
  syncSimIrStep('a3IrBody', stepIdx);

  const modeTitle = {
    softmax: 'SIM A1 · Ascend A2/A3 — Softmax 向量执行与 EventID / Barrier 同步',
    tmatmul: 'SIM A1 · Ascend A2/A3 — TMatmul 矩阵乘与 EventID / Unit Flag 同步',
    attention: 'SIM A1 · Ascend A2/A3 — FlashAttention (L2G2L + FFTS+ 整核停顿)'
  }[a3Mode];
  txt(ctx, modeTitle, 18, 23, th.blueText, 11.8, 'left', '800', true);
  drawLegend(ctx, ARCH_W - 18, 23, [
    { kind: 'line', color: th.blue, label: '数据流' },
    { kind: 'line', color: th.rose, dashed: true, label: '指令/阻塞' },
    { kind: 'box', color: th.amber, fill: th.amberFill, label: '同步/搬运' },
    { kind: 'box', color: th.green, fill: th.greenFill, label: '运行中' }
  ]);

  const dimAIC = a3Mode === 'softmax';
  const dimAIV = a3Mode === 'tmatmul';

  // Derive live queue states per mode & step
  const qAic = { cube: ['idle', ''], fix: ['idle', ''], mte1: ['idle', ''], mte2: ['idle', ''] };
  const qAiv = { vec: ['idle', ''], mte2: ['idle', ''], mte3: ['idle', ''] };
  let fftsActive = false;

  if (a3Mode === 'softmax') {
    if (stepIdx === 0) { qAiv.mte2 = ['run', 'RUN']; qAiv.vec = ['wait', 'WAIT E0']; }
    else if (stepIdx === 1) { qAiv.vec = ['run', 'BAR(V)']; }
    else if (stepIdx === 2) { qAiv.vec = ['run', 'RUN→E1']; qAiv.mte3 = ['wait', 'WAIT E1']; }
    else if (stepIdx === 3) { qAiv.mte3 = ['run', 'RUN']; }
    else { qAiv.mte3 = ['sync', 'SET E2']; qAiv.mte2 = ['wait', 'WAR E2✓']; }
  } else if (a3Mode === 'tmatmul') {
    if (stepIdx === 0) { qAic.mte2 = ['run', 'RUN']; qAic.mte1 = ['wait', 'WAIT E0']; }
    else if (stepIdx === 1) { qAic.mte1 = ['run', 'RUN']; qAic.cube = ['wait', 'WAIT E1']; }
    else if (stepIdx === 2) { qAic.cube = ['run', 'UFlag↑']; qAic.fix = ['wait', 'WAIT UF']; }
    else if (stepIdx === 3) { qAic.fix = ['run', 'RUN→CLR']; }
    else { qAic.cube = ['sync', 'SET E2']; qAic.mte1 = ['run', 'WAR E2✓']; }
  } else {
    // FlashAttention
    if (stepIdx === 0) {
      qAic.cube = ['run', 'Q@Kᵀ'];
      qAiv.vec = ['stall', 'SU 冻结!']; qAiv.mte2 = ['stall', 'SU 冻结!']; qAiv.mte3 = ['stall', 'SU 冻结!'];
    } else if (stepIdx === 1) {
      qAic.fix = ['run', '→GM FIFO'];
      qAiv.vec = ['stall', 'WAIT ID0']; qAiv.mte2 = ['stall', 'WAIT ID0']; qAiv.mte3 = ['stall', 'WAIT ID0'];
    } else if (stepIdx === 2) {
      fftsActive = true;
      qAic.fix = ['sync', 'FFTS+→'];
      qAiv.mte2 = ['wait', '唤醒 ✓'];
    } else if (stepIdx === 3) {
      qAic.mte2 = ['stall', 'WAIT ID1'];
      qAiv.mte2 = ['run', 'S←GM']; qAiv.vec = ['run', 'Softmax']; qAiv.mte3 = ['run', 'P→GM'];
    } else {
      fftsActive = true;
      qAic.mte2 = ['run', 'P←GM']; qAic.cube = ['run', 'P@V'];
      qAiv.mte3 = ['sync', 'FFTS+↑'];
    }
  }

  // ---- GM & L2 Cache ----
  const selGM = a3Sel === 'gm';
  rrect(ctx, 18, 50, 62, 452, 10, selGM ? th.blueFill : th.panel, th.blue, selGM ? 2.4 : 1.6);
  txt(ctx, 'Global', 49, 240, th.blueText, 11.2, 'center', '800');
  txt(ctx, 'Memory', 49, 257, th.blueText, 11.2, 'center', '800');
  txt(ctx, 'HBM', 49, 276, th.muted, 9.5, 'center', '700', true);
  if (a3Mode === 'attention') {
    const fifoHot = stepIdx === 1 || stepIdx === 3 || stepIdx === 4;
    rrect(ctx, 22, 296, 54, 48, 6, fifoHot ? th.roseFill : th.amberFill, fifoHot ? th.rose : th.amber, fifoHot ? 1.9 : 1.4);
    txt(ctx, 'L2G2L', 49, 311, fifoHot ? th.roseText : th.amberText, 9.0, 'center', '800', true);
    txt(ctx, 'GM FIFO', 49, 325, fifoHot ? th.roseText : th.amberText, 8.2, 'center', '800', true);
    txt(ctx, stepIdx >= 3 ? 'S / P' : 'S=QKᵀ', 49, 337, th.muted, 7.6, 'center', '700', true);
  }

  const selL2 = a3Sel === 'l2';
  rrect(ctx, 94, 50, 58, 452, 10, selL2 ? th.blueFill : th.panel, th.blue, selL2 ? 2.4 : 1.5);
  txt(ctx, 'L2', 123, 256, th.blueText, 11.5, 'center', '800');
  txt(ctx, 'Cache', 123, 273, th.blueText, 11, 'center', '800');

  drawArrow(ctx, 80, 148, 94, 148, th.blue, 1.6);
  drawArrow(ctx, 94, 162, 80, 162, th.blue, 1.6);
  drawArrow(ctx, 80, 366, 94, 366, th.blue, 1.6);
  drawArrow(ctx, 94, 380, 80, 380, th.blue, 1.6);

  // ---- AIC CONTAINER ----
  ctx.save();
  if (dimAIC) ctx.globalAlpha = 0.28;
  rrect(ctx, 174, 50, 728, 256, 12, th.panel, th.panelBorder, 1.5);
  txt(ctx, 'AIC · Cube Core (×1)', 188, 63, th.violetText, 10.6, 'left', '800', true);
  txt(ctx, '无 FP8/FP4 · 8 EventID · 支持 Unit Flag', 888, 63, th.muted, 9.2, 'right', '700', true);

  drawOrthoPath(ctx, [{ x: 152, y: 78 }, { x: 462, y: 78 }], th.blue, 1.4);
  drawUnitBadge(ctx, 232, 78, 'MTE2', th.amberText, th.amberFill, 42, 16);
  drawOrthoPath(ctx, [{ x: 152, y: 132 }, { x: 286, y: 132 }], th.blue, 1.8);
  drawUnitBadge(ctx, 232, 132, 'MTE2', th.amberText, th.amberFill, 42, 16);

  drawOrthoPath(ctx, [{ x: 380, y: 94 }, { x: 462, y: 94 }], th.violet, 1.6);
  drawUnitBadge(ctx, 422, 94, 'MTE1', th.amberText, th.amberFill, 42, 15);
  drawOrthoPath(ctx, [{ x: 380, y: 121 }, { x: 462, y: 121 }], th.violet, 1.6);
  drawUnitBadge(ctx, 422, 121, 'MTE1', th.amberText, th.amberFill, 42, 15);
  drawOrthoPath(ctx, [{ x: 380, y: 153 }, { x: 462, y: 153 }], th.violet, 1.5);
  drawUnitBadge(ctx, 422, 153, 'MTE1', th.amberText, th.amberFill, 42, 15);
  drawOrthoPath(ctx, [{ x: 380, y: 182 }, { x: 462, y: 182 }], th.green, 1.5);
  drawUnitBadge(ctx, 422, 182, 'FixPipe', th.amberText, th.amberFill, 46, 15);

  drawArrow(ctx, 566, 86, 598, 86, th.violet, 1.7);
  drawArrow(ctx, 566, 121, 598, 121, th.violet, 1.7);
  drawArrow(ctx, 566, 153, 598, 153, th.violet, 1.5);
  drawArrow(ctx, 674, 120, 706, 120, th.green, 2.0);

  drawOrthoPath(ctx, [{ x: 760, y: 158 }, { x: 760, y: 204 }, { x: 152, y: 204 }], th.green, 1.8);
  drawOrthoPath(ctx, [{ x: 333, y: 204 }, { x: 333, y: 184 }], th.green, 1.6);
  drawOrthoPath(ctx, [{ x: 514, y: 194 }, { x: 514, y: 204 }], th.green, 1.4, false, false);
  drawUnitBadge(ctx, 648, 204, 'FixPipe', th.amberText, th.amberFill, 50, 16);
  txt(ctx, 'L0C→L1', 358, 195, th.greenText, 8.5, 'left', '700', true);
  txt(ctx, 'L0C→L2/GM', 222, 195, th.greenText, 8.5, 'center', '700', true);

  const box = (id, x, y, w, h, title, sub, col, fill, r = 8) => {
    const sel = a3Sel === id;
    rrect(ctx, x, y, w, h, r, sel ? fill : th.panel2, col, sel ? 2.4 : 1.5);
    if (sub) {
      txt(ctx, title, x + w / 2, y + h / 2 - 7, col, 10.2, 'center', '800', true);
      txt(ctx, sub, x + w / 2, y + h / 2 + 8, th.muted, 8.6, 'center', '700', true);
    } else {
      txt(ctx, title, x + w / 2, y + h / 2 + 0.5, col, 9.6, 'center', '800', true);
    }
  };

  box('l1', 286, 88, 94, 96, 'L1 Buffer', '512KB · mat', th.blue, th.blueFill);
  box('l0a', 462, 68, 104, 32, 'L0A (64KB)', 'loc=left · ZZ', th.blue, th.blueFill, 6);
  box('l0b', 462, 106, 104, 30, 'L0B (64KB)', 'loc=right · ZN', th.blue, th.blueFill, 6);
  box('bt', 462, 142, 104, 23, 'BT Buffer · 1KB', null, th.blue, th.blueFill, 5);
  box('fp', 462, 171, 104, 23, 'FP Buffer · 2KB', null, th.blue, th.blueFill, 5);

  const cubeHot = qAic.cube[0] === 'run';
  rrect(ctx, 598, 72, 76, 110, 8, a3Sel === 'cube' || cubeHot ? th.greenFill : th.panel2, th.green, a3Sel === 'cube' || cubeHot ? 2.4 : 1.6);
  txt(ctx, 'Cube', 636, 104, th.greenText, 12, 'center', '800');
  txt(ctx, '16×16×16', 636, 124, th.ink2, 9.2, 'center', '700', true);
  txt(ctx, 'PIPE_M', 636, 142, th.muted, 8.8, 'center', '700', true);

  rrect(ctx, 706, 82, 108, 76, 8, a3Sel === 'l0c' ? th.blueFill : th.panel2, th.blue, a3Sel === 'l0c' ? 2.4 : 1.6);
  txt(ctx, 'L0C Buffer', 760, 104, th.blueText, 10.6, 'center', '800');
  txt(ctx, '128 KB · acc', 760, 122, th.ink2, 9.2, 'center', '700', true);
  txt(ctx, 'FP32 / INT32', 760, 139, th.muted, 8.6, 'center', '600', true);

  // AIC Control Plane
  drawOrthoPath(ctx, [{ x: 152, y: 233 }, { x: 286, y: 233 }], th.blue, 1.3);
  drawOrthoPath(ctx, [{ x: 286, y: 244 }, { x: 152, y: 244 }], th.green, 1.3);
  txt(ctx, 'Scalar R/W', 219, 258, th.muted, 7.8, 'center', '700', true);
  drawOrthoPath(ctx, [{ x: 152, y: 274 }, { x: 286, y: 274 }], th.rose, 1.3, true);
  rrect(ctx, 286, 224, 76, 28, 6, th.blueFill, th.blue, a3Sel === 'aic_dcache' ? 2.4 : 1.3);
  txt(ctx, 'DCache', 324, 233.5, th.blueText, 9.0, 'center', '800', true);
  txt(ctx, 'R/W · dcci', 324, 245, th.greenText, 7.2, 'center', '700', true);
  rrect(ctx, 286, 260, 76, 28, 6, th.blueFill, th.blue, 1.2);
  txt(ctx, 'ICache', 324, 274, th.blueText, 9.6, 'center', '700', true);
  drawOrthoPath(ctx, [{ x: 362, y: 235 }, { x: 402, y: 235 }], th.blue, 1.3);
  drawOrthoPath(ctx, [{ x: 402, y: 245 }, { x: 362, y: 245 }], th.green, 1.3);
  drawOrthoPath(ctx, [{ x: 362, y: 272 }, { x: 402, y: 272 }], th.rose, 1.3, true);

  rrect(ctx, 402, 230, 86, 52, 8, a3Sel === 'aic_scalar' ? th.greenFill : th.panel2, th.green, a3Sel === 'aic_scalar' ? 2.4 : 1.6);
  txt(ctx, 'Scalar', 445, 248, th.greenText, 11.2, 'center', '800');
  txt(ctx, 'SU · PIPE_S', 445, 266, th.muted, 8.8, 'center', '700', true);
  drawArrow(ctx, 488, 256, 502, 256, th.rose, 1.6, true);
  drawDiamond(ctx, 536, 256, 34, 21, th.amberFill, th.amber, '指令序列', th.amberText);

  drawOrthoPath(ctx, [{ x: 570, y: 256 }, { x: 584, y: 256 }, { x: 584, y: 238 }, { x: 598, y: 238 }], th.rose, 1.4, true);
  drawOrthoPath(ctx, [{ x: 584, y: 256 }, { x: 584, y: 274 }, { x: 598, y: 274 }], th.rose, 1.4, true);

  drawQueueBox(ctx, 598, 224, 136, 28, 'Cube 队列', qAic.cube[0], qAic.cube[1]);
  drawQueueBox(ctx, 748, 224, 136, 28, 'FixPipe 队列', qAic.fix[0], qAic.fix[1]);
  drawQueueBox(ctx, 598, 260, 136, 28, 'MTE1 队列', qAic.mte1[0], qAic.mte1[1]);
  drawQueueBox(ctx, 748, 260, 136, 28, 'MTE2 队列', qAic.mte2[0], qAic.mte2[1]);
  ctx.restore();

  // ---- AIC / AIV HARDWARE BOUNDARY ----
  ctx.save();
  ctx.strokeStyle = th.rose;
  ctx.lineWidth = 1.4;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(174, 316);
  ctx.lineTo(902, 316);
  ctx.stroke();
  ctx.setLineDash([]);
  rrect(ctx, 306, 307, 464, 18, 5, th.roseFill, th.rose, 1.2);
  txt(ctx, '✕ A2/A3 无片上 L0C→UB / UB→L1 直通 · 跨核须经 GM RingFIFO (L2G2L) + FFTS+', 538, 316.5, th.roseText, 9.2, 'center', '800');
  ctx.restore();

  // ---- AIV CONTAINER ----
  ctx.save();
  if (dimAIV) ctx.globalAlpha = 0.28;
  const aivFrozen = a3Mode === 'attention' && (stepIdx === 0 || stepIdx === 1);
  rrect(ctx, 174, 328, 728, 174, 12, th.panel, aivFrozen ? th.rose : th.panelBorder, aivFrozen ? 2.0 : 1.5);
  txt(ctx, 'AIV · Vector Core (×2: AIV0 & AIV1)', 188, 340, aivFrozen ? th.roseText : th.tealText, 10.6, 'left', '800', true);
  txt(ctx, aivFrozen ? '⚠ wait_flag_dev 阻塞整个 Scalar SU（全部队列冻结）' : 'UB-to-UB SIMD · 无 VReg · 0 BufID', 888, 340, aivFrozen ? th.roseText : th.muted, 9.2, 'right', '700', true);

  drawOrthoPath(ctx, [{ x: 152, y: 360 }, { x: 286, y: 360 }], th.blue, 1.8);
  drawUnitBadge(ctx, 224, 360, 'MTE2', th.amberText, th.amberFill, 42, 16);
  drawOrthoPath(ctx, [{ x: 286, y: 386 }, { x: 152, y: 386 }], th.green, 1.8);
  drawUnitBadge(ctx, 224, 386, 'MTE3', th.amberText, th.amberFill, 42, 16);

  rrect(ctx, 286, 348, 276, 52, 8, a3Sel === 'ub' ? th.blueFill : th.panel2, th.blue, a3Sel === 'ub' ? 2.4 : 1.6);
  txt(ctx, 'Unified Buffer (UB) · 192 KB', 424, 365, th.blueText, 10.8, 'center', '800');
  txt(ctx, '16 Bank Group × 3 × 4KB · 32B 对齐 · loc=vec', 424, 384, th.muted, 8.8, 'center', '700', true);

  drawArrow(ctx, 562, 363, 628, 363, th.teal, 1.8);
  drawArrow(ctx, 628, 383, 562, 383, th.teal, 1.8);
  txt(ctx, 'UB↔V', 595, 373, th.tealText, 8.6, 'center', '800', true);

  const vecHot = qAiv.vec[0] === 'run';
  rrect(ctx, 628, 348, 256, 52, 8, a3Sel === 'vec' || vecHot ? th.greenFill : th.panel2, th.green, a3Sel === 'vec' || vecHot ? 2.4 : 1.6);
  txt(ctx, 'Vector Unit (PIPE_V)', 756, 365, th.greenText, 11, 'center', '800');
  txt(ctx, 'UB-to-UB SIMD · 256B/repeat · 64-lane', 756, 384, th.muted, 8.8, 'center', '700', true);

  // AIV Control Plane
  drawOrthoPath(ctx, [{ x: 152, y: 427 }, { x: 286, y: 427 }], th.blue, 1.3);
  drawOrthoPath(ctx, [{ x: 286, y: 438 }, { x: 152, y: 438 }], th.green, 1.3);
  txt(ctx, 'Scalar R/W', 219, 452, th.muted, 7.8, 'center', '700', true);
  drawOrthoPath(ctx, [{ x: 152, y: 468 }, { x: 286, y: 468 }], th.rose, 1.3, true);
  rrect(ctx, 286, 418, 76, 28, 6, th.blueFill, th.blue, a3Sel === 'aiv_dcache' ? 2.4 : 1.3);
  txt(ctx, 'DCache', 324, 427.5, th.blueText, 9.0, 'center', '800', true);
  txt(ctx, 'R/W · dcci', 324, 439, th.greenText, 7.2, 'center', '700', true);
  rrect(ctx, 286, 454, 76, 28, 6, th.blueFill, th.blue, 1.2);
  txt(ctx, 'ICache', 324, 468, th.blueText, 9.6, 'center', '700', true);
  drawOrthoPath(ctx, [{ x: 362, y: 429 }, { x: 402, y: 429 }], th.blue, 1.3);
  drawOrthoPath(ctx, [{ x: 402, y: 439 }, { x: 362, y: 439 }], th.green, 1.3);
  drawOrthoPath(ctx, [{ x: 362, y: 466 }, { x: 402, y: 466 }], th.rose, 1.3, true);

  rrect(ctx, 402, 424, 86, 52, 8, aivFrozen ? th.roseFill : (a3Sel === 'aiv_scalar' ? th.greenFill : th.panel2), aivFrozen ? th.rose : th.green, aivFrozen || a3Sel === 'aiv_scalar' ? 2.4 : 1.6);
  txt(ctx, aivFrozen ? 'SU 阻塞!' : 'Scalar', 445, 442, aivFrozen ? th.roseText : th.greenText, 10.8, 'center', '800');
  txt(ctx, aivFrozen ? 'wait_flag_dev' : 'SU · PIPE_S', 445, 460, aivFrozen ? th.roseText : th.muted, 8.4, 'center', '700', true);

  drawArrow(ctx, 488, 450, 502, 450, th.rose, 1.6, true);
  drawDiamond(ctx, 536, 450, 34, 21, th.amberFill, th.amber, '指令序列', th.amberText);

  drawOrthoPath(ctx, [{ x: 570, y: 450 }, { x: 584, y: 450 }, { x: 584, y: 432 }, { x: 598, y: 432 }], th.rose, 1.4, true);
  drawOrthoPath(ctx, [{ x: 584, y: 450 }, { x: 584, y: 468 }, { x: 598, y: 468 }], th.rose, 1.4, true);

  drawQueueBox(ctx, 598, 418, 136, 28, 'Vector', qAiv.vec[0], qAiv.vec[1]);
  drawQueueBox(ctx, 748, 418, 136, 28, 'MTE2', qAiv.mte2[0], qAiv.mte2[1]);
  drawQueueBox(ctx, 598, 454, 136, 28, 'MTE3', qAiv.mte3[0], qAiv.mte3[1]);

  const selFFTS = a3Sel === 'ffts';
  rrect(ctx, 748, 454, 136, 28, 6, selFFTS || fftsActive ? th.amberFill : th.panel2, th.amber, selFFTS || fftsActive ? 2.2 : 1.3);
  txt(ctx, fftsActive ? '★ FFTS+ 触发!' : 'FFTS+ 跨核同步', 816, 468.5, th.amberText, 9.3, 'center', '800');
  ctx.restore();

  // ---- LIVE OPERATOR PACKETS & SYNC CALLOUTS ----
  if (a3Mode === 'softmax') {
    drawPathPacket(ctx, [{ x: 445, y: 450 }, { x: 536, y: 450 }, { x: 584, y: 432 }, { x: 666, y: 432 }], (p * 5) % 1, th.rose, null, { radius: 3.4 });
    if (stepIdx === 0) {
      drawPathPacket(ctx, [{ x: 49, y: 360 }, { x: 123, y: 360 }, { x: 286, y: 360 }], u, th.blue, 'tload X → UB');
      if (u > 0.6) drawSyncCallout(ctx, 424, 340, 'set_flag(MTE2→V, E0)', th.amberText, th.amberFill, 142, 19);
    } else if (stepIdx === 1) {
      drawPathPacket(ctx, [{ x: 562, y: 363 }, { x: 628, y: 363 }, { x: 750, y: 373 }, { x: 628, y: 383 }, { x: 562, y: 383 }], u, th.teal, 'trowmax / tsub');
      drawSyncCallout(ctx, 595, 405, 'pipe_barrier(PIPE_V)', th.roseText, th.roseFill, 132, 19);
    } else if (stepIdx === 2) {
      drawPathPacket(ctx, [{ x: 562, y: 363 }, { x: 628, y: 363 }, { x: 750, y: 373 }, { x: 628, y: 383 }, { x: 562, y: 383 }], (u * 2) % 1, th.teal, u < 0.5 ? 'texp → UB' : 'trowsum/div → UB');
      drawSyncCallout(ctx, 595, 405, u < 0.72 ? 'pipe_barrier(PIPE_V) ×2' : 'set_flag(V→MTE3, E1)', u < 0.72 ? th.roseText : th.amberText, u < 0.72 ? th.roseFill : th.amberFill, 146, 19);
    } else if (stepIdx === 3) {
      drawPathPacket(ctx, [{ x: 286, y: 386 }, { x: 123, y: 386 }, { x: 49, y: 386 }], u, th.green, 'tstore Y → GM', { labelBelow: true });
    } else {
      const warPts = [{ x: 666, y: 468 }, { x: 740, y: 468 }, { x: 740, y: 432 }, { x: 748, y: 432 }];
      drawOrthoPath(ctx, warPts, th.violet, 2.0, true);
      drawPathPacket(ctx, [{ x: 224, y: 386 }, { x: 224, y: 360 }], u, th.violet, 'WAR: set_flag E2');
      drawSyncCallout(ctx, 424, 340, 'WAR E2 ✓ 解锁下轮 tload X[k+1]', th.violetText, th.violetFill, 182, 19);
    }
    drawStepBar(ctx, 510, A3_STEPS.softmax, stepIdx, u, th.blue, th.blueFill, th.blueText);
    drawStageNote(ctx, 'A2/A3 Softmax：无 VReg 导致每步算子均读写 192KB UB + pipe_barrier(V)，跨流与复用依赖 8-EventID (E0/E1/E2)', th.blueText);
  } else if (a3Mode === 'tmatmul') {
    drawPathPacket(ctx, [{ x: 445, y: 256 }, { x: 536, y: 256 }, { x: 584, y: 238 }, { x: 666, y: 238 }], (p * 5) % 1, th.rose, null, { radius: 3.4 });
    if (stepIdx === 0) {
      drawPathPacket(ctx, [{ x: 49, y: 132 }, { x: 123, y: 132 }, { x: 286, y: 132 }], u, th.blue, 'tload A, B → L1');
      if (u > 0.6) drawSyncCallout(ctx, 333, 76, 'set_flag(MTE2→MTE1, E0)', th.amberText, th.amberFill, 152, 19);
    } else if (stepIdx === 1) {
      drawPathPacket(ctx, [{ x: 380, y: 94 }, { x: 462, y: 94 }], u, th.violet, 'A → L0A (ZZ)');
      drawPathPacket(ctx, [{ x: 380, y: 121 }, { x: 462, y: 121 }], u, th.violet, null, { radius: 3.8 });
      drawPathPacket(ctx, [{ x: 380, y: 153 }, { x: 462, y: 153 }], u, th.violet, null, { radius: 3.4 });
      if (u > 0.6) drawSyncCallout(ctx, 514, 57, 'set_flag(MTE1→M, E1)', th.amberText, th.amberFill, 144, 19);
    } else if (stepIdx === 2) {
      drawPathPacket(ctx, [{ x: 566, y: 105 }, { x: 636, y: 118 }, { x: 706, y: 120 }], u, th.green, 'tmatmul.acc → L0C');
      if (u > 0.5) drawSyncCallout(ctx, 760, 68, '★ Unit Flag: M→FIX (SET)', th.amberText, th.amberFill, 156, 19);
    } else if (stepIdx === 3) {
      drawPathPacket(ctx, [{ x: 760, y: 158 }, { x: 760, y: 204 }, { x: 123, y: 204 }, { x: 49, y: 204 }], u, th.green, 'FixPipe(+FP) → GM');
      if (u > 0.55) drawSyncCallout(ctx, 760, 68, '★ Unit Flag: FIX→M (CLR)', th.greenText, th.greenFill, 156, 19);
    } else {
      drawPathPacket(ctx, [{ x: 598, y: 94 }, { x: 462, y: 94 }], u, th.violet, 'WAR: M→MTE1 (E2)');
      drawPathPacket(ctx, [{ x: 380, y: 121 }, { x: 462, y: 121 }], u, th.blue, '下轮 K-tile 预取', { labelBelow: true });
    }
    drawStepBar(ctx, 510, A3_STEPS.tmatmul, stepIdx, u, th.violet, th.violetFill, th.violetText);
    drawStageNote(ctx, 'A2/A3 TMatmul：MTE2→MTE1→M 用 EventID 串联，Cube↔FixPipe 用 1-bit Unit Flag 硬件握手免反向 WAR EventID', th.violetText);
  } else {
    // FlashAttention on A3 (L2G2L + FFTS+ whole-core SU stall!)
    if (stepIdx === 0) {
      drawPathPacket(ctx, [{ x: 566, y: 105 }, { x: 636, y: 118 }, { x: 706, y: 120 }], u, th.green, '1. Cube: Q@Kᵀ → L0C');
      drawSyncCallout(ctx, 595, 405, '⚠ AIV wait_flag_dev(0) 整核停顿', th.roseText, th.roseFill, 186, 19);
    } else if (stepIdx === 1) {
      drawPathPacket(ctx, [{ x: 760, y: 158 }, { x: 760, y: 204 }, { x: 123, y: 204 }, { x: 49, y: 204 }, { x: 49, y: 315 }], u, th.rose, '2. L2G2L: S→GM FIFO');
    } else if (stepIdx === 2) {
      const sigPts = [{ x: 816, y: 252 }, { x: 894, y: 252 }, { x: 894, y: 468 }, { x: 816, y: 468 }];
      drawOrthoPath(ctx, sigPts, th.amber, 2.2, true);
      drawPathPacket(ctx, sigPts, u, th.amber, '3. FFTS+ C→V (ID=0)');
    } else if (stepIdx === 3) {
      if (u < 0.35) {
        drawPathPacket(ctx, [{ x: 49, y: 320 }, { x: 49, y: 360 }, { x: 123, y: 360 }, { x: 286, y: 360 }], u / 0.35, th.blue, '4a. MTE2: S←GM FIFO');
      } else if (u < 0.70) {
        drawPathPacket(ctx, [{ x: 562, y: 363 }, { x: 750, y: 373 }, { x: 562, y: 383 }], (u - 0.35) / 0.35, th.teal, '4b. Softmax(S)→P');
        drawSyncCallout(ctx, 595, 405, 'pipe_barrier(PIPE_V)', th.roseText, th.roseFill, 132, 19);
      } else {
        drawPathPacket(ctx, [{ x: 286, y: 386 }, { x: 123, y: 386 }, { x: 49, y: 386 }, { x: 49, y: 325 }], (u - 0.70) / 0.30, th.rose, '4c. MTE3: P→GM FIFO', { labelBelow: true });
      }
    } else {
      if (u < 0.36) {
        const sigUp = [{ x: 816, y: 454 }, { x: 894, y: 454 }, { x: 894, y: 274 }, { x: 816, y: 274 }];
        drawOrthoPath(ctx, sigUp, th.amber, 2.2, true);
        drawPathPacket(ctx, sigUp, u / 0.36, th.amber, '5a. FFTS+ V→C (ID=1)');
      } else if (u < 0.70) {
        drawPathPacket(ctx, [{ x: 49, y: 315 }, { x: 49, y: 132 }, { x: 123, y: 132 }, { x: 286, y: 132 }], (u - 0.36) / 0.34, th.blue, '5b. MTE2: P←GM FIFO');
      } else {
        drawPathPacket(ctx, [{ x: 566, y: 105 }, { x: 636, y: 118 }, { x: 706, y: 120 }], (u - 0.70) / 0.30, th.green, '5c. Cube: P@V → L0C');
      }
    }
    drawStepBar(ctx, 510, A3_STEPS.attention, stepIdx, u, th.amber, th.amberFill, th.amberText);
    drawStageNote(ctx, 'A2/A3 FlashAttention 瓶颈：无片上直通导致 S、P 均须绕道 GM FIFO（2× HBM 往返），且 FFTS+ 等待冻结整个 AIV SU', th.roseText);
  }
}

// =========================================================================
// SIM A2: Ascend A5 Real Operator & Sync Flow (Same 3 Operators!)
// =========================================================================
let a5Mode = 'softmax';
let a5Sel = null;

const A5_STEPS = {
  softmax: [
    { title: '① MTE2 tload X', sync: 'get/rls_buf(B0)', desc: '<strong>A5 Softmax 步骤 ①（32-Slot 硬件 BufID）</strong>：<code>MTE2</code> 持有硬件令牌 <code>BufID B0</code> 将 <code>X</code> 搬入 256KB UB 并释放给 Vector，无需手工管理 8-EventID 与 Prime/Drain。' },
    { title: '② vlds UB→VReg', sync: 'get_buf(V, B0)', desc: '<strong>A5 Softmax 步骤 ②（Load/Store 载入 VReg）</strong>：AIV 通过 <code>vlds</code> 将 UB 中的 Tile 一次性载入 <strong>32×256B 物理 VReg</strong>（<code>V0..V7</code>），脱离 UB 带宽瓶颈。' },
    { title: '③ VReg 全链融合', sync: '0 次中间 UB 往返 ★', desc: '<strong>A5 Softmax 步骤 ③（寄存器内融合计算）</strong>：<code>rowmax → sub → exp → rowsum → div</code> 全部在 <code>VReg ↔ SIMD ALU</code> 内链式完成，<strong>零中间 UB 写回</strong>，也不再需要 <code>pipe_barrier(PIPE_V)</code>！' },
    { title: '④ vsts + mem_bar', sync: 'mem_bar(VST_VLD)', desc: '<strong>A5 Softmax 步骤 ④（写回 UB + 轻量保序）</strong>：仅最终结果 <code>Y</code> 经 <code>vsts</code> 写回 UB，并插入 <code>mem_bar(VST_VLD)</code> 保证存储可见性，随后 <code>rls_buf(V, B0)</code> 交给 MTE3。' },
    { title: '⑤ MTE3 tstore Y', sync: 'rls_buf(B0) 自动WAR', desc: '<strong>A5 Softmax 步骤 ⑤（BufID 自动 WAR 复用）</strong>：<code>MTE3</code> 凭 <code>B0</code> 将 <code>Y</code> 写出至 GM，调用 <code>rls_buf(MTE3, B0)</code> 后硬件自动解除 WAR 依赖，下轮 <code>tload</code> 立即接管。' }
  ],
  tmatmul: [
    { title: '① MTE2→L1 搬入', sync: 'get/rls_buf(B0)', desc: '<strong>A5 TMatmul.mx 步骤 ①（统一经 L2→L1）</strong>：A5 裁剪 <code>GM→L0A/B</code> 旧通路，<code>MTE2</code> 将 FP8/FP4 矩阵与 E8M0 微缩放因子经 <code>L2 → L1 (512KB)</code> 搬入，用 <code>BufID B0</code> 移交 <code>MTE1</code>。' },
    { title: '② MTE1→L0+Scale', sync: 'rls_buf(MTE1, B1)', desc: '<strong>A5 TMatmul.mx 步骤 ②（喂入 L0A/B + ScaleL/R + BT）</strong>：<code>MTE1</code> 同步搬运 <code>L0A + ScaleL (4KB)</code>、<code>L0B + ScaleR (4KB)</code> 与扩容 4× 的 <code>BT (4KB)</code>，以 <code>BufID B1</code> 唤醒 Cube MX。' },
    { title: '③ Cube MX 乘加', sync: 'Unit Flag M→FIX (SET)', desc: '<strong>A5 TMatmul.mx 步骤 ③（原生 MXFP8/4 → 256KB L0C）</strong>：<code>Cube MX</code> 原生执行 OCP E8M0 微缩放低比特乘加，累加到翻倍至 <strong>256KB 的 L0C</strong>，完成后置位 <strong>Unit Flag (SET)</strong>。' },
    { title: '④ FixPipe 写出', sync: 'Unit Flag FIX→M (CLR)', desc: '<strong>A5 TMatmul.mx 步骤 ④（扩容 FP 4KB 随路量化）</strong>：<code>FixPipe</code> 消费 <code>Unit Flag</code> 并融合 <code>FP (4KB ↑2×)</code> 写出结果，完成后清零 <strong>Unit Flag (CLR)</strong>。' },
    { title: '⑤ BufID 流水重叠', sync: 'rls_buf(B1) 自动WAR', desc: '<strong>A5 TMatmul.mx 步骤 ⑤（零 Prime/Drain 流水重叠）</strong>：32-Slot <code>BufID</code> 自动回收 <code>B1</code> 处理 WAR，下一轮 K-slice 搬运与当前写出无缝并发。' }
  ],
  attention: [
    { title: '① AIC 算 Q@Kᵀ', sync: '★ 仅 V 阻塞·MTE2 并发', desc: '<strong>A5 FlashAttention 步骤 ①（SC 流水线级阻塞 ★）</strong>：AIC 算 <code>Q@Kᵀ → L0C (256KB)</code>；AIV 执行 <code>wait_intra_block(V, sem0)</code> <strong>仅阻塞 Vector 队列</strong>，Scalar SU 与 <code>MTE2</code> 继续并发预取！' },
    { title: '② L0C→UB 直通', sync: '★ L2L 零 GM 往返', desc: '<strong>A5 FlashAttention 步骤 ②（片上 FixPipe L0C→UB 直通）</strong>：<code>TMovCcToUb</code> 经片上绿色通道将 <code>S = QKᵀ</code> 直接拆分（Dual SplitM/N + NZ→ND）写入 <code>AIV0/AIV1 UB</code>，<strong>完全绕开 GM</strong>！' },
    { title: '③ SC 信号量唤醒', sync: 'set_intra_block(sem0)', desc: '<strong>A5 FlashAttention 步骤 ③（SC 32 信号量精准触发）</strong>：<code>SC</code> 置位 <code>sem0</code>（0–15 对应 AIV0，16–31 对应 AIV1），毫秒级解锁 AIV <code>Vector</code> 流水线。' },
    { title: '④ VReg 融合 Softmax', sync: 'vlds→VReg→vsts+mem_bar', desc: '<strong>A5 FlashAttention 步骤 ④（VReg 寄存器内 Online Softmax）</strong>：<code>vlds</code> 将片上直达的 <code>S</code> 载入 <strong>32×256B VReg</strong>，整段 Softmax 零 UB 写回，最终 <code>vsts P → UB</code> + <code>mem_bar(VST_VLD)</code>。' },
    { title: '⑤ UB→L1 回流 & P@V', sync: '★ ND→NZ + SC sem1', desc: '<strong>A5 FlashAttention 步骤 ⑤（片上 UB→L1 反向直通）</strong>：<code>copy_ubuf_to_cbuf</code> 沿琥珀色片上通道将 <code>P</code>（自动 ND→NZ）直传回 AIC L1，触发 <code>SC sem1</code> 立刻执行 <code>P @ V</code>（全程 <strong>0 次 GM 往返</strong>）！' }
  ]
};

const A5_BOXES = [
  { id: 'gm', x: 18, y: 50, w: 60, h: 502, desc: '<strong>Global Memory（HBM）</strong>：A5 上 AIV 访问 GM 有三条通路：① 大块张量经 <code>MTE2 / MTE3 ↔ UB</code>；② 标量核经 <code>DCache</code> 双向读写（<code>dcci + dsb</code> 刷盘）；③ <code>SIMT Unit</code> 经 <code>__ldg / __stg</code> 直接读写 GM（可经 UB 复用 ≤128KB SIMT DCache）。同时因新增片上 <code>L0C→UB</code> 与 <code>UB→L1</code> 直通，FlashAttention 等跨核交换可完全绕开 GM。' },
  { id: 'l2', x: 92, y: 50, w: 56, h: 502, desc: '<strong>L2 Cache</strong>：在 A5 上，<code>GM → L0A/L0B</code> 与 <code>L1 → GM</code> 直连已裁剪，Cube 侧大块张量统一经 <code>L2 → MTE2 → L1</code> 进出；AIV 侧承接 <code>MTE2/MTE3</code>、<code>SIMT LD/ST (__ldg/__stg)</code> 以及 <code>Scalar DCache</code> 的双向访存。' },
  { id: 'l1', x: 280, y: 86, w: 88, h: 96, desc: '<strong>L1 Buffer（512 KB · <code>loc=mat</code>）</strong>：32B 对齐，FRACTAL_NZ。A5 上<strong>新增 <code>UB → L1</code> 片上直通</strong>（<code>copy_ubuf_to_cbuf</code>）直接接收 AIV0+AIV1 回拼的 NZ 矩阵；同时移除 L1 边界寄存器（不再支持 <code>SetLoadDataBoundary</code>）。' },
  { id: 'l0a', x: 444, y: 71, w: 136, h: 29, desc: '<strong>L0A (64 KB) + ★ ScaleLeft (4 KB)</strong>：A5 新增 4 KB <code>ScaleLeft</code>（IR 中写作 <code>loc=scaling</code> + <code>fractal=32</code>，EmitC 映射为 <code>TileType::ScaleLeft</code>），存放 OCP MXFP8/MXFP4 的 E8M0 微缩放因子，与 L0A（A5 为 NZ）同步供给 Cube MX。' },
  { id: 'l0b', x: 444, y: 105, w: 136, h: 29, desc: '<strong>L0B (64 KB) + ★ ScaleRight (4 KB)</strong>：A5 新增 4 KB <code>ScaleRight</code>（IR 中写作 <code>loc=scaling</code> + <code>col_major, fractal=32</code>，EmitC 映射为 <code>TileType::ScaleRight</code>），经 <code>MTE1</code> 从 L1 搬入右矩阵微缩放因子。' },
  { id: 'bt', x: 444, y: 139, w: 136, h: 21, desc: '<strong>BT Buffer（★ 升级至 4 KB · 4× A3）</strong>：BiasTable 缓存从 A3 的 1 KB 扩大到 4 KB，64B 对齐，可承载更宽输出通道的 Bias 累加。' },
  { id: 'fp', x: 444, y: 165, w: 136, h: 21, desc: '<strong>FP Buffer（★ 升级至 4 KB · 2× A3）</strong>：FixPipe Scaling 缓存从 A3 的 2 KB 扩大到 4 KB，128B 对齐，支持更丰富的随路量化表。' },
  { id: 'cube', x: 604, y: 70, w: 82, h: 112, desc: '<strong>Cube MX 计算阵列（<code>PIPE_M</code> · A5 升级）</strong>：除 FP16/BF16/INT8 外，原生新增 <strong>FP8 (E4M3/E5M2/HiF8)</strong>、<strong>FP4 (E2M1/E1M2)</strong> 与 <strong>OCP MX 微缩放乘加（<code>tmatmul.mx</code>）</strong>。' },
  { id: 'l0c', x: 712, y: 76, w: 108, h: 82, desc: '<strong>L0C Buffer（★ 256 KB · 2× A3 · <code>loc=acc</code>）</strong>：容量翻倍至 256 KB！经 <code>FixPipe</code> 不仅可写回 L1/GM，更可走 <strong>★ 片上 <code>L0C→UB</code> 直通（<code>TMovCcToUb</code>）</strong>，硬件自动完成 Dual SplitM/N 1→2 拆分 + 随路量化 + NZ→ND！' },
  { id: 'aic_dcache', x: 196, y: 218, w: 76, h: 28, desc: '<strong>AIC Scalar DCache（双向 R/W）</strong>：AIC 标量核读写 L2/GM 标量参数、控制状态与偏移表的私有数据缓存；写出后须配合 <code>dcci + dsb</code> 确保刷回 L2/GM。' },
  { id: 'aic_scalar', x: 364, y: 224, w: 80, h: 52, desc: '<strong>AIC Scalar 调度单元（<code>PIPE_S</code>）</strong>：从 ICache 取指、经 <code>DCache</code> 双向读写 L2/GM，负责循环控制与地址计算，并向 <code>Cube / FixPipe / MTE1 / MTE2</code> 异步发射指令。' },
  { id: 'sc', x: 458, y: 318, w: 410, h: 24, desc: '<strong>★ SC (System Controller · 32 Semaphores)</strong>：A5 集群级同步控制器（<code>0..15</code> 对应 AIV0，<code>16..31</code> 对应 AIV1）。配合 <code>set_intra_block / wait_intra_block</code> 实现<strong>流水线级阻塞</strong>（仅暂停指定 Pipe，SU 与其他 Pipe 继续并发！）。' },
  { id: 'ub', x: 280, y: 372, w: 172, h: 66, desc: '<strong>Unified Buffer（★ 256 KB · <code>loc=vec</code>）</strong>：容量升至 256 KB，改为 <strong>8 Bank Group × 2 × 16KB</strong>；除 <code>MTE2 / MTE3</code> 批量张量搬运外，还可动态复用 <strong>≤128 KB 作为 SIMT DCache（128B Cacheline）</strong>缓存 <code>SIMT ↔ L2/GM</code> 访存。也是片上 L2L 直通（<code>L0C→UB</code> / <code>UB→L1</code>）的端到端缓存。' },
  { id: 'vreg', x: 498, y: 372, w: 156, h: 66, desc: '<strong>★ 32×256B VReg + 7 Mask（A5 重大架构革新）</strong>：向量核从 UB-to-UB 跃升为 <strong>Load/Store 寄存器架构</strong>！<code>vlds</code> 从 UB 加载至 <code>V0..V31</code>（每寄存器 8×32B VCG），Softmax 等多步融合运算全在寄存器间完成，彻底避免中间结果写回 UB，边界由 <code>mem_bar(VST_VLD)</code> 保序。' },
  { id: 'simd', x: 690, y: 372, w: 196, h: 31, desc: '<strong>SIMD Vector ALU（VReg ↔ VReg）</strong>：直接在 256B 物理 VReg 上执行算术、规约（<code>vcgadd</code>）、重排（<code>vpack/vdintlv</code>）与 OCP MX 量化（<code>tquant.mx</code>）。' },
  { id: 'simt', x: 690, y: 407, w: 196, h: 31, desc: '<strong>★ SIMT Unit（Warp Scheduler + Threads）</strong>：A5 新增单指令多线程执行域（<code>section.simt</code> / <code>vpto.simt_launch</code>），支持多线程通过 <code>__ldg / __stg</code> 直接双向访问 L2/GM（可复用 UB 内 ≤128KB SIMT DCache），高效处理离散索引（MoE / TopK）及 A5 大批量并发写 SDMA SQE 等场景。' },
  { id: 'simt_gm', x: 182, y: 446, w: 72, h: 17, desc: '<strong>★ A5 SIMT 直接访存通路（<code>__ldg / __stg</code>）</strong>：A5 上 AIV 读写 GM 的第三条通路。SIMT 线程可直接向 L2/GM 发起细粒度加载/存储（可选挂接 UB 复用的 ≤128KB SIMT DCache），无需先走 <code>MTE2 / MTE3</code> 搬运整块 Tile，常用于离散 Gather/Scatter 与多线程批量写 SDMA SQE。' },
  { id: 'aiv_dcache', x: 196, y: 474, w: 76, h: 28, desc: '<strong>AIV Scalar DCache（双向 R/W · <code>dcci + dsb</code>）</strong>：AIV 标量核直接读写 L2/GM 的通路，完全绕开 <code>UB</code> 与 <code>MTE2/MTE3</code>。用于写入 64B SDMA SQE / URMA WQE / CCU 参数行以及轮询完成标志（如 <code>dcci</code> 读 CQ / <code>*recordVA</code>）；写后须 <code>dcci + dsb</code> 刷出全局可见。' },
  { id: 'aiv_scalar', x: 314, y: 478, w: 80, h: 52, desc: '<strong>AIV Scalar 调度单元（<code>PIPE_S</code>）</strong>：负责向 <code>Vector / SIMT / MTE2 / MTE3 / UB→L1</code> 异步发射指令，同时可经 <code>DCache</code> 直接双向读写 L2/GM（不占 UB）；在 A5 上 <code>wait_intra_block</code> 仅阻塞目标 Pipe，SU 本身保持并发不停顿。' },
  { id: 'bufid', x: 500, y: 509, w: 186, h: 28, desc: '<strong>★ 32-Slot 全局硬件 BufID（<code>get_buf / rls_buf</code>）</strong>：A5 新增 32 个硬件 Buffer 令牌，自动处理 WAR 依赖、无需循环前 Prime 与循环后 Drain，彻底消除 A3 上 8-EventID 的争抢与伪串行。' }
];

function drawAscendA5(ctx, t) {
  const th = T();
  drawGridBg(ctx, ARCH_W, A5_H);
  const p = (t % OP_CYCLE_SEC) / OP_CYCLE_SEC;
  const stepIdx = Math.min(4, Math.floor(p * 5));
  const u = (p * 5) - stepIdx;
  syncSimIrStep('a5IrBody', stepIdx);

  const modeTitle = {
    softmax: 'SIM A2 · Ascend A5 — Softmax（VReg 全链融合 + BufID / mem_bar）',
    tmatmul: 'SIM A2 · Ascend A5 — TMatmul.mx（MXFP8/4 + 32-BufID + Unit Flag）',
    attention: 'SIM A2 · Ascend A5 — FlashAttention（片上 L2L 直通 + SC 单流阻塞）'
  }[a5Mode];
  txt(ctx, modeTitle, 18, 23, th.violetText, 11.8, 'left', '800', true);
  drawLegend(ctx, ARCH_W - 18, 23, [
    { kind: 'line', color: th.teal, label: 'A5 片上直通' },
    { kind: 'box', color: th.violet, fill: th.violetFill, label: 'A5 新增/BufID' },
    { kind: 'box', color: th.amber, fill: th.amberFill, label: '等待/同步' },
    { kind: 'box', color: th.green, fill: th.greenFill, label: '运行/并发' }
  ]);

  const dimAIC = a5Mode === 'softmax';
  const dimAIV = a5Mode === 'tmatmul';

  // Live queue & sync states for A5
  const qAic = { cube: ['idle', ''], fix: ['idle', ''], mte1: ['idle', ''], mte2: ['idle', ''] };
  const qAiv = { vec: ['idle', ''], mte: ['idle', ''], buf: ['idle', ''], sc: ['idle', ''] };
  let scHot = false, bufHot = false;

  if (a5Mode === 'softmax') {
    if (stepIdx === 0) { qAiv.mte = ['run', 'MTE2 tload']; qAiv.vec = ['wait', 'WAIT B0']; qAiv.buf = ['sync', 'B0: MTE2→V']; bufHot = true; }
    else if (stepIdx === 1) { qAiv.vec = ['run', 'vlds→VReg']; qAiv.buf = ['sync', 'B0 持有中']; bufHot = true; }
    else if (stepIdx === 2) { qAiv.vec = ['run', 'VReg 融合']; qAiv.buf = ['sync', '0 UB往返']; }
    else if (stepIdx === 3) { qAiv.vec = ['run', 'vsts+bar']; qAiv.mte = ['wait', 'WAIT B0']; qAiv.buf = ['sync', 'B0: V→MTE3']; bufHot = true; }
    else { qAiv.mte = ['run', 'MTE3→GM']; qAiv.buf = ['run', 'rls B0 WAR✓']; bufHot = true; }
  } else if (a5Mode === 'tmatmul') {
    if (stepIdx === 0) { qAic.mte2 = ['run', 'RUN (B0)']; qAic.mte1 = ['wait', 'WAIT B0']; bufHot = true; }
    else if (stepIdx === 1) { qAic.mte1 = ['run', 'L0+Scale']; qAic.cube = ['wait', 'WAIT B1']; bufHot = true; }
    else if (stepIdx === 2) { qAic.cube = ['run', 'MX UFlag↑']; qAic.fix = ['wait', 'WAIT UF']; }
    else if (stepIdx === 3) { qAic.fix = ['run', 'RUN→CLR']; }
    else { qAic.cube = ['sync', 'rls B1']; qAic.mte1 = ['run', 'K+1 并发✓']; bufHot = true; }
  } else {
    // FlashAttention on A5 (Per-pipe SC wait + L2L!)
    if (stepIdx === 0) {
      qAic.cube = ['run', 'Q@Kᵀ'];
      qAiv.vec = ['wait', 'WAIT sem0'];
      qAiv.mte = ['run', 'MTE2 并发✓'];
      qAiv.sc = ['sync', '仅 V 阻塞!']; scHot = true;
    } else if (stepIdx === 1) {
      qAic.fix = ['run', 'L0C→UB ★'];
      qAiv.vec = ['wait', 'WAIT sem0'];
      qAiv.mte = ['run', 'MTE2 并发✓'];
    } else if (stepIdx === 2) {
      qAic.fix = ['sync', 'set sem0'];
      qAiv.vec = ['run', 'sem0 解锁✓'];
      qAiv.sc = ['run', 'sem0 触发!']; scHot = true;
    } else if (stepIdx === 3) {
      qAic.mte1 = ['wait', 'WAIT sem1'];
      qAiv.vec = ['run', 'VReg Softmax'];
      qAiv.buf = ['sync', '0 UB往返'];
    } else {
      qAic.mte1 = ['run', 'P←L1']; qAic.cube = ['run', 'P@V ★'];
      qAiv.mte = ['run', 'UB→L1 ★'];
      qAiv.sc = ['run', 'sem1 触发!']; scHot = true;
    }
  }

  // ---- GM & L2 ----
  rrect(ctx, 18, 50, 60, 502, 10, a5Sel === 'gm' ? th.blueFill : th.panel, th.blue, a5Sel === 'gm' ? 2.4 : 1.6);
  txt(ctx, 'Global', 48, 282, th.blueText, 11, 'center', '800');
  txt(ctx, 'Memory', 48, 299, th.blueText, 11, 'center', '800');
  txt(ctx, 'HBM', 48, 318, th.muted, 9.2, 'center', '700', true);
  if (a5Mode === 'attention') {
    rrect(ctx, 22, 336, 52, 42, 6, th.greenFill, th.green, 1.4);
    txt(ctx, '0× 往返', 48, 351, th.greenText, 8.6, 'center', '800');
    txt(ctx, 'L2L 绕开', 48, 366, th.greenText, 8.0, 'center', '700');
  }

  rrect(ctx, 92, 50, 56, 502, 10, a5Sel === 'l2' ? th.blueFill : th.panel, th.blue, a5Sel === 'l2' ? 2.4 : 1.5);
  txt(ctx, 'L2', 120, 288, th.blueText, 11.2, 'center', '800');
  txt(ctx, 'Cache', 120, 305, th.blueText, 10.6, 'center', '800');

  drawArrow(ctx, 78, 134, 92, 134, th.blue, 1.5);
  drawArrow(ctx, 92, 148, 78, 148, th.blue, 1.5);
  drawArrow(ctx, 78, 392, 92, 392, th.blue, 1.5);
  drawArrow(ctx, 92, 406, 78, 406, th.blue, 1.5);

  // ---- AIC CONTAINER (y=50..294) ----
  ctx.save();
  if (dimAIC) ctx.globalAlpha = 0.28;
  rrect(ctx, 170, 50, 732, 244, 12, th.panel, th.violet, 1.5);
  txt(ctx, 'AIC · Cube Core (×1)', 184, 60.5, th.violetText, 10.2, 'left', '800', true);
  txt(ctx, 'A5 升级：L0C 256KB · ScaleL/R · MXFP8/4 · 32 BufID', 888, 60.5, th.muted, 9.0, 'right', '700', true);

  ctx.save();
  ctx.strokeStyle = th.muted;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1.2;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(148, 78);
  ctx.lineTo(444, 78);
  ctx.stroke();
  ctx.restore();
  rrect(ctx, 180, 70, 126, 15, 4, th.panel2, th.panelBorder, 1);
  txt(ctx, '✕ GM→L0A/B 已裁剪', 243, 78, th.muted, 8.2, 'center', '700');

  drawOrthoPath(ctx, [{ x: 148, y: 128 }, { x: 280, y: 128 }], th.blue, 1.8);
  drawUnitBadge(ctx, 218, 128, 'MTE2', th.amberText, th.amberFill, 42, 16);

  drawOrthoPath(ctx, [{ x: 368, y: 92 }, { x: 444, y: 92 }], th.violet, 1.6);
  drawUnitBadge(ctx, 406, 92, 'MTE1', th.amberText, th.amberFill, 38, 15);
  drawOrthoPath(ctx, [{ x: 368, y: 119 }, { x: 444, y: 119 }], th.violet, 1.6);
  drawUnitBadge(ctx, 406, 119, 'MTE1', th.amberText, th.amberFill, 38, 15);
  drawOrthoPath(ctx, [{ x: 368, y: 149 }, { x: 444, y: 149 }], th.violet, 1.5);
  drawUnitBadge(ctx, 406, 149, 'MTE1', th.amberText, th.amberFill, 38, 15);
  drawOrthoPath(ctx, [{ x: 368, y: 175 }, { x: 444, y: 175 }], th.green, 1.5);
  drawUnitBadge(ctx, 406, 175, 'FixPipe', th.amberText, th.amberFill, 42, 15);

  drawArrow(ctx, 580, 85, 604, 85, th.violet, 1.7);
  drawArrow(ctx, 580, 119, 604, 119, th.violet, 1.7);
  drawArrow(ctx, 580, 149, 604, 149, th.violet, 1.5);
  drawArrow(ctx, 686, 118, 712, 118, th.green, 2.0);

  drawOrthoPath(ctx, [{ x: 766, y: 158 }, { x: 766, y: 198 }, { x: 148, y: 198 }], th.green, 1.6);
  drawOrthoPath(ctx, [{ x: 348, y: 198 }, { x: 348, y: 182 }], th.green, 1.5);
  drawOrthoPath(ctx, [{ x: 512, y: 186 }, { x: 512, y: 198 }], th.green, 1.3, false, false);
  drawUnitBadge(ctx, 646, 198, 'FixPipe', th.amberText, th.amberFill, 48, 15);
  txt(ctx, 'L0C→L2/GM', 216, 190, th.greenText, 8.2, 'center', '700', true);

  rrect(ctx, 280, 88, 88, 94, 8, a5Sel === 'l1' ? th.blueFill : th.panel2, th.blue, a5Sel === 'l1' ? 2.4 : 1.5);
  txt(ctx, 'L1 Buffer', 324, 123, th.blueText, 10.4, 'center', '800');
  txt(ctx, '512 KB · mat', 324, 141, th.muted, 8.6, 'center', '700', true);
  txt(ctx, '✕ 无L1→GM', 324, 159, th.muted, 7.8, 'center', '700');

  rrect(ctx, 444, 71, 136, 29, 6, a5Sel === 'l0a' ? th.violetFill : th.panel2, th.violet, a5Sel === 'l0a' ? 2.4 : 1.5);
  txt(ctx, 'L0A 64KB + ScaleL 4KB★', 512, 86, th.violetText, 8.6, 'center', '800', true);
  rrect(ctx, 444, 105, 136, 29, 6, a5Sel === 'l0b' ? th.violetFill : th.panel2, th.violet, a5Sel === 'l0b' ? 2.4 : 1.5);
  txt(ctx, 'L0B 64KB + ScaleR 4KB★', 512, 120, th.violetText, 8.6, 'center', '800', true);
  rrect(ctx, 444, 139, 136, 21, 5, a5Sel === 'bt' ? th.violetFill : th.panel2, th.violet, a5Sel === 'bt' ? 2.2 : 1.3);
  txt(ctx, 'BT Buffer · 4KB (↑4×)', 512, 150, th.violetText, 8.6, 'center', '800', true);
  rrect(ctx, 444, 165, 136, 21, 5, a5Sel === 'fp' ? th.violetFill : th.panel2, th.violet, a5Sel === 'fp' ? 2.2 : 1.3);
  txt(ctx, 'FP Buffer · 4KB (↑2×)', 512, 176, th.violetText, 8.6, 'center', '800', true);

  const a5CubeHot = qAic.cube[0] === 'run';
  rrect(ctx, 604, 74, 82, 108, 8, a5Sel === 'cube' || a5CubeHot ? th.greenFill : th.panel2, th.green, a5Sel === 'cube' || a5CubeHot ? 2.4 : 1.7);
  txt(ctx, 'Cube MX', 645, 104, th.greenText, 11.2, 'center', '800');
  txt(ctx, 'FP8 / FP4', 645, 123, th.violetText, 9.2, 'center', '800', true);
  txt(ctx, 'OCP E8M0★', 645, 140, th.ink2, 8.6, 'center', '700', true);
  txt(ctx, 'PIPE_M', 645, 156, th.muted, 8.4, 'center', '700', true);

  rrect(ctx, 712, 78, 108, 80, 8, a5Sel === 'l0c' ? th.violetFill : th.panel2, th.violet, a5Sel === 'l0c' ? 2.4 : 1.8);
  txt(ctx, 'L0C Buffer', 766, 100, th.violetText, 10.6, 'center', '800');
  txt(ctx, '256 KB (↑2×)', 766, 118, th.ink, 9.4, 'center', '800', true);
  txt(ctx, 'loc=acc · FP32', 766, 136, th.muted, 8.5, 'center', '700', true);

  // AIC Control Plane
  drawOrthoPath(ctx, [{ x: 148, y: 227 }, { x: 196, y: 227 }], th.blue, 1.3);
  drawOrthoPath(ctx, [{ x: 196, y: 238 }, { x: 148, y: 238 }], th.green, 1.3);
  drawOrthoPath(ctx, [{ x: 148, y: 267 }, { x: 196, y: 267 }], th.rose, 1.3, true);
  rrect(ctx, 196, 218, 76, 28, 6, th.blueFill, th.blue, a5Sel === 'aic_dcache' ? 2.4 : 1.3);
  txt(ctx, 'DCache', 234, 227.5, th.blueText, 9.0, 'center', '800', true);
  txt(ctx, 'R/W · dcci', 234, 239, th.greenText, 7.2, 'center', '700', true);
  rrect(ctx, 196, 254, 76, 26, 6, th.blueFill, th.blue, 1.2);
  txt(ctx, 'ICache', 234, 267.5, th.blueText, 9.2, 'center', '700', true);
  drawOrthoPath(ctx, [{ x: 272, y: 229 }, { x: 364, y: 229 }], th.blue, 1.3);
  drawOrthoPath(ctx, [{ x: 364, y: 240 }, { x: 272, y: 240 }], th.green, 1.3);
  drawOrthoPath(ctx, [{ x: 272, y: 266 }, { x: 364, y: 266 }], th.rose, 1.3, true);
  rrect(ctx, 364, 224, 80, 52, 8, a5Sel === 'aic_scalar' ? th.greenFill : th.panel2, th.green, a5Sel === 'aic_scalar' ? 2.4 : 1.5);
  txt(ctx, 'Scalar', 404, 242, th.greenText, 10.8, 'center', '800');
  txt(ctx, 'SU · PIPE_S', 404, 260, th.muted, 8.5, 'center', '700', true);
  drawArrow(ctx, 444, 250, 458, 250, th.rose, 1.5, true);
  drawDiamond(ctx, 490, 250, 32, 20, th.amberFill, th.amber, '指令序列', th.amberText);

  drawOrthoPath(ctx, [{ x: 522, y: 250 }, { x: 536, y: 250 }, { x: 536, y: 234 }, { x: 550, y: 234 }], th.rose, 1.4, true);
  drawOrthoPath(ctx, [{ x: 536, y: 250 }, { x: 536, y: 268 }, { x: 550, y: 268 }], th.rose, 1.4, true);

  drawQueueBox(ctx, 550, 220, 134, 26, 'Cube', qAic.cube[0], qAic.cube[1]);
  drawQueueBox(ctx, 694, 220, 134, 26, 'FixPipe', qAic.fix[0], qAic.fix[1]);
  drawQueueBox(ctx, 550, 254, 134, 26, 'MTE1', qAic.mte1[0], qAic.mte1[1]);
  drawQueueBox(ctx, 694, 254, 134, 26, 'MTE2', qAic.mte2[0], qAic.mte2[1]);
  ctx.restore();

  // ---- A5 ON-CHIP DIRECT BRIDGE (y=294..350) ----
  const l0cToUbPts = [{ x: 820, y: 118 }, { x: 868, y: 118 }, { x: 868, y: 304 }, { x: 420, y: 304 }, { x: 420, y: 372 }];
  drawOrthoPath(ctx, l0cToUbPts, th.teal, a5Mode === 'attention' && stepIdx === 1 ? 2.8 : 1.9);
  drawUnitBadge(ctx, 662, 304, '★ A5 NEW: FixPipe L0C→UB 直通 (Dual SplitM/N · NZ→ND)', th.tealText, th.tealFill, 326, 18);

  const ubToL1Pts = [{ x: 316, y: 372 }, { x: 316, y: 182 }];
  drawOrthoPath(ctx, ubToL1Pts, th.amber, a5Mode === 'attention' && stepIdx === 4 ? 2.8 : 1.9);
  drawUnitBadge(ctx, 316, 322, '★ UB→L1 (ND→NZ)', th.amberText, th.amberFill, 114, 18);

  const selSC = a5Sel === 'sc';
  rrect(ctx, 458, 318, 410, 24, 6, selSC || scHot ? th.violetFill : th.panel, th.violet, selSC || scHot ? 2.2 : 1.4);
  txt(ctx, scHot ? '★ SC 32 Semaphores — 单流阻塞（SU 与 MTE2 不停顿！）' : '★ SC (32 Semaphores): 0–15→AIV0 · 16–31→AIV1 · Per-Pipe Wait', 663, 330.5, th.violetText, 9.3, 'center', '800', true);

  // ---- AIV CONTAINER (y=352..552) ----
  ctx.save();
  if (dimAIV) ctx.globalAlpha = 0.28;
  rrect(ctx, 170, 352, 732, 200, 12, th.panel, th.teal, 1.5);
  txt(ctx, 'AIV · Vector Core (×2: AIV0 & AIV1)', 184, 362.5, th.tealText, 10.2, 'left', '800', true);
  let a5AivRightTxt = 'A5 升级：UB 256KB · 32-VReg + 7 Mask · 32 BufID · SIMT';
  let a5AivRightCol = th.muted;
  if (a5Mode === 'softmax' && stepIdx === 0 && u > 0.55) { a5AivRightTxt = '★ rls_buf(MTE2, B0) → 移交 Vector'; a5AivRightCol = th.violetText; }
  else if (a5Mode === 'softmax' && stepIdx === 2) { a5AivRightTxt = '★ VReg 全链融合：0 次中间 UB 读写 · 无需 pipe_barrier(V)'; a5AivRightCol = th.greenText; }
  else if (a5Mode === 'softmax' && stepIdx === 4 && u > 0.55) { a5AivRightTxt = '★ rls_buf(MTE3, B0) ✓ 自动释放 WAR 令牌'; a5AivRightCol = th.greenText; }
  else if (a5Mode === 'attention' && (stepIdx === 0 || stepIdx === 1)) { a5AivRightTxt = '★ SC 仅阻塞 Vector · SU 与 MTE2 并发预取 ✓'; a5AivRightCol = th.greenText; }
  txt(ctx, a5AivRightTxt, 888, 362.5, a5AivRightCol, 9.0, 'right', '800', true);

  drawOrthoPath(ctx, [{ x: 148, y: 386 }, { x: 280, y: 386 }], th.blue, 1.8);
  drawUnitBadge(ctx, 218, 386, 'MTE2', th.amberText, th.amberFill, 42, 16);
  drawOrthoPath(ctx, [{ x: 280, y: 414 }, { x: 148, y: 414 }], th.green, 1.8);
  drawUnitBadge(ctx, 218, 414, 'MTE3', th.amberText, th.amberFill, 42, 16);

  rrect(ctx, 280, 372, 172, 66, 8, a5Sel === 'ub' ? th.blueFill : th.panel2, th.blue, a5Sel === 'ub' ? 2.4 : 1.6);
  txt(ctx, 'Unified Buffer · 256 KB↑', 366, 387, th.blueText, 10.2, 'center', '800');
  txt(ctx, '8BG×2×16KB · 32B对齐', 366, 403, th.muted, 8.4, 'center', '700', true);
  rrect(ctx, 294, 413, 144, 18, 4, th.tealFill, th.teal, 1.1);
  txt(ctx, '可复用 ≤128KB SIMT DCache', 366, 422.5, th.tealText, 8.2, 'center', '800');

  drawArrow(ctx, 452, 392, 498, 392, th.violet, 1.8);
  drawArrow(ctx, 498, 414, 452, 414, th.violet, 1.8);
  txt(ctx, 'vlds', 475, 382, th.violetText, 8.6, 'center', '800', true);
  txt(ctx, 'vsts', 475, 425, th.violetText, 8.6, 'center', '800', true);

  const vregHot = (a5Mode === 'softmax' && (stepIdx === 1 || stepIdx === 2)) || (a5Mode === 'attention' && stepIdx === 3);
  rrect(ctx, 498, 372, 156, 66, 8, a5Sel === 'vreg' || vregHot ? th.violetFill : th.panel2, th.violet, a5Sel === 'vreg' || vregHot ? 2.4 : 1.8);
  txt(ctx, '★ VReg + Mask File', 576, 388, th.violetText, 10.2, 'center', '800');
  txt(ctx, '32 × 256B (!pto.vreg)', 576, 405, th.ink, 9.0, 'center', '700', true);
  txt(ctx, '7 × Mask (!pto.mask)', 576, 422, th.muted, 8.6, 'center', '700', true);

  drawArrow(ctx, 654, 381, 690, 381, th.green, 1.8);
  drawArrow(ctx, 690, 395, 654, 395, th.green, 1.8);

  const simdHot = (a5Mode === 'softmax' && stepIdx === 2) || (a5Mode === 'attention' && stepIdx === 3);
  rrect(ctx, 690, 372, 196, 31, 7, a5Sel === 'simd' || simdHot ? th.greenFill : th.panel2, th.green, a5Sel === 'simd' || simdHot ? 2.4 : 1.6);
  txt(ctx, 'SIMD ALU (VReg↔VReg · MX)', 788, 388, th.greenText, 9.6, 'center', '800');

  const simtHot = a5Sel === 'simt' || a5Sel === 'simt_gm';
  rrect(ctx, 690, 407, 196, 31, 7, simtHot ? th.violetFill : th.panel2, th.violet, simtHot ? 2.4 : 1.6);
  txt(ctx, '★ SIMT Unit (Warp + Threads)', 788, 423, th.violetText, 9.4, 'center', '800');

  // A5 SIMT direct global load/store path (__ldg / __stg) ↔ L2/GM (with optional UB SIMT DCache tap)
  const simtLw = simtHot ? 2.1 : 1.5;
  drawOrthoPath(ctx, [{ x: 788, y: 438 }, { x: 788, y: 454 }, { x: 148, y: 454 }], th.teal, simtLw, true, true);
  drawOrthoPath(ctx, [{ x: 788, y: 454 }, { x: 788, y: 438 }], th.teal, simtLw, true, true);
  drawOrthoPath(ctx, [{ x: 366, y: 454 }, { x: 366, y: 438 }], th.teal, simtLw, true, true);
  ctx.save();
  ctx.fillStyle = th.teal;
  ctx.beginPath();
  ctx.arc(366, 454, 2.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  rrect(ctx, 183, 446.5, 70, 15, 4.5, th.tealFill, th.teal, simtHot ? 2.2 : 1.25);
  txt(ctx, 'SIMT LD/ST', 218, 454.5, th.tealText, 8.6, 'center', '800', true);
  txt(ctx, '__ldg / __stg', 734, 446, th.tealText, 7.8, 'center', '800', true);

  // AIV Control Plane (bidirectional Scalar ↔ DCache ↔ L2/GM + ICache → Scalar)
  drawOrthoPath(ctx, [{ x: 148, y: 483 }, { x: 196, y: 483 }], th.blue, 1.3);
  drawOrthoPath(ctx, [{ x: 196, y: 494 }, { x: 148, y: 494 }], th.green, 1.3);
  drawOrthoPath(ctx, [{ x: 148, y: 523 }, { x: 196, y: 523 }], th.rose, 1.3, true);
  rrect(ctx, 196, 474, 76, 28, 6, th.blueFill, th.blue, a5Sel === 'aiv_dcache' ? 2.4 : 1.3);
  txt(ctx, 'DCache', 234, 483.5, th.blueText, 9.0, 'center', '800', true);
  txt(ctx, 'R/W · dcci', 234, 495, th.greenText, 7.2, 'center', '700', true);
  rrect(ctx, 196, 510, 76, 26, 6, th.blueFill, th.blue, 1.2);
  txt(ctx, 'ICache', 234, 523.5, th.blueText, 9.2, 'center', '700', true);

  drawOrthoPath(ctx, [{ x: 272, y: 484 }, { x: 314, y: 484 }], th.blue, 1.3);
  drawOrthoPath(ctx, [{ x: 314, y: 495 }, { x: 272, y: 495 }], th.green, 1.3);
  drawOrthoPath(ctx, [{ x: 272, y: 521 }, { x: 314, y: 521 }], th.rose, 1.3, true);
  rrect(ctx, 314, 478, 80, 52, 8, a5Sel === 'aiv_scalar' ? th.greenFill : th.panel2, th.green, a5Sel === 'aiv_scalar' ? 2.4 : 1.5);
  txt(ctx, 'Scalar', 354, 496, th.greenText, 10.8, 'center', '800');
  txt(ctx, 'SU · 并发 ✓', 354, 514, th.greenText, 8.3, 'center', '700', true);
  drawArrow(ctx, 394, 504, 412, 504, th.rose, 1.5, true);
  drawDiamond(ctx, 444, 504, 32, 20, th.amberFill, th.amber, '指令序列', th.amberText);

  drawOrthoPath(ctx, [{ x: 476, y: 504 }, { x: 488, y: 504 }, { x: 488, y: 488 }, { x: 500, y: 488 }], th.rose, 1.4, true);
  drawOrthoPath(ctx, [{ x: 488, y: 504 }, { x: 488, y: 523 }, { x: 500, y: 523 }], th.rose, 1.4, true);

  drawQueueBox(ctx, 500, 474, 186, 28, 'Vector / SIMT', qAiv.vec[0], qAiv.vec[1]);
  drawQueueBox(ctx, 698, 474, 188, 28, 'MTE2/3 / UB→L1', qAiv.mte[0], qAiv.mte[1]);
  drawQueueBox(ctx, 500, 509, 186, 28, '★ BufID (0..31)', a5Sel === 'bufid' || bufHot ? (qAiv.buf[0] === 'idle' ? 'sync' : qAiv.buf[0]) : 'idle', qAiv.buf[1] || '32-Slot');
  drawQueueBox(ctx, 698, 509, 188, 28, '★ Per-Pipe SC', qAiv.sc[0], qAiv.sc[1] || '32 Sem');
  ctx.restore();

  // ---- LIVE OPERATOR PACKETS & SYNC CALLOUTS FOR A5 ----
  if (a5Mode === 'softmax') {
    drawPathPacket(ctx, [{ x: 354, y: 504 }, { x: 444, y: 504 }, { x: 488, y: 488 }, { x: 592, y: 488 }], (p * 5) % 1, th.rose, null, { radius: 3.4 });
    if (stepIdx === 0) {
      drawPathPacket(ctx, [{ x: 48, y: 386 }, { x: 120, y: 386 }, { x: 280, y: 386 }], u, th.blue, 'tload X → UB');
    } else if (stepIdx === 1) {
      drawPathPacket(ctx, [{ x: 452, y: 392 }, { x: 498, y: 392 }, { x: 576, y: 392 }], u, th.violet, 'vlds X → V0..V7');
    } else if (stepIdx === 2) {
      drawPathPacket(ctx, [{ x: 654, y: 381 }, { x: 788, y: 388 }, { x: 654, y: 395 }, { x: 576, y: 405 }], (u * 2) % 1, th.green, u < 0.5 ? 'rowmax/sub/exp' : 'rowsum/div (VReg)');
    } else if (stepIdx === 3) {
      drawPathPacket(ctx, [{ x: 498, y: 414 }, { x: 452, y: 414 }, { x: 366, y: 414 }], u, th.violet, 'vsts Y → UB');
      if (u > 0.45) drawSyncCallout(ctx, 576, 454, 'mem_bar(VST_VLD) + rls B0', th.amberText, th.amberFill, 166, 18);
    } else {
      drawPathPacket(ctx, [{ x: 280, y: 414 }, { x: 120, y: 414 }, { x: 48, y: 414 }], u, th.green, 'tstore Y → GM', { labelBelow: true });
    }
    drawStepBar(ctx, 560, A5_STEPS.softmax, stepIdx, u, th.violet, th.violetFill, th.violetText);
    drawStageNote(ctx, 'A5 Softmax 革新：VReg 全链融合消除中间 UB 往返与 pipe_barrier(V)，32-Slot BufID 自动闭环 WAR + mem_bar 保序', th.violetText);
  } else if (a5Mode === 'tmatmul') {
    drawPathPacket(ctx, [{ x: 404, y: 250 }, { x: 490, y: 250 }, { x: 536, y: 234 }, { x: 616, y: 234 }], (p * 5) % 1, th.rose, null, { radius: 3.4 });
    if (stepIdx === 0) {
      drawPathPacket(ctx, [{ x: 48, y: 128 }, { x: 120, y: 128 }, { x: 280, y: 128 }], u, th.blue, 'FP8/4 + E8M0 → L1');
      if (u > 0.55) drawSyncCallout(ctx, 324, 72, 'rls_buf(MTE2, B0) → MTE1', th.violetText, th.violetFill, 156, 19);
    } else if (stepIdx === 1) {
      drawPathPacket(ctx, [{ x: 368, y: 92 }, { x: 444, y: 92 }], u, th.violet, 'L0A+ScaleL');
      drawPathPacket(ctx, [{ x: 368, y: 119 }, { x: 444, y: 119 }], u, th.violet, null, { radius: 3.8 });
      drawPathPacket(ctx, [{ x: 368, y: 149 }, { x: 444, y: 149 }], u, th.violet, null, { radius: 3.4 });
      if (u > 0.55) drawSyncCallout(ctx, 512, 57, 'rls_buf(MTE1, B1) → M', th.violetText, th.violetFill, 148, 19);
    } else if (stepIdx === 2) {
      drawPathPacket(ctx, [{ x: 580, y: 102 }, { x: 645, y: 118 }, { x: 712, y: 118 }], u, th.green, 'tmatmul.mx → L0C(256K)');
      if (u > 0.5) drawSyncCallout(ctx, 766, 63, '★ Unit Flag: M→FIX (SET)', th.amberText, th.amberFill, 156, 19);
    } else if (stepIdx === 3) {
      drawPathPacket(ctx, [{ x: 766, y: 158 }, { x: 766, y: 198 }, { x: 120, y: 198 }, { x: 48, y: 198 }], u, th.green, 'FixPipe(+FP 4KB) → GM');
      if (u > 0.55) drawSyncCallout(ctx, 766, 63, '★ Unit Flag: FIX→M (CLR)', th.greenText, th.greenFill, 156, 19);
    } else {
      drawPathPacket(ctx, [{ x: 368, y: 92 }, { x: 444, y: 92 }], u, th.teal, 'BufID B1 自动 WAR · K+1');
      drawSyncCallout(ctx, 512, 57, '★ 32-Slot BufID 免 Prime/Drain', th.tealText, th.tealFill, 174, 19);
    }
    drawStepBar(ctx, 560, A5_STEPS.tmatmul, stepIdx, u, th.violet, th.violetFill, th.violetText);
    drawStageNote(ctx, 'A5 TMatmul.mx：ScaleL/R(4KB) + 256KB L0C 支持原生 MXFP8/4，32-Slot BufID + Unit Flag 实现零开销 K-loop 流水', th.violetText);
  } else {
    // FlashAttention on A5 (L2L + SC Per-Pipe Wait!)
    if (stepIdx === 0) {
      drawPathPacket(ctx, [{ x: 580, y: 102 }, { x: 645, y: 118 }, { x: 712, y: 118 }], u, th.green, '1. Cube: Q@Kᵀ → L0C');
      drawPathPacket(ctx, [{ x: 48, y: 386 }, { x: 120, y: 386 }, { x: 280, y: 386 }], u, th.blue, 'MTE2 并发预取✓', { labelBelow: true });
    } else if (stepIdx === 1) {
      drawPathPacket(ctx, l0cToUbPts, u, th.teal, '2. L0C→UB 直通 (S=QKᵀ)');
      drawPathPacket(ctx, [{ x: 48, y: 386 }, { x: 120, y: 386 }, { x: 280, y: 386 }], (u * 1.4) % 1, th.blue, null, { radius: 3.8 });
    } else if (stepIdx === 2) {
      drawSyncCallout(ctx, 663, 330, '★ SC: set_intra_block(sem0) → 解锁 Vector ✓', th.greenText, th.greenFill, 260, 22);
      drawPathPacket(ctx, [{ x: 663, y: 342 }, { x: 663, y: 474 }, { x: 593, y: 474 }], u, th.violet, 'sem0 ✓');
    } else if (stepIdx === 3) {
      if (u < 0.28) {
        drawPathPacket(ctx, [{ x: 452, y: 392 }, { x: 498, y: 392 }, { x: 576, y: 392 }], u / 0.28, th.violet, '4a. vlds S→VReg');
      } else if (u < 0.74) {
        drawPathPacket(ctx, [{ x: 654, y: 381 }, { x: 788, y: 388 }, { x: 654, y: 395 }, { x: 576, y: 405 }], (u - 0.28) / 0.46, th.green, '4b. VReg Online Softmax');
      } else {
        drawPathPacket(ctx, [{ x: 498, y: 414 }, { x: 452, y: 414 }, { x: 366, y: 414 }], (u - 0.74) / 0.26, th.violet, '4c. vsts P→UB');
        drawSyncCallout(ctx, 475, 454, 'mem_bar(VST_VLD)', th.amberText, th.amberFill, 128, 19);
      }
    } else {
      if (u < 0.52) {
        drawPathPacket(ctx, ubToL1Pts, u / 0.52, th.amber, '5a. UB→L1 直通 (P)');
      } else {
        drawPathPacket(ctx, [{ x: 368, y: 92 }, { x: 580, y: 92 }, { x: 645, y: 118 }, { x: 712, y: 118 }], (u - 0.52) / 0.48, th.green, '5b. SC sem1 + Cube P@V');
      }
    }
    drawStepBar(ctx, 560, A5_STEPS.attention, stepIdx, u, th.teal, th.tealFill, th.tealText);
    drawStageNote(ctx, 'A5 FlashAttention 跃升：L0C→UB 与 UB→L1 双向片上直通实现 0× GM 往返，SC 信号量仅阻塞单流让 MTE2 持续并发！', th.tealText);
  }
}

// =========================================================================
// SIM A3: Interactive Physical vs Valid Shape & 32B Alignment Visualizer
// =========================================================================
let alignDtype = 'f32';
let alignValidCols = 10;
let alignPadApplied = true;

function drawAlignSim(ctx, t) {
  const th = T();
  drawGridBg(ctx, ASIM_W, 330);
  const elemBytes = alignDtype === 'f32' ? 4 : (alignDtype === 'f16' ? 2 : 1);
  const elemsPer32B = 32 / elemBytes;
  const banks = Math.ceil((alignValidCols * elemBytes) / 32);
  const physCols = banks * elemsPer32B;
  const padCols = physCols - alignValidCols;
  const rowBytes = banks * 32;
  const pulse = (t % 2.4) / 2.4;

  txt(ctx, 'SIM A3 · 32B 硬件对齐与 Physical vs Valid Shape 实时解剖', 26, 26, th.blueText, 12.5, 'left', '800', true);
  txt(ctx, `dtype=${alignDtype} (${elemBytes}B) · 每 32B Bank 含 ${elemsPer32B} 元素`, ASIM_W - 26, 26, th.muted, 11, 'right', '700', true);

  const pills = [
    { x: 26, w: 196, t: `Valid Cols = ${alignValidCols}`, s: `真实有效数据 (${alignValidCols * elemBytes} B)`, c: th.blue, f: th.blueFill },
    { x: 236, w: 204, t: `Physical Cols = ${physCols}`, s: `32B 向上对齐 (${rowBytes} B / 行)`, c: th.violet, f: th.violetFill },
    { x: 454, w: 196, t: `Padding = ${padCols} 元素`, s: padCols === 0 ? '完美对齐，无无效尾槽' : (alignPadApplied ? 'tfillpad 已填安全值 ✓' : '含未定义垃圾值 ⚠'), c: padCols === 0 ? th.green : (alignPadApplied ? th.teal : th.rose), f: padCols === 0 ? th.greenFill : (alignPadApplied ? th.tealFill : th.roseFill) },
    { x: 664, w: 210, t: `占用 ${banks} × 32B Bank`, s: `有效带宽利用率 ${Math.round((alignValidCols / physCols) * 100)}%`, c: th.amber, f: th.amberFill }
  ];
  pills.forEach(b => {
    rrect(ctx, b.x, 46, b.w, 54, 9, b.f, b.c, 1.4);
    txt(ctx, b.t, b.x + b.w / 2, 65, b.c, 11.5, 'center', '800', true);
    txt(ctx, b.s, b.x + b.w / 2, 85, th.ink2, 9.8, 'center', '600');
  });

  const gx = 78, gy = 122, gw = 790, rh = 44, gapY = 12;
  const maxColsToDraw = physCols;
  const cellW = gw / maxColsToDraw;

  for (let bk = 0; bk < banks; bk++) {
    const bx = gx + bk * elemsPer32B * cellW;
    const bw = elemsPer32B * cellW;
    rrect(ctx, bx + 2, 108, bw - 4, 16, 4, th.panel2, th.panelBorder, 1);
    txt(ctx, `32B Bank #${bk} (offset +${bk * 32}B)`, bx + bw / 2, 116, th.muted, 9.2, 'center', '700', true);
  }

  for (let r = 0; r < 3; r++) {
    const y = gy + 12 + r * (rh + gapY);
    txt(ctx, `Row ${r}`, 44, y + rh / 2, th.ink2, 10.5, 'center', '700', true);
    for (let c = 0; c < maxColsToDraw; c++) {
      const x = gx + c * cellW;
      const isValid = c < alignValidCols;
      const fill = isValid ? th.blueFill : (alignPadApplied ? th.tealFill : th.roseFill);
      const stroke = isValid ? th.blue : (alignPadApplied ? th.teal : th.rose);
      rrect(ctx, x + 1.5, y, Math.max(4, cellW - 3), rh, 4, fill, stroke, 1.1);
      if (cellW >= 18) {
        const lbl = isValid ? (cellW >= 26 ? `v${c}` : '·') : (alignPadApplied ? '0' : '?');
        txt(ctx, lbl, x + cellW / 2, y + rh / 2, isValid ? th.blueText : (alignPadApplied ? th.tealText : th.roseText), cellW >= 26 ? 9.5 : 8.5, 'center', '700', true);
      }
    }
    if (padCols > 0) {
      const sepX = gx + alignValidCols * cellW;
      ctx.save(); ctx.strokeStyle = th.rose; ctx.lineWidth = 2; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(sepX, y - 3); ctx.lineTo(sepX, y + rh + 3); ctx.stroke(); ctx.restore();
    }
  }

  const scanX = gx + pulse * (alignValidCols * cellW);
  ctx.save(); ctx.strokeStyle = th.blue; ctx.globalAlpha = 0.55; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(scanX, gy + 12); ctx.lineTo(scanX, gy + 12 + 3 * rh + 2 * gapY); ctx.stroke(); ctx.restore();

  const note = padCols === 0
    ? `当前 Valid Cols=${alignValidCols} 恰好是 ${elemsPer32B} 的整数倍，完美落满 ${banks} 个 32B Bank，无需 Padding！`
    : (alignPadApplied
      ? `尾部 ${padCols} 个无效槽位已通过 tfillpad 填充安全值（Sum 填 0，Max 填 -∞），后续 trowsum / trowmax 结果完全准确`
      : `警告：尾部 ${padCols} 个无效槽位残留 UB 旧数据（?），若直接做归约（trowsum/trowmax）会污染计算结果！`);
  rrect(ctx, 18, 296, ASIM_W - 36, 24, 7, th.panel, th.panelBorder, 1);
  txt(ctx, note, ASIM_W / 2, 308, padCols > 0 && !alignPadApplied ? th.roseText : th.blueText, 11, 'center', '700');
}

// =========================================================================
// SIM A4: PlanMemory 2D Reuse & Double-Buffering Ping-Pong
// =========================================================================
let aMemMode = 'memplan';

function drawAscendMem(ctx, t) {
  const th = T();
  drawGridBg(ctx, ASIM_W, ASIM_H);
  const p = (t % 4.4) / 4.4;

  if (aMemMode === 'memplan') {
    txt(ctx, 'SIM A4 · PlanMemory 静态内存规划：活跃区间复用（写回 alloc_tile addr → TASSIGN）', 28, 30, th.greenText, 12.5, 'left', '800', true);
    const ox = 110, oy = 68, gw = 746, gh = 286;
    rrect(ctx, ox, oy, gw, gh, 10, th.panel, th.panelBorder, 1.3);
    for (let kb = 0; kb <= 24; kb += 4) {
      const y = oy + gh - (kb / 24) * gh;
      txt(ctx, `${kb} KiB`, ox - 12, y, th.muted, 10, 'right', '600', true);
      ctx.save(); ctx.strokeStyle = th.grid; ctx.beginPath(); ctx.moveTo(ox, y); ctx.lineTo(ox + gw, y); ctx.stroke(); ctx.restore();
    }
    ['0:tload x', '1:tload y', '2:tadd', '3:texp', '4:trowsum', '5:tstore'].forEach((lbl, i) => {
      txt(ctx, lbl, ox + (i + 0.5) * (gw / 6), oy + gh + 18, th.ink2, 10, 'center', '700', true);
    });
    const allocs = [
      { name: 't_x (8 KiB) @ 0x0000', t0: 0.1, t1: 2.6, a0: 0, sz: 8, c: th.blue, f: th.blueFill },
      { name: 't_y (8 KiB) @ 0x2000', t0: 0.8, t1: 2.6, a0: 8, sz: 8, c: th.teal, f: th.tealFill },
      { name: 't_sum (8 KiB) @ 0x4000', t0: 2.0, t1: 4.1, a0: 16, sz: 8, c: th.violet, f: th.violetFill },
      { name: 't_exp (8 KiB) 复用 0x0000!', t0: 2.8, t1: 5.5, a0: 0, sz: 8, c: th.green, f: th.greenFill },
      { name: 'tmp_red (4 KiB) 复用 0x2000!', t0: 3.6, t1: 4.9, a0: 8, sz: 4, c: th.amber, f: th.amberFill }
    ];
    const curT = p * 6;
    allocs.forEach(a => {
      const rx = ox + (a.t0 / 6) * gw, rw = ((a.t1 - a.t0) / 6) * gw;
      const ry = oy + gh - ((a.a0 + a.sz) / 24) * gh, rh = (a.sz / 24) * gh;
      const live = curT >= a.t0 && curT <= a.t1;
      rrect(ctx, rx, ry + 2, rw, rh - 4, 7, a.f, a.c, live ? 2.4 : 1.3);
      txt(ctx, a.name, rx + rw / 2, ry + rh / 2, a.c, 10.5, 'center', '700', true);
    });
    const cx = ox + (curT / 6) * gw;
    ctx.save(); ctx.strokeStyle = th.rose; ctx.lineWidth = 1.6; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(cx, oy); ctx.lineTo(cx, oy + gh); ctx.stroke(); ctx.restore();
    drawStageNote(ctx, '原本 5 个 Tile 需 36 KiB，PlanMemory 根据活跃区间复写已释放的 0x0000 / 0x2000，将峰值 UB 占用压缩至 24 KiB', th.greenText);
  } else {
    txt(ctx, 'SIM A4 · alloc_multi_tile 双缓冲（Ping-Pong）流水线：MTE2 搬入与 PIPE_V 计算完全重叠', 28, 30, th.violetText, 12.2, 'left', '800', true);
    rrect(ctx, 28, 60, 844, 126, 11, th.panel, th.rose, 1.3);
    txt(ctx, '单缓冲（无 Ping-Pong）：必须等上一块算完才能搬下一块，硬件大量空转', 48, 82, th.roseText, 11.2, 'left', '800');
    const ser = ['Load B0', 'Comp B0', 'Store B0', 'Load B1', 'Comp B1', 'Store B1'];
    ser.forEach((s, i) => {
      const x = 48 + i * 134;
      const col = i % 3 === 0 ? th.blue : (i % 3 === 1 ? th.violet : th.green);
      const fill = i % 3 === 0 ? th.blueFill : (i % 3 === 1 ? th.violetFill : th.greenFill);
      rrect(ctx, x, 102, 124, 54, 7, fill, col, 1.3);
      txt(ctx, s, x + 62, 129, col, 11, 'center', '700', true);
    });

    rrect(ctx, 28, 206, 844, 174, 11, th.panel, th.green, 1.6);
    txt(ctx, '双缓冲 Ping-Pong（Slot 0 @ 0x0000 与 Slot 1 @ 0x4000 交替）：三条流水线并发满载', 48, 228, th.greenText, 11.2, 'left', '800');
    const cx = lerp(130, 846, p);
    ctx.save(); ctx.strokeStyle = th.rose; ctx.lineWidth = 1.6; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(cx, 242); ctx.lineTo(cx, 370); ctx.stroke(); ctx.restore();

    const rows = [
      { lbl: 'MTE2', y: 248, items: [[134, 'Load S0 (k=0)'], [280, 'Load S1 (k=1)'], [426, 'Load S0 (k=2)'], [572, 'Load S1 (k=3)']], c: th.blue, f: th.blueFill },
      { lbl: 'PIPE_V', y: 288, items: [[280, 'Comp S0 (k=0)'], [426, 'Comp S1 (k=1)'], [572, 'Comp S0 (k=2)'], [718, 'Comp S1 (k=3)']], c: th.violet, f: th.violetFill },
      { lbl: 'MTE3', y: 328, items: [[426, 'Store S0 (k=0)'], [572, 'Store S1 (k=1)'], [718, 'Store S0 (k=2)']], c: th.green, f: th.greenFill }
    ];
    rows.forEach(r => {
      txt(ctx, r.lbl, 76, r.y + 16, r.c, 10.5, 'center', '800', true);
      r.items.forEach(([x, lbl]) => {
        const hit = cx >= x && cx <= x + 136;
        rrect(ctx, x, r.y, 136, 32, 6, r.f, r.c, hit ? 2.2 : 1.2);
        txt(ctx, lbl, x + 68, r.y + 16, r.c, 10, 'center', '700', true);
      });
    });
    drawStageNote(ctx, '双缓冲用 2 倍 UB 换取近 2× 吞吐；A3 需独立 EventID + prime/drain，A5 用 32-Slot BufID 即可自动无锁轮转', th.violetText);
  }
}

// =========================================================================
// SIM A5: 4-Mode Precision Sync & Pipeline Visualizer (A3 vs A5)
// =========================================================================
let aSyncMode = 'flag';

function drawAscendSync(ctx, t) {
  const th = T();
  drawGridBg(ctx, SYNC_W, SYNC_H);
  const p = (t % 5.2) / 5.2;

  if (aSyncMode === 'flag') {
    // MODE 1: A3 4-Pipe Async Timeline (PIPE_S Scalar Issue + MTE2 + V + MTE3 + RAW/WAR/Barrier)
    txt(ctx, 'SIM A5 · Ascend A3 异步四流水线：PIPE_S 超前发射 + EventID (E0..E7) RAW/WAR + pipe_barrier(V)', 22, 24, th.blueText, 11.8, 'left', '800', true);

    // Top 8-EventID Hardware Pool strip
    rrect(ctx, 22, 42, 876, 38, 8, th.panel, th.panelBorder, 1.2);
    txt(ctx, 'A3 硬件 EventID 池 (仅 8 槽/流对 · 0 BufID):', 36, 61, th.muted, 9.6, 'left', '700', true);
    for (let e = 0; e < 8; e++) {
      const ex = 314 + e * 72;
      const inUse = e <= 2;
      const col = e === 0 || e === 1 ? th.amber : (e === 2 ? th.rose : th.slotBorder);
      const fill = e === 0 || e === 1 ? th.amberFill : (e === 2 ? th.roseFill : th.slotFill);
      rrect(ctx, ex, 49, 64, 24, 5, fill, col, inUse ? 1.5 : 1);
      const tag = e === 0 ? 'E0 RAW' : (e === 1 ? 'E1 RAW' : (e === 2 ? 'E2 WAR' : `E${e} Free`));
      txt(ctx, tag, ex + 32, 61.5, inUse ? col : th.muted, 8.8, 'center', '800', true);
    }

    const lanes = [
      { name: 'PIPE_S\n(Scalar 发射)', y: 92, h: 66, c: th.amber, f: th.amberFill },
      { name: 'PIPE_MTE2\n(GM → UB)', y: 170, h: 80, c: th.blue, f: th.blueFill },
      { name: 'PIPE_V\n(UB-to-UB)', y: 262, h: 86, c: th.violet, f: th.violetFill },
      { name: 'PIPE_MTE3\n(UB → GM)', y: 360, h: 80, c: th.green, f: th.greenFill }
    ];
    lanes.forEach(L => {
      rrect(ctx, 22, L.y, 876, L.h, 9, th.panel, th.panelBorder, 1.2);
      const ls = L.name.split('\n');
      txt(ctx, ls[0], 80, L.y + L.h / 2 - 9, L.c, 10.6, 'center', '800', true);
      txt(ctx, ls[1], 80, L.y + L.h / 2 + 10, th.muted, 8.8, 'center', '600');
    });

    const cx = lerp(146, 878, p);
    ctx.save(); ctx.strokeStyle = th.rose; ctx.lineWidth = 1.6; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(cx, 88); ctx.lineTo(cx, 446); ctx.stroke(); ctx.restore();

    // Scalar early-issue blocks (proves async dispatch!)
    const sBlks = [
      { x: 148, w: 66, lbl: 'iss MTE2' },
      { x: 220, w: 68, lbl: 'iss V+Bar' },
      { x: 294, w: 68, lbl: 'iss MTE3' },
      { x: 374, w: 72, lbl: 'iss MTE2#1' },
      { x: 452, w: 68, lbl: 'iss V#1' }
    ];
    sBlks.forEach(b => {
      const hit = cx >= b.x && cx <= b.x + b.w;
      rrect(ctx, b.x, 106, b.w, 38, 6, th.amberFill, th.amber, hit ? 2.2 : 1.2);
      txt(ctx, b.lbl, b.x + b.w / 2, 125.5, th.amberText, 8.8, 'center', '800', true);
    });
    txt(ctx, 'SU 超前派发完指令即继续下轮循环 →', 690, 125, th.amberText, 9.5, 'center', '700');

    // Execution blocks
    const blks = [
      { x: 162, y: 186, w: 142, h: 48, lbl: 'TLOAD t0 (k=0)', c: th.blue, f: th.blueFill },
      { x: 318, y: 278, w: 96, h: 52, lbl: 'TADD t0→t2', c: th.violet, f: th.violetFill },
      { x: 444, y: 278, w: 96, h: 52, lbl: 'TEXP t2→td', c: th.violet, f: th.violetFill },
      { x: 556, y: 376, w: 142, h: 48, lbl: 'TSTORE td (k=0)', c: th.green, f: th.greenFill },
      { x: 556, y: 186, w: 142, h: 48, lbl: 'TLOAD t0 (k=1)', c: th.blue, f: th.blueFill },
      { x: 714, y: 278, w: 146, h: 52, lbl: 'TADD+TEXP (k=1)', c: th.violet, f: th.violetFill }
    ];
    blks.forEach(b => {
      const hit = cx >= b.x && cx <= b.x + b.w;
      rrect(ctx, b.x, b.y, b.w, b.h, 7, b.f, b.c, hit ? 2.4 : 1.3);
      txt(ctx, b.lbl, b.x + b.w / 2, b.y + b.h / 2, b.c, 9.8, 'center', '800', true);
    });

    // Same-pipe barrier between TADD and TEXP on PIPE_V
    rrect(ctx, 419, 274, 20, 60, 4, th.roseFill, th.rose, 1.6);
    txt(ctx, 'B', 429, 304, th.roseText, 9.8, 'center', '800', true);
    txt(ctx, 'pipe_barrier(V)', 429, 342, th.roseText, 8.2, 'center', '800', true);

    // Sync arrows (RAW E0, RAW E1, WAR E2)
    drawArrow(ctx, 304, 234, 318, 278, th.amber, 2.2);
    drawUnitBadge(ctx, 348, 255, 'RAW: set/wait E0', th.amberText, th.amberFill, 102, 16);

    drawArrow(ctx, 540, 330, 556, 376, th.amber, 2.2);
    drawUnitBadge(ctx, 594, 353, 'RAW: set/wait E1', th.amberText, th.amberFill, 102, 16);

    drawArrow(ctx, 414, 278, 556, 234, th.rose, 2.2, true);
    drawUnitBadge(ctx, 488, 248, 'WAR: E2 (等读完t0再覆写)', th.roseText, th.roseFill, 144, 16);

    drawStageNote(ctx, 'A3 流水线特征：Scalar 提前发射，同管 UB-to-UB 写后读必须插 pipe_barrier(V)，跨迭代 WAR 需显式 EventID + prime/drain', th.blueText);

  } else if (aSyncMode === 'unitflag') {
    // MODE 2: Cube Hardware Unit Flag (PIPE_M <-> PIPE_FIX, A3 & A5 common!)
    txt(ctx, 'SIM A5 · Cube 硬件 Unit Flag（A3 / A5 通用）：1-bit 状态机同时替代 M→FIX RAW 与 FIX→M WAR', 22, 24, th.greenText, 11.8, 'left', '800', true);

    // 4 phases over animation cycle
    const phase = Math.floor(p * 4) % 4;
    // Top lane: PIPE_M (Cube MAD)
    rrect(ctx, 22, 56, 876, 116, 11, th.panel, th.violet, 1.5);
    txt(ctx, 'PIPE_M', 86, 104, th.violetText, 11.2, 'center', '800', true);
    txt(ctx, '(Cube MAD)', 86, 124, th.muted, 9.2, 'center', '700');
    const mSteps = [
      { x: 154, w: 162, title: 'MAD k=0 (Partial)', sub: 'AccPhase::Partial · 不改 uf', active: phase === 0, c: th.violet, f: th.violetFill },
      { x: 334, w: 186, title: 'MAD k=last (Final)', sub: 'wait uf==0 → 算完 set uf=1!', active: phase === 1, c: th.green, f: th.greenFill },
      { x: 706, w: 174, title: '下一 Tile MAD k=0', sub: '检测到 uf==0 → 立即启动!', active: phase === 3, c: th.violet, f: th.violetFill }
    ];
    mSteps.forEach(s => {
      rrect(ctx, s.x, 76, s.w, 76, 8, s.active ? s.f : th.panel2, s.c, s.active ? 2.5 : 1.3);
      txt(ctx, s.title, s.x + s.w / 2, 102, s.c, 10.6, 'center', '800', true);
      txt(ctx, s.sub, s.x + s.w / 2, 128, th.ink2, 9.2, 'center', '600');
    });

    // Middle: 1-Bit Hardware Unit Flag Register State Machine
    const ufVal = phase === 1 || phase === 2 ? 1 : 0;
    rrect(ctx, 22, 194, 876, 84, 11, ufVal ? th.amberFill : th.greenFill, ufVal ? th.amber : th.green, 1.8);
    txt(ctx, '每核 1-bit 硬件 Unit Flag 寄存器（零 EventID 消耗）', 196, 220, ufVal ? th.amberText : th.greenText, 11.4, 'center', '800');
    txt(ctx, ufVal ? 'uf = 1：L0C 累加完毕，允许 FixPipe 读出（锁定下一轮 MAD）' : 'uf = 0：L0C 空闲可写，允许 Cube MAD 累加（锁定 FixPipe）', 196, 250, th.ink2, 9.8, 'center', '700');

    // State indicator pills on right of middle strip
    rrect(ctx, 434, 210, 122, 52, 9, ufVal === 0 ? th.green : th.panel, th.green, 2);
    txt(ctx, 'uf = 0', 495, 228, ufVal === 0 ? '#fff' : th.greenText, 12, 'center', '800', true);
    txt(ctx, 'L0C 可累加', 495, 248, ufVal === 0 ? '#ecfdf5' : th.muted, 9.2, 'center', '700');

    drawArrow(ctx, 560, 226, 632, 226, th.amber, 2.2);
    txt(ctx, 'MAD Final', 596, 214, th.amberText, 8.8, 'center', '800', true);
    drawArrow(ctx, 632, 248, 560, 248, th.green, 2.2);
    txt(ctx, 'FIX Final', 596, 262, th.greenText, 8.8, 'center', '800', true);

    rrect(ctx, 636, 210, 122, 52, 9, ufVal === 1 ? th.amber : th.panel, th.amber, 2);
    txt(ctx, 'uf = 1', 697, 228, ufVal === 1 ? '#fff' : th.amberText, 12, 'center', '800', true);
    txt(ctx, 'L0C 待写出', 697, 248, ufVal === 1 ? '#fffbeb' : th.muted, 9.2, 'center', '700');

    rrect(ctx, 774, 212, 108, 48, 8, th.panel, th.panelBorder, 1.3);
    txt(ctx, '替代 2 对 Event', 828, 229, th.ink, 9.6, 'center', '800');
    txt(ctx, 'RAW + WAR', 828, 246, th.greenText, 9.6, 'center', '800', true);

    // Bottom lane: PIPE_FIX (FixPipe)
    rrect(ctx, 22, 300, 876, 124, 11, th.panel, th.teal, 1.5);
    txt(ctx, 'PIPE_FIX', 86, 352, th.tealText, 11.2, 'center', '800', true);
    txt(ctx, '(FixPipe 写回)', 86, 372, th.muted, 9.2, 'center', '700');

    const fSteps = [
      { x: 154, w: 344, title: '等待 uf == 1（L0C 尚未完成本轮 K 累加）', sub: '或正在写出上一块（双缓冲 L0C）', active: false, c: th.muted, f: th.panel2 },
      { x: 516, w: 224, title: 'FixPipe (STPhase::Final)', sub: 'wait uf==1 → 写出 L0C → clear uf=0!', active: phase === 2, c: th.teal, f: th.tealFill },
      { x: 756, w: 124, title: 'A3→GM / A5→UB', sub: '随路量化+NZ→ND', active: phase === 2, c: th.blue, f: th.blueFill }
    ];
    fSteps.forEach(s => {
      rrect(ctx, s.x, 322, s.w, 80, 8, s.active ? s.f : th.panel2, s.c, s.active ? 2.5 : 1.3);
      txt(ctx, s.title, s.x + s.w / 2, 350, s.c, 10.4, 'center', '800', true);
      txt(ctx, s.sub, s.x + s.w / 2, 376, th.ink2, 9.2, 'center', '600');
    });

    // Vertical handshake arrows between lanes and Unit Flag
    drawArrow(ctx, 427, 152, 427, 194, th.amber, 2.2);
    drawArrow(ctx, 628, 278, 628, 322, th.teal, 2.2);
    drawArrow(ctx, 680, 322, 680, 278, th.green, 2.2);
    drawArrow(ctx, 793, 194, 793, 152, th.green, 2.2);

    drawStageNote(ctx, 'Unit Flag 是 Ascend Cube 最经典的硬件同步优化：不占任何 EventID，仅在 K 循环末次 MAD 与末次 FixPipe 切换 1-bit 状态', th.greenText);

  } else if (aSyncMode === 'bufid') {
    // MODE 3: A5 32-Slot Global Hardware BufID (get_buf / rls_buf)
    txt(ctx, 'SIM A5 · Ascend A5 专属 32-Slot 全局硬件 BufID（get_buf / rls_buf · A3 硬件为 0）', 22, 24, th.violetText, 12.0, 'left', '800', true);
    const step = Math.floor(p * 4) % 4;

    // 32-Slot Pool visual (2 rows x 16 compact hardware slots!)
    rrect(ctx, 22, 48, 876, 118, 10, th.panel, th.violet, 1.5);
    txt(ctx, 'A5 硬件 32-Slot BufID 令牌池（BufID 0..31 全局跨流水线共享 · PTOBufidSyncPass 线性扫描物理分配）', 460, 66, th.violetText, 10.6, 'center', '800');
    for (let i = 0; i < 32; i++) {
      const row = Math.floor(i / 16);
      const colIdx = i % 16;
      const sx = 38 + colIdx * 53;
      const sy = 82 + row * 38;
      const isLoad = (i === 0 && step % 2 === 0) || (i === 1 && step % 2 === 1);
      const isVec = (i === 1 && step % 2 === 0) || (i === 0 && step % 2 === 1);
      const isStore = (i === 2 && step % 2 === 0) || (i === 3 && step % 2 === 1);
      const fill = isLoad ? th.blueFill : (isVec ? th.violetFill : (isStore ? th.greenFill : th.slotFill));
      const stroke = isLoad ? th.blue : (isVec ? th.violet : (isStore ? th.green : th.slotBorder));
      rrect(ctx, sx, sy, 47, 30, 5, fill, stroke, isLoad || isVec || isStore ? 2 : 1);
      txt(ctx, `B${i}`, sx + 23.5, sy + 10.5, isLoad || isVec || isStore ? stroke : th.muted, 9.2, 'center', '800', true);
      const st = isLoad ? 'MTE2' : (isVec ? 'V' : (isStore ? 'MTE3' : 'Free'));
      txt(ctx, st, sx + 23.5, sy + 22, isLoad || isVec || isStore ? th.ink : th.muted, 7.6, 'center', '700', true);
    }

    // Ping-Pong Slot 0 & Slot 1 holding independent BufIDs
    const s0Load = step % 2 === 0;
    [
      { x: 22, title: 'UB Slot 0 @ 0x0000 (绑定 BufID 0 / 2)', c: th.blue, loadOn: s0Load, vecOn: !s0Load, id: 0 },
      { x: 470, title: 'UB Slot 1 @ 0x4000 (绑定 BufID 1 / 3)', c: th.green, loadOn: !s0Load, vecOn: s0Load, id: 1 }
    ].forEach(s => {
      rrect(ctx, s.x, 182, 428, 178, 11, th.panel, s.c, 1.5);
      txt(ctx, s.title, s.x + 214, 204, s.c, 11.4, 'center', '800', true);
      rrect(ctx, s.x + 20, 224, 388, 56, 8, s.loadOn ? th.blueFill : th.panel2, s.loadOn ? th.blue : th.slotBorder, s.loadOn ? 2.2 : 1.1);
      txt(ctx, `MTE2: get_buf(MTE2, ${s.id}, 0) → TLOAD → rls_buf(MTE2, ${s.id}, 0)`, s.x + 214, 245, s.loadOn ? th.blueText : th.muted, 9.5, 'center', '800', true);
      txt(ctx, '拿到令牌即写，自动防 WAR 覆盖（无需反向 set_flag）', s.x + 214, 265, th.muted, 8.8, 'center', '600');

      rrect(ctx, s.x + 20, 290, 388, 56, 8, s.vecOn ? th.violetFill : th.panel2, s.vecOn ? th.violet : th.slotBorder, s.vecOn ? 2.2 : 1.1);
      txt(ctx, `PIPE_V: get_buf(V, ${s.id}, 0) → VReg 算子 → rls_buf(V, ${s.id}, 0)`, s.x + 214, 311, s.vecOn ? th.violetText : th.muted, 9.5, 'center', '800', true);
      txt(ctx, '释放令牌即归还所有权给下一轮 MTE2', s.x + 214, 331, th.muted, 8.8, 'center', '600');
    });

    // 3 Key Wins Banner (from official 01-pipeline-sync.md)
    const wins = [
      { x: 22, w: 282, t: '① 自动处理反向 WAR', s: '无需为每个 Buffer 额外配对反向 EventID' },
      { x: 319, w: 282, t: '② 零循环 Prime / Drain', s: '无需循环前预置 set_flag、循环后排空 wait_flag' },
      { x: 616, w: 282, t: '③ 无需 Loop Peeling', s: '复杂嵌套/非 1:1 步长循环免剥离，消除 8-Event 瓶颈' }
    ];
    wins.forEach(w => {
      rrect(ctx, w.x, 376, w.w, 62, 9, th.violetFill, th.violet, 1.3);
      txt(ctx, w.t, w.x + w.w / 2, 397, th.violetText, 10.8, 'center', '800');
      txt(ctx, w.s, w.x + w.w / 2, 420, th.ink2, 9.0, 'center', '600');
    });

    drawStageNote(ctx, 'A5 开启 --enable-bufid_sync 后，32 个全局物理 BufID 彻底取代易耗尽的 8-EventID，且同 ID 严禁嵌套', th.violetText);

  } else {
    // MODE 4: Split-Screen Cross-Core Comparison: A3 (L2G2L + FFTS+ SU-Stall) vs A5 (L2L + SC Per-Pipe Stall)
    txt(ctx, 'SIM A5 · AIC ↔ AIV 跨核协同本质对比：A3 (L2G2L + FFTS+ 整核阻塞) vs A5 (L2L 直通 + SC 流水线级阻塞)', 22, 24, th.tealText, 11.6, 'left', '800', true);

    // ---- LEFT HALF: Ascend A2/A3 ----
    rrect(ctx, 22, 48, 428, 398, 12, th.panel, th.amber, 1.6);
    txt(ctx, 'Ascend A2 / A3 — L2G2L + FFTS+ mode2', 236, 70, th.amberText, 11.6, 'center', '800', true);
    txt(ctx, '无片上 L0C→UB · 须绕道 GM FIFO · wait_flag_dev 整核停顿', 236, 89, th.muted, 9.0, 'center', '600');

    // A3 Data Path: AIC -> GM RingFIFO -> AIV0/1
    rrect(ctx, 38, 106, 112, 66, 8, th.violetFill, th.violet, 1.4);
    txt(ctx, 'AIC (L0C)', 94, 128, th.violetText, 10.2, 'center', '800', true);
    txt(ctx, 'FixPipe 写出', 94, 150, th.ink2, 8.8, 'center', '600');

    rrect(ctx, 180, 106, 112, 66, 8, th.roseFill, th.rose, 1.6);
    txt(ctx, 'GM RingFIFO', 236, 126, th.roseText, 10.0, 'center', '800', true);
    txt(ctx, '外部显存中转!', 236, 146, th.roseText, 8.6, 'center', '700');
    txt(ctx, '(L2G2L)', 236, 161, th.muted, 8.2, 'center', '700', true);

    rrect(ctx, 322, 106, 112, 66, 8, th.blueFill, th.blue, 1.4);
    txt(ctx, 'AIV0 & AIV1', 378, 128, th.blueText, 10.0, 'center', '800', true);
    txt(ctx, 'MTE2 拉入 UB', 378, 150, th.ink2, 8.8, 'center', '600');

    drawArrow(ctx, 150, 139, 180, 139, th.rose, 2);
    drawArrow(ctx, 292, 139, 322, 139, th.blue, 2);
    if (p < 0.5) drawPathPacket(ctx, [{ x: 150, y: 139 }, { x: 236, y: 139 }], p / 0.5, th.rose, 'FixPipe→GM', { radius: 4 });
    else drawPathPacket(ctx, [{ x: 236, y: 139 }, { x: 378, y: 139 }], (p - 0.5) / 0.5, th.blue, 'MTE2→UB', { radius: 4 });

    // A3 FFTS+ Broadcast/Reduce
    rrect(ctx, 38, 188, 396, 78, 8, th.amberFill, th.amber, 1.3);
    txt(ctx, 'FFTS+ mode2 同步（16 IDs · 需 set_ffts_base_addr）', 236, 206, th.amberText, 9.6, 'center', '800', true);
    txt(ctx, 'C→V 硬件广播：AIC 一次 set_cross_core 同时唤醒 AIV0 + AIV1', 236, 227, th.ink2, 8.9, 'center', '600');
    txt(ctx, 'V→C 硬件归约：AIC 一次 wait_flag_dev 等待 AIV0 & AIV1 均完成', 236, 247, th.ink2, 8.9, 'center', '600');

    // A3 Wait Granularity: SU-LEVEL STALL (ALL PIPES FROZEN!)
    rrect(ctx, 38, 280, 396, 150, 9, th.panel2, th.rose, 1.5);
    txt(ctx, '等待粒度：wait_flag_dev(id) — SU 级整核阻塞 ⚠', 236, 300, th.roseText, 10.2, 'center', '800');
    const a3Stalled = p < 0.65;
    ['PIPE_MTE2', 'PIPE_V', 'PIPE_MTE3'].forEach((pn, i) => {
      const y = 320 + i * 34;
      rrect(ctx, 56, y, 360, 26, 6, a3Stalled ? th.roseFill : th.greenFill, a3Stalled ? th.rose : th.green, 1.3);
      txt(ctx, pn, 114, y + 13.5, a3Stalled ? th.roseText : th.greenText, 9.5, 'center', '800', true);
      txt(ctx, a3Stalled ? '✕ STALLED (整个 SU 被冻住，全部流水停顿!)' : '✓ 同步解除，恢复运行', 282, y + 13.5, a3Stalled ? th.roseText : th.greenText, 9.0, 'center', '700');
    });

    // ---- RIGHT HALF: Ascend A5 ----
    rrect(ctx, 470, 48, 428, 398, 12, th.panel, th.teal, 1.8);
    txt(ctx, 'Ascend A5 — L2L 片上直通 + SC 32 信号量', 684, 70, th.tealText, 11.6, 'center', '800', true);
    txt(ctx, 'FixPipe L0C→UB 零 GM 往返 · wait_intra_block 仅阻塞单流', 684, 89, th.muted, 9.0, 'center', '600');

    // A5 Data Path: AIC L0C --[FixPipe L2L]--> AIV0 UB & AIV1 UB directly!
    rrect(ctx, 486, 106, 116, 66, 8, th.violetFill, th.violet, 1.5);
    txt(ctx, 'AIC (L0C 256K)', 544, 128, th.violetText, 9.8, 'center', '800', true);
    txt(ctx, 'FixPipe Dual', 544, 150, th.tealText, 8.8, 'center', '800');

    rrect(ctx, 728, 102, 154, 32, 7, th.tealFill, th.teal, 1.5);
    txt(ctx, 'AIV0 UB [上/左半]', 805, 118.5, th.tealText, 9.4, 'center', '800', true);
    rrect(ctx, 728, 142, 154, 32, 7, th.tealFill, th.teal, 1.5);
    txt(ctx, 'AIV1 UB [下/右半]', 805, 158.5, th.tealText, 9.4, 'center', '800', true);

    drawOrthoPath(ctx, [{ x: 602, y: 126 }, { x: 660, y: 126 }, { x: 660, y: 118 }, { x: 728, y: 118 }], th.teal, 2.2);
    drawOrthoPath(ctx, [{ x: 602, y: 148 }, { x: 660, y: 148 }, { x: 660, y: 158 }, { x: 728, y: 158 }], th.teal, 2.2);
    drawUnitBadge(ctx, 660, 138, 'L2L 直通', th.tealText, th.tealFill, 64, 16);
    drawPathPacket(ctx, [{ x: 602, y: 126 }, { x: 660, y: 118 }, { x: 728, y: 118 }], p, th.teal, 'SplitM/N', { radius: 4 });
    drawPathPacket(ctx, [{ x: 602, y: 148 }, { x: 660, y: 158 }, { x: 728, y: 158 }], p, th.teal, null, { radius: 4 });

    // A5 SC 32 Semaphores (1:1 per subblock!)
    rrect(ctx, 486, 188, 396, 78, 8, th.violetFill, th.violet, 1.4);
    txt(ctx, 'SC 32 信号量空间（1:1 精准定向 · 无需广播/归约）', 684, 206, th.violetText, 9.6, 'center', '800', true);
    txt(ctx, 'sema_id 0..15 → AIV0：set_intra_block(PIPE_FIX, id)', 684, 227, th.ink2, 8.9, 'center', '700', true);
    txt(ctx, 'sema_id 16..31 → AIV1：set_intra_block(PIPE_FIX, id + 16)', 684, 247, th.ink2, 8.9, 'center', '700', true);

    // A5 Wait Granularity: PER-PIPE STALL (OTHER PIPES KEEP RUNNING!)
    rrect(ctx, 486, 280, 396, 150, 9, th.panel2, th.green, 1.6);
    txt(ctx, '等待粒度：wait_intra_block(PIPE_V, id) — 流水线级阻塞 ✓', 684, 300, th.greenText, 10.0, 'center', '800');
    const a5PipeWait = p < 0.65;
    [
      { pn: 'PIPE_V (指定等待)', stalled: a5PipeWait, msgWait: '⏳ 仅 PIPE_V 等待 AIC L0C→UB 就绪', msgRun: '✓ 收到信号，立即消费 UB' },
      { pn: 'PIPE_MTE2 (并发)', stalled: false, msgWait: '✓ RUNNING — 照常预取下一轮 GM 数据!', msgRun: '✓ RUNNING — 持续并发满载!' },
      { pn: 'PIPE_MTE3 (并发)', stalled: false, msgWait: '✓ RUNNING — 照常写回上一轮结果!', msgRun: '✓ RUNNING — 持续并发满载!' }
    ].forEach((r, i) => {
      const y = 320 + i * 34;
      rrect(ctx, 504, y, 360, 26, 6, r.stalled ? th.amberFill : th.greenFill, r.stalled ? th.amber : th.green, 1.3);
      txt(ctx, r.pn, 574, y + 13.5, r.stalled ? th.amberText : th.greenText, 9.0, 'center', '800', true);
      txt(ctx, r.stalled ? r.msgWait : r.msgRun, 748, y + 13.5, r.stalled ? th.amberText : th.greenText, 8.8, 'center', '700');
    });

    drawStageNote(ctx, '同一套 PTO TPipe (TALLOC/TPUSH/TPOP/TFREE)：A3 降级为 L2G2L + FFTS+（整核阻塞），A5 降级为 L2L 片上直通 + SC 单流等待', th.tealText);
  }
}

// =========================================================================
// BOOTSTRAP ASCEND PAGE
// =========================================================================
document.addEventListener('DOMContentLoaded', async () => {
  // SIM A1: Ascend A2/A3
  const renderA3Ir = () => renderSimIrPanel({
    bodyId: 'a3IrBody',
    titleId: 'a3IrTitle',
    irDef: A3_IRS[a3Mode],
    canvasId: 'cAscendA3',
    steps: A3_STEPS[a3Mode],
    infoId: 'a3Info',
    onSelectStep: () => { a3Sel = null; }
  });
  document.getElementById('a3IrCopy')?.addEventListener('click', function () {
    copyText(simIrRawText['a3IrBody'] || '', this);
  });

  if (initCanvas('cAscendA3', ARCH_W, A3_H, drawAscendA3)) {
    renderA3Ir();
    initSimSplitter('a3Split', 'ptoas-sim-split-a3', 60.5);
    visObs.observe(document.getElementById('cAscendA3'));
    bindSimControls('cAscendA3', {
      pauseId: 'pauseA3', speedGroup: true, modeAttr: 'data-a3-mode',
      onMode: val => {
        a3Mode = val; a3Sel = null;
        renderA3Ir();
        const map = {
          softmax: '<strong>Ascend A2/A3 — Softmax 执行与同步流程</strong>：<code>MTE2</code> 搬入 <code>X→UB</code> 后发 <code>set_flag(MTE2→V, E0)</code> 唤醒 Vector；由于 A3 无 VReg，<code>trowmax / sub / texp / trowsum / div</code> 每一步都须读写 192KB UB 并插 <code>pipe_barrier(PIPE_V)</code>；算完发 <code>E1</code> 通知 <code>MTE3</code> 写出，最后由 <code>E2 (WAR)</code> 释放 UB 槽位供下轮复用。',
          tmatmul: '<strong>Ascend A2/A3 — TMatmul 执行与同步流程</strong>：<code>MTE2</code> 搬入 <code>A/B→L1</code> 发 <code>E0</code>，<code>MTE1</code> 搬入 <code>L0A/B+BT</code> 发 <code>E1</code>；<code>Cube</code> 累加至 <code>L0C (128KB)</code> 后置位 <strong>1-bit Unit Flag</strong> 通知 <code>FixPipe</code> 随路量化写出并清零放行；K-loop 由 <code>M→MTE1 (E2)</code> 做 WAR 复用。',
          attention: '<strong>Ascend A2/A3 — FlashAttention 跨核执行与同步</strong>：AIC 算完 <code>Q@Kᵀ</code> 后因无片上直通，必须经 FixPipe 写入 <strong>GM RingFIFO (L2G2L)</strong>，发 <code>FFTS+ mode2</code> 唤醒一直<strong>整核停顿（SU 冻结）</strong>的 AIV；AIV 拉回 UB 算 Softmax 再写回 GM，发 <code>FFTS+</code> 唤醒 AIC 拉回 <code>P</code> 算 <code>P@V</code>（共 <strong>2× GM 往返</strong>）。'
        };
        document.getElementById('a3Info').innerHTML = map[val];
      }
    });
    attachCanvasHitTest('cAscendA3', ARCH_W, A3_H, () => [...A3_BOXES, ...getStepRects(A3_STEPS[a3Mode], 510)], b => {
      if (typeof b.stepIdx === 'number') {
        const c = canvases['cAscendA3'];
        if (c) c.t = (b.stepIdx + 0.15) * (OP_CYCLE_SEC / 5);
        a3Sel = null;
      } else {
        a3Sel = b.id;
      }
      document.getElementById('a3Info').innerHTML = b.desc;
    });
  }

  // SIM A2: Ascend A5
  const renderA5Ir = () => renderSimIrPanel({
    bodyId: 'a5IrBody',
    titleId: 'a5IrTitle',
    irDef: A5_IRS[a5Mode],
    canvasId: 'cAscendA5',
    steps: A5_STEPS[a5Mode],
    infoId: 'a5Info',
    onSelectStep: () => { a5Sel = null; }
  });
  document.getElementById('a5IrCopy')?.addEventListener('click', function () {
    copyText(simIrRawText['a5IrBody'] || '', this);
  });

  if (initCanvas('cAscendA5', ARCH_W, A5_H, drawAscendA5)) {
    renderA5Ir();
    initSimSplitter('a5Split', 'ptoas-sim-split-a5', 60.5);
    visObs.observe(document.getElementById('cAscendA5'));
    bindSimControls('cAscendA5', {
      pauseId: 'pauseA5', speedGroup: true, modeAttr: 'data-a5-mode',
      onMode: val => {
        a5Mode = val; a5Sel = null;
        renderA5Ir();
        const map = {
          softmax: '<strong>Ascend A5 — Softmax 执行与同步流程</strong>：<code>MTE2</code> 持有硬件 <code>BufID B0</code> 搬入 <code>X→UB</code> 并释放给 Vector；<code>vlds</code> 载入 <strong>32×256B VReg</strong> 后，<code>rowmax / sub / exp / rowsum / div</code> 全程在 VReg↔SIMD 寄存器内完成（免中间 UB 读写与 <code>pipe_barrier</code>）；最后 <code>vsts</code> 写回 UB + <code>mem_bar(VST_VLD)</code>，<code>MTE3</code> 凭 <code>B0</code> 写出并自动归还 WAR 令牌。',
          tmatmul: '<strong>Ascend A5 — TMatmul.mx 执行与同步流程</strong>：<code>MTE2</code> 搬入 FP8/FP4 与 E8M0 缩放因子至 L1（<code>BufID B0</code>），<code>MTE1</code> 同步送入 <code>L0A/B + ScaleL/R (4KB) + BT (4KB)</code>（<code>BufID B1</code>）；<code>Cube MX</code> 累加至翻倍的 <strong>256KB L0C</strong> 并以 <strong>Unit Flag</strong> 握手 <code>FixPipe (+FP 4KB)</code>，32-Slot BufID 自动闭环 WAR。',
          attention: '<strong>Ascend A5 — FlashAttention 片上 L2L + SC 单流阻塞</strong>：AIC 算 <code>Q@Kᵀ</code> 时，AIV 仅 <code>Vector</code> 在 <code>SC sem0</code> 处阻塞而 <strong><code>MTE2</code> 并发预取</strong>；随后 FixPipe 经 <strong><code>L0C→UB</code> 片上直通</strong>送达 <code>S</code>，<code>SC sem0</code> 解锁 VReg 融合 Softmax，再经 <strong><code>UB→L1</code> 片上回流</strong>送回 <code>P</code> 算 <code>P@V</code>（全程 <strong>0× GM 往返</strong>）。'
        };
        document.getElementById('a5Info').innerHTML = map[val];
      }
    });
    attachCanvasHitTest('cAscendA5', ARCH_W, A5_H, () => [...A5_BOXES, ...getStepRects(A5_STEPS[a5Mode], 560)], b => {
      if (typeof b.stepIdx === 'number') {
        const c = canvases['cAscendA5'];
        if (c) c.t = (b.stepIdx + 0.15) * (OP_CYCLE_SEC / 5);
        a5Sel = null;
      } else {
        a5Sel = b.id;
      }
      document.getElementById('a5Info').innerHTML = b.desc;
    });
  }

  // SIM A3 (32B Align)
  if (initCanvas('cAlignTile', ASIM_W, 330, drawAlignSim)) {
    visObs.observe(document.getElementById('cAlignTile'));
    document.getElementById('alignDtype')?.addEventListener('change', e => {
      alignDtype = e.target.value; redrawAllCanvases();
    });
    document.getElementById('alignCols')?.addEventListener('input', e => {
      alignValidCols = parseInt(e.target.value, 10) || 10;
      const lbl = document.getElementById('alignColsLbl');
      if (lbl) lbl.textContent = String(alignValidCols);
      redrawAllCanvases();
    });
    document.getElementById('alignPadToggle')?.addEventListener('click', function () {
      alignPadApplied = !alignPadApplied;
      this.textContent = alignPadApplied ? 'tfillpad：已填充安全值 ✓' : 'tfillpad：未填充（含脏数据 ⚠）';
      this.classList.toggle('active', alignPadApplied);
      redrawAllCanvases();
    });
  }

  // SIM A4 (MemPlan)
  if (initCanvas('cMemPlan', ASIM_W, ASIM_H, drawAscendMem)) {
    visObs.observe(document.getElementById('cMemPlan'));
    bindSimControls('cMemPlan', {
      pauseId: 'pauseMem', speedGroup: true, modeAttr: 'data-mem-mode',
      onMode: val => {
        aMemMode = val;
        document.getElementById('memInfo').innerHTML = val === 'memplan'
          ? '<strong>PlanMemory 静态地址复用</strong>：编译期分析 <code>alloc_tile</code> 活跃区间并按复用代价分配偏移（可选 <code>--plan-memory-order-by-size</code>），写回 <code>alloc_tile addr</code> 并由 EmitC 输出 <code>TASSIGN(tile, offset)</code>。'
          : '<strong>双缓冲 Ping-Pong（alloc_multi_tile）</strong>：为同一逻辑角色分配 2 个交替物理槽位，使 MTE2 加载下一块、PIPE_V 计算当前块与 MTE3 写回上一块同时进行。';
      }
    });
  }

  // SIM A5 (4-Mode Sync)
  if (initCanvas('cSync', SYNC_W, SYNC_H, drawAscendSync)) {
    visObs.observe(document.getElementById('cSync'));
    bindSimControls('cSync', {
      pauseId: 'pauseSync', speedGroup: true, modeAttr: 'data-sync-mode',
      onMode: val => {
        aSyncMode = val;
        const map = {
          flag: '<strong>Ascend A3 异步流水线与 8-EventID（含 Scalar 超前发射）</strong>：<code>PIPE_S</code> 超前向各队列派发指令；<code>InsertSync</code> 在跨流边界插入 <code>set_flag/wait_flag (E0..E7)</code> 保护 RAW 与跨迭代 WAR，在同流 UB-to-UB 写后读处插入 <code>pipe_barrier(PIPE_V)</code>。',
          unitflag: '<strong>Cube 硬件 Unit Flag（A3 / A5 通用）</strong>：2-bit 指令控制域，<code>MAD(AccPhase::Final)</code> 写完置位，<code>FixPipe(STPhase::Final)</code> 读完清零；单标记同时替代 <code>M→FIX</code> RAW 与 <code>FIX→M</code> WAR 两对事件，零 EventID 消耗。',
          bufid: '<strong>Ascend A5 专属 32-Slot 硬件 BufID（A3 为 0）</strong>：通过 <code>get_buf / rls_buf</code> 实现缓冲区级令牌轮转，自动覆盖 WAR 依赖，省去循环前 Prime / 循环后 Drain 与 Loop Peeling。',
          crosscore: '<strong>AIC↔AIV 跨核协同对比（A3 vs A5）</strong>：A3 走 GM RingFIFO (<code>L2G2L</code>) + <code>FFTS+ mode2</code>（<code>wait_flag_dev</code> 会冻住整个 SU）；A5 走片上 <code>L0C→UB</code> 直通 (<code>L2L</code>) + <strong>SC 32 信号量</strong>（<code>wait_intra_block</code> 仅阻塞目标 Pipe，其他流水线继续并发！）。'
        };
        document.getElementById('syncInfo').innerHTML = map[val];
      }
    });
  }

  // Ascend 118-Op Workbench
  const ASCEND_OPS = await ascendReady;
  const ASCEND_FAMILY_GROUPS = {
    all: () => true,
    view_dma: o => ['视图与片上分配', 'DMA 与数据搬运'].includes(o.family),
    vec: o => ['向量算术与数学', '位运算、比较与选择', '归约与行列广播', '重排、排序与序列'].includes(o.family),
    cube_quant: o => ['类型转换与量化', 'Cube 矩阵与 GEMV'].includes(o.family),
    sync_pipe: o => o.family === '核域、同步与跨核 Pipe',
    comm: o => o.family === '多卡通信原语'
  };
  const workbench = createOpWorkbench(ASCEND_OPS, {
    defaultOp: 'tmov',
    enableArchSwitch: true,
    defaultArch: 'a5',
    cppTabTitle: 'EmitC pto-isa C++',
    cppTabBar: 'GENERATED PTO-ISA C++ (EmitC)',
    vptoTabTitle: '对应 VPTO 展开',
    filterFn: (op, key) => (ASCEND_FAMILY_GROUPS[key] || ASCEND_FAMILY_GROUPS.all)(op)
  });

  // Dynamically sync Op group & arch counts from ASCEND_OPS
  const grpLabels = { all: '全部', view_dma: '视图 / DMA', vec: '向量 / 归约 / 重排', cube_quant: '量化 / Cube', sync_pipe: '核域 / 同步 / TPipe', comm: '多卡 Comm' };
  document.querySelectorAll('[data-op-group]').forEach(btn => {
    const k = btn.getAttribute('data-op-group');
    const fn = ASCEND_FAMILY_GROUPS[k] || ASCEND_FAMILY_GROUPS.all;
    if (grpLabels[k]) btn.textContent = `${grpLabels[k]} (${ASCEND_OPS.filter(fn).length})`;
  });
  const a5OnlyCnt = ASCEND_OPS.filter(o => String(o.arch || '').trim() === 'A5').length;
  const a3Cnt = ASCEND_OPS.length - a5OnlyCnt;
  const archLabels = { all: `全部 (${ASCEND_OPS.length})`, a3: `Ascend A3 (${a3Cnt})`, a5: `Ascend A5 (${ASCEND_OPS.length})`, a5_only: `仅 A5 新增 (${a5OnlyCnt})` };
  document.querySelectorAll('[data-op-arch-filter]').forEach(btn => {
    const k = btn.getAttribute('data-op-arch-filter');
    if (archLabels[k]) btn.textContent = archLabels[k];
  });

  // Ascend Labs (3 scenarios)
  const ascendLabs = {
    emitc_vec: UNIFIED_LABS.emitc_vec,
    emitc_cube_mx: UNIFIED_LABS.emitc_cube_mx,
    pipe_comm: UNIFIED_LABS.pipe_comm
  };
  initBidirectionalLab(ascendLabs, 'emitc_vec');

  // Chrome + Cmd+K
  initPageChrome({
    workbench,
    chapters: [
      { type: 'ch', title: '01 · A2/A3 与 A5 硬件架构', sub: '分别拆解 A3 与 A5 存储、数据通路、Scalar 指令发射与规格对照 (SIM A1 / A2)', href: '#sec-hw' },
      { type: 'ch', title: '02 · Tile 类型系统与 32B 对齐', sub: '四层视图对象、Physical vs Valid Shape 实时计算 (SIM A3)', href: '#sec-types' },
      { type: 'ch', title: '03 · PlanMemory、--pto-level 与双缓冲', sub: 'UB 248 KiB 可规划上限、level1/2/3 契约与 alloc_multi_tile (SIM A4)', href: '#sec-mem' },
      { type: 'ch', title: '04 · 流水线、Unit Flag 与 A3/A5 同步', sub: 'A3 EventID、Cube Unit Flag、A5 32-Slot BufID 与 FFTS+ vs SC/L2L (SIM A5)', href: '#sec-sync' },
      { type: 'ch', title: '05 · A5 MXFP8/4、Cube 与多卡通信', sub: 'tquant.mx / tmatmul.mx 与 pto::comm (!2194 说明)', href: '#sec-a5-comm' },
      { type: 'ch', title: '06 · 118 个 Ascend Op 逐条详解', sub: '全量 Ascend Tile / Sync / TPipe / Comm 实时动图', href: '#sec-ops' },
      { type: 'ch', title: '07 · 双向代码实验室与 PTODSL 实战', sub: 'IR ⇄ pto-isa C++ 联动、CLI 命令与常见报错排障', href: '#sec-lab' }
    ],
    crossPages: [
      { type: 'page', title: '昇腾 · 分形布局（NZ / ZZ）与步长精解（A3 / A5）', sub: '5D [E,N1,M1,16,C0] 折叠动图 · NZ vs ZZ · C0 / Channel Split · 多核切分 stride[1]', href: './fractal-nz/', pillCls: 'pill-ub', pillText: 'A3 / A5 共有' },
      { type: 'page', title: '昇腾 · 多卡通信与卸载引擎精解（A3 / A5）', sub: 'AIV / SDMA / URMA / RDMA / CCU · SMMU 寻址 · A5 灵衢与片上 MS 融合', href: './comm/', pillCls: 'pill-ascend', pillText: 'A3 / A5 共有' },
      { type: 'page', title: '昇腾 A5 · MX 微缩放分组量化精解', sub: 'Group-of-32 · axis1 / axis0 · E8M0 & scaling · 8 组（16B）读窗', href: './a5/mx-quant/', pillCls: 'pill-vpto', pillText: 'A5 独有' },
      { type: 'page', title: '返回：总览页', sub: '昇腾 (A3/A5) · WSE (Linx/pyCircuit) · Agentic Chip Design', href: '../', pillCls: 'pill-slate', pillText: '总览' },
      { type: 'page', title: '昇腾 · Ascend VPTO（待更新）', sub: 'VPTO 章节内容整理与修订中', href: '../vpto/', pillCls: 'pill-vpto', pillText: '待更新' },
      { type: 'page', external: true, title: 'WSE · Linx Backend 🔒', sub: '独立私有托管站 · GitHub OAuth 权限校验（需仓库授权）', href: LINX_PRIVATE_SITE_URL, pillCls: 'pill-linx', pillText: 'WSE 私有站' },
      { type: 'page', external: true, title: 'WSE · pyCircuit 🔒', sub: '独立私有托管站 · GitHub OAuth 权限校验（与 Linx 同门禁）', href: PYCIRCUIT_PRIVATE_SITE_URL, pillCls: 'pill-pycircuit', pillText: 'WSE 私有站' },
      { type: 'page', title: 'Agentic Chip Design（暂时入口）', sub: 'AI Agent 驱动芯片设计专题 · 内容待补充', href: '../agentic-chip-design/', pillCls: 'pill-agentic', pillText: 'Agentic' },
      { type: 'page', title: '术语大全（58 条核心词条）', sub: '硬件存储 · 计算微架构 · 同步流水线 · 编译器 IR · 微缩放量化', href: '../glossary/', pillCls: 'pill-green', pillText: '术语大全' },
      { type: 'page', title: '其他文档与资料索引', sub: '官方标准规范、延伸阅读与扩展笔记预留区', href: '../docs/', pillCls: 'pill-slate', pillText: '其他文档' }
    ],
    codeBlocks: {
      codePtodsl: {
        lang: 'py',
        text: `from ptodsl import pto

@pto.jit(name="vec_add_32x32", kernel_kind="vector", target="a5")
def vec_add_kernel(
    x0: pto.ptr(pto.f32, "gm"),
    x1: pto.ptr(pto.f32, "gm"),
    y:  pto.ptr(pto.f32, "gm"),
):
    c0, c1, c32, c1024 = pto.const(0), pto.const(1), pto.const(32), pto.const(1024)
    shape = [c1, c1, c1, c32, c32]
    strides = [c1024, c1024, c1024, c32, c1]
    off = [c0, c0, c0, c0, c0]

    # 1. 定义 GM 逻辑视图并切出分块窗口（零拷贝元数据）
    px0 = pto.partition_view(pto.make_tensor_view(x0, shape=shape, strides=strides), offsets=off, sizes=shape)
    px1 = pto.partition_view(pto.make_tensor_view(x1, shape=shape, strides=strides), offsets=off, sizes=shape)
    py  = pto.partition_view(pto.make_tensor_view(y,  shape=shape, strides=strides), offsets=off, sizes=shape)

    # 2. 声明片上 UB Tile（level1/2 下由 PlanMemory 自动分配地址）
    t0 = pto.alloc_tile(shape=[32, 32], dtype=pto.float32, memory_space="ub")
    t1 = pto.alloc_tile(shape=[32, 32], dtype=pto.float32, memory_space="ub")
    td = pto.alloc_tile(shape=[32, 32], dtype=pto.float32, memory_space="ub")

    # 3. 搬入 -> 向量加 -> 写回（跨流水线同步由编译器自动插入）
    pto.tile.load(px0, t0)
    pto.tile.load(px1, t1)
    pto.tile.add(t0, t1, td)
    pto.tile.store(td, py)`
      },
      codeCli: {
        lang: 'bash',
        text: `# 1. 编译为 Ascend A3 可读 pto-isa C++（默认 8-EventID + L2G2L FFTS+）
ptoas --pto-arch=a3 vec_add.pto -o vec_add_a3.cpp

# 2. 编译为 Ascend A5 pto-isa C++（显式开启 32-Slot 硬件 BufID）
ptoas --pto-arch=a5 --enable-bufid_sync vec_add.pto -o vec_add_a5.cpp

# 3. 仅运行 PlanMemory 与 InsertSync，检查 alloc_tile addr 与同步插入点
pto-test-opt --pto-plan-memory --pto-insert-sync vec_add.pto

# 4. 调用 BiSheng 将 EmitC 生成的 pto-isa C++ 编译为设备端 .o
bisheng --cce-aicore-arch=dav-c310 -I$PTO_ISA_INCLUDE -c vec_add_a5.cpp -o vec_add_a5.o`
      }
    }
  });
});
