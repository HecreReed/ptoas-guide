// Dedicated Ascend EmitC Backend Page Controller
// (5 Precision Sims: A2/A3 Arch, A5 Arch, 32B Align, PlanMemory/PingPong, 4-Mode Sync + 118-Op Workbench + 3 Labs)
'use strict';

const ASIM_W = 900;
const ASIM_H = 436;
const ARCH_W = 920;
const A3_H = 548;
const A5_H = 580;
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
// SIM A1: Ascend A2 / A3 (220x / dav-c220) Exact Hardware Architecture
// =========================================================================
let a3Mode = 'vec';
let a3Sel = null;

const A3_BOXES = [
  { id: 'gm', x: 18, y: 50, w: 62, h: 452, desc: '<strong>Global Memory（HBM / DDR）</strong>：全芯片所有 AI Core 共享的外部高带宽显存。在 A2/A3 上，AIC 与 AIV 没有片上直通路径，跨核 CV Mix 通信也必须经 GM RingFIFO（<code>initialize_l2g2l_pipe</code>）中转。' },
  { id: 'l2', x: 94, y: 50, w: 58, h: 452, desc: '<strong>L2 Cache（片上共享二级缓存）</strong>：位于 GM 与所有 AIC/AIV 核之间，缓存高频访问的权重、输入张量以及 L2G2L 跨核 RingFIFO 槽位，显著降低 HBM 带宽压力。' },
  { id: 'l1', x: 286, y: 88, w: 94, h: 96, desc: '<strong>L1 Buffer（512 KB · <code>loc=mat</code> · <code>__cbuf__</code>）</strong>：AIC 一级片上矩阵缓存，32B 对齐，推荐 FRACTAL_NZ 排布。MTE2 从 L2/GM 搬入（支持 ND→NZ），同时支持 FixPipe 将 L0C 写回 L1（<code>TMovCcToCb</code>）。' },
  { id: 'l0a', x: 462, y: 68, w: 104, h: 32, desc: '<strong>L0A Buffer（64 KB · <code>loc=left</code> · <code>__ca__</code>）</strong>：Cube 左矩阵输入缓存，512B 对齐，ZZ 分形。在 A2/A3（220x）上既可经 <code>MTE1</code> 从 L1 搬入，也保留了 <code>MTE2</code> 从 L2/GM 直连通路。' },
  { id: 'l0b', x: 462, y: 106, w: 104, h: 30, desc: '<strong>L0B Buffer（64 KB · <code>loc=right</code> · <code>__cb__</code>）</strong>：Cube 右矩阵输入缓存，512B 对齐，ZN 分形。由 <code>MTE1</code> 从 L1（或 <code>MTE2</code> 从 L2/GM）加载。' },
  { id: 'bt', x: 462, y: 142, w: 104, h: 23, desc: '<strong>BT Buffer（BiasTable · 1 KB · <code>loc=bias</code>）</strong>：存放矩阵乘偏置（Bias）的专用小缓存，64B 对齐，由 <code>MTE1</code> 从 L1 搬入后直接馈送给 Cube 累加器。' },
  { id: 'fp', x: 462, y: 171, w: 104, h: 23, desc: '<strong>FP Buffer（FixPipe Buffer · 2 KB · <code>loc=scaling</code>）</strong>：存放随路量化/反量化 Scale 参数，128B 对齐，由 <code>FixPipe</code> 从 L1 搬入并在 L0C 写出时实时生效。' },
  { id: 'cube', x: 598, y: 72, w: 76, h: 110, desc: '<strong>Cube 计算阵列（<code>PIPE_M</code>）</strong>：16×16×16 脉动矩阵乘单元，支持 FP16 / BF16 / INT8 / FP32 乘加（A2/A3 不支持 FP8/FP4 与 OCP MX），单周期完成数千次 MAC 并累加到 L0C。' },
  { id: 'l0c', x: 706, y: 82, w: 108, h: 76, desc: '<strong>L0C Buffer（128 KB · <code>loc=acc</code> · <code>__cc__</code>）</strong>：64B 对齐，存放 FP32/INT32 高精度矩阵乘累加结果。经 <code>FixPipe</code> 融合量化/ReLU/NZ→ND 写回 L1 或 L2/GM；<strong>A2/A3 无 L0C→UB 直通</strong>。' },
  { id: 'aic_scalar', x: 402, y: 230, w: 86, h: 52, desc: '<strong>AIC Scalar 调度单元（<code>PIPE_S</code>）</strong>：从 ICache 取指、经 DCache 读写标量数据，独立负责循环控制、地址计算，并向 <code>Cube / FixPipe / MTE1 / MTE2</code> 四条硬件指令序列异步发射指令。' },
  { id: 'ub', x: 286, y: 342, w: 276, h: 56, desc: '<strong>Unified Buffer（UB · 192 KB · <code>loc=vec</code> · <code>__ubuf__</code>）</strong>：AIV 向量核片上 SRAM，由 <strong>16 Bank Group × 3 Bank × 4KB</strong> 组成，32B 对齐。所有向量输入、中间值与输出都驻留在 UB 中。' },
  { id: 'vec', x: 628, y: 342, w: 256, h: 56, desc: '<strong>AIV Vector 单元（<code>PIPE_V</code> · UB-to-UB SIMD）</strong>：A2/A3 <strong>没有向量寄存器文件</strong>，每条向量指令（256B/repeat，64-lane mask）直接从 UB 读源操作数并将结果写回 UB，同管道写后读需 <code>pipe_barrier(PIPE_V)</code>。' },
  { id: 'aiv_scalar', x: 402, y: 424, w: 86, h: 52, desc: '<strong>AIV Scalar 调度单元（<code>PIPE_S</code>）</strong>：与 AIC 完全独立的标量核（1 AIC 配 2 个 AIV），向 <code>Vector / MTE2 / MTE3</code> 三条指令序列发射指令；跨核同步时 <code>wait_flag_dev</code> 会阻塞整个 SU。' },
  { id: 'ffts', x: 748, y: 454, w: 136, h: 28, desc: '<strong>FFTS+ 跨核同步（A2/A3 <code>mode2</code>）</strong>：AIC 用 <code>ffts_cross_core_sync</code> 一次广播同时唤醒 AIV0 + AIV1（需先设 <code>set_ffts_base_addr</code>）；AIV 执行 <code>wait_flag_dev</code> 时<strong>整核 SU 停顿</strong>（MTE2/V/MTE3 全暂停）。' }
];

