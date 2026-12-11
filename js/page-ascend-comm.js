// Ascend Multi-Card Communication & Hardware Offload Engines Interactive Guide Controller
// 4 High-DPI Interactive Sims (SIM C1..C4) + Host/Device CCU Code + Cmd+K Chrome
'use strict';

const C1_W = 920, C1_H = 428;
const C2_W = 920, C2_H = 444;
const C3_W = 920, C3_H = 438;
const C4_W = 920, C4_H = 444;

// ---------- Polyline / Orthogonal Bus Helpers ----------
function polyLengths(pts) {
  const segs = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const dx = pts[i + 1].x - pts[i].x;
    const dy = pts[i + 1].y - pts[i].y;
    const len = Math.hypot(dx, dy);
    segs.push({ a: pts[i], b: pts[i + 1], len, start: total });
    total += len;
  }
  return { segs, total };
}

function pointOnPoly(pts, t) {
  const clamped = Math.max(0, Math.min(1, t));
  const { segs, total } = polyLengths(pts);
  if (total <= 0) return pts[0];
  const dist = clamped * total;
  for (const s of segs) {
    if (dist <= s.start + s.len || s === segs[segs.length - 1]) {
      const f = s.len > 0 ? Math.max(0, Math.min(1, (dist - s.start) / s.len)) : 0;
      return { x: lerp(s.a.x, s.b.x, f), y: lerp(s.a.y, s.b.y, f) };
    }
  }
  return pts[pts.length - 1];
}

