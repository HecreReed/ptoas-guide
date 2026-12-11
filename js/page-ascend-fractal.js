// Ascend Fractal Layout (NZ / ZZ), C0 / Channel Split & Multi-Core Partition Stride Controller
// 4 High-DPI Interactive Sims (SIM F1..F4) + Standard IR / Register Reference + Cmd+K Chrome
'use strict';

const F1_W = 920, F1_H = 456;
const F2_W = 920, F2_H = 448;
const F3_W = 920, F3_H = 412;
const F4_W = 920, F4_H = 538;

// Shared local drawing helpers (building on core.js primitives)
function fnzStrokeCurve(ctx, p0, p1, p2, color, lw = 2.4, dashed = false, progress = 1) {
  const tMax = Math.max(0, Math.min(1, progress));
  if (tMax <= 0.01) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  if (dashed) ctx.setLineDash([6, 4]);
  ctx.beginPath();
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const u = (i / steps) * tMax;
    const pt = quadPt(p0, p1, p2, u);
    if (i === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // Arrowhead at tMax
  const tip = quadPt(p0, p1, p2, tMax);
  const prev = quadPt(p0, p1, p2, Math.max(0, tMax - 0.05));
  const ang = Math.atan2(tip.y - prev.y, tip.x - prev.x);
  const hl = 7.5;
  ctx.beginPath();
  ctx.moveTo(tip.x, tip.y);
  ctx.lineTo(tip.x - hl * Math.cos(ang - 0.44), tip.y - hl * Math.sin(ang - 0.44));
  ctx.lineTo(tip.x - hl * Math.cos(ang + 0.44), tip.y - hl * Math.sin(ang + 0.44));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function fnzPillBadge(ctx, cx, cy, text, color, fill, minW = 80, h = 22) {
  const estW = Math.max(minW, text.length * 8.2 + 20);
  rrect(ctx, cx - estW / 2, cy - h / 2, estW, h, h / 2, fill, color, 1.4);
  txt(ctx, text, cx, cy + 0.5, color, 10.6, 'center', '700', true);
}

// =========================================================================
// SIM F1: 2D MATRIX (64x32) -> 5D NZ [1, 2, 4, 16, 16] FOLDING + BRICK PROBE
// =========================================================================
let f1Step = 0;
let f1Auto = true;
let f1HoverBrick = -1;
let f1PinnedBrick = -1;
let f1LastAutoIdx = -1;

const F1_STEP_DURATION = 4.6;

const F1_STEP_INFOS = [
  '<strong>① 原 2D 矩阵（64 行 × 32 列，f32，C0=16）：</strong>总行数 <code>M = d2 × d3 = 4 × 16 = 64</code>，总列数 <code>N = d1 × d4 = 2 × 16 = 32</code>。在 GM 显存里，先竖着连续存完第 0 列块的 4 块砖 <code>#0 → #1 → #2 → #3</code>（偏移 <code>0..1023</code>），再存第 1 列块的 <code>#4 → #5 → #6 → #7</code>（偏移 <code>1024..2047</code>）。',
  '<strong>② 最小单元 <code>d3 × d4</code>（16 行 × 16 列砖块）：</strong>最后两维 <code>[16, 16]</code> 就是一块 256 元素小砖。砖块内部按行连续存放（内 Z 顺序）：横向同行 <code>d4 + 1</code> 偏移 <code>+1</code>（<code>stride[4]=1</code>），换行 <code>d3 + 1</code> 偏移 <code>+16</code>（<code>stride[3]=16</code>）。',
  '<strong>③ 纵向竖叠 <code>d2 = 4</code>（行块数 M1）：</strong>每竖列由 4 块砖自上而下叠成（<code>4 × 16 = 64</code> 行）。由于内存里 <code>#0, #1, #2, #3</code> 紧挨排列，行块下标 <code>d2 + 1</code> 跳过正好一块砖：<code>stride[2] = 16 × 16 = 256</code>。',
  '<strong>④ 横向换列 <code>d1 = 2</code>（列块数 N1）：</strong>第 0 列块的 4 块砖 <code>#0..#3</code> 占满 <code>0..1023</code>，所以从 <code>#0</code> 横向跳到右边第 1 列开头 <code>#4</code>，必须在内存里跨过一整列 4 块砖：<strong><code>stride[1] = 4 × 256 = 1024</code></strong>！',
  '<strong>⑤ 按行切分（<code>d2: 4 → 2</code>）与 <code>stride[1]</code> 保持不变：</strong>只切出上半 2 行块（<code>#0,#1</code> 与 <code>#4,#5</code>）时，子分区 <code>d2</code> 变成 <code>2</code>，但 <code>#2, #3</code> <strong>依然夹在显存中间</strong>！因此真实的列块跨度 <code>stride[1]</code> 仍是 <strong><code>1024</code></strong>，不能按子块重算成 <code>2 × 256 = 512</code>。'
];

// Geometry for F1 hit-testing & rendering
function getF1Rects() {
  const b2d = [];
  const b1d = [];
  // Left 2D grid: 4 rows x 2 cols
  const ox2 = 72, oy2 = 122, bw2 = 122, bh2 = 52, gx2 = 12, gy2 = 9;
  for (let i = 0; i < 8; i++) {
    const c = Math.floor(i / 4); // d1: 0 or 1
    const r = i % 4;             // d2: 0..3
    b2d.push({
      idx: i, d1: c, d2: r, offset: i * 256,
      x: ox2 + c * (bw2 + gx2), y: oy2 + r * (bh2 + gy2), w: bw2, h: bh2
    });
  }
  // Right 1D strip: 8 bricks horizontally
  const ox1 = 381, oy1 = 234, bw1 = 58, bh1 = 68, gx1 = 6;
  for (let i = 0; i < 8; i++) {
    const c = Math.floor(i / 4);
    const r = i % 4;
    b1d.push({
      idx: i, d1: c, d2: r, offset: i * 256,
      x: ox1 + i * (bw1 + gx1), y: oy1, w: bw1, h: bh1
    });
  }
  return { b2d, b1d };
}

const F1_RECTS = getF1Rects();

function syncF1Ui(step) {
  document.querySelectorAll('[data-f1-step]').forEach(b => {
    b.classList.toggle('active', parseInt(b.getAttribute('data-f1-step'), 10) === step);
  });
  const activeChipsMap = [
    [0, 1, 2, 3, 4],
    [3, 4],
    [2],
    [1],
    [1, 2]
  ];
  const act = activeChipsMap[step] || [];
  document.querySelectorAll('[data-f1-chip]').forEach(el => {
    const ci = parseInt(el.getAttribute('data-f1-chip'), 10);
    el.classList.toggle('is-active', step !== 4 && act.includes(ci));
    el.classList.toggle('is-warn', step === 4 && (ci === 1 || ci === 2));
  });
  const c2 = document.getElementById('f1Chip2Val');
  if (c2) c2.textContent = step === 4 ? 'd2 = 2 (切半)' : 'd2 = 4';
  const info = document.getElementById('f1Info');
  if (info) info.innerHTML = F1_STEP_INFOS[step] || '';
}

function updateF1ProbeLabel() {
  const lbl = document.getElementById('f1ProbeLbl');
  if (!lbl) return;
  const target = f1HoverBrick >= 0 ? f1HoverBrick : f1PinnedBrick;
  if (target < 0) {
    lbl.textContent = '提示：悬停或点击画布任意砖块 #0~#7 查看精确坐标与字节偏移';
    return;
  }
  const b = F1_RECTS.b1d[target];
  const elems = b.offset;
  const bytes = elems * 4;
  lbl.textContent = `砖 #${target} → (d0=0, d1=${b.d1}, d2=${b.d2}) · 基址 = ${b.d1}×1024 + ${b.d2}×256 = ${elems} 元素 (${bytes} B)`;
}

function drawF1(ctx, t) {
  const th = T();
  drawGridBg(ctx, F1_W, F1_H);

  // Auto-advance step smoothly if enabled
  if (f1Auto) {
    const autoStep = Math.floor(t / F1_STEP_DURATION) % 5;
    if (autoStep !== f1LastAutoIdx) {
      f1LastAutoIdx = autoStep;
      f1Step = autoStep;
      syncF1Ui(f1Step);
    }
  }
  const step = f1Step;
  const localU = (t % F1_STEP_DURATION) / F1_STEP_DURATION;
  const probe = f1HoverBrick >= 0 ? f1HoverBrick : f1PinnedBrick;

  // Header
  txt(ctx, 'SIM F1 · 2D 矩阵 (64×32 f32, C0=16) → 5D NZ [1, 2, 4, 16, 16] 折叠映射', 22, 24, th.blueText, 12.2, 'left', '800', true);
  txt(ctx, probe >= 0 ? `已锁定砖块 #${probe}（点击空白取消）` : '悬停/点击任意砖块 #0~#7 联动查地址', F1_W - 22, 24, th.muted, 10.8, 'right', '600');

  // Left & Right panel shells
  rrect(ctx, 18, 44, 330, 366, 12, th.panel, th.panelBorder, 1.3);
  rrect(ctx, 364, 44, 538, 366, 12, th.panel, th.panelBorder, 1.3);

  txt(ctx, '逻辑 2D 矩阵 (64×32)', 30, 63, th.ink, 11.8, 'left', '700');
  txt(ctx, 'GM 真实一维显存（按列竖着压平）', 378, 63, th.ink, 11.8, 'left', '700');
  txt(ctx, '16×16 砖 × 8', 336, 63, th.muted, 10, 'right', '600', true);
  txt(ctx, '总大小 = 2048 f32 = 8192 B', 888, 63, th.muted, 10, 'right', '600', true);

  // Left column & row headers
  txt(ctx, 'd1=0 (列 0..15)', 133, 84, th.blue, 10.2, 'center', '700', true);
  txt(ctx, 'd1=1 (列 16..31)', 267, 84, th.green, 10.2, 'center', '700', true);
  for (let r = 0; r < 4; r++) {
    const cy = 122 + r * 61 + 26;
    txt(ctx, `d2=${r}`, 44, cy - 6, th.muted, 9.6, 'center', '700', true);
    txt(ctx, `${r * 16}..${r * 16 + 15}`, 44, cy + 8, th.muted, 8.2, 'center', '500', true);
  }

  // Decide per-brick visual state
  const getBrickStyle = i => {
    if (probe >= 0) {
      if (i === probe) return { fill: th.violetFill, stroke: th.violet, text: th.violetText, lw: 2.4, alpha: 1 };
      return { fill: th.panel2, stroke: th.panelBorder, text: th.muted, lw: 1.0, alpha: 0.42 };
    }
    if (step === 0) {
      const col0 = i < 4;
      const activeIdx = Math.floor(localU * 8);
      const isHead = i === activeIdx;
      return {
        fill: col0 ? th.blueFill : th.greenFill,
        stroke: isHead ? th.amber : (col0 ? th.blue : th.green),
        text: col0 ? th.blueText : th.greenText,
        lw: isHead ? 2.4 : 1.4,
        alpha: 1
      };
    }
    if (step === 1) {
      if (i === 0) return { fill: th.blueFill, stroke: th.blue, text: th.blueText, lw: 2.2, alpha: 1 };
      return { fill: th.panel2, stroke: th.panelBorder, text: th.muted, lw: 1.0, alpha: 0.38 };
    }
    if (step === 2) {
      if (i < 4) {
        const activeRow = Math.floor(localU * 4);
        return {
          fill: th.blueFill, stroke: i === activeRow ? th.amber : th.blue,
          text: th.blueText, lw: i === activeRow ? 2.4 : 1.5, alpha: 1
        };
      }
      return { fill: th.panel2, stroke: th.panelBorder, text: th.muted, lw: 1.0, alpha: 0.35 };
    }
    if (step === 3) {
      if (i === 0) return { fill: th.blueFill, stroke: th.blue, text: th.blueText, lw: 2.2, alpha: 1 };
      if (i === 4) return { fill: th.greenFill, stroke: th.green, text: th.greenText, lw: 2.2, alpha: 1 };
      if (i < 4) return { fill: th.blueFill, stroke: th.panelBorder, text: th.muted, lw: 1.1, alpha: 0.52 };
      return { fill: th.panel2, stroke: th.panelBorder, text: th.muted, lw: 1.0, alpha: 0.35 };
    }
    // Step 4: row slicing stride[1] retention
    if (i === 0 || i === 1) return { fill: th.greenFill, stroke: th.green, text: th.greenText, lw: 1.8, alpha: 1 };
    if (i === 2 || i === 3) return { fill: th.roseFill, stroke: th.rose, text: th.roseText, lw: 2.0, alpha: 1 };
    if (i === 4 || i === 5) return { fill: th.greenFill, stroke: th.green, text: th.greenText, lw: 1.8, alpha: 1 };
    return { fill: th.panel2, stroke: th.panelBorder, text: th.muted, lw: 1.0, alpha: 0.38 };
  };

  // Draw 2D Bricks
  F1_RECTS.b2d.forEach(b => {
    const st = getBrickStyle(b.idx);
    ctx.save();
    ctx.globalAlpha = st.alpha;
    rrect(ctx, b.x, b.y, b.w, b.h, 8, st.fill, st.stroke, st.lw);
    if (step === 1 && b.idx === 0 && probe < 0) {
      // Draw mini inner-Z scanlines inside #0
      txt(ctx, '#0 · 16×16 (内Z)', b.x + b.w / 2, b.y + 11, st.text, 9.8, 'center', '800', true);
      const cellW = 10.8, cellH = 6.5, sx = b.x + 14, sy = b.y + 20;
      const scanIdx = Math.floor(localU * 32) % 32;
      for (let rr = 0; rr < 4; rr++) {
        for (let cc = 0; cc < 8; cc++) {
          const lin = rr * 8 + cc;
          const cx = sx + cc * (cellW + 1.5), cy = sy + rr * (cellH + 1.4);
          const lit = lin <= scanIdx;
          const head = lin === scanIdx;
          rrect(ctx, cx, cy, cellW, cellH, 1.5, head ? th.amber : (lit ? th.blue : th.panel), null, 0);
        }
      }
    } else {
      txt(ctx, `#${b.idx}`, b.x + b.w / 2, b.y + 18, st.text, 12.6, 'center', '800', true);
      const subTag = (step === 4 && probe < 0)
        ? (b.idx <= 1 ? 'Core0 第0列' : (b.idx <= 3 ? 'Core1 夹在中间' : (b.idx <= 5 ? 'Core0 第1列' : 'Core1')))
        : `off ${b.offset} (${b.d1},${b.d2})`;
      txt(ctx, subTag, b.x + b.w / 2, b.y + 37, st.alpha < 0.6 ? th.muted : th.ink2, 9.1, 'center', '600', true);
    }
    ctx.restore();
  });

  // Dashed Core 0 cut box in Step 4
  if (step === 4 && probe < 0) {
    ctx.save();
    ctx.setLineDash([6, 4]);
    rrect(ctx, 66, 106, 268, 134, 10, null, th.blue, 2.2);
    ctx.setLineDash([]);
    rrect(ctx, 130, 97, 140, 18, 9, th.blue, null, 0);
    txt(ctx, 'Core 0 切出上半 d2=0,1', 200, 106.5, '#ffffff', 9.4, 'center', '700');
    ctx.restore();
  }

  // Vertical stacking arrows on 2D grid for Step 2
  if (step === 2 && probe < 0) {
    for (let r = 0; r < 3; r++) {
      const a = F1_RECTS.b2d[r], b = F1_RECTS.b2d[r + 1];
      drawArrow(ctx, a.x + a.w / 2, a.y + a.h - 2, b.x + b.w / 2, b.y + 2, th.blue, 2.0);
    }
  }
  // Horizontal jump arrow on 2D grid for Step 3
  if (step === 3 && probe < 0) {
    const a = F1_RECTS.b2d[0], b = F1_RECTS.b2d[4];
    drawArrow(ctx, a.x + a.w - 2, a.y + a.h / 2, b.x + 2, b.y + b.h / 2, th.green, 2.5);
  }

  // Left panel footer
  const leftFootTxt = [
    'M = d2×d3 = 4×16 = 64 行 · N = d1×d4 = 2×16 = 32 列',
    '砖块内部按行连续：s4 = 1，换行 s3 = C0 = 16',
    '每列竖着叠 4 块砖 (#0→#1→#2→#3)，相邻跳 +256',
    '横向跨越整列 4 块砖 (#0→#4)，步长 stride[1] = 1024',
    '只写上半 #0,#1 和 #4,#5，#2,#3 依然夹在显存中间'
  ][step];
  txt(ctx, leftFootTxt, 183, 392, step === 4 ? th.blueText : th.muted, 10.2, 'center', '700');

  // Draw 1D GM Bricks
  F1_RECTS.b1d.forEach(b => {
    const st = getBrickStyle(b.idx);
    ctx.save();
    ctx.globalAlpha = st.alpha;
    rrect(ctx, b.x, b.y, b.w, b.h, 8, st.fill, st.stroke, st.lw);
    txt(ctx, `#${b.idx}`, b.x + b.w / 2, b.y + 18, st.text, 12.5, 'center', '800', true);
    txt(ctx, String(b.offset), b.x + b.w / 2, b.y + 37, th.ink2, 9.6, 'center', '700', true);
    txt(ctx, `(${b.d1},${b.d2})`, b.x + b.w / 2, b.y + 54, th.muted, 8.6, 'center', '600', true);
    ctx.restore();
  });

  // Column brackets below 1D strip
  rrect(ctx, 381, 310, 250, 24, 6, th.blueFill, th.blue, 1.1);
  txt(ctx, '← 第 0 列块 (d1=0)：4 块砖 = 1024 元素 →', 506, 322, th.blueText, 9.8, 'center', '700');
  rrect(ctx, 637, 310, 250, 24, 6, th.greenFill, th.green, 1.1);
  txt(ctx, '← 第 1 列块 (d1=1)：4 块砖 = 1024 元素 →', 762, 322, th.greenText, 9.8, 'center', '700');

  // Right panel upper annotation arena (y=84..228)
  const cx1 = i => F1_RECTS.b1d[i].x + F1_RECTS.b1d[i].w / 2;
  if (probe >= 0) {
    const b2 = F1_RECTS.b2d[probe], b1 = F1_RECTS.b1d[probe];
    const p0 = { x: b2.x + b2.w, y: b2.y + b2.h / 2 };
    const p2 = { x: b1.x + b1.w / 2, y: b1.y - 4 };
    const p1 = { x: (p0.x + p2.x) / 2, y: 112 };
    fnzStrokeCurve(ctx, p0, p1, p2, th.violet, 2.5, false, 1);
    drawPacket(ctx, p0, p1, p2, (t * 0.7) % 1, th.violet, `#${probe}`);
    fnzPillBadge(ctx, 632, 132, `砖 #${probe}：d1=${b1.d1}, d2=${b1.d2} → 显存偏移 ${b1.offset} 元素 (${b1.offset * 4} B)`, th.violet, th.violetFill, 320, 26);
  } else if (step === 0) {
    const pCol0 = Math.min(1, localU * 2);
    const pCol1 = Math.max(0, (localU - 0.5) * 2);
    drawArrow(ctx, cx1(0), 192, cx1(3), 192, th.blue, 2.3);
    fnzPillBadge(ctx, (cx1(0) + cx1(3)) / 2, 160, '先存完第 0 列 (#0 → #3)', th.blue, th.blueFill, 176, 23);
    drawArrow(ctx, cx1(4), 192, cx1(7), 192, th.green, 2.3);
    fnzPillBadge(ctx, (cx1(4) + cx1(7)) / 2, 160, '再存第 1 列 (#4 → #7)', th.green, th.greenFill, 176, 23);
    if (localU < 0.5) {
      drawPacket(ctx, { x: cx1(0), y: 192 }, { x: (cx1(0) + cx1(3)) / 2, y: 184 }, { x: cx1(3), y: 192 }, pCol0, th.blue, 'Col 0');
    } else {
      drawPacket(ctx, { x: cx1(4), y: 192 }, { x: (cx1(4) + cx1(7)) / 2, y: 184 }, { x: cx1(7), y: 192 }, pCol1, th.green, 'Col 1');
    }
    txt(ctx, '一维显存按线性地址排布，NZ 即“列优先依次存完 8 块砖”', 632, 114, th.muted, 11, 'center', '600');
  } else if (step === 1) {
    rrect(ctx, 404, 98, 464, 98, 10, th.blueFill, th.blue, 1.5);
    txt(ctx, '放大一块砖 #0（偏移 0..255）：d3 = 16 行 × d4 = 16 列', 636, 122, th.blueText, 11.8, 'center', '800', true);
    txt(ctx, 'Row 0: [0, 1, 2, ..., 15]   →   Row 1: [16, 17, ..., 31]   →   Row 15: [240..255]', 636, 149, th.ink2, 10.6, 'center', '600', true);
    txt(ctx, '同行相邻 d4+1 ⇒ stride[4] = 1   |   砖内换行 d3+1 ⇒ stride[3] = C0 = 16', 636, 174, th.blue, 10.8, 'center', '700', true);
    drawArrow(ctx, 434, 196, cx1(0), 229, th.blue, 2.2);
  } else if (step === 2) {
    for (let i = 0; i < 3; i++) {
      const p0 = { x: cx1(i), y: 228 }, p2 = { x: cx1(i + 1), y: 228 };
      const p1 = { x: (p0.x + p2.x) / 2, y: 162 };
      fnzStrokeCurve(ctx, p0, p1, p2, th.blue, 2.2, false, 1);
      txt(ctx, '+256', p1.x, 180, th.blue, 10, 'center', '800', true);
    }
    const seg = Math.min(2, Math.floor(localU * 3));
    const su = (localU * 3) - seg;
    drawPacket(ctx, { x: cx1(seg), y: 228 }, { x: (cx1(seg) + cx1(seg + 1)) / 2, y: 162 }, { x: cx1(seg + 1), y: 228 }, su, th.amber, 'd2+1');
    fnzPillBadge(ctx, 560, 118, '每往下一块砖 (d2 + 1) 跳 stride[2] = 16 × 16 = 256 元素', th.blue, th.blueFill, 370, 26);
  } else if (step === 3) {
    const p0 = { x: cx1(0), y: 228 }, p2 = { x: cx1(4), y: 228 };
    const p1 = { x: (p0.x + p2.x) / 2, y: 102 };
    fnzStrokeCurve(ctx, p0, p1, p2, th.green, 2.8, false, 1);
    drawPacket(ctx, p0, p1, p2, localU, th.green, '+1024');
    fnzPillBadge(ctx, (cx1(0) + cx1(4)) / 2, 112, '换到下一竖列 (d1 + 1)：必须跨过 4 块砖 ⇒ stride[1] = 1024', th.green, th.greenFill, 376, 26);
  } else {
    // Step 4: compare true parent stride +1024 vs wrong compact stride +512
    const p0 = { x: cx1(0), y: 228 };
    const pBad = { x: cx1(2), y: 228 }, cBad = { x: (cx1(0) + cx1(2)) / 2, y: 158 };
    const pGood = { x: cx1(4), y: 228 }, cGood = { x: (cx1(0) + cx1(4)) / 2, y: 92 };
    fnzStrokeCurve(ctx, p0, cGood, pGood, th.green, 2.8, false, 1);
    fnzStrokeCurve(ctx, p0, cBad, pBad, th.rose, 2.2, true, 1);
    if (localU < 0.55) {
      drawPacket(ctx, p0, cGood, pGood, localU / 0.55, th.green, '+1024✅');
    } else {
      drawPacket(ctx, p0, cBad, pBad, (localU - 0.55) / 0.45, th.rose, '+512⚠️');
    }
    fnzPillBadge(ctx, 646, 108, '保留父 stride[1] = +1024 → 跨过 #2,#3 落到 #4 ✅', th.green, th.greenFill, 296, 24);
    fnzPillBadge(ctx, 514, 174, '若按 d2=2 重算 +512 → 会落进 #2 ⚠️', th.rose, th.roseFill, 224, 23);
  }

  // Right panel bottom live box
  rrect(ctx, 381, 346, 506, 48, 8, th.panel2, th.panelBorder, 1.1);
  if (probe >= 0) {
    const b = F1_RECTS.b1d[probe];
    txt(ctx, `探针锁定：砖块 #${probe}  (d0=0, d1=${b.d1}, d2=${b.d2})  位于 2D 第 ${b.d2 * 16}..${b.d2 * 16 + 15} 行、第 ${b.d1 * 16}..${b.d1 * 16 + 15} 列`, 634, 362, th.violetText, 10.6, 'center', '700', true);
    txt(ctx, `起始偏移 = 0×2048 + ${b.d1}×1024 + ${b.d2}×256 = ${b.offset} 元素  (f32 占 4B ⇒ 字节偏移 ${b.offset * 4} B)`, 634, 381, th.ink2, 10.2, 'center', '600', true);
  } else {
    const formulas = [
      '完整地址公式：idx = d0×2048 + d1×1024 + d2×256 + d3×16 + d4×1',
      '砖块 #0 内部：idx(d3, d4) = 0 + d3×16 + d4×1  (共 16×16 = 256 个 f32 = 1024 B)',
      '第 0 列块内：#0=0, #1=256, #2=512, #3=768  (相邻恒差 stride[2] = 256)',
      '跨列跳转：#0(0) → #4(1024), #1(256) → #5(1280)  (恒差 stride[1] = 1024)',
      '切分原则：d2 变为 2 后，父列块步长 stride[1] 仍为 1024（不可按子块重算为 512）'
    ][step];
    txt(ctx, formulas, 634, 370, step === 4 ? th.blueText : th.ink2, 10.5, 'center', '700', true);
  }

  drawStageNote(ctx, '技巧：把鼠标移到任意砖块 #0~#7 上即可对照 2D 位置与 1D 显存地址；点击任意步骤按钮可手动定格讲解', th.muted);
}

// =========================================================================
// SIM F2: NZ vs ZZ SIDE-BY-SIDE + INTERACTIVE CROSS-LAYOUT BRICK PROBE
// =========================================================================
let f2Mode = 'order'; // 'order' | 's1' | 's2' | 'inner'
let f2HoverCoord = null;  // { r, c } logical brick or inner cell
let f2PinnedCoord = null; // { r, c } locked on click

const F2_INFOS = {
  order: '<strong>外层轨迹对照（N vs Z）：</strong>左侧 <strong>NZ</strong> 先竖着走完第 0 列 <code>#0→#1→#2→#3</code> 再斜跳到第 1 列 <code>#4→#5→#6→#7</code>，形成字母 <strong>N</strong>；右侧 <strong>ZZ</strong> 先横着走完第 0 行 <code>#0→#1</code> 再折返下一行 <code>#2→#3</code>，形成字母 <strong>Z</strong>。',
  s1: '<strong>对比 <code>stride[1]</code>（大步）：</strong>在 <strong>NZ</strong>（<code>[1, 2列, 4行, 16, 16]</code>）里它是<strong>横向【列块距】</strong>（<code>#0 → #4</code> 跳 <strong>1024</strong>）；在 <strong>ZZ</strong>（<code>[1, 4行, 2列, 16, 16]</code>）里它正好相反，是<strong>纵向【行块距】</strong>（<code>#0 → #2</code> 跳 <strong>512</strong>）！',
  s2: '<strong>对比 <code>stride[2]</code>（小步）：</strong>在 <strong>NZ</strong> 里它是<strong>纵向【行块距】</strong>（<code>#0 → #1</code> 跳 256）；在 <strong>ZZ</strong> 里它是<strong>横向【列块距】</strong>（<code>#0 → #1</code> 跳 256）。两者永远指向内存里紧邻的下一块砖！',
  inner: '<strong>放大砖块内部（第二个字母为何都是 Z）：</strong>无论是 <code>NZ</code> 还是 <code>ZZ</code>，每块 <code>16×16</code> 砖的内部元素都按<strong>行优先（Z 字形）</strong>连续存放：<code>stride[4]=1</code>（同行相邻），<code>stride[3]=C0=16</code>（砖内换行）。'
};

function getF2Boxes() {
  const out = [];
  const panels = [
    { kind: 'nz', px: 18, py: 44, pw: 434, ph: 358 },
    { kind: 'zz', px: 468, py: 44, pw: 434, ph: 358 }
  ];
  if (f2Mode === 'inner') {
    const cols = 8, rows = 4, cw = 40, ch = 34, gx = 5, gy = 6;
    panels.forEach(p => {
      const ox = p.px + (p.pw - (cols * cw + (cols - 1) * gx)) / 2;
      const oy = p.py + 68;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          out.push({
            id: `${p.kind}_in_${r}_${c}`,
            r, c, kind: p.kind, inner: true,
            x: ox + c * (cw + gx), y: oy + r * (ch + gy), w: cw, h: ch
          });
        }
      }
    });
    return out;
  }
  const cw = 144, ch = 39, gx = 38, gy = 9;
  const mw = 46, mg = 4;
  panels.forEach(p => {
    const isNZ = p.kind === 'nz';
    const ox = p.px + 62, oy = p.py + 58;
    const mox = p.px + (p.pw - (8 * mw + 7 * mg)) / 2, moy = p.py + 310;
    for (let i = 0; i < 8; i++) {
      const pos = isNZ ? { r: i % 4, c: Math.floor(i / 4) } : { r: Math.floor(i / 2), c: i % 2 };
      out.push({
        id: `${p.kind}_2d_${pos.r}_${pos.c}`,
        r: pos.r, c: pos.c, idx: i, kind: p.kind,
        x: ox + pos.c * (cw + gx), y: oy + pos.r * (ch + gy), w: cw, h: ch
      });
      out.push({
        id: `${p.kind}_1d_${pos.r}_${pos.c}`,
        r: pos.r, c: pos.c, idx: i, kind: p.kind,
        x: mox + i * (mw + mg), y: moy, w: mw, h: 36
      });
    }
  });
  return out;
}