function drawAscendA3(ctx, t) {
  const th = T();
  drawGridBg(ctx, ARCH_W, A3_H);
  const p = (t % 5.2) / 5.2;

  txt(ctx, 'SIM A1 · Ascend A2 / A3 (220x / dav-c220) 硬件架构 — 1 AIC : 2 AIV 分离部署', 18, 23, th.blueText, 12.2, 'left', '800', true);
  drawLegend(ctx, ARCH_W - 18, 23, [
    { kind: 'line', color: th.blue, label: '数据流' },
    { kind: 'line', color: th.rose, dashed: true, label: '指令发射' },
    { kind: 'box', color: th.amber, fill: th.amberFill, label: '搬运单元' },
    { kind: 'box', color: th.blue, fill: th.blueFill, label: '存储' },
    { kind: 'box', color: th.green, fill: th.greenFill, label: '计算' }
  ]);

  const dimAIC = a3Mode === 'vec';
  const dimAIV = a3Mode === 'cube';

  // ---- GM & L2 Cache ----
  const selGM = a3Sel === 'gm';
  rrect(ctx, 18, 50, 62, 452, 10, selGM ? th.blueFill : th.panel, th.blue, selGM ? 2.4 : 1.6);
  txt(ctx, 'Global', 49, 250, th.blueText, 11.2, 'center', '800');
  txt(ctx, 'Memory', 49, 267, th.blueText, 11.2, 'center', '800');
  txt(ctx, 'HBM', 49, 286, th.muted, 9.5, 'center', '700', true);
  if (a3Mode === 'cvmix') {
    rrect(ctx, 23, 306, 52, 42, 6, th.amberFill, th.amber, 1.5);
    txt(ctx, 'L2G2L', 49, 321, th.amberText, 9.2, 'center', '800', true);
    txt(ctx, 'FIFO', 49, 336, th.amberText, 9.2, 'center', '800', true);
  }

  const selL2 = a3Sel === 'l2';
  rrect(ctx, 94, 50, 58, 452, 10, selL2 ? th.blueFill : th.panel, th.blue, selL2 ? 2.4 : 1.5);
  txt(ctx, 'L2', 123, 256, th.blueText, 11.5, 'center', '800');
  txt(ctx, 'Cache', 123, 273, th.blueText, 11, 'center', '800');

  // GM <-> L2 arrows
  drawArrow(ctx, 80, 148, 94, 148, th.blue, 1.6);
  drawArrow(ctx, 94, 162, 80, 162, th.blue, 1.6);
  drawArrow(ctx, 80, 366, 94, 366, th.blue, 1.6);
  drawArrow(ctx, 94, 380, 80, 380, th.blue, 1.6);

  // ---- AIC CONTAINER ----
  ctx.save();
  if (dimAIC) ctx.globalAlpha = 0.34;
  rrect(ctx, 174, 50, 728, 256, 12, th.panel, th.panelBorder, 1.5);
  txt(ctx, 'AIC · Cube Core (×1)', 188, 63, th.violetText, 10.6, 'left', '800', true);
  txt(ctx, '无 FP8/FP4 · 8 EventID · 支持 Unit Flag', 888, 63, th.muted, 9.2, 'right', '700', true);

  // AIC wires (data)
  // L2 -> L0A direct MTE2 (220x retains this)
  drawOrthoPath(ctx, [{ x: 152, y: 78 }, { x: 462, y: 78 }], th.blue, 1.5);
  drawUnitBadge(ctx, 232, 78, 'MTE2', th.amberText, th.amberFill, 42, 16);
  // L2 -> L1 MTE2
  drawOrthoPath(ctx, [{ x: 152, y: 132 }, { x: 286, y: 132 }], th.blue, 1.8);
  drawUnitBadge(ctx, 232, 132, 'MTE2', th.amberText, th.amberFill, 42, 16);

  // L1 -> L0A / L0B / BT (MTE1) & FP (FixPipe)
  drawOrthoPath(ctx, [{ x: 380, y: 94 }, { x: 462, y: 94 }], th.violet, 1.6);
  drawUnitBadge(ctx, 422, 94, 'MTE1', th.amberText, th.amberFill, 42, 15);
  drawOrthoPath(ctx, [{ x: 380, y: 121 }, { x: 462, y: 121 }], th.violet, 1.6);
  drawUnitBadge(ctx, 422, 121, 'MTE1', th.amberText, th.amberFill, 42, 15);
  drawOrthoPath(ctx, [{ x: 380, y: 153 }, { x: 462, y: 153 }], th.violet, 1.5);
  drawUnitBadge(ctx, 422, 153, 'MTE1', th.amberText, th.amberFill, 42, 15);
  drawOrthoPath(ctx, [{ x: 380, y: 182 }, { x: 462, y: 182 }], th.green, 1.5);
  drawUnitBadge(ctx, 422, 182, 'FixPipe', th.amberText, th.amberFill, 46, 15);

  // L0A / L0B / BT -> Cube -> L0C
  drawArrow(ctx, 566, 86, 598, 86, th.violet, 1.7);
  drawArrow(ctx, 566, 121, 598, 121, th.violet, 1.7);
  drawArrow(ctx, 566, 153, 598, 153, th.violet, 1.5);
  drawArrow(ctx, 674, 120, 706, 120, th.green, 2.0);

  // L0C -> FixPipe -> L1 & L2/GM (plus FP quant input)
  drawOrthoPath(ctx, [{ x: 760, y: 158 }, { x: 760, y: 204 }, { x: 152, y: 204 }], th.green, 1.8);
  drawOrthoPath(ctx, [{ x: 333, y: 204 }, { x: 333, y: 184 }], th.green, 1.6);
  drawOrthoPath(ctx, [{ x: 514, y: 194 }, { x: 514, y: 204 }], th.green, 1.4, false, false);
  drawUnitBadge(ctx, 648, 204, 'FixPipe', th.amberText, th.amberFill, 50, 16);
  txt(ctx, 'L0C→L1', 358, 195, th.greenText, 8.5, 'left', '700', true);
  txt(ctx, 'L0C→L2/GM', 222, 195, th.greenText, 8.5, 'center', '700', true);

  // AIC Storage & Compute boxes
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
  box('cube', 598, 72, 76, 110, 'Cube', 'PIPE_M\n16×16', th.green, th.greenFill);
  // fix multi-line inside Cube
  rrect(ctx, 598, 72, 76, 110, 8, a3Sel === 'cube' ? th.greenFill : th.panel2, th.green, a3Sel === 'cube' ? 2.4 : 1.6);
  txt(ctx, 'Cube', 636, 106, th.greenText, 12, 'center', '800');
  txt(ctx, '16×16×16', 636, 126, th.ink2, 9.2, 'center', '700', true);
  txt(ctx, 'PIPE_M', 636, 144, th.muted, 8.8, 'center', '700', true);

  rrect(ctx, 706, 82, 108, 76, 8, a3Sel === 'l0c' ? th.blueFill : th.panel2, th.blue, a3Sel === 'l0c' ? 2.4 : 1.6);
  txt(ctx, 'L0C Buffer', 760, 104, th.blueText, 10.6, 'center', '800');
  txt(ctx, '128 KB · acc', 760, 122, th.ink2, 9.2, 'center', '700', true);
  txt(ctx, 'FP32 / INT32', 760, 139, th.muted, 8.6, 'center', '600', true);

  // AIC Control Plane: DCache/ICache -> Scalar -> Diamond -> 4 Queues
  drawOrthoPath(ctx, [{ x: 152, y: 238 }, { x: 286, y: 238 }], th.blue, 1.3);
  drawOrthoPath(ctx, [{ x: 152, y: 274 }, { x: 286, y: 274 }], th.rose, 1.3, true);
  rrect(ctx, 286, 224, 76, 28, 6, th.blueFill, th.blue, 1.2);
  txt(ctx, 'DCache', 324, 238, th.blueText, 9.6, 'center', '700', true);
  rrect(ctx, 286, 260, 76, 28, 6, th.blueFill, th.blue, 1.2);
  txt(ctx, 'ICache', 324, 274, th.blueText, 9.6, 'center', '700', true);

  drawArrow(ctx, 362, 240, 402, 246, th.blue, 1.4);
  drawArrow(ctx, 362, 272, 402, 266, th.rose, 1.4, true);

  rrect(ctx, 402, 230, 86, 52, 8, a3Sel === 'aic_scalar' ? th.greenFill : th.panel2, th.green, a3Sel === 'aic_scalar' ? 2.4 : 1.6);
  txt(ctx, 'Scalar', 445, 248, th.greenText, 11.2, 'center', '800');
  txt(ctx, 'SU · PIPE_S', 445, 266, th.muted, 8.8, 'center', '700', true);

  drawArrow(ctx, 488, 256, 502, 256, th.rose, 1.6, true);
  drawDiamond(ctx, 536, 256, 34, 21, th.amberFill, th.amber, '指令序列', th.amberText);

  // Dashed dispatch from diamond to 4 queues
  drawOrthoPath(ctx, [{ x: 570, y: 256 }, { x: 584, y: 256 }, { x: 584, y: 238 }, { x: 598, y: 238 }], th.rose, 1.4, true);
  drawOrthoPath(ctx, [{ x: 584, y: 256 }, { x: 584, y: 274 }, { x: 598, y: 274 }], th.rose, 1.4, true);

  const qBoxesAIC = [
    { x: 598, y: 224, lbl: 'Cube 指令序列' },
    { x: 748, y: 224, lbl: 'FixPipe 指令序列' },
    { x: 598, y: 260, lbl: 'MTE1 指令序列' },
    { x: 748, y: 260, lbl: 'MTE2 指令序列' }
  ];
  qBoxesAIC.forEach(q => {
    rrect(ctx, q.x, q.y, 136, 28, 6, th.panel2, th.panelBorder, 1.2);
    txt(ctx, q.lbl, q.x + 68, q.y + 14.5, th.ink2, 9.6, 'center', '700');
  });
  ctx.restore();

  // ---- AIC / AIV HARDWARE BOUNDARY (NO DIRECT PATH ON A2/A3!) ----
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
  if (dimAIV) ctx.globalAlpha = 0.34;
  rrect(ctx, 174, 328, 728, 174, 12, th.panel, th.panelBorder, 1.5);
  txt(ctx, 'AIV · Vector Core (×2: AIV0 & AIV1)', 188, 340, th.tealText, 10.6, 'left', '800', true);
  txt(ctx, 'UB-to-UB SIMD · 无 VReg · 0 BufID', 888, 340, th.muted, 9.2, 'right', '700', true);

  // L2 -> UB (MTE2) and UB -> L2 (MTE3)
  drawOrthoPath(ctx, [{ x: 152, y: 360 }, { x: 286, y: 360 }], th.blue, 1.8);
  drawUnitBadge(ctx, 224, 360, 'MTE2', th.amberText, th.amberFill, 42, 16);
  drawOrthoPath(ctx, [{ x: 286, y: 386 }, { x: 152, y: 386 }], th.green, 1.8);
  drawUnitBadge(ctx, 224, 386, 'MTE3', th.amberText, th.amberFill, 42, 16);

  // UB box
  rrect(ctx, 286, 348, 276, 52, 8, a3Sel === 'ub' ? th.blueFill : th.panel2, th.blue, a3Sel === 'ub' ? 2.4 : 1.6);
  txt(ctx, 'Unified Buffer (UB) · 192 KB', 424, 365, th.blueText, 10.8, 'center', '800');
  txt(ctx, '16 Bank Group × 3 × 4KB · 32B 对齐 · loc=vec', 424, 384, th.muted, 8.8, 'center', '700', true);

  // UB <-> Vector bidirectional
  drawArrow(ctx, 562, 363, 628, 363, th.teal, 1.8);
  drawArrow(ctx, 628, 383, 562, 383, th.teal, 1.8);
  txt(ctx, 'UB↔V', 595, 373, th.tealText, 8.6, 'center', '800', true);

  // Vector Unit box
  rrect(ctx, 628, 348, 256, 52, 8, a3Sel === 'vec' ? th.greenFill : th.panel2, th.green, a3Sel === 'vec' ? 2.4 : 1.6);
  txt(ctx, 'Vector Unit (PIPE_V)', 756, 365, th.greenText, 11, 'center', '800');
  txt(ctx, 'UB-to-UB SIMD · 256B/repeat · 64-lane', 756, 384, th.muted, 8.8, 'center', '700', true);

  // AIV Control Plane
  drawOrthoPath(ctx, [{ x: 152, y: 432 }, { x: 286, y: 432 }], th.blue, 1.3);
  drawOrthoPath(ctx, [{ x: 152, y: 468 }, { x: 286, y: 468 }], th.rose, 1.3, true);
  rrect(ctx, 286, 418, 76, 28, 6, th.blueFill, th.blue, 1.2);
  txt(ctx, 'DCache', 324, 432, th.blueText, 9.6, 'center', '700', true);
  rrect(ctx, 286, 454, 76, 28, 6, th.blueFill, th.blue, 1.2);
  txt(ctx, 'ICache', 324, 468, th.blueText, 9.6, 'center', '700', true);

  drawArrow(ctx, 362, 434, 402, 440, th.blue, 1.4);
  drawArrow(ctx, 362, 466, 402, 460, th.rose, 1.4, true);

  rrect(ctx, 402, 424, 86, 52, 8, a3Sel === 'aiv_scalar' ? th.greenFill : th.panel2, th.green, a3Sel === 'aiv_scalar' ? 2.4 : 1.6);
  txt(ctx, 'Scalar', 445, 442, th.greenText, 11.2, 'center', '800');
  txt(ctx, 'SU · PIPE_S', 445, 460, th.muted, 8.8, 'center', '700', true);

  drawArrow(ctx, 488, 450, 502, 450, th.rose, 1.6, true);
  drawDiamond(ctx, 536, 450, 34, 21, th.amberFill, th.amber, '指令序列', th.amberText);

  drawOrthoPath(ctx, [{ x: 570, y: 450 }, { x: 584, y: 450 }, { x: 584, y: 432 }, { x: 598, y: 432 }], th.rose, 1.4, true);
  drawOrthoPath(ctx, [{ x: 584, y: 450 }, { x: 584, y: 468 }, { x: 598, y: 468 }], th.rose, 1.4, true);

  [
    { x: 598, y: 418, lbl: 'Vector 指令序列' },
    { x: 748, y: 418, lbl: 'MTE2 指令序列' },
    { x: 598, y: 454, lbl: 'MTE3 指令序列' }
  ].forEach(q => {
    rrect(ctx, q.x, q.y, 136, 28, 6, th.panel2, th.panelBorder, 1.2);
    txt(ctx, q.lbl, q.x + 68, q.y + 14.5, th.ink2, 9.6, 'center', '700');
  });

  // FFTS+ Sync Box
  const selFFTS = a3Sel === 'ffts';
  rrect(ctx, 748, 454, 136, 28, 6, selFFTS || a3Mode === 'cvmix' ? th.amberFill : th.panel2, th.amber, selFFTS || a3Mode === 'cvmix' ? 2 : 1.3);
  txt(ctx, 'FFTS+ 跨核同步', 816, 468.5, th.amberText, 9.5, 'center', '800');
  ctx.restore();

  // ---- LIVE ANIMATIONS PER MODE ----
  if (a3Mode === 'vec') {
    // Scalar instruction issue pulse + Data flow
    drawPathPacket(ctx, [{ x: 445, y: 450 }, { x: 536, y: 450 }, { x: 584, y: 432 }, { x: 666, y: 432 }], (p * 3) % 1, th.rose, 'Issue', { radius: 3.8 });
    if (p < 0.34) {
      drawPathPacket(ctx, [{ x: 49, y: 360 }, { x: 123, y: 360 }, { x: 286, y: 360 }], p / 0.34, th.blue, 'MTE2 TLOAD');
    } else if (p < 0.68) {
      drawPathPacket(ctx, [{ x: 562, y: 363 }, { x: 628, y: 363 }, { x: 740, y: 373 }, { x: 628, y: 383 }, { x: 562, y: 383 }], (p - 0.34) / 0.34, th.teal, 'PIPE_V (UB↔UB)');
    } else {
      drawPathPacket(ctx, [{ x: 286, y: 386 }, { x: 123, y: 386 }, { x: 49, y: 386 }], (p - 0.68) / 0.32, th.green, 'MTE3 TSTORE', { labelBelow: true });
    }
    drawStageNote(ctx, 'A2/A3 AIV 模式：Scalar 超前发射指令，Vector 直接读写 192KB UB（无 VReg），跨流用 8 EventID 同步', th.blueText);
  } else if (a3Mode === 'cube') {
    drawPathPacket(ctx, [{ x: 445, y: 256 }, { x: 536, y: 256 }, { x: 584, y: 238 }, { x: 666, y: 238 }], (p * 4) % 1, th.rose, 'Issue', { radius: 3.8 });
    if (p < 0.24) {
      drawPathPacket(ctx, [{ x: 49, y: 132 }, { x: 123, y: 132 }, { x: 286, y: 132 }], p / 0.24, th.blue, 'MTE2→L1');
    } else if (p < 0.48) {
      drawPathPacket(ctx, [{ x: 380, y: 94 }, { x: 462, y: 94 }], (p - 0.24) / 0.24, th.violet, 'MTE1→L0A');
      drawPathPacket(ctx, [{ x: 380, y: 121 }, { x: 462, y: 121 }], (p - 0.24) / 0.24, th.violet, null, { radius: 4 });
    } else if (p < 0.72) {
      drawPathPacket(ctx, [{ x: 566, y: 105 }, { x: 636, y: 118 }, { x: 706, y: 120 }], (p - 0.48) / 0.24, th.green, 'PIPE_M→L0C');
    } else {
      drawPathPacket(ctx, [{ x: 760, y: 158 }, { x: 760, y: 204 }, { x: 123, y: 204 }, { x: 49, y: 204 }], (p - 0.72) / 0.28, th.green, 'FixPipe→GM');
    }
    drawStageNote(ctx, 'A2/A3 AIC 模式：GM → L1(512KB) → L0A/B(64KB) + BT(1KB) → Cube → L0C(128KB) → FixPipe(+FP 2KB) → GM/L1', th.violetText);
  } else {
    // CV Mix L2G2L + FFTS+!
    if (p < 0.36) {
      drawPathPacket(ctx, [{ x: 760, y: 158 }, { x: 760, y: 204 }, { x: 123, y: 204 }, { x: 49, y: 204 }, { x: 49, y: 326 }], p / 0.36, th.green, '1. FixPipe→GM FIFO');
    } else if (p < 0.54) {
      // FFTS+ signal from AIC to AIV FFTS+ box
      const sigPts = [{ x: 780, y: 238 }, { x: 892, y: 238 }, { x: 892, y: 468 }, { x: 816, y: 468 }];
      drawOrthoPath(ctx, sigPts, th.amber, 2.0, true);
      drawPathPacket(ctx, sigPts, (p - 0.36) / 0.18, th.amber, '2. FFTS+ mode2');
    } else if (p < 0.80) {
      drawPathPacket(ctx, [{ x: 49, y: 326 }, { x: 49, y: 360 }, { x: 123, y: 360 }, { x: 286, y: 360 }], (p - 0.54) / 0.26, th.blue, '3. MTE2 GM→UB');
    } else {
      drawPathPacket(ctx, [{ x: 562, y: 363 }, { x: 660, y: 373 }, { x: 562, y: 383 }], (p - 0.80) / 0.20, th.teal, '4. AIV Vector');
    }
    drawStageNote(ctx, 'A2/A3 跨核真相（L2G2L）：无 L0C→UB 直通，AIC 必须经 FixPipe 写回 GM RingFIFO，发 FFTS+ 唤醒 AIV 再用 MTE2 拉入 UB', th.amberText);
  }
}

