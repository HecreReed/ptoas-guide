// Ascend A5 OCP MXFP8 / MXFP4 Microscaling Grouping Interactive Guide Controller
// 3 High-DPI Interactive Sims (SIM M1..M3) + Standard PTO IR / C++ Reference + Cmd+K Chrome
'use strict';

const M1_W = 920, M1_H = 444;
const M2_W = 920, M2_H = 448;
const M3_W = 920, M3_H = 442;

function mxCurveArrow(ctx, p0, p1, p2, color, lw = 2.2, dashed = false) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  if (dashed) ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.quadraticCurveTo(p1.x, p1.y, p2.x, p2.y);
  ctx.stroke();
  ctx.setLineDash([]);
  const prev = quadPt(p0, p1, p2, 0.92);
  const ang = Math.atan2(p2.y - prev.y, p2.x - prev.x);
  const hl = 7;
  ctx.beginPath();
  ctx.moveTo(p2.x, p2.y);
  ctx.lineTo(p2.x - hl * Math.cos(ang - 0.44), p2.y - hl * Math.sin(ang - 0.44));
  ctx.lineTo(p2.x - hl * Math.cos(ang + 0.44), p2.y - hl * Math.sin(ang + 0.44));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function mxPill(ctx, cx, cy, text, color, fill, minW = 90, h = 23) {
  const estW = Math.max(minW, text.length * 8.1 + 20);
  rrect(ctx, cx - estW / 2, cy - h / 2, estW, h, h / 2, fill, color, 1.35);
  txt(ctx, text, cx, cy + 0.5, color, 10.4, 'center', '700', true);
}

// =========================================================================
// SIM M1: GROUP OF 32 — AXIS1 vs AXIS0 vs AXIS0 WITH PHYSICAL PADDING
// =========================================================================
let m1Mode = 'axis1'; // 'axis1' | 'axis0' | 'axis0_pad'

const M1_INFOS = {
  axis1: '<strong>① <code>axis1</code>（沿列横切）：</strong>每一行横向每 32 列划为 1 组，算完后只写出 <strong>1 个标量</strong>（<code>max</code> 或 <code>scaling</code>）到右侧一维连续 UB 工作区；例如 <code>4×64</code> 共 8 组，依次连续落入第 <code>0~7</code> 格（<code>bf16</code> 占 <code>16B</code>，<code>f32</code> 占 <code>32B</code>）。',
  axis0: '<strong>② <code>axis0</code>（沿行竖切 · 紧凑）：</strong>同列每 32 行 1 组（图示 <code>64×4</code> 为原理示意），物理上 <code>Ps == N</code> 时 <code>2×4</code> 与 <code>1×8</code> 字节布局一致；但 PTO IR 校验中 <code>axis0</code> 要求使用规范二维 <code>valid=[M/32, N]</code>。',
  axis0_pad: '<strong>③ <code>axis0</code>（含物理对齐空列）：</strong>当输入每行有 <code>2</code> 个有效列 + <code>2</code> 个空列（物理列宽 <code>Ps = 4</code>）时，第 1 段写入 <code>格 0, 1</code>，第 2 段必须跳过 <code>空列 2, 3</code> 从 <code>格 4</code> 写起！因此偏移公式为 <code>r_grp × Ps + c</code>，工作区须按物理列宽 <code>(M ÷ 32) × Ps</code> 预留。'
};

