// Ascend Multi-Card Communication & Hardware Offload Engines Interactive Guide Controller
// 5 Fully Interactive High-DPI Sims (SIM C1, C2, C2-B, C3, C4):
//   - Direct canvas hover/click inspection on every hardware unit, sync flag slot & handle bit-field
//   - Interactive parameter matrices (A3/A5 x PUT/GET x SIMT batch, SIMT vs Scalar sync, URMA op/peer, CCU mode/XN)
//   - Clickable in-canvas 5-step progress bars + draggable split-pane synchronized C++/PTO IR panels
'use strict';

const C1_W = 920, C1_H = 428;
const C2_W = 920, C2_H = 492;
const C2S_W = 920, C2S_H = 462;
const C3_W = 920, C3_H = 486;
const C4_W = 920, C4_H = 492;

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
  const estW = Math.min(108, Math.max(54, text.length * 7.6 + 16));
  rrect(ctx, cx - estW / 2, cy - 10, estW, 20, 5, fill || th.panel, color, 1.35);
  txt(ctx, text, cx, cy + 0.5, color, 9.5, 'center', '800', true);
}

function dashedRect(ctx, x, y, w, h, r, fill, stroke, lw = 1.4) {
  ctx.save();
  ctx.setLineDash([5, 3]);
  rrect(ctx, x, y, w, h, r, fill, stroke, lw);
  ctx.restore();
}

// =========================================================================
// SIM C1: THREE COMMUNICATION PATHS vs CCU LIFECYCLE & BIT-FIELD ANATOMY
// =========================================================================
let c1Mode = 'paths'; // 'paths' | 'lifecycle'
let c1Bit0 = 0;       // 0 = Collective Program, 1 = P2P FIFO
let c1Sel = null;     // selected hitbox id
let c1Hover = null;   // hovered hitbox id
let c1CodePanel = null;

const C1_INFOS = {
  paths: '<strong>看 V 核做了什么：</strong>第一行搬数据，第二行写任务单，第三行触发已注册的集合程序。点每一行看对应代码。',
  lifecycle0: '<strong>CCU 集合 Program 模式（<code>bit 0 = 0</code> · <code>seq.bit63 = 0</code>）：</strong>Host 提前 <code>RegisterCcu / LaunchCcu</code> 合成 1~4 阶段集合微码，每完成一笔任务 <code>completedVA</code> 累加 +1；AIV 调无参 <code>ccuEv.Wait()</code> 检查 <code>*recordVA &gt;= seq</code>，达 <code>workItemCount</code> 后自动退出，无需调用 <code>FinishCcu</code>。<strong>点击画布中 <code>bit 0 tag</code> 可切换至 P2P FIFO！</strong>',
  lifecycle1: '<strong>CCU 点对点 P2P FIFO 模式（<code>bit 0 = 1</code> · <code>seq.bit63 = 1</code>）：</strong>Host 启动常驻 FIFO 轮询微码，支持多 <code>peer</code> 按序消费 <code>Put/Get/Notify/Wait</code>；<code>CcuEvent::seq.bit63 = 1</code> 表示检查单槽完成字 <code>*recordVA != 0</code>；全部提交完成后<strong>必须调用 <code>FinishCcu(ctx)</code></strong> 写入 <code>Stop</code>，否则 Host <code>Synchronize()</code> 永久阻塞！'
};

function getC1Boxes() {
  if (c1Mode === 'paths') {
    return [
      { id: 'lane_aiv', lane: 0, x: 20, y: 42, w: 880, h: 104, r: 10, colorKey: 'muted',
        desc: '<strong>V 核自己搬：</strong>MTE2 读进片上 UB，MTE3 再写出去。做求和归约时还需要向量运算单元。' },
      { id: 'c1_aiv_ub', lane: 0, x: 232, y: 76, w: 224, h: 56, r: 8, colorKey: 'muted',
        desc: '<strong>AIV 核 + UB Staging Tile：</strong>每块数据必须先搬入 192/256KB 片上 UB 再写往远端 GM，Reduce 阶段还需额外 UB 临时槽与 Vector SIMD 算力，无法与计算核主算子完全重叠。' },
      { id: 'lane_dma', lane: 1, x: 20, y: 158, w: 880, h: 104, r: 10, colorKey: 'blue',
        desc: '<strong>路径 B · <code>DmaEngine + AsyncSession</code>（SDMA / URMA / RDMA）：</strong>大块数据在 AI Core 外直接 <code>HBM ↔ HBM</code> 异步搬运（绕开 UB），但底层队列与完成状态仍归 AIV 的 <code>AsyncSession</code> 管理，仅搬数据不做集合算术。' },
      { id: 'c1_dma_sess', lane: 1, x: 228, y: 192, w: 188, h: 56, r: 8, colorKey: 'blue',
        desc: '<strong><code>AsyncSession</code> 会话对象：</strong>驻留在 AIV 标量栈/寄存器中，维护 <code>SQ/WQ tail</code>、<code>postId</code> 或 <code>Jetty CQ head / owner</code>。发起传输和 <code>ev.Wait(session)</code> 都必须传入同一个 <code>session</code>。' },
      { id: 'c1_dma_eng', lane: 1, x: 460, y: 192, w: 190, h: 56, r: 8, colorKey: 'blue',
        desc: '<strong>外置 DMA 引擎（SDMA / URMA / RDMA）：</strong>收到 Doorbell 后异步直搬大块 Tensor，释放 AIV 的 <code>VReg + SIMD ALU</code> 并发算下一个 tile；不包含集合归约算术单元。' },
      { id: 'c1_dma_wait', lane: 1, x: 668, y: 192, w: 216, h: 56, r: 8, colorKey: 'blue',
        desc: '<strong><code>ev.Wait(session)</code>（带会话等待）：</strong>SDMA 借 UB <code>scratch</code>（&ge;8B，推荐 256B）查 <code>postDone &gt;= id</code>；URMA 连续路径 0B 占 UB（SIMT Gather 需 &ge;1184B）；RDMA 大数据绕开 UB，但控制面仍需 UB <code>ScratchTile</code>（&ge;64B）与 <code>syncId</code>。' },
      { id: 'lane_ccu', lane: 2, x: 20, y: 274, w: 880, h: 104, r: 10, colorKey: 'green',
        desc: '<strong>CCU 集合模式：</strong>V 核把求和、广播交给同一个程序。若用点对点 FIFO，V 核还要逐次写入请求。' },
      { id: 'c1_ccu_ctx', lane: 2, x: 228, y: 308, w: 188, h: 56, r: 8, colorKey: 'green',
        desc: '<strong><code>CcuExecContext</code>（8 字节不透明句柄）：</strong>由 Host <code>mission.Context()</code> 传给核函数，高 63 位存 <code>stateVA</code>，<code>bit 0</code> 区分集合 Program (0) 与 P2P FIFO (1)，极低寄存器开销。' },
      { id: 'c1_ccu_eng', lane: 2, x: 460, y: 308, w: 190, h: 56, r: 8, colorKey: 'green',
        desc: '<strong>CCU：</strong>它能执行事先编排好的通信步骤。中间结果能留在片上 MS 时，下一步可直接使用，放不下则需要其他缓冲区。' },
      { id: 'c1_ccu_wait', lane: 2, x: 668, y: 308, w: 216, h: 56, r: 8, colorKey: 'green',
        desc: '<strong><code>ccuEv.Wait()</code>（无参自包含等待）：</strong>16B <code>CcuEvent</code> 已自带 <code>recordVA</code> 与 <code>seq</code>，直接 <code>dcci</code> 轮询并执行 <code>pipe_barrier(PIPE_ALL)</code>，彻底解耦底层队列对象。' }
    ];
  }
  return [
    { id: 'lc_host', stage: 0, x: 20, y: 42, w: 248, h: 174, r: 10, colorKey: 'blue',
      desc: '<strong>① Host 侧预注册与启动：</strong><code>RegisterCcu()</code> 在 <code>CcuDevice</code> 上申请专属通道并预合成微码；<code>LaunchCcu()</code> 绑定本轮 <code>peerWindows</code>、<code>MemToken</code> 与 <code>workItemCount</code>，并仅下发 8B <code>mission.Context()</code> 给核函数。' },
    { id: 'lc_aiv', stage: 1, x: 324, y: 42, w: 260, h: 174, r: 10, colorKey: 'green',
      desc: '<strong>② 单核 AIV 提交者：</strong>校验 <code>get_block_idx() == submitterBlockId</code> 后写入本轮参数行（或映射 XN 寄存器），<code>dcci/dsb</code> 后敲 <code>CKE</code> 门铃，立即拿回 16B <code>CcuEvent</code> 返回，不阻塞其他 AIC/AIV。' },
    { id: 'lc_ccu', stage: 2, x: 644, y: 42, w: 256, h: 174, r: 10, colorKey: 'amber',
      desc: c1Bit0 === 0
        ? '<strong>③ CCU 引擎（当前：集合 Program · <code>bit0=0</code>）：</strong>收到 <code>CKE</code> 后自动执行融合微码 <code>TREDUCE → MS → TBROADCAST</code>，每笔完成递增 <code>completedVA</code> 计数，达到 <code>workItemCount</code> 后自动收尾。'
        : '<strong>③ CCU 引擎（当前：P2P FIFO · <code>bit0=1</code>）：</strong>常驻循环按序消费多 <code>peer</code> 的 <code>Put/Get/Notify/Wait</code>，每条完成后写单槽完成字，直至收到 AIV 下发的 <code>FinishCcu(Stop)</code> 才退出流。' },
    { id: 'lc_stateva', stage: 1, x: 34, y: 268, w: 308, h: 32, r: 6, colorKey: 'blue',
      desc: '<strong><code>CcuExecContext bit[63:1]</code> — <code>stateVA</code>：</strong>对齐到偶数地址的运行时控制块基址，存放 <code>submitterBlockId</code>、参数环槽地址、<code>CKE</code> 门铃地址与 <code>completedVA</code> 指针。' },
    { id: 'lc_bit0', stage: 3, toggleBit: true, x: 348, y: 268, w: 90, h: 32, r: 6, colorKey: 'amber',
      desc: 'toggle' },
    { id: 'lc_recva', stage: 2, x: 482, y: 268, w: 198, h: 32, r: 6, colorKey: 'green',
      desc: '<strong><code>CcuEvent.recordVA</code>（8B GM 完成字地址）：</strong>集合模式下指向累加计数器 <code>completedVA</code>；P2P FIFO 模式下指向本条请求对应的单槽完成字地址。' },
    { id: 'lc_seq', stage: 3, toggleBit: true, x: 686, y: 268, w: 200, h: 32, r: 6, colorKey: 'violet',
      desc: 'toggle' }
  ];
}

function getC1CodeDef() {
  if (c1Mode === 'paths') {
    return {
      title: 'PTO-ISA · 三大通信路径对照（点击跳路径）',
      lang: 'cpp',
      lines: [
        ['// 点击任意路径代码行，高亮对应硬件通路', -1],
        ['// ══ 路径 A：CollEngine::AIV（UB 同步中转）', 0, 'A'],
        ['Tile<TileType::Vec, float, 32, 64> ubBuf;', 0, 'A'],
        ['TPUT(rmtGm, locGm, ubBuf); // 阻塞占用 UB', 0, 'A'],
        ['TREDUCE<CollEngine::AIV>(dst, src, SUM);', 0, 'A'],
        ['', -1],
        ['// ══ 路径 B：DmaEngine + AsyncSession', 1, 'B'],
        ['AsyncSession sess;', 1, 'B'],
        ['BuildAsyncSession<DmaEngine::URMA>(ws, sess); // 返回 bool', 1, 'B'],
        ['auto ev = TPUT_ASYNC<DmaEngine::URMA>(rmt, loc, sess, peer);', 1, 'B'],
        ['ev.Wait(sess); // 必须传回 session 查 CQ', 1, 'B'],
        ['', -1],
        ['// ══ 路径 C：CollEngine::CCU（A5 协处理器）', 2, 'C'],
        ['// __ccu__ 编译期融合提取使用 ScratchLike，运行期仅传 8B ctx', 2, 'C'],
        ['auto ms = ccu::ScratchLike(partial);', 2, 'C'],
        ['CcuEvent e1 = TREDUCE<CCU>(partial, ms, ReduceOp::Sum, ctx);', 2, 'C'],
        ['CcuEvent e2 = TBROADCAST<CCU>(out, ms, ctx, e1);', 2, 'C'],
        ['e2.Wait(); // 16B 自包含事件，无参等待！', 2, 'C']
      ]
    };
  }
  if (c1Bit0 === 0) {
    return {
      title: 'CCU 生命周期 · bit0=0（集合 Program 模式）',
      lang: 'cpp',
      lines: [
        ['// bit0 = 0：集合 Program（自动按计数结束）', -1],
        ['// ① Host 侧：RegisterCcu + LaunchCcu', 0, '①'],
        ['auto reg = RegisterCcu(ccuDev, CcuKernel<...>{}, regArgs);', 0, '①'],
        ['LaunchCcu(*reg, launchArgs); // 绑窗口与 workItemCount', 0, '①'],
        ['CcuExecContext ctx = reg->Mission().Context(); // bit0=0', 0, '①'],
        ['// ② Device 单核 AIV 提交参数 + 敲 CKE 门铃', 1, '②'],
        ['// 解 stateVA 校验 submitterBlockId', 1, '②'],
        ['auto ev = TBROADCAST<CCU>(out, ms, ctx, e1);', 1, '②'],
        ['// ③ CCU 执行微码并递增 completedVA (+1)', 2, '③'],
        ['// ④ 16B CcuEvent (seq.bit63 = 0 累加计数)', 3, '④'],
        ['if (ev.valid()) {', 3, '④'],
        ['  ev.Wait(); // dcci 轮询 *recordVA >= seq', 3, '④'],
        ['}            // 集合模式无需 FinishCcu()', 3, '④']
      ]
    };
  }
  return {
    title: 'CCU 生命周期 · bit0=1（P2P FIFO 模式）',
    lang: 'cpp',
    lines: [
      ['// bit0 = 1：常驻 P2P FIFO（须调 FinishCcu）', -1],
      ['// ① Host 侧启动常驻 FIFO 轮询微码', 0, '①'],
      ['auto reg = RegisterCcu(ccuDev, CcuP2pKernel<>{}, regArgs);', 0, '①'],
      ['LaunchCcu(*reg, launchArgs); // 常驻等待 CKE 门铃', 0, '①'],
      ['CcuExecContext ctx = reg->Mission().Context(); // bit0=1', 0, '①'],
      ['// ② Device 单核 AIV 向 FIFO 写多 peer 请求', 1, '②'],
      ['auto ev = TPUT_ASYNC_NOTIFY<CCU>(', 1, '②'],
      ['    dst, src, sig, 1, NotifyOp::Set, ctx, peer); // 仅 Set', 1, '②'],
      ['// ③ CCU 按序消费 FIFO 并写单槽完成字', 2, '③'],
      ['// ④ CcuEvent (seq.bit63 = 1 查单槽 != 0)', 3, '④'],
      ['ev.Wait();       // dcci 轮询 *recordVA != 0', 3, '④'],
      ['FinishCcu(ctx);  // ⚠️ 必调！下发 Stop 退出', 3, '④']
    ]
  };
}

function syncC1Controls() {
  const wrap = document.getElementById('c1BitToggleWrap');
  if (wrap) wrap.style.display = c1Mode === 'lifecycle' ? 'inline-flex' : 'none';
  document.querySelectorAll('[data-c1-bit]').forEach(b => {
    b.classList.toggle('active', parseInt(b.getAttribute('data-c1-bit'), 10) === c1Bit0);
  });
  if (c1CodePanel) {
    c1CodePanel.render(getC1CodeDef());
    if (c1Mode === 'paths') {
      const box = getC1Boxes().find(b => b.id === c1Sel);
      c1CodePanel.syncStep(box ? box.lane : -1);
    } else {
      const box = getC1Boxes().find(b => b.id === c1Sel);
      c1CodePanel.syncStep(box ? box.stage : 3);
    }
  }
}

function updateC1Info() {
  const el = document.getElementById('c1Info');
  if (!el) return;
  const boxes = getC1Boxes();
  const selBox = boxes.find(b => b.id === c1Sel);
  if (selBox && selBox.desc && selBox.desc !== 'toggle') {
    el.innerHTML = selBox.desc;
    return;
  }
  el.innerHTML = c1Mode === 'paths' ? C1_INFOS.paths : (c1Bit0 === 0 ? C1_INFOS.lifecycle0 : C1_INFOS.lifecycle1);
}

function drawC1(ctx, t) {
  const th = T();
  drawGridBg(ctx, C1_W, C1_H);
  const boxes = getC1Boxes();
  const colOf = key => (key === 'blue' ? th.blue : key === 'green' ? th.green : key === 'amber' ? th.amber : key === 'violet' ? th.violet : th.muted);

  if (c1Mode === 'paths') {
    txt(ctx, 'SIM C1 · 三大通信路径对比：数据通路 vs 控制句柄', 22, 22, th.blueText, 12, 'left', '800', true);
    txt(ctx, c1Sel ? '已选中模块（点空白恢复全览）' : '悬停 / 点击任意路径或模块查看详情', C1_W - 22, 22, c1Sel ? th.greenText : th.muted, 10.2, 'right', '700', true);

    const selBox = boxes.find(b => b.id === c1Sel);
    const activeLane = selBox ? selBox.lane : -1;
    const laneAlpha = idx => (activeLane < 0 || activeLane === idx ? 1 : 0.34);

    const p1 = (t * 0.42) % 1;
    const p2 = (t * 0.50 + 0.33) % 1;
    const p3 = (t * 0.58 + 0.66) % 1;

    // --- Lane 1: AIV Sync ---
    ctx.save(); ctx.globalAlpha = laneAlpha(0);
    rrect(ctx, 20, 42, 880, 104, 10, th.panel, activeLane === 0 ? th.ink2 : th.panelBorder, activeLane === 0 ? 1.8 : 1.3);
    rrect(ctx, 20, 42, 6, 104, 3, th.muted, null, 0);
    txt(ctx, '路径 A · AIV 同步搬运与归约（CollEngine::AIV）', 38, 60, th.ink, 12, 'left', '800');
    txt(ctx, 'MTE 搬运用 UB，归约才用向量算力', 884, 60, th.muted, 10.6, 'right', '700');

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

    if (p1 < 0.5) drawPolyPacket(ctx, [{ x: 172, y: 104 }, { x: 230, y: 104 }], p1 * 2, th.muted);
    else drawPolyPacket(ctx, [{ x: 456, y: 104 }, { x: 514, y: 104 }], (p1 - 0.5) * 2, th.muted);
    ctx.restore();

    // --- Lane 2: DmaEngine + AsyncSession ---
    ctx.save(); ctx.globalAlpha = laneAlpha(1);
    rrect(ctx, 20, 158, 880, 104, 10, th.panel, th.blue, activeLane === 1 ? 2.0 : 1.3);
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

    if (p2 < 0.5) drawPolyPacket(ctx, [{ x: 184, y: 214 }, { x: 226, y: 214 }], p2 * 2, th.blue);
    else drawPolyPacket(ctx, [{ x: 416, y: 214 }, { x: 458, y: 214 }], (p2 - 0.5) * 2, th.blue);
    ctx.restore();

    // --- Lane 3: CollEngine::CCU ---
    ctx.save(); ctx.globalAlpha = laneAlpha(2);
    rrect(ctx, 20, 274, 880, 104, 10, th.panel, th.green, activeLane === 2 ? 2.1 : 1.5);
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

    if (p3 < 0.5) drawPolyPacket(ctx, [{ x: 184, y: 336 }, { x: 226, y: 336 }], p3 * 2, th.green);
    else drawPolyPacket(ctx, [{ x: 416, y: 336 }, { x: 458, y: 336 }], (p3 - 0.5) * 2, th.green);
    ctx.restore();

    if (c1CodePanel && activeLane >= 0) c1CodePanel.syncStep(activeLane);
    drawStageNote(ctx, '交互提示：点击任意通信路径或内部方块可高亮聚焦并同步右侧代码；点空白处恢复全部路径', th.ink2);
  } else {
    // Mode 2: CCU Lifecycle & Interactive Bit-Field Anatomy
    const isP2p = c1Bit0 === 1;
    txt(ctx, 'SIM C1 · CCU 全生命周期与 8B CcuExecContext / 16B CcuEvent 位域解剖', 22, 22, th.greenText, 12, 'left', '800', true);
    txt(ctx, isP2p ? '当前：bit0=1 · P2P FIFO（点击下方 bit0 切换）' : '当前：bit0=0 · 集合 Program（点击下方 bit0 切换）', C1_W - 22, 22, isP2p ? th.amberText : th.blueText, 10.2, 'right', '700', true);

    const ph = (t * 0.34) % 1;
    const autoStage = ph < 0.33 ? 0 : (ph < 0.66 ? 1 : 2);
    const selBox = boxes.find(b => b.id === c1Sel);
    if (c1CodePanel) c1CodePanel.syncStep(selBox ? selBox.stage : autoStage);

    // Top Stage 1: Host
    rrect(ctx, 20, 42, 248, 174, 10, th.panel, th.blue, autoStage === 0 ? 2.1 : 1.4);
    txt(ctx, '① Host 侧预注册与启动', 34, 62, th.blueText, 12, 'left', '800');
    txt(ctx, isP2p ? '• RegisterCcu(P2P):' : '• RegisterCcu():', 34, 86, th.ink, 11, 'left', '700', true);
    txt(ctx, isP2p ? '  建常驻 P2P FIFO 轮询微码' : '  CcuDevice 申通道/合成集合微码', 34, 105, th.muted, 10.1, 'left', '600');
    txt(ctx, '• LaunchCcu():', 34, 129, th.ink, 11, 'left', '700', true);
    txt(ctx, '  绑定本轮 GM 窗口与 MemToken', 34, 148, th.muted, 10.1, 'left', '600');
    txt(ctx, isP2p ? '  启动常驻流等 AIV 写 FIFO' : '  启动流等 CKE 门铃 (N items)', 34, 166, th.muted, 10.1, 'left', '600');
    rrect(ctx, 34, 180, 220, 24, 6, th.blueFill, th.blue, 1.1);
    txt(ctx, `下发 8B ctx (bit0=${c1Bit0})`, 144, 192, th.blueText, 10.2, 'center', '700', true);

    drawOrthoTrack(ctx, [{ x: 268, y: 128 }, { x: 322, y: 128 }], true, th.blue, 2.4);
    txt(ctx, '8B ctx', 295, 112, th.blueText, 10, 'center', '700', true);

    // Top Stage 2: AIV Submitter
    rrect(ctx, 324, 42, 260, 174, 10, th.panel, th.green, autoStage === 1 ? 2.1 : 1.4);
    txt(ctx, '② AIV 核函数（单核提交者）', 338, 62, th.greenText, 12, 'left', '800');
    txt(ctx, '1. 解 stateVA 校验 submitterBlockId', 338, 86, th.ink, 10.5, 'left', '600');
    txt(ctx, isP2p ? '2. 向 P2P FIFO 写 peer/addr/len' : '2. 写本轮集合参数行 (GM / XN)', 338, 107, th.ink, 10.5, 'left', '600');
    txt(ctx, '3. dcci/dsb 后敲 CKE 门铃唤醒 CCU', 338, 128, th.ink, 10.5, 'left', '600');
    txt(ctx, '4. 立即返回 16B CcuEvent 句柄', 338, 149, th.greenText, 10.5, 'left', '700');
    txt(ctx, isP2p ? '• 轮询：ev.Wait() 查单槽 != 0' : '• 轮询：ev.Wait() 查 *rec >= seq', 338, 174, th.muted, 10.1, 'left', '600');
    txt(ctx, isP2p ? '• ⚠️ 结束必调：FinishCcu(ctx)' : '• 达 workItemCount 自动退出 ✓', 338, 195, isP2p ? th.amberText : th.greenText, 10.3, 'left', '700', true);

    drawOrthoTrack(ctx, [{ x: 584, y: 102 }, { x: 642, y: 102 }], true, th.green, 2.4);
    txt(ctx, 'CKE 门铃', 613, 86, th.greenText, 10, 'center', '700');
    drawOrthoTrack(ctx, [{ x: 642, y: 158 }, { x: 584, y: 158 }], true, th.amber, 2.2, true);
    txt(ctx, '写完成字', 613, 143, th.amberText, 10, 'center', '700');

    // Top Stage 3: CCU Hardware
    rrect(ctx, 644, 42, 256, 174, 10, th.panel, th.amber, autoStage === 2 ? 2.1 : 1.4);
    txt(ctx, '③ 片上 CCU 硬件引擎', 658, 62, th.amberText, 12, 'left', '800');
    rrect(ctx, 654, 74, 236, 62, 6, !isP2p ? th.blueFill : th.panel2, !isP2p ? th.blue : th.panelBorder, !isP2p ? 1.8 : 1);
    txt(ctx, `${!isP2p ? '▶ ' : ''}集合 Program（bit 0 = 0）`, 664, 90, !isP2p ? th.blueText : th.muted, 10.4, 'left', '800');
    txt(ctx, 'TREDUCE → 片上 MS → TBROADCAST', 664, 108, !isP2p ? th.ink2 : th.muted, 9.6, 'left', '600');
    txt(ctx, '每笔完成 completedVA 计数 +1', 664, 124, !isP2p ? th.ink2 : th.muted, 9.6, 'left', '600');

    rrect(ctx, 654, 142, 236, 64, 6, isP2p ? th.amberFill : th.panel2, isP2p ? th.amber : th.panelBorder, isP2p ? 1.8 : 1);
    txt(ctx, `${isP2p ? '▶ ' : ''}P2P FIFO（bit 0 = 1）`, 664, 158, isP2p ? th.amberText : th.muted, 10.4, 'left', '800');
    txt(ctx, '按序消费 Put / Get / Notify / Wait', 664, 176, isP2p ? th.ink2 : th.muted, 9.6, 'left', '600');
    txt(ctx, '写单槽完成字，收 Stop 后退出', 664, 193, isP2p ? th.ink2 : th.muted, 9.6, 'left', '600');

    if (ph < 0.33) drawPolyPacket(ctx, [{ x: 268, y: 128 }, { x: 322, y: 128 }], ph / 0.33, th.blue);
    else if (ph < 0.66) drawPolyPacket(ctx, [{ x: 584, y: 102 }, { x: 642, y: 102 }], (ph - 0.33) / 0.33, th.green);
    else drawPolyPacket(ctx, [{ x: 642, y: 158 }, { x: 584, y: 158 }], (ph - 0.66) / 0.34, th.amber);

    // Bottom Left: CcuExecContext (8B) — Interactive bit 0 toggle!
    rrect(ctx, 20, 232, 432, 148, 10, th.panel, th.panelBorder, 1.3);
    txt(ctx, 'CcuExecContext（8 字节 · 点击右侧 bit0 实时翻转）', 34, 252, th.ink, 11.4, 'left', '800');
    rrect(ctx, 34, 268, 308, 32, 6, th.blueFill, th.blue, 1.3);
    txt(ctx, 'bit[63:1]  stateVA 对齐基址', 188, 284, th.blueText, 10.8, 'center', '700', true);
    rrect(ctx, 348, 268, 90, 32, 6, isP2p ? th.amberFill : th.greenFill, isP2p ? th.amber : th.green, 2.0);
    txt(ctx, `bit0 = ${c1Bit0} ⇄`, 393, 284, isP2p ? th.amberText : th.greenText, 10.6, 'center', '800', true);

    txt(ctx, `${!isP2p ? '● ' : '○ '}bit 0 = 0 → 集合 Program（按 workItemCount 自动结束）`, 34, 318, !isP2p ? th.greenText : th.muted, 10.2, 'left', !isP2p ? '800' : '600');
    txt(ctx, `${isP2p ? '● ' : '○ '}bit 0 = 1 → 点对点 P2P FIFO（常驻循环等待 AIV 请求）`, 34, 339, isP2p ? th.amberText : th.muted, 10.2, 'left', isP2p ? '800' : '600');
    txt(ctx, isP2p ? '  ↳ ⚠️ 当前已选 P2P：结束必调 FinishCcu(ctx) 下发 Stop' : '  ↳ 当前已选集合 Program：无需调 FinishCcu(ctx)', 34, 360, isP2p ? th.amberText : th.greenText, 10.1, 'left', '700');

    // Bottom Right: CcuEvent (16B) — Interactive seq.bit63 linked with bit0!
    rrect(ctx, 468, 232, 432, 148, 10, th.panel, th.panelBorder, 1.3);
    txt(ctx, 'CcuEvent（16 字节 · 自包含完成凭证）', 482, 252, th.ink, 11.4, 'left', '800');
    rrect(ctx, 482, 268, 198, 32, 6, th.greenFill, th.green, 1.3);
    txt(ctx, isP2p ? 'recordVA (单槽完成字)' : 'recordVA (completedVA)', 581, 284, th.greenText, 10.2, 'center', '700', true);
    rrect(ctx, 686, 268, 200, 32, 6, isP2p ? th.amberFill : th.violetFill, isP2p ? th.amber : th.violet, 2.0);
    txt(ctx, `seq.bit63 = ${c1Bit0} ⇄`, 786, 284, isP2p ? th.amberText : th.violetText, 10.5, 'center', '800', true);

    txt(ctx, '• valid()：recordVA 与 seq 均非 0（提交失败返回空事件）', 482, 318, th.ink2, 10.2, 'left', '600');
    txt(ctx, isP2p ? '• Wait()：dcci 轮询 *recordVA != 0 + pipe_barrier(ALL)' : '• Wait()：dcci 轮询 *recordVA >= seq + pipe_barrier(ALL)', 482, 339, isP2p ? th.amberText : th.violetText, 10.2, 'left', '700');
    txt(ctx, '• 点击 bit0 或 seq.bit63 可实时切换两种编码语义对比', 482, 360, th.muted, 10.1, 'left', '600');

    drawStageNote(ctx, '交互提示：直接点击画布中的 bit0 / seq.bit63 切换编码语义，或点击 ①Host / ②AIV / ③CCU 查看生命周期细节', th.greenText);
  }

  // Draw hover / selection halo on interactive boxes
  boxes.forEach(b => {
    const isSel = b.id === c1Sel;
    const isHov = b.id === c1Hover && !isSel;
    if (isSel || isHov) drawInteractiveBoxHalo(ctx, b, colOf(b.colorKey), isSel, isHov);
  });
}