// =========================================================================
// SIM A2: Ascend A5 (351x / dav-c310) Exact Hardware Architecture
// =========================================================================
let a5Mode = 'vreg';
let a5Sel = null;

const A5_BOXES = [
  { id: 'gm', x: 18, y: 50, w: 60, h: 486, desc: '<strong>Global Memory（HBM）</strong>：A5 上因新增片上 <code>L0C→UB</code> 与 <code>UB→L1</code> 直通，CV Mix 算子可绕过 GM 完成核间交换（L2L），大幅节省 HBM 带宽与延迟。' },
  { id: 'l2', x: 92, y: 50, w: 56, h: 486, desc: '<strong>L2 Cache</strong>：在 A5（351x）上，<code>GM → L0A/L0B</code> 与 <code>L1 → GM</code> 直连已裁剪，Cube 侧访存统一经 <code>L2 → MTE2 → L1</code> 进出。' },
  { id: 'l1', x: 280, y: 86, w: 88, h: 96, desc: '<strong>L1 Buffer（512 KB · <code>loc=mat</code>）</strong>：32B 对齐，FRACTAL_NZ。A5 上<strong>新增 <code>UB → L1</code> 片上直通</strong>（<code>copy_ubuf_to_cbuf</code>）直接接收 AIV0+AIV1 回拼的 NZ 矩阵；同时移除 L1 边界寄存器（不再支持 <code>SetLoadDataBoundary</code>）。' },
  { id: 'l0a', x: 444, y: 71, w: 136, h: 29, desc: '<strong>L0A (64 KB) + ★ ScaleLeft (4 KB)</strong>：A5 新增 4 KB <code>ScaleLeft</code>（<code>loc=scale_left</code>），存放 OCP MXFP8/MXFP4 的 E8M0 微缩放因子，经 <code>MTE1</code>（<code>TExtractToAmx</code>）与 L0A 同步供给 Cube MX。' },
  { id: 'l0b', x: 444, y: 105, w: 136, h: 29, desc: '<strong>L0B (64 KB) + ★ ScaleRight (4 KB)</strong>：A5 新增 4 KB <code>ScaleRight</code>（<code>loc=scale_right</code>），经 <code>MTE1</code>（<code>TExtractToBmx</code>）从 L1 搬入右矩阵微缩放因子。' },
  { id: 'bt', x: 444, y: 139, w: 136, h: 21, desc: '<strong>BT Buffer（★ 升级至 4 KB · 4× A3）</strong>：BiasTable 缓存从 A3 的 1 KB 扩大到 4 KB，64B 对齐，可承载更宽输出通道的 Bias 累加。' },
  { id: 'fp', x: 444, y: 165, w: 136, h: 21, desc: '<strong>FP Buffer（★ 升级至 4 KB · 2× A3）</strong>：FixPipe Scaling 缓存从 A3 的 2 KB 扩大到 4 KB，128B 对齐，支持更丰富的随路量化表。' },
  { id: 'cube', x: 604, y: 70, w: 82, h: 112, desc: '<strong>Cube MX 计算阵列（<code>PIPE_M</code> · A5 升级）</strong>：除 FP16/BF16/INT8 外，原生新增 <strong>FP8 (E4M3/E5M2/HiF8)</strong>、<strong>FP4 (E2M1/E1M2)</strong> 与 <strong>OCP MX 微缩放乘加（<code>tmatmul.mx</code>）</strong>。' },
  { id: 'l0c', x: 712, y: 76, w: 108, h: 82, desc: '<strong>L0C Buffer（★ 256 KB · 2× A3 · <code>loc=acc</code>）</strong>：容量翻倍至 256 KB！经 <code>FixPipe</code> 不仅可写回 L1/GM，更可走 <strong>★ 片上 <code>L0C→UB</code> 直通（<code>TMovCcToUb</code>）</strong>，硬件自动完成 Dual SplitM/N 1→2 拆分 + 随路量化 + NZ→ND！' },
  { id: 'sc', x: 458, y: 318, w: 410, h: 24, desc: '<strong>★ SC (System Controller · 32 Semaphores)</strong>：A5 集群级同步控制器（<code>0..15</code> 对应 AIV0，<code>16..31</code> 对应 AIV1）。配合 <code>set_intra_block / wait_intra_core</code> 实现<strong>流水线级阻塞</strong>（仅暂停指定 Pipe，SU 与其他 Pipe 继续并发！）。' },
  { id: 'ub', x: 280, y: 366, w: 172, h: 72, desc: '<strong>Unified Buffer（★ 256 KB · <code>loc=vec</code>）</strong>：容量升至 256 KB，改为 <strong>8 Bank Group × 2 × 16KB</strong>；更可动态复用 <strong>≤128 KB 作为 SIMT DCache（128B Cacheline）</strong>。也是片上 L2L 直通（<code>L0C→UB</code> / <code>UB→L1</code>）的端到端缓存。' },
  { id: 'vreg', x: 498, y: 366, w: 156, h: 72, desc: '<strong>★ 32×256B VReg + 7 Mask（A5 重大架构革新）</strong>：向量核从 UB-to-UB 跃升为 <strong>Load/Store 寄存器架构</strong>！<code>vlds</code> 从 UB 加载至 <code>V0..V31</code>（每寄存器 8×32B VCG），多步融合运算全在寄存器间完成，彻底避免中间结果写回 UB，边界由 <code>mem_bar(VST_VLD)</code> 保序。' },
  { id: 'simd', x: 690, y: 366, w: 196, h: 34, desc: '<strong>SIMD Vector ALU（VReg ↔ VReg）</strong>：直接在 256B 物理 VReg 上执行算术、规约（<code>vcgadd</code>）、重排（<code>vpack/vdintlv</code>）与 OCP MX 量化（<code>tquant.mx</code>）。' },
  { id: 'simt', x: 690, y: 406, w: 196, h: 32, desc: '<strong>★ SIMT Unit（Warp Scheduler + Threads）</strong>：A5 新增单指令多线程执行域（<code>section.simt</code> / <code>vpto.simt_launch</code>），配合 UB 复用的 128KB DCache 与 <code>shuffle_bfly</code> 高效处理离散索引与复杂控制流（MoE / TopK / Sparse）。' },
  { id: 'bufid', x: 500, y: 492, w: 186, h: 28, desc: '<strong>★ 32-Slot 全局硬件 BufID（<code>get_buf / rls_buf</code>）</strong>：A5 新增 32 个硬件 Buffer 令牌，自动处理 WAR 依赖、无需循环前 Prime 与循环后 Drain，彻底消除 A3 上 8-EventID 的争抢与伪串行。' }
];