function drawM1(ctx, t) {
  const th = T();
  drawGridBg(ctx, M1_W, M1_H);

  const headerTag = {
    axis1: 'axis1 横切：总组数 = M × (N ÷ 32)',
    axis0: 'axis0 竖切：总组数 = (M ÷ 32) × N',
    axis0_pad: 'axis0 含空列：offset = r_grp × Ps + c'
  }[m1Mode];
  txt(ctx, 'SIM M1 · MX 分组原理（每 32 个相邻元素 = 1 组）与 UB 工作区落位', 22, 23, th.blueText, 12, 'left', '800', true);
  txt(ctx, headerTag, M1_W - 22, 23, m1Mode === 'axis0_pad' ? th.amber : th.green, 10.6, 'right', '800', true);

  // Left panel (src) + Right panel (UB workspace)
  const lp = { x: 20, y: 44, w: 386, h: 276 };
  const rp = { x: 464, y: 44, w: 436, h: 276 };
  rrect(ctx, lp.x, lp.y, lp.w, lp.h, 12, th.panel, th.panelBorder, 1.3);
  rrect(ctx, rp.x, rp.y, rp.w, rp.h, 12, th.panel, th.panelBorder, 1.3);

  const leftTitle = {
    axis1: '输入 src（4 行 × 64 列 · 每格 = 32 列）',
    axis0: '输入 src（64 行 × 4 列 · 每条竖条 = 32 行）',
    axis0_pad: '输入 src（64 行 · 2 有效列 + 2 空列, Ps=4）'
  }[m1Mode];
  const rightTitle = {
    axis1: 'UB 工作区 max / scaling（每组只存 1 个数）',
    axis0: 'UB 连续内存（规范二维 2×4 · Ps==N 时物理紧凑）',
    axis0_pad: 'UB 寻址：按物理列宽 Ps=4 跳过空列写入'
  }[m1Mode];

  txt(ctx, leftTitle, lp.x + 14, lp.y + 22, th.ink, 11.4, 'left', '800');
  txt(ctx, rightTitle, rp.x + 14, rp.y + 22, th.ink, 11.4, 'left', '800');

  // Animation stepping
  let curSlot = 0;
  let doneSlots = [];
  let padSlots = [];
  let activeLabel = '';

  if (m1Mode === 'axis1') {
    const step = Math.floor((t * 1.45) % 8);
    curSlot = step;
    doneSlots = Array.from({ length: step }, (_, i) => i);
    activeLabel = `组 ${step}`;

    const rows = 4, cols = 2, ox = lp.x + 18, oy = lp.y + 48, cw = 168, ch = 46, gx = 14, gy = 10;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const x = ox + c * (cw + gx), y = oy + r * (ch + gy);
        const isCur = idx === curSlot, isDone = idx < curSlot;
        rrect(ctx, x, y, cw, ch, 8, isCur ? th.blueFill : (isDone ? th.greenFill : th.panel2), isCur ? th.blue : (isDone ? th.green : th.panelBorder), isCur ? 2.2 : 1.2);
        txt(ctx, `第 ${idx} 组（32 列）`, x + cw / 2, y + 17, isCur ? th.blueText : (isDone ? th.greenText : th.ink), 11, 'center', '800');
        txt(ctx, `row ${r} · col ${c * 32}..${c * 32 + 31}`, x + cw / 2, y + 34, th.muted, 8.8, 'center', '600', true);
      }
    }
  } else if (m1Mode === 'axis0') {
    const step = Math.floor((t * 1.45) % 8);
    curSlot = step;
    doneSlots = Array.from({ length: step }, (_, i) => i);
    activeLabel = `组 ${step}`;

    const rows = 2, cols = 4, ox = lp.x + 17, oy = lp.y + 52, cw = 82, ch = 92, gx = 8, gy = 16;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const x = ox + c * (cw + gx), y = oy + r * (ch + gy);
        const isCur = idx === curSlot, isDone = idx < curSlot;
        rrect(ctx, x, y, cw, ch, 8, isCur ? th.blueFill : (isDone ? th.greenFill : th.panel2), isCur ? th.blue : (isDone ? th.green : th.panelBorder), isCur ? 2.2 : 1.2);
        txt(ctx, `组 ${idx}`, x + cw / 2, y + 30, isCur ? th.blueText : (isDone ? th.greenText : th.ink), 12, 'center', '800', true);
        txt(ctx, `r${r * 32}..${r * 32 + 31}`, x + cw / 2, y + 52, th.muted, 9.2, 'center', '600', true);
        txt(ctx, `col ${c}`, x + cw / 2, y + 70, th.muted, 9.2, 'center', '600', true);
      }
    }
  } else {
    const validOrder = [0, 1, 4, 5];
    padSlots = [2, 3, 6, 7];
    const sIdx = Math.floor((t * 1.2) % validOrder.length);
    curSlot = validOrder[sIdx];
    doneSlots = validOrder.slice(0, sIdx);
    activeLabel = `格 ${curSlot}`;

    const rows = 2, cols = 4, ox = lp.x + 17, oy = lp.y + 52, cw = 82, ch = 92, gx = 8, gy = 16;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const isPad = c >= 2;
        const isCur = idx === curSlot, isDone = doneSlots.includes(idx);
        const x = ox + c * (cw + gx), y = oy + r * (ch + gy);
        const fill = isPad ? th.amberFill : (isCur ? th.blueFill : (isDone ? th.greenFill : th.panel2));
        const bd = isPad ? th.amber : (isCur ? th.blue : (isDone ? th.green : th.panelBorder));
        rrect(ctx, x, y, cw, ch, 8, fill, bd, isCur ? 2.2 : 1.2);
        txt(ctx, isPad ? '空列' : `格 ${idx}`, x + cw / 2, y + 34, isPad ? th.amberText : (isCur ? th.blueText : (isDone ? th.greenText : th.ink)), 11.6, 'center', '800');
        txt(ctx, isPad ? 'Padding' : `r_grp=${r},c=${c}`, x + cw / 2, y + 58, th.muted, 8.8, 'center', '600', true);
      }
    }
  }

  // Middle Arrow + Flowing Packet (clean glowing dot, no border-touching pill)
  const arrCol = m1Mode === 'axis0_pad' ? th.amber : th.blue;
  drawArrow(ctx, lp.x + lp.w + 5, lp.y + lp.h / 2, rp.x - 6, rp.y + rp.h / 2, arrCol, 2.5);
  const pktU = (t * 1.45) % 1;
  drawPacket(ctx, { x: lp.x + lp.w + 6, y: lp.y + lp.h / 2 }, { x: (lp.x + lp.w + rp.x) / 2, y: lp.y + lp.h / 2 - 12 }, { x: rp.x - 6, y: rp.y + rp.h / 2 }, pktU, arrCol, '');

  // Right panel: 8-cell 1D UB tape
  const cw1 = 46, ch1 = 56, gx1 = 5;
  const ox1 = rp.x + (rp.w - (8 * cw1 + 7 * gx1)) / 2;
  const oy1 = rp.y + 82;
  const cx1 = i => ox1 + i * (cw1 + gx1) + cw1 / 2;

  for (let i = 0; i < 8; i++) {
    const x = ox1 + i * (cw1 + gx1);
    const isPad = padSlots.includes(i);
    const isCur = i === curSlot;
    const isDone = doneSlots.includes(i);
    const fill = isPad ? th.amberFill : (isCur ? th.blueFill : (isDone ? th.greenFill : th.panel2));
    const bd = isPad ? th.amber : (isCur ? th.blue : (isDone ? th.green : th.panelBorder));
    const tc = isPad ? th.amberText : (isCur ? th.blueText : (isDone ? th.greenText : th.ink));
    rrect(ctx, x, oy1, cw1, ch1, 7, fill, bd, isCur ? 2.2 : 1.2);
    txt(ctx, isPad ? '空' : String(i), x + cw1 / 2, oy1 + 20, tc, 12.2, 'center', '800', true);
    txt(ctx, isPad ? '跳过' : '1数', x + cw1 / 2, oy1 + 41, th.muted, 8.8, 'center', '600');
  }

  // Right panel annotations above & below tape
  if (m1Mode === 'axis1') {
    mxPill(ctx, rp.x + rp.w / 2, rp.y + 54, '8 组 → 连续写入 UB 第 0~7 格（每格仅存 1 个数）', th.blue, th.blueFill, 324, 23);
    rrect(ctx, rp.x + 18, rp.y + 158, rp.w - 36, 98, 9, th.panel2, th.panelBorder, 1.1);
    txt(ctx, '单格字节大小固定（与 32 无关，每格仅 1 个标量）：', rp.x + 30, rp.y + 180, th.ink, 11, 'left', '700');
    txt(ctx, '• bf16 工作区：1 格 = 2B  →  8 格 = 16 B', rp.x + 30, rp.y + 205, th.greenText, 10.6, 'left', '700', true);
    txt(ctx, '• f32  工作区：1 格 = 4B  →  8 格 = 32 B', rp.x + 30, rp.y + 228, th.blueText, 10.6, 'left', '700', true);
  } else if (m1Mode === 'axis0') {
    mxPill(ctx, rp.x + rp.w / 2, rp.y + 54, '上半 (组 0~3) 紧挨下半 (组 4~7) = 同一段连续 8 格', th.green, th.greenFill, 336, 23);
    // Group brackets
    rrect(ctx, ox1, oy1 + ch1 + 10, 4 * cw1 + 3 * gx1, 22, 5, th.blueFill, th.blue, 1.1);
    txt(ctx, '上半 r_grp=0 (组 0~3)', ox1 + (4 * cw1 + 3 * gx1) / 2, oy1 + ch1 + 21, th.blueText, 9.4, 'center', '700');
    rrect(ctx, ox1 + 4 * (cw1 + gx1), oy1 + ch1 + 10, 4 * cw1 + 3 * gx1, 22, 5, th.violetFill, th.violet, 1.1);
    txt(ctx, '下半 r_grp=1 (组 4~7)', ox1 + 4 * (cw1 + gx1) + (4 * cw1 + 3 * gx1) / 2, oy1 + ch1 + 21, th.violetText, 9.4, 'center', '700');

    rrect(ctx, rp.x + 18, rp.y + 180, rp.w - 36, 76, 9, th.panel2, th.panelBorder, 1.1);
    txt(ctx, '物理紧凑布局：Ps == N 时无行间空列（2×4 占连续 8 格）', rp.x + rp.w / 2, rp.y + 204, th.greenText, 11, 'center', '800', true);
    txt(ctx, '注：PTO IR 校验要求 axis0 使用规范二维 [M/32, N]（64×64 → 2×64 = 256B）', rp.x + rp.w / 2, rp.y + 230, th.ink2, 9.8, 'center', '600', true);
  } else {
    // Curved skip arc from cell 1 over 2,3 to cell 4
    mxCurveArrow(ctx, { x: cx1(1), y: oy1 - 4 }, { x: (cx1(1) + cx1(4)) / 2, y: rp.y + 38 }, { x: cx1(4), y: oy1 - 4 }, th.amber, 2.3, false);
    mxPill(ctx, (cx1(1) + cx1(4)) / 2 + 12, rp.y + 52, '跨段跳过空列 2, 3 → r_grp=1 从格 4 写起', th.amber, th.amberFill, 266, 22);

    rrect(ctx, rp.x + 18, rp.y + 158, rp.w - 36, 98, 9, th.amberFill, th.amber, 1.2);
    txt(ctx, '虽然只有 4 个有效组（格 0, 1, 4, 5），但：', rp.x + 30, rp.y + 180, th.amberText, 11, 'left', '800');
    txt(ctx, '• 第 2 组行写偏移 = 1 × Ps(4) + 0 = 格 4', rp.x + 30, rp.y + 204, th.ink, 10.4, 'left', '700', true);
    txt(ctx, '• 工作区容量须按物理列宽算：(M÷32) × Ps = 2 × 4 = 8 格', rp.x + 30, rp.y + 228, th.ink2, 10.2, 'left', '700', true);
  }

  // Bottom full-width formula card
  const by = 334;
  rrect(ctx, 20, by, M1_W - 40, 66, 10, th.panel, m1Mode === 'axis0_pad' ? th.amber : th.blue, 1.3);
  const f1 = {
    axis1: 'axis1 横切总组数公式：G = M × (N ÷ 32)   （每行 N 列按 32 列一组横向切分）',
    axis0: 'axis0 竖切总组数公式：G = (M ÷ 32) × N   （每列 M 行按 32 行一组竖向切分）',
    axis0_pad: 'axis0 含空列容量公式：Cap = (M ÷ 32) × Ps   （Ps 为每行物理对齐列宽，非有效列数）'
  }[m1Mode];
  const f2 = {
    axis1: '示例：16×64 bf16 → 32 组（有效 64B；PTOAS 1-VL 分配下限 256B）',
    axis0: '示例：64×64 bf16 → 2×64 = 128 组（规范二维 2×64，占 256B）',
    axis0_pad: '示意：Ps 含空列时按 (M÷32)×Ps 跨行偏移（实机 bf16 行须 32B 对齐，Ps ≥ 16）'
  }[m1Mode];
  txt(ctx, f1, M1_W / 2, by + 22, m1Mode === 'axis0_pad' ? th.amberText : th.blueText, 11.4, 'center', '800', true);
  txt(ctx, f2, M1_W / 2, by + 46, th.ink2, 10.4, 'center', '600', true);

  drawStageNote(ctx, '核心直觉：32 个输入元素 → 浓缩出 1 个 max + 1 个 scaling + 1 个 E8M0 共享指数；方向由 grpAxis (axis1 / axis0) 决定', th.muted);
}