// =========================================================================
// SIM C2: SDMA ASYNC GET/PUT + A3/A5 MATRIX + SIMT BATCH + FALLBACK
// =========================================================================
let c2Arch = 'a5';      // 'a5' | 'a3'
let c2Dir = 'get';      // 'get' | 'put'
let c2Batch = 4;        // 4 | 64
let c2LockStep = null;  // null = auto cycle, 0..4 = locked step
let c2Sel = null;       // selected hardware box id
let c2Hover = null;     // hovered box or step id
let c2Lang = 'cpp';     // 'cpp' | 'pto'
let c2CodePanel = null;
let c2LastRenderedStep = -1;

// The small data views use the same step and clock as their hardware diagrams.
function walkFrame(id, key, step, progress, packet) {
  const view = document.getElementById(id);
  const moving = progress !== null;
  if (moving) view.style.setProperty('--progress', `${8 + progress * 84}%`);
  const frame = `${key}:${step}:${packet}:${moving}`;
  if (view.dataset.frame === frame) return null;
  view.dataset.frame = frame;
  view.dataset.step = step;
  view.classList.toggle('is-moving', moving);
  view.querySelector('.walk-packet').textContent = packet;
  return view;
}

function drawDirectionWalk(step, p) {
  const put = c2Dir === 'put';
  const fallback = c2IsFallback();
  const walk = walkFrame('c2Walk', c2Arch + c2Dir, step, step === 2 ? p : null, 'X');
  if (!walk) return;
  document.getElementById('pushRank').classList.toggle('is-caller', put);
  document.getElementById('pullRank').classList.toggle('is-caller', !put);
  document.getElementById('recvX').textContent = step > 2 ? '数据 X' : step === 2 ? '接收中' : '等待写入';
  document.getElementById('directionEngine').textContent = fallback ? 'MTE2 → UB → MTE3' : `SDMA · ${put ? 'PUT' : 'GET'}`;
  walk.querySelector('.walk-caption').textContent = fallback
    ? 'Rank 0 推送。A5 这次不提交 SDMA 任务，V 核借用片上 UB 分块写到 Rank 1，搬完才返回。'
    : `${put ? 'Rank 0 推送，用 Rank 0' : 'Rank 1 拉取，用 Rank 1'} 的 SDMA。${['先写地址和长度，还没有搬 X。', '通知引擎取任务，拿到事件。', 'X 从 0 到 1，不经过 V 核的 UB。', '数据写完，引擎记录本次序号。', '发起方检查完成记录。'][step]}`;
}

function c2IsFallback() { return c2Arch === 'a5' && c2Dir === 'put'; }
function c2UseSimt() { return c2Arch === 'a5' && c2Batch >= 64 && !c2IsFallback(); }

const C2_STEPS_META = [
  { title: '① 写 SQE', sub: 'SQ + 哨兵' },
  { title: '② 敲 Doorbell', sub: 'dcci+dsb' },
  { title: '③ 并发搬运', sub: 'GM↔GM 0-UB' },
  { title: '④ 写完成标志', sub: 'postDone=7' },
  { title: '⑤ Wait 确认', sub: 'MTE2 8B' }
];

function getC2StepInfo(step) {
  if (c2IsFallback()) {
    return '<strong>Rank 0 执行 PUT：</strong>MTE2 把 X 的一块从本卡 HBM 读入片上 UB，MTE3 再写到 Rank 1 已映射的接收区。逐块搬完才返回已完成的事件（<code>handle=0</code>）。这里 <code>Wait</code> 立即成功，往后挪它也不会让 SDMA 在后台搬运。';
  }
  const dirTxt = c2Dir === 'get' ? '<code>TGET_ASYNC&lt;SDMA&gt;</code>（远端 HBM → 本卡 HBM）' : '<code>TPUT_ASYNC&lt;SDMA&gt;</code>（本卡 HBM → 远端 HBM · A2/A3 原生异步）';
  const simtNote = c2UseSimt() ? '本例用 SIMT 线程并行写 64 条数据任务。' : `本例由标量单元顺序填写 ${c2Batch} 条数据任务。`;
  const arr = [
    `<strong>① 写任务单（${dirTxt}）：</strong>${simtNote} 每条 SQE 占 64 B，写明源地址、目的地址和长度。队尾还要加一条写完成标志的任务。`,
    `<strong>② 敲门铃：</strong>让队列内容对 SDMA 可见，再更新队尾，通知它来取任务。调用方拿到事件，稍后用它检查进度。`,
    `<strong>③ SDMA 搬 X：</strong>从 Rank 0 的 HBM 直接搬到 Rank 1 的 HBM。V 核可以先做不依赖 X 的计算；要读 X 的任务必须等它到齐。`,
    '<strong>④ 写完成标志：</strong>同一队列里，排在数据任务后面的哨兵把序号 7 写到本卡的 <code>postDone</code>。8 B 是写入的标志大小。',
    `<strong>⑤ Wait 确认（仅借 8B UB）：</strong>AIV 调用 <code>ev.Wait(session)</code>，借用 <code>MTE2</code> 仅把这 <strong>8 字节</strong> <code>postDone</code> 搬入 <code>UB scratch</code>（绕开 DCache 脏缓存），<code>Scalar</code> 读到 <code>&gt;= 7</code> 即确认安全可用。`
  ];
  return arr[step] || arr[0];
}

function getC2Boxes() {
  const isFb = c2IsFallback();
  const boxes = [
    { id: 'c2_postdone', x: 40, y: 68, w: 226, h: 48, r: 7, colorKey: 'amber',
      desc: '<strong><code>postDone (8B)</code> 完成标志槽：</strong>SDMA 无独立硬件 CQ，靠末尾哨兵 SQE 严格保序写入 <code>postId</code>；所有数据块写完前该槽位绝不更新。' },
    { id: 'c2_sq', x: 40, y: 124, w: 226, h: 74, r: 7, colorKey: 'blue',
      desc: '<strong><code>SQ</code> 环形任务队列（64B / 条）：</strong>由 Host <code>SdmaWorkspaceManager</code> 分配在 HBM 中；每条数据 SQE 携带源/目的 64 位共享 VA（不传 <code>peer</code>）与长度，末尾紧跟 1 条哨兵 SQE。' },
    { id: 'c2_locdata', x: 40, y: 206, w: 226, h: 54, r: 7, colorKey: 'green',
      desc: c2Dir === 'get'
        ? '<strong>本卡目的数据区 (GM)：</strong>SDMA 引擎直接经 HBM 控制器写入本卡显存，零字节经过 AIV 片上 UB。'
        : (isFb ? '<strong>本卡源数据区 (GM · A5 回退)：</strong>因 A5 SDMA 不支持写方向，被 AIV <code>MTE2</code> 逐块读入 UB 再由 <code>MTE3</code> 写远端。' : '<strong>本卡源数据区 (GM · A2/A3 异步 PUT)：</strong>SDMA 硬件直接从本卡 HBM 读取并经 HCCS 写往远端 HBM，不经 UB。') },
    { id: 'c2_ub', x: 380, y: 68, w: 246, h: 86, r: 7, colorKey: isFb ? 'amber' : 'violet',
      desc: isFb
        ? '<strong>UB 临时区：</strong>这次 V 核用它中转 X。每写完一块，再把下一块读进同一块临时区。'
        : '<strong>Unified Buffer (UB · 仅借 8B)：</strong>大块 Tensor 零字节经过 UB；仅在步骤 ⑤ <code>Wait</code> 时借用 8B <code>tmpBuf</code> 接收 <code>MTE2</code> 读回的 <code>postDone</code>，避免 Scalar 读到 DCache 旧缓存。' },
    { id: 'c2_alu', x: 638, y: 68, w: 250, h: 86, r: 7, colorKey: isFb ? 'rose' : 'green',
      desc: isFb
        ? '<strong>同步搬运：</strong>这里用到 MTE2、MTE3 和 UB。调用返回后才执行后面的代码，并不需要向量单元来算加法。'
        : '<strong>向量计算：</strong>SDMA 在后台搬数据时，V 核有机会同时做另一批独立计算。' },
    { id: 'c2_dcache', x: 380, y: 164, w: 116, h: 96, r: 7, colorKey: 'amber',
      desc: '<strong>Scalar DCache（<code>dcci + dsb</code>）：</strong>写完 SQE 后必须刷出缓存行并插内存屏障，保证 AI Core 外部的 SDMA 硬件读到完整最新的 64B 任务单。' },
    { id: 'c2_su', x: 508, y: 164, w: 244, h: 96, r: 7, colorKey: 'blue',
      desc: '<strong>Scalar (SU) + <code>AsyncSession</code>：</strong>标量总控维护 <code>sq_tail</code> 与单调递增的 <code>postId</code>，拼装 SQE、写 MMIO Doorbell 并在 <code>ev.Wait(session)</code> 校验完成值。' },
    { id: 'c2_simt', x: 764, y: 164, w: 124, h: 96, r: 7, colorKey: 'violet',
      desc: c2Arch === 'a5'
        ? '<strong>Ascend A5 <code>SIMT Unit</code>：</strong>当单次大块搬运拆出的 64B SQE 达到 <code>&ge; 64</code> 条（<code>kSdmaSimtSqeThreshold = 64</code>）时，A5 自动拉起 SIMT 多线程并行 <code>__stg</code> 写入 HBM SQ，大幅缩短发射开销（细节见下方 SIM C2-B）。'
        : '<strong>SIMT Unit（仅 Ascend A5 具备）：</strong>Ascend A2/A3 无 SIMT 单元，所有 SQE 均由 Scalar (SU) 单线程顺序写入 SQ。' },
    { id: 'c2_sdma', x: 28, y: 300, w: 304, h: 96, r: 10, colorKey: 'amber',
      desc: isFb
        ? '<strong>SDMA 没有收到任务：</strong>A5 的 PUT 走 PTO-ISA 的同步回退分支，不是 SDMA 在调用 MTE。'
        : '<strong>SDMA 系统级搬运引擎 + MMIO Doorbell：</strong>挂接在 AI Core 外部的 HBM 与片间总线之间；收到新 <code>tail</code> 后顺序取 SQE、查 SMMU 页表并直驱 HBM ↔ HBM 搬运。' },
    { id: 'c2_peer', x: 390, y: 300, w: 254, h: 96, r: 10, colorKey: 'blue',
      desc: '<strong>远端卡 HBM：</strong>这里只访问预先映射的通信窗口。目标地址已经指向相应的卡，SDMA 调用无需再传 peer。' }
  ];
  if (!isFb) {
    boxes.push(...getCanvasStepRects(C2_STEPS_META, 408, C2_W, { padX: 28, h: 38 }));
  }
  return boxes;
}

function getC2CodeDef() {
  const isFb = c2IsFallback();
  const isGet = c2Dir === 'get';
  const api = isGet ? 'TGET_ASYNC' : 'TPUT_ASYNC';
  const ptoOp = isGet ? 'pto.comm.tget_async' : 'pto.comm.tput_async';
  const archTag = c2Arch === 'a5' ? 'A5' : 'A2/A3';

  if (isFb) {
    if (c2Lang === 'pto') {
      return {
        title: `PTO IR · A5 PUT 同步回退`,
        lang: 'pto',
        lines: [
          ['// ⚠️ A5 SDMA 不支持写方向 PUT，底层退回同步循环', -1],
          ['%sess = pto.comm.build_async_session(%ub_256b, %ws :', 0],
          ['    !pto.tile_buf<vec, 1x256xi8>, !pto.ptr<i8, gm>)', 0],
          ['    {sync_id = 0 : i32} -> !pto.async_session', 0],
          ['// 展开为 MTE2(GM→UB) + MTE3(UB→远端GM) 阻塞循环', 2],
          ['%ev = pto.comm.tput_async(%rmt, %loc, %sess :', 2],
          ['    !pto.partition_tensor_view<1048576xf32>,', 2],
          ['    !pto.partition_tensor_view<1048576xf32>,', 2],
          ['    !pto.async_session) -> !pto.async_event // 事件 handle = 0', 2],
          ['// ✅ A5 真异步 PUT 请改用 URMA 或 CCU', -1]
        ]
      };
    }
    return {
      title: 'C++ · A5 PUT 同步回退',
      lang: 'cpp',
      lines: [
        ['// ⚠️ A5 的 SDMA PUT 接口走同步回退，GET 可异步', -1],
        ['AsyncSession sess;', 0],
        ['BuildAsyncSession<DmaEngine::SDMA>(ubBuf, ws, sess, 0);', 0],
        ['// 底层回退：同步分块循环 (MTE2→ubBuf→MTE3，占 syncId)', 2],
        ['AsyncEvent ev = TPUT_ASYNC<DmaEngine::SDMA>(', 2],
        ['    remoteGm, localGm, sess); // 同步完成，事件 handle = 0', 2],
        ['ev.Wait(sess); // 已完成，本次直接返回 true', 2],
        ['// TPUT_ASYNC<DmaEngine::URMA>(rmt, loc, urmaSess, peer);', -1]
      ]
    };
  }

  if (c2Lang === 'pto') {
    return {
      title: `PTO IR · SDMA ${isGet ? 'GET' : 'PUT'} (${archTag}${c2UseSimt() ? '+SIMT' : ''})`,
      lang: 'pto',
      lines: [
        [`// ${archTag} SDMA 真异步（共享 VA，无需 peer，1D 连续视图）`, -1],
        ['%sess = pto.comm.build_async_session(%ub_256b, %ws :', -1],
        ['    !pto.tile_buf<vec, 1x256xi8>, !pto.ptr<i8, gm>)', -1],
        ['    {sync_id = 0 : i32} -> !pto.async_session', -1],
        [`// ① 写 ${c2Batch} 条 64B SQE + 1 条写 8B 标志的哨兵 SQE`, 0],
        [`%ev = ${ptoOp}(%${isGet ? 'loc' : 'rmt'}, %${isGet ? 'rmt' : 'loc'}, %sess :`, 0],
        [`    !pto.partition_tensor_view<${c2Batch * 262144}xf32>,`, 0],
        [`    !pto.partition_tensor_view<${c2Batch * 262144}xf32>,`, 1],
        ['    !pto.async_session) -> !pto.async_event // ② 两阶段敲 DB', 1],
        ['// ③ 后台 SDMA HBM↔HBM 直搬，AIV 并行向量计算', 2],
        ['pto.tadd ins(%tileA, %tileB) outs(%tileC)', 2],
        ['// ④ 哨兵 SQE 写 postDone；⑤ MTE2 仅搬 8B 查完', 3],
        ['%ok = pto.comm.wait_async_event(%ev, %sess :', 4],
        ['    !pto.async_event, !pto.async_session) -> i1', 4]
      ]
    };
  }
  return {
    title: `SDMA ${isGet ? 'TGET' : 'TPUT'} (${archTag}${c2UseSimt() ? '+SIMT' : ''})`,
    lang: 'cpp',
    lines: [
      [`// ${archTag} SDMA 真异步：共享 VA 查 SMMU，不传 peer`, -1],
      ['// ubScratch 最小 8B（推荐 256B），scratch 在前 ws 在后', -1],
      ['AsyncSession sess;', -1],
      ['bool ok = BuildAsyncSession<DmaEngine::SDMA>(ubScratch, ws, sess, 0);', -1],
      [`// ① ${c2UseSimt() ? 'SIMT 多线程 __stg 并行' : 'Scalar 顺序'}写 ${c2Batch} 条 SQE + 哨兵 SQE（每块 1 MiB）`, 0],
      [`AsyncEvent ev = ${api}<DmaEngine::SDMA>(`, 0],
      [`    ${isGet ? 'localGm, remoteGm' : 'remoteGm, localGm'}, sess); // ② 两阶段敲 DB`, 1],
      ['// ③ 外部 SDMA 后台 HBM↔HBM 直搬，可算另一批数据', 2],
      ['TADD(tileC, tileA, tileB); // 不依赖接收区的计算', 2],
      ['// ④ 同一 SQ 严格保序：数据写完后哨兵写 postDone=7', 3],
      ['// ⑤ 借 MTE2 搬 8B postDone→ubScratch，Scalar 查 >= 7', 4],
      ['ev.Wait(sess); // ✓ 确认数据写完后再使用', 4]
    ]
  };
}

function syncC2Ui() {
  const isFb = c2IsFallback();
  document.querySelectorAll('[data-c2-batch]').forEach(b => { b.disabled = isFb; });
  const stepsBar = document.getElementById('c2StepsBar');
  if (stepsBar) {
    stepsBar.querySelectorAll('[data-c2-step]').forEach(b => {
      b.disabled = isFb;
      b.style.opacity = isFb ? '0.45' : '1';
      const v = b.getAttribute('data-c2-step');
      const act = c2LockStep === null ? v === 'auto' : v === String(c2LockStep);
      b.classList.toggle('active', act);
    });
  }
  const badge = document.getElementById('c2StateBadge');
  if (badge) {
    const aLbl = c2Arch === 'a5' ? 'A5' : 'A2/A3';
    const dLbl = c2Dir === 'get' ? 'TGET_ASYNC' : 'TPUT_ASYNC';
    if (isFb) {
      badge.textContent = '⚠️ A5 · TPUT_ASYNC · 回退同步 MTE2→UB→MTE3';
      badge.style.color = 'var(--rose)';
      badge.style.background = 'var(--rose-soft)';
      badge.style.borderColor = 'var(--rose)';
    } else {
      badge.textContent = `${aLbl} · ${dLbl} · 真硬件异步${c2UseSimt() ? ' + SIMT' : ''} ✓`;
      badge.style.color = '';
      badge.style.background = '';
      badge.style.borderColor = '';
    }
  }
  if (c2CodePanel) {
    c2CodePanel.render(getC2CodeDef());
    c2CodePanel.syncStep(isFb ? 2 : (c2LockStep !== null ? c2LockStep : Math.max(0, c2LastRenderedStep)));
  }
  updateC2Info(c2LockStep !== null ? c2LockStep : Math.max(0, c2LastRenderedStep));
}

function updateC2Info(step) {
  const el = document.getElementById('c2Info');
  if (!el) return;
  if (c2Sel) {
    const b = getC2Boxes().find(x => x.id === c2Sel);
    if (b && b.desc) { el.innerHTML = b.desc; return; }
  }
  el.innerHTML = getC2StepInfo(step);
}