function drawAscendA5(ctx, t) {
  const th = T();
  drawGridBg(ctx, ARCH_W, A5_H);
  const p = (t % 5.4) / 5.4;

  txt(ctx, 'SIM A2 · Ascend A5 (351x / dav-c310) 硬件架构', 18, 23, th.violetText, 12.2, 'left', '800', true);
  drawLegend(ctx, ARCH_W - 18, 23, [
    { kind: 'line', color: th.teal, label: 'A5 新增直通' },
    { kind: 'line', color: th.rose, dashed: true, label: '指令发射' },
    { kind: 'box', color: th.violet, fill: th.violetFill, label: 'A5 新增/升级' },
    { kind: 'box', color: th.blue, fill: th.blueFill, label: '存储' },
    { kind: 'box', color: th.green, fill: th.greenFill, label: '计算' }
  ]);

  const dimAIC = a5Mode === 'vreg';

  // ---- GM & L2 ----
  rrect(ctx, 18, 50, 60, 486, 10, a5Sel === 'gm' ? th.blueFill : th.panel, th.blue, a5Sel === 'gm' ? 2.4 : 1.6);
  txt(ctx, 'Global', 48, 276, th.blueText, 11, 'center', '800');
  txt(ctx, 'Memory', 48, 293, th.blueText, 11, 'center', '800');
  txt(ctx, 'HBM', 48, 312, th.muted, 9.2, 'center', '700', true);

  rrect(ctx, 92, 50, 56, 486, 10, a5Sel === 'l2' ? th.blueFill : th.panel, th.blue, a5Sel === 'l2' ? 2.4 : 1.5);
  txt(ctx, 'L2', 120, 282, th.blueText, 11.2, 'center', '800');
  txt(ctx, 'Cache', 120, 299, th.blueText, 10.6, 'center', '800');

  drawArrow(ctx, 78, 134, 92, 134, th.blue, 1.5);
  drawArrow(ctx, 92, 148, 78, 148, th.blue, 1.5);
  drawArrow(ctx, 78, 392, 92, 392, th.blue, 1.5);
  drawArrow(ctx, 92, 406, 78, 406, th.blue, 1.5);

  // ---- AIC CONTAINER (y=50..294) ----
  ctx.save();
  if (dimAIC) ctx.globalAlpha = 0.34;
  rrect(ctx, 170, 50, 732, 244, 12, th.panel, th.violet, 1.5);
  txt(ctx, 'AIC · Cube Core (×1)', 184, 60.5, th.violetText, 10.2, 'left', '800', true);
  txt(ctx, 'A5 升级：L0C 256KB · ScaleL/R · MXFP8/4', 888, 60.5, th.muted, 9.0, 'right', '700', true);

  // Pruned GM->L0A/B indicator (teaches real 351x change!)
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

  // L2 -> L1 (MTE2)
  drawOrthoPath(ctx, [{ x: 148, y: 128 }, { x: 280, y: 128 }], th.blue, 1.8);
  drawUnitBadge(ctx, 218, 128, 'MTE2', th.amberText, th.amberFill, 42, 16);

  // L1 -> L0A/ScaleL, L0B/ScaleR, BT (MTE1) & FP (FixPipe)
  drawOrthoPath(ctx, [{ x: 368, y: 92 }, { x: 444, y: 92 }], th.violet, 1.6);
  drawUnitBadge(ctx, 406, 92, 'MTE1', th.amberText, th.amberFill, 38, 15);
  drawOrthoPath(ctx, [{ x: 368, y: 119 }, { x: 444, y: 119 }], th.violet, 1.6);
  drawUnitBadge(ctx, 406, 119, 'MTE1', th.amberText, th.amberFill, 38, 15);
  drawOrthoPath(ctx, [{ x: 368, y: 149 }, { x: 444, y: 149 }], th.violet, 1.5);
  drawUnitBadge(ctx, 406, 149, 'MTE1', th.amberText, th.amberFill, 38, 15);
  drawOrthoPath(ctx, [{ x: 368, y: 175 }, { x: 444, y: 175 }], th.green, 1.5);
  drawUnitBadge(ctx, 406, 175, 'FixPipe', th.amberText, th.amberFill, 42, 15);

  // L0/Scale/BT -> Cube -> L0C
  drawArrow(ctx, 580, 85, 604, 85, th.violet, 1.7);
  drawArrow(ctx, 580, 119, 604, 119, th.violet, 1.7);
  drawArrow(ctx, 580, 149, 604, 149, th.violet, 1.5);
  drawArrow(ctx, 686, 118, 712, 118, th.green, 2.0);

  // L0C -> FixPipe -> L1 & L2/GM (y=198)
  drawOrthoPath(ctx, [{ x: 766, y: 158 }, { x: 766, y: 198 }, { x: 148, y: 198 }], th.green, 1.6);
  drawOrthoPath(ctx, [{ x: 348, y: 198 }, { x: 348, y: 182 }], th.green, 1.5);
  drawOrthoPath(ctx, [{ x: 512, y: 186 }, { x: 512, y: 198 }], th.green, 1.3, false, false);
  drawUnitBadge(ctx, 646, 198, 'FixPipe', th.amberText, th.amberFill, 48, 15);
  txt(ctx, 'L0C→L2/GM', 216, 190, th.greenText, 8.2, 'center', '700', true);

  // AIC Boxes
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

  rrect(ctx, 604, 74, 82, 108, 8, a5Sel === 'cube' ? th.greenFill : th.panel2, th.green, a5Sel === 'cube' ? 2.4 : 1.7);
  txt(ctx, 'Cube MX', 645, 104, th.greenText, 11.2, 'center', '800');
  txt(ctx, 'FP8 / FP4', 645, 123, th.violetText, 9.2, 'center', '800', true);
  txt(ctx, 'OCP E8M0★', 645, 140, th.ink2, 8.6, 'center', '700', true);
  txt(ctx, 'PIPE_M', 645, 156, th.muted, 8.4, 'center', '700', true);

  rrect(ctx, 712, 78, 108, 80, 8, a5Sel === 'l0c' ? th.violetFill : th.panel2, th.violet, a5Sel === 'l0c' ? 2.4 : 1.8);
  txt(ctx, 'L0C Buffer', 766, 100, th.violetText, 10.6, 'center', '800');
  txt(ctx, '256 KB (↑2×)', 766, 118, th.ink, 9.4, 'center', '800', true);
  txt(ctx, 'loc=acc · FP32', 766, 136, th.muted, 8.5, 'center', '700', true);

  // AIC Control Plane (ZERO overlap with x=318 UB->L1 corridor & x=868 L0C->UB corridor!)
  drawOrthoPath(ctx, [{ x: 148, y: 234 }, { x: 196, y: 234 }], th.blue, 1.3);
  drawOrthoPath(ctx, [{ x: 148, y: 268 }, { x: 196, y: 268 }], th.rose, 1.3, true);
  rrect(ctx, 196, 220, 72, 26, 6, th.blueFill, th.blue, 1.2);
  txt(ctx, 'DCache', 232, 233.5, th.blueText, 9.2, 'center', '700', true);
  rrect(ctx, 196, 254, 72, 26, 6, th.blueFill, th.blue, 1.2);
  txt(ctx, 'ICache', 232, 267.5, th.blueText, 9.2, 'center', '700', true);

  drawOrthoPath(ctx, [{ x: 268, y: 248 }, { x: 364, y: 248 }], th.blue, 1.3, false);
  rrect(ctx, 364, 224, 80, 52, 8, th.panel2, th.green, 1.5);
  txt(ctx, 'Scalar', 404, 242, th.greenText, 10.8, 'center', '800');
  txt(ctx, 'SU · PIPE_S', 404, 260, th.muted, 8.5, 'center', '700', true);

  drawArrow(ctx, 444, 250, 458, 250, th.rose, 1.5, true);
  drawDiamond(ctx, 490, 250, 32, 20, th.amberFill, th.amber, '指令序列', th.amberText);

  drawOrthoPath(ctx, [{ x: 522, y: 250 }, { x: 536, y: 250 }, { x: 536, y: 234 }, { x: 550, y: 234 }], th.rose, 1.4, true);
  drawOrthoPath(ctx, [{ x: 536, y: 250 }, { x: 536, y: 268 }, { x: 550, y: 268 }], th.rose, 1.4, true);

  [
    { x: 550, y: 220, lbl: 'Cube 指令序列' },
    { x: 694, y: 220, lbl: 'FixPipe 指令序列' },
    { x: 550, y: 254, lbl: 'MTE1 指令序列' },
    { x: 694, y: 254, lbl: 'MTE2 指令序列' }
  ].forEach(q => {
    rrect(ctx, q.x, q.y, 134, 26, 6, th.panel2, th.panelBorder, 1.2);
    txt(ctx, q.lbl, q.x + 67, q.y + 13.5, th.ink2, 9.3, 'center', '700');
  });
  ctx.restore();

  // ---- A5 ON-CHIP DIRECT BRIDGE (y=294..350) — ZERO WIRE CROSSINGS! ----
  // 1) L0C -> UB Direct FixPipe Bus (teal)
  const l0cToUbPts = [{ x: 820, y: 118 }, { x: 868, y: 118 }, { x: 868, y: 304 }, { x: 420, y: 304 }, { x: 420, y: 366 }];
  drawOrthoPath(ctx, l0cToUbPts, th.teal, a5Mode === 'mx_l2l' ? 2.6 : 2.0);
  drawUnitBadge(ctx, 662, 304, '★ A5 NEW: FixPipe L0C→UB 直通 (Dual SplitM/N · NZ→ND)', th.tealText, th.tealFill, 326, 18);

  // 2) UB -> L1 Direct Bus (amber) at x=316 — passes clean between DCache(196..268) and Scalar(364..444)!
  const ubToL1Pts = [{ x: 316, y: 366 }, { x: 316, y: 182 }];
  drawOrthoPath(ctx, ubToL1Pts, th.amber, a5Mode === 'simt_v2c' ? 2.6 : 2.0);
  drawUnitBadge(ctx, 316, 322, '★ UB→L1 (ND→NZ)', th.amberText, th.amberFill, 114, 18);

  // 3) SC System Controller (32 Semaphores) neatly seated below L0C->UB rail
  const selSC = a5Sel === 'sc';
  rrect(ctx, 458, 318, 410, 24, 6, selSC ? th.violetFill : th.panel, th.violet, selSC ? 2.2 : 1.4);
  txt(ctx, '★ SC (32 Semaphores): 0–15→AIV0 · 16–31→AIV1 · Per-Pipe Wait', 663, 330.5, th.violetText, 9.4, 'center', '800', true);

  // ---- AIV CONTAINER (y=352..536) ----
  rrect(ctx, 170, 352, 732, 184, 12, th.panel, th.teal, 1.5);
  txt(ctx, 'AIV · Vector Core (×2: AIV0 & AIV1)', 184, 362.5, th.tealText, 10.2, 'left', '800', true);
  txt(ctx, 'A5 升级：UB 256KB · 32-VReg + 7 Mask · SIMT', 888, 362.5, th.muted, 9.0, 'right', '700', true);

  // L2 -> UB (MTE2) and UB -> L2 (MTE3)
  drawOrthoPath(ctx, [{ x: 148, y: 386 }, { x: 280, y: 386 }], th.blue, 1.8);
  drawUnitBadge(ctx, 218, 386, 'MTE2', th.amberText, th.amberFill, 42, 16);
  drawOrthoPath(ctx, [{ x: 280, y: 416 }, { x: 148, y: 416 }], th.green, 1.8);
  drawUnitBadge(ctx, 218, 416, 'MTE3', th.amberText, th.amberFill, 42, 16);

  // UB (256KB + SIMT DCache)
  rrect(ctx, 280, 372, 172, 68, 8, a5Sel === 'ub' ? th.blueFill : th.panel2, th.blue, a5Sel === 'ub' ? 2.4 : 1.6);
  txt(ctx, 'Unified Buffer · 256 KB↑', 366, 388, th.blueText, 10.2, 'center', '800');
  txt(ctx, '8BG×2×16KB · 32B对齐', 366, 405, th.muted, 8.4, 'center', '700', true);
  rrect(ctx, 294, 415, 144, 18, 4, a5Mode === 'simt_v2c' ? th.violetFill : th.tealFill, th.teal, 1.1);
  txt(ctx, '可复用 ≤128KB SIMT DCache', 366, 424.5, th.tealText, 8.2, 'center', '800');

  // UB <-> VReg (vlds / vsts)
  drawArrow(ctx, 452, 392, 498, 392, th.violet, 1.8);
  drawArrow(ctx, 498, 416, 452, 416, th.violet, 1.8);
  txt(ctx, 'vlds', 475, 382, th.violetText, 8.6, 'center', '800', true);
  txt(ctx, 'vsts', 475, 427, th.violetText, 8.6, 'center', '800', true);

  // ★ NEW 32x256B VReg + 7 Mask
  rrect(ctx, 498, 372, 156, 68, 8, a5Sel === 'vreg' || a5Mode === 'vreg' ? th.violetFill : th.panel2, th.violet, a5Sel === 'vreg' ? 2.4 : 1.8);
  txt(ctx, '★ VReg + Mask File', 576, 389, th.violetText, 10.2, 'center', '800');
  txt(ctx, '32 × 256B (!pto.vreg)', 576, 407, th.ink, 9.0, 'center', '700', true);
  txt(ctx, '7 × Mask (!pto.mask)', 576, 424, th.muted, 8.6, 'center', '700', true);

  // VReg <-> SIMD ALU
  drawArrow(ctx, 654, 382, 690, 382, th.green, 1.8);
  drawArrow(ctx, 690, 396, 654, 396, th.green, 1.8);

  // SIMD ALU
  rrect(ctx, 690, 372, 196, 32, 7, a5Sel === 'simd' ? th.greenFill : th.panel2, th.green, a5Sel === 'simd' ? 2.4 : 1.6);
  txt(ctx, 'SIMD ALU (VReg↔VReg · MX)', 788, 388.5, th.greenText, 9.6, 'center', '800');

  // ★ SIMT Unit
  rrect(ctx, 690, 409, 196, 31, 7, a5Sel === 'simt' || a5Mode === 'simt_v2c' ? th.violetFill : th.panel2, th.violet, a5Sel === 'simt' ? 2.4 : 1.6);
  txt(ctx, '★ SIMT Unit (Warp + Threads)', 788, 425, th.violetText, 9.4, 'center', '800');
  // Dashed SIMT <-> UB DCache link (routed cleanly below VReg at y=444)
  drawOrthoPath(ctx, [{ x: 690, y: 428 }, { x: 672, y: 428 }, { x: 672, y: 446 }, { x: 366, y: 446 }, { x: 366, y: 440 }], th.teal, 1.3, true);

  // AIV Control Plane (y=456..526)
  drawOrthoPath(ctx, [{ x: 148, y: 470 }, { x: 196, y: 470 }], th.blue, 1.3);
  drawOrthoPath(ctx, [{ x: 148, y: 504 }, { x: 196, y: 504 }], th.rose, 1.3, true);
  rrect(ctx, 196, 458, 72, 26, 6, th.blueFill, th.blue, 1.2);
  txt(ctx, 'DCache', 232, 471.5, th.blueText, 9.2, 'center', '700', true);
  rrect(ctx, 196, 492, 72, 26, 6, th.blueFill, th.blue, 1.2);
  txt(ctx, 'ICache', 232, 505.5, th.blueText, 9.2, 'center', '700', true);

  drawArrow(ctx, 268, 488, 312, 488, th.blue, 1.4);
  rrect(ctx, 312, 462, 82, 52, 8, th.panel2, th.green, 1.5);
  txt(ctx, 'Scalar', 353, 480, th.greenText, 10.8, 'center', '800');
  txt(ctx, 'SU · PIPE_S', 353, 498, th.muted, 8.5, 'center', '700', true);

  drawArrow(ctx, 394, 488, 412, 488, th.rose, 1.5, true);
  drawDiamond(ctx, 444, 488, 32, 20, th.amberFill, th.amber, '指令序列', th.amberText);

  drawOrthoPath(ctx, [{ x: 476, y: 488 }, { x: 488, y: 488 }, { x: 488, y: 471 }, { x: 500, y: 471 }], th.rose, 1.4, true);
  drawOrthoPath(ctx, [{ x: 488, y: 488 }, { x: 488, y: 506 }, { x: 500, y: 506 }], th.rose, 1.4, true);

  [
    { x: 500, y: 458, w: 186, lbl: 'Vector / SIMT 指令序列', col: th.panelBorder, fill: th.panel2, tc: th.ink2 },
    { x: 698, y: 458, w: 188, lbl: 'MTE2 / MTE3 / UB→L1 队列', col: th.panelBorder, fill: th.panel2, tc: th.ink2 },
    { x: 500, y: 492, w: 186, lbl: '★ 32-Slot BufID (0..31)', col: th.violet, fill: a5Sel === 'bufid' ? th.violetFill : th.panel2, tc: th.violetText },
    { x: 698, y: 492, w: 188, lbl: '★ Per-Pipe Wait (SC 32)', col: th.teal, fill: th.panel2, tc: th.tealText }
  ].forEach(q => {
    rrect(ctx, q.x, q.y, q.w, 28, 6, q.fill, q.col, 1.3);
    txt(ctx, q.lbl, q.x + q.w / 2, q.y + 14.5, q.tc, 9.2, 'center', '800');
  });

  // ---- LIVE ANIMATIONS FOR A5 MODES ----
  if (a5Mode === 'vreg') {
    drawPathPacket(ctx, [{ x: 353, y: 488 }, { x: 444, y: 488 }, { x: 488, y: 471 }, { x: 592, y: 471 }], (p * 3) % 1, th.rose, 'Issue', { radius: 3.6 });
    if (p < 0.25) {
      drawPathPacket(ctx, [{ x: 48, y: 386 }, { x: 120, y: 386 }, { x: 280, y: 386 }], p / 0.25, th.blue, 'MTE2→UB');
    } else if (p < 0.45) {
      drawPathPacket(ctx, [{ x: 452, y: 392 }, { x: 498, y: 392 }, { x: 576, y: 392 }], (p - 0.25) / 0.20, th.violet, 'vlds→VReg');
    } else if (p < 0.72) {
      drawPathPacket(ctx, [{ x: 654, y: 382 }, { x: 788, y: 386 }, { x: 654, y: 396 }, { x: 576, y: 406 }], (p - 0.45) / 0.27, th.green, 'VReg 融合(零UB往返)');
    } else {
      drawPathPacket(ctx, [{ x: 498, y: 416 }, { x: 452, y: 416 }, { x: 280, y: 416 }, { x: 48, y: 416 }], (p - 0.72) / 0.28, th.green, 'vsts + MTE3', { labelBelow: true });
    }
    drawStageNote(ctx, 'A5 向量革新：数据经 vlds 载入 32×256B VReg 后，链式算子全驻留寄存器（免中间 UB 读写），用 32-BufID + mem_bar 保序', th.violetText);
  } else if (a5Mode === 'mx_l2l') {
    if (p < 0.28) {
      drawPathPacket(ctx, [{ x: 368, y: 90 }, { x: 444, y: 90 }, { x: 580, y: 82 }, { x: 645, y: 112 }], p / 0.28, th.violet, 'L0A+ScaleL(E8M0)');
    } else if (p < 0.50) {
      drawPathPacket(ctx, [{ x: 645, y: 118 }, { x: 712, y: 118 }, { x: 766, y: 118 }], (p - 0.28) / 0.22, th.green, 'Cube MX→L0C(256KB)');
    } else if (p < 0.84) {
      drawPathPacket(ctx, l0cToUbPts, (p - 0.50) / 0.34, th.teal, 'L0C→UB 直通');
    } else {
      drawPathPacket(ctx, [{ x: 420, y: 392 }, { x: 576, y: 392 }, { x: 740, y: 388 }], (p - 0.84) / 0.16, th.violet, 'AIV0/1 消费');
    }
    drawStageNote(ctx, 'A5 片上 L2L 直通：Cube MX 算完后 FixPipe 直接把 L0C (NZ→ND + Dual SplitM/N) 写进 AIV0/AIV1 UB，零 GM 往返！', th.tealText);
  } else {
    if (p < 0.48) {
      drawPathPacket(ctx, [{ x: 366, y: 424 }, { x: 366, y: 446 }, { x: 672, y: 446 }, { x: 672, y: 428 }, { x: 788, y: 425 }], p / 0.48, th.violet, 'SIMT DCache (128B)');
    } else {
      drawPathPacket(ctx, ubToL1Pts, (p - 0.48) / 0.52, th.amber, 'UB→L1 (ND→NZ 直通)');
    }
    drawStageNote(ctx, 'A5 SIMT + 反向回流：UB 可复用 128KB 为 SIMT DCache 跑不规则/MoE 算子，且结果可经 UB→L1 直通直接送回 AIC Cube', th.amberText);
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
    txt(ctx, 'SIM A4 · PlanMemory 静态内存规划：Largest-First-Fit 生命周期复用（输出 TASSIGN）', 28, 30, th.greenText, 12.5, 'left', '800', true);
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
      txt(ctx, `MTE2: get_buf(MTE2, ${s.id}) → TLOAD → rls_buf(MTE2, ${s.id})`, s.x + 214, 245, s.loadOn ? th.blueText : th.muted, 10.0, 'center', '800', true);
      txt(ctx, '拿到令牌即写，自动防 WAR 覆盖（无需反向 set_flag）', s.x + 214, 265, th.muted, 8.8, 'center', '600');

      rrect(ctx, s.x + 20, 290, 388, 56, 8, s.vecOn ? th.violetFill : th.panel2, s.vecOn ? th.violet : th.slotBorder, s.vecOn ? 2.2 : 1.1);
      txt(ctx, `PIPE_V: get_buf(V, ${s.id}) → VReg 算子 → rls_buf(V, ${s.id})`, s.x + 214, 311, s.vecOn ? th.violetText : th.muted, 10.0, 'center', '800', true);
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

    drawStageNote(ctx, 'A5 开启 --enable-bufid-sync 后，32 个全局物理 BufID 彻底取代易耗尽的 8-EventID，且同 ID 严禁嵌套', th.violetText);

  } else {
    // MODE 4: Split-Screen Cross-Core Comparison: A3 (L2G2L + FFTS+ SU-Stall) vs A5 (L2L + SC Per-Pipe Stall)
    txt(ctx, 'SIM A5 · AIC ↔ AIV 跨核协同本质对比：A3 (L2G2L + FFTS+ 整核阻塞) vs A5 (L2L 直通 + SC 流水线级阻塞)', 22, 24, th.tealText, 11.6, 'left', '800', true);

    // ---- LEFT HALF: Ascend A2/A3 (220x) ----
    rrect(ctx, 22, 48, 428, 398, 12, th.panel, th.amber, 1.6);
    txt(ctx, 'Ascend A2 / A3 (220x) — L2G2L + FFTS+ mode2', 236, 70, th.amberText, 11.6, 'center', '800', true);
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

    // ---- RIGHT HALF: Ascend A5 (351x) ----
    rrect(ctx, 470, 48, 428, 398, 12, th.panel, th.teal, 1.8);
    txt(ctx, 'Ascend A5 (351x) — L2L 片上直通 + SC 32 信号量', 684, 70, th.tealText, 11.6, 'center', '800', true);
    txt(ctx, 'FixPipe L0C→UB 零 GM 往返 · wait_intra_core 仅阻塞单流', 684, 89, th.muted, 9.0, 'center', '600');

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
    txt(ctx, '等待粒度：wait_intra_core(PIPE_V, id) — 流水线级阻塞 ✓', 684, 300, th.greenText, 10.0, 'center', '800');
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
document.addEventListener('DOMContentLoaded', () => {
  // SIM A1: Ascend A2/A3 (220x)
  if (initCanvas('cAscendA3', ARCH_W, A3_H, drawAscendA3)) {
    visObs.observe(document.getElementById('cAscendA3'));
    bindSimControls('cAscendA3', {
      pauseId: 'pauseA3', speedGroup: true, modeAttr: 'data-a3-mode',
      onMode: val => {
        a3Mode = val; a3Sel = null;
        const map = {
          vec: '<strong>Ascend A2/A3 — AIV 向量执行流</strong>：AIV 侧 <code>Scalar (PIPE_S)</code> 先向 <code>MTE2 / Vector / MTE3</code> 指令序列异步发射指令；随后数据经 <code>GM ↔ L2 → MTE2 → UB (192KB)</code>，由 <strong>UB-to-UB Vector 单元</strong>直接读写 UB 完成计算（无 VReg），再经 <code>MTE3</code> 写回 <code>L2 / GM</code>。',
          cube: '<strong>Ascend A2/A3 — AIC 矩阵乘执行流</strong>：数据经 <code>MTE2</code> 进 <code>L1 (512KB)</code>（220x 也保留 <code>GM→L0A/B</code>），由 <code>MTE1</code> 搬入 <code>L0A/L0B (64KB)</code> 与 <code>BT (1KB)</code>，经 Cube 累加至 <code>L0C (128KB)</code>，最后由 <code>FixPipe</code> 融合 <code>FP (2KB)</code> 量化写回 L1 或 L2/GM。',
          cvmix: '<strong>Ascend A2/A3 — CV Mix 跨核（L2G2L + FFTS+）</strong>：由于 220x <strong>没有片上 L0C→UB 直通</strong>，AIC 必须经 FixPipe 将结果写入 GM RingFIFO，发 <code>ffts_cross_core_sync (mode2)</code> 广播唤醒 AIV0/1，AIV 再通过 <code>MTE2</code> 从 L2/GM 拉入 UB。'
        };
        document.getElementById('a3Info').innerHTML = map[val];
      }
    });
    attachCanvasHitTest('cAscendA3', ARCH_W, A3_H, () => A3_BOXES, b => {
      a3Sel = b.id;
      document.getElementById('a3Info').innerHTML = b.desc;
    });
  }

  // SIM A2: Ascend A5 (351x)
  if (initCanvas('cAscendA5', ARCH_W, A5_H, drawAscendA5)) {
    visObs.observe(document.getElementById('cAscendA5'));
    bindSimControls('cAscendA5', {
      pauseId: 'pauseA5', speedGroup: true, modeAttr: 'data-a5-mode',
      onMode: val => {
        a5Mode = val; a5Sel = null;
        const map = {
          vreg: '<strong>Ascend A5 — 寄存器化向量流（Load/Store 架构）</strong>：数据经 <code>MTE2</code> 进 <code>UB (256KB)</code> 后，通过 <code>vlds</code> 载入 <strong>32×256B 物理 VReg</strong>，多步向量计算直接在寄存器间链式完成（零中间 UB 读写），最后由 <code>vsts</code> 写回 UB 并经 <code>MTE3</code> 落盘。',
          mx_l2l: '<strong>Ascend A5 — MXFP8/4 Cube + L0C→UB 片上直通（L2L）</strong>：L1 经 MTE1 同时喂给 <code>L0A/B</code> 与 <code>ScaleL/R (4KB, E8M0)</code>，Cube MX 累加至 <code>L0C (256KB)</code> 后，经 <code>FixPipe</code>（<code>TMovCcToUb</code> Dual SplitM/N）直接片上写入 AIV0/AIV1 UB，彻底省去 GM 往返！',
          simt_v2c: '<strong>Ascend A5 — SIMT 线程域 + UB→L1 反向片上直通</strong>：AIV 可复用 ≤128KB UB 作为 128B Cacheline 的 <strong>SIMT DCache</strong> 驱动 Warp Scheduler 处理离散/控制流算子，并经 <code>UB→L1</code> 直通（<code>copy_ubuf_to_cbuf</code>, ND→NZ）将向量结果直接回送给 AIC Cube。'
        };
        document.getElementById('a5Info').innerHTML = map[val];
      }
    });
    attachCanvasHitTest('cAscendA5', ARCH_W, A5_H, () => A5_BOXES, b => {
      a5Sel = b.id;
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
          ? '<strong>PlanMemory 静态地址复用</strong>：编译期计算每个 <code>alloc_tile</code> 的活跃区间，使用 Largest-First-Fit 复写已释放的 UB 地址，生成确定性的 <code>TASSIGN(tile, offset)</code>。'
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
          unitflag: '<strong>Cube 硬件 Unit Flag（A3 / A5 通用）</strong>：每核 1-bit 状态机，<code>MAD(AccPhase::Final)</code> 写完置 1，<code>FixPipe(STPhase::Final)</code> 读完清 0；单标记同时替代 <code>M→FIX</code> RAW 与 <code>FIX→M</code> WAR 两对事件，零 EventID 消耗。',
          bufid: '<strong>Ascend A5 专属 32-Slot 硬件 BufID（A3 为 0）</strong>：通过 <code>get_buf / rls_buf</code> 实现缓冲区级令牌轮转，自动覆盖 WAR 依赖，省去循环前 Prime / 循环后 Drain 与 Loop Peeling。',
          crosscore: '<strong>AIC↔AIV 跨核协同对比（A3 vs A5）</strong>：A3 走 GM RingFIFO (<code>L2G2L</code>) + <code>FFTS+ mode2</code>（<code>wait_flag_dev</code> 会冻住整个 SU）；A5 走片上 <code>L0C→UB</code> 直通 (<code>L2L</code>) + <strong>SC 32 信号量</strong>（<code>wait_intra_core</code> 仅阻塞目标 Pipe，其他流水线继续并发！）。'
        };
        document.getElementById('syncInfo').innerHTML = map[val];
      }
    });
  }

  // Ascend 118-Op Workbench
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
    cppTabTitle: 'EmitC pto-isa C++',
    cppTabBar: 'GENERATED PTO-ISA C++ (EmitC)',
    vptoTabTitle: '对应 VPTO 展开',
    filterFn: (op, key) => (ASCEND_FAMILY_GROUPS[key] || ASCEND_FAMILY_GROUPS.all)(op)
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
      { type: 'ch', title: '01 · A2/A3 (220x) 与 A5 (351x) 硬件架构', sub: '分别拆解 A3 与 A5 存储、数据通路、Scalar 指令发射与规格对照 (SIM A1 / A2)', href: '#sec-hw' },
      { type: 'ch', title: '02 · Tile 类型系统与 32B 对齐', sub: '四层视图对象、Physical vs Valid Shape 实时计算 (SIM A3)', href: '#sec-types' },
      { type: 'ch', title: '03 · PlanMemory 与双缓冲 Ping-Pong', sub: 'Largest-First-Fit UB 复用与 alloc_multi_tile (SIM A4)', href: '#sec-mem' },
      { type: 'ch', title: '04 · 流水线、Unit Flag 与 A3/A5 同步', sub: 'A3 EventID、Cube Unit Flag、A5 32-Slot BufID 与 FFTS+ vs SC/L2L (SIM A5)', href: '#sec-sync' },
      { type: 'ch', title: '05 · A5 MXFP8/4、Cube 与多卡通信', sub: 'tquant.mx / tmatmul.mx 与 pto::comm (!2194 说明)', href: '#sec-a5-comm' },
      { type: 'ch', title: '06 · 118 个 Ascend Op 逐条详解', sub: '全量 Ascend Tile / Sync / TPipe / Comm 实时动图', href: '#sec-ops' },
      { type: 'ch', title: '07 · 双向代码实验室与 PTODSL 实战', sub: 'IR ⇄ pto-isa C++ 联动、CLI 命令与常见报错排障', href: '#sec-lab' }
    ],
    crossPages: [
      { type: 'page', title: '返回：三大方向总目录', sub: '昇腾 (A3/A5/VPTO) · WSE (Linx/pyCircuit) · Agentic Chip Design', href: '../', pillCls: 'pill-slate', pillText: '总目录' },
      { type: 'page', title: '昇腾 · Ascend VPTO 原生后端', sub: 'VMI / VMIPAT / 32-VReg 调度 / A3 UB / Mixed Fatobj (50 Ops)', href: '../vpto/', pillCls: 'pill-vpto', pillText: '昇腾 VPTO' },
      { type: 'page', external: true, title: 'WSE · PTOAS Linx Backend 🔒', sub: '独立私有托管站 · GitHub OAuth 权限校验（需仓库授权）', href: LINX_PRIVATE_SITE_URL, pillCls: 'pill-linx', pillText: 'WSE 私有站' },
      { type: 'page', external: true, title: 'WSE · pyCircuit 🔒', sub: '独立私有托管站 · GitHub OAuth 权限校验（与 Linx 同门禁）', href: PYCIRCUIT_PRIVATE_SITE_URL, pillCls: 'pill-pycircuit', pillText: 'WSE 私有站' },
      { type: 'page', title: 'Agentic Chip Design（暂时入口）', sub: 'AI Agent 驱动芯片设计专题 · 内容待补充', href: '../agentic-chip-design/', pillCls: 'pill-agentic', pillText: 'Agentic' }
    ],
    codeBlocks: {
      codePtodsl: {
        lang: 'py',
        text: `from ptodsl import pto, to_ir_module

@to_ir_module(target_arch="a5")
def vec_add_kernel(x0_ptr: pto.Ptr[pto.f32], x1_ptr: pto.Ptr[pto.f32], y_ptr: pto.Ptr[pto.f32]):
    # 1. 定义 GM 逻辑视图（零拷贝元数据，描述 shape 与 stride）
    vx0 = pto.make_tensor_view(x0_ptr, shape=(32, 32), strides=(32, 1))
    vx1 = pto.make_tensor_view(x1_ptr, shape=(32, 32), strides=(32, 1))
    vy  = pto.make_tensor_view(y_ptr,  shape=(32, 32), strides=(32, 1))

    # 2. 声明片上 UB Tile（静态偏移由 PlanMemory 自动分配）
    t0 = pto.alloc_tile(loc="vec", dtype=pto.f32, shape=(32, 32))
    t1 = pto.alloc_tile(loc="vec", dtype=pto.f32, shape=(32, 32))
    td = pto.alloc_tile(loc="vec", dtype=pto.f32, shape=(32, 32))

    # 3. 搬入 -> 向量加 -> 写回（跨流水线同步由 InsertSync 自动插入）
    pto.tload(vx0, t0)
    pto.tload(vx1, t1)
    pto.tadd(t0, t1, td)
    pto.tstore(td, vy)`
      },
      codeCli: {
        lang: 'bash',
        text: `# 1. 编译为 Ascend A3 (220x) 可读 pto-isa C++（默认 8-EventID + L2G2L FFTS+）
ptoas --pto-arch=a3 vec_add.pto -o vec_add_a3.cpp

# 2. 编译为 Ascend A5 (351x) pto-isa C++（启用 32-Slot 硬件 BufID + L2L 直通）
ptoas --pto-arch=a5 --enable-bufid-sync vec_add.pto -o vec_add_a5.cpp

# 3. 仅运行 PlanMemory 与 InsertSync，检查分配出的 TASSIGN 偏移与同步插入点
pto-test-opt --pto-plan-memory --pto-insert-sync vec_add.pto

# 4. 调用 BiSheng 将 EmitC 生成的 pto-isa C++ 编译为设备端 .o
bisheng --cce-aicore-arch=dav-c310 -I$PTO_ISA_INCLUDE -c vec_add_a5.cpp -o vec_add_a5.o`
      }
    }
  });
});