// =========================================================================
// SIM M2: 4 BUFFERS & LIVE SCALING RECIPROCAL MATH (MXFP8 vs MXFP4)
// =========================================================================
let m2Fmt = 'mxfp8'; // 'mxfp8' | 'mxfp4'
let m2Max = 1024;

function computeMxMath(fmt, maxVal) {
  const isFp8 = fmt === 'mxfp8';
  const emax = isFp8 ? 8 : 2;
  const boxMax = isFp8 ? 448 : 6;
  const fmtName = isFp8 ? 'FP8 E4M3' : 'FP4 E2M1';
  const dstBytesPerGrp = isFp8 ? 32 : 16;

  const expMax = Math.floor(Math.log2(maxVal));
  const sharedExp = Math.max(-127, Math.min(127, expMax - emax));
  const e8m0 = sharedExp + 127;
  const scaling = Math.pow(2, -sharedExp);
  const peakScaled = maxVal * scaling;

  const fmtNum = v => {
    if (v >= 1 && Number.isInteger(v)) return String(v);
    if (v >= 0.01) return String(Number(v.toFixed(4)));
    return `2^(${-sharedExp}) ≈ ${v.toExponential(2)}`;
  };

  return {
    isFp8, emax, boxMax, fmtName, dstBytesPerGrp,
    expMax, sharedExp, e8m0, e8m0Hex: '0x' + e8m0.toString(16).toUpperCase().padStart(2, '0'),
    scaling, scalingStr: fmtNum(scaling), peakScaled, peakStr: fmtNum(peakScaled)
  };
}

function syncM2Readout() {
  const m = computeMxMath(m2Fmt, m2Max);
  const eEl = document.getElementById('m2OutExp');
  const sEl = document.getElementById('m2OutScale');
  const qEl = document.getElementById('m2OutQuant');
  const iEl = document.getElementById('m2Info');
  if (eEl) eEl.textContent = `shared_exp = ${m.sharedExp} → E8M0 = ${m.e8m0} (${m.e8m0Hex})`;
  if (sEl) sEl.textContent = `2^(${-m.sharedExp}) = ${m.scalingStr}`;
  if (qEl) qEl.textContent = `${m2Max} × ${m.scalingStr} = ${m.peakStr} ≤ ${m.boxMax} (${m.fmtName} ✅)`;
  if (iEl) {
    const dirWord = m.sharedExp >= 0 ? `缩小 2^${m.sharedExp} = ${Math.pow(2, m.sharedExp)} 倍` : `放大 2^${-m.sharedExp} = ${Math.pow(2, -m.sharedExp)} 倍`;
    iEl.innerHTML =
      `<strong>OCP ${m.isFp8 ? 'MXFP8 (E4M3)' : 'MXFP4 (E2M1)'} · <code>max = ${m2Max}</code>：</strong>` +
      `<code>⌊log₂(${m2Max})⌋ = ${m.expMax}</code>，减去目标指数上限 <code>e_max = ${m.emax}</code> 得 <code>shared_exp = ${m.sharedExp}</code>（整组${dirWord}）；` +
      `正式输出 <code>exp</code> 写入 1 字节 <code>${m.sharedExp} + 127 = ${m.e8m0}</code> 留给 Cube 乘加还原，` +
      `临时工作区 <code>scaling</code> 写入 2 字节倒数 <code>${m.scalingStr}</code>，将整组 32 个数相乘后峰值落于 <code>${m.peakStr}</code>（稳稳落入 <code>[-${m.boxMax}, ${m.boxMax}]</code>）。`;
  }
}