function drawOrthoTrack(ctx, pts, active, activeColor, lw = 2.2, dashed = false) {
  const th = T();
  ctx.save();
  ctx.strokeStyle = active ? activeColor : th.panelBorder;
  ctx.fillStyle = active ? activeColor : th.panelBorder;
  ctx.lineWidth = active ? lw : Math.max(1.5, lw - 0.5);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (dashed) ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();
  ctx.setLineDash([]);

  const pPrev = pts[pts.length - 2];
  const pEnd = pts[pts.length - 1];
  const ang = Math.atan2(pEnd.y - pPrev.y, pEnd.x - pPrev.x);
  const hl = active ? 7.5 : 6;
  ctx.beginPath();
  ctx.moveTo(pEnd.x, pEnd.y);
  ctx.lineTo(pEnd.x - hl * Math.cos(ang - 0.45), pEnd.y - hl * Math.sin(ang - 0.45));
  ctx.lineTo(pEnd.x - hl * Math.cos(ang + 0.45), pEnd.y - hl * Math.sin(ang + 0.45));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPolyPacket(ctx, pts, progress, color, label, labelOffsetY = -18) {
  const th = T();
  const clamped = Math.max(0, Math.min(1, progress));
  ctx.save();
  for (let i = 0; i < 6; i++) {
    const tt = Math.max(0, clamped - i * 0.025);
    const pt = pointOnPoly(pts, tt);
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, Math.max(1.8, 5 - i * 0.55), 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.globalAlpha = (1 - i / 6) * 0.52;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const head = pointOnPoly(pts, clamped);
  ctx.beginPath();
  ctx.arc(head.x, head.y, 5.2, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = color;
  ctx.stroke();

  if (label) {
    const canvasW = ctx.canvas.width / DPR;
    const estW = Math.max(48, label.length * 7.8 + 16);
    const lx = Math.max(estW / 2 + 6, Math.min(canvasW - estW / 2 - 6, head.x));
    const ly = Math.max(20, head.y + labelOffsetY);
    rrect(ctx, lx - estW / 2, ly - 9.5, estW, 19, 5, th.pillBg, color, 1.3);
    txt(ctx, label, lx, ly + 0.5, th.pillInk, 9.8, 'center', '700', true);
  }
  ctx.restore();
}

function drawGapBadge(ctx, cx, cy, text, color, fill) {
  const th = T();
  const estW = Math.min(82, Math.max(52, text.length * 7.2 + 14));
  rrect(ctx, cx - estW / 2, cy - 10, estW, 20, 5, fill || th.panel, color, 1.35);
  txt(ctx, text, cx, cy + 0.5, color, 9.6, 'center', '800', true);
}

function dashedRect(ctx, x, y, w, h, r, fill, stroke, lw = 1.4) {
  ctx.save();
  ctx.setLineDash([5, 3]);
  rrect(ctx, x, y, w, h, r, fill, stroke, lw);
  ctx.restore();
}

// =========================================================================
// SIM C1: THREE COMMUNICATION PATHS vs CCU LIFECYCLE & HANDLE ANATOMY
// =========================================================================
let c1Mode = 'paths'; // 'paths' | 'lifecycle'

const C1_INFOS = {
  paths: '<strong>三种通信路径核心分界：</strong><code>CollEngine::AIV</code> 由计算核经 UB 同步搬算；<code>DmaEngine</code>（SDMA/URMA/RDMA）把大块搬运卸载到外部引擎，但 AIV 仍通过 <code>AsyncSession</code> 管理底层队列与 CQ；<code>CollEngine::CCU</code> 将通道、微码执行与集合算术整体交给片上协处理器，控制句柄解耦为 8B <code>CcuExecContext</code> + 16B <code>CcuEvent</code>。',
  lifecycle: '<strong>CCU 两阶段运行契约与位域编码：</strong>Host 提前 <code>RegisterCcu / LaunchCcu</code> 装配微码并仅下发 8B <code>CcuExecContext</code>（<code>bit 0</code> 区分集合 Program 与 P2P FIFO）；AIV 单核提交者写参数行并敲 <code>CKE</code> 门铃立即获得 16B 自包含 <code>CcuEvent</code>（<code>recordVA + seq</code>），无参 <code>ev.Wait()</code> 即可完成同步。'
};

function drawC1(ctx, t) {
  const th = T();
  drawGridBg(ctx, C1_W, C1_H);

  if (c1Mode === 'paths') {
    txt(ctx, 'SIM C1 · 三大通信路径对比：数据通路 vs 控制句柄', 22, 22, th.blueText, 12, 'left', '800', true);
    txt(ctx, 'CollEngine::AIV  |  DmaEngine + AsyncSession  |  CollEngine::CCU', C1_W - 22, 22, th.muted, 10.2, 'right', '700', true);

    const p1 = (t * 0.42) % 1;
    const p2 = (t * 0.50 + 0.33) % 1;
    const p3 = (t * 0.58 + 0.66) % 1;

    // --- Lane 1: AIV Sync ---
    rrect(ctx, 20, 42, 880, 104, 10, th.panel, th.panelBorder, 1.3);
    rrect(ctx, 20, 42, 6, 104, 3, th.muted, null, 0);
    txt(ctx, '路径 A · AIV 同步搬运与归约（CollEngine::AIV）', 38, 60, th.ink, 12, 'left', '800');
    txt(ctx, '同步阻塞 · 全程占用 AIV 算力与 UB', 884, 60, th.muted, 10.6, 'right', '700');

    rrect(ctx, 38, 76, 134, 56, 8, th.panel2, th.panelBorder, 1.2);
    txt(ctx, '本卡 GM', 105, 96, th.ink, 11.4, 'center', '700');
    txt(ctx, '源 Tensor 数据', 105, 116, th.muted, 9.8, 'center', '600');

    drawOrthoTrack(ctx, [{ x: 172, y: 104 }, { x: 230, y: 104 }], true, th.muted, 2);
    txt(ctx, 'MTE2', 201, 91, th.muted, 9.5, 'center', '700', true);

    rrect(ctx, 232, 76, 224, 56, 8, th.panel2, th.muted, 1.4);
    txt(ctx, 'AIV 核 + UB Staging Tile', 344, 96, th.ink, 11.4, 'center', '800');
    txt(ctx, '分块中转 / Vector SIMD 算 Reduce', 344, 116, th.muted, 9.8, 'center', '600');

    drawOrthoTrack(ctx, [{ x: 456, y: 104 }, { x: 514, y: 104 }], true, th.muted, 2);
    txt(ctx, 'MTE3', 485, 91, th.muted, 9.5, 'center', '700', true);

    rrect(ctx, 516, 76, 134, 56, 8, th.panel2, th.panelBorder, 1.2);
    txt(ctx, '远端卡 GM', 583, 96, th.ink, 11.4, 'center', '700');
    txt(ctx, '目的 Tensor 数据', 583, 116, th.muted, 9.8, 'center', '600');

    rrect(ctx, 668, 76, 216, 56, 8, th.slotFill, th.slotBorder, 1.1);
    txt(ctx, '无异步会话 · 阻塞返回', 776, 96, th.ink2, 10.6, 'center', '700');
    txt(ctx, '大数据全量经过片上 UB', 776, 116, th.muted, 9.8, 'center', '600');

    if (p1 < 0.5) {
      drawPolyPacket(ctx, [{ x: 172, y: 104 }, { x: 230, y: 104 }], p1 * 2, th.muted);
    } else {
      drawPolyPacket(ctx, [{ x: 456, y: 104 }, { x: 514, y: 104 }], (p1 - 0.5) * 2, th.muted);
    }

    // --- Lane 2: DmaEngine + AsyncSession ---
    rrect(ctx, 20, 158, 880, 104, 10, th.panel, th.blue, 1.3);
    rrect(ctx, 20, 158, 6, 104, 3, th.blue, null, 0);
    txt(ctx, '路径 B · AIV 直驱外置 DMA（DmaEngine: SDMA / URMA / RDMA）', 38, 176, th.ink, 12, 'left', '800');
    txt(ctx, '异步搬运 · AIV 维护底层硬件队列', 884, 176, th.blueText, 10.6, 'right', '700');

    rrect(ctx, 38, 192, 146, 56, 8, th.blueFill, th.blue, 1.4);
    txt(ctx, 'AIV 核 (Scalar)', 111, 212, th.blueText, 11.4, 'center', '800');
    txt(ctx, '写 SQE/WQE + 敲门铃', 111, 232, th.muted, 9.6, 'center', '600');

    drawOrthoTrack(ctx, [{ x: 184, y: 214 }, { x: 226, y: 214 }], true, th.blue, 2.2);

    dashedRect(ctx, 228, 192, 188, 56, 8, th.panel2, th.blue, 1.5);
    txt(ctx, 'AsyncSession', 322, 212, th.blueText, 11.5, 'center', '800', true);
    txt(ctx, 'SQ / WQ / CQ / Jetty 状态', 322, 232, th.muted, 9.6, 'center', '600');

    drawOrthoTrack(ctx, [{ x: 416, y: 214 }, { x: 458, y: 214 }], true, th.blue, 2.2);
    drawOrthoTrack(ctx, [{ x: 458, y: 234 }, { x: 416, y: 234 }], false, th.muted, 1.6, true);

    rrect(ctx, 460, 192, 190, 56, 8, th.panel2, th.panelBorder, 1.3);
    txt(ctx, 'SDMA / URMA / RDMA', 555, 212, th.ink, 11.2, 'center', '800', true);
    txt(ctx, '外置搬运引擎 · GM↔GM 直搬', 555, 232, th.muted, 9.6, 'center', '600');

    rrect(ctx, 668, 192, 216, 56, 8, th.blueFill, th.blue, 1.1);
    txt(ctx, 'ev.Wait(session)', 776, 211, th.blueText, 11, 'center', '800', true);
    txt(ctx, '必须回传 session 查 CQ / postDone', 776, 231, th.muted, 9.4, 'center', '600');

    if (p2 < 0.5) {
      drawPolyPacket(ctx, [{ x: 184, y: 214 }, { x: 226, y: 214 }], p2 * 2, th.blue);
    } else {
      drawPolyPacket(ctx, [{ x: 416, y: 214 }, { x: 458, y: 214 }], (p2 - 0.5) * 2, th.blue);
    }

    // --- Lane 3: CollEngine::CCU ---
    rrect(ctx, 20, 274, 880, 104, 10, th.panel, th.green, 1.5);
    rrect(ctx, 20, 274, 6, 104, 3, th.green, null, 0);
    txt(ctx, '路径 C · 片上 CCU 通信协处理器（CollEngine::CCU · Ascend A5）', 38, 292, th.ink, 12, 'left', '800');
    txt(ctx, '异步卸载 · 支持 P2P 与 1~4 阶段集合融合', 884, 292, th.greenText, 10.6, 'right', '700');

    rrect(ctx, 38, 308, 146, 56, 8, th.greenFill, th.green, 1.4);
    txt(ctx, '单核 AIV 提交者', 111, 328, th.greenText, 11.4, 'center', '800');
    txt(ctx, '写参数行 + 敲 CKE 门铃', 111, 348, th.muted, 9.6, 'center', '600');

    drawOrthoTrack(ctx, [{ x: 184, y: 336 }, { x: 226, y: 336 }], true, th.green, 2.2);

    dashedRect(ctx, 228, 308, 188, 56, 8, th.greenFill, th.green, 1.5);
    txt(ctx, 'CcuExecContext (8B)', 322, 328, th.greenText, 11.2, 'center', '800', true);
    txt(ctx, '指向 Host 预建 Mission', 322, 348, th.muted, 9.6, 'center', '600');

    drawOrthoTrack(ctx, [{ x: 416, y: 336 }, { x: 458, y: 336 }], true, th.green, 2.2);

    rrect(ctx, 460, 308, 190, 56, 8, th.panel2, th.green, 1.5);
    txt(ctx, '片上 CCU 协处理器', 555, 328, th.ink, 11.4, 'center', '800');
    txt(ctx, '自有通道 · 微码 · 片上 MS', 555, 348, th.greenText, 9.6, 'center', '700');

    rrect(ctx, 668, 308, 216, 56, 8, th.greenFill, th.green, 1.2);
    txt(ctx, 'ccuEv.Wait()', 776, 327, th.greenText, 11.2, 'center', '800', true);
    txt(ctx, '自包含无参等待（不依赖 AsyncSession）', 776, 347, th.muted, 9.3, 'center', '600');

    if (p3 < 0.5) {
      drawPolyPacket(ctx, [{ x: 184, y: 336 }, { x: 226, y: 336 }], p3 * 2, th.green);
    } else {
      drawPolyPacket(ctx, [{ x: 416, y: 336 }, { x: 458, y: 336 }], (p3 - 0.5) * 2, th.green);
    }

    drawStageNote(ctx, '架构边界：DMA 引擎只搬运数据且由 AIV 维护 AsyncSession；CCU 是片上可编程协处理器，拥有独立通道与 8B/16B 解耦句柄', th.ink2);
  } else {
    // Mode 2: CCU Lifecycle & Struct Anatomy
    txt(ctx, 'SIM C1 · CCU 全生命周期与 8B CcuExecContext / 16B CcuEvent 位域解剖', 22, 22, th.greenText, 12, 'left', '800', true);
    txt(ctx, 'Host 预注册 → Device 单核提交 → CCU 异步执行 → 自包含无参 Wait', C1_W - 22, 22, th.muted, 10.2, 'right', '700', true);

    const ph = (t * 0.36) % 1;

    // Top Stage 1: Host
    rrect(ctx, 20, 42, 248, 174, 10, th.panel, th.blue, 1.4);
    txt(ctx, '① Host 侧预注册与启动', 34, 62, th.blueText, 12, 'left', '800');
    txt(ctx, '• RegisterCcu():', 34, 86, th.ink, 11, 'left', '700', true);
    txt(ctx, '  CcuDevice 申通道/实例，合成微码', 34, 105, th.muted, 10.2, 'left', '600');
    txt(ctx, '• LaunchCcu():', 34, 129, th.ink, 11, 'left', '700', true);
    txt(ctx, '  绑定本轮 GM 窗口与 MemToken', 34, 148, th.muted, 10.2, 'left', '600');
    txt(ctx, '  启动 CCU 流进入等待门铃状态', 34, 166, th.muted, 10.2, 'left', '600');
    rrect(ctx, 34, 180, 220, 24, 6, th.blueFill, th.blue, 1.1);
    txt(ctx, '向核函数下发 8B mission.Context()', 144, 192, th.blueText, 10.2, 'center', '700', true);

    // Arrow Host -> AIV
    drawOrthoTrack(ctx, [{ x: 268, y: 128 }, { x: 322, y: 128 }], true, th.blue, 2.4);
    txt(ctx, '8B ctx', 295, 112, th.blueText, 10, 'center', '700', true);

    // Top Stage 2: AIV Submitter
    rrect(ctx, 324, 42, 260, 174, 10, th.panel, th.green, 1.4);
    txt(ctx, '② AIV 核函数（单核提交者）', 338, 62, th.greenText, 12, 'left', '800');
    txt(ctx, '1. 解 stateVA 校验 submitterBlockId', 338, 86, th.ink, 10.6, 'left', '600');
    txt(ctx, '2. 写本轮请求描述符（GM / XN）', 338, 107, th.ink, 10.6, 'left', '600');
    txt(ctx, '3. dcci/dsb 后敲 CKE 门铃唤醒 CCU', 338, 128, th.ink, 10.6, 'left', '600');
    txt(ctx, '4. 立即返回 16B CcuEvent 句柄', 338, 149, th.greenText, 10.6, 'left', '700');
    txt(ctx, '• 等结果：ccuEv.Wait()（无参）', 338, 174, th.muted, 10.2, 'left', '600');
    txt(ctx, '• P2P 结束必调：FinishCcu(ctx)', 338, 195, th.amberText, 10.4, 'left', '700', true);

    // Arrows AIV <-> CCU
    drawOrthoTrack(ctx, [{ x: 584, y: 102 }, { x: 642, y: 102 }], true, th.green, 2.4);
    txt(ctx, 'CKE 门铃', 613, 86, th.greenText, 10, 'center', '700');
    drawOrthoTrack(ctx, [{ x: 642, y: 158 }, { x: 584, y: 158 }], true, th.amber, 2.2, true);
    txt(ctx, '写完成字', 613, 143, th.amberText, 10, 'center', '700');

    // Top Stage 3: CCU Hardware
    rrect(ctx, 644, 42, 256, 174, 10, th.panel, th.amber, 1.4);
    txt(ctx, '③ 片上 CCU 硬件引擎', 658, 62, th.amberText, 12, 'left', '800');
    txt(ctx, '• 集合 Program（bit 0 = 0）：', 658, 86, th.ink, 10.8, 'left', '700');
    txt(ctx, '  执行 TREDUCE → MS → TBROADCAST', 658, 106, th.muted, 10, 'left', '600');
    txt(ctx, '  每笔完成后 completedVA 计数 +1', 658, 125, th.muted, 10, 'left', '600');
    txt(ctx, '• P2P FIFO（bit 0 = 1）：', 658, 151, th.ink, 10.8, 'left', '700');
    txt(ctx, '  按序消费 Put / Get / Notify / Wait', 658, 171, th.muted, 10, 'left', '600');
    txt(ctx, '  写单槽完成字，收 Stop 指令退出', 658, 190, th.muted, 10, 'left', '600');

    // Animated packets cycling across the 3 stages
    if (ph < 0.33) {
      drawPolyPacket(ctx, [{ x: 268, y: 128 }, { x: 322, y: 128 }], ph / 0.33, th.blue);
    } else if (ph < 0.66) {
      drawPolyPacket(ctx, [{ x: 584, y: 102 }, { x: 642, y: 102 }], (ph - 0.33) / 0.33, th.green);
    } else {
      drawPolyPacket(ctx, [{ x: 642, y: 158 }, { x: 584, y: 158 }], (ph - 0.66) / 0.34, th.amber);
    }

    // Bottom Left: CcuExecContext (8B)
    rrect(ctx, 20, 232, 432, 148, 10, th.panel, th.panelBorder, 1.3);
    txt(ctx, 'CcuExecContext（8 字节 · 不透明运行时句柄）', 34, 252, th.ink, 11.8, 'left', '800');
    rrect(ctx, 34, 268, 308, 32, 6, th.blueFill, th.blue, 1.3);
    txt(ctx, 'bit[63:1]  stateVA 对齐基址', 188, 284, th.blueText, 10.8, 'center', '700', true);
    rrect(ctx, 348, 268, 90, 32, 6, th.amberFill, th.amber, 1.4);
    txt(ctx, 'bit 0 tag', 393, 284, th.amberText, 10.6, 'center', '800', true);

    txt(ctx, '• bit 0 = 0 → 集合 Program（按 workItemCount 完成后自动结束）', 34, 318, th.ink2, 10.3, 'left', '600');
    txt(ctx, '• bit 0 = 1 → 点对点 P2P FIFO（常驻循环等待 AIV 请求）', 34, 339, th.ink2, 10.3, 'left', '600');
    txt(ctx, '  ↳ P2P 结束必调 FinishCcu(ctx) 下发 Stop，否则 Host Synchronize 阻塞', 34, 360, th.amberText, 10.2, 'left', '700');

    // Bottom Right: CcuEvent (16B)
    rrect(ctx, 468, 232, 432, 148, 10, th.panel, th.panelBorder, 1.3);
    txt(ctx, 'CcuEvent（16 字节 · 自包含异步完成凭证）', 482, 252, th.ink, 11.8, 'left', '800');
    rrect(ctx, 482, 268, 198, 32, 6, th.greenFill, th.green, 1.3);
    txt(ctx, 'recordVA（8B GM 完成字）', 581, 284, th.greenText, 10.5, 'center', '700', true);
    rrect(ctx, 686, 268, 200, 32, 6, th.violetFill, th.violet, 1.3);
    txt(ctx, 'seq（8B: bit63 + 序号）', 786, 284, th.violetText, 10.5, 'center', '700', true);

    txt(ctx, '• valid()：recordVA 与 seq 均非 0（提交失败返回空事件）', 482, 318, th.ink2, 10.3, 'left', '600');
    txt(ctx, '• Wait()：无参 dcci 轮询 *recordVA + pipe_barrier(PIPE_ALL)', 482, 339, th.ink2, 10.3, 'left', '600');
    txt(ctx, '• seq.bit63 = 1 查 P2P 单槽 (!= 0)；= 0 查集合累计计数 (>= seq)', 482, 360, th.violetText, 10.2, 'left', '700');

    drawStageNote(ctx, '结构紧凑：AIV 仅透传 8B CcuExecContext，事件自身携带 recordVA 与 seq，彻底解除对 AsyncSession 的依赖', th.greenText);
  }
}

// =========================================================================
// SIM C2: SDMA ASYNC GET vs A5 PUT SYNCHRONOUS MTE/UB FALLBACK
// =========================================================================
let c2Mode = 'async_get'; // 'async_get' | 'a5_put_fallback'
let c2LockStep = null;    // null = auto cycle, 0..4 = locked step

const C2_STEP_INFOS = [
  '<strong>① 填任务单（SQE）：</strong>AIV 的 <code>Scalar (SU)</code>（A5 批量 SQE 较多时可拉起 <code>SIMT Unit</code> 多线程并行写）往本卡 HBM 的 <code>SQ</code> 环形队列写入多条 64B 数据 SQE，并在末尾追加 1 条 <strong>8B 哨兵 SQE</strong>（负责写 <code>postId → postDone</code>）。',
  '<strong>② 刷盘敲门铃：</strong>通过 <code>DCache dcci + dsb</code> 确保 SQE 落盘至 HBM 后，<code>Scalar</code> 向 SDMA MMIO <code>Doorbell</code> 写入新队尾 <code>tail=4</code>，随即拿回 <code>AsyncEvent(id=7)</code> 立即返回。',
  '<strong>③ 后台直搬 + 算力重叠：</strong>AI Core 外部的 SDMA 引擎查 SMMU 页表跨片间总线（HCCS/UB）直接执行 <code>远端 HBM → 本卡 HBM</code> 大块搬运，<strong>完全绕开 UB</strong>；同时 AIV 的 <code>VReg + SIMD ALU</code> 无阻塞并发计算。',
  '<strong>④ 哨兵 SQE 保序落盘：</strong>同一条 SQ 内硬件严格保序，所有数据块写完后才执行末尾哨兵 SQE，把 <code>postId = 7</code> 写入本卡 HBM 的 <code>postDone (8B)</code> 槽位。',
  '<strong>⑤ Wait 查完（仅借 8B UB）：</strong>AIV 调用 <code>ev.Wait(session)</code>，借用 <code>MTE2</code> 仅把这 <strong>8 字节</strong> <code>postDone</code> 搬入 <code>UB scratch</code>（绕开 DCache 脏缓存），<code>Scalar</code> 读到 <code>&gt;= 7</code> 即确认可安全消费新数据。'
];
const C2_FALLBACK_INFO = '<strong>Ascend A5 <code>TPUT_ASYNC&lt;SDMA&gt;</code> 同步回退（<code>MTE2 → UB → MTE3</code>）：</strong>A5 的 SDMA 硬件不支持写方向（PUT），底层在 <code>while</code> 循环中退回由 AIV 核亲自用 <code>MTE2</code> 把数据块从本卡 HBM 读入 <code>UB scratch</code>、再用 <code>MTE3</code> 写往远端 HBM，全程占用 UB 并阻塞 <code>SIMD ALU</code>（返回已完成句柄 0）。A5 真异步 PUT 应使用 <code>URMA</code> 或 <code>CCU</code>。';

function updateC2Info(step) {
  const el = document.getElementById('c2Info');
  if (!el) return;
  if (c2Mode === 'a5_put_fallback') {
    el.innerHTML = C2_FALLBACK_INFO;
  } else {
    el.innerHTML = C2_STEP_INFOS[step] || C2_STEP_INFOS[0];
  }
}

let c2LastRenderedStep = -1;
function drawC2(ctx, t) {
  const th = T();
  drawGridBg(ctx, C2_W, C2_H);

  const isFallback = c2Mode === 'a5_put_fallback';
  const stepDur = 2.6;
  const totalCycle = stepDur * 5;
  const ct = t % totalCycle;
  const step = isFallback ? 2 : (c2LockStep !== null ? c2LockStep : Math.floor(ct / stepDur));
  const p = isFallback ? ((t * 0.65) % 1) : (c2LockStep !== null ? ((t * 0.45) % 1) : (ct - step * stepDur) / stepDur);

  if (c2LockStep === null && !isFallback && step !== c2LastRenderedStep) {
    c2LastRenderedStep = step;
    updateC2Info(step);
  }

  txt(ctx, isFallback ? 'SIM C2 · Ascend A5 TPUT_ASYNC<SDMA> 同步回退路径（未使用 SDMA 硬件）' : 'SIM C2 · SDMA 真硬件异步搬运全流程（TGET_ASYNC<SDMA>）', 22, 22, isFallback ? th.amberText : th.blueText, 12, 'left', '800', true);
  txt(ctx, isFallback ? '回退：GM → MTE2 → UB scratch → MTE3 → 远端 GM' : `步骤 ${step + 1} / 5 · 大数据绕开 UB，与 AIV 并行重叠`, C2_W - 22, 22, isFallback ? th.amberText : th.greenText, 10.4, 'right', '700', true);

  // ---------- TOP LEFT: LOCAL HBM ----------
  rrect(ctx, 28, 40, 250, 232, 10, th.panel, th.blue, 1.3);
  txt(ctx, '本卡 Global Memory (HBM)', 40, 56, th.blueText, 11.4, 'left', '800');

  const postDoneWritten = !isFallback && (step > 3 || (step === 3 && p > 0.72));
  rrect(ctx, 40, 68, 226, 48, 7, th.panel2, (!isFallback && (step === 3 || step === 4)) ? th.amber : th.panelBorder, (!isFallback && (step === 3 || step === 4)) ? 2 : 1.1);
  txt(ctx, 'postDone (8B)', 50, 84, th.ink, 11, 'left', '700', true);
  txt(ctx, '完成标志槽', 50, 102, th.muted, 9.6, 'left', '600');
  rrect(ctx, 186, 78, 70, 26, 5, postDoneWritten ? th.greenFill : th.slotFill, postDoneWritten ? th.green : th.slotBorder, 1.3);
  txt(ctx, postDoneWritten ? 'val=7 ✓' : 'val=0', 221, 91, postDoneWritten ? th.greenText : th.muted, 10.2, 'center', '800', true);

  // SQ Ring Queue
  const sqActive = !isFallback && step === 0;
  rrect(ctx, 40, 124, 226, 74, 7, th.panel2, sqActive ? th.blue : th.panelBorder, sqActive ? 2 : 1.1);
  txt(ctx, 'SQ 环形队列（64B / 条）', 50, 141, th.ink, 10.8, 'left', '700');
  const sqLabels = ['D0', 'D1', 'D2', '哨兵'];
  const filledCount = isFallback ? 0 : (step === 0 ? Math.min(4, Math.floor(p * 4.4)) : 4);
  const consumedCount = isFallback ? 0 : (step < 2 ? 0 : (step === 2 ? Math.min(3, Math.floor(p * 3.5)) : 4));
  for (let i = 0; i < 4; i++) {
    const sx = 48 + i * 53;
    let sf = th.slotFill, ss = th.slotBorder, st = th.muted;
    if (i < consumedCount) { sf = th.greenFill; ss = th.green; st = th.greenText; }
    else if (i < filledCount) { sf = i === 3 ? th.amberFill : th.blueFill; ss = i === 3 ? th.amber : th.blue; st = i === 3 ? th.amberText : th.blueText; }
    rrect(ctx, sx, 156, 48, 30, 5, sf, ss, 1.3);
    txt(ctx, sqLabels[i], sx + 24, 171, st, 10.4, 'center', '700', i < 3);
  }

  // Local Data Area
  const dataFill = isFallback ? (1 - p * 0.5) : (step < 2 ? 0 : (step === 2 ? Math.min(1, p * 1.1) : 1));
  rrect(ctx, 40, 206, 226, 54, 7, th.panel2, (!isFallback && step === 2) ? th.green : (isFallback ? th.amber : th.panelBorder), ((!isFallback && step === 2) || isFallback) ? 2 : 1.1);
  txt(ctx, isFallback ? '本卡源数据区 (GM)' : '本卡目的数据区 (GM)', 50, 224, th.ink, 10.8, 'left', '700');
  rrect(ctx, 50, 237, 204, 14, 4, th.slotFill, th.slotBorder, 1);
  if (dataFill > 0.01) {
    rrect(ctx, 50, 237, Math.round(204 * dataFill), 14, 4, isFallback ? th.amber : th.green, null, 0);
  }

  // ---------- TOP RIGHT: AIV VECTOR CORE ----------
  rrect(ctx, 368, 40, 532, 232, 10, th.panel, isFallback ? th.amber : th.green, 1.3);
  txt(ctx, 'AIV · Vector Core', 382, 56, isFallback ? th.amberText : th.greenText, 11.4, 'left', '800');

  // UB box
  const ubActive = isFallback || (!isFallback && step === 4);
  rrect(ctx, 380, 68, 246, 86, 7, th.panel2, isFallback ? th.amber : (step === 4 ? th.violet : th.panelBorder), ubActive ? 2 : 1.1);
  txt(ctx, 'Unified Buffer (UB)', 392, 86, th.ink, 11, 'left', '700');
  dashedRect(ctx, 392, 99, 222, 44, 6, isFallback ? th.amberFill : (step === 2 ? th.greenFill : th.slotFill), isFallback ? th.amber : (step === 4 ? th.violet : th.slotBorder), 1.3);
  if (isFallback) {
    txt(ctx, 'scratch 被大块循环占满！', 503, 114, th.amberText, 10.4, 'center', '800');
    txt(ctx, 'MTE2 读入 → MTE3 写出远端', 503, 131, th.muted, 9.6, 'center', '600');
  } else {
    txt(ctx, 'scratch (仅 8B tmpBuf)', 503, 113, th.muted, 9.8, 'center', '700', true);
    const ubStatus = step === 2 ? 'UB 完全空闲可用！' : (step === 4 ? (p > 0.55 ? '*ubPtr == 7 (>= id) ✓' : 'MTE2 仅搬 8B 到 UB...') : '大块数据完全不经过 UB');
    txt(ctx, ubStatus, 503, 131, step === 2 ? th.greenText : (step === 4 ? (p > 0.55 ? th.greenText : th.violetText) : th.muted), 10.2, 'center', '700', step === 4 && p > 0.55);
  }

  // VReg + SIMD ALU box
  const aluRunning = !isFallback && step === 2;
  rrect(ctx, 638, 68, 250, 86, 7, th.panel2, aluRunning ? th.green : (isFallback ? th.rose : th.panelBorder), (aluRunning || isFallback) ? 2 : 1.1);
  txt(ctx, 'VReg + SIMD ALU', 650, 86, th.ink, 11, 'left', '700');
  rrect(ctx, 650, 101, 226, 42, 6, aluRunning ? th.greenFill : (isFallback ? th.roseFill : th.slotFill), aluRunning ? th.green : (isFallback ? th.rose : th.slotBorder), 1.3);
  let aluText = '待命';
  let aluColor = th.muted;
  if (isFallback) { aluText = '同步阻塞等待搬运（无法重叠）'; aluColor = th.roseText; }
  else if (step === 0) { aluText = 'Scalar 写 SQE 中'; }
  else if (step === 1) { aluText = p > 0.65 ? '门铃已敲，立刻启动计算！' : '准备切换至向量计算'; aluColor = p > 0.65 ? th.greenText : th.muted; }
  else if (step === 2) { aluText = '⚡ 并行计算中（零阻塞重叠）'; aluColor = th.greenText; }
  else if (step === 3) { aluText = '计算收尾，准备调用 Wait'; }
  else if (step === 4) { aluText = p > 0.55 ? '✓ 数据就绪，可安全消费' : '等待 8B 完成标志...'; aluColor = p > 0.55 ? th.greenText : th.violetText; }
  txt(ctx, aluText, 763, 122, aluColor, 10.4, 'center', '800');

  // DCache
  rrect(ctx, 380, 164, 116, 96, 7, th.panel2, (!isFallback && step === 1) ? th.amber : th.panelBorder, (!isFallback && step === 1) ? 2 : 1.1);
  txt(ctx, 'DCache', 438, 190, th.ink, 11, 'center', '700');
  txt(ctx, 'dcci 刷盘', 438, 214, th.muted, 10, 'center', '600', true);
  txt(ctx, 'dsb 保序', 438, 234, th.muted, 10, 'center', '600', true);

  // Scalar SU + AsyncSession
  const suHighlight = !isFallback && (step === 0 || step === 1 || step === 4);
  rrect(ctx, 508, 164, 244, 96, 7, th.panel2, suHighlight ? (step === 1 ? th.amber : th.blue) : th.panelBorder, suHighlight ? 2 : 1.1);
  txt(ctx, 'Scalar (SU) + AsyncSession', 520, 184, th.ink, 10.8, 'left', '700');
  txt(ctx, '维护 sq_tail / postId 状态', 520, 203, th.muted, 9.8, 'left', '600');
  rrect(ctx, 520, 216, 220, 32, 6, th.slotFill, (!isFallback && step === 4 && p > 0.55) ? th.green : th.slotBorder, 1.2);
  let evTxt = 'session 就绪', evCol = th.muted;
  if (isFallback) { evTxt = 'while 循环分块搬运 → 返 0'; evCol = th.amberText; }
  else if (step === 0) { evTxt = '写入 64B SQE × 4'; evCol = th.blueText; }
  else if (step === 1) { evTxt = p > 0.6 ? '返 AsyncEvent(id=7)' : 'dcci + dsb + 敲门铃'; evCol = p > 0.6 ? th.greenText : th.amberText; }
  else if (step === 2) { evTxt = 'AsyncEvent(id=7) 在途'; evCol = th.muted; }
  else if (step === 3) { evTxt = '等待 postDone == 7'; evCol = th.amberText; }
  else if (step === 4) { evTxt = p > 0.55 ? '✓ ev.Wait(session) 返回' : 'ev.Wait(session) 轮询中'; evCol = p > 0.55 ? th.greenText : th.violetText; }
  txt(ctx, evTxt, 630, 232, evCol, 10.2, 'center', '700', true);

  // SIMT Unit
  rrect(ctx, 764, 164, 124, 96, 7, th.panel2, (!isFallback && step === 0) ? th.blue : th.panelBorder, (!isFallback && step === 0) ? 1.8 : 1.1);
  txt(ctx, 'SIMT Unit', 826, 189, th.ink, 11, 'center', '700');
  txt(ctx, 'A5 批量大时', 826, 212, th.muted, 9.8, 'center', '600');
  txt(ctx, '多线程写 SQE', 826, 231, th.muted, 9.8, 'center', '600');

  // ---------- SEPARATOR ----------
  ctx.save();
  ctx.strokeStyle = th.panelBorder;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(20, 286);
  ctx.lineTo(900, 286);
  ctx.stroke();
  ctx.restore();
  txt(ctx, '▼ AI Core 外部：SoC / 片间高速互联总线（HCCS / UB + SMMU 页表路由）', 896, 280, th.muted, 9.8, 'right', '700');

  // ---------- BOTTOM: SDMA ENGINE + PEER HBM + A5 NOTE ----------
  const sdmaActive = !isFallback && (step === 2 || step === 3);
  rrect(ctx, 28, 300, 304, 96, 10, th.panel, isFallback ? th.panelBorder : th.amber, sdmaActive ? 2.2 : 1.3);
  txt(ctx, 'SDMA 硬件引擎', 40, 320, isFallback ? th.muted : th.amberText, 11.6, 'left', '800');
  const bellRung = !isFallback && (step > 1 || (step === 1 && p > 0.72));
  rrect(ctx, 214, 308, 106, 24, 5, bellRung ? th.amberFill : th.slotFill, bellRung ? th.amber : th.slotBorder, 1.2);
  txt(ctx, isFallback ? '未唤醒' : (bellRung ? 'DB: tail=4 🔔' : 'DB: tail=0'), 267, 320, isFallback ? th.muted : (bellRung ? th.amberText : th.muted), 10, 'center', '700', true);

  rrect(ctx, 40, 342, 280, 40, 6, th.panel2, th.slotBorder, 1.1);
  if (!isFallback && step === 2) {
    rrect(ctx, 40, 342, Math.round(280 * Math.min(1, p * 1.05)), 40, 6, th.amberFill, null, 0);
  }
  const sdmaStatus = isFallback
    ? '空闲（A5 SDMA 硬件不支持 PUT）'
    : (step === 0 ? '空闲 · 等待 Doorbell 唤醒'
      : (step === 1 ? (p > 0.72 ? '🔔 已唤醒！准备取 SQE' : '空闲 · 等待 Doorbell')
        : (step === 2 ? `GM↔GM 直搬中 ${Math.round(Math.min(100, p * 105))}%（不经 UB）`
          : (step === 3 ? '数据落盘 → 执行末尾哨兵 SQE' : '本轮完成 · 回到空闲'))));
  txt(ctx, sdmaStatus, 180, 362, isFallback ? th.muted : (step === 2 ? th.amberText : th.ink2), 10.4, 'center', '700');

  // Peer HBM
  rrect(ctx, 390, 300, 254, 96, 10, th.panel, (isFallback || step === 2) ? th.green : th.blue, (isFallback || step === 2) ? 2 : 1.3);
  txt(ctx, '远端卡 HBM (Peer GM)', 402, 320, th.blueText, 11.4, 'left', '800');
  rrect(ctx, 402, 336, 230, 48, 6, th.panel2, th.slotBorder, 1);
  txt(ctx, 'SMMU 共享 VA 路由（无需 peer）', 517, 353, th.ink2, 10, 'center', '600');
  rrect(ctx, 414, 366, 206, 10, 3, th.slotFill, th.slotBorder, 1);
  rrect(ctx, 414, 366, isFallback ? Math.round(206 * Math.min(1, p + 0.15)) : 206, 10, 3, isFallback ? th.amber : th.blue, null, 0);

  // A3 vs A5 Note Card
  rrect(ctx, 660, 300, 240, 96, 10, th.panel, th.panelBorder, 1.2);
  txt(ctx, 'A3 vs A5 硬件差异', 674, 320, th.ink, 11.2, 'left', '800');
  txt(ctx, '• A2/A3：PUT / GET 均真异步', 674, 342, th.greenText, 10, 'left', '700');
  txt(ctx, '• A5 GET：走真 SDMA 硬件异步', 674, 361, th.blueText, 10, 'left', '700');
  txt(ctx, '• A5 PUT：回退 MTE2→UB→MTE3', 674, 380, th.amberText, 10, 'left', '700');

  // ---------- TRACKS & ANIMATED PACKETS ----------
  if (!isFallback) {
    // Track 1: Scalar -> DCache -> SQ
    const trSqe = [{ x: 508, y: 204 }, { x: 332, y: 204 }, { x: 332, y: 158 }, { x: 270, y: 158 }];
    drawOrthoTrack(ctx, trSqe, step === 0, th.blue, 2.5);

    // Track 2: Scalar -> Doorbell
    const trBell = [{ x: 604, y: 260 }, { x: 604, y: 276 }, { x: 348, y: 276 }, { x: 348, y: 320 }, { x: 324, y: 320 }];
    drawOrthoTrack(ctx, trBell, step === 1, th.amber, 2.5);

    // Track 3: Peer -> SDMA -> Local GM + SQ fetch
    const trDin = [{ x: 390, y: 360 }, { x: 334, y: 360 }];
    const trDout = [{ x: 152, y: 300 }, { x: 152, y: 262 }];
    const trFetch = [{ x: 266, y: 180 }, { x: 300, y: 180 }, { x: 300, y: 298 }];
    drawOrthoTrack(ctx, trDin, step === 2, th.green, 4.5);
    drawOrthoTrack(ctx, trDout, step === 2, th.green, 4.5);
    drawOrthoTrack(ctx, trFetch, step === 2, th.amber, 1.8, true);

    // Track 4: SDMA -> postDone (clean left channel x=12)
    const trSent = [{ x: 28, y: 356 }, { x: 12, y: 356 }, { x: 12, y: 92 }, { x: 38, y: 92 }];
    drawOrthoTrack(ctx, trSent, step === 3, th.amber, 2.5);

    // Track 5: postDone -> MTE2 -> UB -> Scalar
    const trWait = [{ x: 266, y: 92 }, { x: 378, y: 92 }];
    const trUbSu = [{ x: 536, y: 144 }, { x: 536, y: 162 }];
    drawOrthoTrack(ctx, trWait, step === 4, th.violet, 2.5);
    drawOrthoTrack(ctx, trUbSu, step === 4, th.violet, 2.4);

    // MTE2 badge on track 5
    rrect(ctx, 294, 79, 54, 24, 5, step === 4 ? th.violetFill : th.panel, step === 4 ? th.violet : th.panelBorder, 1.3);
    txt(ctx, 'MTE2', 321, 91, step === 4 ? th.violetText : th.muted, 10, 'center', '800', true);

    // Packets per step (clean glowing comets; badges anchored in empty corridors)
    if (step === 0) {
      const slotIdx = Math.min(3, Math.floor(p * 4));
      const localT = (p * 4) % 1;
      drawPolyPacket(ctx, trSqe, localT, slotIdx === 3 ? th.amber : th.blue);
      drawGapBadge(ctx, 323, 134, slotIdx === 3 ? '哨兵 SQE' : '写 SQE' + slotIdx, slotIdx === 3 ? th.amberText : th.blueText, slotIdx === 3 ? th.amberFill : th.blueFill);
    } else if (step === 1) {
      drawPolyPacket(ctx, trBell, Math.min(1, p * 1.12), th.amber);
      drawGapBadge(ctx, 476, 276, 'DB tail=4', th.amberText, th.amberFill);
    } else if (step === 2) {
      for (let k = 0; k < 2; k++) {
        const tp = (p * 2.1 + k * 0.5) % 1;
        drawPolyPacket(ctx, trDin, tp, th.green);
        drawPolyPacket(ctx, trDout, tp, th.green);
      }
      drawPolyPacket(ctx, trFetch, (p * 1.5) % 1, th.amber);
      txt(ctx, 'GM↔GM', 362, 344, th.greenText, 9.4, 'center', '800', true);
    } else if (step === 3) {
      drawPolyPacket(ctx, trSent, Math.min(1, p * 1.15), th.amber);
    } else if (step === 4) {
      if (p < 0.55) {
        drawPolyPacket(ctx, trWait, p / 0.55, th.violet);
        txt(ctx, '仅 8B', 321, 68, th.violetText, 9.6, 'center', '800', true);
      } else {
        drawPolyPacket(ctx, trUbSu, Math.min(1, (p - 0.55) / 0.35), th.green);
      }
    }
    drawStageNote(ctx, '真 SDMA 异步：大块数据经片间总线直接 HBM↔HBM 流动，AIV 仅用 8B UB scratch 查完成字，SIMD ALU 全程并发计算', th.greenText);
  } else {
    // A5 PUT Synchronous Fallback: Local GM -> MTE2 -> UB -> MTE3 -> Peer HBM
    const trIn = [{ x: 266, y: 232 }, { x: 322, y: 232 }, { x: 322, y: 118 }, { x: 378, y: 118 }];
    const trOut = [{ x: 503, y: 144 }, { x: 503, y: 298 }];
    drawOrthoTrack(ctx, trIn, true, th.amber, 3.6);
    drawOrthoTrack(ctx, trOut, true, th.amber, 3.6);

    drawGapBadge(ctx, 322, 174, 'MTE2 读UB', th.amberText, th.amberFill);
    drawGapBadge(ctx, 503, 276, 'MTE3 写远端', th.amberText, th.amberFill);

    if (p < 0.5) {
      drawPolyPacket(ctx, trIn, p * 2, th.amber);
    } else {
      drawPolyPacket(ctx, trOut, (p - 0.5) * 2, th.amber);
    }
    drawStageNote(ctx, 'A5 SDMA PUT 回退：不走外部 SDMA 硬件，AIV 同步循环 MTE2→UB→MTE3 搬完才返回；A5 异步 PUT 请选 URMA 或 CCU', th.amberText);
  }
}

// =========================================================================
// SIM C3: ASCEND A5 URMA (UB INTERCONNECT + JETTY WQ/CQ + 0-UB POLLING)
// =========================================================================
let c3LockStep = null;

const C3_STEP_INFOS = [
  '<strong>① 写 Jetty WQE：</strong>AIV 按目标卡号 <code>peer</code> 从 <code>AsyncSession&lt;URMA&gt;</code> 索引对应 <code>Jetty</code>，向 <code>WQ[peer]</code> 写入携带远端 <code>MemToken</code> 与地址/长度的 WQE（多段 Gather PUT 可由 A5 <code>SIMT Unit</code> 并行填单）。',
  '<strong>② 刷盘敲 Jetty 门铃：</strong><code>DCache dcci + dsb</code> 确保 WQE 落盘后敲响 <code>Jetty Doorbell</code>，AIV 立即拿到 <code>AsyncEvent(targetCqe)</code> 返回，无需等待网络或总线传输。',
  '<strong>③ UB 灵衢直传 + 算力重叠：</strong>AI Core 外部的 URMA 硬件凭 <code>peer + MemToken</code> 经 <strong>UB 灵衢高速总线</strong>直接完成 <code>HBM ↔ 远端[peer] HBM</code> 传输（PUT/GET 均原生异步），AIV <code>VReg + SIMD ALU</code> 并发计算且 <strong>UB 完全空闲</strong>。',
  '<strong>④ 硬件原生写回 CQE：</strong>与 SDMA 不同，URMA 硬件在传输结束后<strong>原生向 <code>CQ[peer]</code> 写入完成条目（CQE）并翻转 <code>owner</code> 位</strong>，无需软件伪造哨兵任务。',
  '<strong>⑤ <code>dcci</code> 轮询 CQ（0B 占 UB）：</strong><code>ev.Wait(session)</code> 直接通过 <code>DCache dcci</code> 轮询 <code>CQ[peer]</code> 的 <code>owner</code> 与 <code>status == 0</code>，全程 <strong>0 字节经过 UB 与 MTE2</strong>。'
];

let c3LastRenderedStep = -1;
function updateC3Info(step) {
  const el = document.getElementById('c3Info');
  if (el) el.innerHTML = C3_STEP_INFOS[step] || C3_STEP_INFOS[0];
}

function drawC3(ctx, t) {
  const th = T();
  drawGridBg(ctx, C3_W, C3_H);

  const stepDur = 2.6;
  const ct = t % (stepDur * 5);
  const step = c3LockStep !== null ? c3LockStep : Math.floor(ct / stepDur);
  const p = c3LockStep !== null ? ((t * 0.45) % 1) : (ct - step * stepDur) / stepDur;

  if (c3LockStep === null && step !== c3LastRenderedStep) {
    c3LastRenderedStep = step;
    updateC3Info(step);
  }

  txt(ctx, 'SIM C3 · Ascend A5 URMA 灵衢高速异步直驱（Jetty WQ/CQ + MemToken）', 22, 22, th.tealText, 12, 'left', '800', true);
  txt(ctx, `步骤 ${step + 1} / 5 · PUT / GET 双向原生异步 · 0 字节占用 UB`, C3_W - 22, 22, th.greenText, 10.4, 'right', '700', true);

  // ---------- TOP LEFT: LOCAL HBM ----------
  rrect(ctx, 28, 40, 250, 226, 10, th.panel, th.blue, 1.3);
  txt(ctx, '本卡 Global Memory (HBM)', 40, 56, th.blueText, 11.4, 'left', '800');

  // CQ[peer]
  const cqeReady = step > 3 || (step === 3 && p > 0.72);
  rrect(ctx, 40, 68, 226, 48, 7, th.panel2, (step === 3 || step === 4) ? (step === 4 ? th.green : th.amber) : th.panelBorder, (step === 3 || step === 4) ? 2 : 1.1);
  txt(ctx, 'CQ[peer]', 50, 84, th.ink, 11, 'left', '700', true);
  txt(ctx, '硬件完成队列 (写 CQE)', 50, 102, th.muted, 9.6, 'left', '600');
  rrect(ctx, 182, 78, 74, 26, 5, cqeReady ? th.greenFill : th.slotFill, cqeReady ? th.green : th.slotBorder, 1.3);
  txt(ctx, cqeReady ? 'own=1 ✓' : 'own=0', 219, 91, cqeReady ? th.greenText : th.muted, 10.2, 'center', '800', true);

  // Jetty WQ[peer]
  const hasWqe = step > 0 || p > 0.62;
  rrect(ctx, 40, 124, 226, 68, 7, th.panel2, step === 0 ? th.blue : th.panelBorder, step === 0 ? 2 : 1.1);
  txt(ctx, 'Jetty WQ[peer] 发送队列', 50, 141, th.ink, 10.8, 'left', '700');
  rrect(ctx, 48, 154, 210, 28, 5, hasWqe ? th.blueFill : th.slotFill, hasWqe ? th.blue : th.slotBorder, 1.3);
  txt(ctx, hasWqe ? 'WQE: PUT/GET + MemToken' : '空（待写 WQE + Token）', 153, 168, hasWqe ? th.blueText : th.muted, 10, 'center', '700', true);

  // Local Data Buffer
  rrect(ctx, 40, 200, 226, 54, 7, th.panel2, step === 2 ? th.green : th.panelBorder, step === 2 ? 2 : 1.1);
  txt(ctx, '本卡数据区（已注册 Token）', 50, 218, th.ink, 10.8, 'left', '700');
  rrect(ctx, 50, 231, 204, 14, 4, th.slotFill, th.slotBorder, 1);
  rrect(ctx, 50, 231, 204, 14, 4, th.blue, null, 0);

  // ---------- TOP RIGHT: AIV CORE ----------
  rrect(ctx, 368, 40, 532, 226, 10, th.panel, th.green, 1.3);
  txt(ctx, 'AIV · Vector Core（Ascend A5 · URMA 异步直驱）', 382, 56, th.greenText, 11.4, 'left', '800');

  // UB (100% Free!)
  rrect(ctx, 380, 68, 240, 82, 7, th.panel2, th.panelBorder, 1.1);
  txt(ctx, 'Unified Buffer (UB)', 392, 86, th.ink, 11, 'left', '700');
  dashedRect(ctx, 392, 99, 216, 40, 6, (step === 2 || step === 4) ? th.greenFill : th.slotFill, (step === 2 || step === 4) ? th.green : th.slotBorder, 1.3);
  txt(ctx, step === 4 ? '全程 0 字节经过 UB ✓' : (step === 2 ? 'UB 完全空闲可用！' : '大数据与轮询均不占 UB'), 500, 119, (step === 2 || step === 4) ? th.greenText : th.muted, 10.4, 'center', '700');

  // VReg + SIMD ALU
  const aluOn = step === 2;
  rrect(ctx, 632, 68, 256, 82, 7, th.panel2, aluOn ? th.green : th.panelBorder, aluOn ? 2 : 1.1);
  txt(ctx, 'VReg + SIMD ALU', 644, 86, th.ink, 11, 'left', '700');
  rrect(ctx, 644, 99, 232, 40, 6, aluOn ? th.greenFill : th.slotFill, aluOn ? th.green : th.slotBorder, 1.3);
  const uAlu = step === 0 ? 'Scalar 填 WQE 中' : (step === 1 ? (p > 0.65 ? '立即切回算力！' : '准备启动计算') : (step === 2 ? '⚡ AIV 并行计算中（无阻塞）' : (step === 3 ? '计算收尾，准备 Wait' : '✓ 传输完成，可安全复用')));
  txt(ctx, uAlu, 760, 119, (step === 2 || step === 4 || (step === 1 && p > 0.65)) ? th.greenText : th.muted, 10.4, 'center', '800');

  // DCache (text centered vertically cleanly above bottom track lane)
  rrect(ctx, 380, 160, 116, 94, 7, th.panel2, (step === 1 || step === 4) ? (step === 1 ? th.amber : th.violet) : th.panelBorder, (step === 1 || step === 4) ? 2 : 1.1);
  txt(ctx, 'DCache', 438, 179, th.ink, 11, 'center', '700');
  txt(ctx, 'dcci 刷 WQE', 438, 200, step === 0 ? th.blueText : th.muted, 9.8, 'center', step === 0 ? '800' : '600', true);
  txt(ctx, 'dcci 读 CQE', 438, 219, step === 4 ? th.violetText : th.muted, 9.8, 'center', step === 4 ? '800' : '600', true);

  // Scalar + AsyncSession<URMA>
  rrect(ctx, 508, 160, 244, 94, 7, th.panel2, (step === 0 || step === 1 || step === 4) ? (step === 1 ? th.amber : th.blue) : th.panelBorder, (step === 0 || step === 1 || step === 4) ? 2 : 1.1);
  txt(ctx, 'Scalar + AsyncSession<URMA>', 520, 180, th.ink, 10.6, 'left', '700');
  txt(ctx, '按 peer 索引 Jetty / MemToken', 520, 199, th.muted, 9.8, 'left', '600');
  rrect(ctx, 520, 212, 220, 32, 6, th.slotFill, (step === 4 && p > 0.62) ? th.green : th.slotBorder, 1.2);
  const uEv = step === 0 ? '写 Jetty WQE + Token' : (step === 1 ? (p > 0.6 ? '返 AsyncEvent(cqe#1)' : 'dcci + 敲 Jetty 门铃') : (step === 2 ? 'URMA 灵衢传输在途...' : (step === 3 ? '等待 CQ owner 翻转' : (p > 0.62 ? '✓ CQE ok! 传输完成' : 'ev.Wait(session) 查 CQ'))));
  const uEvCol = step === 0 ? th.blueText : (step === 1 ? (p > 0.6 ? th.greenText : th.amberText) : (step === 3 ? th.amberText : (step === 4 ? (p > 0.62 ? th.greenText : th.violetText) : th.muted)));
  txt(ctx, uEv, 630, 228, uEvCol, 10.2, 'center', '700', true);

  // SIMT Unit
  rrect(ctx, 764, 160, 124, 94, 7, th.panel2, step === 0 ? th.blue : th.panelBorder, step === 0 ? 1.8 : 1.1);
  txt(ctx, 'SIMT Unit', 826, 184, th.ink, 11, 'center', '700');
  txt(ctx, 'Gather 多段', 826, 207, th.muted, 9.8, 'center', '600');
  txt(ctx, '并行填 WQE', 826, 227, th.muted, 9.8, 'center', '600');

  // ---------- SEPARATOR ----------
  ctx.save();
  ctx.strokeStyle = th.panelBorder;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(20, 282);
  ctx.lineTo(900, 282);
  ctx.stroke();
  ctx.restore();
  txt(ctx, '▼ AI Core 外部：URMA 引擎 / UB 灵衢高速互联', 896, 276, th.muted, 9.8, 'right', '700');

  // ---------- BOTTOM: URMA ENGINE + PEER HBM + DIFF CARD ----------
  rrect(ctx, 28, 296, 304, 96, 10, th.panel, th.blue, (step === 2 || step === 3) ? 2.2 : 1.3);
  txt(ctx, 'URMA 硬件引擎', 40, 316, th.blueText, 11.6, 'left', '800');
  const uRung = step > 1 || (step === 1 && p > 0.68);
  rrect(ctx, 214, 304, 106, 24, 5, uRung ? th.amberFill : th.slotFill, uRung ? th.amber : th.slotBorder, 1.2);
  txt(ctx, uRung ? 'Jetty DB: 1 🔔' : 'Jetty DB: 0', 267, 316, uRung ? th.amberText : th.muted, 10, 'center', '700', true);

  rrect(ctx, 40, 338, 280, 40, 6, th.panel2, th.slotBorder, 1.1);
  if (step === 2) rrect(ctx, 40, 338, Math.round(280 * Math.min(1, p * 1.05)), 40, 6, th.blueFill, null, 0);
  const uEng = step === 0 ? '空闲 · 等待 Jetty 门铃' : (step === 1 ? (p > 0.68 ? '🔔 Jetty 唤醒！取 WQE' : '空闲 · 等待门铃') : (step === 2 ? `UB 灵衢直传 ${Math.round(Math.min(100, p * 105))}%` : (step === 3 ? '硬件写 CQE (owner=1, ok)' : '本轮完成 · 回到空闲')));
  txt(ctx, uEng, 180, 358, step === 2 ? th.blueText : th.ink2, 10.4, 'center', '700');

  // Peer HBM
  const peerFill = step < 2 ? 0 : (step === 2 ? Math.min(1, p * 1.12) : 1);
  rrect(ctx, 404, 296, 248, 96, 10, th.panel, th.green, step === 2 ? 2.2 : 1.3);
  txt(ctx, '远端卡[peer] HBM', 416, 316, th.greenText, 11.4, 'left', '800');
  rrect(ctx, 416, 332, 224, 48, 6, th.panel2, th.slotBorder, 1);
  txt(ctx, '凭 peer + MemToken 直写/直读', 528, 349, th.ink2, 10, 'center', '600');
  rrect(ctx, 428, 362, 200, 10, 3, th.slotFill, th.slotBorder, 1);
  if (peerFill > 0.01) rrect(ctx, 428, 362, Math.round(200 * peerFill), 10, 3, th.green, null, 0);

  // Comparison note
  rrect(ctx, 668, 296, 232, 96, 10, th.panel, th.panelBorder, 1.2);
  txt(ctx, '与 SDMA 核心区别', 682, 316, th.ink, 11.2, 'left', '800');
  txt(ctx, '• 传 peer + MemToken 寻址', 682, 338, th.blueText, 10, 'left', '700');
  txt(ctx, '• A5 PUT / GET 双向真异步', 682, 357, th.greenText, 10, 'left', '700');
  txt(ctx, '• 硬件自带 CQ/CQE，0B 占 UB', 682, 376, th.violetText, 10, 'left', '700');

  // ---------- TRACKS (clean lanes avoiding DCache label text) ----------
  const trWqe = [{ x: 508, y: 242 }, { x: 332, y: 242 }, { x: 332, y: 162 }, { x: 270, y: 162 }];
  const trBell = [{ x: 604, y: 254 }, { x: 604, y: 272 }, { x: 348, y: 272 }, { x: 348, y: 316 }, { x: 324, y: 316 }];
  const trDin = [{ x: 152, y: 254 }, { x: 152, y: 294 }];
  const trDout = [{ x: 332, y: 356 }, { x: 402, y: 356 }];
  const trFetch = [{ x: 266, y: 174 }, { x: 300, y: 174 }, { x: 300, y: 294 }];
  const trCqe = [{ x: 28, y: 350 }, { x: 12, y: 350 }, { x: 12, y: 92 }, { x: 38, y: 92 }];
  const trPoll = [{ x: 266, y: 92 }, { x: 316, y: 92 }, { x: 316, y: 155 }, { x: 520, y: 155 }, { x: 520, y: 160 }];

  drawOrthoTrack(ctx, trWqe, step === 0, th.blue, 2.5);
  drawOrthoTrack(ctx, trBell, step === 1, th.amber, 2.5);
  drawOrthoTrack(ctx, trDin, step === 2, th.green, 4.5);
  drawOrthoTrack(ctx, trDout, step === 2, th.green, 4.5);
  drawOrthoTrack(ctx, trFetch, step === 2, th.blue, 1.8, true);
  drawOrthoTrack(ctx, trCqe, step === 3, th.amber, 2.5);
  drawOrthoTrack(ctx, trPoll, step === 4, th.violet, 2.5);
  txt(ctx, 'UB 灵衢', 368, 342, step === 2 ? th.greenText : th.muted, 9.8, 'center', '700');

  if (step === 0) {
    drawPolyPacket(ctx, trWqe, Math.min(1, p * 1.15), th.blue);
    drawGapBadge(ctx, 322, 134, 'WQE+Token', th.blueText, th.blueFill);
  } else if (step === 1) {
    drawPolyPacket(ctx, trBell, Math.min(1, p * 1.12), th.amber);
    drawGapBadge(ctx, 476, 272, 'Jetty DB', th.amberText, th.amberFill);
  } else if (step === 2) {
    for (let k = 0; k < 2; k++) {
      const tp = (p * 2.1 + k * 0.5) % 1;
      drawPolyPacket(ctx, trDin, tp, th.green);
      drawPolyPacket(ctx, trDout, tp, th.green);
    }
    drawPolyPacket(ctx, trFetch, (p * 1.5) % 1, th.blue);
  } else if (step === 3) {
    drawPolyPacket(ctx, trCqe, Math.min(1, p * 1.15), th.amber);
  } else if (step === 4) {
    drawPolyPacket(ctx, trPoll, Math.min(1, p * 1.15), th.violet);
    drawGapBadge(ctx, 322, 120, 'dcci 读CQ', th.violetText, th.violetFill);
  }

  drawStageNote(ctx, 'A5 URMA 亮点：通过 CQ/CQE 硬件完成队列实现零 UB 占用，且在 A5 上同时支持原生异步 PUT / GET 与多段 Gather', th.tealText);
}

// =========================================================================
// SIM C4: ASCEND A5 CCU COPROCESSOR + ON-CHIP MS HANDOFF FUSION
// =========================================================================
let c4Mode = 'ms';   // 'ms' | 'gm_fallback'
let c4LockStep = null;

const C4_STEP_INFOS = [
  '<strong>① 写参数行（64B / 映射 XN）：</strong>唯一绑定的单核 AIV 提交者（<code>get_block_idx() == submitterBlockId</code>）通过 8B <code>CcuExecContext</code> 定位本轮参数槽，用 Scalar 写入 <code>inOff / outOff / bytes</code> 并 <code>dcci</code>（开启 <code>useMappedXN</code> 时直写映射 XN 寄存器）。',
  '<strong>② 敲 CKE 门铃立即返回：</strong>AIV 执行 <code>dsb</code> 后敲响 <code>CKE</code> 门铃，立即返回 16B <code>CcuEvent{recordVA, seq=1}</code>；32 个 <code>AIC Cube Core</code> 马上并发计算第 k+1 组 GEMM，零阻塞重叠。',
  '<strong>③ 跨卡 TREDUCE → 片上 MS 暂存：</strong>CCU 协处理器并行拉取本卡与远端各卡 GEMM 分片，使用自身算术单元完成跨卡求和规约；在 <strong>MS Handoff 模式</strong>下中间结果直接留在 CCU <strong>片上 MS 缓存</strong>（免写 HBM）。',
  '<strong>④ TBROADCAST 广播 + 计数推进：</strong>CCU 直接从片上 MS 缓存读取规约和并广播写回本卡及远端各卡 <code>output</code>，随后向本卡 HBM 的 <code>completedVA</code> 递增完成计数 <code>seq + 1</code>。',
  '<strong>⑤ 无参 <code>ccuEv.Wait()</code> 确认完成：</strong>AIV 无需传入 <code>AsyncSession</code>，直接通过 <code>dcci</code> 轮询 <code>*recordVA &gt;= seq</code> + <code>pipe_barrier(PIPE_ALL)</code> 确认结束（若为 P2P FIFO 模式，全部提交后须调 <code>FinishCcu(ctx)</code> 下发 <code>Stop</code>）。'
];

let c4LastRenderedStep = -1;
function updateC4Info(step) {
  const el = document.getElementById('c4Info');
  if (!el) return;
  let html = C4_STEP_INFOS[step] || C4_STEP_INFOS[0];
  if (c4Mode === 'gm_fallback' && (step === 2 || step === 3)) {
    html = '<strong>GM 中间缓冲回退模式（无片上 MS 交接）：</strong>当片上 MS 空间不足或显式强制回退 GM 时，第一阶段 <code>TREDUCE</code> 的规约和须先<strong>写回本卡 HBM 临时缓冲</strong>，第二阶段 <code>TBROADCAST</code> 再从 HBM 读出，相比片上 MS Handoff <strong>多消耗一次完整的 HBM 写+读带宽往返</strong>。';
  }
  el.innerHTML = html;
}

function drawC4(ctx, t) {
  const th = T();
  drawGridBg(ctx, C4_W, C4_H);

  const isMs = c4Mode === 'ms';
  const stepDur = 2.7;
  const ct = t % (stepDur * 5);
  const step = c4LockStep !== null ? c4LockStep : Math.floor(ct / stepDur);
  const p = c4LockStep !== null ? ((t * 0.45) % 1) : (ct - step * stepDur) / stepDur;

  if (c4LockStep === null && step !== c4LastRenderedStep) {
    c4LastRenderedStep = step;
    updateC4Info(step);
  }

  txt(ctx, 'SIM C4 · Ascend A5 CCU 片上通信协处理器（两阶段融合 AllReduce + MS 交接）', 22, 22, th.greenText, 12, 'left', '800', true);
  txt(ctx, isMs ? `步骤 ${step + 1} / 5 · 片上 MS 直传：0 次中间 HBM 往返` : `步骤 ${step + 1} / 5 · GM 回退：多 1 次中间 HBM 读写往返`, C4_W - 22, 22, isMs ? th.amberText : th.roseText, 10.4, 'right', '700', true);

  // ---------- TOP LEFT: LOCAL HBM ----------
  rrect(ctx, 28, 40, 250, 226, 10, th.panel, th.blue, 1.3);
  txt(ctx, '本卡 Global Memory (HBM)', 40, 56, th.blueText, 11.4, 'left', '800');

  const doneInc = step > 3 || (step === 3 && p > 0.75);
  rrect(ctx, 40, 68, 226, 46, 7, th.panel2, (step === 3 || step === 4) ? (step === 4 ? th.green : th.amber) : th.panelBorder, (step === 3 || step === 4) ? 2 : 1.1);
  txt(ctx, 'completedVA', 50, 83, th.ink, 11, 'left', '700', true);
  txt(ctx, 'recordVA (8B 计数)', 50, 101, th.muted, 9.6, 'left', '600');
  rrect(ctx, 184, 78, 72, 25, 5, doneInc ? th.greenFill : th.slotFill, doneInc ? th.green : th.slotBorder, 1.3);
  txt(ctx, doneInc ? 'seq=1 ✓' : 'seq=0', 220, 90.5, doneInc ? th.greenText : th.muted, 10.2, 'center', '800', true);

  // Param Row
  const hasRow = step > 0 || p > 0.58;
  rrect(ctx, 40, 122, 226, 62, 7, th.panel2, step === 0 ? th.blue : th.panelBorder, step === 0 ? 2 : 1.1);
  txt(ctx, '任务参数行（64B / 映射 XN）', 50, 138, th.ink, 10.6, 'left', '700');
  rrect(ctx, 48, 150, 210, 26, 5, hasRow ? th.blueFill : th.slotFill, hasRow ? th.blue : th.slotBorder, 1.3);
  txt(ctx, hasRow ? 'inOff / outOff / bytes ✓' : '待写 inOff / outOff / bytes', 153, 163, hasRow ? th.blueText : th.muted, 10, 'center', '700', true);

  // Local partial / output
  const bcProg = step < 3 ? 0 : (step === 3 ? Math.min(1, p * 1.12) : 1);
  const gmHighlight = (step === 2 || step === 3) && !isMs;
  rrect(ctx, 40, 192, 226, 64, 7, th.panel2, gmHighlight ? th.rose : (step === 3 ? th.green : th.panelBorder), (gmHighlight || step === 3) ? 2 : 1.1);
  txt(ctx, gmHighlight ? '本卡 GM（被迫暂存中间 Sum!）' : '本卡 partial / output', 50, 209, gmHighlight ? th.roseText : th.ink, 10.6, 'left', '700');
  rrect(ctx, 50, 222, 204, 24, 4, th.slotFill, th.slotBorder, 1);
  const fillW = bcProg > 0 ? Math.round(62 + 142 * bcProg) : 62;
  rrect(ctx, 50, 222, fillW, 24, 4, bcProg > 0 ? th.greenFill : th.blueFill, bcProg > 0 ? th.green : th.blue, 1.2);
  txt(ctx, bcProg >= 0.92 ? 'AllReduce 最终结果 ✓' : (bcProg > 0 ? '回写 output...' : '本卡 GEMM partial 分片'), 152, 234, bcProg > 0 ? th.greenText : th.blueText, 10, 'center', '700');

  // ---------- TOP RIGHT: AI CORE (32 AIC + 1 AIV + Host) ----------
  rrect(ctx, 368, 40, 532, 226, 10, th.panel, th.green, 1.3);
  txt(ctx, 'AI Core（32 AIC 算矩阵 + 仅 1 核 AIV 敲门铃）', 382, 56, th.greenText, 11.4, 'left', '800');

  // AIC Cube Core x32
  const aicBusy = step === 2 || step === 3;
  rrect(ctx, 380, 68, 508, 68, 7, th.panel2, aicBusy ? th.green : th.panelBorder, aicBusy ? 2 : 1.1);
  txt(ctx, 'AIC Cube Core ×32（矩阵算力）', 392, 86, th.ink, 11, 'left', '800');
  rrect(ctx, 392, 98, 484, 30, 6, aicBusy ? th.greenFill : th.slotFill, aicBusy ? th.green : th.slotBorder, 1.3);
  const aicTxt = step === 0 ? '第 k 组 GEMM 已写好，准备切往第 k+1 组' : (step === 1 ? (p > 0.6 ? '⚡ 门铃已敲，立刻开始算第 k+1 组 GEMM！' : '准备切去算第 k+1 组...') : (step === 2 ? '⚡ AIC 满载计算第 k+1 组 GEMM（与 CCU 全程并发重叠）' : (step === 3 ? '⚡ AIC 持续并发计算第 k+1 组 GEMM...' : '✓ 第 k 组 AllReduce 完成，流水线无缝衔接')));
  txt(ctx, aicTxt, 634, 113, (aicBusy || step === 4 || (step === 1 && p > 0.6)) ? th.greenText : th.muted, 10.4, 'center', '800');

  // Single AIV Submitter
  rrect(ctx, 380, 146, 346, 108, 7, th.panel2, (step === 0 || step === 1 || step === 4) ? (step === 1 ? th.amber : th.blue) : th.panelBorder, (step === 0 || step === 1 || step === 4) ? 2 : 1.1);
  txt(ctx, '单核 AIV 提交者（仅用 Scalar）', 392, 165, th.ink, 11, 'left', '800');
  txt(ctx, '入参：CcuExecContext (8B stateVA)', 392, 185, th.muted, 10, 'left', '600', true);
  rrect(ctx, 392, 198, 322, 44, 6, th.slotFill, (step === 4 && p > 0.6) ? th.green : th.slotBorder, 1.2);
  const cEv = step === 0 ? '写 8 个 64b 参数字 + dcci' : (step === 1 ? (p > 0.55 ? '返 CcuEvent{recordVA, seq=1}' : 'dsb + 敲 CKE 门铃') : (step === 2 ? 'CCU 后台规约（0 AIV 算力与 UB 消耗）' : (step === 3 ? '各卡落盘后 CCU 更新 completedVA' : (p > 0.6 ? '✓ ccuEv.Wait() 成功！（P2P 需 FinishCcu）' : 'dcci 轮询 *recordVA >= 1'))));
  const cEvCol = step === 0 ? th.blueText : (step === 1 ? (p > 0.55 ? th.greenText : th.amberText) : (step === 3 ? th.amberText : (step === 4 ? (p > 0.6 ? th.greenText : th.violetText) : th.muted)));
  txt(ctx, cEv, 553, 220, cEvCol, 10.2, 'center', '700', true);

  // Host Pre-Register Box
  dashedRect(ctx, 738, 146, 150, 108, 7, th.panel2, th.blue, 1.3);
  txt(ctx, 'Host 预注册', 750, 165, th.blueText, 11, 'left', '800');
  txt(ctx, 'RegisterCcu:', 750, 187, th.ink2, 9.8, 'left', '700', true);
  txt(ctx, '预合成融合微码', 750, 203, th.muted, 9.6, 'left', '600');
  txt(ctx, 'LaunchCcu:', 750, 223, th.ink2, 9.8, 'left', '700', true);
  txt(ctx, '绑窗并传 8B ctx', 750, 239, th.muted, 9.6, 'left', '600');

  // ---------- SEPARATOR ----------
  ctx.save();
  ctx.strokeStyle = th.panelBorder;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(20, 280);
  ctx.lineTo(900, 280);
  ctx.stroke();
  ctx.restore();
  txt(ctx, '▼ AI Core 外部：片上 CCU 独立通信协处理器（自带通道 · 微码 · 集合算力 · MS 缓存）', 896, 274, th.muted, 9.8, 'right', '700');

  // ---------- BOTTOM: CCU COPROCESSOR + PEER RANKS ----------
  rrect(ctx, 28, 294, 574, 100, 10, th.panel, th.green, (step === 2 || step === 3) ? 2.2 : 1.4);
  txt(ctx, '片上 CCU 硬件协处理器（两阶段融合微码）', 40, 313, th.greenText, 11.4, 'left', '800');
  const ckeOn = step > 1 || (step === 1 && p > 0.62);
  rrect(ctx, 464, 301, 126, 24, 5, ckeOn ? th.amberFill : th.slotFill, ckeOn ? th.amber : th.slotBorder, 1.2);
  txt(ctx, ckeOn ? 'CKE: 唤醒 🔔' : 'CKE: 等待', 527, 313, ckeOn ? th.amberText : th.muted, 10, 'center', '700', true);

  // Stage 1: TREDUCE
  rrect(ctx, 40, 332, 158, 52, 7, step === 2 ? th.blueFill : th.panel2, step === 2 ? th.blue : th.panelBorder, step === 2 ? 2 : 1.1);
  txt(ctx, '① TREDUCE', 119, 349, step === 2 ? th.blueText : th.ink, 11, 'center', '800', true);
  txt(ctx, '跨卡硬件求和规约', 119, 369, th.muted, 9.8, 'center', '600');

  // Stage Mid: On-chip MS Cache (or GM fallback dimmed)
  if (isMs) {
    dashedRect(ctx, 232, 332, 156, 52, 7, (step === 2 || step === 3) ? th.amberFill : th.panel2, th.amber, (step === 2 || step === 3) ? 2.2 : 1.3);
    txt(ctx, '片上 MS 缓存', 310, 349, th.amberText, 11, 'center', '800');
    txt(ctx, step === 2 ? (p > 0.5 ? 'Sum 直留片上！' : '接收规约和...') : (step === 3 ? '片上直喂 Broadcast' : 'MS Handoff 免落盘'), 310, 369, (step === 2 || step === 3) ? th.amberText : th.muted, 9.6, 'center', '700');
  } else {
    dashedRect(ctx, 232, 332, 156, 52, 7, th.slotFill, th.rose, 1.3);
    txt(ctx, 'MS 已绕过（回退 GM）', 310, 349, th.roseText, 10.2, 'center', '800');
    txt(ctx, '多 1 次 HBM 写+读', 310, 369, th.muted, 9.6, 'center', '600');
  }

  // Stage 2: TBROADCAST
  rrect(ctx, 422, 332, 168, 52, 7, step === 3 ? th.greenFill : th.panel2, step === 3 ? th.green : th.panelBorder, step === 3 ? 2 : 1.1);
  txt(ctx, '② TBROADCAST', 506, 349, step === 3 ? th.greenText : th.ink, 11, 'center', '800', true);
  txt(ctx, '广播写回所有卡', 506, 369, th.muted, 9.8, 'center', '600');

  // Internal MS arrows
  if (isMs) {
    drawOrthoTrack(ctx, [{ x: 198, y: 358 }, { x: 230, y: 358 }], step === 2, th.amber, 2.5);
    drawOrthoTrack(ctx, [{ x: 388, y: 358 }, { x: 420, y: 358 }], step === 3, th.green, 2.5);
  }

  // Peer Ranks HBM
  rrect(ctx, 656, 294, 244, 100, 10, th.panel, th.blue, (step === 2 || step === 3) ? 2 : 1.3);
  txt(ctx, '远端多卡 HBM (Rank 1..N)', 668, 313, th.blueText, 11.2, 'left', '800');
  rrect(ctx, 668, 329, 220, 52, 6, th.panel2, th.slotBorder, 1);
  txt(ctx, '各卡 partial / output', 778, 346, th.ink2, 10, 'center', '600');
  rrect(ctx, 680, 360, 196, 12, 3, th.slotFill, th.slotBorder, 1);
  const peerW = bcProg > 0 ? Math.round(62 + 134 * bcProg) : 62;
  rrect(ctx, 680, 360, peerW, 12, 3, bcProg > 0 ? th.green : th.blue, null, 0);

  // ---------- EXTERNAL TRACKS ----------
  const trRow = [{ x: 380, y: 214 }, { x: 326, y: 214 }, { x: 326, y: 158 }, { x: 270, y: 158 }];
  const trCke = [{ x: 527, y: 254 }, { x: 527, y: 299 }];
  const trRedPeers = [{ x: 656, y: 342 }, { x: 604, y: 342 }];
  const trRedLoc = [{ x: 112, y: 256 }, { x: 112, y: 292 }];
  const trBcPeers = [{ x: 602, y: 372 }, { x: 654, y: 372 }];
  const trBcLoc = [{ x: 178, y: 294 }, { x: 178, y: 258 }];
  const trDone = [{ x: 28, y: 356 }, { x: 12, y: 356 }, { x: 12, y: 90 }, { x: 38, y: 90 }];
  const trWait = [{ x: 266, y: 90 }, { x: 318, y: 90 }, { x: 318, y: 184 }, { x: 378, y: 184 }];

  drawOrthoTrack(ctx, trRow, step === 0, th.blue, 2.4);
  drawOrthoTrack(ctx, trCke, step === 1, th.amber, 2.5);
  drawOrthoTrack(ctx, trRedPeers, step === 2, th.blue, 4);
  drawOrthoTrack(ctx, trRedLoc, step === 2, th.blue, 4);
  drawOrthoTrack(ctx, trBcPeers, step === 3, th.green, 4);
  drawOrthoTrack(ctx, trBcLoc, step === 3, th.green, 4);
  drawOrthoTrack(ctx, trDone, step === 3, th.amber, 2.4);
  drawOrthoTrack(ctx, trWait, step === 4, th.violet, 2.5);

  // Extra GM-fallback detour tracks when !isMs
  if (!isMs) {
    const trGmW = [{ x: 145, y: 332 }, { x: 145, y: 258 }];
    const trGmR = [{ x: 215, y: 256 }, { x: 215, y: 316 }, { x: 452, y: 316 }, { x: 452, y: 330 }];
    drawOrthoTrack(ctx, trGmW, step === 2, th.rose, 2.6, true);
    drawOrthoTrack(ctx, trGmR, step === 3, th.rose, 2.6, true);
    if (step === 2 && p > 0.45) drawPolyPacket(ctx, trGmW, (p - 0.45) / 0.55, th.rose);
    if (step === 3 && p < 0.55) drawPolyPacket(ctx, trGmR, p / 0.55, th.rose);
  }

  // Packets (clean glowing comets; badges anchored cleanly inside open corridors)
  if (step === 0) {
    drawPolyPacket(ctx, trRow, Math.min(1, p * 1.15), th.blue);
    drawGapBadge(ctx, 323, 134, '写参数行', th.blueText, th.blueFill);
  } else if (step === 1) {
    drawPolyPacket(ctx, trCke, Math.min(1, p * 1.12), th.amber);
    drawGapBadge(ctx, 480, 276, 'CKE 门铃', th.amberText, th.amberFill);
  } else if (step === 2) {
    drawPolyPacket(ctx, trRedPeers, (p * 2) % 1, th.blue);
    drawPolyPacket(ctx, trRedLoc, (p * 2) % 1, th.blue);
    if (isMs && p > 0.42) {
      drawPolyPacket(ctx, [{ x: 198, y: 358 }, { x: 230, y: 358 }], (p - 0.42) / 0.58, th.amber);
    }
  } else if (step === 3) {
    drawPolyPacket(ctx, trBcPeers, (p * 1.8) % 1, th.green);
    drawPolyPacket(ctx, trBcLoc, (p * 1.8) % 1, th.green);
    if (isMs && p < 0.55) {
      drawPolyPacket(ctx, [{ x: 388, y: 358 }, { x: 420, y: 358 }], p / 0.55, th.green);
    }
    if (p > 0.35) {
      drawPolyPacket(ctx, trDone, Math.min(1, (p - 0.35) / 0.55), th.amber);
    }
  } else if (step === 4) {
    drawPolyPacket(ctx, trWait, Math.min(1, p * 1.15), th.violet);
    drawGapBadge(ctx, 323, 134, '无参 Wait', th.violetText, th.violetFill);
  }

  drawStageNote(ctx, isMs ? 'MS 片上融合收益：TREDUCE 中间和直接留在 CCU 片上 MS 喂给 TBROADCAST，零中间 HBM 往返且 32 AIC 满载重叠' : 'GM 缓冲回退：相比片上 MS 交接额外增加一次完整 Tensor 写回 HBM 再读出的带宽开销', isMs ? th.greenText : th.roseText);
}

// =========================================================================
// PAGE INITIALIZATION
// =========================================================================
document.addEventListener('DOMContentLoaded', () => {
  // --- Init SIM C1 ---
  if (initCanvas('cC1', C1_W, C1_H, drawC1)) {
    visObs.observe(document.getElementById('cC1'));
    bindSimControls('cC1', {
      pauseId: 'pauseC1', speedGroup: true, modeAttr: 'data-c1-mode',
      onMode: val => {
        c1Mode = val;
        const el = document.getElementById('c1Info');
        if (el) el.innerHTML = C1_INFOS[val] || '';
      }
    });
  }

  // --- Init SIM C2 ---
  const c2Entry = initCanvas('cC2', C2_W, C2_H, drawC2);
  if (c2Entry) {
    visObs.observe(c2Entry.el);
    bindSimControls('cC2', {
      pauseId: 'pauseC2', speedGroup: true, modeAttr: 'data-c2-mode',
      onMode: val => {
        c2Mode = val;
        const stepsBar = document.getElementById('c2StepsBar');
        if (stepsBar) stepsBar.style.opacity = val === 'a5_put_fallback' ? '0.45' : '1';
        updateC2Info(c2LockStep !== null ? c2LockStep : 0);
      }
    });
    document.querySelectorAll('[data-c2-step]').forEach(btn => {
      btn.addEventListener('click', () => {
        const v = btn.getAttribute('data-c2-step');
        c2LockStep = v === 'auto' ? null : parseInt(v, 10);
        document.querySelectorAll('[data-c2-step]').forEach(b => b.classList.toggle('active', b === btn));
        if (c2LockStep !== null) updateC2Info(c2LockStep);
        redrawAllCanvases();
      });
    });
  }

  // --- Init SIM C3 ---
  const c3Entry = initCanvas('cC3', C3_W, C3_H, drawC3);
  if (c3Entry) {
    visObs.observe(c3Entry.el);
    bindSimControls('cC3', { pauseId: 'pauseC3', speedGroup: true });
    document.querySelectorAll('[data-c3-step]').forEach(btn => {
      btn.addEventListener('click', () => {
        const v = btn.getAttribute('data-c3-step');
        c3LockStep = v === 'auto' ? null : parseInt(v, 10);
        document.querySelectorAll('[data-c3-step]').forEach(b => b.classList.toggle('active', b === btn));
        if (c3LockStep !== null) updateC3Info(c3LockStep);
        redrawAllCanvases();
      });
    });
  }

  // --- Init SIM C4 ---
  const c4Entry = initCanvas('cC4', C4_W, C4_H, drawC4);
  if (c4Entry) {
    visObs.observe(c4Entry.el);
    bindSimControls('cC4', {
      pauseId: 'pauseC4', speedGroup: true, modeAttr: 'data-c4-mode',
      onMode: val => {
        c4Mode = val;
        updateC4Info(c4LockStep !== null ? c4LockStep : (c4LastRenderedStep >= 0 ? c4LastRenderedStep : 0));
      }
    });
    document.querySelectorAll('[data-c4-step]').forEach(btn => {
      btn.addEventListener('click', () => {
        const v = btn.getAttribute('data-c4-step');
        c4LockStep = v === 'auto' ? null : parseInt(v, 10);
        document.querySelectorAll('[data-c4-step]').forEach(b => b.classList.toggle('active', b === btn));
        if (c4LockStep !== null) updateC4Info(c4LockStep);
        redrawAllCanvases();
      });
    });
  }

  // --- Chrome, Code Blocks & Cmd+K ---
  initPageChrome({
    chapters: [
      { type: 'ch', title: '01 · 三大通信模型与句柄解剖', sub: 'CollEngine::AIV / DmaEngine + AsyncSession / CollEngine::CCU (SIM C1)', href: '#sec-models' },
      { type: 'ch', title: '02 · SDMA 异步搬运与跨卡寻址', sub: 'SQ + 哨兵 SQE · SMMU 页表共享 VA · A3 vs A5 PUT/GET 差异 (SIM C2)', href: '#sec-sdma' },
      { type: 'ch', title: '03 · A5 URMA 灵衢高速点对点', sub: 'UB 灵衢互联 · peer + Jetty (WQ/CQ) + MemToken · 0B 占 UB (SIM C3)', href: '#sec-urma' },
      { type: 'ch', title: '04 · A5 CCU 协处理器与 MS 融合', sub: 'RegisterCcu/LaunchCcu · CKE 门铃 · TREDUCE→MS→TBROADCAST (SIM C4)', href: '#sec-ccu' },
      { type: 'ch', title: '05 · 五路径全景对比与 NVIDIA 对标', sub: '9 维度硬件对比表 · 选型决策 · IBGDA / SHARP / Graph Launch 对标', href: '#sec-compare' }
    ],
    crossPages: [
      { type: 'page', title: '昇腾 · 分形布局（NZ / ZZ）与步长精解（A3 / A5）', sub: '5D [E,N1,M1,16,C0] 折叠动图 · NZ vs ZZ · C0 / Channel Split · 多核切分 stride[1]', href: '../fractal-nz/', pillCls: 'pill-ub', pillText: 'A3 / A5 共有' },
      { type: 'page', title: '昇腾 A5 · MX 微缩放分组量化精解', sub: 'Group-of-32 · axis1 / axis0 · E8M0 & scaling · 8 组（16B）读窗', href: '../a5/mx-quant/', pillCls: 'pill-vpto', pillText: 'A5 独有' },
      { type: 'page', title: '返回：Ascend EmitC 完整指南（A3 / A5）', sub: 'A2/A3/A5 架构动图 · PlanMemory · InsertSync · 118 Ops', href: '../', pillCls: 'pill-ascend', pillText: '昇腾 A3/A5' },
      { type: 'page', title: '昇腾 · Ascend VPTO 原生后端（A3 / A5）', sub: 'TileLib/SoftOps · VMI/VMIPAT · 32-VReg 调度/Remat · 50 Ops', href: '../../vpto/', pillCls: 'pill-vpto', pillText: '昇腾 VPTO' },
      { type: 'page', title: '返回：总览页', sub: '昇腾 (A3/A5/VPTO) · WSE (Linx/pyCircuit) · Agentic Chip Design', href: '../../', pillCls: 'pill-slate', pillText: '总览' },
      { type: 'page', external: true, title: 'WSE · Linx Backend 🔒', sub: '独立私有托管站 · GitHub OAuth 权限校验', href: LINX_PRIVATE_SITE_URL, pillCls: 'pill-linx', pillText: 'WSE 私有站' },
      { type: 'page', external: true, title: 'WSE · pyCircuit 🔒', sub: '独立私有托管站 · GitHub OAuth 权限校验（与 Linx 同门禁）', href: PYCIRCUIT_PRIVATE_SITE_URL, pillCls: 'pill-pycircuit', pillText: 'WSE 私有站' },
      { type: 'page', title: 'Agentic Chip Design（暂时入口）', sub: 'AI Agent 驱动芯片设计专题 · 内容待补充', href: '../../agentic-chip-design/', pillCls: 'pill-agentic', pillText: 'Agentic' },
      { type: 'page', title: '术语大全（58 条核心词条）', sub: '硬件存储 · 计算微架构 · 同步流水线 · 编译器 IR · 微缩放量化', href: '../../glossary/', pillCls: 'pill-green', pillText: '术语大全' },
      { type: 'page', title: '其他文档与资料索引', sub: 'PTOAS 186 篇原生文档在线阅读库', href: '../../docs/', pillCls: 'pill-slate', pillText: '其他文档' }
    ],
    codeBlocks: {
      codeCcuHost: {
        lang: 'cpp',
        text: `// 1. Host 侧在物理 CCU die 上申请独立通道、实例与内存 Token
CcuDevice ccuDev(rank, rankSize);

// 2. RegisterCcu: 预合成 1~4 阶段融合微码（如 TREDUCE -> MS -> TBROADCAST）
auto mission = RegisterCcu(ccuDev, programDesc, /*useMappedXN=*/true);

// 3. LaunchCcu: 绑定本轮注册窗口与 MemToken，启动 CCU 流进入等待 CKE 状态
LaunchCcu(mission, peerWindows, /*workItemCount=*/numGroups);

// 4. 仅将 8 字节不透明句柄传给 Device 核函数（零 AsyncSession 侵入）
CcuExecContext ctx = mission.Context();
LaunchKernel<<<grid, stream>>>(inPtr, outPtr, ctx);

// 5. 等待 CCU 流完全排空后方可复用缓冲或释放旧 CcuEvent
mission.Synchronize(timeoutMs);`
      },
      codeCcuDev: {
        lang: 'cpp',
        text: `// Device 侧：仅单个绑定 AIV 核（submitterBlockId）触发 CCU 卸载
// 场景 A：集合两阶段融合（bit 0 = 0，片上 MS 缓存交接免落盘 HBM）
auto scratch = ccu::ScratchLike(partialView); // 优先分配 CCU 片上 MS 缓存
CcuEvent ev1 = TREDUCE<CollEngine::CCU>(scratch, partialView, ReduceOp::SUM, ctx);
CcuEvent ev2 = TBROADCAST<CollEngine::CCU>(outView, scratch, ctx, ev1);
// ... 32 AIC Cube Core 在此期间零阻塞并发计算下一组 GEMM ...
ev2.Wait(); // 无参自包含等待：dcci 轮询 *recordVA >= seq + pipe_barrier(PIPE_ALL)

// 场景 B：P2P FIFO 模式（bit 0 = 1，不同 peer 共享 FIFO 按序消费）
CcuEvent p2pEv = TPUT_ASYNC_NOTIFY<CollEngine::CCU>(
    dstView, srcView, sigView, /*val=*/1, NotifyOp::ADD, ctx, peer);
p2pEv.Wait();
FinishCcu(ctx); // P2P 必调：向常驻 FIFO 写入 Stop，令 CCU 流优雅退出`
      }
    }
  });
});