function updateF2ProbeLabel() {
  const lbl = document.getElementById('f2ProbeLbl');
  if (!lbl) return;
  const tgt = f2HoverCoord || f2PinnedCoord;
  if (!tgt) {
    lbl.textContent = f2Mode === 'inner'
      ? '悬停或点击任意内部元素 (r,c) 对比 NZ 与 ZZ 砖内偏移'
      : '悬停或点击左右任意砖块 #0~#7 联动对比 NZ vs ZZ 偏移';
    return;
  }
  if (f2Mode === 'inner') {
    const off = tgt.r * 16 + tgt.c;
    lbl.textContent = `砖内坐标 (${tgt.r},${tgt.c}) → NZ 偏移 = ${off} 元素 | ZZ 偏移 = ${off} 元素（内 Z 完全一致 ✓）`;
    return;
  }
  const nzIdx = tgt.c * 4 + tgt.r;
  const zzIdx = tgt.r * 2 + tgt.c;
  lbl.textContent = `逻辑砖 (行${tgt.r}, 列${tgt.c}) → NZ: #${nzIdx} (off ${nzIdx * 256})  ⇄  ZZ: #${zzIdx} (off ${zzIdx * 256})`;
}

function drawF2Panel(ctx, px, py, pw, ph, kind, mode, t) {
  const th = T();
  const isNZ = kind === 'nz';
  const probe = f2HoverCoord || f2PinnedCoord;
  rrect(ctx, px, py, pw, ph, 12, th.panel, th.panelBorder, 1.3);

  const title = isNZ ? 'NZ（外 N 列优先 · 内 Z 行优先）' : 'ZZ（外 Z 行优先 · 内 Z 行优先）';
  const shapeTag = isNZ ? '[1, 2列, 4行, 16, 16]' : '[1, 4行, 2列, 16, 16]';
  txt(ctx, title, px + 14, py + 20, th.ink, 11.8, 'left', '800');
  rrect(ctx, px + pw - 150, py + 10, 138, 20, 6, isNZ ? th.blueFill : th.violetFill, isNZ ? th.blue : th.violet, 1.1);
  txt(ctx, shapeTag, px + pw - 81, py + 20.5, isNZ ? th.blueText : th.violetText, 9.6, 'center', '700', true);

  if (mode === 'inner') {
    txt(ctx, '放大砖块 #0（16 行 × 16 列 = 256 元素，悬停任意格双向比对）', px + pw / 2, py + 48, th.muted, 10.1, 'center', '600');
    const cols = 8, rows = 4, cw = 40, ch = 34, gx = 5, gy = 6;
    const ox = px + (pw - (cols * cw + (cols - 1) * gx)) / 2;
    const oy = py + 68;
    const totalCells = rows * cols;
    const stepIdx = Math.floor((t * 4.5) % totalCells);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const lin = r * cols + c;
        const cx = ox + c * (cw + gx), cy = oy + r * (ch + gy);
        const isProbe = probe && probe.r === r && probe.c === c;
        const isCur = !probe && lin === stepIdx;
        const isDone = !probe && lin < stepIdx;
        const bg = isProbe ? th.tealFill : (isCur ? th.amberFill : (isDone ? (isNZ ? th.blueFill : th.violetFill) : th.panel2));
        const bd = isProbe ? th.teal : (isCur ? th.amber : (isDone ? (isNZ ? th.blue : th.violet) : th.panelBorder));
        rrect(ctx, cx, cy, cw, ch, 6, bg, bd, (isProbe || isCur) ? 2.3 : 1.1);
        const elemId = r * 16 + c;
        txt(ctx, String(elemId), cx + cw / 2, cy + 12, isProbe ? th.tealText : (isCur ? th.amberText : (isDone ? th.ink : th.muted)), 10.5, 'center', '800', true);
        txt(ctx, `(${r},${c})`, cx + cw / 2, cy + 25, th.muted, 8, 'center', '500', true);
      }
    }
    const r0EndX = ox + (cols - 1) * (cw + gx) + cw / 2, r0EndY = oy + ch / 2;
    const r1StartX = ox + cw / 2, r1StartY = oy + (ch + gy) + ch / 2;
    drawArrow(ctx, ox + cw / 2, r0EndY, r0EndX, r0EndY, isNZ ? th.blue : th.violet, 1.8);
    drawArrow(ctx, r0EndX, r0EndY, r1StartX, r1StartY, th.green, 1.7, true);
    drawArrow(ctx, r1StartX, r1StartY, r0EndX, r1StartY, isNZ ? th.blue : th.violet, 1.8);

    rrect(ctx, px + 18, py + 244, pw - 36, 98, 9, th.panel2, th.panelBorder, 1.1);
    txt(ctx, isNZ ? 'NZ 砖内顺序 = 内 Z（行优先）' : 'ZZ 砖内顺序 = 内 Z（行优先，完全相同！）', px + pw / 2, py + 266, isNZ ? th.blueText : th.violetText, 11.5, 'center', '800');
    txt(ctx, 'd4 + 1 (同行右移)  ⇒  stride[4] = 1', px + pw / 2, py + 291, th.ink2, 10.6, 'center', '700', true);
    txt(ctx, 'd3 + 1 (砖内换行)  ⇒  stride[3] = C0 = 16', px + pw / 2, py + 312, th.ink2, 10.6, 'center', '700', true);
    txt(ctx, '所以 NZ 与 ZZ 的区别只在外层砖块排布 (d1 vs d2)！', px + pw / 2, py + 331, th.muted, 10, 'center', '600');
    return;
  }

  // Standard 4x2 brick grid
  const cw = 144, ch = 39, gx = 38, gy = 9;
  const ox = px + 62, oy = py + 58;
  const posFn = i => (isNZ ? { r: i % 4, c: Math.floor(i / 4) } : { r: Math.floor(i / 2), c: i % 2 });
  const cellOf = i => {
    const { r, c } = posFn(i);
    const x = ox + c * (cw + gx), y = oy + r * (ch + gy);
    return { i, r, c, x, y, w: cw, h: ch, cx: x + cw / 2, cy: y + ch / 2 };
  };

  txt(ctx, '列块 0', ox + cw / 2, py + 45, th.muted, 10, 'center', '700');
  txt(ctx, '列块 1', ox + cw + gx + cw / 2, py + 45, th.muted, 10, 'center', '700');
  for (let r = 0; r < 4; r++) {
    txt(ctx, `行${r}`, px + 34, oy + r * (ch + gy) + ch / 2, th.muted, 10, 'center', '700');
  }

  const cells = Array.from({ length: 8 }, (_, i) => cellOf(i));
  const traceProgress = (t * 1.15) % 8.4;
  const activeStep = Math.min(7, Math.floor(traceProgress));
  const probeIdx = probe ? (isNZ ? probe.c * 4 + probe.r : probe.r * 2 + probe.c) : -1;

  const s1Pair = isNZ ? [0, 4] : [0, 2];
  const s2Pair = [0, 1];

  cells.forEach(cell => {
    let fill = th.panel2, stroke = th.panelBorder, textCol = th.ink, lw = 1.2, alpha = 1;
    if (probeIdx >= 0) {
      if (cell.i === probeIdx) { fill = th.tealFill; stroke = th.teal; textCol = th.tealText; lw = 2.6; }
      else { alpha = 0.42; }
    } else if (mode === 'order') {
      if (cell.i === activeStep) { fill = th.greenFill; stroke = th.green; textCol = th.greenText; lw = 2.3; }
      else if (cell.i < activeStep) { fill = isNZ ? th.blueFill : th.violetFill; stroke = isNZ ? th.blue : th.violet; textCol = isNZ ? th.blueText : th.violetText; lw = 1.5; }
    } else if (mode === 's1') {
      if (s1Pair.includes(cell.i)) { fill = th.roseFill; stroke = th.rose; textCol = th.roseText; lw = 2.3; }
    } else if (mode === 's2') {
      if (s2Pair.includes(cell.i)) { fill = th.blueFill; stroke = th.blue; textCol = th.blueText; lw = 2.3; }
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    rrect(ctx, cell.x, cell.y, cell.w, cell.h, 7, fill, stroke, lw);
    txt(ctx, `#${cell.i}  (${cell.i * 256})`, cell.cx, cell.cy + 0.5, textCol, 11.2, 'center', '800', true);
    ctx.restore();
  });

  if (probeIdx >= 0) {
    fnzPillBadge(ctx, px + pw / 2, py + 266, `${isNZ ? 'NZ' : 'ZZ'} 同位置 (行${probe.r},列${probe.c}) = 砖 #${probeIdx} · 偏移 ${probeIdx * 256}`, th.teal, th.tealFill, 298, 24);
  } else if (mode === 'order') {
    for (let i = 1; i <= activeStep; i++) {
      const a = cells[i - 1], b = cells[i];
      drawArrow(ctx, a.cx, a.cy, b.cx, b.cy, th.green, 2.3);
    }
    if (activeStep < 7) {
      const a = cells[activeStep], b = cells[activeStep + 1];
      const frac = traceProgress - activeStep;
      if (frac > 0.15) {
        const u = Math.min(1, (frac - 0.15) / 0.85);
        drawPacket(ctx, { x: a.cx, y: a.cy }, { x: (a.cx + b.cx) / 2, y: (a.cy + b.cy) / 2 }, { x: b.cx, y: b.cy }, u, th.green, '');
      }
    }
    fnzPillBadge(ctx, px + pw / 2, py + 266, isNZ ? '外层走“N”字形：先竖填一列，再换下一列' : '外层走“Z”字形：先横填一行，再换下一行', th.green, th.greenFill, 290, 24);
  } else if (mode === 's1') {
    const a = cells[s1Pair[0]], b = cells[s1Pair[1]];
    const u = (t * 0.75) % 1;
    if (isNZ) {
      drawArrow(ctx, a.x + a.w - 2, a.cy, b.x + 2, b.cy, th.rose, 3.0);
      drawPacket(ctx, { x: a.x + a.w, y: a.cy }, { x: (a.x + a.w + b.x) / 2, y: a.cy - 12 }, { x: b.x, y: b.cy }, u, th.rose, '');
      fnzPillBadge(ctx, px + pw / 2, py + 266, 'stride[1] = 1024（横向 · 列块距 →）', th.rose, th.roseFill, 260, 24);
    } else {
      drawArrow(ctx, a.cx, a.y + a.h - 2, b.cx, b.y + 2, th.rose, 3.0);
      drawPacket(ctx, { x: a.cx, y: a.y + a.h }, { x: a.cx + 12, y: (a.y + a.h + b.y) / 2 }, { x: b.cx, y: b.y }, u, th.rose, '');
      fnzPillBadge(ctx, px + pw / 2, py + 266, 'stride[1] = 512（纵向 · 行块距 ↓）', th.rose, th.roseFill, 250, 24);
    }
  } else if (mode === 's2') {
    const a = cells[0], b = cells[1];
    const u = (t * 0.85) % 1;
    if (isNZ) {
      drawArrow(ctx, a.cx, a.y + a.h - 2, b.cx, b.y + 2, th.blue, 3.0);
      drawPacket(ctx, { x: a.cx, y: a.y + a.h }, { x: a.cx + 10, y: (a.y + a.h + b.y) / 2 }, { x: b.cx, y: b.y }, u, th.blue, '');
      fnzPillBadge(ctx, px + pw / 2, py + 266, 'stride[2] = 256（纵向 · 行块距 ↓）', th.blue, th.blueFill, 250, 24);
    } else {
      drawArrow(ctx, a.x + a.w - 2, a.cy, b.x + 2, b.cy, th.blue, 3.0);
      drawPacket(ctx, { x: a.x + a.w, y: a.cy }, { x: (a.x + a.w + b.x) / 2, y: a.cy - 10 }, { x: b.x, y: b.cy }, u, th.blue, '');
      fnzPillBadge(ctx, px + pw / 2, py + 266, 'stride[2] = 256（横向 · 列块距 →）', th.blue, th.blueFill, 250, 24);
    }
  }

  txt(ctx, isNZ ? '一维内存顺序（先排完列 0，再排列 1）：' : '一维内存顺序（先排完行 0，再排行 1）：', px + 18, py + 296, th.muted, 9.8, 'left', '600');
  const mw = 46, mg = 4, mox = px + (pw - (8 * mw + 7 * mg)) / 2, moy = py + 310;
  for (let i = 0; i < 8; i++) {
    const mx = mox + i * (mw + mg);
    let fill = th.panel2, stroke = th.panelBorder, tc = th.ink2, lw = 1.0, alpha = 1;
    if (probeIdx >= 0) {
      if (i === probeIdx) { fill = th.tealFill; stroke = th.teal; tc = th.tealText; lw = 2.4; }
      else { alpha = 0.42; }
    } else if (mode === 'order') {
      if (i === activeStep) { fill = th.greenFill; stroke = th.green; tc = th.greenText; lw = 1.8; }
      else if (i < activeStep) { fill = isNZ ? th.blueFill : th.violetFill; stroke = isNZ ? th.blue : th.violet; tc = isNZ ? th.blueText : th.violetText; lw = 1.6; }
    } else if (mode === 's1' && s1Pair.includes(i)) {
      fill = th.roseFill; stroke = th.rose; tc = th.roseText; lw = 1.8;
    } else if (mode === 's2' && s2Pair.includes(i)) {
      fill = th.blueFill; stroke = th.blue; tc = th.blueText; lw = 1.8;
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    rrect(ctx, mx, moy, mw, 36, 6, fill, stroke, lw);
    txt(ctx, `#${i}`, mx + mw / 2, moy + 12, tc, 10.5, 'center', '800', true);
    txt(ctx, String(i * 256), mx + mw / 2, moy + 26, th.muted, 8.2, 'center', '600', true);
    ctx.restore();
  }
}

function drawF2(ctx, t) {
  const th = T();
  drawGridBg(ctx, F2_W, F2_H);
  const probe = f2HoverCoord || f2PinnedCoord;
  txt(ctx, 'SIM F2 · NZ vs ZZ 深度对比 — 悬停/点击任意砖块跨布局实时对照偏移', 22, 24, th.blueText, 12, 'left', '800', true);
  txt(ctx, probe ? (f2PinnedCoord ? '已锁定探针（点空白取消）' : '实时联动中') : '64×32 f32 (8 块 16×16 砖)', F2_W - 22, 24, probe ? th.tealText : th.muted, 10.3, 'right', '700', true);

  drawF2Panel(ctx, 18, 44, 434, 358, 'nz', f2Mode, t);
  drawF2Panel(ctx, 468, 44, 434, 358, 'zz', f2Mode, t);

  drawStageNote(ctx, '交互提示：将鼠标移至左右任意砖块或下方 1D 显存槽，两侧同一逻辑位置同步高亮对比 NZ 与 ZZ 偏移', th.muted);
}

// =========================================================================
// SIM F3: C0=8 / C0=16, 32B DMA vs L0C 16x16 & FP32 CHANNEL SPLIT
// =========================================================================
let f3Path = 'acc';
let f3Case = 'f32_c16';
let f3Hover = null;
let f3Sel = null;

function getF3Boxes() {
  const spec = F3_SPECS[f3Path][f3Case];
  const boxes = [
    { id: 'f3_s1', x: 20, y: 48, w: 234, h: 316, r: 12, colorKey: 'blue',
      desc: f3Path === 'acc'
        ? `<strong>① 源片上缓冲（L0C 累加器）：</strong>Cube 矩阵乘累加在 L0C 形成天然的 <code>16×16</code> 物理分形（4B 元素时每块占 <code>1024 B</code>），写出前无需经 UB 中转。`
        : `<strong>① 源片上缓冲（UB / L1）：</strong>普通 MTE2/MTE3 DMA 按 <strong>32 Bytes</strong> 原子行宽切块，<code>C0 = 32 / sizeof(T)</code>，因此 4B→<code>C0=8</code>、2B→<code>C0=16</code>、1B→<code>C0=32</code>。` },
    { id: 'f3_s2', x: 292, y: 48, w: 236, h: 316, r: 12, colorKey: 'violet',
      desc: spec ? spec.info : '' },
    { id: 'f3_s3', x: 566, y: 48, w: 334, h: 316, r: 12, colorKey: spec && spec.ok ? 'green' : 'rose',
      desc: `<strong>③ GM NZ 落盘结果：</strong>${spec ? `${spec.dstTitle} · ${spec.brickSize}（${spec.dstRowBytes}）。` : ''}` }
  ];
  if (f3Path === 'acc') {
    boxes.push(
      { id: 'f3_xt_cs', action: 'toggle_cs', x: 318, y: 260, w: 184, h: 24, r: 6, colorKey: 'teal', desc: '' },
      { id: 'f3_xt_pq', action: 'toggle_pq', x: 318, y: 290, w: 184, h: 24, r: 6, colorKey: 'amber', desc: '' }
    );
  }
  return boxes;
}

const F3_SPECS = {
  acc: {
    f32_c16: {
      btn: 'f32 → f32 (C0=16)',
      ok: true,
      verdict: '✅ 合法（L0C 默认原样写出）',
      verdictCls: 'ok',
      reg: 'Xt[42] channelSplitEn = 0 · pre_quant = NoQuant',
      brickSize: '16 × 16 × 4B = 1024 B (256 elems)',
      srcTitle: 'L0C 累加器物理分形',
      srcSub: '16 行 × 16 列 · f32 (1024 B)',
      engineTitle: 'FixPipe (copy_matrix_cc_to_gm)',
      engineLine1: 'channelSplitEn = 0 (不拆列)',
      engineLine2: 'pre_quant = NoQuant (保持 f32)',
      dstTitle: 'GM NZ 目标砖块（C0 = 16）',
      dstKind: 'single_16x16',
      dstRowBytes: '64 B / 行 (16 × 4B)',
      info: '<strong>Acc (L0C) → GM · <code>f32 → f32</code>（<code>C0 = 16</code>）：</strong>L0C 里的一块 <code>16×16</code> <code>f32</code> 分形（1024B）原封不动落盘为 GM 的一块 <code>16×16</code> NZ 砖，<code>Xt[42] channelSplitEn = 0</code>，无额外拆列开销。'
    },
    f32_c8: {
      btn: 'f32 → f32 (C0=8 拆列)',
      ok: true,
      verdict: '✅ 合法（启用 FP32 Channel Split）',
      verdictCls: 'ok',
      reg: 'Xt[42] channelSplitEn = 1 · pre_quant = NoQuant',
      brickSize: '2 × (16 × 8 × 4B) = 2 × 512 B',
      srcTitle: 'L0C 累加器物理分形',
      srcSub: '16 行 × 16 列 · f32 (拆成左8 + 右8)',
      engineTitle: 'FixPipe + FP32 Channel Split',
      engineLine1: 'Xt[42] channelSplitEn = 1 ✂️',
      engineLine2: '将 16 列劈成 2 个 16×8 (32B/行) 列块',
      dstTitle: 'GM NZ 双列块（C0 = 8）',
      dstKind: 'split_16x8',
      dstRowBytes: '32 B / 行 (8 × 4B · 对齐普通 DMA)',
      info: '<strong>Acc (L0C) → GM · <code>f32 → f32</code>（<code>C0 = 8</code>，Channel Split）：</strong>通过置位 <code>Xt[42] = 1</code>，FixPipe 硬件在写出时把每块 <code>16×16</code> 分形沿列中线一分为二，落成两块 <code>16×8</code>（每行 32B）NZ 砖，方便下游 Vec/Mat 普通 DMA 直接读取。'
    },
    i32_c16: {
      btn: 'i32 → i32 (C0=16)',
      ok: true,
      verdict: '✅ 合法（INT32 唯一合法 C0）',
      verdictCls: 'ok',
      reg: 'Xt[42] channelSplitEn = 0 · pre_quant = NoQuant',
      brickSize: '16 × 16 × 4B = 1024 B (256 elems)',
      srcTitle: 'L0C 累加器物理分形',
      srcSub: '16 行 × 16 列 · i32 (1024 B)',
      engineTitle: 'FixPipe (INT32 直通写出)',
      engineLine1: 'channelSplitEn = 0 (INT32 无拆列)',
      engineLine2: '原样写出 16×16 整型累加结果',
      dstTitle: 'GM NZ 目标砖块（C0 = 16）',
      dstKind: 'single_16x16',
      dstRowBytes: '64 B / 行 (16 × 4B)',
      info: '<strong>Acc (L0C) → GM · <code>i32 → i32</code>（<code>C0 = 16</code>）：</strong>INT8 矩阵乘累加到 L0C 产生 <code>i32</code> 结果。写出 GM NZ 时必须使用 <code>C0 = 16</code>（<code>channelSplitEn = 0</code>），整块 <code>16×16</code>（1024B）原样落盘。'
    },
    i32_c8: {
      btn: 'i32 → i32 (C0=8 ❌)',
      ok: false,
      verdict: '❌ 非法（INT32 无硬件 Channel Split）',
      verdictCls: 'err',
      reg: '硬件不支持：i32 不允许 Xt[42]=1',
      brickSize: '不合法：硬件无法将 i32 拆为 16×8',
      srcTitle: 'L0C 累加器物理分形',
      srcSub: '16 行 × 16 列 · i32 (不可拆列)',
      engineTitle: 'FixPipe 硬件能力限制 🛑',
      engineLine1: '硬件仅支持 FP32 Channel Split',
      engineLine2: 'INT32 须保持 C0 = 16 输出',
      dstTitle: 'GM NZ (C0 = 8) — 不可用 ❌',
      dstKind: 'reject',
      dstRowBytes: '必须改用 C0 = 16',
      info: '<strong>❌ 常见误区（INT32 使用 <code>C0 = 8</code>）：</strong>并非所有 4 字节类型都能按 <code>32 / 4 = 8</code> 走 Channel Split。昇腾 FixPipe 硬件<strong>只有 FP32 支持 Channel Split，INT32 没有这条硬件通路</strong>，因此 <code>i32 → i32</code> 只能使用 <code>C0 = 16</code>。'
    },
    f32_f16: {
      btn: 'f32 → f16/bf16 (C0=16)',
      ok: true,
      verdict: '✅ 合法（须配置 pre_quant）',
      verdictCls: 'warn',
      reg: 'Xt[42]=0 · Xt[38:34](+A5 Xt[29])=F322F16(1)/F322BF16(16)',
      brickSize: '16 × 16 × 2B = 512 B (32B/行)',
      srcTitle: 'L0C 累加器物理分形',
      srcSub: '16 行 × 16 列 · f32 (1024 B)',
      engineTitle: 'FixPipe 随路量化转换',
      engineLine1: 'pre_quant: F322F16 / F322BF16',
      engineLine2: '4B → 2B 随路精度转换（零额外开销）',
      dstTitle: 'GM NZ 目标砖块（f16/bf16 · C0=16）',
      dstKind: 'quant_16x16',
      dstRowBytes: '32 B / 行 (16 × 2B)',
      info: '<strong>Acc (L0C) → GM · <code>f32 → f16 / bf16</code>（<code>C0 = 16</code>）：</strong>FixPipe 随路将 <code>f32</code> 转为 <code>f16 / bf16</code>，16 列刚好 <code>16 × 2B = 32B</code>（无需拆列）。关键要点是配置 6-bit <code>quantPre</code>（低 5 位在 <code>Xt[38:34]</code>，A5 高位在 <code>Xt[29]</code>），显式设为 <code>F322F16 (1)</code> 或 <code>F322BF16 (16)</code>，不可留空为 <code>NoQuant</code>。'
    }
  },
  dma: {
    dma_f32_c8: {
      btn: 'f32 / i32 (C0=8 ✅)',
      ok: true,
      verdict: '✅ 合法（32B / 4B = 8）',
      verdictCls: 'ok',
      reg: 'MTE2 / MTE3 32-Byte 原子搬运块',
      brickSize: '16 × 8 × 4B = 512 B (32B/行)',
      srcTitle: 'UB (Vec) / L1 (Mat)',
      srcSub: 'f32 / i32 (4 Bytes/元素)',
      engineTitle: 'MTE2 / MTE3 普通 DMA',
      engineLine1: '硬件原子行宽 = 32 Bytes',
      engineLine2: 'C0 = 32 / 4 = 8 元素',
      dstTitle: 'GM NZ 砖块（16×8 · 32B/行）',
      dstKind: 'dma_ok',
      dstRowBytes: '32 B / 行 (8 × 4B)',
      info: '<strong>普通 Vec / Mat DMA · <code>f32 / i32</code>（<code>C0 = 8</code>）：</strong>普通 MTE2/MTE3 搬运以 32 字节为基本分形列宽，<code>32 / 4B = 8</code>，因此 <code>shape[4]</code> 必须严格等于 <code>8</code>。'
    },
    dma_f32_c16: {
      btn: 'f32 / i32 (C0=16 ❌)',
      ok: false,
      verdict: '❌ 非法（普通 DMA 要求 C0=8）',
      verdictCls: 'err',
      reg: 'tload / tstore 通路粒度不匹配',
      brickSize: '16 × 4B = 64B ≠ 32B 原子块宽',
      srcTitle: 'UB (Vec) / L1 (Mat)',
      srcSub: 'f32 / i32 (4 Bytes/元素)',
      engineTitle: 'MTE2 / MTE3 32B 粒度限制 🛑',
      engineLine1: '普通 DMA 无 64B 宽分形模式',
      engineLine2: '检查绑定在消费端 tload / tstore',
      dstTitle: 'GM NZ (C0 = 16) — 普通 DMA 不支持 ❌',
      dstKind: 'reject',
      dstRowBytes: 'Vec/Mat 须改为 C0 = 8',
      info: '<strong>❌ PTOAS IR vs <code>pto-isa</code> C++ 的 C0 规则：</strong>在 PTOAS IR 中，带 <code>#pto.layout&lt;nz&gt;</code> 的 <code>make_tensor_view</code> 严格校验规范宽度 <code>shape[4] == 32 / sizeof(T)</code>（<code>f32</code> 为 <code>8</code>），普通 Vec/Mat DMA 也仅支持 32B 块宽；<code>C0=16</code> 属于 <code>pto-isa</code> C++ <code>TStoreAccNZ</code> / FixPipe 原生模式。'
    },
    dma_f16_c16: {
      btn: 'f16 / bf16 (C0=16 ✅)',
      ok: true,
      verdict: '✅ 合法（32B / 2B = 16）',
      verdictCls: 'ok',
      reg: 'MTE2 / MTE3 32-Byte 原子搬运块',
      brickSize: '16 × 16 × 2B = 512 B (32B/行)',
      srcTitle: 'UB (Vec) / L1 (Mat)',
      srcSub: 'f16 / bf16 (2 Bytes/元素)',
      engineTitle: 'MTE2 / MTE3 普通 DMA',
      engineLine1: '硬件原子行宽 = 32 Bytes',
      engineLine2: 'C0 = 32 / 2 = 16 元素',
      dstTitle: 'GM NZ 砖块（16×16 · 32B/行）',
      dstKind: 'dma_ok',
      dstRowBytes: '32 B / 行 (16 × 2B)',
      info: '<strong>普通 Vec / Mat DMA · <code>f16 / bf16</code>（<code>C0 = 16</code>）：</strong>每元素 2 字节，<code>32 / 2B = 16</code>，所以 <code>f16/bf16</code> 下普通 DMA 与 L0C 的 <code>C0</code> 恰好都是 <code>16</code>，最为统一。'
    },
    dma_i8_c32: {
      btn: 'i8 / fp8 (C0=32 ✅)',
      ok: true,
      verdict: '✅ 合法（32B / 1B = 32）',
      verdictCls: 'ok',
      reg: 'MTE2 / MTE3 32-Byte 原子搬运块',
      brickSize: '16 × 32 × 1B = 512 B (32B/行)',
      srcTitle: 'UB (Vec) / L1 (Mat)',
      srcSub: 'i8 / fp8 (1 Byte/元素)',
      engineTitle: 'MTE2 / MTE3 普通 DMA',
      engineLine1: '硬件原子行宽 = 32 Bytes',
      engineLine2: 'C0 = 32 / 1 = 32 元素',
      dstTitle: 'GM NZ 砖块（16×32 · 32B/行）',
      dstKind: 'dma_ok',
      dstRowBytes: '32 B / 行 (32 × 1B)',
      info: '<strong>普通 Vec / Mat DMA · <code>i8 / fp8</code>（<code>C0 = 32</code>）：</strong>每元素 1 字节，<code>32 / 1B = 32</code>，因此每块 NZ 砖是 <code>16 × 32 = 512</code> 元素（依然刚好 512 Bytes）。'
    }
  }
};

function rebuildF3CaseButtons() {
  const seg = document.getElementById('f3DtypeSeg');
  if (!seg) return;
  const cases = F3_SPECS[f3Path];
  const keys = Object.keys(cases);
  if (!cases[f3Case]) f3Case = keys[0];
  seg.innerHTML = keys.map(k =>
    `<button type="button" class="seg-btn${k === f3Case ? ' active' : ''}" data-f3-case="${k}">${escHtml(cases[k].btn)}</button>`
  ).join('');
  seg.querySelectorAll('[data-f3-case]').forEach(btn => {
    btn.addEventListener('click', () => {
      f3Case = btn.getAttribute('data-f3-case');
      seg.querySelectorAll('[data-f3-case]').forEach(b => b.classList.toggle('active', b === btn));
      syncF3Readout();
      redrawAllCanvases();
    });
  });
  syncF3Readout();
}

function syncF3Readout() {
  const spec = F3_SPECS[f3Path][f3Case];
  if (!spec) return;
  const vEl = document.getElementById('f3Verdict');
  const rEl = document.getElementById('f3Reg');
  const bEl = document.getElementById('f3BrickSize');
  const iEl = document.getElementById('f3Info');
  if (vEl) { vEl.textContent = spec.verdict; vEl.className = 'fnz-metric-val ' + spec.verdictCls; }
  if (rEl) rEl.textContent = spec.reg;
  if (bEl) bEl.textContent = spec.brickSize;
  if (iEl) iEl.innerHTML = spec.info;
}

function drawF3(ctx, t) {
  const th = T();
  drawGridBg(ctx, F3_W, F3_H);
  const spec = F3_SPECS[f3Path][f3Case];
  const u = (t * 0.42) % 1;

  txt(ctx, 'SIM F3 · 硬件数据粒度与 C0 / Channel Split 实时流向', 22, 24, th.blueText, 12, 'left', '800', true);
  txt(ctx, f3Path === 'acc' ? 'Cube L0C 16×16 物理分形通路' : 'MTE2/MTE3 32-Byte 原子块通路', F3_W - 22, 24, th.muted, 10.6, 'right', '600', true);

  const s1 = { x: 20, y: 48, w: 234, h: 316 };
  const s2 = { x: 292, y: 48, w: 236, h: 316 };
  const s3 = { x: 566, y: 48, w: 334, h: 316 };

  // Stage 1: Source Buffer
  rrect(ctx, s1.x, s1.y, s1.w, s1.h, 12, th.panel, th.blue, 1.4);
  txt(ctx, '① 源片上缓冲', s1.x + 14, s1.y + 20, th.blue, 10.5, 'left', '800', true);
  txt(ctx, spec.srcTitle, s1.x + s1.w / 2, s1.y + 44, th.ink, 12.2, 'center', '800');
  txt(ctx, spec.srcSub, s1.x + s1.w / 2, s1.y + 64, th.muted, 10, 'center', '600', true);

  if (f3Path === 'acc') {
    const bx = s1.x + 32, by = s1.y + 92, bw = 170, bh = 166;
    const isSplit = f3Case === 'f32_c8';
    const gap = isSplit ? (4 + 8 * Math.sin(Math.min(1, u * 1.4) * Math.PI)) : 0;
    rrect(ctx, bx - gap / 2, by, bw / 2 - 2, bh, 8, th.blueFill, th.blue, 1.7);
    txt(ctx, '左 8 列', bx - gap / 2 + bw / 4 - 1, by + 68, th.blueText, 11, 'center', '800');
    txt(ctx, 'col 0..7', bx - gap / 2 + bw / 4 - 1, by + 88, th.muted, 9.5, 'center', '600', true);
    txt(ctx, '16 行', bx - gap / 2 + bw / 4 - 1, by + 108, th.muted, 9.2, 'center', '600', true);
    rrect(ctx, bx + bw / 2 + 2 + gap / 2, by, bw / 2 - 2, bh, 8, isSplit ? th.tealFill : th.blueFill, isSplit ? th.teal : th.blue, 1.7);
    txt(ctx, '右 8 列', bx + bw * 0.75 + 1 + gap / 2, by + 68, isSplit ? th.tealText : th.blueText, 11, 'center', '800');
    txt(ctx, 'col 8..15', bx + bw * 0.75 + 1 + gap / 2, by + 88, th.muted, 9.5, 'center', '600', true);
    txt(ctx, '16 行', bx + bw * 0.75 + 1 + gap / 2, by + 108, th.muted, 9.2, 'center', '600', true);
    if (isSplit) {
      txt(ctx, '✂️ 沿列中线拆开', s1.x + s1.w / 2, by + bh + 22, th.teal, 10.5, 'center', '800');
    } else {
      txt(ctx, '天然 16×16 物理砖 (1024 B)', s1.x + s1.w / 2, by + bh + 22, th.muted, 10.2, 'center', '700', true);
    }
  } else {
    const bx = s1.x + 22, by = s1.y + 108, bw = 190, bh = 124;
    rrect(ctx, bx, by, bw, bh, 9, th.blueFill, th.blue, 1.6);
    txt(ctx, '32 Bytes 硬件行块', bx + bw / 2, by + 26, th.blueText, 11.5, 'center', '800');
    const nSegs = f3Case === 'dma_i8_c32' ? 16 : (f3Case === 'dma_f16_c16' ? 8 : 4);
    const sw = (bw - 24 - (nSegs - 1) * 2) / nSegs;
    for (let i = 0; i < nSegs; i++) {
      rrect(ctx, bx + 12 + i * (sw + 2), by + 48, sw, 28, 3, th.panel, th.blue, 1);
    }
    const perRow = f3Case === 'dma_i8_c32' ? '32 × 1B = 32B' : (f3Case === 'dma_f16_c16' ? '16 × 2B = 32B' : '8 × 4B = 32B');
    txt(ctx, perRow, bx + bw / 2, by + 98, th.ink2, 10.6, 'center', '700', true);
    txt(ctx, 'C0 恒由 32 / sizeof(T) 决定', s1.x + s1.w / 2, by + bh + 26, th.muted, 10.2, 'center', '700');
  }

  // Stage 2: Hardware Engine / Gate
  const engCol = !spec.ok ? th.rose : (f3Case === 'f32_f16' ? th.amber : (f3Case === 'f32_c8' ? th.teal : th.violet));
  const engFill = !spec.ok ? th.roseFill : (f3Case === 'f32_f16' ? th.amberFill : (f3Case === 'f32_c8' ? th.tealFill : th.violetFill));
  rrect(ctx, s2.x, s2.y, s2.w, s2.h, 12, th.panel, engCol, 1.6);
  txt(ctx, '② 硬件通道与控制位', s2.x + 14, s2.y + 20, engCol, 10.5, 'left', '800', true);
  txt(ctx, spec.engineTitle, s2.x + s2.w / 2, s2.y + 44, th.ink, 11.6, 'center', '800');

  rrect(ctx, s2.x + 16, s2.y + 84, s2.w - 32, 74, 9, engFill, engCol, 1.4);
  txt(ctx, spec.engineLine1, s2.x + s2.w / 2, s2.y + 109, engCol, 11, 'center', '800', true);
  txt(ctx, spec.engineLine2, s2.x + s2.w / 2, s2.y + 135, th.ink2, 10, 'center', '600');

  rrect(ctx, s2.x + 16, s2.y + 178, s2.w - 32, 96, 9, th.panel2, th.panelBorder, 1.1);
  if (f3Path === 'acc') {
    txt(ctx, 'FixPipe 描述符 Xt 关键位', s2.x + s2.w / 2, s2.y + 196, th.muted, 9.8, 'center', '700', true);
    const csOn = f3Case === 'f32_c8';
    const pqOn = f3Case === 'f32_f16';
    rrect(ctx, s2.x + 26, s2.y + 212, s2.w - 52, 24, 6, csOn ? th.tealFill : (!spec.ok ? th.roseFill : th.panel), csOn ? th.teal : (!spec.ok ? th.rose : th.panelBorder), f3Hover === 'f3_xt_cs' ? 2.1 : 1.3);
    txt(ctx, !spec.ok ? 'Xt[42] i32 不支持 ❌ ⇄' : `Xt[42] channelSplit=${csOn ? '1' : '0'} ⇄`, s2.x + s2.w / 2, s2.y + 224.5, csOn ? th.tealText : (!spec.ok ? th.roseText : th.ink2), 9.4, 'center', '700', true);

    rrect(ctx, s2.x + 26, s2.y + 242, s2.w - 52, 24, 6, pqOn ? th.amberFill : th.panel, pqOn ? th.amber : th.panelBorder, f3Hover === 'f3_xt_pq' ? 2.1 : 1.3);
    txt(ctx, pqOn ? 'Xt[38:34]=F322F16 ⇄' : 'Xt[38:34] pre_quant=0 ⇄', s2.x + s2.w / 2, s2.y + 254.5, pqOn ? th.amberText : th.muted, 9.3, 'center', '700', true);
  } else {
    txt(ctx, '消费端通路粒度规则', s2.x + s2.w / 2, s2.y + 198, th.muted, 9.8, 'center', '700', true);
    txt(ctx, 'shape[4] == 32 / sizeof(T)', s2.x + s2.w / 2, s2.y + 225, th.ink, 10.6, 'center', '800', true);
    txt(ctx, spec.ok ? '粒度匹配 → 发射 MTE DMA ✅' : '粒度不匹配 → 编译期拒绝 🛑', s2.x + s2.w / 2, s2.y + 252, spec.ok ? th.green : th.rose, 10.2, 'center', '700');
  }

  // Stage 3: Destination GM NZ Brick
  const dstCol = !spec.ok ? th.rose : (spec.dstKind === 'quant_16x16' ? th.amber : th.green);
  const dstFill = !spec.ok ? th.roseFill : (spec.dstKind === 'quant_16x16' ? th.amberFill : th.greenFill);
  rrect(ctx, s3.x, s3.y, s3.w, s3.h, 12, th.panel, dstCol, 1.5);
  txt(ctx, '③ GM NZ 落盘结果', s3.x + 14, s3.y + 20, dstCol, 10.5, 'left', '800', true);
  txt(ctx, spec.dstTitle, s3.x + s3.w / 2, s3.y + 44, th.ink, 11.8, 'center', '800');
  txt(ctx, spec.dstRowBytes, s3.x + s3.w / 2, s3.y + 64, th.muted, 9.8, 'center', '600', true);

  if (spec.dstKind === 'split_16x8') {
    const b1x = s3.x + 28, b2x = s3.x + 196, by = s3.y + 114, bw = 108, bh = 148;
    rrect(ctx, b1x, by, bw, bh, 8, th.blueFill, th.blue, 1.8);
    txt(ctx, '列块 d1=0', b1x + bw / 2, by + 34, th.blueText, 11, 'center', '800');
    txt(ctx, '16 × 8 (f32)', b1x + bw / 2, by + 58, th.ink2, 10.2, 'center', '700', true);
    txt(ctx, '原 col 0..7', b1x + bw / 2, by + 82, th.muted, 9.5, 'center', '600', true);
    txt(ctx, '512 Bytes', b1x + bw / 2, by + 112, th.blue, 10.2, 'center', '800', true);

    rrect(ctx, b2x, by, bw, bh, 8, th.tealFill, th.teal, 1.8);
    txt(ctx, '列块 d1=1', b2x + bw / 2, by + 34, th.tealText, 11, 'center', '800');
    txt(ctx, '16 × 8 (f32)', b2x + bw / 2, by + 58, th.ink2, 10.2, 'center', '700', true);
    txt(ctx, '原 col 8..15', b2x + bw / 2, by + 82, th.muted, 9.5, 'center', '600', true);
    txt(ctx, '512 Bytes', b2x + bw / 2, by + 112, th.teal, 10.2, 'center', '800', true);

    fnzStrokeCurve(ctx, { x: b1x + bw / 2, y: by - 4 }, { x: s3.x + s3.w / 2, y: by - 36 }, { x: b2x + bw / 2, y: by - 4 }, th.teal, 2.2, false, 1);
    txt(ctx, '+dstStride (C0=8 列块距)', s3.x + s3.w / 2, by - 26, th.teal, 9.5, 'center', '800', true);
    txt(ctx, '每行 32B，可无缝喂给普通 Vec/Mat DMA', s3.x + s3.w / 2, by + bh + 24, th.tealText, 10.2, 'center', '700');
  } else if (spec.dstKind === 'reject') {
    rrect(ctx, s3.x + 38, s3.y + 104, s3.w - 76, 152, 10, th.roseFill, th.rose, 2.0);
    txt(ctx, '🛑 硬件不支持', s3.x + s3.w / 2, s3.y + 146, th.roseText, 14.5, 'center', '800');
    txt(ctx, f3Path === 'acc' ? 'INT32 无 Channel Split 硬件开关' : '普通 DMA 仅接受 32B 块 (C0=8)', s3.x + s3.w / 2, s3.y + 178, th.ink2, 11, 'center', '700');
    txt(ctx, f3Path === 'acc' ? '请改用 shape[4] = 16' : '请改用 shape[4] = 8 或改走 Acc 通路', s3.x + s3.w / 2, s3.y + 206, th.rose, 10.8, 'center', '800', true);
    txt(ctx, '合法性检查在 tload/tstore 处执行', s3.x + s3.w / 2, s3.y + 286, th.muted, 10.2, 'center', '600');
  } else {
    const bx = s3.x + 62, by = s3.y + 98, bw = 210, bh = 160;
    rrect(ctx, bx, by, bw, bh, 9, dstFill, dstCol, 1.9);
    const label = spec.dstKind === 'quant_16x16'
      ? '16 × 16 · f16/bf16'
      : (spec.dstKind === 'dma_ok'
        ? (f3Case === 'dma_f32_c8' ? '16 × 8 · f32/i32' : (f3Case === 'dma_f16_c16' ? '16 × 16 · f16/bf16' : '16 × 32 · i8/fp8'))
        : (f3Case === 'i32_c16' ? '16 × 16 · i32' : '16 × 16 · f32'));
    txt(ctx, '单块 GM NZ 砖块', bx + bw / 2, by + 36, dstCol, 11.2, 'center', '800');
    txt(ctx, label, bx + bw / 2, by + 72, th.ink, 13.5, 'center', '800', true);
    txt(ctx, spec.brickSize, bx + bw / 2, by + 106, th.ink2, 10.2, 'center', '700', true);
    txt(ctx, spec.dstKind === 'quant_16x16' ? 'FixPipe 随路转换完成 ✅' : '整块直接落盘 ✅', bx + bw / 2, by + 136, dstCol, 10.2, 'center', '700');
    txt(ctx, spec.dstKind === 'quant_16x16' ? '须显式编码 Xt[38:34] 转换模式，不可保留 NoQuant' : '物理粒度完全匹配，零额外重排开销', s3.x + s3.w / 2, by + bh + 26, th.muted, 10, 'center', '600');
  }

  // Arrows & Packets
  drawArrow(ctx, s1.x + s1.w + 2, s1.y + s1.h / 2, s2.x - 4, s2.y + s2.h / 2, th.blue, 2.4);
  drawPacket(ctx, { x: s1.x + s1.w, y: s1.y + s1.h / 2 }, { x: (s1.x + s1.w + s2.x) / 2, y: s1.y + s1.h / 2 - 14 }, { x: s2.x, y: s2.y + s2.h / 2 }, u, th.blue, '');

  if (spec.ok) {
    if (spec.dstKind === 'split_16x8') {
      drawArrow(ctx, s2.x + s2.w + 2, s2.y + s2.h / 2 - 18, s3.x - 4, s3.y + s3.h / 2 - 24, th.blue, 2.2);
      drawArrow(ctx, s2.x + s2.w + 2, s2.y + s2.h / 2 + 18, s3.x - 4, s3.y + s3.h / 2 + 24, th.teal, 2.2);
      drawPacket(ctx, { x: s2.x + s2.w, y: s2.y + s2.h / 2 - 18 }, { x: (s2.x + s2.w + s3.x) / 2, y: s2.y + s2.h / 2 - 30 }, { x: s3.x, y: s3.y + s3.h / 2 - 24 }, u, th.blue, '');
      drawPacket(ctx, { x: s2.x + s2.w, y: s2.y + s2.h / 2 + 18 }, { x: (s2.x + s2.w + s3.x) / 2, y: s2.y + s2.h / 2 + 30 }, { x: s3.x, y: s3.y + s3.h / 2 + 24 }, u, th.teal, '');
    } else {
      drawArrow(ctx, s2.x + s2.w + 2, s2.y + s2.h / 2, s3.x - 4, s3.y + s3.h / 2, dstCol, 2.4);
      drawPacket(ctx, { x: s2.x + s2.w, y: s2.y + s2.h / 2 }, { x: (s2.x + s2.w + s3.x) / 2, y: s2.y + s2.h / 2 - 14 }, { x: s3.x, y: s3.y + s3.h / 2 }, u, dstCol, '');
    }
  } else {
    drawArrow(ctx, s2.x + s2.w + 2, s2.y + s2.h / 2, s3.x - 10, s3.y + s3.h / 2, th.rose, 2.2, true);
  }

  drawStageNote(ctx, f3Path === 'acc' ? '交互提示：直接点击中间的 Xt[42] / Xt[38:34] 控制位可实时翻转拆列与随路量化，点击三段硬件卡片查详情' : '交互提示：点击三段硬件卡片查看 32B DMA 原子块粒度说明，或切换上方 Acc / DMA 路径对照', th.muted);

  const colOf = key => (key === 'blue' ? th.blue : key === 'green' ? th.green : key === 'amber' ? th.amber : key === 'teal' ? th.teal : key === 'violet' ? th.violet : th.rose);
  getF3Boxes().forEach(b => {
    const isSel = b.id === f3Sel;
    const isHov = b.id === f3Hover && !isSel;
    if (isSel || isHov) drawInteractiveBoxHalo(ctx, b, colOf(b.colorKey), isSel, isHov);
  });
}

// =========================================================================
// SIM F4: INTERACTIVE MULTI-CORE PARTITIONING & FIXPIPE WRITEBACK SIMULATOR
// =========================================================================
let f4Mode = 'correct';   // 'correct' | 'wrong' | 'colsplit'
let f4Core = 'both';      // 'both' | 'c0' | 'c1'
let f4LockStep = null;    // null = auto cycle, 0..4 = locked step
let f4Lang = 'pto';       // 'pto' | 'cpp'
let f4Hover = null;       // hovered hitbox id
let f4HoverBrick = -1;    // hovered brick 0..7
let f4PinnedBrick = -1;   // clicked brick 0..7
let f4CodePanel = null;
let f4LastAutoStep = -1;
const F4_STEP_DUR = 2.0;

const F4_STEPS_META = [
  { title: '① partition_view', sub: '切分子视图' },
  { title: '② Xm 步长编码', sub: 'dstStride' },
  { title: '③ 写第 0 列块', sub: '首列落盘' },
  { title: '④ 跨列跳转', sub: '+1024/+512' },
  { title: '⑤ 落盘核查', sub: '多核验收' }
];

const F4_META = {
  correct: {
    shape: 'shape=[1,2,2,16,16] · stride[1]=1024',
    stride: '1024（编码父 stride[1] ✅）',
    strideCls: 'ok',
    outcome: '✅ C0 落 #0,#1/#4,#5 · C1 落 #2,#3/#6,#7 零冲突',
    outcomeCls: 'ok',
    info: '<strong>✅ 正确方式（按行切分 + 编码父 <code>stride[1] = 1024</code>）：</strong>硬件描述符 <code>Xm[63:32]</code> 写入父列块跨度 <code>1024</code> 后，Core 0 写完 <code>#0,#1</code> 跳 <code>+1024</code> 落盘 <code>#4,#5</code>，Core 1 落盘 <code>#6,#7</code>，双核互不干扰。注：Vec/Mat NZ 自动透传父 <code>gStride1</code>；当前 <code>pto-isa</code> <code>TStoreAccNZ</code> 默认仍算紧凑 <code>d2×16×C0</code>，需按列切 <code>d1</code>、写 ND 或显式写 <code>Xm[63:32]</code>。'
  },
  wrong: {
    shape: 'shape=[1,2,2,16,16] · stride[1]=1024',
    stride: '512（误按子块 d2=2 重算 ❌）',
    strideCls: 'err',
    outcome: '💥 Core 0 覆写 Core 1 (#2,#3) · 漏写 #4,#5',
    outcomeCls: 'err',
    info: '<strong>⚠️ 反面对照（误按子块大小重算紧凑步长 512）：</strong>若忽略父视图 <code>stride[1] = 1024</code>，仅按子分区 <code>d2 = 2</code> 重算紧凑步长 <code>2×16×16 = 512</code>，Core 0 写完第 0 列块 <code>#0,#1</code> 后只跳 <code>+512</code>，会直接覆盖 Core 1 正在写回的 <code>#2,#3</code>，且真正的 <code>#4,#5</code> 彻底漏写！'
  },
  colsplit: {
    shape: 'shape=[1,1,4,16,16] · stride[1]=1024',
    stride: '单列块 d1=1（不触发跨列跳转 ✅）',
    strideCls: 'ok',
    outcome: '✅ C0 连续写 #0..#3 · C1 连续写 #4..#7',
    outcomeCls: 'ok',
    info: '<strong>🔵 对比：按列切分（<code>d1: 2 → 1</code>）的内存访问模式：</strong>Core 0 拿左半 <code>#0..#3</code>（基址 0），Core 1 拿右半 <code>#4..#7</code>（基址 +1024）。由于 NZ 列优先排布，每个核分到的砖块在一维显存里<strong>完全连续</strong>，只有 1 个列块，不会发生跨列跳转。'
  }
};

function getF4LayoutBoxes() {
  const boxes = [
    { id: 'f4_pipe0', stepIdx: 0, x: 20, y: 42, w: 264, h: 84, r: 11, colorKey: 'blue' },
    { id: 'f4_pipe1', stepIdx: 1, x: 328, y: 42, w: 264, h: 84, r: 11, colorKey: f4Mode === 'wrong' ? 'rose' : 'green' },
    { id: 'f4_pipe2', stepIdx: 3, x: 636, y: 42, w: 264, h: 84, r: 11, colorKey: f4Mode === 'wrong' ? 'rose' : 'green' }
  ];
  const lp = { x: 20, y: 144, w: 280, h: 300 };
  const rp = { x: 316, y: 144, w: 584, h: 300 };
  const ox2 = lp.x + 24, oy2 = lp.y + 52, bw2 = 108, bh2 = 42, gx2 = 16, gy2 = 9;
  for (let i = 0; i < 8; i++) {
    const c = Math.floor(i / 4), r = i % 4;
    const extraY = (f4Mode !== 'colsplit' && r >= 2) ? 25 : 0;
    boxes.push({
      id: `f4_2d_${i}`, brickIdx: i, d1: c, d2: r,
      x: ox2 + c * (bw2 + gx2), y: oy2 + r * (bh2 + gy2) + extraY, w: bw2, h: bh2, r: 7, colorKey: 'teal'
    });
  }
  const bw1 = 63, bh1 = 64, gx1 = 6;
  const ox1 = rp.x + (rp.w - (8 * bw1 + 7 * gx1)) / 2;
  const oy1 = rp.y + 178;
  for (let i = 0; i < 8; i++) {
    const c = Math.floor(i / 4), r = i % 4;
    boxes.push({
      id: `f4_1d_${i}`, brickIdx: i, d1: c, d2: r,
      x: ox1 + i * (bw1 + gx1), y: oy1, w: bw1, h: bh1, r: 7, colorKey: 'teal'
    });
  }
  boxes.push(...getCanvasStepRects(F4_STEPS_META, 454, F4_W, { padX: 20, h: 38 }));
  return boxes;
}

function getF4CodeDef() {
  const isC1Only = f4Core === 'c1';
  const coreTag = f4Core === 'both' ? 'Core 0 + Core 1' : (isC1Only ? 'Core 1 (+512)' : 'Core 0');
  if (f4Lang === 'cpp') {
    if (f4Mode === 'wrong') {
      return {
        title: `FixPipe Xm · 误算 512`,
        lang: 'cpp',
        lines: [
          ['// ❌ 错误：按子分区 d2=2 重算紧凑步长！', -1],
          ['// ① Core 0 分区 shape=[1,2,2,16,16]', 0],
          ['uint32_t mSize = 32, nSize = 32;', 0],
          ['// ② 丢弃父 stride[1]=1024，误算为 512 ❌', 1],
          ['uint32_t badStride = 2 * 16 * 16; // = 512!', 1],
          ['uint64_t xm = (uint64_t(badStride)<<32)|(uint64_t(mSize)<<16)|(nSize<<4);', 1],
          ['// ③ 写第 0 列块 #0,#1 (offset 0..511)', 2],
          ['copy_matrix_cc_to_gm(gmBase, l0c, xm, xt);', 2],
          ['// ④ 写完 #0,#1 仅跳 +512 → 撞进 Core 1!', 3],
          ['// ⑤ 结果：💥 覆写 #2,#3，且 #4,#5 漏写！', 4]
        ]
      };
    }
    if (f4Mode === 'colsplit') {
      return {
        title: `FixPipe Xm · 按列切 d1=1`,
        lang: 'cpp',
        lines: [
          ['// 按列切分 d1: 2 -> 1，单核显存连续', -1],
          [`// ① ${isC1Only ? 'Core 1 基址 +1024 (d1=1)' : 'Core 0 基址 +0 (d1=0)'}，shape=[1,1,4,16,16]`, 0],
          [`auto dstPtr = gmBase + ${isC1Only ? '1024' : '0'}; // 偏移元素`, 0],
          ['// ② 单列块 d1=1，不触发跨列步长跳转', 1],
          ['uint64_t xm = (1024ULL<<32)|(64ULL<<16)|(16ULL<<4);', 1],
          ['// ③ 顺序写出前两块砖（连续 +256）', 2],
          ['copy_matrix_cc_to_gm(dstPtr, l0c, xm, xt);', 2],
          ['// ④ 紧接着顺序写出后两块砖（零跨核交错）', 3],
          ['// ⑤ 验收：C0 (#0..#3) 与 C1 (#4..#7) 完全隔离 ✓', 4]
        ]
      };
    }
    return {
      title: `FixPipe Xm · stride=1024`,
      lang: 'cpp',
      lines: [
        ['// ✅ 正确：按行切 d2 透传父 stride[1] = 1024', -1],
        [`// ① ${isC1Only ? 'Core 1 (d2=2,3 基址+512)' : 'Core 0 (d2=0,1 基址+0)'}`, 0],
        [`auto dst = gmBase + ${isC1Only ? '512 /*#2*/' : '0 /*#0*/'};`, 0],
        ['// ② Xm[63:32] 编入父 stride[1] = 1024 (注: 当前 pto-isa TStoreAccNZ 默认紧凑步长)', 1],
        ['uint32_t dstStride = gStride1; // 1024 (非 512!)', 1],
        ['uint64_t xm = (uint64_t(dstStride)<<32)|(32<<16)|(32<<4);', 1],
        [`// ③ FixPipe 写第 0 列块 ${isC1Only ? '#2,#3' : '#0,#1'}`, 2],
        ['copy_matrix_cc_to_gm(dst, l0c, xm, xt);', 2],
        [`// ④ 硬件按 Xm[63:32] 跳 +1024 跨过相邻核砖块`, 3],
        [`// ⑤ 精准落盘 ${isC1Only ? '#6,#7' : '#4,#5'}，双核零踩踏 ✅`, 4]
      ]
    };
  }
  if (f4Mode === 'colsplit') {
    return {
      title: `PTO IR · 按列切 d1=1`,
      lang: 'pto',
      lines: [
        ['// 父视图 64x32 NZ: strides=[2048,1024,256,16,1]', -1],
        [`// ① partition_view 按列切 d1 (${isC1Only ? 'off d1=1' : 'off d1=0'})`, 0],
        ['%part = pto.partition_view %tv,', 0],
        [`    offsets = [0, ${isC1Only ? '1' : '0'}, 0, 0, 0], sizes = [1, 1, 4, 16, 16]`, 0],
        ['// ② 仅 1 个列块 (d1=1)，无需跨列 stride[1]', 1],
        ['// ③ FixPipe 顺序写回前 2 块砖', 2],
        ['pto.tstore ins(%acc) outs(%part)', 2],
        ['// ④ 顺序写完剩余 2 块砖（全程连续地址）', 3],
        ['// ⑤ C0 (#0..#3) 与 C1 (#4..#7) 互不交错 ✓', 4]
      ]
    };
  }
  return {
    title: `PTO IR · ${f4Mode === 'wrong' ? '误算 512' : 'stride[1]=1024'}`,
    lang: 'pto',
    lines: [
      ['// 父矩阵 64x32 f32 NZ (strides=[2048,1024,256,16,1])', -1],
      [`// ① ${isC1Only ? 'Core 1 切下半 d2=2,3 (off=+512)' : 'Core 0 切上半 d2=0,1 (off=0)'}`, 0],
      ['%part = pto.partition_view %tv,', 0],
      [`    offsets = [0, 0, ${isC1Only ? '2' : '0'}, 0, 0], sizes = [1, 2, 2, 16, 16]`, 0],
      [f4Mode === 'wrong' ? '// ② ❌ 丢弃父 stride[1]，误按 d2=2 重算 512!' : '// ② ✅ 保留父 stride[1]=1024 编入 Xm[63:32]', 1],
      ['// ③ L0C -> GM FixPipe 写回第 0 列块', 2],
      ['pto.tstore ins(%acc) outs(%part)', 2],
      [f4Mode === 'wrong' ? '// ④ 写头仅跳 +512 → 直接撞进 Core 1 (#2,#3)!' : '// ④ 写头跳 +1024 → 精准跨过相邻核砖块!', 3],
      [f4Mode === 'wrong' ? '// ⑤ 💥 #2,#3 被覆写，#4,#5 漏写！' : '// ⑤ ✅ 双核各自精准落盘，零冲突！', 4]
    ]
  };
}

function getF4BrickStates(step) {
  const bState = Array(8).fill('idle');
  const showC0 = f4Core === 'both' || f4Core === 'c0';
  const showC1 = f4Core === 'both' || f4Core === 'c1';
  if (f4Mode === 'correct') {
    if (step >= 2) {
      if (showC0) { bState[0] = 'ok0'; bState[1] = 'ok0'; }
      if (showC1) { bState[2] = 'ok1'; bState[3] = 'ok1'; }
    }
    if (step >= 4) {
      if (showC0) { bState[4] = 'ok0'; bState[5] = 'ok0'; if (!showC1) { bState[2] = 'safe'; bState[3] = 'safe'; } }
      if (showC1) { bState[6] = 'ok1'; bState[7] = 'ok1'; if (!showC0) { bState[4] = 'safe'; bState[5] = 'safe'; } }
    }
  } else if (f4Mode === 'wrong') {
    if (step >= 2) {
      if (showC0) { bState[0] = 'ok0'; bState[1] = 'ok0'; }
      if (showC1) { bState[2] = 'ok1'; bState[3] = 'ok1'; }
    }
    if (step >= 4) {
      bState[2] = 'crash'; bState[3] = 'crash';
      bState[4] = 'miss'; bState[5] = 'miss';
      if (showC1) { bState[6] = 'ok1'; bState[7] = 'ok1'; }
    }
  } else {
    if (step >= 2) {
      if (showC0) { bState[0] = 'ok0'; bState[1] = 'ok0'; }
      if (showC1) { bState[4] = 'ok1'; bState[5] = 'ok1'; }
    }
    if (step >= 4) {
      if (showC0) { bState[2] = 'ok0'; bState[3] = 'ok0'; }
      if (showC1) { bState[6] = 'ok1'; bState[7] = 'ok1'; }
    }
  }
  return bState;
}

function updateF4ProbeLabel(step) {
  const lbl = document.getElementById('f4ProbeLbl');
  const info = document.getElementById('f4Info');
  const probe = f4HoverBrick >= 0 ? f4HoverBrick : f4PinnedBrick;
  if (probe < 0) {
    if (lbl) lbl.textContent = '悬停或点击砖块 #0~#7 查看核归属与字节偏移';
    if (info && F4_META[f4Mode]) info.innerHTML = F4_META[f4Mode].info;
    return;
  }
  const d1 = Math.floor(probe / 4), d2 = probe % 4;
  const off = probe * 256;
  const owner = f4Mode === 'colsplit' ? (probe < 4 ? 'Core 0' : 'Core 1') : ((probe === 0 || probe === 1 || probe === 4 || probe === 5) ? 'Core 0' : 'Core 1');
  const st = getF4BrickStates(step !== undefined ? step : 4)[probe];
  const stTxt = st === 'crash' ? '💥 被 Core 0 误跳 +512 覆写！' : (st === 'miss' ? '⚠️ 因误跳而漏写！' : (st === 'ok0' || st === 'ok1' ? `✅ 由 ${owner} 正确写回` : (st === 'safe' ? `🛡 ${owner} 数据完好未受干扰` : '待写回')));
  if (lbl) lbl.textContent = `砖 #${probe} (${owner}) · (d1=${d1},d2=${d2}) · off=${off} (${off * 4}B) · ${stTxt}`;
  if (info) {
    info.innerHTML = `<strong>砖块 <code>#${probe}</code> 探针详情（归属 <code>${owner}</code>）：</strong>位于 5D 坐标 <code>(d0=0, d1=${d1}, d2=${d2})</code>，一维 GM 起始偏移 <code>${off}</code> 元素（<code>${off * 4} B</code>）。当前状态：<strong>${stTxt}</strong>。`;
  }
}

function syncF4Meta() {
  const m = F4_META[f4Mode];
  if (!m) return;
  const sEl = document.getElementById('f4MetaShape');
  const stEl = document.getElementById('f4MetaStride');
  const oEl = document.getElementById('f4MetaOutcome');
  if (sEl) sEl.textContent = f4Core === 'c1' && f4Mode !== 'colsplit' ? 'Core 1: off=[0,0,2,0,0] (+512) · stride[1]=1024' : m.shape;
  if (stEl) { stEl.textContent = m.stride; stEl.className = 'fnz-metric-val ' + m.strideCls; }
  if (oEl) { oEl.textContent = m.outcome; oEl.className = 'fnz-metric-val ' + m.outcomeCls; }
  document.querySelectorAll('[data-f4-step]').forEach(b => {
    const v = b.getAttribute('data-f4-step');
    b.classList.toggle('active', f4LockStep === null ? v === 'auto' : v === String(f4LockStep));
  });
  if (f4CodePanel) {
    f4CodePanel.render(getF4CodeDef());
    f4CodePanel.syncStep(f4LockStep !== null ? f4LockStep : Math.max(0, f4LastAutoStep));
  }
  updateF4ProbeLabel(f4LockStep !== null ? f4LockStep : Math.max(0, f4LastAutoStep));
}

function drawF4(ctx, t) {
  const th = T();
  drawGridBg(ctx, F4_W, F4_H);

  const totalDur = F4_STEP_DUR * 5;
  const ct = t % totalDur;
  const step = f4LockStep !== null ? f4LockStep : Math.floor(ct / F4_STEP_DUR);
  const localU = f4LockStep !== null ? ((t * 0.55) % 1) : (ct - step * F4_STEP_DUR) / F4_STEP_DUR;
  if (f4LockStep === null && step !== f4LastAutoStep) {
    f4LastAutoStep = step;
    if (f4HoverBrick < 0 && f4PinnedBrick < 0) updateF4ProbeLabel(step);
  }
  if (f4CodePanel) f4CodePanel.syncStep(step);

  const probe = f4HoverBrick >= 0 ? f4HoverBrick : f4PinnedBrick;
  const showC0 = f4Core === 'both' || f4Core === 'c0';
  const showC1 = f4Core === 'both' || f4Core === 'c1';

  txt(ctx, 'SIM F4 · 多核分块切分与 FixPipe 写回步长轨迹（悬停/点砖块 #0~#7 联动查偏移）', 22, 22, th.blueText, 11.6, 'left', '800', true);
  const modeTag = {
    correct: `步骤 ${step + 1}/5 · 父 stride[1] = 1024`,
    wrong: `步骤 ${step + 1}/5 · ⚠️ 误算紧凑步长 512`,
    colsplit: `步骤 ${step + 1}/5 · 按列切 d1 = 1 连续写`
  }[f4Mode];
  txt(ctx, modeTag, F4_W - 22, 22, f4Mode === 'wrong' ? th.rose : th.green, 10.4, 'right', '800', true);

  // ================= TOP LAYER: 3-STAGE PIPELINE =================
  const nY = 42, nW = 264, nH = 84;
  const n0 = { x: 20, y: nY, w: nW, h: nH };
  const n1 = { x: 328, y: nY, w: nW, h: nH };
  const n2 = { x: 636, y: nY, w: nW, h: nH };

  const s1Active = step >= 0;
  const s2Active = step >= 1;
  const s3Active = step >= 2;

  // Node 0: Partition View
  rrect(ctx, n0.x, n0.y, n0.w, n0.h, 11, s1Active ? th.blueFill : th.panel, s1Active ? th.blue : th.panelBorder, step === 0 ? 2.2 : 1.5);
  txt(ctx, '1. 逻辑分区 (partition_view)', n0.x + n0.w / 2, n0.y + 22, th.blueText, 11.4, 'center', '800', true);
  txt(ctx, f4Mode === 'colsplit' ? 'shape = [1, 1, 4, 16, 16]' : 'shape = [1, 2, 2, 16, 16]', n0.x + n0.w / 2, n0.y + 46, th.ink, 10.6, 'center', '700', true);
  txt(ctx, f4Core === 'c1' ? 'Core 1 基址 +512 · 保留 stride[1]=1024' : '父视图保留 stride[1] = 1024', n0.x + n0.w / 2, n0.y + 66, th.blue, 9.8, 'center', '700', true);

  // Node 1: Stride Encoding
  let n1Col = th.panelBorder, n1Fill = th.panel, n1Title = '2. 列块步长编码', n1L1 = '待解析...', n1L2 = '';
  if (f4Mode === 'correct') {
    n1Title = '2. 透传父列块步长';
    if (s2Active) { n1Col = th.green; n1Fill = th.greenFill; n1L1 = 'dst_stride = stride[1] = 1024 ✅'; n1L2 = '编入硬件寄存器 Xm[63:32]'; }
  } else if (f4Mode === 'wrong') {
    n1Title = '2. 误按子块重算步长';
    if (s2Active) { n1Col = th.rose; n1Fill = th.roseFill; n1L1 = '丢弃 1024 → 重算 2×256 = 512 ❌'; n1L2 = '忽略了中间夹着的 Core 1 砖块'; }
  } else {
    n1Title = '2. 单列块模式 (d1 = 1)';
    if (s2Active) { n1Col = th.blue; n1Fill = th.blueFill; n1L1 = '仅 1 个列块，顺序连续写 ✅'; n1L2 = '无需跨列跳转，不依赖 stride[1]'; }
  }
  rrect(ctx, n1.x, n1.y, n1.w, n1.h, 11, n1Fill, n1Col, step === 1 ? 2.2 : (s2Active ? 1.7 : 1.2));
  txt(ctx, n1Title, n1.x + n1.w / 2, n1.y + 22, s2Active ? th.ink : th.muted, 11.2, 'center', '800', true);
  txt(ctx, n1L1, n1.x + n1.w / 2, n1.y + 46, s2Active ? n1Col : th.muted, 10.6, 'center', '800', true);
  if (n1L2) txt(ctx, n1L2, n1.x + n1.w / 2, n1.y + 66, th.ink2, 9.6, 'center', '600', true);

  // Node 2: Hardware execution
  let n2Col = th.panelBorder, n2Fill = th.panel, n2Title = '3. FixPipe 硬件写回', n2L1 = '待命...', n2L2 = '';
  if (f4Mode === 'correct') {
    if (s3Active) {
      n2Col = th.green; n2Fill = th.greenFill;
      n2L1 = step >= 4 ? '✅ 双核精准落盘零冲突！' : (step === 3 ? '跳 +1024 跨过相邻核砖块' : 'Xm[63:32] = dstStride = 1024');
      n2L2 = step >= 4 ? 'C0:#0,#1/#4,#5 · C1:#2,#3/#6,#7' : '正在执行 FixPipe 写回...';
    }
  } else if (f4Mode === 'wrong') {
    if (s3Active) {
      n2Col = step >= 3 ? th.rose : th.blue;
      n2Fill = step >= 3 ? th.roseFill : th.blueFill;
      n2L1 = step >= 4 ? '💥 Core 0 覆写 Core 1 (#2,#3)!' : 'Xm[63:32] = dstStride = 512';
      n2L2 = step >= 4 ? '且 Core 0 的 #4,#5 彻底漏写' : '写完 #0,#1 后仅跳 +512';
    }
  } else {
    if (s3Active) {
      n2Col = th.green; n2Fill = th.greenFill;
      n2L1 = step >= 4 ? '✅ 双核各自连续写满 4 砖' : '顺序写出单列块';
      n2L2 = 'C0:#0..#3 与 C1:#4..#7 完全隔离';
    }
  }
  rrect(ctx, n2.x, n2.y, n2.w, n2.h, 11, n2Fill, n2Col, step >= 2 ? 2.0 : 1.2);
  txt(ctx, n2Title, n2.x + n2.w / 2, n2.y + 22, th.ink, 11.2, 'center', '800', true);
  txt(ctx, n2L1, n2.x + n2.w / 2, n2.y + 46, n2Col === th.panelBorder ? th.muted : n2Col, 10.6, 'center', '800', true);
  if (n2L2) txt(ctx, n2L2, n2.x + n2.w / 2, n2.y + 66, th.ink2, 9.6, 'center', '600', true);

  drawArrow(ctx, n0.x + n0.w + 2, n0.y + n0.h / 2, n1.x - 4, n1.y + n1.h / 2, th.blue, 2.2);
  if (step === 0) drawPacket(ctx, { x: n0.x + n0.w, y: n0.y + n0.h / 2 }, { x: (n0.x + n0.w + n1.x) / 2, y: n0.y + 18 }, { x: n1.x, y: n1.y + n1.h / 2 }, localU, th.blue, 'IR');
  drawArrow(ctx, n1.x + n1.w + 2, n1.y + n1.h / 2, n2.x - 4, n2.y + n2.h / 2, f4Mode === 'wrong' ? th.rose : th.green, 2.2);
  if (step === 1) drawPacket(ctx, { x: n1.x + n1.w, y: n1.y + n1.h / 2 }, { x: (n1.x + n1.w + n2.x) / 2, y: n1.y + 18 }, { x: n2.x, y: n2.y + n2.h / 2 }, localU, f4Mode === 'wrong' ? th.rose : th.green, f4Mode === 'wrong' ? '512' : '1024');

  // ================= BOTTOM LAYER: 2D SPLIT (LEFT) + 1D GM (RIGHT) =================
  const lp = { x: 20, y: 144, w: 280, h: 300 };
  const rp = { x: 316, y: 144, w: 584, h: 300 };
  rrect(ctx, lp.x, lp.y, lp.w, lp.h, 12, th.panel, th.panelBorder, 1.3);
  rrect(ctx, rp.x, rp.y, rp.w, rp.h, 12, th.panel, th.panelBorder, 1.3);

  txt(ctx, f4Mode === 'colsplit' ? '2D 切分：按列切 d1 (2→1)' : '2D 切分：多核按行切 d2 (4→2)', lp.x + 14, lp.y + 20, th.ink, 11.4, 'left', '800');
  txt(ctx, 'GM 一维显存条与 FixPipe 写头跳跃轨迹', rp.x + 14, rp.y + 20, th.ink, 11.4, 'left', '800');

  const bState = getF4BrickStates(step);
  const stateColors = st => {
    if (st === 'ok0') return { fill: th.greenFill, stroke: th.green, tc: th.greenText, lw: 2.0 };
    if (st === 'ok1') return { fill: th.violetFill, stroke: th.violet, tc: th.violetText, lw: 2.0 };
    if (st === 'crash') return { fill: th.roseFill, stroke: th.rose, tc: th.roseText, lw: 2.4 };
    if (st === 'miss') return { fill: th.amberFill, stroke: th.amber, tc: th.amberText, lw: 1.9 };
    if (st === 'safe') return { fill: th.tealFill, stroke: th.teal, tc: th.tealText, lw: 1.6 };
    return { fill: th.panel2, stroke: th.panelBorder, tc: th.ink2, lw: 1.1 };
  };

  // Left 2D Partition Diagram
  const ox2 = lp.x + 24, oy2 = lp.y + 52, bw2 = 108, bh2 = 42, gx2 = 16, gy2 = 9;
  ctx.save();
  ctx.setLineDash([5, 3]);
  if (f4Mode === 'colsplit') {
    rrect(ctx, ox2 - 7, oy2 - 20, bw2 + 14, 4 * bh2 + 3 * gy2 + 30, 9, null, showC0 ? th.blue : th.panelBorder, showC0 ? 1.8 : 1.1);
    rrect(ctx, ox2 + bw2 + gx2 - 7, oy2 - 20, bw2 + 14, 4 * bh2 + 3 * gy2 + 30, 9, null, showC1 ? th.violet : th.panelBorder, showC1 ? 1.8 : 1.1);
    ctx.setLineDash([]);
    txt(ctx, 'Core 0 (d1=0)', ox2 + bw2 / 2, oy2 - 9, showC0 ? th.blue : th.muted, 9.6, 'center', '800');
    txt(ctx, 'Core 1 (d1=1)', ox2 + bw2 + gx2 + bw2 / 2, oy2 - 9, showC1 ? th.violet : th.muted, 9.6, 'center', '800');
  } else {
    const halfH = 2 * bh2 + gy2;
    rrect(ctx, ox2 - 8, oy2 - 18, 2 * bw2 + gx2 + 16, halfH + 26, 9, null, showC0 ? th.blue : th.panelBorder, showC0 ? 1.8 : 1.1);
    const c1Top = oy2 + halfH + 16;
    rrect(ctx, ox2 - 8, c1Top, 2 * bw2 + gx2 + 16, halfH + 26, 9, null, showC1 ? th.violet : th.panelBorder, showC1 ? 1.8 : 1.1);
    ctx.setLineDash([]);
    txt(ctx, 'Core 0 负责上半 (d2=0,1)', lp.x + lp.w / 2, oy2 - 8, showC0 ? th.blue : th.muted, 9.6, 'center', '800');
    txt(ctx, 'Core 1 负责下半 (d2=2,3 · +512)', lp.x + lp.w / 2, c1Top + 10, showC1 ? th.violet : th.muted, 9.4, 'center', '800');
  }
  ctx.restore();

  for (let i = 0; i < 8; i++) {
    const c = Math.floor(i / 4), r = i % 4;
    const extraY = (f4Mode !== 'colsplit' && r >= 2) ? 25 : 0;
    const x = ox2 + c * (bw2 + gx2), y = oy2 + r * (bh2 + gy2) + extraY;
    const sc = stateColors(bState[i]);
    const isP = probe === i;
    ctx.save();
    if (probe >= 0 && !isP) ctx.globalAlpha = 0.45;
    rrect(ctx, x, y, bw2, bh2, 7, isP ? th.tealFill : sc.fill, isP ? th.teal : sc.stroke, isP ? 2.5 : sc.lw);
    const badge = bState[i] === 'crash' ? ' 💥覆写' : (bState[i] === 'miss' ? ' ⚠漏写' : ((bState[i] === 'ok0' || bState[i] === 'ok1') ? ' ✓' : ''));
    txt(ctx, `#${i}${badge}`, x + bw2 / 2, y + 15, isP ? th.tealText : sc.tc, 11, 'center', '800', true);
    txt(ctx, `off ${i * 256}`, x + bw2 / 2, y + 31, th.muted, 8.8, 'center', '600', true);
    ctx.restore();
  }

  // Right 1D GM Strip (8 bricks)
  const bw1 = 63, bh1 = 64, gx1 = 6;
  const ox1 = rp.x + (rp.w - (8 * bw1 + 7 * gx1)) / 2;
  const oy1 = rp.y + 178;
  const cx1 = i => ox1 + i * (bw1 + gx1) + bw1 / 2;

  for (let i = 0; i < 8; i++) {
    const x = ox1 + i * (bw1 + gx1);
    const sc = stateColors(bState[i]);
    const isP = probe === i;
    const owner = f4Mode === 'colsplit' ? (i < 4 ? 'C0' : 'C1') : ((i === 0 || i === 1 || i === 4 || i === 5) ? 'C0' : 'C1');
    ctx.save();
    if (probe >= 0 && !isP) ctx.globalAlpha = 0.45;
    rrect(ctx, x, oy1, bw1, bh1, 7, isP ? th.tealFill : sc.fill, isP ? th.teal : sc.stroke, isP ? 2.5 : sc.lw);
    txt(ctx, `#${i}`, x + bw1 / 2, oy1 + 17, isP ? th.tealText : sc.tc, 12.2, 'center', '800', true);
    txt(ctx, owner, x + bw1 / 2, oy1 + 35, owner === 'C0' ? th.blue : th.violet, 9.6, 'center', '800', true);
    const tag = bState[i] === 'crash' ? '💥覆盖' : (bState[i] === 'miss' ? '⚠漏写' : (bState[i] === 'safe' ? '🛡完好' : ((bState[i] === 'ok0' || bState[i] === 'ok1') ? '已写✓' : '')));
    if (tag) txt(ctx, tag, x + bw1 / 2, oy1 + 52, isP ? th.tealText : sc.tc, 8.6, 'center', '700');
    ctx.restore();
    txt(ctx, String(i * 256), x + bw1 / 2, oy1 + bh1 + 14, th.muted, 9.2, 'center', '600', true);
  }

  const c0Col0X = (cx1(0) + cx1(1)) / 2;
  const c1Col0X = (cx1(2) + cx1(3)) / 2;
  const c0Col1X = (cx1(4) + cx1(5)) / 2;
  const c1Col1X = (cx1(6) + cx1(7)) / 2;
  const headY = oy1 - 24;

  const drawWriteHead = (hx, hy, label, bgCol) => {
    const hw = 104, hh = 22;
    rrect(ctx, hx - hw / 2, hy - hh / 2, hw, hh, 6, bgCol, null, 0);
    txt(ctx, label, hx, hy + 0.5, '#ffffff', 9.2, 'center', '800');
    ctx.beginPath();
    ctx.moveTo(hx - 5.5, hy + hh / 2);
    ctx.lineTo(hx + 5.5, hy + hh / 2);
    ctx.lineTo(hx, hy + hh / 2 + 7);
    ctx.closePath();
    ctx.fillStyle = bgCol;
    ctx.fill();
  };

  if (f4Mode === 'correct') {
    const jumpU = step < 3 ? 0 : (step === 3 ? localU : 1);
    if (showC0 && step >= 2) {
      if (step === 2) {
        drawWriteHead(c0Col0X, headY, 'Core0 写 #0,#1', th.blue);
      } else {
        const p0 = { x: c0Col0X, y: headY - 11 };
        const p2 = { x: c0Col1X, y: headY - 11 };
        const p1 = { x: (p0.x + p2.x) / 2, y: rp.y + 42 };
        fnzStrokeCurve(ctx, p0, p1, p2, th.green, 1.5, true, 1);
        fnzStrokeCurve(ctx, p0, p1, p2, th.green, 2.7, false, Math.max(0.15, jumpU));
        drawWriteHead(lerp(c0Col0X, c0Col1X, easeInOut(jumpU)), headY, step >= 4 ? 'C0 ✅ #4,#5' : 'C0 跳 +1024', th.green);
        fnzPillBadge(ctx, (p0.x + p2.x) / 2, rp.y + 52, 'C0: +1024 跨过 #2,#3 ✅', th.green, th.greenFill, 174, 21);
        if (step >= 4) drawRipple(ctx, c0Col1X, oy1 + 26, localU, th.green);
      }
    }
    if (showC1 && step >= 2) {
      if (step === 2) {
        drawWriteHead(c1Col0X, headY - (showC0 ? 30 : 0), 'Core1 写 #2,#3', th.violet);
      } else {
        const p0 = { x: c1Col0X, y: headY - 11 };
        const p2 = { x: c1Col1X, y: headY - 11 };
        const p1 = { x: (p0.x + p2.x) / 2, y: rp.y + 84 };
        fnzStrokeCurve(ctx, p0, p1, p2, th.violet, 1.5, true, 1);
        fnzStrokeCurve(ctx, p0, p1, p2, th.violet, 2.5, false, Math.max(0.15, jumpU));
        drawWriteHead(lerp(c1Col0X, c1Col1X, easeInOut(jumpU)), headY - (showC0 ? 28 : 0), step >= 4 ? 'C1 ✅ #6,#7' : 'C1 跳 +1024', th.violet);
        fnzPillBadge(ctx, (p0.x + p2.x) / 2 + 12, rp.y + 92, 'C1: +1024 跨过 #4,#5 ✅', th.violet, th.violetFill, 174, 21);
        if (step >= 4) drawRipple(ctx, c1Col1X, oy1 + 26, localU, th.violet);
      }
    }
    txt(ctx, 'FixPipe 寄存器：Xm = (1024 << 32) | (32 << 16) | (32 << 4) = 4398048608768', rp.x + rp.w / 2, rp.y + 281, th.greenText, 10, 'center', '700', true);
  } else if (f4Mode === 'wrong') {
    const jumpU = step < 3 ? 0 : (step === 3 ? localU : 1);
    if (step === 2) {
      drawWriteHead(c0Col0X, headY, 'Core0 写 #0,#1', th.blue);
      if (showC1) drawWriteHead(c1Col0X, headY - 28, 'Core1 写 #2,#3', th.violet);
    } else if (step >= 3) {
      const p0 = { x: c0Col0X, y: headY - 11 };
      const p2 = { x: c1Col0X, y: headY - 11 };
      const p1 = { x: (p0.x + p2.x) / 2, y: rp.y + 52 };
      fnzStrokeCurve(ctx, p0, p1, p2, th.rose, 2.8, false, jumpU);
      drawWriteHead(lerp(c0Col0X, c1Col0X, easeInOut(jumpU)), headY, step >= 4 ? '💥误落 #2,#3!' : 'C0 误跳 +512', th.rose);
      if (jumpU > 0.3) fnzPillBadge(ctx, (p0.x + p2.x) / 2 + 34, rp.y + 62, 'Core 0 误跳 +512 → 直接覆盖 Core 1 (#2,#3)! 💥', th.rose, th.roseFill, 290, 23);
      if (step >= 4) drawRipple(ctx, c1Col0X, oy1 + 26, localU, th.rose);
    }
    txt(ctx, '误用紧凑公式：d2×16×C0 = 2×16×16 = 512  ≠  真实父 stride[1] = 1024', rp.x + rp.w / 2, rp.y + 281, th.roseText, 10, 'center', '700', true);
  } else {
    const sweepU = step < 2 ? 0 : (step === 2 ? localU * 0.5 : (step === 3 ? 0.5 + localU * 0.5 : 1));
    if (showC0) {
      drawArrow(ctx, cx1(0), rp.y + 104, cx1(3), rp.y + 104, th.green, 2.5);
      fnzPillBadge(ctx, (cx1(0) + cx1(3)) / 2, rp.y + 66, 'C0 顺序写 #0→#3 (连续)', th.green, th.greenFill, 178, 22);
      if (step >= 2) drawWriteHead(lerp(cx1(0), cx1(3), easeInOut(sweepU)), headY, 'Core0 顺序写', th.green);
    }
    if (showC1) {
      drawArrow(ctx, cx1(4), rp.y + 104, cx1(7), rp.y + 104, th.violet, 2.5);
      fnzPillBadge(ctx, (cx1(4) + cx1(7)) / 2, rp.y + 66, 'C1 顺序写 #4→#7 (连续)', th.violet, th.violetFill, 178, 22);
      if (step >= 2) drawWriteHead(lerp(cx1(4), cx1(7), easeInOut(sweepU)), headY, 'Core1 顺序写', th.violet);
    }
    txt(ctx, '按列切 d1 = 1 时，单核写回只有 1 个列块，全程连续不触发跨列 stride[1]', rp.x + rp.w / 2, rp.y + 281, th.greenText, 10, 'center', '700', true);
  }

  // Clickable bottom 5-step bar
  drawCanvasStepBar(ctx, 454, F4_W, F4_STEPS_META, step, localU, f4Mode === 'wrong' ? th.rose : th.teal, f4Mode === 'wrong' ? th.roseFill : th.tealFill, f4Mode === 'wrong' ? th.roseText : th.tealText, { padX: 20, h: 38, hoverId: f4Hover, lockedStep: f4LockStep });
  drawStageNote(ctx, '交互提示：悬停/点击砖块 #0~#7 查看多核归属与偏移，点击顶部流水卡片、底部步骤条或右侧代码行跳阶段', th.muted);

  // Hover halo on top pipeline cards
  getF4LayoutBoxes().forEach(b => {
    if (b.id && b.id.startsWith('f4_pipe') && b.id === f4Hover) {
      drawInteractiveBoxHalo(ctx, b, b.colorKey === 'rose' ? th.rose : (b.colorKey === 'green' ? th.green : th.blue), false, true);
    }
  });
}

// =========================================================================
// PAGE BOOTSTRAP + STANDARD IR / HARDWARE REGISTER REFERENCE + CMD+K CHROME
// =========================================================================
document.addEventListener('DOMContentLoaded', () => {
  // --- Init SIM F1 ---
  const cF1Entry = initCanvas('cF1', F1_W, F1_H, drawF1);
  if (cF1Entry) {
    visObs.observe(cF1Entry.el);
    bindSimControls('cF1', { pauseId: 'pauseF1', speedGroup: true });

    const setF1StepManual = step => {
      f1Auto = false;
      f1Step = step;
      f1PinnedBrick = -1;
      const autoBtn = document.getElementById('f1AutoBtn');
      if (autoBtn) { autoBtn.textContent = '↻ 自动步进: 关'; autoBtn.classList.remove('active'); }
      syncF1Ui(f1Step);
      updateF1ProbeLabel();
      redrawAllCanvases();
    };

    document.querySelectorAll('[data-f1-step]').forEach(btn => {
      btn.addEventListener('click', () => setF1StepManual(parseInt(btn.getAttribute('data-f1-step'), 10)));
    });
    document.querySelectorAll('[data-f1-chip]').forEach(btn => {
      btn.addEventListener('click', () => {
        const ci = parseInt(btn.getAttribute('data-f1-chip'), 10);
        const chipToStep = [0, 3, 2, 1, 1];
        setF1StepManual(chipToStep[ci] || 0);
      });
    });
    const autoBtn = document.getElementById('f1AutoBtn');
    if (autoBtn) {
      autoBtn.addEventListener('click', () => {
        f1Auto = !f1Auto;
        autoBtn.textContent = f1Auto ? '↻ 自动步进: 开' : '↻ 自动步进: 关';
        autoBtn.classList.toggle('active', f1Auto);
        if (f1Auto) {
          cF1Entry.t = f1Step * F1_STEP_DURATION;
          f1LastAutoIdx = f1Step;
        }
      });
    }

    const hitF1 = ev => {
      const rect = cF1Entry.el.getBoundingClientRect();
      const x = (ev.clientX - rect.left) * (F1_W / rect.width);
      const y = (ev.clientY - rect.top) * (F1_H / rect.height);
      for (const b of [...F1_RECTS.b2d, ...F1_RECTS.b1d]) {
        if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.idx;
      }
      return -1;
    };
    cF1Entry.el.addEventListener('mousemove', ev => {
      const idx = hitF1(ev);
      if (idx !== f1HoverBrick) {
        f1HoverBrick = idx;
        updateF1ProbeLabel();
        redrawAllCanvases();
      }
    });
    cF1Entry.el.addEventListener('mouseleave', () => {
      if (f1HoverBrick !== -1) {
        f1HoverBrick = -1;
        updateF1ProbeLabel();
        redrawAllCanvases();
      }
    });
    cF1Entry.el.addEventListener('click', ev => {
      const idx = hitF1(ev);
      f1PinnedBrick = (idx >= 0 && f1PinnedBrick !== idx) ? idx : -1;
      updateF1ProbeLabel();
      redrawAllCanvases();
    });

    syncF1Ui(0);
    updateF1ProbeLabel();
  }

  // --- Init SIM F2 ---
  if (initCanvas('cF2', F2_W, F2_H, drawF2)) {
    visObs.observe(document.getElementById('cF2'));
    bindSimControls('cF2', {
      pauseId: 'pauseF2', speedGroup: true, modeAttr: 'data-f2-mode',
      onMode: val => {
        f2Mode = val;
        f2HoverCoord = null;
        f2PinnedCoord = null;
        const info = document.getElementById('f2Info');
        if (info) info.innerHTML = F2_INFOS[val] || '';
        updateF2ProbeLabel();
      }
    });
    attachCanvasInteractive('cF2', F2_W, F2_H, getF2Boxes, {
      onHover: hit => {
        f2HoverCoord = hit ? { r: hit.r, c: hit.c } : null;
        updateF2ProbeLabel();
      },
      onClick: hit => {
        if (!hit) {
          f2PinnedCoord = null;
        } else if (f2PinnedCoord && f2PinnedCoord.r === hit.r && f2PinnedCoord.c === hit.c) {
          f2PinnedCoord = null;
        } else {
          f2PinnedCoord = { r: hit.r, c: hit.c };
        }
        updateF2ProbeLabel();
      }
    });
    updateF2ProbeLabel();
  }

  // --- Init SIM F3 ---
  if (initCanvas('cF3', F3_W, F3_H, drawF3)) {
    visObs.observe(document.getElementById('cF3'));
    bindSimControls('cF3', { pauseId: 'pauseF3' });
    document.querySelectorAll('[data-f3-path]').forEach(btn => {
      btn.addEventListener('click', () => {
        f3Path = btn.getAttribute('data-f3-path');
        f3Sel = null;
        document.querySelectorAll('[data-f3-path]').forEach(b => b.classList.toggle('active', b === btn));
        rebuildF3CaseButtons();
        redrawAllCanvases();
      });
    });
    attachCanvasInteractive('cF3', F3_W, F3_H, getF3Boxes, {
      onHover: hit => { f3Hover = hit ? hit.id : null; },
      onClick: hit => {
        if (!hit) {
          f3Sel = null;
          syncF3Readout();
          return;
        }
        if (hit.action === 'toggle_cs') {
          f3Sel = null;
          if (f3Case === 'f32_c16') f3Case = 'f32_c8';
          else if (f3Case === 'f32_c8') f3Case = 'f32_c16';
          else if (f3Case === 'i32_c16') f3Case = 'i32_c8';
          else if (f3Case === 'i32_c8') f3Case = 'i32_c16';
          else f3Case = 'f32_c8';
          rebuildF3CaseButtons();
          return;
        }
        if (hit.action === 'toggle_pq') {
          f3Sel = null;
          f3Case = (f3Case === 'f32_f16') ? 'f32_c16' : 'f32_f16';
          rebuildF3CaseButtons();
          return;
        }
        f3Sel = (f3Sel === hit.id) ? null : hit.id;
        const iEl = document.getElementById('f3Info');
        if (iEl) {
          if (f3Sel && hit.desc) iEl.innerHTML = hit.desc;
          else syncF3Readout();
        }
      }
    });
    rebuildF3CaseButtons();
  }

  // --- Init SIM F4 ---
  const cF4Entry = initCanvas('cF4', F4_W, F4_H, drawF4);
  if (cF4Entry) {
    visObs.observe(cF4Entry.el);
    initDraggableSimSplit('f4Split', 'ptoas-fnz-split-f4', 62);
    f4CodePanel = createSyncCodePanel({
      bodyId: 'f4CodeBody',
      titleId: 'f4CodeTitle',
      copyId: 'f4CodeCopy',
      onSelectStep: st => {
        f4LockStep = st;
        f4PinnedBrick = -1;
        syncF4Meta();
      }
    });

    bindSimControls('cF4', {
      pauseId: 'pauseF4', speedGroup: true, modeAttr: 'data-f4-mode',
      onMode: val => {
        f4Mode = val;
        f4PinnedBrick = -1;
        syncF4Meta();
      }
    });
    document.querySelectorAll('[data-f4-core]').forEach(btn => {
      btn.addEventListener('click', () => {
        f4Core = btn.getAttribute('data-f4-core') || 'both';
        document.querySelectorAll('[data-f4-core]').forEach(b => b.classList.toggle('active', b === btn));
        syncF4Meta();
        redrawAllCanvases();
      });
    });
    document.querySelectorAll('[data-f4-lang]').forEach(btn => {
      btn.addEventListener('click', () => {
        f4Lang = btn.getAttribute('data-f4-lang') || 'pto';
        document.querySelectorAll('[data-f4-lang]').forEach(b => b.classList.toggle('active', b === btn));
        syncF4Meta();
      });
    });
    document.querySelectorAll('[data-f4-step]').forEach(btn => {
      btn.addEventListener('click', () => {
        const v = btn.getAttribute('data-f4-step');
        f4LockStep = v === 'auto' ? null : parseInt(v, 10);
        f4PinnedBrick = -1;
        syncF4Meta();
        redrawAllCanvases();
      });
    });
    document.getElementById('f4ReplayBtn')?.addEventListener('click', () => {
      f4LockStep = null;
      f4PinnedBrick = -1;
      cF4Entry.t = 0;
      cF4Entry.paused = false;
      const pb = document.getElementById('pauseF4');
      if (pb) { pb.textContent = '⏸ 暂停'; pb.classList.remove('active'); }
      syncF4Meta();
      redrawAllCanvases();
    });

    attachCanvasInteractive('cF4', F4_W, F4_H, getF4LayoutBoxes, {
      onHover: hit => {
        f4Hover = hit ? hit.id : null;
        f4HoverBrick = (hit && typeof hit.brickIdx === 'number') ? hit.brickIdx : -1;
        updateF4ProbeLabel(f4LockStep !== null ? f4LockStep : Math.max(0, f4LastAutoStep));
      },
      onClick: hit => {
        if (!hit) {
          f4PinnedBrick = -1;
          updateF4ProbeLabel(f4LockStep !== null ? f4LockStep : Math.max(0, f4LastAutoStep));
          return;
        }
        if (typeof hit.brickIdx === 'number') {
          f4PinnedBrick = (f4PinnedBrick === hit.brickIdx) ? -1 : hit.brickIdx;
          updateF4ProbeLabel(f4LockStep !== null ? f4LockStep : Math.max(0, f4LastAutoStep));
        } else if (typeof hit.stepIdx === 'number') {
          f4LockStep = (f4LockStep === hit.stepIdx) ? null : hit.stepIdx;
          f4PinnedBrick = -1;
          syncF4Meta();
        }
      }
    });
    syncF4Meta();
  }

  // --- Chrome, Code Blocks & Cmd+K ---
  initPageChrome({
    chapters: [
      { type: 'ch', title: '01 · 2D 矩阵折成 5D NZ 分形', sub: '64×32 → [1,2,4,16,16] 五步拆解与交互地址探针 (SIM F1)', href: '#sec-5d' },
      { type: 'ch', title: '02 · NZ vs ZZ 与 stride 方向', sub: '外 N 内 Z vs 外 Z 内 Z、stride[1]/stride[2] 方向对照 (SIM F2)', href: '#sec-nz-zz' },
      { type: 'ch', title: '03 · C0=8/16 与 Channel Split', sub: '32B 普通 DMA vs L0C 16×16 分形、FP32 拆列与 INT32 限制 (SIM F3)', href: '#sec-c0' },
      { type: 'ch', title: '04 · 多核切分与 stride[1] 原理', sub: '按行切 d2 保留父步长 vs 误用紧凑步长 vs 按列切 d1 (SIM F4)', href: '#sec-case' },
      { type: 'ch', title: '05 · IR 写法、寄存器与自查清单', sub: '5D NZ PTO IR · FixPipe Xm/Xt 位域编码 · 核心自查表', href: '#sec-code' }
    ],
    crossPages: [
      { type: 'page', title: '昇腾 · 多卡通信与卸载引擎精解（A3 / A5）', sub: 'AIV / SDMA / URMA / RDMA / CCU · SMMU 寻址 · A5 灵衢与片上 MS 融合', href: '../comm/', pillCls: 'pill-ascend', pillText: 'A3 / A5 共有' },
      { type: 'page', title: '昇腾 A5 · MX 微缩放分组量化精解', sub: 'Group-of-32 · axis1 / axis0 · E8M0 & scaling · 8 组（16B）读窗', href: '../a5/mx-quant/', pillCls: 'pill-vpto', pillText: 'A5 独有' },
      { type: 'page', title: '返回：Ascend EmitC 完整指南', sub: 'A2/A3/A5 架构动图 · PlanMemory · InsertSync · 118 Ops', href: '../', pillCls: 'pill-ascend', pillText: '昇腾 A3/A5' },
      { type: 'page', title: '昇腾 · Ascend VPTO 原生后端（待更新）', sub: 'VPTO 专题内容待更新，敬请期待', href: '../../vpto/', pillCls: 'pill-vpto', pillText: '待更新' },
      { type: 'page', title: '返回：总览页', sub: '昇腾 (A3/A5/VPTO) · WSE (Linx/pyCircuit) · Agentic Chip Design', href: '../../', pillCls: 'pill-slate', pillText: '总览' },
      { type: 'page', external: true, title: 'WSE · Linx Backend 🔒', sub: '独立私有托管站 · GitHub OAuth 权限校验', href: LINX_PRIVATE_SITE_URL, pillCls: 'pill-linx', pillText: 'WSE 私有站' },
      { type: 'page', external: true, title: 'WSE · pyCircuit 🔒', sub: '独立私有托管站 · GitHub OAuth 权限校验（与 Linx 同门禁）', href: PYCIRCUIT_PRIVATE_SITE_URL, pillCls: 'pill-pycircuit', pillText: 'WSE 私有站' },
      { type: 'page', title: 'Agentic Chip Design（暂时入口）', sub: 'AI Agent 驱动芯片设计专题 · 内容待补充', href: '../../agentic-chip-design/', pillCls: 'pill-agentic', pillText: 'Agentic' },
      { type: 'page', title: '术语大全（58 条核心词条）', sub: '硬件存储 · 计算微架构 · 同步流水线 · 编译器 IR · 微缩放量化', href: '../../glossary/', pillCls: 'pill-green', pillText: '术语大全' },
      { type: 'page', title: '其他文档与资料索引', sub: 'PTOAS 186 篇原生文档在线阅读库', href: '../../docs/', pillCls: 'pill-slate', pillText: '其他文档' }
    ],
    codeBlocks: {
      codeFtoIr: {
        lang: 'pto',
        text: `// PTOAS IR 规范 NZ 视图：shape[4] 必须满足 C0 = 32 / sizeof(T)
// 同一张 64行 × 32列 f32 矩阵在 IR 规范 NZ 下为 C0 = 8（N1 = 4 列块）
// 5D shape = [1, 4, 4, 16, 8]，strides = [2048, 512, 128, 8, 1]
// （若为 f16 则 C0 = 16；f32/i32 的 C0 = 16 见右侧 pto-isa C++ FixPipe 模式）
%tv = pto.make_tensor_view %gm_ptr,
      shape = [%c1, %c4, %c4, %c16, %c8],
      strides = [%c2048, %c512, %c128, %c8, %c1]
      {layout = #pto.layout<nz>}
      : !pto.tensor_view<1x4x4x16x8xf32>

// Core 0 按行切出上半 32×32（d2: 4 -> 2）
// 子分区形状为 [1, 4, 2, 16, 8]，真实列块跨度 stride[1] 保持 512
%part = pto.partition_view %tv,
        offsets = [%c0, %c0, %c0, %c0, %c0],
        sizes   = [%c1, %c4, %c2, %c16, %c8]
        : !pto.tensor_view<1x4x4x16x8xf32>
       -> !pto.partition_tensor_view<1x4x2x16x8xf32>

// Vec (UB) -> GM NZ：TStoreVecNZ / TStoreUb2gmNz2nz 自动透传父 gStride1 = 512
%ub = pto.alloc_tile : !pto.tile_buf<vec, 32x32xf32>
pto.tstore ins(%ub : !pto.tile_buf<vec, 32x32xf32>)
           outs(%part : !pto.partition_tensor_view<1x4x2x16x8xf32>)`
      },
      codeHwReg: {
        lang: 'cpp',
        text: `// FixPipe L0C -> GM (NZ) 硬件指令描述符 Xm / Xt 关键位域（pto-isa C++）
// 1. 维度与跨列块步长 (Xm):
//    Xm[15:4]  = nSize     (本例 validCol = 32)
//    Xm[31:16] = mSize     (本例 validRow = 32)
//    Xm[63:32] = dstStride (须取父视图真实 gStride1；A2/A3 为 32B 块数 >> 3)
//    注意：当前 pto-isa TStoreAccNZ/TStoreAccNz2nz 默认按紧凑 d2*16*C0 计算，
//         多核按行切 d2 且 d1 > 1 时需按列切 d1、输出 ND 或显式写入 gStride1
uint32_t dstStride = static_cast<uint32_t>(gStride1); // 1024 (不可按 d2=2 算成 512)
uint64_t xmReg = ((static_cast<uint64_t>(nSize) & 0xfff) << 4)
               | ((static_cast<uint64_t>(mSize) & 0xffff) << 16)
               | ((static_cast<uint64_t>(dstStride) & 0xffffffff) << 32);

// 2. 通道拆列与随路转换控制位 (Xt):
//    Xt[15:0]  = srcStride      (L0C 源列块跨度)
//    Xt[29]    = quantPre[5]    (A5 扩展高位：(quantPre >> 5) & 0x1)
//    Xt[33:32] = unitFlagCtrl   (M <-> FIX 2-bit 硬件握手)
//    Xt[38:34] = quantPre[4:0]  (NoQuant=0, F322F16=1, F322BF16=16)
//    Xt[42]    = channelSplitEn (仅 f32->f32 且 C0==8 时置 1；i32 恒为 0)
uint64_t xtReg = srcStride
               | (static_cast<uint64_t>((quantPre >> 5) & 0x1) << 29)
               | (static_cast<uint64_t>(unitFlagCtrl & 0x3) << 32)
               | (static_cast<uint64_t>(quantPre & 0x1f) << 34)
               | (static_cast<uint64_t>(channelSplitEn & 0x1) << 42);

copy_matrix_cc_to_gm(dstAddr, srcAddr, xmReg, xtReg);`
      }
    }
  });
});