function drawM2(ctx, t) {
  const th = T();
  drawGridBg(ctx, M2_W, M2_H);
  const m = computeMxMath(m2Fmt, m2Max);
  const u = (t * 0.38) % 1;

  txt(ctx, `SIM M2 · 三阶段微缩放流水：32 个 bf16 (64B) → max (2B) → E8M0 (1B) + scaling (2B) → ${m.fmtName} (${m.dstBytesPerGrp}B)`, 22, 23, th.blueText, 11.6, 'left', '800', true);

  // Stage 1 (Left): src 32 bf16 elements (64B)
  const bSrc = { x: 20, y: 48, w: 206, h: 330 };
  rrect(ctx, bSrc.x, bSrc.y, bSrc.w, bSrc.h, 12, th.panel, th.blue, 1.5);
  txt(ctx, '① 原始输入组 src', bSrc.x + bSrc.w / 2, bSrc.y + 22, th.blueText, 11.8, 'center', '800');
  txt(ctx, '32 个 bf16 = 64 Bytes', bSrc.x + bSrc.w / 2, bSrc.y + 42, th.muted, 10, 'center', '700', true);

  // Draw mini bar chart of 16 representative elements (of 32) with one peak = maxVal
  const ratios = [0.22, 0.45, 0.18, 0.72, 0.35, 1.0, 0.58, 0.14, 0.64, 0.28, 0.81, 0.41, 0.19, 0.52, 0.31, 0.47];
  const barX = bSrc.x + 16, barBaseY = bSrc.y + 214, barMaxH = 124, bw = 8.5, bgap = 2.5;
  for (let i = 0; i < ratios.length; i++) {
    const bh = Math.max(10, ratios[i] * barMaxH);
    const isPeak = i === 5;
    const x = barX + i * (bw + bgap);
    rrect(ctx, x, barBaseY - bh, bw, bh, 3, isPeak ? th.rose : th.blueFill, isPeak ? th.rose : th.blue, isPeak ? 1.6 : 1.0);
  }
  txt(ctx, `峰值 |x| = ${m2Max}`, barX + 5 * (bw + bgap) + 12, barBaseY - barMaxH - 14, th.rose, 10, 'center', '800', true);
  txt(ctx, 'x₀  x₁  …  x₃₁（共 32 数）', bSrc.x + bSrc.w / 2, barBaseY + 16, th.muted, 9.6, 'center', '600', true);

  rrect(ctx, bSrc.x + 14, bSrc.y + 246, bSrc.w - 28, 70, 8, th.blueFill, th.blue, 1.1);
  txt(ctx, '32 个 bf16 输入：x₀..x₃₁ (64 B)', bSrc.x + bSrc.w / 2, bSrc.y + 266, th.blueText, 10.2, 'center', '800', true);
  txt(ctx, '含 32 个真实 bf16 数值', bSrc.x + bSrc.w / 2, bSrc.y + 286, th.ink2, 9.8, 'center', '600');
  txt(ctx, '总大小 32 × 2B = 64 B', bSrc.x + bSrc.w / 2, bSrc.y + 304, th.blue, 9.8, 'center', '700', true);

  // Stage 2 (Middle-Top): max (2B) + Stage 2 Formula (Middle-Bottom): exp (1B) & scaling (2B)
  const bMax = { x: 266, y: 48, w: 368, h: 104 };
  const bExp = { x: 266, y: 176, w: 176, h: 202 };
  const bSca = { x: 458, y: 176, w: 176, h: 202 };

  // max box
  rrect(ctx, bMax.x, bMax.y, bMax.w, bMax.h, 12, th.panel, th.violet, 1.5);
  txt(ctx, '② Stage 1：组内求最大绝对值（临时工作区 max · 2B）', bMax.x + bMax.w / 2, bMax.y + 20, th.violetText, 11, 'center', '800');
  rrect(ctx, bMax.x + 14, bMax.y + 36, bMax.w - 28, 54, 8, th.violetFill, th.violet, 1.2);
  txt(ctx, `max = max(|x₀|..|x₃₁|) = ${m2Max}  (1×bf16 = 2B)`, bMax.x + bMax.w / 2, bMax.y + 54, th.ink, 10.6, 'center', '800', true);
  txt(ctx, `⌊log₂(${m2Max})⌋ = ${m.expMax}  ⇒  shared_exp = ${m.expMax} − ${m.emax} = ${m.sharedExp}`, bMax.x + bMax.w / 2, bMax.y + 76, th.violetText, 10.2, 'center', '700', true);

  // exp box (formal output 1B E8M0)
  rrect(ctx, bExp.x, bExp.y, bExp.w, bExp.h, 12, th.panel, th.green, 1.6);
  txt(ctx, '③a 正式输出 exp', bExp.x + bExp.w / 2, bExp.y + 21, th.greenText, 11.4, 'center', '800');
  txt(ctx, '1 字节 E8M0FNU', bExp.x + bExp.w / 2, bExp.y + 40, th.muted, 9.8, 'center', '700', true);
  rrect(ctx, bExp.x + 14, bExp.y + 58, bExp.w - 28, 72, 8, th.greenFill, th.green, 1.3);
  txt(ctx, `E8M0 = ${m.sharedExp} + 127`, bExp.x + bExp.w / 2, bExp.y + 80, th.ink2, 10.2, 'center', '700', true);
  txt(ctx, `${m.e8m0} (${m.e8m0Hex})`, bExp.x + bExp.w / 2, bExp.y + 108, th.greenText, 13.8, 'center', '800', true);
  txt(ctx, '送入 Cube ScaleL/R', bExp.x + bExp.w / 2, bExp.y + 155, th.green, 10.2, 'center', '800');
  txt(ctx, '供 tmatmul.mx 边乘边还原', bExp.x + bExp.w / 2, bExp.y + 178, th.muted, 9.4, 'center', '600');

  // scaling box (temp workspace 2B bf16)
  rrect(ctx, bSca.x, bSca.y, bSca.w, bSca.h, 12, th.panel, th.amber, 1.6);
  txt(ctx, '③b 临时工作区 scaling', bSca.x + bSca.w / 2, bSca.y + 21, th.amberText, 11.4, 'center', '800');
  txt(ctx, '1 个 bf16 = 2 字节', bSca.x + bSca.w / 2, bSca.y + 40, th.muted, 9.8, 'center', '700', true);
  rrect(ctx, bSca.x + 14, bSca.y + 58, bSca.w - 28, 72, 8, th.amberFill, th.amber, 1.3);
  txt(ctx, `2^(-shared_exp) = 2^(${-m.sharedExp})`, bSca.x + bSca.w / 2, bSca.y + 80, th.ink2, 9.8, 'center', '700', true);
  txt(ctx, m.scalingStr, bSca.x + bSca.w / 2, bSca.y + 108, th.amberText, 13.4, 'center', '800', true);
  txt(ctx, '硬件指数位直接相减', bSca.x + bSca.w / 2, bSca.y + 155, th.amber, 10.2, 'center', '800');
  txt(ctx, '免除法！算完即可释放', bSca.x + bSca.w / 2, bSca.y + 178, th.muted, 9.4, 'center', '600');

  // Stage 3 (Right): Quantized dst (32B FP8 / 16B FP4)
  const bDst = { x: 674, y: 48, w: 226, h: 330 };
  rrect(ctx, bDst.x, bDst.y, bDst.w, bDst.h, 12, th.panel, th.green, 1.6);
  txt(ctx, '④ Stage 3：乘 scaling 输出 dst', bDst.x + bDst.w / 2, bDst.y + 22, th.greenText, 11.4, 'center', '800');
  txt(ctx, `32 个 ${m.fmtName} = ${m.dstBytesPerGrp} Bytes`, bDst.x + bDst.w / 2, bDst.y + 42, th.muted, 10, 'center', '700', true);

  // Quantized target box gauge
  const gX = bDst.x + 18, gY = bDst.y + 62, gW = bDst.w - 36, gH = 146;
  rrect(ctx, gX, gY, gW, gH, 9, th.panel2, th.green, 1.3);
  txt(ctx, `${m.fmtName} 动态范围盒子`, gX + gW / 2, gY + 19, th.ink, 10.6, 'center', '800');
  txt(ctx, `上限 ±${m.boxMax}  (2^${m.emax} = ${Math.pow(2, m.emax)})`, gX + gW / 2, gY + 37, th.muted, 9.5, 'center', '600', true);
  const ceilY = gY + 56;
  ctx.save();
  ctx.setLineDash([4, 3]);
  ctx.strokeStyle = th.green;
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(gX + 10, ceilY); ctx.lineTo(gX + gW - 10, ceilY); ctx.stroke();
  ctx.restore();
  txt(ctx, `上限 ${m.boxMax}`, gX + gW - 12, ceilY - 8, th.green, 8.6, 'right', '700', true);

  const qBaseY = gY + gH - 14, qMaxH = qBaseY - ceilY - 6;
  const fillRatio = Math.min(1, m.peakScaled / m.boxMax);
  for (let i = 0; i < 12; i++) {
    const h = Math.max(8, ratios[i] * fillRatio * qMaxH);
    const x = gX + 14 + i * 13.5;
    const isPeak = i === 5;
    rrect(ctx, x, qBaseY - h, 10, h, 2.5, isPeak ? th.green : th.greenFill, th.green, isPeak ? 1.5 : 1.0);
  }

  rrect(ctx, bDst.x + 16, bDst.y + 220, bDst.w - 32, 80, 8, th.greenFill, th.green, 1.2);
  txt(ctx, '峰值缩放验证：', bDst.x + bDst.w / 2, bDst.y + 238, th.greenText, 10.4, 'center', '800');
  txt(ctx, `${m2Max} × ${m.scalingStr} = ${m.peakStr}`, bDst.x + bDst.w / 2, bDst.y + 260, th.ink, 11.2, 'center', '800', true);
  txt(ctx, `${m.peakStr} ≤ ${m.boxMax}，零溢出 ✅`, bDst.x + bDst.w / 2, bDst.y + 282, th.green, 10, 'center', '800');
  txt(ctx, `体积压缩：64B → ${m.dstBytesPerGrp}B (${m.isFp8 ? '2×' : '4×'})`, bDst.x + bDst.w / 2, bDst.y + 315, th.muted, 9.6, 'center', '700', true);

  // Connecting arrows & animated packets
  drawArrow(ctx, bSrc.x + bSrc.w + 2, bMax.y + bMax.h / 2, bMax.x - 4, bMax.y + bMax.h / 2, th.violet, 2.3);
  drawArrow(ctx, bMax.x + 92, bMax.y + bMax.h + 2, bExp.x + 92, bExp.y - 4, th.green, 2.2);
  drawArrow(ctx, bMax.x + bMax.w - 92, bMax.y + bMax.h + 2, bSca.x + bSca.w / 2, bSca.y - 4, th.amber, 2.2);
  drawArrow(ctx, bSca.x + bSca.w + 2, bSca.y + 94, bDst.x - 4, bSca.y + 94, th.amber, 2.4);

  // Clean bottom orthogonal bypass rail (src -> Stage 3 multiply without crossing any box text!)
  const railY = 396;
  ctx.save();
  ctx.strokeStyle = th.blue;
  ctx.lineWidth = 1.8;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(bSrc.x + bSrc.w / 2, bSrc.y + bSrc.h + 1);
  ctx.lineTo(bSrc.x + bSrc.w / 2, railY);
  ctx.lineTo(bDst.x + bDst.w / 2, railY);
  ctx.lineTo(bDst.x + bDst.w / 2, bDst.y + bDst.h + 6);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = th.blue;
  const ax = bDst.x + bDst.w / 2, ay = bDst.y + bDst.h + 1;
  ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax - 5, ay + 8); ctx.lineTo(ax + 5, ay + 8); ctx.closePath(); ctx.fill();
  ctx.restore();
  mxPill(ctx, 455, railY, '原始 32 个 bf16 直通 Stage 3 逐元素乘 scaling', th.blue, th.blueFill, 290, 20);

  if (u < 0.34) {
    drawPacket(ctx, { x: bSrc.x + bSrc.w, y: bMax.y + bMax.h / 2 }, { x: (bSrc.x + bSrc.w + bMax.x) / 2, y: bMax.y + 40 }, { x: bMax.x, y: bMax.y + bMax.h / 2 }, u / 0.34, th.violet, '');
  } else if (u < 0.68) {
    const lu = (u - 0.34) / 0.34;
    drawPacket(ctx, { x: bMax.x + 92, y: bMax.y + bMax.h }, { x: bMax.x + 92, y: (bMax.y + bMax.h + bExp.y) / 2 }, { x: bExp.x + 92, y: bExp.y }, lu, th.green, '');
    drawPacket(ctx, { x: bMax.x + bMax.w - 92, y: bMax.y + bMax.h }, { x: bMax.x + bMax.w - 92, y: (bMax.y + bMax.h + bSca.y) / 2 }, { x: bSca.x + bSca.w / 2, y: bSca.y }, lu, th.amber, '');
  } else {
    const lu = (u - 0.68) / 0.32;
    drawPacket(ctx, { x: bSca.x + bSca.w, y: bSca.y + 94 }, { x: (bSca.x + bSca.w + bDst.x) / 2, y: bSca.y + 84 }, { x: bDst.x, y: bSca.y + 94 }, lu, th.amber, '');
  }

  drawStageNote(ctx, '记住对应关系：scaling 的 1 格 (2B) 存的是“1 个共用倒数乘数”，它服务于原始输入 src 的一整组 32 个数 (64B)', th.muted);
}