function drawC2(ctx, t) {
  const th = T();
  drawGridBg(ctx, C2_W, C2_H);

  const isFallback = c2IsFallback();
  const useSimt = c2UseSimt();
  const isPut = c2Dir === 'put';
  const stepDur = 2.6;
  const totalCycle = stepDur * 5;
  const ct = t % totalCycle;
  const step = isFallback ? 2 : (c2LockStep !== null ? c2LockStep : Math.floor(ct / stepDur));
  const p = isFallback ? ((t * 0.65) % 1) : (c2LockStep !== null ? ((t * 0.45) % 1) : (ct - step * stepDur) / stepDur);
  drawDirectionWalk(step, p);
  if (c2LockStep === null && !isFallback && step !== c2LastRenderedStep) {
    c2LastRenderedStep = step;
    if (!c2Sel) updateC2Info(step);
  }
  if (c2CodePanel) c2CodePanel.syncStep(step);

  const archStr = c2Arch === 'a5' ? 'Ascend A5' : 'Ascend A2/A3';
  const opStr = isPut ? 'TPUT_ASYNC<SDMA>' : 'TGET_ASYNC<SDMA>';
  txt(ctx, isFallback ? 'SIM C2 · Ascend A5 TPUT_ASYNC<SDMA> 同步回退路径（未使用 SDMA 硬件）' : `SIM C2 · ${archStr} SDMA 真硬件异步全流程（${opStr}）`, 22, 22, isFallback ? th.amberText : th.blueText, 12, 'left', '800', true);
  txt(ctx, isFallback ? '回退：GM → MTE2 → UB scratch → MTE3 → 远端 GM' : `步骤 ${step + 1} / 5 · ${isPut ? '本卡→远端' : '远端→本卡'}直搬，点击模块或底部步骤条联动`, C2_W - 22, 22, isFallback ? th.amberText : th.greenText, 10.2, 'right', '700', true);

  // ---------- TOP LEFT: LOCAL HBM ----------
  rrect(ctx, 28, 40, 250, 232, 10, th.panel, th.blue, 1.3);
  txt(ctx, isPut ? '本卡 Rank 0 · HBM' : '本卡 Rank 1 · HBM', 40, 56, th.blueText, 11.4, 'left', '800');

  const postDoneWritten = !isFallback && (step > 3 || (step === 3 && p > 0.72));
  rrect(ctx, 40, 68, 226, 48, 7, th.panel2, (!isFallback && (step === 3 || step === 4)) ? th.amber : th.panelBorder, (!isFallback && (step === 3 || step === 4)) ? 2 : 1.1);
  txt(ctx, 'postDone (8B)', 50, 84, th.ink, 11, 'left', '700', true);
  txt(ctx, '完成标志槽', 50, 102, th.muted, 9.6, 'left', '600');
  rrect(ctx, 186, 78, 70, 26, 5, postDoneWritten ? th.greenFill : th.slotFill, postDoneWritten ? th.green : th.slotBorder, 1.3);
  txt(ctx, postDoneWritten ? 'val=7 ✓' : 'val=0', 221, 91, postDoneWritten ? th.greenText : th.muted, 10.2, 'center', '800', true);

  // SQ Ring Queue
  const sqActive = !isFallback && step === 0;
  rrect(ctx, 40, 124, 226, 74, 7, th.panel2, sqActive ? th.blue : th.panelBorder, sqActive ? 2 : 1.1);
  txt(ctx, isFallback ? 'SQ 未使用' : `SQ：${c2Batch} 条数据任务 + 1 条哨兵`, 50, 141, th.ink, 10.6, 'left', '700');
  const sqLabels = c2Batch >= 64 ? ['D0..20', 'D21..41', 'D42..63', '哨兵'] : ['D0', 'D1', 'D2..3', '哨兵'];
  const filledCount = isFallback ? 0 : (step === 0 ? Math.min(4, Math.floor(p * 4.4)) : 4);
  const consumedCount = isFallback ? 0 : (step < 2 ? 0 : (step === 2 ? Math.min(3, Math.floor(p * 3.5)) : 4));
  for (let i = 0; i < 4; i++) {
    const sx = 48 + i * 53;
    let sf = th.slotFill, ss = th.slotBorder, st = th.muted;
    if (i < consumedCount) { sf = th.greenFill; ss = th.green; st = th.greenText; }
    else if (i < filledCount) { sf = i === 3 ? th.amberFill : th.blueFill; ss = i === 3 ? th.amber : th.blue; st = i === 3 ? th.amberText : th.blueText; }
    rrect(ctx, sx, 156, 48, 30, 5, sf, ss, 1.3);
    txt(ctx, sqLabels[i], sx + 24, 171, st, c2Batch >= 64 && i < 3 ? 8.6 : 10.2, 'center', '700', i < 3);
  }

  // Local Data Area
  const locProg = isPut ? 1 : (step < 2 ? 0 : (step === 2 ? Math.min(1, p * 1.1) : 1));
  rrect(ctx, 40, 206, 226, 54, 7, th.panel2, (!isFallback && step === 2) ? th.green : (isFallback ? th.amber : th.panelBorder), ((!isFallback && step === 2) || isFallback) ? 2 : 1.1);
  txt(ctx, isPut ? '本卡源数据区 (GM)' : '本卡目的数据区 (GM)', 50, 224, th.ink, 10.8, 'left', '700');
  rrect(ctx, 50, 237, 204, 14, 4, th.slotFill, th.slotBorder, 1);
  if (locProg > 0.01) {
    rrect(ctx, 50, 237, Math.round(204 * locProg), 14, 4, isFallback ? th.amber : (isPut ? th.blue : th.green), null, 0);
  }

  // ---------- TOP RIGHT: AIV VECTOR CORE ----------
  rrect(ctx, 368, 40, 532, 232, 10, th.panel, isFallback ? th.amber : th.green, 1.3);
  txt(ctx, `AIV · Vector Core（${archStr}）`, 382, 56, isFallback ? th.amberText : th.greenText, 11.4, 'left', '800');

  // UB box
  const ubActive = isFallback || (!isFallback && step === 4);
  rrect(ctx, 380, 68, 246, 86, 7, th.panel2, isFallback ? th.amber : (step === 4 ? th.violet : th.panelBorder), ubActive ? 2 : 1.1);
  txt(ctx, `Unified Buffer (UB · ${c2Arch === 'a5' ? '256KB' : '192KB'})`, 392, 86, th.ink, 10.8, 'left', '700');
  dashedRect(ctx, 392, 99, 222, 44, 6, isFallback ? th.amberFill : (step === 2 ? th.greenFill : th.slotFill), isFallback ? th.amber : (step === 4 ? th.violet : th.slotBorder), 1.3);
  if (isFallback) {
    txt(ctx, 'scratch 逐块中转 X', 503, 114, th.amberText, 10.4, 'center', '800');
    txt(ctx, 'MTE2 读入 → MTE3 写出远端', 503, 131, th.muted, 9.6, 'center', '600');
  } else {
    txt(ctx, 'scratch (UB ≥8B / 推荐 256B)', 503, 113, th.muted, 9.6, 'center', '700', true);
    const ubStatus = step === 2 ? '数据无需 UB 中转' : (step === 4 ? (p > 0.55 ? '*ubPtr == 7 (>= id) ✓' : 'MTE2 仅搬 8B 到 UB...') : '大块数据完全不经过 UB');
    txt(ctx, ubStatus, 503, 131, step === 2 ? th.greenText : (step === 4 ? (p > 0.55 ? th.greenText : th.violetText) : th.muted), 10.2, 'center', '700', step === 4 && p > 0.55);
  }

  // VReg + SIMD ALU box
  const aluRunning = !isFallback && step === 2;
  rrect(ctx, 638, 68, 250, 86, 7, th.panel2, aluRunning ? th.green : (isFallback ? th.rose : th.panelBorder), (aluRunning || isFallback) ? 2 : 1.1);
  txt(ctx, c2Arch === 'a5' ? 'VReg + SIMD ALU' : 'Vector SIMD ALU', 650, 86, th.ink, 11, 'left', '700');
  rrect(ctx, 650, 101, 226, 42, 6, aluRunning ? th.greenFill : (isFallback ? th.roseFill : th.slotFill), aluRunning ? th.green : (isFallback ? th.rose : th.slotBorder), 1.3);
  let aluText = '待命';
  let aluColor = th.muted;
  if (isFallback) { aluText = '同步路径，搬完再返回'; aluColor = th.roseText; }
  else if (step === 0) { aluText = useSimt ? 'SIMT 并发填 64 条 SQE 中' : 'Scalar 写 SQE 中'; }
  else if (step === 1) { aluText = p > 0.65 ? '门铃已敲，立刻启动计算！' : '准备切换至向量计算'; aluColor = p > 0.65 ? th.greenText : th.muted; }
  else if (step === 2) { aluText = '计算不依赖 X 的另一批数据'; aluColor = th.greenText; }
  else if (step === 3) { aluText = '计算收尾，准备调用 Wait'; }
  else if (step === 4) { aluText = p > 0.55 ? '✓ 数据就绪，可安全消费' : '等待 8B 完成标志...'; aluColor = p > 0.55 ? th.greenText : th.violetText; }
  txt(ctx, aluText, 763, 122, aluColor, 10.4, 'center', '800');

  // DCache
  rrect(ctx, 380, 164, 116, 96, 7, th.panel2, (!isFallback && step === 1) ? th.amber : th.panelBorder, (!isFallback && step === 1) ? 2 : 1.1);
  txt(ctx, 'DCache', 438, 190, th.ink, 11, 'center', '700');
  txt(ctx, 'dcci 刷新缓存', 438, 214, (!isFallback && step === 1) ? th.amberText : th.muted, 10, 'center', '700', true);
  txt(ctx, 'dsb 保序', 438, 234, (!isFallback && step === 1) ? th.amberText : th.muted, 10, 'center', '700', true);

  // Scalar SU + AsyncSession
  const suHighlight = !isFallback && (step === 0 || step === 1 || step === 4);
  rrect(ctx, 508, 164, 244, 96, 7, th.panel2, suHighlight ? (step === 1 ? th.amber : th.blue) : th.panelBorder, suHighlight ? 2 : 1.1);
  txt(ctx, 'Scalar (SU) + AsyncSession', 520, 184, th.ink, 10.8, 'left', '700');
  txt(ctx, '维护 sq_tail / postId 状态', 520, 203, th.muted, 9.8, 'left', '600');
  rrect(ctx, 520, 216, 220, 32, 6, th.slotFill, (!isFallback && step === 4 && p > 0.55) ? th.green : th.slotBorder, 1.2);
  let evTxt = 'session 就绪', evCol = th.muted;
  if (isFallback) { evTxt = 'while 循环分块搬运 → 返 0'; evCol = th.amberText; }
  else if (step === 0) { evTxt = useSimt ? '派发 SIMT 写 64×SQE' : `写入 64B SQE × ${c2Batch}`; evCol = th.blueText; }
  else if (step === 1) { evTxt = p > 0.6 ? '返 AsyncEvent(id=7)' : 'dcci + dsb + 敲门铃'; evCol = p > 0.6 ? th.greenText : th.amberText; }
  else if (step === 2) { evTxt = 'AsyncEvent(id=7) 在途'; evCol = th.muted; }
  else if (step === 3) { evTxt = '等待 postDone == 7'; evCol = th.amberText; }
  else if (step === 4) { evTxt = p > 0.55 ? '✓ ev.Wait(session) 返回' : 'ev.Wait(session) 轮询中'; evCol = p > 0.55 ? th.greenText : th.violetText; }
  txt(ctx, evTxt, 630, 232, evCol, 10.2, 'center', '700', true);

  // SIMT Unit
  const simtActive = useSimt && step === 0;
  rrect(ctx, 764, 164, 124, 96, 7, simtActive ? th.violetFill : th.panel2, simtActive ? th.violet : th.panelBorder, simtActive ? 2.2 : 1.1);
  txt(ctx, 'SIMT Unit', 826, 186, simtActive ? th.violetText : (c2Arch === 'a3' ? th.muted : th.ink), 11, 'center', '800');
  if (c2Arch === 'a3') {
    txt(ctx, 'A2/A3 无此单元', 826, 210, th.muted, 9.4, 'center', '600');
    txt(ctx, '由 Scalar 串行写', 826, 229, th.muted, 9.2, 'center', '600');
  } else if (simtActive) {
    txt(ctx, '⚡ 并行填 64 SQE', 826, 210, th.violetText, 9.6, 'center', '800');
    txt(ctx, '多线程低延迟发射', 826, 229, th.ink2, 9.2, 'center', '600');
  } else {
    txt(ctx, 'A5 批量≥64 启用', 826, 210, th.muted, 9.4, 'center', '600');
    txt(ctx, '多线程写 SQE', 826, 229, th.muted, 9.4, 'center', '600');
  }

  // ---------- SEPARATOR ----------
  ctx.save();
  ctx.strokeStyle = th.panelBorder;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(20, 286);
  ctx.lineTo(900, 286);
  ctx.stroke();
  ctx.restore();
  txt(ctx, `▼ AI Core 外部：SoC / 片间互联总线（${c2Arch === 'a3' ? 'HCCS' : 'UB 灵衢'} + SMMU 页表共享 VA 路由）`, 896, 280, th.muted, 9.8, 'right', '700');

  // ---------- BOTTOM: SDMA ENGINE + PEER HBM + A5 NOTE ----------
  const sdmaActive = !isFallback && (step === 2 || step === 3);
  rrect(ctx, 28, 300, 304, 96, 10, th.panel, isFallback ? th.panelBorder : th.amber, sdmaActive ? 2.2 : 1.3);
  txt(ctx, 'SDMA 硬件引擎', 40, 320, isFallback ? th.muted : th.amberText, 11.6, 'left', '800');
  const bellRung = !isFallback && (step > 1 || (step === 1 && p > 0.72));
  rrect(ctx, 210, 308, 110, 24, 5, bellRung ? th.amberFill : th.slotFill, bellRung ? th.amber : th.slotBorder, 1.2);
  txt(ctx, isFallback ? '未唤醒' : (bellRung ? `DB: tail=${c2Batch} 🔔` : 'DB: tail=0'), 265, 320, isFallback ? th.muted : (bellRung ? th.amberText : th.muted), 9.8, 'center', '700', true);

  rrect(ctx, 40, 342, 280, 40, 6, th.panel2, th.slotBorder, 1.1);
  if (!isFallback && step === 2) {
    rrect(ctx, 40, 342, Math.round(280 * Math.min(1, p * 1.05)), 40, 6, th.amberFill, null, 0);
  }
  const sdmaStatus = isFallback
    ? '空闲（本次 PUT 由 V 核完成）'
    : (step === 0 ? '空闲 · 等待 Doorbell 唤醒'
      : (step === 1 ? (p > 0.72 ? '🔔 已唤醒！准备取 SQE' : '空闲 · 等待 Doorbell')
        : (step === 2 ? `${isPut ? '本卡→远端' : '远端→本卡'}直搬 ${Math.round(Math.min(100, p * 105))}%`
          : (step === 3 ? '数据写完 → 执行末尾哨兵 SQE' : '本轮完成 · 回到空闲'))));
  txt(ctx, sdmaStatus, 180, 362, isFallback ? th.muted : (step === 2 ? th.amberText : th.ink2), 10.4, 'center', '700');

  // Peer HBM
  const peerFill = isFallback ? Math.max(0, 2 * p - 1) : (isPut ? (step < 2 ? 0 : (step === 2 ? Math.min(1, p * 1.1) : 1)) : 1);
  rrect(ctx, 390, 300, 254, 96, 10, th.panel, (isFallback || step === 2) ? th.green : th.blue, (isFallback || step === 2) ? 2 : 1.3);
  txt(ctx, isPut ? '远端 Rank 1 · 接收区' : '远端 Rank 0 · 发送区', 402, 320, th.blueText, 11.2, 'left', '800');
  rrect(ctx, 402, 336, 230, 48, 6, th.panel2, th.slotBorder, 1);
  txt(ctx, 'SMMU 共享 VA 路由（无需 peer）', 517, 353, th.ink2, 10, 'center', '600');
  rrect(ctx, 414, 366, 206, 10, 3, th.slotFill, th.slotBorder, 1);
  if (peerFill > 0.01) {
    rrect(ctx, 414, 366, Math.round(206 * peerFill), 10, 3, isFallback ? th.amber : (isPut ? th.green : th.blue), null, 0);
  }

  // A3 vs A5 Matrix Card
  rrect(ctx, 660, 300, 240, 96, 10, th.panel, th.panelBorder, 1.2);
  txt(ctx, 'A3 vs A5 硬件差异矩阵', 674, 320, th.ink, 11.2, 'left', '800');
  txt(ctx, `${c2Arch === 'a3' ? '▶ ' : '• '}A2/A3：PUT / GET 均真异步`, 674, 342, c2Arch === 'a3' ? th.greenText : th.muted, 9.8, 'left', c2Arch === 'a3' ? '800' : '600');
  txt(ctx, `${c2Arch === 'a5' && !isPut ? '▶ ' : '• '}A5 GET：走真 SDMA 硬件异步`, 674, 361, (c2Arch === 'a5' && !isPut) ? th.blueText : th.muted, 9.8, 'left', (c2Arch === 'a5' && !isPut) ? '800' : '600');
  txt(ctx, `${isFallback ? '▶ ' : '• '}A5 PUT：回退 MTE2→UB→MTE3`, 674, 380, isFallback ? th.roseText : th.muted, 9.8, 'left', isFallback ? '800' : '600');

  // ---------- TRACKS & ANIMATED PACKETS ----------
  if (!isFallback) {
    const trSqe = [{ x: 508, y: 204 }, { x: 332, y: 204 }, { x: 332, y: 158 }, { x: 270, y: 158 }];
    const trSimtSqe = [{ x: 826, y: 260 }, { x: 826, y: 270 }, { x: 342, y: 270 }, { x: 342, y: 170 }, { x: 270, y: 170 }];
    const trBell = [{ x: 604, y: 260 }, { x: 604, y: 276 }, { x: 348, y: 276 }, { x: 348, y: 320 }, { x: 324, y: 320 }];
    const trDin = isPut ? [{ x: 152, y: 260 }, { x: 152, y: 298 }] : [{ x: 390, y: 360 }, { x: 334, y: 360 }];
    const trDout = isPut ? [{ x: 332, y: 360 }, { x: 388, y: 360 }] : [{ x: 152, y: 300 }, { x: 152, y: 262 }];
    const trFetch = [{ x: 266, y: 180 }, { x: 300, y: 180 }, { x: 300, y: 298 }];
    const trSent = [{ x: 28, y: 356 }, { x: 12, y: 356 }, { x: 12, y: 92 }, { x: 38, y: 92 }];
    const trWait = [{ x: 266, y: 92 }, { x: 378, y: 92 }];
    const trUbSu = [{ x: 536, y: 144 }, { x: 536, y: 162 }];

    drawOrthoTrack(ctx, trSqe, step === 0, th.blue, 2.5);
    if (useSimt) drawOrthoTrack(ctx, trSimtSqe, step === 0, th.violet, 2.2, true);
    drawOrthoTrack(ctx, trBell, step === 1, th.amber, 2.5);
    drawOrthoTrack(ctx, trDin, step === 2, th.green, 4.5);
    drawOrthoTrack(ctx, trDout, step === 2, th.green, 4.5);
    drawOrthoTrack(ctx, trFetch, step === 2, th.amber, 1.8, true);
    drawOrthoTrack(ctx, trSent, step === 3, th.amber, 2.5);
    drawOrthoTrack(ctx, trWait, step === 4, th.violet, 2.5);
    drawOrthoTrack(ctx, trUbSu, step === 4, th.violet, 2.4);

    rrect(ctx, 294, 79, 54, 24, 5, step === 4 ? th.violetFill : th.panel, step === 4 ? th.violet : th.panelBorder, 1.3);
    txt(ctx, 'MTE2', 321, 91, step === 4 ? th.violetText : th.muted, 10, 'center', '800', true);

    if (step === 0) {
      const slotIdx = Math.min(3, Math.floor(p * 4));
      const localT = (p * 4) % 1;
      drawPolyPacket(ctx, trSqe, localT, slotIdx === 3 ? th.amber : th.blue);
      if (useSimt) drawPolyPacket(ctx, trSimtSqe, (p * 3) % 1, th.violet);
      drawGapBadge(ctx, 323, 134, slotIdx === 3 ? '哨兵 SQE' : (useSimt ? 'SIMT×64' : '写 SQE' + slotIdx), slotIdx === 3 ? th.amberText : (useSimt ? th.violetText : th.blueText), slotIdx === 3 ? th.amberFill : (useSimt ? th.violetFill : th.blueFill));
    } else if (step === 1) {
      drawPolyPacket(ctx, trBell, Math.min(1, p * 1.12), th.amber);
      drawGapBadge(ctx, 476, 276, `DB tail=${c2Batch}`, th.amberText, th.amberFill);
    } else if (step === 2) {
      for (let k = 0; k < 2; k++) {
        const tp = (p * 2.1 + k * 0.5) % 1;
        drawPolyPacket(ctx, trDin, tp, th.green);
        drawPolyPacket(ctx, trDout, tp, th.green);
      }
      drawPolyPacket(ctx, trFetch, (p * 1.5) % 1, th.amber);
      txt(ctx, isPut ? 'PUT →' : '← GET', 362, 344, th.greenText, 9.4, 'center', '800', true);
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

    drawCanvasStepBar(ctx, 408, C2_W, C2_STEPS_META, step, p, th.blue, th.blueFill, th.blueText, { padX: 28, h: 38, hoverId: c2Hover, lockedStep: c2LockStep });
    drawStageNote(ctx, '交互提示：点击画布内任意硬件模块查规格，点击底部 5 步条或右侧代码行定格跳转', th.greenText);
  } else {
    const trIn = [{ x: 266, y: 232 }, { x: 322, y: 232 }, { x: 322, y: 118 }, { x: 378, y: 118 }];
    const trOut = [{ x: 503, y: 144 }, { x: 503, y: 298 }];
    drawOrthoTrack(ctx, trIn, true, th.amber, 3.6);
    drawOrthoTrack(ctx, trOut, true, th.amber, 3.6);

    drawGapBadge(ctx, 322, 174, 'MTE2 读入 UB', th.amberText, th.amberFill);
    drawGapBadge(ctx, 503, 276, 'MTE3 写远端', th.amberText, th.amberFill);

    if (p < 0.5) drawPolyPacket(ctx, trIn, p * 2, th.amber);
    else drawPolyPacket(ctx, trOut, (p - 0.5) * 2, th.amber);

    rrect(ctx, 28, 410, C2_W - 56, 36, 8, th.roseFill, th.rose, 1.4);
    txt(ctx, 'A5 默认 PUT：发送方逐块搬完才返回，Wait 不再等。换成 GET，让 Rank 1 用自己的 SDMA 来拉。', C2_W / 2, 428.5, th.roseText, 10.6, 'center', '800');
    drawStageNote(ctx, 'A5 SDMA PUT 回退：不走外部 SDMA 硬件，AIV 同步循环 MTE2→UB→MTE3 搬完才返回；点击画布模块查看详情', th.amberText);
  }

  // Interactive hover/selection halo on hardware modules
  const colOf = key => (key === 'blue' ? th.blue : key === 'green' ? th.green : key === 'amber' ? th.amber : key === 'violet' ? th.violet : key === 'rose' ? th.rose : th.muted);
  getC2Boxes().forEach(b => {
    if (typeof b.stepIdx === 'number') return;
    const isSel = b.id === c2Sel;
    const isHov = b.id === c2Hover && !isSel;
    if (isSel || isHov) drawInteractiveBoxHalo(ctx, b, colOf(b.colorKey), isSel, isHov);
  });
}

// =========================================================================
// SIM C2-B: ASCEND A5 SIMT PARALLEL SQE WRITE & SYNC INTERACTIVE TUTORIAL
// =========================================================================
let c2sPath = 'simt';      // 'simt' | 'scalar'
let c2sQueues = 2;         // 2 | 1
let c2sSyncId = 0;         // 0 | 3
let c2sLockStep = null;    // null = auto cycle, 0..4 = locked step
let c2sSel = null;         // selected hardware box id
let c2sHover = null;       // hovered box or step id
let c2sLang = 'cpp';       // 'cpp' | 'pto_high' | 'pto_sync'
let c2sCodePanel = null;
let c2sLastRenderedStep = -1;

function c2sIsSimt() { return c2sPath === 'simt'; }

function getC2sStepsMeta() {
  const simt = c2sIsSimt();
  return [
    { title: '① 备参数+barrier', sub: c2sQueues > 1 ? 'UB + ALL' : '单队列免UB' },
    { title: '② 写 SQE', sub: simt ? 'SIMT __stg' : 'Scalar 循环' },
    { title: '③ V→S 同步', sub: simt ? `flag(V→S,${c2sSyncId})` : 'Scalar 跳过' },
    { title: '④ dcci+dsb', sub: simt ? 'dsb 等写完' : 'dcci+dsb' },
    { title: '⑤ 敲 Doorbell', sub: `flag(M3→S,${c2sSyncId})` }
  ];
}

function getC2sStepInfo(step) {
  const simt = c2sIsSimt();
  const mq = c2sQueues > 1;
  const sid = c2sSyncId;
  const arr = [
    mq
      ? `<strong>① 准备多队列参数 + <code>pipe_barrier(PIPE_ALL)</code>：</strong>当前为 <code>queue_num=${c2sQueues}</code> 多队列模式，<code>PIPE_S</code> 先把各队列的 <code>sqTail | (sqHead &lt;&lt; 16)</code> 写入 UB <code>tmpBuf</code>，紧接着插 <code>pipe_barrier(PIPE_ALL)</code> 排空核内流水线，确保后续 ${simt ? 'SIMT 线程' : '操作'}读到的 UB 参数不是旧值。`
      : `<strong>① 单队列免写 UB（<code>queue_num=1</code>）：</strong>单队列模式下，<code>sqBase / sqTail / sqHead</code> 直接通过标量参数传递，不需要先把多队列游标打包到 UB <code>tmpBuf</code>，省去这次 UB 写入与前序 <code>pipe_barrier</code>。`,
    simt
      ? `<strong>② Scalar 异步发射 SIMT 并行写 64+ 条 SQE（<code>iter_num &ge; 64</code>）：</strong><code>PIPE_S</code> 调用 <code>cce::async_invoke&lt;SdmaSimtStoreDataSqesKernel&gt;</code> 把任务交给 <code>PIPE_V</code> 后<strong>立刻返回</strong>；后台最多 <code>32×32=1024</code> 个 SIMT 线程并发执行 <code>__stg(..., NON_CACHEABLE)</code>，绕开 Scalar DCache 直接把 64B SQE 写入 GM 环形队列。`
      : `<strong>② Scalar 顺序循环写 SQE（<code>iter_num &lt; 64</code>）：</strong>SQE 数量未达 64 条阈值，不启动 SIMT 线程，由 <code>PIPE_S</code> 直接在循环中调用 <code>AddOneMemcpySqe</code> 逐条写入 <code>__gm__</code> 指针（经过私有 <code>Scalar DCache</code>）。`,
    simt
      ? `<strong>③ 核心同步 #1 — <code>set_flag / wait_flag(PIPE_V, PIPE_S, ${sid})</code>：</strong>由于 <code>async_invoke</code> 异步跑在 <code>PIPE_V</code> 上，<code>PIPE_S</code> 必须在 <code>wait_flag(PIPE_V, PIPE_S, ${sid})</code> 停住，等所有 SIMT 线程执行完 <code>__stg</code> 把 <code>V→S[${sid}]</code> 标志置 1 后才能放行，防止提前敲门铃导致 SDMA 读到残缺 SQE。`
      : `<strong>③ Scalar 路径无需 <code>PIPE_V → PIPE_S</code> 同步：</strong>当前全程在 <code>PIPE_S</code> 内写 SQE，没有调用 <code>PIPE_V</code>，因此跳过 <code>set_flag/wait_flag(PIPE_V, PIPE_S)</code>，直接进入 <code>pipe_barrier + dcci + dsb</code> 阶段。`,
    simt
      ? `<strong>④ <code>dcci</code> + <code>dsb(DSB_DDR)</code> 确保写入 HBM：</strong>第 ③ 步只确认核内同步，不保证写事务已到 HBM。<code>dcci</code> 刷出 Scalar 写的元数据（如 <code>flagPayload</code>），而 SIMT 的 <code>__stg</code> 不经过 Scalar DCache，用 <code>dsb(DSB_DDR)</code> 等写入完成，再通知 SDMA 读取任务单。`
      : `<strong>④ <code>dcci</code> + <code>dsb(DSB_DDR)</code>：</strong>Scalar 路径下 SQE 与 <code>flagPayload</code> 都暂存在私有 <code>Scalar DCache</code> 中，必须先 <code>dcci(..., ENTIRE_DATA_CACHE)</code> 把脏缓存行刷出，再经 <code>dsb(DSB_DDR)</code> 确保全部写入片外 HBM。`,
    `<strong>⑤ MTE3 写 Doorbell + 核心同步 #2 — <code>set_flag / wait_flag(PIPE_MTE3, PIPE_S, ${sid})</code>：</strong><code>RingDoorbell → SetValue</code> 先把新队尾写入 8B UB <code>tmpBuf</code>，经 <code>pipe_barrier(PIPE_ALL)</code> 后由 <code>PIPE_MTE3</code> 直接写进 SDMA Doorbell 寄存器（绕开 DCache）；随后用 <code>MTE3→S[${sid}]</code> 让 <code>PIPE_S</code> 等门铃写完再复用 <code>tmpBuf</code>（与 <code>V→S[${sid}]</code> 属于不同流对，复用同一 <code>syncId=${sid}</code> 不冲突）。`
  ];
  return arr[step] || arr[0];
}

function getC2sBoxes() {
  const simt = c2sIsSimt();
  const sid = c2sSyncId;
  const boxes = [
    { id: 'c2s_sq', x: 30, y: 66, w: 240, h: 60, r: 7, colorKey: 'blue',
      desc: simt
        ? '<strong>GM SQ 环形队列（64+ 条 × 64B）：</strong>SIMT 线程以 <code>__stg(..., NON_CACHEABLE)</code> 并行写入，绕开 Scalar DCache；在步骤 ④ <code>dsb(DSB_DDR)</code> 完成前呈橙色在途态，完成后全员写入 HBM（绿色 ✓）。'
        : '<strong>GM SQ 环形队列（&lt;64 条 × 64B）：</strong>由 Scalar 顺序写入，先进入私有 <code>Scalar DCache</code>，经步骤 ④ <code>dcci + dsb(DSB_DDR)</code> 刷新缓存后对核外 SDMA 引擎可见。' },
    { id: 'c2s_meta', x: 30, y: 134, w: 108, h: 40, r: 6, colorKey: 'amber',
      desc: '<strong><code>flagPayload</code> 等 Scalar 元数据：</strong>由 <code>PIPE_S</code> 写入的 8B <code>postId</code> 源值，暂留在 <code>Scalar DCache</code> 中，在步骤 ④ 靠 <code>dcci</code> 刷出到 GM。' },
    { id: 'c2s_db', x: 146, y: 134, w: 124, h: 40, r: 6, colorKey: 'green',
      desc: '<strong>SDMA Doorbell 寄存器 (MMIO)：</strong>步骤 ⑤ 由 <code>PIPE_MTE3</code>（<code>SetValue</code>）直接写入新队尾 <code>sqTail</code>，绕开 Scalar DCache，写完即唤醒核外 SDMA 引擎。' },
    { id: 'c2s_sdma', x: 30, y: 184, w: 240, h: 42, r: 7, colorKey: 'green',
      desc: '<strong>核外 SDMA 硬件搬运引擎：</strong>只有等步骤 ④ <code>dsb(DSB_DDR)</code> 确保 SQE 全部写入 HBM，且步骤 ⑤ Doorbell 更新后，SDMA 才会启动顺序读取 SQE 并执行后台 HBM↔HBM 搬运。' },
    { id: 'c2s_ub', x: 324, y: 72, w: 160, h: 48, r: 7, colorKey: 'blue',
      desc: '<strong>UB <code>tmpBuf</code>：</strong>两处借用：① 多队列模式下暂存 <code>packedTailHead</code>（写后须 <code>pipe_barrier(PIPE_ALL)</code>）；② 步骤 ⑤ <code>SetValue</code> 暂存 4B <code>sqTail</code> 供 <code>PIPE_MTE3</code> 写 Doorbell。' },
    { id: 'c2s_mte3', x: 324, y: 128, w: 160, h: 42, r: 7, colorKey: 'green',
      desc: `<strong><code>PIPE_MTE3</code>（UB → GM/MMIO 搬出流水线）：</strong>步骤 ⑤ 执行 <code>copy_ubuf_to_gm_align_v2</code> 把新队尾写入 Doorbell，写完后置位 <code>PIPE_MTE3 → PIPE_S [${sid}]</code> 唤醒 <code>PIPE_S</code>。` },
    { id: 'c2s_dcache', x: 324, y: 180, w: 160, h: 46, r: 7, colorKey: 'amber',
      desc: simt
        ? '<strong>Scalar DCache（SIMT 不经此缓存）：</strong>SIMT 写 SQE 使用 <code>L1CacheType::NON_CACHEABLE</code> 完全绕开本缓存，用 <code>dsb(DSB_DDR)</code> 等待写入完成；<code>dcci</code> 用于刷出 Scalar 写的 <code>flagPayload</code> 等控制字段。'
        : '<strong>Scalar DCache：</strong>Scalar 顺序写 SQE 时脏数据停留在本地缓存行，步骤 ④ 必须执行 <code>dcci(..., ENTIRE_DATA_CACHE)</code> + <code>dsb(DSB_DDR)</code> 才能让核外 SDMA 读到最新 SQE。' },
    { id: 'c2s_s', x: 514, y: 72, w: 174, h: 72, r: 7, colorKey: 'blue',
      desc: '<strong><code>PIPE_S</code>（Scalar 标量核）：</strong>负责控制流与异步发射指令。因为发射给 <code>PIPE_V</code> 或 <code>PIPE_MTE3</code> 后不会自动停等，所以必须靠 <code>wait_flag</code> 在关键边界卡住，防止乱序提前敲门铃或覆写 <code>tmpBuf</code>。' },
    { id: 'c2s_v', x: 714, y: 72, w: 174, h: 72, r: 7, colorKey: 'violet',
      desc: simt
        ? `<strong><code>PIPE_V</code>（A5 SIMT 单元 · 最多 1024 线程）：</strong><code>iter_num &ge; 64</code> 时由 <code>cce::async_invoke</code> 异步拉起，多线程并发 <code>__stg</code> 写 SQE，全部完成后置位 <code>PIPE_V → PIPE_S [${sid}]</code>。`
        : '<strong><code>PIPE_V</code>（当前空闲）：</strong>Scalar 路径（<code>iter_num &lt; 64</code>）下不启动 SIMT，<code>PIPE_V</code> 保持空闲，也无需 <code>V→S</code> 事件同步。' },
    { id: 'c2s_flag_ms', x: 526, y: 178, w: 168, h: 38, r: 6, colorKey: 'green',
      desc: `<strong>硬件标志槽 <code>PIPE_MTE3 → PIPE_S [${sid}]</code>：</strong>由 <code>SetValue</code> 在步骤 ⑤ 使用。与右侧 <code>PIPE_V → PIPE_S [${sid}]</code> 属于独立硬件流对，复用同一个 <code>syncId=${sid}</code> 互不覆盖。` },
    { id: 'c2s_flag_vs', x: 706, y: 178, w: 168, h: 38, r: 6, colorKey: 'violet',
      desc: `<strong>硬件标志槽 <code>PIPE_V → PIPE_S [${sid}]</code>：</strong>仅在 A5 SIMT 路径步骤 ③ 使用。SIMT 写完所有 SQE 后硬件置 1，<code>PIPE_S</code> 在 <code>wait_flag</code> 消费清零并继续执行 <code>dsb</code> 与敲门铃。` }
  ];
  boxes.push(...getCanvasStepRects(getC2sStepsMeta(), 378, C2S_W, { padX: 24, h: 38 }));
  return boxes;
}

function getC2sCodeDef() {
  const simt = c2sIsSimt();
  const mq = c2sQueues > 1;
  const sid = c2sSyncId;
  const evTok = `EVENT_ID${sid}`;
  const blkBytes = simt ? 65536 : 1048576;
  const sqeCnt = simt ? 64 : 4;

  if (c2sLang === 'pto_high') {
    return {
      title: `PTO IR 高层 · ${simt ? 'SIMT ≥64' : 'Scalar'}`,
      lang: 'pto',
      lines: [
        [`// 高层 PTO IR：单核搬 4 MiB，block_bytes=${blkBytes} → ${sqeCnt} 条 SQE`, -1],
        ['%ub = pto.alloc_tile : !pto.tile_buf<vec, 1x256xi8>', 0],
        ['// ① 构造 AsyncSession：sync_id 供内部 V→S 与 MTE3→S 同步使用', 0],
        ['%sess = pto.comm.build_async_session(%ub, %ws :', 0],
        ['    !pto.tile_buf<vec, 1x256xi8>, !pto.ptr<i8, gm>)', 0],
        [`    {sync_id = ${sid} : i32, block_bytes = ${blkBytes} : i64,`, 0],
        [`     queue_num = ${c2sQueues} : i32} -> !pto.async_session`, 0],
        [`// ②~⑤ 内部自动展开：${simt ? 'SIMT 写SQE → V→S → dcci/dsb → 敲DB(M3→S)' : 'Scalar 写SQE → dcci/dsb → 敲DB(M3→S)'}`, 1],
        ['%ev = pto.comm.tget_async(%dst, %src, %sess :', 1],
        ['    !pto.partition_tensor_view<1048576xf32>,', 2],
        ['    !pto.partition_tensor_view<1048576xf32>,', 3],
        ['    !pto.async_session) -> !pto.async_event', 4],
        ['// 敲完 Doorbell 立刻返回：AIV 并发计算，再 wait_async_event', -1],
        ['pto.tadd ins(%tileA, %tileB) outs(%tileC)', -1],
        ['%ok = pto.comm.wait_async_event(%ev, %sess :', -1],
        ['    !pto.async_event, !pto.async_session) -> i1', -1]
      ]
    };
  }

  if (c2sLang === 'pto_sync') {
    if (simt) {
      return {
        title: `PTO IR 同步 · SIMT (id=${sid})`,
        lang: 'pto',
        lines: [
          ['// 底层等价展开：展示 A5 SIMT 写 SQE 的精确同步边界', -1],
          mq ? ['// ① 多队列先写 packedTailHead 到 UB，再全流水线屏障', 0] : ['// ① 单队列直接传标量参数，无需写 UB packedTailHead', 0],
          mq ? ['pto.store %packed, %ub_tmp[%q] : !pto.ptr<i32, vec>, index, i32', 0] : ['// (singleQueue == true: 跳过 UB 打包与前序 barrier)', 0],
          mq ? ['pto.barrier <PIPE_ALL>   // 等 PIPE_S 写定 UB', 0] : ['// 直接进入步骤 ② 启动 SIMT section', 0],
          ['// ② 异步发射 SIMT (PIPE_V)：多线程 __stg 直写 GM (uncache)', 1],
          ['pto.section.simt <<<32, 2, 1>>> {', 1],
          ['  pto.stg %sqe_word, %sq_gm[%off]', 1],
          ['      l1cache(uncache) l2cache(nmfv) : !pto.ptr<i64, gm>, index, i64', 1],
          ['}', 1],
          [`// ③ PIPE_S 在 wait_flag 停等 PIPE_V (SIMT) 全部写完`, 2],
          [`pto.set_flag[<PIPE_V>, <PIPE_S>, <${evTok}>]`, 2],
          [`pto.wait_flag[<PIPE_V>, <PIPE_S>, <${evTok}>]`, 2],
          ['// ④ 刷新标量缓存，等 SIMT 写入 HBM', 3],
          ['pto.barrier <PIPE_ALL>', 3],
          ['pto.dcci %sq_gm "ENTIRE_DATA_CACHE" : !pto.ptr<i8, gm>', 3],
          ['pto.dsb "DDR"            // SIMT SQE 对核外 SDMA 可见!', 3],
          [`// ⑤ UB→MTE3 写 Doorbell，再用 MTE3→S[${sid}] 保序收尾`, 4],
          ['pto.barrier <PIPE_ALL>   // 等 *ubPtr = sqTail 写定', 4],
          ['pto.tstore ins(%ub_tail) outs(%doorbell_gm)', 4],
          [`pto.set_flag[<PIPE_MTE3>, <PIPE_S>, <${evTok}>]`, 4],
          [`pto.wait_flag[<PIPE_MTE3>, <PIPE_S>, <${evTok}>]`, 4]
        ]
      };
    }
    return {
      title: `PTO IR 同步 · Scalar (id=${sid})`,
      lang: 'pto',
      lines: [
        ['// Scalar 路径（iter_num < 64）：全程不触发 PIPE_V / SIMT', -1],
        ['// ① 标量直接读通道游标 sq_head / sq_tail', 0],
        ['// ② PIPE_S 循环写 64B SQE 到 __gm__（经过 Scalar DCache）', 1],
        ['scf.for %i = %c0 to %c4 step %c1 {', 1],
        ['  pto.store %sqe_word, %sq_gm[%off] : !pto.ptr<i64, gm>, index, i64', 1],
        ['}', 1],
        ['// ③ 未使用 PIPE_V，无需 set_flag/wait_flag(PIPE_V, PIPE_S)', 2],
        ['// ④ 必须 dcci 刷出 DCache 中的 SQE，再用 dsb "DDR" 等写入完成', 3],
        ['pto.barrier <PIPE_ALL>', 3],
        ['pto.dcci %sq_gm "ENTIRE_DATA_CACHE" : !pto.ptr<i8, gm>', 3],
        ['pto.dsb "DDR"', 3],
        [`// ⑤ UB→MTE3 写 Doorbell，再用 MTE3→S[${sid}] 等待写完`, 4],
        ['pto.barrier <PIPE_ALL>', 4],
        ['pto.tstore ins(%ub_tail) outs(%doorbell_gm)', 4],
        [`pto.set_flag[<PIPE_MTE3>, <PIPE_S>, <${evTok}>]`, 4],
        [`pto.wait_flag[<PIPE_MTE3>, <PIPE_S>, <${evTok}>]`, 4]
      ]
    };
  }

  // Default: real pto-isa C++ implementation
  if (simt) {
    return {
      title: `pto-isa · SIMT (id=${sid})`,
      lang: 'cpp',
      lines: [
        ['// 源码：include/pto/comm/async/sdma/sdma_async_detail_*.hpp', -1],
        mq ? ['// ① 多队列：Scalar 打包 tail/head 到 UB 并排空流水线', 0] : ['// ① 单队列：sqBase/tail/head 直接标量传参，无需写 UB', 0],
        mq ? ['packedTailHead[q] = sqTail[q] | (sqHead[q] << 16U);', 0] : ['// singleQueue == true: 跳过 packedTailHead & barrier', 0],
        mq ? ['pipe_barrier(PIPE_ALL); // 等 PIPE_S 写定 UB', 0] : ['sqBase = channels[0].sq_base; tail0 = sqTail[0];', 0],
        ['// ② iter_num >= 64：异步启动 SIMT (最多 32×32 线程)', 1],
        ['cce::async_invoke<SdmaSimtStoreDataSqesKernel>(', 1],
        ['    cce::dim3{32, warps}, channels, sendBase, recvBase, ...);', 1],
        ['// kernel 内每线程: __stg<L2_NORMAL_FV, NON_CACHEABLE>(sqe, w);', 1],
        [`// ③ 【同步 #1】PIPE_S 停等 PIPE_V (SIMT) 全部写完 SQE`, 2],
        [`set_flag(PIPE_V, PIPE_S, ${sid});`, 2],
        [`wait_flag(PIPE_V, PIPE_S, ${sid});`, 2],
        ['// ④ 刷新标量缓存，等 SIMT 写入 HBM', 3],
        ['pipe_barrier(PIPE_ALL);', 3],
        ['dcci((__gm__ void*)channels->sq_base, ENTIRE_DATA_CACHE);', 3],
        ['dsb(DSB_DDR); // SIMT __stg 不进 DCache，靠 dsb 等写完!', 3],
        [`// ⑤ RingDoorbell -> SetValue：MTE3 写门铃 + 【同步 #2】`, 4],
        ['*ubPtr = sqTail; pipe_barrier(PIPE_ALL);', 4],
        ['copy_ubuf_to_gm_align_v2(doorbellReg, ubPtr, 0, 1, 4, ...);', 4],
        [`set_flag(PIPE_MTE3, PIPE_S, ${sid});`, 4],
        [`wait_flag(PIPE_MTE3, PIPE_S, ${sid}); // 与 V→S 不同流对，不冲突`, 4]
      ]
    };
  }
  return {
    title: `pto-isa · Scalar (id=${sid})`,
    lang: 'cpp',
    lines: [
      ['// iter_num < 64（或 A2/A3）：走 Scalar 顺序写 SQE 路径', -1],
      ['// ① LoadSqCursor：Scalar 读取各队列 sq_head / sq_tail', 0],
      ['LoadSqCursor(channels, queueNum, cursor);', 0],
      ['// ② PIPE_S 循环逐条写 64B SQE（写入私有 Scalar DCache）', 1],
      ['for (uint32_t i = 0U; i < config.iter_num; ++i) {', 1],
      ['    AddOneMemcpySqe(channels + q, src, dst, op, bytes, ...);', 1],
      ['}', 1],
      ['// ③ 未用到 PIPE_V，无需 set_flag/wait_flag(PIPE_V, PIPE_S)', 2],
      ['// ④ 刷出 Scalar DCache 中的 SQE 与 flagPayload 并等写入完成', 3],
      ['pipe_barrier(PIPE_ALL);', 3],
      ['dcci((__gm__ void*)channels->sq_base, ENTIRE_DATA_CACHE);', 3],
      ['dsb(DSB_DDR);', 3],
      [`// ⑤ RingDoorbell -> SetValue：MTE3 写门铃 + MTE3→S[${sid}]`, 4],
      ['*ubPtr = sqTail; pipe_barrier(PIPE_ALL);', 4],
      ['copy_ubuf_to_gm_align_v2(doorbellReg, ubPtr, 0, 1, 4, ...);', 4],
      [`set_flag(PIPE_MTE3, PIPE_S, ${sid});`, 4],
      [`wait_flag(PIPE_MTE3, PIPE_S, ${sid});`, 4]
    ]
  };
}

function updateC2sInfo(step) {
  const el = document.getElementById('c2sInfo');
  if (!el) return;
  if (c2sSel) {
    const b = getC2sBoxes().find(x => x.id === c2sSel);
    if (b && b.desc) { el.innerHTML = b.desc; return; }
  }
  el.innerHTML = getC2sStepInfo(step);
}

function syncC2sUi() {
  const stepsBar = document.getElementById('c2sStepsBar');
  if (stepsBar) {
    stepsBar.querySelectorAll('[data-c2s-step]').forEach(b => {
      const v = b.getAttribute('data-c2s-step');
      const act = c2sLockStep === null ? v === 'auto' : v === String(c2sLockStep);
      b.classList.toggle('active', act);
    });
  }
  const badge = document.getElementById('c2sStateBadge');
  if (badge) {
    const pTxt = c2sIsSimt() ? 'A5 SIMT (≥64 SQE)' : 'Scalar (<64 SQE)';
    badge.textContent = `${pTxt} · ${c2sQueues} 队列 · syncId=${c2sSyncId}`;
  }
  if (c2sCodePanel) {
    c2sCodePanel.render(getC2sCodeDef());
    c2sCodePanel.syncStep(c2sLockStep !== null ? c2sLockStep : Math.max(0, c2sLastRenderedStep));
  }
  updateC2sInfo(c2sLockStep !== null ? c2sLockStep : Math.max(0, c2sLastRenderedStep));
}

function drawC2Sync(ctx, t) {
  const th = T();
  drawGridBg(ctx, C2S_W, C2S_H);

  const simt = c2sIsSimt();
  const mq = c2sQueues > 1;
  const sid = c2sSyncId;
  const stepDur = 3.0;
  const totalCycle = stepDur * 5;
  const ct = t % totalCycle;
  const step = c2sLockStep !== null ? c2sLockStep : Math.floor(ct / stepDur);
  const u = c2sLockStep !== null ? ((t * 0.42) % 1) : (ct - step * stepDur) / stepDur;

  if (c2sLockStep === null && step !== c2sLastRenderedStep) {
    c2sLastRenderedStep = step;
    if (c2sCodePanel) c2sCodePanel.syncStep(step);
    if (!c2sSel) updateC2sInfo(step);
  }

  // Header
  txt(ctx, simt
    ? `SIM C2-B · Ascend A5 SIMT 批量写 SQE 与同步时序（syncId=${sid}）`
    : `SIM C2-B · Scalar 顺序写 SQE 与同步时序（无 V→S 同步 · syncId=${sid}）`,
    20, 18, simt ? th.violetText : th.blueText, 11.8, 'left', '800', true);
  txt(ctx, `步骤 ${step + 1} / 5 · ${mq ? '多队列 (q=2)' : '单队列 (q=1)'} · 点击模块/代码行定格`, C2S_W - 20, 18, th.muted, 9.8, 'right', '700', true);

  // ====== TOP HALF: HARDWARE DIAGRAM (y=46..238) ======
  // Left Container: Off-core HBM + SDMA
  rrect(ctx, 20, 46, 260, 192, 10, th.panel, th.blue, 1.4);
  txt(ctx, '核外 · GM (HBM) 与 SDMA 硬件', 32, 58, th.blueText, 10.6, 'left', '800');

  // SQ Ring in GM
  const sqWritten = step > 1 || (step === 1 && u > 0.20);
  const sqFlushed = step > 3 || (step === 3 && u > 0.62);
  rrect(ctx, 30, 66, 240, 60, 7, sqFlushed ? th.greenFill : (sqWritten ? th.amberFill : th.panel2), sqFlushed ? th.green : (sqWritten ? th.amber : th.panelBorder), 1.4);
  txt(ctx, simt ? 'SQ 环形队列（64+ 条 × 64B）' : 'SQ 环形队列（4 条 × 64B）', 150, 79, sqFlushed ? th.greenText : (sqWritten ? th.amberText : th.ink), 10.2, 'center', '800');
  const slotCount = simt ? 8 : 4;
  const slotW = simt ? 25 : 52;
  const slotGap = simt ? 3.5 : 5;
  const slotStartX = 150 - (slotCount * slotW + (slotCount - 1) * slotGap) / 2;
  for (let i = 0; i < slotCount; i++) {
    let filled = false, landed = false;
    if (step === 1) filled = u > (0.14 + i * (0.7 / slotCount));
    else if (step === 2) filled = true;
    else if (step === 3) { filled = true; landed = u > (0.42 + i * (0.35 / slotCount)); }
    else if (step >= 4) { filled = true; landed = true; }
    const sx = slotStartX + i * (slotW + slotGap);
    if (filled && !landed) {
      dashedRect(ctx, sx, 92, slotW, 26, 4, th.amberFill, th.amber, 1.3);
    } else {
      rrect(ctx, sx, 92, slotW, 26, 4, landed ? th.greenFill : th.slotFill, landed ? th.green : th.slotBorder, landed ? 1.5 : 1.0);
    }
    const lbl = simt ? (landed ? `S${i}✓` : (filled ? `S${i}` : '·')) : (landed ? `SQE${i}✓` : (filled ? `SQE${i}` : '·'));
    txt(ctx, lbl, sx + slotW / 2, 105.5, landed ? th.greenText : (filled ? th.amberText : th.muted), simt ? 9.2 : 9.6, 'center', '800', true);
  }

  // flagPayload + Doorbell
  const dcciDone = step > 3 || (step === 3 && u > 0.45);
  rrect(ctx, 30, 134, 108, 40, 6, dcciDone ? th.greenFill : th.panel2, dcciDone ? th.green : th.panelBorder, 1.3);
  txt(ctx, 'flagPayload', 84, 148, dcciDone ? th.greenText : th.ink, 10, 'center', '800', true);
  txt(ctx, dcciDone ? 'dcci 已刷出 ✓' : 'Scalar 元数据', 84, 163, dcciDone ? th.greenText : th.muted, 9.0, 'center', '700');

  const dbHit = step === 4 && u > 0.56;
  rrect(ctx, 146, 134, 124, 40, 6, dbHit ? th.greenFill : th.panel2, dbHit ? th.green : th.panelBorder, dbHit ? 1.8 : 1.3);
  txt(ctx, 'SDMA Doorbell', 208, 148, dbHit ? th.greenText : th.ink, 10, 'center', '800', true);
  txt(ctx, dbHit ? `tail = ${simt ? 64 : 4} ✓` : 'tail = 0', 208, 163, dbHit ? th.greenText : th.muted, 9.6, 'center', '800', true);

  // SDMA Engine
  const sdmaRun = step === 4 && u > 0.70;
  rrect(ctx, 30, 184, 240, 42, 7, sdmaRun ? th.greenFill : th.panel2, sdmaRun ? th.green : th.panelBorder, sdmaRun ? 1.8 : 1.3);
  txt(ctx, 'SDMA 硬件搬运引擎', 150, 199, sdmaRun ? th.greenText : th.ink, 10.8, 'center', '800');
  txt(ctx, sdmaRun ? '已唤醒！读取 HBM SQE 后台搬运' : '空闲等待 Doorbell 唤醒', 150, 215, sdmaRun ? th.greenText : th.muted, 9.4, 'center', '700');

  // Right Container: Ascend A5 AIV Core
  rrect(ctx, 312, 46, 588, 192, 10, th.panel, th.teal, 1.4);
  txt(ctx, 'Ascend A5 · AIV 核内（3 条异步流水线 + 核内同步标志槽）', 324, 58, th.tealText, 10.6, 'left', '800');

  // UB (tmpBuf)
  const ubHot = (step === 0 && mq) || (step === 4 && u < 0.6);
  rrect(ctx, 324, 72, 160, 48, 7, ubHot ? th.blueFill : th.panel2, ubHot ? th.blue : th.panelBorder, ubHot ? 1.8 : 1.3);
  txt(ctx, 'UB (tmpBuf)', 404, 88, ubHot ? th.blueText : th.ink, 10.8, 'center', '800', true);
  txt(ctx, step === 0 ? (mq ? 'packedTailHead' : '单队列免写 UB') : (step === 4 ? '*ubPtr = sqTail' : '8B 临时缓冲'), 404, 106, ubHot ? th.blueText : th.muted, 9.4, 'center', '700', true);

  // PIPE_MTE3
  const mte3Hot = step === 4 && u >= 0.24 && u <= 0.86;
  rrect(ctx, 324, 128, 160, 42, 7, mte3Hot ? th.greenFill : th.panel2, mte3Hot ? th.green : th.panelBorder, mte3Hot ? 1.8 : 1.3);
  txt(ctx, 'PIPE_MTE3', 404, 143, mte3Hot ? th.greenText : th.ink, 10.8, 'center', '800', true);
  txt(ctx, mte3Hot ? 'UB → Doorbell 写出' : '空闲', 404, 159, mte3Hot ? th.greenText : th.muted, 9.3, 'center', '700');

  // Scalar DCache
  const dcacheHot = (step === 3 && u < 0.56) || (!simt && step === 1);
  rrect(ctx, 324, 180, 160, 46, 7, dcacheHot ? th.amberFill : th.panel2, dcacheHot ? th.amber : th.panelBorder, dcacheHot ? 1.8 : 1.3);
  txt(ctx, 'Scalar DCache', 404, 196, dcacheHot ? th.amberText : th.ink, 10.4, 'center', '800', true);
  txt(ctx, simt
    ? ((step === 1 || step === 2) ? 'SIMT 不经此缓存' : (dcacheHot ? 'dcci 刷出元数据 →' : '仅缓存 Scalar 读写'))
    : (step === 1 ? '暂存 Scalar 写的 SQE' : (dcacheHot ? 'dcci 刷出 SQE 脏行 →' : '缓存 SQE 与控制字')),
    404, 213, dcacheHot ? th.amberText : th.muted, 9.1, 'center', '700');

  // PIPE_S (Scalar)
  const sWait = (simt && step === 2 && u < 0.72) || (step === 4 && u >= 0.34 && u < 0.82);
  const sBarrier = (mq && step === 0 && u > 0.55) || (step === 3);
  rrect(ctx, 514, 72, 174, 72, 7,
    sWait ? th.amberFill : (sBarrier ? th.roseFill : th.blueFill),
    sWait ? th.amber : (sBarrier ? th.rose : th.blue), 1.8);
  txt(ctx, 'PIPE_S · Scalar', 601, 89, sWait ? th.amberText : (sBarrier ? th.roseText : th.blueText), 11, 'center', '800', true);
  let sStatus = '', sSub = '';
  if (step === 0) {
    if (mq) { sStatus = u < 0.55 ? '写 packedTailHead' : 'pipe_barrier(ALL)'; sSub = u < 0.55 ? '写入 UB 多队列游标' : '等 UB 写定再发下步'; }
    else { sStatus = 'LoadSqCursor (q=1)'; sSub = '单队列直传标量, 免写 UB'; }
  } else if (step === 1) {
    sStatus = simt ? 'async_invoke(SIMT)' : 'AddOneMemcpySqe ×4';
    sSub = simt ? '发完立刻继续, 不停顿' : '顺序写 SQE 到 DCache';
  } else if (step === 2) {
    if (simt) { sStatus = u < 0.72 ? `wait_flag(V→S,${sid})` : `收到 V→S[${sid}]=1 ✓`; sSub = u < 0.72 ? '停等 SIMT 写完再敲门铃' : '清零放行进入 dsb'; }
    else { sStatus = '无 V→S 同步 (跳过)'; sSub = '未调 PIPE_V, 直接向下'; }
  } else if (step === 3) {
    sStatus = u < 0.46 ? 'pipe_barrier + dcci' : 'dsb(DSB_DDR)';
    sSub = u < 0.46 ? (simt ? '刷出 Scalar 元数据' : '刷出 DCache 中 SQE') : '等待写入 HBM';
  } else {
    if (u < 0.24) { sStatus = '*ubPtr = sqTail'; sSub = '写 UB + pipe_barrier'; }
    else if (u < 0.82) { sStatus = `wait_flag(M3→S,${sid})`; sSub = '等 MTE3 写完 Doorbell'; }
    else { sStatus = `收到 M3→S[${sid}]=1 ✓`; sSub = '返回 AsyncEvent'; }
  }
  txt(ctx, sStatus, 601, 110, th.ink, 10.4, 'center', '800', true);
  txt(ctx, sSub, 601, 129, th.muted, 9.2, 'center', '700');

  // PIPE_V (SIMT Unit)
  const vRun = simt && (step === 1 || (step === 2 && u < 0.62));
  rrect(ctx, 714, 72, 174, 72, 7, vRun ? th.violetFill : th.panel2, vRun ? th.violet : th.panelBorder, vRun ? 1.8 : 1.3);
  txt(ctx, 'PIPE_V · SIMT 单元', 801, 89, vRun ? th.violetText : th.ink, 11, 'center', '800', true);
  txt(ctx, simt
    ? (vRun ? '1024 线程并发 __stg' : (step === 2 ? `写完 → set_flag(V→S,${sid})` : '空闲 (待命)'))
    : 'Scalar 模式未启用',
    801, 110, vRun ? th.violetText : th.muted, 10.1, 'center', '800', true);
  txt(ctx, simt ? 'NON_CACHEABLE 直写 GM' : '仅 iter_num ≥ 64 时启动', 801, 129, th.muted, 9.2, 'center', '700');

  // Hardware Event Flag Slots (Left: MTE3->S next to MTE3; Right: V->S under PIPE_V — zero crossings!)
  rrect(ctx, 514, 154, 374, 72, 7, th.panel2, th.panelBorder, 1.2);
  txt(ctx, `核内硬件同步标志槽（同一 syncId=${sid}，流对不同互不冲突）`, 701, 167, th.muted, 9.5, 'center', '700');

  const flagMSOn = step === 4 && u >= 0.64 && u < 0.88;
  const flagMSDone = step === 4 && u >= 0.88;
  rrect(ctx, 526, 178, 168, 38, 6, flagMSOn || flagMSDone ? th.greenFill : th.panel, flagMSOn || flagMSDone ? th.green : th.panelBorder, flagMSOn || flagMSDone ? 1.8 : 1.2);
  txt(ctx, `PIPE_MTE3 → PIPE_S`, 610, 190, flagMSOn || flagMSDone ? th.greenText : th.ink, 9.6, 'center', '800', true);
  txt(ctx, flagMSOn ? `flag[${sid}] = 1 唤醒!` : (flagMSDone ? '已消费清零 ✓' : `flag[${sid}] = 0`), 610, 206, flagMSOn || flagMSDone ? th.greenText : th.muted, 9.2, 'center', '700');

  const flagVSOn = simt && step === 2 && u >= 0.50 && u < 0.84;
  const flagVSDone = simt && step === 2 && u >= 0.84;
  rrect(ctx, 706, 178, 168, 38, 6, flagVSOn ? th.violetFill : (flagVSDone ? th.greenFill : th.panel), flagVSOn ? th.violet : (flagVSDone ? th.green : th.panelBorder), flagVSOn || flagVSDone ? 1.8 : 1.2);
  txt(ctx, `PIPE_V → PIPE_S`, 790, 190, flagVSOn ? th.violetText : (flagVSDone ? th.greenText : th.ink), 9.6, 'center', '800', true);
  txt(ctx, simt
    ? (flagVSOn ? `flag[${sid}] = 1 唤醒!` : (flagVSDone ? '已消费清零 ✓' : `flag[${sid}] = 0`))
    : 'Scalar 模式不使用',
    790, 206, flagVSOn ? th.violetText : (flagVSDone ? th.greenText : th.muted), 9.2, 'center', '700');

  // ====== LIVE ANIMATED ARROWS ======
  // Step 0: PIPE_S -> UB (multi-queue)
  if (step === 0 && mq) {
    const p0 = [{ x: 514, y: 96 }, { x: 484, y: 96 }];
    drawOrthoTrack(ctx, p0, true, th.blue, 2.2);
    if (u < 0.6) drawPolyPacket(ctx, p0, u / 0.6, th.blue);
  }

  // Step 1: SQE write (SIMT top corridor y=35 OR Scalar -> DCache)
  const stgP = [{ x: 801, y: 72 }, { x: 801, y: 35 }, { x: 296, y: 35 }, { x: 296, y: 96 }, { x: 270, y: 96 }];
  if (step === 1) {
    if (simt) {
      const launchP = [{ x: 688, y: 96 }, { x: 714, y: 96 }];
      drawOrthoTrack(ctx, launchP, true, th.violet, 2.2, true);
      if (u < 0.35) drawPolyPacket(ctx, launchP, u / 0.35, th.violet);

      drawOrthoTrack(ctx, stgP, true, th.violet, 2.2, true);
      if (u > 0.10) {
        drawPolyPacket(ctx, stgP, ((u - 0.10) * 1.55) % 1, th.violet);
        drawPolyPacket(ctx, stgP, ((u - 0.10) * 1.55 + 0.35) % 1, th.violet);
        drawPolyPacket(ctx, stgP, ((u - 0.10) * 1.55 + 0.70) % 1, th.violet);
      }
      rrect(ctx, 456, 27, 200, 16, 4, th.panel, th.violet, 1.2);
      txt(ctx, '__stg 直写 GM (NON_CACHEABLE)', 556, 35.5, th.violetText, 9.2, 'center', '800', true);
    } else {
      const sToDc = [{ x: 514, y: 126 }, { x: 498, y: 126 }, { x: 498, y: 204 }, { x: 484, y: 204 }];
      const dcToSq = [{ x: 324, y: 198 }, { x: 296, y: 198 }, { x: 296, y: 96 }, { x: 270, y: 96 }];
      drawOrthoTrack(ctx, sToDc, true, th.amber, 2.2);
      drawOrthoTrack(ctx, dcToSq, true, th.amber, 1.8, true);
      if (u < 0.5) drawPolyPacket(ctx, sToDc, u * 2, th.amber);
      else drawPolyPacket(ctx, dcToSq, (u - 0.5) * 2, th.amber);
    }
  }

  // Step 2: V->S set_flag + wake
  if (step === 2 && simt) {
    drawOrthoTrack(ctx, stgP, true, th.violet, 1.5, true);
    if (u < 0.50) drawPolyPacket(ctx, stgP, u / 0.50, th.violet);
    const setP = [{ x: 801, y: 144 }, { x: 801, y: 178 }];
    const wakeP = [{ x: 748, y: 178 }, { x: 748, y: 149 }, { x: 642, y: 149 }, { x: 642, y: 144 }];
    if (u >= 0.42) {
      drawOrthoTrack(ctx, setP, true, th.violet, 2.2);
      if (u < 0.68) drawPolyPacket(ctx, setP, (u - 0.42) / 0.26, th.violet);
    }
    if (u >= 0.66) {
      drawOrthoTrack(ctx, wakeP, true, th.green, 2.4);
      drawPolyPacket(ctx, wakeP, Math.min(1, (u - 0.66) / 0.24), th.green);
    }
  }

  // Step 3: dcci (via y=179 gap, zero Doorbell overlap!) + dsb barrier wall
  if (step === 3) {
    const dcciP = [{ x: 324, y: 204 }, { x: 296, y: 204 }, { x: 296, y: 179 }, { x: 84, y: 179 }, { x: 84, y: 174 }];
    drawOrthoTrack(ctx, dcciP, true, th.amber, 2.1);
    if (u < 0.55) drawPolyPacket(ctx, dcciP, u / 0.55, th.amber);
    if (!simt) {
      const dcSq = [{ x: 296, y: 179 }, { x: 296, y: 96 }, { x: 270, y: 96 }];
      drawOrthoTrack(ctx, dcSq, true, th.amber, 2.0);
      if (u < 0.55) drawPolyPacket(ctx, dcSq, u / 0.55, th.amber);
    }
    ctx.save();
    ctx.strokeStyle = th.teal;
    ctx.lineWidth = 2.4;
    ctx.setLineDash([5, 3]);
    ctx.beginPath();
    ctx.moveTo(296, 52);
    ctx.lineTo(296, 232);
    ctx.stroke();
    ctx.restore();
    rrect(ctx, 260, 108, 72, 20, 5, th.panel, th.teal, 1.5);
    rrect(ctx, 260, 108, 72, 20, 5, th.tealFill, null, 0);
    txt(ctx, 'dsb 等写完', 296, 118.5, th.tealText, 9.6, 'center', '800');
  }

  // Step 4: PIPE_S -> UB -> MTE3 -> Doorbell -> SDMA + set_flag(MTE3->S) -> wake PIPE_S
  if (step === 4) {
    const sToUb = [{ x: 514, y: 96 }, { x: 484, y: 96 }];
    const ubToMte = [{ x: 404, y: 120 }, { x: 404, y: 128 }];
    const mteToDb = [{ x: 324, y: 152 }, { x: 270, y: 152 }];
    drawOrthoTrack(ctx, sToUb, true, th.blue, 2.0);
    if (u < 0.24) drawPolyPacket(ctx, sToUb, u / 0.24, th.blue);
    if (u >= 0.20) {
      drawOrthoTrack(ctx, ubToMte, true, th.green, 2.0);
      drawOrthoTrack(ctx, mteToDb, true, th.green, 2.4);
      if (u < 0.62) drawPolyPacket(ctx, mteToDb, (u - 0.20) / 0.42, th.green);
    }
    if (u >= 0.58) {
      drawOrthoTrack(ctx, [{ x: 208, y: 174 }, { x: 208, y: 184 }], true, th.green, 2.4);
      const mteSet = [{ x: 484, y: 152 }, { x: 500, y: 152 }, { x: 500, y: 197 }, { x: 526, y: 197 }];
      drawOrthoTrack(ctx, mteSet, true, th.green, 2.1);
      if (u < 0.78) drawPolyPacket(ctx, mteSet, (u - 0.58) / 0.20, th.green);
    }
    if (u >= 0.74) {
      const mteWake = [{ x: 601, y: 178 }, { x: 601, y: 144 }];
      drawOrthoTrack(ctx, mteWake, true, th.green, 2.4);
      drawPolyPacket(ctx, mteWake, Math.min(1, (u - 0.74) / 0.20), th.green);
    }
  }

  // ====== MIDDLE: 3-PIPELINE SYNCHRONIZATION TIMELINE (y=248..366) ======
  rrect(ctx, 20, 248, 880, 118, 10, th.panel, th.panelBorder, 1.3);
  txt(ctx, '核内三条流水线实时时序（纵轴为硬件流水线，横轴对应 ①–⑤ 时间推进）', 32, 261, th.muted, 9.6, 'left', '700');

  const tx0 = 128;
  const tw = 758;
  const stepW = tw / 5;
  rrect(ctx, tx0 + step * stepW, 271, stepW, 89, 5, th.blueFill, null, 0);

  const lanes = [
    { name: 'PIPE_S', y: 286, col: th.blueText },
    { name: 'PIPE_V', y: 316, col: th.violetText },
    { name: 'PIPE_MTE3', y: 346, col: th.greenText }
  ];
  lanes.forEach(l => {
    txt(ctx, l.name, 32, l.y, l.col, 10, 'left', '800', true);
    ctx.save();
    ctx.strokeStyle = th.panelBorder;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(tx0, l.y);
    ctx.lineTo(tx0 + tw, l.y);
    ctx.stroke();
    ctx.restore();
  });

  for (let i = 1; i < 5; i++) {
    ctx.save();
    ctx.strokeStyle = th.panelBorder;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(tx0 + i * stepW, 272);
    ctx.lineTo(tx0 + i * stepW, 358);
    ctx.stroke();
    ctx.restore();
  }

  const bar = (laneIdx, sF, eF, label, fill, stroke, tc, dashed = false) => {
    const y = lanes[laneIdx].y - 10;
    const x = tx0 + sF * stepW;
    const w = (eF - sF) * stepW;
    if (dashed) dashedRect(ctx, x, y, w, 20, 4, fill, stroke, 1.3);
    else rrect(ctx, x, y, w, 20, 4, fill, stroke, 1.3);
    txt(ctx, label, x + w / 2, y + 10.5, tc, 9.3, 'center', '800', true);
  };

  // Step 0 timeline
  if (mq) {
    bar(0, 0.05, 0.62, '写 UB 参数', th.blueFill, th.blue, th.blueText);
    const b1x = tx0 + 0.80 * stepW;
    ctx.save();
    ctx.strokeStyle = th.rose; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(b1x, 274); ctx.lineTo(b1x, 358); ctx.stroke();
    ctx.restore();
    rrect(ctx, b1x - 24, 307, 48, 17, 3.5, th.panel, th.rose, 1.2);
    rrect(ctx, b1x - 24, 307, 48, 17, 3.5, th.roseFill, null, 0);
    txt(ctx, 'barrier', b1x, 316, th.roseText, 8.6, 'center', '800', true);
  } else {
    bar(0, 0.08, 0.90, '单队列免写 UB', th.slotFill, th.slotBorder, th.muted, true);
  }

  // Step 1 & 2 timeline
  if (simt) {
    bar(0, 1.06, 1.72, 'async_invoke', th.blueFill, th.blue, th.blueText);
    bar(1, 1.24, 2.56, 'SIMT 并行 __stg ×64+ SQE', th.violetFill, th.violet, th.violetText);
    bar(0, 2.04, 2.68, `wait(V→S,${sid})`, th.amberFill, th.amber, th.amberText, true);
    const vsX = tx0 + 2.61 * stepW;
    drawOrthoTrack(ctx, [{ x: vsX, y: 306 }, { x: vsX, y: 296 }], true, th.violet, 2.0);
    txt(ctx, `set(V→S)`, vsX + 28, 316, th.violetText, 8.8, 'center', '800', true);
  } else {
    bar(0, 1.06, 1.94, 'Scalar 写 SQE ×4', th.amberFill, th.amber, th.amberText);
    bar(0, 2.08, 2.90, '无需 V→S 同步', th.slotFill, th.slotBorder, th.muted, true);
  }

  // Step 3 timeline
  bar(0, 3.06, 3.48, 'dcci', th.amberFill, th.amber, th.amberText);
  bar(0, 3.52, 3.94, 'dsb(DDR)', th.tealFill, th.teal, th.tealText);
  const dsbX = tx0 + 3.96 * stepW;
  ctx.save();
  ctx.strokeStyle = th.teal; ctx.lineWidth = 2; ctx.setLineDash([4, 2]);
  ctx.beginPath(); ctx.moveTo(dsbX, 274); ctx.lineTo(dsbX, 358); ctx.stroke();
  ctx.restore();

  // Step 4 timeline
  bar(0, 4.04, 4.28, 'UB', th.blueFill, th.blue, th.blueText);
  bar(2, 4.18, 4.82, 'MTE3→Doorbell', th.greenFill, th.green, th.greenText);
  bar(0, 4.33, 4.94, `wait(M3→S,${sid})`, th.amberFill, th.amber, th.amberText, true);
  const msX = tx0 + 4.84 * stepW;
  drawOrthoTrack(ctx, [{ x: msX, y: 336 }, { x: msX, y: 296 }], true, th.green, 2.0);
  txt(ctx, 'set(M3→S)', msX - 32, 316, th.greenText, 8.8, 'center', '800', true);

  // Moving playhead
  const playX = tx0 + (step + u) * stepW;
  ctx.save();
  ctx.strokeStyle = th.ink;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(playX, 271);
  ctx.lineTo(playX, 360);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(playX, 272, 3.4, 0, Math.PI * 2);
  ctx.fillStyle = th.ink;
  ctx.fill();
  ctx.restore();

  // Bottom Step Bar + Stage Note
  drawCanvasStepBar(ctx, 378, C2S_W, getC2sStepsMeta(), step, u, simt ? th.violet : th.blue, simt ? th.violetFill : th.blueFill, simt ? th.violetText : th.blueText, { padX: 24, h: 38, hoverId: c2sHover, lockedStep: c2sLockStep });
  drawStageNote(ctx, simt
    ? `A5 SIMT 同步要点：V→S[${sid}] 等核内 SIMT 发完，dsb(DDR) 等显存写入完成，M3→S[${sid}] 等 Doorbell 写完`
    : `Scalar 同步要点：不经 PIPE_V（免 V→S），靠 dcci+dsb 刷出 DCache 中的 SQE，M3→S[${sid}] 等 Doorbell 写完`,
    simt ? th.violetText : th.blueText);

  // Hover / Selection Halo
  const colOf = key => (key === 'blue' ? th.blue : key === 'green' ? th.green : key === 'amber' ? th.amber : key === 'violet' ? th.violet : key === 'rose' ? th.rose : th.muted);
  getC2sBoxes().forEach(b => {
    if (typeof b.stepIdx === 'number') return;
    const isSel = b.id === c2sSel;
    const isHov = b.id === c2sHover && !isSel;
    if (isSel || isHov) drawInteractiveBoxHalo(ctx, b, colOf(b.colorKey), isSel, isHov);
  });
}

// =========================================================================
// SIM C3: ASCEND A5 URMA (PUT / GET / GATHER + PEER + JETTY WQ/CQ + 0-UB)
// =========================================================================
let c3Op = 'put'; // put | get | small (4 segments) | gather (32 segments)
let c3Peer = 1;         // 1 | 2 | 3
let c3LockStep = null;
let c3Sel = null;
let c3Hover = null;
let c3Lang = 'cpp';
let c3CodePanel = null;
let c3LastRenderedStep = -1;

const C3_STEPS_META = [
  { title: '① 写 Jetty WQE', sub: 'WQ + Token' },
  { title: '② 敲 Jetty 门铃', sub: 'dcci+dsb' },
  { title: '③ 灵衢搬数据', sub: '绕过片上 UB' },
  { title: '④ 硬件写 CQE', sub: 'owner 翻转' },
  { title: '⑤ 查完成队列', sub: 'Wait' }
];

function getC3TokenHex() { return '0xA' + c3Peer; }

function getC3StepInfo(step) {
  const tok = getC3TokenHex();
  const simt = c3Op === 'gather';
  const isGather = simt || c3Op === 'small';
  const isGet = c3Op === 'get';
  const opName = isGather ? 'TPUT_ASYNC&lt;URMA&gt; (Gather 重载)' : (isGet ? 'TGET_ASYNC&lt;URMA&gt;' : 'TPUT_ASYNC&lt;URMA&gt;');
  const arr = [
    `<strong>① 填 WQE（<code>${opName}</code>）：</strong>${simt ? "32 个小段分成 12、12、8 三组。SIMT 并行填写三条数据任务，临时区存的是规划信息。" : (isGather ? "标量单元在一条 WRITE 任务中写入 A、C、F、H 的四个地址和长度。" : "标量单元写一个连续区间，只用一个 SGE。")} 对端是 Rank ${c3Peer}，令牌 ${tok} 是示意值。`,
    `<strong>② 敲 Jetty 门铃：</strong>V 核更新队尾，让引擎知道有新任务。拿到 <code>AsyncEvent</code> 后可先处理独立工作。`,
    `<strong>③ 引擎搬运：</strong>${isGet ? `从 Rank ${c3Peer} 读到本卡。` : (isGather ? `按源段列表的顺序，依次写入 Rank ${c3Peer} 的连续接收区。` : `把连续的 A 到 D 写到 Rank ${c3Peer}。`)} 实际数据经过灵衢，不用 V 核先在片上 UB 打包。`,
    `<strong>④ 硬件写完成记录：</strong>引擎把本次完成信息写入 CQ。任务单（WQE）说的是“要做什么”，完成记录（CQE）说的是“做得怎么样”。`,
    `<strong>⑤ 确认结果：</strong><code>ev.Wait(session)</code> 检查本次事件对应的完成记录和状态。本例等待成功后可以复用本地缓冲区；若要让对端开始处理，还需双方约定通知。`
  ];
  return arr[step] || arr[0];
}

function getC3Boxes() {
  const tok = getC3TokenHex();
  const simt = c3Op === 'gather';
  const isGather = simt || c3Op === 'small';
  return [
    { id: 'c3_cq', x: 40, y: 68, w: 226, h: 48, r: 7, colorKey: 'amber',
      desc: `<strong>硬件完成队列 <code>CQ[peer=${c3Peer}]</code>：</strong>由 URMA 硬件在传输完毕后直接写入 CQE 并翻转 <code>owner</code> 位，免去 SDMA 的末尾哨兵 SQE 技巧。` },
    { id: 'c3_wq', x: 40, y: 124, w: 226, h: 68, r: 7, colorKey: 'blue',
      desc: `<strong>发送队列 WQ：</strong>任务头写目标地址和令牌 ${tok}。${simt ? "三条 WRITE 各带 12、12、8 个 SGE。" : isGather ? "一条 WRITE 带 4 个 SGE。" : "这里只需要 1 个 SGE。"}` },
    { id: 'c3_locdata', x: 40, y: 200, w: 226, h: 54, r: 7, colorKey: 'green',
      desc: isGather
        ? '<strong>本地源段：</strong>按列表顺序取各个地址上的数据，远端紧挨着存放，无须事先打包。'
        : (c3Op === 'get' ? '<strong>本卡目的数据区（已注册 Token）：</strong>URMA 硬件直接从远端卡拉取并写入本卡 HBM，完全绕开 AIV UB。' : '<strong>本卡源数据区（已注册 Token）：</strong>URMA 硬件直接读取本卡 HBM 并经灵衢 UB 总线推往远端，零字节占 UB。') },
    { id: 'c3_ub', x: 380, y: 68, w: 240, h: 82, r: 7, colorKey: simt ? 'amber' : 'green',
      desc: simt
        ? '<strong>Unified Buffer（SIMT Gather 需 &ge;1184B scratch）：</strong>大块数据不经 UB，但启用 SIMT 并行填 WQE 须给 <code>BuildAsyncSession</code> 传入 32B 对齐的 <code>UrmaGatherSimtScratch</code>（推荐 <code>1x1280xi8</code>），且内部占用 <code>PIPE_V→PIPE_S EVENT_ID0</code>；未传 scratch 则自动退回 0B UB 标量填单。'
        : '<strong>片上 UB：</strong>连续传输和标量 Gather 不用它中转数据，也不需要为 SIMT 填单预留临时区。' },
    { id: 'c3_alu', x: 632, y: 68, w: 256, h: 82, r: 7, colorKey: 'green',
      desc: '<strong>向量计算：</strong>大量填单可能占用 V 核的 SIMT 资源。提交以后可以做和这次搬运无关的工作。' },
    { id: 'c3_dcache', x: 380, y: 160, w: 116, h: 94, r: 7, colorKey: 'violet',
      desc: '<strong>标量缓存：</strong>发布任务前要保证引擎可见最新的任务单。检查完成时同样要读到硬件刚写回的状态。' },
    { id: 'c3_su', x: 508, y: 160, w: 244, h: 94, r: 7, colorKey: 'blue',
      desc: `<strong>Scalar + <code>AsyncSession&lt;URMA&gt;</code>：</strong>按 <code>peer=${c3Peer}</code> 路由至独立 <code>Jetty</code> 通道并查表填入 <code>MemToken(${tok})</code>，不再受共享 VA 窗口大小限制。` },
    { id: 'c3_simt', x: 764, y: 160, w: 124, h: 94, r: 7, colorKey: 'violet',
      desc: simt
        ? '<strong>SIMT 并行填单：</strong>本例给了足够的临时区，32 段超过 24 段门槛，使用 V→S 事件 0。SIMT 不负责把这 32 段搬到远端。'
        : '<strong>SIMT 待命：</strong>小例子由 Scalar 填单。切到 32 段可观察并行填单。' },
    { id: 'c3_urma', x: 28, y: 296, w: 304, h: 96, r: 10, colorKey: 'blue',
      desc: '<strong>URMA 硬件引擎（Ascend A5 专属）：</strong>挂接于 UB 灵衢互联，原生双向异步支持 PUT / GET / Gather PUT / Scatter GET / Put+Notify，自带硬件 CQ/CQE。' },
    { id: 'c3_peer', x: 404, y: 296, w: 248, h: 96, r: 10, colorKey: 'green',
      desc: `<strong>远端卡 <code>peer=${c3Peer}</code> HBM：</strong>经 UB 灵衢超节点总线直达，凭借 Host 侧 <code>UrmaWorkspaceManager</code> 预交换的 <code>MemToken(${tok})</code> 校验访存权限。` },
    ...getCanvasStepRects(C3_STEPS_META, 402, C3_W, { padX: 28, h: 38 })
  ];
}

function getC3CodeDef() {
  const tok = getC3TokenHex();
  const simt = c3Op === 'gather';
  const isGather = simt || c3Op === 'small';
  const isGet = c3Op === 'get';
  if (c3Lang === 'pto') {
    if (isGather) {
      return {
        title: `PTO IR · Gather ${simt ? 32 : 4} 段 / 1 目标`,
        lang: 'pto',
        lines: [
          [`// 目标描述符指定 peer=${c3Peer}，只写一个连续区间`, -1],
          ...(simt ? [['%ub = pto.alloc_tile : !pto.tile_buf<vec, 1x1280xi8> // >=1184B', -1]] : []),
          ['%sess, %ok = pto.comm.build_urma_session', -1],
          ['    workspace(%ws : !pto.ptr<i8, gm>)', -1],
          ...(simt ? [['    scratch(%ub : !pto.tile_buf<vec, 1x1280xi8>)', -1]] : []),
          ['    -> !pto.async_session<urma>, i1', -1],
          [simt ? '// ① SIMT 写 3 条数据 WQE' : '// ① Scalar 写一条带 4 个 SGE 的 WQE', 0],
          ['%ev, %pok = pto.comm.tput_async_gather', 0],
          ['    destinations(%dsts, %c1_u32 : !pto.ptr<i8, gm>, ui32)', 0],
          [`    segments(%segs, %c${simt ? 32 : 4}_u32 : !pto.ptr<i8, gm>, ui32)`, 1],
          ['    session(%sess : !pto.async_session<urma>)', 1],
          ['    -> !pto.async_event<urma>, i1', 1],
          ['// ③ 灵衢直传与向量计算重叠；④ 硬件写 CQE', 2],
          ['pto.tmul ins(%t0, %t1) outs(%t2)', 2],
          ['// ⑤ 查询完成队列（对偶读操作：pto.comm.tget_async_scatter）', 4],
          ['%done = pto.comm.wait_async_event(%ev, %sess :', 4],
          ['    !pto.async_event<urma>, !pto.async_session<urma>) -> i1', 4]
        ]
      };
    }
    return {
      title: `PTO IR 说明 · URMA 连续 ${isGet ? 'GET' : 'PUT'}`,
      lang: 'pto',
      lines: [
        ['// 注：本页对应的 PTOAS IR 仅对 URMA 提供 Gather/Scatter 接口：', -1],
        ['//   build_urma_session / tput_async_gather / tget_async_scatter', -1],
        ['// （pto.comm.tput_async / tget_async 仅接受 SDMA session 且无 peer）', -1],
        [`// 连续 URMA ${isGet ? 'GET' : 'PUT'} 请切左侧 C++ 标签调用 pto-isa 接口；`, 0],
        ['// 或以单段 Gather/Scatter 经 PTOAS IR 发射：', 0],
        ['%sess, %ok = pto.comm.build_urma_session', 0],
        ['    workspace(%ws : !pto.ptr<i8, gm>) // 省略 scratch = 0B UB', 0],
        ['    -> !pto.async_session<urma>, i1', 1],
        [`%ev, %pok = pto.comm.${isGet ? 'tget_async_scatter' : 'tput_async_gather'}`, 1],
        [`    ${isGet ? 'sources' : 'destinations'}(%rmt_desc, %c1_u32 : !pto.ptr<i8, gm>, ui32)`, 2],
        ['    segments(%seg_desc, %c1_u32 : !pto.ptr<i8, gm>, ui32)', 2],
        ['    session(%sess : !pto.async_session<urma>) -> !pto.async_event<urma>, i1', 3],
        ['%done = pto.comm.wait_async_event(%ev, %sess :', 4],
        ['    !pto.async_event<urma>, !pto.async_session<urma>) -> i1', 4]
      ]
    };
  }
  if (isGather) {
    return {
      title: `URMA Gather · ${simt ? 32 : 4} 段 → Rank ${c3Peer}`,
      lang: 'cpp',
      lines: [
        ['// 单目标 C++ 重载：segs 是本地 GatherSegment 数组', -1],
        [simt ? '// 32 个小段：12 + 12 + 8' : '// segs 按 A、C、F、H 排列，dst 是连续远端地址', -1],
        ...(simt ? [['Tile<TileType::Vec, uint8_t, 1, 1280> scratch;', -1], ['// 按内存规划给 scratch 分配片上地址', -1]] : []),
        ['AsyncSession sess;', -1],
        [`if (!BuildAsyncSession<DmaEngine::URMA>(ws, ${simt ? 'scratch, ' : ''}sess)) return;`, -1],
        [simt ? '// ① SIMT 填单，用 V→S 事件 0' : '// ① Scalar 写入 4 个 SGE', 0],
        ['AsyncEvent ev = TPUT_ASYNC<DmaEngine::URMA>(', 0],
        [`    dst, segs, ${simt ? 32 : 4}u, sess, /*peer=*/${c3Peer}u);`, 1],
        ['// ③ 此时可计算其他不依赖这批数据的 tile', 2],
        ['TMUL(tileOut, tileA, tileB);', 2],
        ['// ④ 硬件写回完成记录', 3],
        ['if (!ev.Wait(sess)) return; // ⑤ 检查是否成功', 4]
      ]
    };
  }
  const fn = isGet ? 'TGET_ASYNC' : 'TPUT_ASYNC';
  return {
    title: `URMA ${isGet ? 'TGET' : 'TPUT'} (peer=${c3Peer})`,
    lang: 'cpp',
    lines: [
      [`// A5 URMA 双向原生异步（peer=${c3Peer}, Token=${tok}, 0B UB）`, -1],
      ['AsyncSession sess;', -1],
      ['bool ok = BuildAsyncSession<DmaEngine::URMA>(ws, sess); // 2参 0B UB', -1],
      [`// ① 按 peer=${c3Peer} 写 WQ[${c3Peer}] WQE + MemToken(${tok})`, 0],
      [`AsyncEvent ev = ${fn}<DmaEngine::URMA>(`, 0],
      [`    ${isGet ? 'localGm, remoteGm' : 'remoteGm, localGm'}, sess, /*peer=*/${c3Peer}); // ② 敲 DB`, 1],
      ['// ③ URMA 经 灵衢直传，AIV 并行计算重叠', 2],
      ['TMUL(tileOut, tileA, tileB); // 独立的另一批数据', 2],
      [`// ④ URMA 硬件原生写 CQ[${c3Peer}] CQE (owner=1)`, 3],
      ['// ⑤ 检查 CQ 中本次传输的完成记录', 4],
      ['ev.Wait(sess); // ✓ CQE ok! 传输完成', 4]
    ]
  };
}

function syncC3Ui() {
  document.querySelectorAll('[data-c3-step]').forEach(b => {
    const v = b.getAttribute('data-c3-step');
    b.classList.toggle('active', c3LockStep === null ? v === 'auto' : v === String(c3LockStep));
  });
  const badge = document.getElementById('c3StateBadge');
  if (badge) {
    const opTag = { put: '连续 PUT', get: '连续 GET', small: 'Gather · 4 段 · Scalar', gather: 'Gather · 32 段 · SIMT' }[c3Op];
    const ubTag = c3Op === 'gather' ? 'SIMT ≥1184B UB' : '0B 占 UB';
    badge.textContent = `${opTag} · Jetty[peer=${c3Peer}] · Token=${getC3TokenHex()} · ${ubTag}`;
  }
  if (c3CodePanel) {
    c3CodePanel.render(getC3CodeDef());
    c3CodePanel.syncStep(c3LockStep !== null ? c3LockStep : Math.max(0, c3LastRenderedStep));
  }
  updateC3Info(c3LockStep !== null ? c3LockStep : Math.max(0, c3LastRenderedStep));
}

function updateC3Info(step) {
  const el = document.getElementById('c3Info');
  if (!el) return;
  if (c3Sel) {
    const b = getC3Boxes().find(x => x.id === c3Sel);
    if (b && b.desc) { el.innerHTML = b.desc; return; }
  }
  el.innerHTML = getC3StepInfo(step);
}

function drawSegmentWalk(step, p) {
  const get = c3Op === 'get';
  const large = c3Op === 'gather';
  const small = c3Op === 'small';
  const blocks = large ? ['0–11', '12–23', '24–31'] : [...'ABCDEFGH'];
  const selected = large ? blocks : [...(small ? 'ACFH' : 'ABCD')];
  const index = step < 2 ? 0 : step === 2 ? Math.floor(p * selected.length) : selected.length;
  const packet = selected[index] || '';
  const walk = walkFrame('c3Walk', c3Op + c3Peer, step, step === 2 ? (p * selected.length) % 1 : null, packet);
  if (!walk) return;
  const peer = `Rank ${c3Peer}`;
  document.getElementById('segSource').textContent = `${get ? peer : '本卡'} · ${large ? '按源段编号分组' : '源数据'}`;
  document.getElementById('segTarget').textContent = `${get ? '本卡' : peer} · 连续接收区`;
  document.getElementById('segWqe').textContent = large ? '3 WQE · 12+12+8' : `1 WQE · ${small ? 4 : 1} SGE`;
  const tile = (text, state) => {
    const cell = document.createElement('span');
    cell.textContent = text;
    cell.className = state;
    return cell;
  };
  document.getElementById('segInput').replaceChildren(...blocks.map(b =>
    tile(b, step === 2 && b === packet ? 'reading' : selected.includes(b) ? 'chosen' : '')));
  document.getElementById('segOutput').replaceChildren(...selected.map((b, i) => tile(i < index ? b : '·', i < index ? 'chosen' : '')));
  const task = large ? '32 个小段分成三条数据任务。SIMT 只填任务单。' : small
    ? '四段不相邻，一条 WRITE 用四个 SGE 分别指向 A、C、F、H。'
    : `A 到 D 挨在一起，一条 ${get ? 'READ' : 'WRITE'} 只要一个起点和总长度。`;
  walk.querySelector('.walk-caption').textContent = [task, '任务已经提交，接收区还不能用。',
    'URMA 按指定顺序搬运。图中逐块显示的是数据排布，不是硬件发包顺序。',
    '接收区已经写好。引擎写回完成记录。', '发起方检查完成记录。对端程序什么时候读，还需要双方约定。'][step];
}

function drawC3(ctx, t) {
  const th = T();
  drawGridBg(ctx, C3_W, C3_H);

  const simt = c3Op === 'gather';
  const isGather = simt || c3Op === 'small';
  const isGet = c3Op === 'get';
  const tok = getC3TokenHex();
  const stepDur = 2.6;
  const ct = t % (stepDur * 5);
  const step = c3LockStep !== null ? c3LockStep : Math.floor(ct / stepDur);
  const p = c3LockStep !== null ? ((t * 0.45) % 1) : (ct - step * stepDur) / stepDur;

  drawSegmentWalk(step, p);
  if (c3LockStep === null && step !== c3LastRenderedStep) {
    c3LastRenderedStep = step;
    if (!c3Sel) updateC3Info(step);
  }
  if (c3CodePanel) c3CodePanel.syncStep(step);

  const opLabel = isGather ? `Gather PUT · ${simt ? '32 段 / SIMT' : '4 段 / Scalar'}` : (isGet ? 'TGET_ASYNC (远端→本卡)' : 'TPUT_ASYNC (本卡→远端)');
  txt(ctx, `SIM C3 · Ascend A5 URMA 灵衢直驱 — ${opLabel}`, 22, 22, th.tealText, 11.8, 'left', '800', true);
  txt(ctx, `步骤 ${step + 1} / 5 · peer=${c3Peer} · Token=${tok} · ${simt ? 'SIMT ≥1184B UB' : '0 字节占 UB'}`, C3_W - 22, 22, th.greenText, 10.2, 'right', '700', true);

  // ---------- TOP LEFT: LOCAL HBM ----------
  rrect(ctx, 28, 40, 250, 226, 10, th.panel, th.blue, 1.3);
  txt(ctx, '本卡 Global Memory (HBM)', 40, 56, th.blueText, 11.4, 'left', '800');

  // CQ[peer]
  const cqeReady = step > 3 || (step === 3 && p > 0.72);
  rrect(ctx, 40, 68, 226, 48, 7, th.panel2, (step === 3 || step === 4) ? (step === 4 ? th.green : th.amber) : th.panelBorder, (step === 3 || step === 4) ? 2 : 1.1);
  txt(ctx, `CQ[peer=${c3Peer}]`, 50, 84, th.ink, 11, 'left', '700', true);
  txt(ctx, '硬件完成队列 (写 CQE)', 50, 102, th.muted, 9.6, 'left', '600');
  rrect(ctx, 182, 78, 74, 26, 5, cqeReady ? th.greenFill : th.slotFill, cqeReady ? th.green : th.slotBorder, 1.3);
  txt(ctx, cqeReady ? 'own=1 ✓' : 'own=0', 219, 91, cqeReady ? th.greenText : th.muted, 10.2, 'center', '800', true);

  // Jetty WQ[peer]
  const hasWqe = step > 0 || p > 0.62;
  rrect(ctx, 40, 124, 226, 68, 7, th.panel2, step === 0 ? th.blue : th.panelBorder, step === 0 ? 2 : 1.1);
  txt(ctx, `Jetty WQ[peer=${c3Peer}] 发送队列`, 50, 141, th.ink, 10.6, 'left', '700');
  rrect(ctx, 48, 154, 210, 28, 5, hasWqe ? th.blueFill : th.slotFill, hasWqe ? th.blue : th.slotBorder, 1.3);
  const wqeTxt = hasWqe ? (simt ? '3 WRITE · SGE 12+12+8' : `${isGet ? 'READ' : 'WRITE'} · ${isGather ? 4 : 1} SGE + ${tok}`) : `空（待写 WQE + ${tok}）`;
  txt(ctx, wqeTxt, 153, 168, hasWqe ? th.blueText : th.muted, 10, 'center', '700', true);

  // Local Data Buffer
  const locFill = isGet ? (step < 2 ? 0 : (step === 2 ? Math.min(1, p * 1.12) : 1)) : 1;
  rrect(ctx, 40, 200, 226, 54, 7, th.panel2, step === 2 ? th.green : th.panelBorder, step === 2 ? 2 : 1.1);
  txt(ctx, isGather ? (simt ? '本卡 32 段，按任务分组' : '本卡 4 段，合为一条任务') : (isGet ? '本卡目的数据区（已注册）' : '本卡源数据区（已注册）'), 50, 218, th.ink, 10.2, 'left', '700');
  if (isGather) {
    const segTags = simt ? ['0..11', '12..23', '24..31'] : ['A', 'C', 'F', 'H'];
    const pitch = simt ? 71 : 53;
    for (let s = 0; s < segTags.length; s++) {
      const sx = 46 + s * pitch;
      rrect(ctx, sx, 230, pitch - 7, 16, 4, step === 2 ? th.greenFill : th.blueFill, step === 2 ? th.green : th.blue, 1.2);
      txt(ctx, segTags[s], sx + (pitch - 7) / 2, 238.5, step === 2 ? th.greenText : th.blueText, 8.2, 'center', '800', true);
    }
  } else {
    rrect(ctx, 50, 231, 204, 14, 4, th.slotFill, th.slotBorder, 1);
    if (locFill > 0.01) rrect(ctx, 50, 231, Math.round(204 * locFill), 14, 4, isGet ? th.green : th.blue, null, 0);
  }

  // ---------- TOP RIGHT: AIV CORE ----------
  rrect(ctx, 368, 40, 532, 226, 10, th.panel, th.green, 1.3);
  txt(ctx, 'AIV · Vector Core（Ascend A5 · URMA 异步直驱）', 382, 56, th.greenText, 11.4, 'left', '800');

  // UB (0B for contiguous, >=1184B scratch for SIMT Gather)
  rrect(ctx, 380, 68, 240, 82, 7, th.panel2, (simt && step === 0) ? th.amber : th.panelBorder, (simt && step === 0) ? 2 : 1.1);
  txt(ctx, 'Unified Buffer (UB · 256KB)', 392, 86, th.ink, 10.8, 'left', '700');
  dashedRect(ctx, 392, 99, 216, 40, 6, (simt && step === 0) ? th.amberFill : ((step === 2 || step === 4) ? th.greenFill : th.slotFill), (simt && step === 0) ? th.amber : ((step === 2 || step === 4) ? th.green : th.slotBorder), 1.3);
  const ubMsg = simt
    ? (step === 0 ? 'SIMT scratch ≥1184B (1280B)' : (step === 4 ? '轮询 CQ 0B 占 UB ✓' : '大块数据零字节经过 UB'))
    : (step === 4 ? '全程 0 字节经过 UB ✓' : (step === 2 ? '数据无需 UB 中转' : '大数据与轮询均不占 UB'));
  txt(ctx, ubMsg, 500, 119, (simt && step === 0) ? th.amberText : ((step === 2 || step === 4) ? th.greenText : th.muted), 10.1, 'center', '700');

  // VReg + SIMD ALU
  const aluOn = step === 2;
  rrect(ctx, 632, 68, 256, 82, 7, th.panel2, aluOn ? th.green : th.panelBorder, aluOn ? 2 : 1.1);
  txt(ctx, 'VReg + SIMD ALU', 644, 86, th.ink, 11, 'left', '700');
  rrect(ctx, 644, 99, 232, 40, 6, aluOn ? th.greenFill : th.slotFill, aluOn ? th.green : th.slotBorder, 1.3);
  const uAlu = step === 0 ? (simt ? 'SIMT 并行填 3 条 WQE' : 'Scalar 填 WQE 中') : (step === 1 ? (p > 0.65 ? '可开始独立计算' : '准备启动计算') : (step === 2 ? 'AIV 可计算另一批数据' : (step === 3 ? '计算收尾，准备 Wait' : '✓ 传输完成，可安全复用')));
  txt(ctx, uAlu, 760, 119, (step === 2 || step === 4 || (step === 1 && p > 0.65)) ? th.greenText : th.muted, 10.4, 'center', '800');

  // DCache
  rrect(ctx, 380, 160, 116, 94, 7, th.panel2, (step === 1 || step === 4) ? (step === 1 ? th.amber : th.violet) : th.panelBorder, (step === 1 || step === 4) ? 2 : 1.1);
  txt(ctx, 'DCache', 438, 179, th.ink, 11, 'center', '700');
  txt(ctx, 'dcci 刷 WQE', 438, 200, step === 0 ? th.blueText : th.muted, 9.8, 'center', step === 0 ? '800' : '600', true);
  txt(ctx, '查询 CQE', 438, 219, step === 4 ? th.violetText : th.muted, 9.8, 'center', '600');

  // Scalar + AsyncSession<URMA>
  rrect(ctx, 508, 160, 244, 94, 7, th.panel2, (step === 0 || step === 1 || step === 4) ? (step === 1 ? th.amber : th.blue) : th.panelBorder, (step === 0 || step === 1 || step === 4) ? 2 : 1.1);
  txt(ctx, 'Scalar + AsyncSession<URMA>', 520, 180, th.ink, 10.6, 'left', '700');
  txt(ctx, `索引 Jetty[peer=${c3Peer}] · Token ${tok}`, 520, 199, th.muted, 9.6, 'left', '600', true);
  rrect(ctx, 520, 212, 220, 32, 6, th.slotFill, (step === 4 && p > 0.62) ? th.green : th.slotBorder, 1.2);
  const uEv = step === 0 ? (simt ? '派发 SIMT 填 3 条 WQE' : `写 WQ[${c3Peer}] + ${tok}`) : (step === 1 ? (p > 0.6 ? '返 AsyncEvent(cqe#1)' : 'dcci + 敲 Jetty 门铃') : (step === 2 ? 'URMA 灵衢传输在途...' : (step === 3 ? '等待 CQ owner 翻转' : (p > 0.62 ? '✓ CQE ok! 传输完成' : `ev.Wait(sess) 查 CQ[${c3Peer}]`))));
  const uEvCol = step === 0 ? th.blueText : (step === 1 ? (p > 0.6 ? th.greenText : th.amberText) : (step === 3 ? th.amberText : (step === 4 ? (p > 0.62 ? th.greenText : th.violetText) : th.muted)));
  txt(ctx, uEv, 630, 228, uEvCol, 10.2, 'center', '700', true);

  // SIMT Unit
  const simtHot = simt && step === 0;
  rrect(ctx, 764, 160, 124, 94, 7, simtHot ? th.violetFill : th.panel2, simtHot ? th.violet : (simt ? th.blue : th.panelBorder), simtHot ? 2.2 : 1.1);
  txt(ctx, 'SIMT Unit', 826, 184, simtHot ? th.violetText : th.ink, 11, 'center', '800');
  txt(ctx, simtHot ? '并行填 3 条任务' : '单目标 > 24 段', 826, 207, simtHot ? th.violetText : th.muted, 9.2, 'center', simtHot ? '800' : '600', true);
  txt(ctx, simt ? '占 V→S EV0' : '本例待命', 826, 227, th.muted, 9.2, 'center', '600');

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
  rrect(ctx, 206, 304, 114, 24, 5, uRung ? th.amberFill : th.slotFill, uRung ? th.amber : th.slotBorder, 1.2);
  txt(ctx, uRung ? `Jetty[${c3Peer}] 🔔` : `Jetty[${c3Peer}] DB:0`, 263, 316, uRung ? th.amberText : th.muted, 9.8, 'center', '700', true);

  rrect(ctx, 40, 338, 280, 40, 6, th.panel2, th.slotBorder, 1.1);
  if (step === 2) rrect(ctx, 40, 338, Math.round(280 * Math.min(1, p * 1.05)), 40, 6, th.blueFill, null, 0);
  const uEng = step === 0 ? '空闲 · 等待 Jetty 门铃' : (step === 1 ? (p > 0.68 ? '🔔 Jetty 唤醒！取 WQE' : '空闲 · 等待门铃') : (step === 2 ? `${isGather ? '多段聚合写' : (isGet ? '灵衢直读' : '灵衢直写')} ${Math.round(Math.min(100, p * 105))}%` : (step === 3 ? `硬件写 CQ[${c3Peer}] (own=1)` : '本轮完成 · 回到空闲')));
  txt(ctx, uEng, 180, 358, step === 2 ? th.blueText : th.ink2, 10.4, 'center', '700');

  // Peer HBM
  const peerFill = isGet ? 1 : (step < 2 ? 0 : (step === 2 ? Math.min(1, p * 1.12) : 1));
  rrect(ctx, 404, 296, 248, 96, 10, th.panel, th.green, step === 2 ? 2.2 : 1.3);
  txt(ctx, `远端卡[peer=${c3Peer}] HBM`, 416, 316, th.greenText, 11.4, 'left', '800');
  rrect(ctx, 416, 332, 224, 48, 6, th.panel2, th.slotBorder, 1);
  txt(ctx, `凭 peer=${c3Peer} + Token(${tok}) ${isGet ? '直读' : '直写'}`, 528, 349, th.ink2, 9.8, 'center', '600', true);
  rrect(ctx, 428, 362, 200, 10, 3, th.slotFill, th.slotBorder, 1);
  if (peerFill > 0.01) rrect(ctx, 428, 362, Math.round(200 * peerFill), 10, 3, isGet ? th.blue : th.green, null, 0);

  // Comparison note
  rrect(ctx, 668, 296, 232, 96, 10, th.panel, th.panelBorder, 1.2);
  txt(ctx, '与 SDMA 核心区别', 682, 316, th.ink, 11.2, 'left', '800');
  txt(ctx, `• 显式 peer=${c3Peer} + Token(${tok})`, 682, 338, th.blueText, 9.8, 'left', '700', true);
  txt(ctx, '• A5 PUT / GET / Gather 均异步', 682, 357, th.greenText, 9.8, 'left', '700');
  txt(ctx, '• 硬件自带 CQ/CQE，0B 占 UB', 682, 376, th.violetText, 9.8, 'left', '700');

  // ---------- TRACKS ----------
  const trWqe = [{ x: 508, y: 242 }, { x: 332, y: 242 }, { x: 332, y: 162 }, { x: 270, y: 162 }];
  const trSimtWqe = [{ x: 826, y: 254 }, { x: 826, y: 264 }, { x: 342, y: 264 }, { x: 342, y: 174 }, { x: 270, y: 174 }];
  const trBell = [{ x: 604, y: 254 }, { x: 604, y: 272 }, { x: 348, y: 272 }, { x: 348, y: 316 }, { x: 324, y: 316 }];
  const trDin = isGet ? [{ x: 404, y: 356 }, { x: 334, y: 356 }] : [{ x: 152, y: 254 }, { x: 152, y: 294 }];
  const trDout = isGet ? [{ x: 152, y: 296 }, { x: 152, y: 256 }] : [{ x: 332, y: 356 }, { x: 402, y: 356 }];
  const trFetch = [{ x: 266, y: 174 }, { x: 300, y: 174 }, { x: 300, y: 294 }];
  const trCqe = [{ x: 28, y: 350 }, { x: 12, y: 350 }, { x: 12, y: 92 }, { x: 38, y: 92 }];
  const trPoll = [{ x: 266, y: 92 }, { x: 316, y: 92 }, { x: 316, y: 155 }, { x: 520, y: 155 }, { x: 520, y: 160 }];

  drawOrthoTrack(ctx, trWqe, step === 0, th.blue, 2.5);
  if (simt) drawOrthoTrack(ctx, trSimtWqe, step === 0, th.violet, 2.2, true);
  drawOrthoTrack(ctx, trBell, step === 1, th.amber, 2.5);
  drawOrthoTrack(ctx, trDin, step === 2, th.green, 4.5);
  drawOrthoTrack(ctx, trDout, step === 2, th.green, 4.5);
  drawOrthoTrack(ctx, trFetch, step === 2, th.blue, 1.8, true);
  drawOrthoTrack(ctx, trCqe, step === 3, th.amber, 2.5);
  drawOrthoTrack(ctx, trPoll, step === 4, th.violet, 2.5);
  txt(ctx, isGet ? '← UB 灵衢' : 'UB 灵衢 →', 368, 342, step === 2 ? th.greenText : th.muted, 9.5, 'center', '700');

  if (step === 0) {
    drawPolyPacket(ctx, trWqe, Math.min(1, p * 1.15), th.blue);
    if (simt) drawPolyPacket(ctx, trSimtWqe, (p * 2.5) % 1, th.violet);
    drawGapBadge(ctx, 322, 134, simt ? '3 WQE' : '1 WQE', simt ? th.violetText : th.blueText, simt ? th.violetFill : th.blueFill);
  } else if (step === 1) {
    drawPolyPacket(ctx, trBell, Math.min(1, p * 1.12), th.amber);
    drawGapBadge(ctx, 476, 272, `Jetty[${c3Peer}] DB`, th.amberText, th.amberFill);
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
    drawGapBadge(ctx, 322, 120, '查 CQ', th.violetText, th.violetFill);
  }

  drawCanvasStepBar(ctx, 402, C3_W, C3_STEPS_META, step, p, th.teal, th.tealFill, th.tealText, { padX: 28, h: 38, hoverId: c3Hover, lockedStep: c3LockStep });
  drawStageNote(ctx, '交互提示：切换操作类型/peer 编号，或点击画布任意模块、底部步骤条与右侧代码行联动检视', th.tealText);

  const colOf = key => (key === 'blue' ? th.blue : key === 'green' ? th.green : key === 'amber' ? th.amber : key === 'violet' ? th.violet : th.muted);
  getC3Boxes().forEach(b => {
    if (typeof b.stepIdx === 'number') return;
    const isSel = b.id === c3Sel;
    const isHov = b.id === c3Hover && !isSel;
    if (isSel || isHov) drawInteractiveBoxHalo(ctx, b, colOf(b.colorKey), isSel, isHov);
  });
}

// =========================================================================
// SIM C4: ASCEND A5 CCU COPROCESSOR (MS / GM FALLBACK / P2P FIFO & MAPPED XN)
// =========================================================================
let c4Mode = 'ms';     // 'ms' | 'gm_fallback' | 'p2p_fifo'
let c4UseXn = false;   // false = 64B GM param row + dcci, true = mapped XN register
let c4LockStep = null;
let c4Sel = null;
let c4Hover = null;
let c4Lang = 'cpp';
let c4CodePanel = null;
let c4LastRenderedStep = -1;

function getC4StepsMeta() {
  if (c4Mode === 'p2p_fifo') {
    return [
      { title: '① 写 FIFO 条目', sub: c4UseXn ? '映射 XN' : 'GM+dcci' },
      { title: '② 敲 CKE 门铃', sub: '返 CcuEvent' },
      { title: '③ P2P 异步搬运', sub: 'Put+Notify' },
      { title: '④ 写单槽完成字', sub: 'slot != 0' },
      { title: '⑤ Wait+Finish', sub: 'Stop 退出' }
    ];
  }
  return [
    { title: '① 写参数行', sub: c4UseXn ? '映射 XN' : '64B+dcci' },
    { title: '② 敲 CKE 门铃', sub: 'AIC 并发' },
    { title: '③ 归约入 ' + (c4Mode === 'ms' ? 'MS' : 'GM'), sub: 'TREDUCE' },
    { title: '④ 广播+计数', sub: 'TBROADCAST' },
    { title: '⑤ 无参 Wait', sub: '*rec>=seq' }
  ];
}

function getC4StepInfo(step) {
  const xnNote = c4UseXn
    ? '<strong>已开启 <code>useMappedXN</code>（仅 Compact Program 支持，非 Compact 返回 <code>nullopt</code>）：</strong>Scalar 写映射 XN 寄存器跳过写 GM 参数行，但仍逐字执行 <code>DcciCke + dsb(DSB_DDR)</code>。'
    : '通过 8B <code>CcuExecContext</code> 找到本轮 64B GM 参数槽，Scalar 写入参数并执行 <code>dcci</code> 刷新缓存。';

  if (c4Mode === 'p2p_fifo') {
    const arr = [
      `<strong>① 写入 P2P FIFO 请求（<code>bit0 = 1</code>）：</strong>唯一绑定的单核 AIV 提交者 ${xnNote}`,
      '<strong>② 敲 <code>CKE</code> 门铃立即返回：</strong>AIV 敲响门铃后立刻获得 16B <code>CcuEvent{recordVA, seq(bit63=1)}</code>，其他核可以处理没有数据依赖的计算。',
      '<strong>③ CCU 常驻 FIFO 按序消费：</strong>片上 CCU 按序取出 <code>TPUT_ASYNC_NOTIFY</code>（支持多 <code>peer</code> 共用同一 FIFO），凭注册 <code>MemToken</code> 经 UB 灵衢直写远端 HBM 并置位远端信号。',
      '<strong>④ 写入完成标志：</strong>本条请求完成后，CCU 向 <code>recordVA</code> 写入非零完成标志（区别于集合模式的累加计数器）。',
      '<strong>⑤ 无参 <code>ev.Wait()</code> + 必调 <code>FinishCcu(ctx)</code>：</strong><code>ev.Wait()</code> 按 <code>seq.bit63=1</code> 检查 <code>*recordVA != 0</code>；全部提交完成后<strong>必须调用 <code>FinishCcu(ctx)</code></strong> 写入 <code>Stop</code> 指令令常驻流优雅退出！'
    ];
    return arr[step] || arr[0];
  }
  if (c4Mode === 'gm_fallback' && (step === 2 || step === 3)) {
    return '<strong>GM 中间缓冲回退模式（无片上 MS 交接）：</strong>当片上 MS 空间不足或显式回退 GM 时，第一阶段 <code>TREDUCE</code> 的归约和须先<strong>写回本卡 HBM 临时缓冲</strong>，第二阶段 <code>TBROADCAST</code> 再从 HBM 读出，相比片上 MS Handoff <strong>多消耗一次完整的 HBM 写+读带宽往返</strong>。';
  }
  const arr = [
    `<strong>① 写参数行（<code>bit0 = 0</code> · 集合 Program）：</strong>唯一绑定的单核 AIV 提交者（<code>get_block_idx() == submitterBlockId</code>）${xnNote}`,
    '<strong>② 敲 <code>CKE</code> 门铃立即返回：</strong>AIV 执行 <code>dsb</code> 后敲响 <code>CKE</code> 门铃，立即返回 16B <code>CcuEvent{recordVA, seq=1}</code>；如果下一组 GEMM 不依赖这次的结果，就有机会并行计算。',
    '<strong>③ 跨卡 <code>TREDUCE</code> → 片上 MS 暂存：</strong>CCU 协处理器并行拉取本卡与远端各卡 GEMM 分片，使用自身算术单元完成跨卡求和归约；在 <strong>MS Handoff 模式</strong>下中间结果直接留在 CCU <strong>片上 MS 缓存</strong>（免写 HBM）。',
    '<strong>④ <code>TBROADCAST</code> 广播 + 计数推进：</strong>CCU 直接从片上 MS 缓存读取归约和并广播写回本卡及远端各卡 <code>output</code>，随后向本卡 HBM 的 <code>completedVA</code> 写回更新后的完成计数。',
    '<strong>⑤ 无参 <code>ccuEv.Wait()</code> 确认完成：</strong>AIV 无需传入 <code>AsyncSession</code>，直接通过 <code>dcci</code> 轮询 <code>*recordVA &gt;= seq</code> + <code>pipe_barrier(PIPE_ALL)</code> 确认结束。'
  ];
  return arr[step] || arr[0];
}

function getC4Boxes() {
  const isP2p = c4Mode === 'p2p_fifo';
  const isMs = c4Mode === 'ms';
  return [
    { id: 'c4_done', x: 40, y: 68, w: 226, h: 46, r: 7, colorKey: 'amber',
      desc: isP2p
        ? '<strong>单槽完成字 <code>recordVA</code>（P2P FIFO）：</strong><code>seq.bit63 = 1</code> 时，CCU 每完成一条 FIFO 请求即向该槽写非零标志，<code>ev.Wait()</code> 轮询 <code>!= 0</code>。'
        : '<strong>累加计数槽 <code>completedVA</code>（集合 Program）：</strong><code>seq.bit63 = 0</code> 时，每完成一笔集合融合任务计数 +1，<code>ev.Wait()</code> 轮询 <code>*recordVA &gt;= seq</code>。' },
    { id: 'c4_param', x: 40, y: 122, w: 226, h: 62, r: 7, colorKey: 'blue',
      desc: c4UseXn
        ? '<strong>GM 参数行（已由映射 XN 旁路）：</strong>仅 Compact Program 模式支持 <code>useMappedXN=true</code>，跳过写 GM 参数行，但仍逐字执行 <code>DcciCke + dsb(DSB_DDR)</code> 推送参数。'
        : '<strong>任务参数行（64B GM 环槽）：</strong>存放 <code>inOff / outOff / bytes</code> 等 8 个 64 位参数字，Scalar 写完后需 <code>dcci</code> 刷新缓存再敲 <code>CKE</code>。' },
    { id: 'c4_locdata', x: 40, y: 192, w: 226, h: 64, r: 7, colorKey: isMs ? 'green' : (isP2p ? 'blue' : 'rose'),
      desc: c4Mode === 'gm_fallback'
        ? '<strong>本卡 GM（被迫暂存中间 Sum）：</strong>因绕过片上 MS，<code>TREDUCE</code> 结果先写回 HBM，<code>TBROADCAST</code> 再重读，平白多出一次 HBM 读写往返。'
        : '<strong>本卡 GEMM partial / output 数据区：</strong>由 CCU 硬件直接经 HBM 控制器读写，全程不占 AIV UB。' },
    { id: 'c4_aic', x: 380, y: 68, w: 508, h: 68, r: 7, colorKey: 'green',
      desc: '<strong>AIC 矩阵核：</strong>可以同时计算独立的下一组 GEMM。两个任务仍可能竞争显存带宽。' },
    { id: 'c4_aiv', x: 380, y: 146, w: 346, h: 108, r: 7, colorKey: 'blue',
      desc: '<strong>单核 AIV 提交者（仅用 Scalar）：</strong>校验 <code>get_block_idx() == submitterBlockId</code>，通过 8B <code>CcuExecContext</code> 极轻量触发 CCU，归约不占用 V 核向量单元。' },
    { id: 'c4_host', x: 738, y: 146, w: 150, h: 108, r: 7, colorKey: 'blue',
      desc: '<strong>Host 预注册（<code>RegisterCcu / LaunchCcu</code>）：</strong>在 <code>CcuDevice</code> 上预合成融合微码、绑定窗口与 <code>MemToken</code>，使 Device 侧无需管理复杂通道状态。' },
    { id: 'c4_stage1', x: 40, y: 332, w: 158, h: 52, r: 7, colorKey: 'blue',
      desc: isP2p
        ? '<strong>① FIFO 调度器（P2P 模式）：</strong>按提交顺序从 FIFO 取出 <code>TPUT / TGET / TNOTIFY / TWAIT</code> 指令并分发至 CCU 搬运通道。'
        : '<strong>① <code>TREDUCE</code>（片上硬件归约）：</strong>CCU 直接拉取本卡与远端各卡分片并用自带集合 ALU 完成求和归约，零消耗 AIV Vector 算力。' },
    { id: 'c4_ms', x: 232, y: 332, w: 156, h: 52, r: 7, colorKey: isMs ? 'amber' : (isP2p ? 'blue' : 'rose'),
      desc: isMs
        ? '<strong>片上 MS 缓存（MS Handoff 融合核心）：</strong><code>ccu::ScratchLike()</code> 优先分配在 CCU 片上高速 SRAM（MS）中，<code>TREDUCE</code> 结果直接交给 <code>TBROADCAST</code>！'
        : (isP2p ? '<strong>有序保序管线：</strong>P2P FIFO 保证同一条流上的 <code>TPUT_ASYNC_NOTIFY</code> 数据严格先于信号到达远端。' : '<strong>MS 已绕过（GM 缓冲回退）：</strong>临时中间结果被迫写回 HBM 再重读，带宽开销显著高于片上 MS 融合。') },
    { id: 'c4_stage2', x: 422, y: 332, w: 168, h: 52, r: 7, colorKey: 'green',
      desc: isP2p
        ? '<strong>② 写远端 + 信号 / Stop 退出：</strong>完成搬运后写单槽完成字，最终收到 <code>FinishCcu(ctx)</code> 的 <code>Stop</code> 指令后退出常驻流。'
        : '<strong>② <code>TBROADCAST</code>（硬件广播）：</strong>直接从片上 MS 缓存（或回退 GM）将归约结果广播写回本卡及远端各卡 <code>output</code>，随后递增 <code>completedVA</code>。' },
    { id: 'c4_peer', x: 656, y: 294, w: 244, h: 100, r: 10, colorKey: 'blue',
      desc: '<strong>远端多卡 HBM（Rank 1..N）：</strong>通过 UB 灵衢互联与 <code>CcuP2pPeerWindows + MemToken</code> 授权直通，无需经 Host CPU 中转。' },
    ...getCanvasStepRects(getC4StepsMeta(), 408, C4_W, { padX: 28, h: 38 })
  ];
}

function getC4CodeDef() {
  const isP2p = c4Mode === 'p2p_fifo';
  const isMs = c4Mode === 'ms';
  const xnTag = c4UseXn ? ' + XN直写' : '';
  if (c4Lang === 'pto') {
    if (isP2p) {
      return {
        title: `概念伪代码 · CCU P2P${xnTag}`,
        lang: 'pto',
        lines: [
          ['// 概念规划伪代码（当前 CCU 提供 pto-isa C++ 接口）', -1],
          ['// A5 CCU P2P FIFO（单提交核 + 仅 NotifyOp::Set + FinishCcu）', -1],
          [`// ① ${c4UseXn ? 'Compact 模式写映射 XN + DcciCke/dsb' : '写 FIFO 参数行 + dcci'}`, 0],
          ['%ev = /* ccu.tput_async_notify */ dst(%rmt) src(%loc)', 0],
          ['    ccu_ctx(%ctx) {notify = "set"} // ② 敲 CKE', 1],
          ['// ③ CCU 后台按序搬运 + Notify，AIC 可算独立 GEMM', 2],
          ['pto.tmatmul ins(%l0a, %l0b) outs(%l0c)', 2],
          ['// ④ CCU 写单槽完成字 (*recordVA = 1)', 3],
          ['// ⑤ 无参 Wait (bit63=1) + 必调 FinishCcu Stop', 4],
          ['/* ccu.wait_event */ %ev', 4],
          ['/* ccu.finish */ %ctx // ⚠️ 必调防阻塞！', 4]
        ]
      };
    }
    return {
      title: `概念伪代码 · CCU ${isMs ? 'MS融合' : 'GM回退'}${xnTag}`,
      lang: 'pto',
      lines: [
        ['// 概念规划伪代码（当前 CCU 提供 pto-isa C++ 接口）', -1],
        [`// A5 CCU 两阶段融合（${isMs ? '片上 MS 不写回中间结果' : 'GM 中间缓冲回退'}）`, -1],
        [`// ① 单核 AIV ${c4UseXn ? 'Compact 模式写映射 XN + DcciCke/dsb' : '写 64B 参数行 + dcci'}`, 0],
        ['%e1 = /* ccu.treduce */ ins(%partial) outs(%tmp)', 0],
        ['    ccu_ctx(%ctx) {op = #pto<reduce_op sum>} // ② CKE', 1],
        [`// ③ CCU 跨卡归约入 ${isMs ? '片上 MS' : 'HBM tmp'}，AIC 算下一组`, 2],
        ['pto.tmatmul ins(%next_a, %next_b) outs(%l0c)', 2],
        [`// ④ 从 ${isMs ? 'MS 直读' : 'HBM 重读'} 广播 + completedVA++`, 3],
        ['%e2 = /* ccu.tbroadcast */ ins(%tmp) outs(%out) dep(%e1)', 3],
        ['// ⑤ 16B 自包含无参 Wait (*recordVA >= seq)', 4],
        ['/* ccu.wait_event */ %e2', 4]
      ]
    };
  }
  if (isP2p) {
    return {
      title: `CCU P2P FIFO${xnTag}`,
      lang: 'cpp',
      lines: [
        ['// Device 单核提交者 (submitterBlockId) · P2P FIFO', -1],
        [`// ① ${c4UseXn ? 'useMappedXN(Compact专属): 写XN + DcciCke/dsb' : '写 FIFO 参数行 + dcci'}`, 0],
        ['CcuEvent ev = TPUT_ASYNC_NOTIFY<CollEngine::CCU>(', 0],
        ['    dst, src, sig, 1, NotifyOp::Set, ctx, peer); // ② CKE', 1],
        ['// ③ CCU 按序执行 Put+Notify(仅支持 Set)，32 AIC 并发计算', 2],
        ['TMATMUL(l0c, l0a, l0b); // 与 CCU 独立计算', 2],
        ['// ④ 传输完毕 CCU 写单槽完成字 (!= 0)', 3],
        ['// ⑤ 无参 Wait (seq.bit63=1) + 必调 FinishCcu', 4],
        ['ev.Wait();       // dcci 轮询 *recordVA != 0', 4],
        ['FinishCcu(ctx);  // ⚠️ 发 Stop 令 CCU 流退出！', 4]
      ]
    };
  }
  return {
    title: `CCU ${isMs ? 'MS 融合' : 'GM 回退'}${xnTag}`,
    lang: 'cpp',
    lines: [
      [`// 集合 Program (bit0=0) · ${isMs ? '__ccu__ 融合提取(MS)' : 'GM 中间回退'}`, -1],
      [isMs ? 'auto tmp = ccu::ScratchLike(partial); // 编译期标 MS' : 'auto tmp = gmTempView; // 回退 HBM 中间缓冲', -1],
      [`// ① 单核 AIV ${c4UseXn ? 'useMappedXN(Compact): 写XN+DcciCke/dsb' : '写 64B 参数行 + dcci'}`, 0],
      ['CcuEvent e1 = TREDUCE<CCU>(partial, tmp, ReduceOp::Sum, ctx);', 0],
      ['CcuEvent e2 = TBROADCAST<CCU>(out, tmp, ctx, e1); // ② CKE', 1],
      ['// ③ 32 AIC 算下组 GEMM，CCU 后台归约入 ' + (isMs ? 'MS' : 'GM'), 2],
      ['TMATMUL(l0c_next, l0a_next, l0b_next); // 独立的下一批', 2],
      [`// ④ CCU 从 ${isMs ? 'MS 片上直喂' : 'HBM 重读'} 广播 + completedVA++`, 3],
      ['// ⑤ 16B 自包含无参 Wait（无需传 AsyncSession）', 4],
      ['e2.Wait(); // dcci 轮询 *recordVA >= seq + barrier', 4]
    ]
  };
}

function syncC4Ui() {
  const fifo = c4Mode === 'p2p_fifo';
  if (fifo) c4UseXn = false;
  document.querySelectorAll('[data-c4-xn]').forEach(btn => {
    btn.disabled = fifo && btn.dataset.c4Xn === '1';
    btn.classList.toggle('active', (btn.dataset.c4Xn === '1') === c4UseXn);
  });
  document.querySelector('[data-c4-step="2"]').textContent = fifo ? '③ 写数据与信号' : '③ 求和';
  document.querySelector('[data-c4-step="3"]').textContent = fifo ? '④ 写完成标志' : '④ 广播';
  document.querySelectorAll('[data-c4-step]').forEach(b => {
    const v = b.getAttribute('data-c4-step');
    b.classList.toggle('active', c4LockStep === null ? v === 'auto' : v === String(c4LockStep));
  });
  const badge = document.getElementById('c4StateBadge');
  if (badge) {
    const xnStr = c4UseXn ? ' · 映射 XN 直写' : ' · 64B GM 参数行';
    if (c4Mode === 'ms') badge.textContent = `bit0=0 · 中间结果留在 MS${xnStr}`;
    else if (c4Mode === 'gm_fallback') badge.textContent = `bit0=0 · GM 回退 · 多 1 次 HBM 读写${xnStr}`;
    else badge.textContent = `bit0=1 · P2P FIFO · 必调 FinishCcu${xnStr}`;
  }
  if (c4CodePanel) {
    c4CodePanel.render(getC4CodeDef());
    c4CodePanel.syncStep(c4LockStep !== null ? c4LockStep : Math.max(0, c4LastRenderedStep));
  }
  updateC4Info(c4LockStep !== null ? c4LockStep : Math.max(0, c4LastRenderedStep));
}

function updateC4Info(step) {
  const el = document.getElementById('c4Info');
  if (!el) return;
  if (c4Sel) {
    const b = getC4Boxes().find(x => x.id === c4Sel);
    if (b && b.desc) { el.innerHTML = b.desc; return; }
  }
  el.innerHTML = getC4StepInfo(step);
}

function drawCollectiveWalk(step, p) {
  const fifo = c4Mode === 'p2p_fifo';
  const ms = c4Mode === 'ms';
  const moving = fifo ? step === 2 : step === 3;
  const walk = walkFrame('c4Walk', c4Mode, step, moving ? p : null, fifo ? 'X' : '7');
  if (!walk) return;
  document.getElementById('sumSource').textContent = fifo ? 'Rank 0 · 发送区' : 'Rank 0 和 Rank 1 的输入';
  document.getElementById('sumInputs').textContent = fifo ? '数据 X' : step < 2 ? '2 和 5' : '2 + 5 = 7';
  document.getElementById('sumEngine').textContent = fifo ? 'FIFO · PUT' : step < 2 ? 'CCU 程序' : ms ? 'MS 暂存 7' : 'HBM 暂存 7';
  document.getElementById('sumTarget').textContent = fifo ? 'Rank 1 · 接收区' : '广播后的两份结果';
  document.getElementById('sumOutputs').textContent = fifo ? (step >= 3 ? '收到 X 和通知' : '等待写入')
    : step < 3 ? '等待广播' : step === 3 ? '正在分发 7' : 'Rank 0：7　Rank 1：7';
  const notes = fifo
    ? ['V 核提交一条写入并通知的请求。', 'CCU 收到通知，准备按队列顺序执行。', '先写 X，再给 Rank 1 发信号。', '这次只复制 X，没有归约或广播。', '检查请求完成；本轮结束时还要调用 FinishCcu。']
    : ['主机已注册两步程序，V 核填入这批数据的位置。', 'V 核触发一次，CCU 自己推进求和与广播。',
       ms ? '求和得到 7。下一步直接从片上 MS 取。' : '求和得到 7。先把它写回 HBM 临时区。',
       ms ? '从 MS 取出 7，广播给两张卡。' : '从 HBM 临时区重新读出 7，广播给两张卡。',
       '两卡都得到 7。MS 省的是中间结果的一次写和一次读，最终输出仍要写回。'];
  walk.querySelector('.walk-caption').textContent = notes[step];
}

function drawC4(ctx, t) {
  const th = T();
  drawGridBg(ctx, C4_W, C4_H);

  const isMs = c4Mode === 'ms';
  const isP2p = c4Mode === 'p2p_fifo';
  const stepDur = 2.7;
  const ct = t % (stepDur * 5);
  const step = c4LockStep !== null ? c4LockStep : Math.floor(ct / stepDur);
  const p = c4LockStep !== null ? ((t * 0.45) % 1) : (ct - step * stepDur) / stepDur;

  drawCollectiveWalk(step, p);
  if (c4LockStep === null && step !== c4LastRenderedStep) {
    c4LastRenderedStep = step;
    if (!c4Sel) updateC4Info(step);
  }
  if (c4CodePanel) c4CodePanel.syncStep(step);

  const titleTxt = isP2p
    ? 'SIM C4 · Ascend A5 CCU 协处理器（P2P FIFO 模式 · bit0=1 + FinishCcu）'
    : 'SIM C4 · Ascend A5 CCU 协处理器（两阶段融合 AllReduce + MS 交接）';
  const subTxt = isP2p
    ? `步骤 ${step + 1} / 5 · 常驻 FIFO 多 peer 保序消费`
    : (isMs ? `步骤 ${step + 1} / 5 · 片上 MS 直传：0 次中间 HBM 往返` : `步骤 ${step + 1} / 5 · GM 回退：多 1 次中间 HBM 读写往返`);
  txt(ctx, titleTxt, 22, 22, isP2p ? th.amberText : th.greenText, 11.8, 'left', '800', true);
  txt(ctx, subTxt, C4_W - 22, 22, isMs ? th.amberText : (isP2p ? th.blueText : th.roseText), 10.2, 'right', '700', true);

  // ---------- TOP LEFT: LOCAL HBM ----------
  rrect(ctx, 28, 40, 250, 226, 10, th.panel, th.blue, 1.3);
  txt(ctx, '本卡 Global Memory (HBM)', 40, 56, th.blueText, 11.4, 'left', '800');

  const doneInc = step > 3 || (step === 3 && p > 0.75);
  rrect(ctx, 40, 68, 226, 46, 7, th.panel2, (step === 3 || step === 4) ? (step === 4 ? th.green : th.amber) : th.panelBorder, (step === 3 || step === 4) ? 2 : 1.1);
  txt(ctx, isP2p ? 'slotDone (recordVA)' : 'completedVA', 50, 83, th.ink, 10.8, 'left', '700', true);
  txt(ctx, isP2p ? '单槽完成字 (bit63=1)' : 'recordVA (8B 计数)', 50, 101, th.muted, 9.4, 'left', '600');
  rrect(ctx, 184, 78, 72, 25, 5, doneInc ? th.greenFill : th.slotFill, doneInc ? th.green : th.slotBorder, 1.3);
  txt(ctx, doneInc ? (isP2p ? 'val=1 ✓' : 'seq=1 ✓') : (isP2p ? 'val=0' : 'seq=0'), 220, 90.5, doneInc ? th.greenText : th.muted, 10.2, 'center', '800', true);

  // Param Row
  const hasRow = !c4UseXn && (step > 0 || p > 0.58);
  rrect(ctx, 40, 122, 226, 62, 7, th.panel2, (!c4UseXn && step === 0) ? th.blue : th.panelBorder, (!c4UseXn && step === 0) ? 2 : 1.1);
  txt(ctx, c4UseXn ? 'GM 参数行（已由映射 XN 旁路）' : (isP2p ? 'P2P FIFO 队列槽（64B）' : '任务参数行（64B GM 槽）'), 50, 138, c4UseXn ? th.muted : th.ink, 10.2, 'left', '700');
  rrect(ctx, 48, 150, 210, 26, 5, c4UseXn ? th.slotFill : (hasRow ? th.blueFill : th.slotFill), c4UseXn ? th.slotBorder : (hasRow ? th.blue : th.slotBorder), 1.3);
  txt(ctx, c4UseXn ? 'useMappedXN=true 直写 CCU ⚡' : (hasRow ? (isP2p ? 'peer / src / dst / sig ✓' : 'inOff / outOff / bytes ✓') : '待写参数字...'), 153, 163, c4UseXn ? th.tealText : (hasRow ? th.blueText : th.muted), 9.8, 'center', '700', true);

  // Local partial / output
  const bcProg = step < 3 ? 0 : (step === 3 ? Math.min(1, p * 1.12) : 1);
  const gmHighlight = (step === 2 || step === 3) && c4Mode === 'gm_fallback';
  rrect(ctx, 40, 192, 226, 64, 7, th.panel2, gmHighlight ? th.rose : (step === 3 ? th.green : th.panelBorder), (gmHighlight || step === 3) ? 2 : 1.1);
  txt(ctx, gmHighlight ? '本卡 GM（被迫暂存中间 Sum!）' : (isP2p ? '本卡源 Tensor (已注册窗)' : '本卡 partial / output'), 50, 209, gmHighlight ? th.roseText : th.ink, 10.4, 'left', '700');
  rrect(ctx, 50, 222, 204, 24, 4, th.slotFill, th.slotBorder, 1);
  const fillW = isP2p ? 204 : (bcProg > 0 ? Math.round(62 + 142 * bcProg) : 62);
  rrect(ctx, 50, 222, fillW, 24, 4, isP2p ? th.blueFill : (bcProg > 0 ? th.greenFill : th.blueFill), isP2p ? th.blue : (bcProg > 0 ? th.green : th.blue), 1.2);
  txt(ctx, isP2p ? '连续 Layout::ND (8B 对齐)' : (bcProg >= 0.92 ? 'AllReduce 最终结果 ✓' : (bcProg > 0 ? '回写 output...' : '本卡 GEMM partial 分片')), 152, 234, isP2p ? th.blueText : (bcProg > 0 ? th.greenText : th.blueText), 9.8, 'center', '700');

  // ---------- TOP RIGHT: AI CORE (32 AIC + 1 AIV + Host) ----------
  rrect(ctx, 368, 40, 532, 226, 10, th.panel, th.green, 1.3);
  txt(ctx, 'AI Core（32 AIC 算矩阵 + 仅 1 核 AIV 敲门铃）', 382, 56, th.greenText, 11.4, 'left', '800');

  // AIC Cube Core x32
  const aicBusy = step === 2 || step === 3;
  rrect(ctx, 380, 68, 508, 68, 7, th.panel2, aicBusy ? th.green : th.panelBorder, aicBusy ? 2 : 1.1);
  txt(ctx, 'AIC Cube Core ×32（矩阵算力）', 392, 86, th.ink, 11, 'left', '800');
  rrect(ctx, 392, 98, 484, 30, 6, aicBusy ? th.greenFill : th.slotFill, aicBusy ? th.green : th.slotBorder, 1.3);
  const aicTxt = step === 0 ? '第 k 组 GEMM 已写好，准备切往第 k+1 组' : (step === 1 ? (p > 0.6 ? '⚡ 门铃已敲，立刻开始算第 k+1 组 GEMM！' : '准备切去算第 k+1 组...') : (step === 2 ? '⚡ AIC 可并行计算独立的第 k+1 组 GEMM' : (step === 3 ? '⚡ AIC 持续并发计算第 k+1 组 GEMM...' : '✓ 本轮通信完成，流水线无缝衔接')));
  txt(ctx, aicTxt, 634, 113, (aicBusy || step === 4 || (step === 1 && p > 0.6)) ? th.greenText : th.muted, 10.4, 'center', '800');

  // Single AIV Submitter
  rrect(ctx, 380, 146, 346, 108, 7, th.panel2, (step === 0 || step === 1 || step === 4) ? (step === 1 ? th.amber : th.blue) : th.panelBorder, (step === 0 || step === 1 || step === 4) ? 2 : 1.1);
  txt(ctx, '单核 AIV 提交者（仅用 Scalar）', 392, 165, th.ink, 11, 'left', '800');
  txt(ctx, `入参：CcuExecContext (8B · bit0=${isP2p ? 1 : 0})`, 392, 185, th.muted, 9.8, 'left', '600', true);
  rrect(ctx, 392, 198, 322, 44, 6, th.slotFill, (step === 4 && p > 0.6) ? th.green : th.slotBorder, 1.2);
  const cEv = step === 0
    ? (c4UseXn ? '写映射 XN + DcciCke/dsb ⚡' : '写 8 个 64b 参数字 + dcci')
    : (step === 1
      ? (p > 0.55 ? `返 CcuEvent{rec, seq${isP2p ? '|b63' : '=1'}}` : 'dsb + 敲 CKE 门铃')
      : (step === 2
        ? 'CCU 后台执行（0 AIV 算力与 UB 消耗）'
        : (step === 3
          ? (isP2p ? '传输完毕写单槽完成字 (!=0)' : '广播写完后 CCU 递增 completedVA')
          : (p > 0.6 ? (isP2p ? '✓ Wait() + FinishCcu(Stop)!' : '✓ ccuEv.Wait() 成功返回！') : (isP2p ? 'dcci 轮询 *rec != 0' : 'dcci 轮询 *rec >= 1')))));
  const cEvCol = step === 0 ? (c4UseXn ? th.tealText : th.blueText) : (step === 1 ? (p > 0.55 ? th.greenText : th.amberText) : (step === 3 ? th.amberText : (step === 4 ? (p > 0.6 ? th.greenText : th.violetText) : th.muted)));
  txt(ctx, cEv, 553, 220, cEvCol, 10.1, 'center', '700', true);

  // Host Pre-Register Box
  dashedRect(ctx, 738, 146, 150, 108, 7, th.panel2, th.blue, 1.3);
  txt(ctx, 'Host 预注册', 750, 165, th.blueText, 11, 'left', '800');
  txt(ctx, isP2p ? 'RegisterCcu(P2P):' : 'RegisterCcu:', 750, 187, th.ink2, 9.6, 'left', '700', true);
  txt(ctx, isP2p ? '建常驻 FIFO 微码' : '预合成融合微码', 750, 203, th.muted, 9.5, 'left', '600');
  txt(ctx, 'LaunchCcu:', 750, 223, th.ink2, 9.6, 'left', '700', true);
  txt(ctx, `绑窗传 8B (bit0=${isP2p ? 1 : 0})`, 750, 239, th.muted, 9.3, 'left', '600', true);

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
  txt(ctx, isP2p ? '片上 CCU 硬件协处理器（常驻 P2P FIFO 微码）' : '片上 CCU 硬件协处理器（两阶段融合微码）', 40, 313, th.greenText, 11.2, 'left', '800');
  const ckeOn = step > 1 || (step === 1 && p > 0.62);
  rrect(ctx, 464, 301, 126, 24, 5, ckeOn ? th.amberFill : th.slotFill, ckeOn ? th.amber : th.slotBorder, 1.2);
  txt(ctx, ckeOn ? (c4UseXn ? 'XN+CKE 🔔' : 'CKE: 唤醒 🔔') : 'CKE: 等待', 527, 313, ckeOn ? th.amberText : th.muted, 10, 'center', '700', true);

  // Stage 1
  rrect(ctx, 40, 332, 158, 52, 7, step === 2 ? th.blueFill : th.panel2, step === 2 ? th.blue : th.panelBorder, step === 2 ? 2 : 1.1);
  txt(ctx, isP2p ? '① FIFO 消费' : '① TREDUCE', 119, 349, step === 2 ? th.blueText : th.ink, 11, 'center', '800', true);
  txt(ctx, isP2p ? '按序取 Put/Get/Sig' : '跨卡硬件求和归约', 119, 369, th.muted, 9.6, 'center', '600');

  // Stage Mid
  if (isMs) {
    dashedRect(ctx, 232, 332, 156, 52, 7, (step === 2 || step === 3) ? th.amberFill : th.panel2, th.amber, (step === 2 || step === 3) ? 2.2 : 1.3);
    txt(ctx, '片上 MS 缓存', 310, 349, th.amberText, 11, 'center', '800');
    txt(ctx, step === 2 ? (p > 0.5 ? 'Sum 直留片上！' : '接收归约和...') : (step === 3 ? '片上直喂 Broadcast' : 'MS 暂存中间结果'), 310, 369, (step === 2 || step === 3) ? th.amberText : th.muted, 9.6, 'center', '700');
  } else if (isP2p) {
    dashedRect(ctx, 232, 332, 156, 52, 7, (step === 2 || step === 3) ? th.blueFill : th.panel2, th.blue, (step === 2 || step === 3) ? 2.0 : 1.3);
    txt(ctx, '有序 P2P 管线', 310, 349, th.blueText, 10.8, 'center', '800');
    txt(ctx, '数据严格先于 Notify', 310, 369, th.muted, 9.4, 'center', '600');
  } else {
    dashedRect(ctx, 232, 332, 156, 52, 7, th.slotFill, th.rose, 1.3);
    txt(ctx, 'MS 已绕过（回退 GM）', 310, 349, th.roseText, 10.2, 'center', '800');
    txt(ctx, '多 1 次 HBM 写+读', 310, 369, th.muted, 9.6, 'center', '600');
  }

  // Stage 2
  rrect(ctx, 422, 332, 168, 52, 7, step === 3 ? th.greenFill : th.panel2, step === 3 ? th.green : th.panelBorder, step === 3 ? 2 : 1.1);
  txt(ctx, isP2p ? '② Put+Notify / Stop' : '② TBROADCAST', 506, 349, step === 3 ? th.greenText : th.ink, 10.6, 'center', '800', true);
  txt(ctx, isP2p ? '写远端+信号+单槽回执' : '广播写回所有卡', 506, 369, th.muted, 9.6, 'center', '600');

  if (isMs || isP2p) {
    drawOrthoTrack(ctx, [{ x: 198, y: 358 }, { x: 230, y: 358 }], step === 2, isMs ? th.amber : th.blue, 2.5);
    drawOrthoTrack(ctx, [{ x: 388, y: 358 }, { x: 420, y: 358 }], step === 3, th.green, 2.5);
  }

  // Peer Ranks HBM
  rrect(ctx, 656, 294, 244, 100, 10, th.panel, th.blue, (step === 2 || step === 3) ? 2 : 1.3);
  txt(ctx, isP2p ? '远端目标卡 HBM + Signal' : '远端多卡 HBM (Rank 1..N)', 668, 313, th.blueText, 11, 'left', '800');
  rrect(ctx, 668, 329, 220, 52, 6, th.panel2, th.slotBorder, 1);
  txt(ctx, isP2p ? 'peer 目的窗 + 远端信号槽' : '各卡 partial / output', 778, 346, th.ink2, 10, 'center', '600');
  rrect(ctx, 680, 360, 196, 12, 3, th.slotFill, th.slotBorder, 1);
  const peerW = isP2p ? Math.round(196 * (step < 2 ? 0.1 : (step === 2 ? Math.min(1, p) : 1))) : (bcProg > 0 ? Math.round(62 + 134 * bcProg) : 62);
  rrect(ctx, 680, 360, peerW, 12, 3, (bcProg > 0 || (isP2p && step >= 2)) ? th.green : th.blue, null, 0);

  // ---------- EXTERNAL TRACKS ----------
  const trRow = [{ x: 380, y: 214 }, { x: 326, y: 214 }, { x: 326, y: 158 }, { x: 270, y: 158 }];
  const trXn = [{ x: 492, y: 254 }, { x: 492, y: 299 }];
  const trCke = [{ x: 527, y: 254 }, { x: 527, y: 299 }];
  const trRedPeers = [{ x: 656, y: 342 }, { x: 604, y: 342 }];
  const trRedLoc = [{ x: 112, y: 256 }, { x: 112, y: 292 }];
  const trBcPeers = [{ x: 602, y: 372 }, { x: 654, y: 372 }];
  const trBcLoc = [{ x: 178, y: 294 }, { x: 178, y: 258 }];
  const trDone = [{ x: 28, y: 356 }, { x: 12, y: 356 }, { x: 12, y: 90 }, { x: 38, y: 90 }];
  const trWait = [{ x: 266, y: 90 }, { x: 318, y: 90 }, { x: 318, y: 184 }, { x: 378, y: 184 }];

  if (c4UseXn) {
    drawOrthoTrack(ctx, trXn, step === 0, th.teal, 2.6);
  } else {
    drawOrthoTrack(ctx, trRow, step === 0, th.blue, 2.4);
  }
  drawOrthoTrack(ctx, trCke, step === 1, th.amber, 2.5);
  if (!isP2p) drawOrthoTrack(ctx, trRedPeers, step === 2, th.blue, 4);
  drawOrthoTrack(ctx, trRedLoc, step === 2, th.blue, 4);
  drawOrthoTrack(ctx, trBcPeers, step === 3 || (isP2p && step === 2), th.green, 4);
  if (!isP2p) drawOrthoTrack(ctx, trBcLoc, step === 3, th.green, 4);
  drawOrthoTrack(ctx, trDone, step === 3, th.amber, 2.4);
  drawOrthoTrack(ctx, trWait, step === 4, th.violet, 2.5);

  // Extra GM-fallback detour tracks
  if (c4Mode === 'gm_fallback') {
    const trGmW = [{ x: 145, y: 332 }, { x: 145, y: 258 }];
    const trGmR = [{ x: 215, y: 256 }, { x: 215, y: 316 }, { x: 452, y: 316 }, { x: 452, y: 330 }];
    drawOrthoTrack(ctx, trGmW, step === 2, th.rose, 2.6, true);
    drawOrthoTrack(ctx, trGmR, step === 3, th.rose, 2.6, true);
    if (step === 2 && p > 0.45) drawPolyPacket(ctx, trGmW, (p - 0.45) / 0.55, th.rose);
    if (step === 3 && p < 0.55) drawPolyPacket(ctx, trGmR, p / 0.55, th.rose);
  }

  // Packets
  if (step === 0) {
    if (c4UseXn) {
      drawPolyPacket(ctx, trXn, Math.min(1, p * 1.15), th.teal);
      drawGapBadge(ctx, 434, 276, '写映射 XN', th.tealText, th.tealFill);
    } else {
      drawPolyPacket(ctx, trRow, Math.min(1, p * 1.15), th.blue);
      drawGapBadge(ctx, 323, 134, isP2p ? '写 FIFO' : '写参数行', th.blueText, th.blueFill);
    }
  } else if (step === 1) {
    drawPolyPacket(ctx, trCke, Math.min(1, p * 1.12), th.amber);
    drawGapBadge(ctx, 578, 276, 'CKE 门铃', th.amberText, th.amberFill);
  } else if (step === 2) {
    if (!isP2p) drawPolyPacket(ctx, trRedPeers, (p * 2) % 1, th.blue);
    drawPolyPacket(ctx, trRedLoc, (p * 2) % 1, th.blue);
    if (isP2p) drawPolyPacket(ctx, trBcPeers, (p * 1.8) % 1, th.green);
    if ((isMs || isP2p) && p > 0.42) {
      drawPolyPacket(ctx, [{ x: 198, y: 358 }, { x: 230, y: 358 }], (p - 0.42) / 0.58, isMs ? th.amber : th.blue);
    }
  } else if (step === 3) {
    drawPolyPacket(ctx, trBcPeers, (p * 1.8) % 1, th.green);
    if (!isP2p) drawPolyPacket(ctx, trBcLoc, (p * 1.8) % 1, th.green);
    if ((isMs || isP2p) && p < 0.55) {
      drawPolyPacket(ctx, [{ x: 388, y: 358 }, { x: 420, y: 358 }], p / 0.55, th.green);
    }
    if (p > 0.35) drawPolyPacket(ctx, trDone, Math.min(1, (p - 0.35) / 0.55), th.amber);
  } else if (step === 4) {
    drawPolyPacket(ctx, trWait, Math.min(1, p * 1.15), th.violet);
    drawGapBadge(ctx, 323, 134, isP2p ? 'Wait+Stop' : '无参 Wait', th.violetText, th.violetFill);
  }

  drawCanvasStepBar(ctx, 408, C4_W, getC4StepsMeta(), step, p, isP2p ? th.amber : th.green, isP2p ? th.amberFill : th.greenFill, isP2p ? th.amberText : th.greenText, { padX: 28, h: 38, hoverId: c4Hover, lockedStep: c4LockStep });
  drawStageNote(ctx, '交互提示：切换 CCU 模式或 XN 写路径，点击画布硬件模块、底部步骤条或右侧代码行联动检视', isMs ? th.greenText : (isP2p ? th.amberText : th.roseText));

  const colOf = key => (key === 'blue' ? th.blue : key === 'green' ? th.green : key === 'amber' ? th.amber : key === 'rose' ? th.rose : th.muted);
  getC4Boxes().forEach(b => {
    if (typeof b.stepIdx === 'number') return;
    const isSel = b.id === c4Sel;
    const isHov = b.id === c4Hover && !isSel;
    if (isSel || isHov) drawInteractiveBoxHalo(ctx, b, colOf(b.colorKey), isSel, isHov);
  });
}

// =========================================================================
// PAGE INITIALIZATION
// =========================================================================
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.sim-split .canvas-wrap').forEach(wrap => {
    const zoom = document.createElement('button');
    zoom.type = 'button';
    zoom.className = 'btn btn-sm comm-zoom';
    zoom.setAttribute('aria-controls', wrap.querySelector('canvas').id);
    zoom.setAttribute('aria-pressed', 'false');
    zoom.textContent = '放大硬件图';
    zoom.addEventListener('click', () => {
      const large = wrap.classList.toggle('is-zoomed');
      zoom.setAttribute('aria-pressed', String(large));
      zoom.textContent = large ? '还原全图 · 当前可左右滑动' : '放大硬件图';
      wrap.scrollLeft = 0;
    });
    wrap.closest('.sim-split').before(zoom);
  });
  // --- Init SIM C1 ---
  if (initCanvas('cC1', C1_W, C1_H, drawC1)) {
    visObs.observe(document.getElementById('cC1'));
    initDraggableSimSplit('c1Split', 'ptoas-comm-split-c1', 62);
    c1CodePanel = createSyncCodePanel({
      bodyId: 'c1CodeBody',
      titleId: 'c1CodeTitle',
      copyId: 'c1CodeCopy',
      glyphs: ['A', 'B', 'C', '④'],
      onSelectStep: st => {
        if (c1Mode === 'paths') {
          const laneIds = ['lane_aiv', 'lane_dma', 'lane_ccu'];
          c1Sel = laneIds[st] || null;
          updateC1Info();
        } else {
          const stageIds = ['lc_host', 'lc_aiv', 'lc_ccu', 'lc_bit0'];
          if (st === 3) {
            c1Bit0 = c1Bit0 === 0 ? 1 : 0;
            c1Sel = null;
            syncC1Controls();
            updateC1Info();
          } else {
            c1Sel = stageIds[st] || null;
            updateC1Info();
          }
        }
      }
    });

    bindSimControls('cC1', {
      pauseId: 'pauseC1', speedGroup: true, modeAttr: 'data-c1-mode',
      onMode: val => {
        c1Mode = val;
        c1Sel = null;
        c1Hover = null;
        syncC1Controls();
        updateC1Info();
      }
    });

    document.querySelectorAll('[data-c1-bit]').forEach(btn => {
      btn.addEventListener('click', () => {
        c1Bit0 = parseInt(btn.getAttribute('data-c1-bit'), 10) || 0;
        c1Sel = null;
        syncC1Controls();
        updateC1Info();
        redrawAllCanvases();
      });
    });

    attachCanvasInteractive('cC1', C1_W, C1_H, getC1Boxes, {
      onHover: hit => { c1Hover = hit ? hit.id : null; },
      onClick: hit => {
        if (!hit) {
          c1Sel = null;
          updateC1Info();
          if (c1CodePanel) c1CodePanel.syncStep(-1);
          return;
        }
        if (hit.toggleBit) {
          c1Bit0 = c1Bit0 === 0 ? 1 : 0;
          c1Sel = null;
          syncC1Controls();
          updateC1Info();
          return;
        }
        c1Sel = (c1Sel === hit.id) ? null : hit.id;
        updateC1Info();
        if (c1CodePanel) {
          if (c1Mode === 'paths') c1CodePanel.syncStep(c1Sel ? hit.lane : -1);
          else c1CodePanel.syncStep(c1Sel ? hit.stage : -1);
        }
      }
    });

    syncC1Controls();
    updateC1Info();
  }

  // --- Init SIM C2 ---
  const c2Entry = initCanvas('cC2', C2_W, C2_H, drawC2);
  if (c2Entry) {
    visObs.observe(c2Entry.el);
    initDraggableSimSplit('c2Split', 'ptoas-comm-split-c2', 62);
    c2CodePanel = createSyncCodePanel({
      bodyId: 'c2CodeBody',
      titleId: 'c2CodeTitle',
      copyId: 'c2CodeCopy',
      onSelectStep: st => {
        if (c2IsFallback()) return;
        c2LockStep = st;
        c2Sel = null;
        syncC2Ui();
      }
    });

    bindSimControls('cC2', { pauseId: 'pauseC2', speedGroup: true });

    document.querySelectorAll('[data-c2-arch]').forEach(btn => {
      btn.addEventListener('click', () => {
        c2Arch = btn.getAttribute('data-c2-arch') || 'a5';
        c2Sel = null;
        document.querySelectorAll('[data-c2-arch]').forEach(b => b.classList.toggle('active', b === btn));
        syncC2Ui();
        redrawAllCanvases();
      });
    });
    document.querySelectorAll('[data-c2-dir]').forEach(btn => {
      btn.addEventListener('click', () => {
        c2Dir = btn.getAttribute('data-c2-dir') || 'get';
        c2Sel = null;
        document.querySelectorAll('[data-c2-dir]').forEach(b => b.classList.toggle('active', b === btn));
        syncC2Ui();
        redrawAllCanvases();
      });
    });
    document.querySelectorAll('[data-c2-batch]').forEach(btn => {
      btn.addEventListener('click', () => {
        c2Batch = parseInt(btn.getAttribute('data-c2-batch'), 10) || 4;
        document.querySelectorAll('[data-c2-batch]').forEach(b => b.classList.toggle('active', b === btn));
        syncC2Ui();
        redrawAllCanvases();
      });
    });
    document.querySelectorAll('[data-c2-lang]').forEach(btn => {
      btn.addEventListener('click', () => {
        c2Lang = btn.getAttribute('data-c2-lang') || 'cpp';
        document.querySelectorAll('[data-c2-lang]').forEach(b => b.classList.toggle('active', b === btn));
        syncC2Ui();
      });
    });
    document.querySelectorAll('[data-c2-step]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (c2IsFallback()) return;
        const v = btn.getAttribute('data-c2-step');
        c2LockStep = v === 'auto' ? null : parseInt(v, 10);
        c2Sel = null;
        syncC2Ui();
        redrawAllCanvases();
      });
    });

    attachCanvasInteractive('cC2', C2_W, C2_H, getC2Boxes, {
      onHover: hit => { c2Hover = hit ? hit.id : null; },
      onClick: hit => {
        if (!hit) { c2Sel = null; updateC2Info(c2LockStep !== null ? c2LockStep : Math.max(0, c2LastRenderedStep)); return; }
        if (typeof hit.stepIdx === 'number') {
          c2LockStep = (c2LockStep === hit.stepIdx) ? null : hit.stepIdx;
          c2Sel = null;
          syncC2Ui();
        } else {
          c2Sel = (c2Sel === hit.id) ? null : hit.id;
          updateC2Info(c2LockStep !== null ? c2LockStep : Math.max(0, c2LastRenderedStep));
        }
      }
    });

    syncC2Ui();
  }

  // --- Init SIM C2-B (A5 SIMT SQE Write & Sync Tutorial) ---
  const c2sEntry = initCanvas('cC2Sync', C2S_W, C2S_H, drawC2Sync);
  if (c2sEntry) {
    visObs.observe(c2sEntry.el);
    initDraggableSimSplit('c2sSplit', 'ptoas-comm-split-c2s', 60);
    c2sCodePanel = createSyncCodePanel({
      bodyId: 'c2sCodeBody',
      titleId: 'c2sCodeTitle',
      copyId: 'c2sCodeCopy',
      onSelectStep: st => {
        c2sLockStep = st;
        c2sSel = null;
        syncC2sUi();
      }
    });

    bindSimControls('cC2Sync', { pauseId: 'pauseC2Sync', speedGroup: true });

    document.querySelectorAll('[data-c2s-path]').forEach(btn => {
      btn.addEventListener('click', () => {
        c2sPath = btn.getAttribute('data-c2s-path') || 'simt';
        c2sSel = null;
        document.querySelectorAll('[data-c2s-path]').forEach(b => b.classList.toggle('active', b === btn));
        syncC2sUi();
        redrawAllCanvases();
      });
    });
    document.querySelectorAll('[data-c2s-q]').forEach(btn => {
      btn.addEventListener('click', () => {
        c2sQueues = parseInt(btn.getAttribute('data-c2s-q'), 10) || 2;
        c2sSel = null;
        document.querySelectorAll('[data-c2s-q]').forEach(b => b.classList.toggle('active', b === btn));
        syncC2sUi();
        redrawAllCanvases();
      });
    });
    document.querySelectorAll('[data-c2s-sync]').forEach(btn => {
      btn.addEventListener('click', () => {
        c2sSyncId = parseInt(btn.getAttribute('data-c2s-sync'), 10) || 0;
        document.querySelectorAll('[data-c2s-sync]').forEach(b => b.classList.toggle('active', b === btn));
        syncC2sUi();
        redrawAllCanvases();
      });
    });
    document.querySelectorAll('[data-c2s-lang]').forEach(btn => {
      btn.addEventListener('click', () => {
        c2sLang = btn.getAttribute('data-c2s-lang') || 'cpp';
        document.querySelectorAll('[data-c2s-lang]').forEach(b => b.classList.toggle('active', b === btn));
        syncC2sUi();
      });
    });
    document.querySelectorAll('[data-c2s-step]').forEach(btn => {
      btn.addEventListener('click', () => {
        const v = btn.getAttribute('data-c2s-step');
        c2sLockStep = v === 'auto' ? null : parseInt(v, 10);
        c2sSel = null;
        syncC2sUi();
        redrawAllCanvases();
      });
    });

    attachCanvasInteractive('cC2Sync', C2S_W, C2S_H, getC2sBoxes, {
      onHover: hit => { c2sHover = hit ? hit.id : null; },
      onClick: hit => {
        if (!hit) { c2sSel = null; updateC2sInfo(c2sLockStep !== null ? c2sLockStep : Math.max(0, c2sLastRenderedStep)); return; }
        if (typeof hit.stepIdx === 'number') {
          c2sLockStep = (c2sLockStep === hit.stepIdx) ? null : hit.stepIdx;
          c2sSel = null;
          syncC2sUi();
        } else {
          c2sSel = (c2sSel === hit.id) ? null : hit.id;
          updateC2sInfo(c2sLockStep !== null ? c2sLockStep : Math.max(0, c2sLastRenderedStep));
        }
      }
    });

    syncC2sUi();
  }

  // --- Init SIM C3 ---
  const c3Entry = initCanvas('cC3', C3_W, C3_H, drawC3);
  if (c3Entry) {
    visObs.observe(c3Entry.el);
    initDraggableSimSplit('c3Split', 'ptoas-comm-split-c3', 62);
    c3CodePanel = createSyncCodePanel({
      bodyId: 'c3CodeBody',
      titleId: 'c3CodeTitle',
      copyId: 'c3CodeCopy',
      onSelectStep: st => {
        c3LockStep = st;
        c3Sel = null;
        syncC3Ui();
      }
    });

    bindSimControls('cC3', { pauseId: 'pauseC3', speedGroup: true });

    document.querySelectorAll('[data-c3-op]').forEach(btn => {
      btn.addEventListener('click', () => {
        c3Op = btn.getAttribute('data-c3-op') || 'put';
        c3Sel = null;
        document.querySelectorAll('[data-c3-op]').forEach(b => b.classList.toggle('active', b === btn));
        syncC3Ui();
        redrawAllCanvases();
      });
    });
    document.querySelectorAll('[data-c3-peer]').forEach(btn => {
      btn.addEventListener('click', () => {
        c3Peer = parseInt(btn.getAttribute('data-c3-peer'), 10) || 1;
        document.querySelectorAll('[data-c3-peer]').forEach(b => b.classList.toggle('active', b === btn));
        syncC3Ui();
        redrawAllCanvases();
      });
    });
    document.querySelectorAll('[data-c3-lang]').forEach(btn => {
      btn.addEventListener('click', () => {
        c3Lang = btn.getAttribute('data-c3-lang') || 'cpp';
        document.querySelectorAll('[data-c3-lang]').forEach(b => b.classList.toggle('active', b === btn));
        syncC3Ui();
      });
    });
    document.querySelectorAll('[data-c3-step]').forEach(btn => {
      btn.addEventListener('click', () => {
        const v = btn.getAttribute('data-c3-step');
        c3LockStep = v === 'auto' ? null : parseInt(v, 10);
        c3Sel = null;
        syncC3Ui();
        redrawAllCanvases();
      });
    });

    attachCanvasInteractive('cC3', C3_W, C3_H, getC3Boxes, {
      onHover: hit => { c3Hover = hit ? hit.id : null; },
      onClick: hit => {
        if (!hit) { c3Sel = null; updateC3Info(c3LockStep !== null ? c3LockStep : Math.max(0, c3LastRenderedStep)); return; }
        if (typeof hit.stepIdx === 'number') {
          c3LockStep = (c3LockStep === hit.stepIdx) ? null : hit.stepIdx;
          c3Sel = null;
          syncC3Ui();
        } else {
          c3Sel = (c3Sel === hit.id) ? null : hit.id;
          updateC3Info(c3LockStep !== null ? c3LockStep : Math.max(0, c3LastRenderedStep));
        }
      }
    });

    syncC3Ui();
  }

  // --- Init SIM C4 ---
  const c4Entry = initCanvas('cC4', C4_W, C4_H, drawC4);
  if (c4Entry) {
    visObs.observe(c4Entry.el);
    initDraggableSimSplit('c4Split', 'ptoas-comm-split-c4', 62);
    c4CodePanel = createSyncCodePanel({
      bodyId: 'c4CodeBody',
      titleId: 'c4CodeTitle',
      copyId: 'c4CodeCopy',
      onSelectStep: st => {
        c4LockStep = st;
        c4Sel = null;
        syncC4Ui();
      }
    });

    bindSimControls('cC4', {
      pauseId: 'pauseC4', speedGroup: true, modeAttr: 'data-c4-mode',
      onMode: val => {
        c4Mode = val;
        c4Sel = null;
        syncC4Ui();
      }
    });

    document.querySelectorAll('[data-c4-xn]').forEach(btn => {
      btn.addEventListener('click', () => {
        c4UseXn = btn.getAttribute('data-c4-xn') === '1';
        c4Sel = null;
        document.querySelectorAll('[data-c4-xn]').forEach(b => b.classList.toggle('active', b === btn));
        syncC4Ui();
        redrawAllCanvases();
      });
    });
    document.querySelectorAll('[data-c4-lang]').forEach(btn => {
      btn.addEventListener('click', () => {
        c4Lang = btn.getAttribute('data-c4-lang') || 'cpp';
        document.querySelectorAll('[data-c4-lang]').forEach(b => b.classList.toggle('active', b === btn));
        syncC4Ui();
      });
    });
    document.querySelectorAll('[data-c4-step]').forEach(btn => {
      btn.addEventListener('click', () => {
        const v = btn.getAttribute('data-c4-step');
        c4LockStep = v === 'auto' ? null : parseInt(v, 10);
        c4Sel = null;
        syncC4Ui();
        redrawAllCanvases();
      });
    });

    attachCanvasInteractive('cC4', C4_W, C4_H, getC4Boxes, {
      onHover: hit => { c4Hover = hit ? hit.id : null; },
      onClick: hit => {
        if (!hit) { c4Sel = null; updateC4Info(c4LockStep !== null ? c4LockStep : Math.max(0, c4LastRenderedStep)); return; }
        if (typeof hit.stepIdx === 'number') {
          c4LockStep = (c4LockStep === hit.stepIdx) ? null : hit.stepIdx;
          c4Sel = null;
          syncC4Ui();
        } else {
          c4Sel = (c4Sel === hit.id) ? null : hit.id;
          updateC4Info(c4LockStep !== null ? c4LockStep : Math.max(0, c4LastRenderedStep));
        }
      }
    });

    syncC4Ui();
  }

  // --- Chrome, Code Blocks & Cmd+K ---
  initPageChrome({
    chapters: [
      { type: 'ch', title: '01 · V 核、DMA 和 CCU 的分工', sub: 'CollEngine::AIV / DmaEngine + AsyncSession / CollEngine::CCU (SIM C1)', href: '#sec-models' },
      { type: 'ch', title: '02 · SDMA · 谁推，谁拉？', sub: 'SQ + 哨兵 SQE · SMMU 页表共享 VA · A3 vs A5 PUT/GET 差异 (SIM C2)', href: '#sec-sdma' },
      { type: 'ch', title: '02-B · A5 SIMT 批量写 SQE 与同步教程', sub: '≥64 SQE SIMT 并行 __stg · V→S / MTE3→S set/wait_flag · dcci/dsb · PTO IR (SIM C2-B)', href: '#sec-sdma-simt-sync' },
      { type: 'ch', title: '03 · URMA · 离散数据怎么拼？', sub: 'UB 灵衢互联 · peer + Jetty (WQ/CQ) + MemToken · 普通 PUT、Gather PUT、SGE 和 SIMT (SIM C3)', href: '#sec-urma' },
      { type: 'ch', title: '04 · CCU · 谁来求和与广播？', sub: 'RegisterCcu/LaunchCcu · CKE 门铃 · TREDUCE→MS→TBROADCAST (SIM C4)', href: '#sec-ccu' },
      { type: 'ch', title: '05 · 五路径全景对比与 NVIDIA 对标', sub: '9 维度硬件对比表 · 选型决策 · IBGDA / SHARP / Graph Launch 对标', href: '#sec-compare' }
    ],
    crossPages: [
      { type: 'page', title: '昇腾 · 分形布局（NZ / ZZ）与步长精解（A3 / A5）', sub: '5D [E,N1,M1,16,C0] 折叠动图 · NZ vs ZZ · C0 / Channel Split · 多核切分 stride[1]', href: '../fractal-nz/', pillCls: 'pill-ub', pillText: 'A3 / A5 共有' },
      { type: 'page', title: '昇腾 A5 · MX 微缩放分组量化精解', sub: 'Group-of-32 · axis1 / axis0 · E8M0 & scaling · 8 组（16B）读窗', href: '../a5/mx-quant/', pillCls: 'pill-vpto', pillText: 'A5 独有' },
      { type: 'page', title: '返回：Ascend EmitC 完整指南（A3 / A5）', sub: 'A2/A3/A5 架构动图 · PlanMemory · InsertSync · 118 Ops', href: '../', pillCls: 'pill-ascend', pillText: '昇腾 A3/A5' },
      { type: 'page', title: '昇腾 · Ascend VPTO 原生后端（待更新）', sub: 'VPTO 专题内容待更新，敬请期待', href: '../../vpto/', pillCls: 'pill-vpto', pillText: '待更新' },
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
        text: `// 1. Host 侧初始化物理 CCU 通信域（申请通道、实例与内存 Token）
CcuDevice ccuDev;
ccuDev.InitComm(rankSize, rootInfo, rank);

// 2. RegisterCcu: 预合成融合微码，返回 std::optional<CcuRegisteredKernel<...>>
//    注意：useMappedXN 仅对 Compact Program 生效，非 Compact 模式将返回 std::nullopt
CcuRegisterArgs regArgs;
regArgs.useMappedXN = true;
auto reg = RegisterCcu(ccuDev, CcuKernel<AllReduceProg>{}, regArgs);

// 3. LaunchCcu: 绑定本轮注册窗口、MemToken 与 workItemCount，启动 CCU 流
LaunchCcu(*reg, launchArgs);

// 4. 仅将 8 字节不透明句柄传给 Device 核函数（零 AsyncSession 侵入）
CcuExecContext ctx = reg->Mission().Context();
LaunchKernel<<<grid, stream>>>(inPtr, outPtr, ctx);

// 5. 等待 CCU 流完全排空后方可复用缓冲或释放旧 CcuEvent
reg->Mission().Synchronize(timeoutMs);`
      },
      codeCcuDev: {
        lang: 'cpp',
        text: `// Device 侧：仅单个绑定 AIV 核（submitterBlockId）触发 CCU 卸载
// 场景 A：集合两阶段融合（bit 0 = 0；ccu::ScratchLike 用于 __ccu__ 编译期融合提取）
auto scratch = ccu::ScratchLike(partialView); // 标记片上 MS 缓存交接
CcuEvent ev1 = TREDUCE<CollEngine::CCU>(partialView, scratch, ReduceOp::Sum, ctx); // input 在前, output 在后
CcuEvent ev2 = TBROADCAST<CollEngine::CCU>(outView, scratch, ctx, ev1);            // output 在前, input 在后
// ... 32 AIC Cube Core 在此期间可并发计算独立的下一组 GEMM ...
ev2.Wait(); // 无参自包含等待：dcci 轮询 *recordVA >= seq + pipe_barrier(PIPE_ALL)

// 场景 B：P2P FIFO 模式（bit 0 = 1，不同 peer 共享 FIFO 按序消费）
// 注：CCU P2P 信号仅支持 NotifyOp::Set（拒绝 AtomicAdd）
CcuEvent p2pEv = TPUT_ASYNC_NOTIFY<CollEngine::CCU>(
    dstView, srcView, sigView, /*val=*/1, NotifyOp::Set, ctx, peer);
p2pEv.Wait();
FinishCcu(ctx); // P2P 必调：向常驻 FIFO 写入 Stop，令 CCU 流优雅退出`
      }
    }
  });
});