// =========================================================================
// SIM M3: PER-CELL 2B SCALING TAPE (0..31) & 8-GROUP (16B) HARDWARE READ WINDOW
// =========================================================================
const M3_CASES = [
  { name: '输入 9×32（共 9 组）', M: 9, N: 32, G: 9, readG: 16, iters: 2 },
  { name: '输入 16×32（共 16 组）', M: 16, N: 32, G: 16, readG: 16, iters: 2 },
  { name: '输入 16×64（共 32 组）', M: 16, N: 64, G: 32, readG: 32, iters: 4 }
];
let m3Idx = 0;

function syncM3Info() {
  const c = M3_CASES[m3Idx];
  const info = document.getElementById('m3Info');
  if (!info || !c) return;
  const tail = c.readG - c.G;
  const allocB = Math.ceil(c.G / 128) * 256;
  info.innerHTML =
    `<strong>${c.name}：</strong>Stage 2 绿色谓词写落前 <code>${c.G}</code> 格（<code>${c.G * 2} B</code>）；` +
    `Stage 3 FP8 蓝框以 <strong>8 格 = 16 B</strong> 读 <code>${c.iters}</code> 次覆盖 <code>${c.readG * 2} B</code>` +
    (tail > 0 ? `（含 <code>${tail}</code> 格尾凑整）` : `（刚好整除）`) +
    `；实际 UB 分配须满足 PTOAS 1-VL 下限 <code>alignTo(${c.G}, 128) × 2B = ${allocB} B</code>。`;
}

function drawM3(ctx, t) {
  const th = T();
  drawGridBg(ctx, M3_W, M3_H);
  const c = M3_CASES[m3Idx];

  txt(ctx, `SIM M3 · ${c.name} — scaling 一维连续 UB 内存（1 格 = 1 组 = 1 个 bf16 = 固定 2 字节，逐格无省略）`, 22, 23, th.blueText, 11.6, 'left', '800', true);

  // Outer panel
  const px = 20, py = 44, pw = M3_W - 40, ph = 354;
  rrect(ctx, px, py, pw, ph, 12, th.panel, th.panelBorder, 1.3);

  // Timing phases
  const writeDur = 2.4;
  const readStepDur = 1.35;
  const totalDur = writeDur + c.iters * readStepDur + 0.7;
  const localT = t % totalDur;
  const inWrite = localT < writeDur;
  const writtenCount = inWrite ? Math.min(c.G, Math.floor((localT / writeDur) * c.G) + 1) : c.G;
  const readIter = !inWrite ? Math.min(c.iters - 1, Math.floor((localT - writeDur) / readStepDur)) : -1;

  // Dedicated live phase pill row (y = 58..82) + clarification note on right
  const statusTxt = inWrite
    ? `Stage 2 写阶段：绿色逐格写前 ${c.G} 格（格 0~${c.G - 1}），每格 2B → 共 ${c.G * 2}B`
    : `Stage 3 第 ${readIter + 1}/${c.iters} 次读：蓝框一次框走 8 格（格 ${readIter * 8}~${readIter * 8 + 7}）= 8 × 2B = 16B`;
  const pillCol = inWrite ? th.green : th.blue;
  const pillFill = inWrite ? th.greenFill : th.blueFill;
  rrect(ctx, px + 16, py + 14, 526, 26, 13, pillFill, pillCol, 1.3);
  txt(ctx, statusTxt, px + 28, py + 27.5, pillCol, 10.8, 'left', '800', true);
  txt(ctx, '纯 1D 直线内存：格 15 后紧挨格 16', px + pw - 16, py + 27.5, th.muted, 10, 'right', '600');

  // 32 individual cells (2 rows of 16 cells, ZERO downsampling!)
  const cols = 16, cw = 49, ch = 50, gx = 4, gy = 18;
  const gridW = cols * cw + (cols - 1) * gx; // 16*49 + 15*4 = 784 + 60 = 844 (fits cleanly inside pw=880!)
  const ox = px + (pw - gridW) / 2;
  const oy = py + 58;

  for (let i = 0; i < 32; i++) {
    const r = Math.floor(i / cols);
    const col = i % cols;
    const x = ox + col * (cw + gx);
    const y = oy + r * (ch + gy);

    const isValid = i < c.G;
    const isTail = i >= c.G && i < c.readG;
    const isWritten = i < writtenCount;
    const inWin = readIter >= 0 && i >= readIter * 8 && i < (readIter + 1) * 8;

    let fill = th.panel2, stroke = th.panelBorder, tc = th.muted, sub = '闲', subCol = th.muted, lw = 1.0;
    if (isValid) {
      fill = isWritten ? th.greenFill : th.panel2;
      stroke = isWritten ? th.green : th.panelBorder;
      tc = isWritten ? th.greenText : th.ink2;
      sub = '2B';
      subCol = isWritten ? th.green : th.muted;
      lw = inWin ? 2.0 : (isWritten ? 1.4 : 1.0);
    } else if (isTail) {
      fill = th.amberFill;
      stroke = th.amber;
      tc = th.amberText;
      sub = '尾';
      subCol = th.amber;
      lw = inWin ? 2.0 : 1.3;
    }

    rrect(ctx, x, y, cw, ch, 6, fill, stroke, lw);
    txt(ctx, String(i), x + cw / 2, y + 17, tc, 12, 'center', '800', true);
    txt(ctx, sub, x + cw / 2, y + 36, subCol, 9.5, 'center', '700');
  }

  // Wrap-around connector hint from cell 15 -> cell 16
  txt(ctx, '格 0~15（偏移 0..31 B）', ox, oy - 8, th.muted, 9.2, 'left', '600', true);
  txt(ctx, '格 16~31（偏移 32..63 B，紧接格 15）', ox, oy + ch + gy - 8, th.muted, 9.2, 'left', '600', true);

  // Sliding Blue 8-Group (16B) Hardware Reader Frame!
  if (readIter >= 0) {
    const startI = readIter * 8;
    const r = Math.floor(startI / cols);
    const col = startI % cols;
    const fx = ox + col * (cw + gx) - 3;
    const fy = oy + r * (ch + gy) - 4;
    const fw = 8 * cw + 7 * gx + 6;
    const fh = ch + 8;
    ctx.save();
    rrect(ctx, fx, fy, fw, fh, 8, isDark ? 'rgba(96,165,250,0.16)' : 'rgba(37,99,235,0.12)', th.blue, 2.8);
    // Small floating tag on top-right of the blue window
    rrect(ctx, fx + fw - 122, fy - 11, 118, 18, 9, th.blue, null, 0);
    txt(ctx, '读窗：8格 = 16B', fx + fw - 63, fy - 1.5, '#ffffff', 9.2, 'center', '800', true);
    ctx.restore();
  }

  // Bottom arithmetic summary box (y = py + 196 .. py + 340)
  const ay = py + 198, ah = 140;
  rrect(ctx, px + 18, ay, pw - 36, ah, 10, th.panel2, th.panelBorder, 1.1);
  const writeB = c.G * 2;
  const readB = c.readG * 2;
  const tailG = c.readG - c.G;

  const allocB = Math.ceil(c.G / 128) * 256;
  txt(ctx, `① Stage 2 写（谓词掩码 vsts）：${c.G} 个有效组 × 2B/格 = 精确写入前 ${c.G} 格（${writeB} B），不越界踩写`, px + 34, ay + 24, th.greenText, 10.8, 'left', '800', true);
  txt(ctx, `② Stage 3 读（FP8 E2B_B16）：每次读 8 格 (16B)，共读 ${c.iters} 次 → 覆盖 ${c.readG} 格 = ${readB} B` + (tailG > 0 ? `（含 ${tailG} 格尾凑整）` : '（刚好整除）'), px + 34, ay + 54, th.blueText, 10.8, 'left', '800', true);
  txt(ctx, '③ 原理：A5 向量量化每拍处理 256 个 bf16，256 ÷ 32 = 8 组 → 读 8 × 2B = 16B（FP4 尾组走逐组 tail）', px + 34, ay + 84, th.ink2, 10.2, 'left', '700');
  txt(ctx, `④ PTOAS Verifier / 1-VL 分配下限：alignTo(G, 128) × 2B = ${allocB} B（因 Stage 2 无掩码 vlds NORM 读满 256B）`, px + 34, ay + 114, th.violetText, 10.6, 'left', '800', true);

  drawStageNote(ctx, '层级关系：蓝色读窗 (16B) = 8 格 | 1 格 (2B) = 1 个 bf16 最小单位 | 它负责缩放 src 里的 32 个 bf16 (64B)', th.muted);
}

// =========================================================================
// PAGE BOOTSTRAP + STANDARD PTO IR / C++ CODE BLOCKS + CMD+K CHROME
// =========================================================================
document.addEventListener('DOMContentLoaded', () => {
  // --- Init SIM M1 ---
  if (initCanvas('cM1', M1_W, M1_H, drawM1)) {
    visObs.observe(document.getElementById('cM1'));
    bindSimControls('cM1', {
      pauseId: 'pauseM1', speedGroup: true, modeAttr: 'data-m1-mode',
      onMode: val => {
        m1Mode = val;
        const el = document.getElementById('m1Info');
        if (el) el.innerHTML = M1_INFOS[val] || '';
      }
    });
  }

  // --- Init SIM M2 ---
  if (initCanvas('cM2', M2_W, M2_H, drawM2)) {
    visObs.observe(document.getElementById('cM2'));
    bindSimControls('cM2', { pauseId: 'pauseM2' });
    document.querySelectorAll('[data-m2-fmt]').forEach(btn => {
      btn.addEventListener('click', () => {
        m2Fmt = btn.getAttribute('data-m2-fmt');
        document.querySelectorAll('[data-m2-fmt]').forEach(b => b.classList.toggle('active', b === btn));
        syncM2Readout();
        redrawAllCanvases();
      });
    });
    document.querySelectorAll('[data-m2-max]').forEach(btn => {
      btn.addEventListener('click', () => {
        m2Max = parseFloat(btn.getAttribute('data-m2-max')) || 1024;
        document.querySelectorAll('[data-m2-max]').forEach(b => b.classList.toggle('active', b === btn));
        syncM2Readout();
        redrawAllCanvases();
      });
    });
    syncM2Readout();
  }

  // --- Init SIM M3 ---
  const cM3Entry = initCanvas('cM3', M3_W, M3_H, drawM3);
  if (cM3Entry) {
    visObs.observe(cM3Entry.el);
    bindSimControls('cM3', {
      pauseId: 'pauseM3', speedGroup: true, modeAttr: 'data-m3-case',
      onMode: val => {
        m3Idx = parseInt(val, 10) || 0;
        syncM3Info();
      }
    });
    document.getElementById('m3ReplayBtn')?.addEventListener('click', () => {
      cM3Entry.t = 0;
      cM3Entry.paused = false;
      const pb = document.getElementById('pauseM3');
      if (pb) { pb.textContent = '⏸ 暂停'; pb.classList.remove('active'); }
      redrawAllCanvases();
    });
    syncM3Info();
  }

  // --- Chrome, Code Blocks & Cmd+K ---
  initPageChrome({
    chapters: [
      { type: 'ch', title: '01 · 32 元素分组与 axis1 / axis0', sub: 'Group-of-32 规则、连续 UB 寻址与物理空列跨行 (SIM M1)', href: '#sec-group' },
      { type: 'ch', title: '02 · 4 张缓冲与 scaling 倒数计算', sub: 'max → E8M0 (+127) → scaling (2^-exp) → FP8/FP4 实时计算 (SIM M2)', href: '#sec-scale' },
      { type: 'ch', title: '03 · 逐格 2B 与 8 组（16B）读窗', sub: '格 0..31 逐格读写与 9×32 / 16×32 / 16×64 对齐机制 (SIM M3)', href: '#sec-window' },
      { type: 'ch', title: '04 · PTO IR、容量速算与自查清单', sub: 'tquant.mx + tmatmul.mx 标准写法与 UB 内存池复用要点', href: '#sec-ir' }
    ],
    crossPages: [
      { type: 'page', title: '昇腾 · 分形布局（NZ / ZZ）与步长精解（A3 / A5）', sub: '5D [E,N1,M1,16,C0] 折叠动图 · NZ vs ZZ · C0 / Channel Split · 多核切分 stride[1]', href: '../../fractal-nz/', pillCls: 'pill-ub', pillText: 'A3 / A5 共有' },
      { type: 'page', title: '昇腾 · 多卡通信与卸载引擎精解（A3 / A5）', sub: 'AIV / SDMA / URMA / RDMA / CCU · SMMU 寻址 · A5 灵衢与片上 MS 融合', href: '../../comm/', pillCls: 'pill-ascend', pillText: 'A3 / A5 共有' },
      { type: 'page', title: '返回：Ascend EmitC 完整指南（A3 / A5）', sub: 'A2/A3/A5 架构动图 · PlanMemory · InsertSync · 118 Ops', href: '../../', pillCls: 'pill-ascend', pillText: '昇腾 A3/A5' },
      { type: 'page', title: '昇腾 · Ascend VPTO（待更新）', sub: 'VPTO 章节内容整理与修订中', href: '../../../vpto/', pillCls: 'pill-vpto', pillText: '待更新' },
      { type: 'page', title: '返回：总览页', sub: '昇腾 (A3/A5) · WSE (Linx/pyCircuit) · Agentic Chip Design', href: '../../../', pillCls: 'pill-slate', pillText: '总览' },
      { type: 'page', external: true, title: 'WSE · Linx Backend 🔒', sub: '独立私有托管站 · GitHub OAuth 权限校验', href: LINX_PRIVATE_SITE_URL, pillCls: 'pill-linx', pillText: 'WSE 私有站' },
      { type: 'page', external: true, title: 'WSE · pyCircuit 🔒', sub: '独立私有托管站 · GitHub OAuth 权限校验（与 Linx 同门禁）', href: PYCIRCUIT_PRIVATE_SITE_URL, pillCls: 'pill-pycircuit', pillText: 'WSE 私有站' },
      { type: 'page', title: 'Agentic Chip Design（暂时入口）', sub: 'AI Agent 驱动芯片设计专题 · 内容待补充', href: '../../../agentic-chip-design/', pillCls: 'pill-agentic', pillText: 'Agentic' },
      { type: 'page', title: '术语大全（58 条核心词条）', sub: '硬件存储 · 计算微架构 · 同步流水线 · 编译器 IR · 微缩放量化', href: '../../../glossary/', pillCls: 'pill-green', pillText: '术语大全' },
      { type: 'page', title: '其他文档与资料索引', sub: 'PTOAS 186 篇原生文档在线阅读库', href: '../../../docs/', pillCls: 'pill-slate', pillText: '其他文档' }
    ],
    codeBlocks: {
      codeMxIr: {
        lang: 'pto',
        text: `// 1. 声明 UB 缓冲区：输入 16x64 bf16 (axis1 共 16×2 = 32 组)
//    注意：tquant.mx 的 MXFP8 dst 与 exp 均为 ui8，B16 axis1 须用扁平 1xG exp，
//    scaling 须满足 1-VL (256B = 128 bf16) 最小分配下限（v_col=32 标记有效组数）
%src     = pto.alloc_tile : !pto.tile_buf<vec, 16x64xbf16>
%dst     = pto.alloc_tile : !pto.tile_buf<vec, 16x64xui8>
%exp     = pto.alloc_tile : !pto.tile_buf<vec, 1x32xui8>
%max     = pto.alloc_tile : !pto.tile_buf<vec, 1x32xbf16>
%scaling = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=bf16, rows=1, cols=128, v_row=1, v_col=32, blayout=row_major, slayout=none_box, fractal=512, pad=0>

// 2. A5 微缩放分组量化：每 32 列共享 1 个 E8M0 指数（注意属性名为 mx_group_axis）
pto.tquant.mx ins(%src : !pto.tile_buf<vec, 16x64xbf16>)
              outs(%dst, %exp, %max, %scaling : !pto.tile_buf<vec, 16x64xui8>, !pto.tile_buf<vec, 1x32xui8>, !pto.tile_buf<vec, 1x32xbf16>, !pto.tile_buf<loc=vec, dtype=bf16, rows=1, cols=128, v_row=1, v_col=32, blayout=row_major, slayout=none_box, fractal=512, pad=0>)
              {quant_type = #pto<quant_type MXFP8>, grpAxis = #pto<mx_group_axis axis1>}

// 3. 经 tmov / !pto.f8E8M0 缩放视图送入 Cube（loc=scaling, fractal=32 -> ScaleLeft/Right）
pto.tmatmul.mx ins(%l0a, %sa, %l0b, %sb : !pto.tile_buf<left, 64x128xf8E4M3FN>, !pto.tile_buf<scaling, 64x4x!pto.f8E8M0, blayout=row_major, slayout=row_major, fractal=32>, !pto.tile_buf<right, 128x64xf8E4M3FN>, !pto.tile_buf<scaling, 4x64x!pto.f8E8M0, blayout=col_major, slayout=col_major, fractal=32>)
               outs(%l0c : !pto.tile_buf<acc, 64x64xf32>)`
      },
      codeMxCpp: {
        lang: 'cpp',
        text: `// 对应 Ascend A5 pto-isa 调用（grp_axis = 1 表示沿列横切，每 32 列 1 组）
// 内部三阶段自动流水：
//   Stage 1: AbsReduceMax  -> 32 元素归约求 max (每组 2B)
//   Stage 2: ExtractE8M0   -> 无掩码 vlds(NORM, 256B) 读 max；
//                             谓词 vsts 写 exp (1B) 与 scaling (2B, 2^-shared_exp)
//   Stage 3: Scale & Cast  -> FP8 按 E2B_B16 每次读 8 组 scaling (16B) 缩放 256 个 bf16
TQUANT<1, pto::MxQuantAlg::OcpMxFp8E4M3>(dst, src, &exp, &max, &scaling);

// UB 工作区容量三层口径（B16 OCP，axis1）：
//   G             = M * (N / 32)             // 有效分组总数
//   write_bytes   = G * 2                    // Stage 2 谓词写精确字节数
//   read_window   = ((G + 7) / 8) * 16       // Stage 3 FP8 8-组 (16B) 滑窗覆盖字节
//   alloc_floor   = ((G + 127) / 128) * 256  // PTOAS Verifier / 1-VL (256B) 分配下限
//   (注：f32 触发 Unroll2 时需 2-VL = 512B 下限)

// Cube 硬件原生块缩放乘加（零 UB 反量化开销）
TMATMUL_MX(l0c, l0a, sa, l0b, sb);`
      }
    }
  });
});
