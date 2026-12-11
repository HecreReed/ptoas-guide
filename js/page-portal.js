// Overview Portal Page Controller (Ascend EmitC, VPTO & Mixed Fatobj Compiler Pipeline SIM 01)
'use strict';

const PSIM_W = 900;
const PSIM_H = 436;

let pMode = 'emitc';
let pSel = null;

const PORTAL_PIPELINES = {
  emitc: {
    colorKey: 'blue',
    summary: '<strong>Ascend EmitC 后端（默认路径）</strong>：<code>PlanMemory</code> 静态规划 UB/L1 偏移并写回 <code>alloc_tile addr</code>，同步 Pass（<code>InsertSync</code> 或 A5 <code>--enable-bufid_sync</code>）插入跨流水线同步，最终生成 <code>pto-isa</code> C++ 交由 BiSheng 编译。→ <a href="./ascend/">进入 Ascend 独立指南</a>',
    stages: [
      { id: 'front', x: 34, y: 120, w: 146, h: 120, title: 'PTODSL / .pto', sub: 'PTO Tile IR', desc: '<strong>入口层</strong>：面向 2D <code>Tile</code> 编写计算逻辑，在 <code>level1/level2</code> 下不写物理地址与硬件同步。' },
      { id: 'mem', x: 214, y: 120, w: 152, h: 120, title: 'PlanMemory', sub: 'UB/L1 静态复用', desc: '<strong>PlanMemory Pass</strong>：基于活跃区间与代价复用互不重叠的 Tile（可选 <code>--plan-memory-order-by-size</code>），将偏移写回 <code>alloc_tile addr</code>。' },
      { id: 'sync', x: 400, y: 120, w: 152, h: 120, title: 'Sync Pass', sub: 'EventID / A5 BufID', desc: '<strong>自动同步 Pass</strong>：<code>InsertSync</code> 插入 RAW/WAR <code>set_flag/wait_flag</code>；A5 可显式启用互斥的 <code>--enable-bufid_sync</code> 或 <code>--enable-unified-sync</code> 使用 32-Slot <code>BufID</code>。' },
      { id: 'emitc', x: 586, y: 120, w: 136, h: 120, title: 'EmitC', sub: 'pto-isa C++', desc: '<strong>EmitC 翻译</strong>：生成结构清晰、便于审计与性能分析的 <code>pto-isa</code> 模板 C++（含 <code>TASSIGN</code>）。' },
      { id: 'bisheng', x: 756, y: 120, w: 112, h: 120, title: 'BiSheng', sub: '算子 .o', desc: '<strong>BiSheng 编译</strong>：将 C++ 编译为 Ascend A2/A3/A5 可执行设备目标文件。' }
    ]
  },
  vpto: {
    colorKey: 'violet',
    summary: '<strong>Ascend VPTO 原生后端（专题待更新）</strong>：经 <code>ExpandTileOp</code> 展开为逻辑向量 <code>VMI</code>，由 <code>VMIPAT</code> 求解 256B VReg 布局，再接入 LLVM 19 直接输出 <code>.o</code>。→ <a href="./vpto/">查看 VPTO 入口（待更新）</a>',
    stages: [
      { id: 'exp', x: 28, y: 120, w: 146, h: 120, title: 'ExpandTileOp', sub: 'TileLib + SoftOps', desc: '<strong>Tile 展开层</strong>：把高层 Tile Op 拆成 VMI 循环；硬件无单指令的超越函数经 SoftOps 展开为多项式。' },
      { id: 'vmi', x: 202, y: 120, w: 150, h: 120, title: 'VMI + VMIPAT', sub: '布局求解与切分', desc: '<strong>VMI &amp; VMIPAT</strong>：在合法有限域上写逻辑向量，自动插入最少 <code>ensure_layout</code> 并切分为 256B 物理 <code>!pto.vreg</code>。' },
      { id: 'sched', x: 380, y: 120, w: 158, h: 120, title: 'VPTO Scheduler', sub: 'MemBar + Remat', desc: '<strong>VecScopeMemBar + VPTOScheduler</strong>：在 <code>vecscope</code> 边界插栅栏，交错独立子链，超 32 VReg 启动有界重算（失败回滚）。' },
      { id: 'bridge', x: 566, y: 120, w: 142, h: 120, title: 'Bridge Policy', sub: 'pipe / print / cube', desc: '<strong>VPTO Bridge</strong>：默认桥接 <code>pipe</code> 与 <code>print</code>（<code>cube</code> 按需开启），平滑兼容外围能力。' },
      { id: 'llvm', x: 736, y: 120, w: 136, h: 120, title: 'LLVM 19 → .o', sub: 'feature-vpto', desc: '<strong>LLVM 19 原生出码</strong>：跳过 C++ 编译，直接生成 A5 / A3（UB）设备目标文件。' }
    ]
  },
  mixed: {
    colorKey: 'green',
    summary: '<strong>Mixed Fatobj 混合编译模式</strong>：单个 <code>.pto</code> 内可并存 <code>emitc</code> 与 <code>vpto</code> 子模块；Driver 自动分派编译，最后由 <code>ObjectEmission</code> 经 <code>ld.lld -r</code> 合并成单一 fatobj（跨边界仅允许 GM 指针与标量）。',
    stages: [
      { id: 'c0', x: 34, y: 140, w: 170, h: 112, title: 'Container .pto', sub: 'Driver 自动分派', desc: '<strong>容器模块</strong>：根据各子模块 <code>pto.backend</code> 属性自动分派两路编译。' },
      { id: 'a', x: 266, y: 66, w: 236, h: 98, title: 'Submodule: emitc', sub: 'PlanMemory → EmitC → emitc.o', desc: '<strong>EmitC 子模块</strong>：复用成熟 Cube / Comm 模板编译为 <code>emitc.o</code>。' },
      { id: 'b', x: 266, y: 224, w: 236, h: 98, title: 'Submodule: vpto', sub: 'VMI/VMIPAT → LLVM 19 → vpto.o', desc: '<strong>VPTO 子模块</strong>：原生调度融合 Vector 核编译为 <code>vpto.o</code>。' },
      { id: 'abi', x: 544, y: 140, w: 148, h: 112, title: 'ABI 边界校验', sub: '仅 GM 指针 + 标量', desc: '<strong>ABI 约束</strong>：禁止 <code>tile_buf</code> 或 <code>vmi</code> 跨模块传递。' },
      { id: 'fat', x: 726, y: 140, w: 140, h: 112, title: 'ObjectEmission', sub: 'ld.lld -r → fatobj', desc: '<strong>统一合并</strong>：合并两路设备对象并生成统一 Host Stub。' }
    ]
  }
};

function drawPortalPipe(ctx, t) {
  const th = T();
  drawGridBg(ctx, PSIM_W, PSIM_H);
  const cfg = PORTAL_PIPELINES[pMode];
  const accent = th[cfg.colorKey], fill = th[cfg.colorKey + 'Fill'], textCol = th[cfg.colorKey + 'Text'];
  const p = (t % 5.0) / 5.0;
  const stgs = cfg.stages;

  txt(ctx, `SIM 01 · ASCEND EMITC / VPTO / MIXED FATOBJ 编译管线 — ${pMode.toUpperCase()}`, 28, 30, textCol, 12.5, 'left', '800', true);
  txt(ctx, '点击任意阶段方框查看详细职责', PSIM_W - 28, 30, th.muted, 11.2, 'right', '600');

  if (pMode === 'mixed') {
    const [c0, a, b, abi, fat] = stgs;
    drawArrow(ctx, c0.x + c0.w, c0.y + 38, a.x - 4, a.y + 49, th.blue, 2.2);
    drawArrow(ctx, c0.x + c0.w, c0.y + 74, b.x - 4, b.y + 49, th.violet, 2.2);
    drawArrow(ctx, a.x + a.w, a.y + 49, abi.x - 4, abi.y + 38, th.blue, 2.2);
    drawArrow(ctx, b.x + b.w, b.y + 49, abi.x - 4, abi.y + 74, th.violet, 2.2);
    drawArrow(ctx, abi.x + abi.w, abi.y + 56, fat.x - 4, fat.y + 56, th.green, 2.2);
  } else {
    for (let i = 0; i < stgs.length - 1; i++) {
      drawArrow(ctx, stgs[i].x + stgs[i].w + 2, stgs[i].y + stgs[i].h / 2, stgs[i + 1].x - 4, stgs[i + 1].y + stgs[i + 1].h / 2, accent, 2.2);
    }
  }

  stgs.forEach((s, idx) => {
    const isSel = pSel === s.id;
    const pulse = Math.floor(p * stgs.length) === idx;
    const bc = pMode === 'mixed' ? (s.id === 'a' ? th.blue : s.id === 'b' ? th.violet : s.id === 'fat' ? th.green : th.teal) : accent;
    const bf = pMode === 'mixed' ? (s.id === 'a' ? th.blueFill : s.id === 'b' ? th.violetFill : s.id === 'fat' ? th.greenFill : th.tealFill) : fill;
    rrect(ctx, s.x, s.y, s.w, s.h, 12, isSel || pulse ? bf : th.panel, isSel || pulse ? bc : th.panelBorder, isSel ? 2.4 : (pulse ? 1.8 : 1.3));
    txt(ctx, `0${idx + 1}`, s.x + 14, s.y + 22, bc, 10.5, 'left', '800', true);
    txt(ctx, s.title, s.x + s.w / 2, s.y + s.h * 0.44, th.ink, 13, 'center', '800', true);
    txt(ctx, s.sub, s.x + s.w / 2, s.y + s.h * 0.68, th.muted, 10.5, 'center', '600');
  });

  if (pMode === 'mixed') {
    const [c0, a, b, abi, fat] = stgs;
    if (p < 0.5) {
      const u = p / 0.5;
      drawPacket(ctx, { x: c0.x + c0.w, y: c0.y + 38 }, { x: 230, y: 110 }, { x: a.x, y: a.y + 49 }, u, th.blue, 'emitc');
      drawPacket(ctx, { x: c0.x + c0.w, y: c0.y + 74 }, { x: 230, y: 274 }, { x: b.x, y: b.y + 49 }, u, th.violet, 'vpto');
    } else {
      const u = (p - 0.5) / 0.5;
      drawPacket(ctx, { x: a.x + a.w, y: a.y + 49 }, { x: 525, y: 115 }, { x: abi.x, y: abi.y + 38 }, u, th.blue, 'emitc.o');
      drawPacket(ctx, { x: b.x + b.w, y: b.y + 49 }, { x: 525, y: 270 }, { x: abi.x, y: abi.y + 74 }, u, th.violet, 'vpto.o');
      drawPacket(ctx, { x: abi.x + abi.w, y: abi.y + 56 }, { x: 708, y: 170 }, { x: fat.x, y: fat.y + 56 }, u, th.green, 'fatobj');
    }
  } else {
    const segs = stgs.length - 1;
    const raw = p * segs, seg = Math.min(segs - 1, Math.floor(raw)), u = raw - seg;
    const s1 = stgs[seg], s2 = stgs[seg + 1];
    drawPacket(ctx, { x: s1.x + s1.w, y: s1.y + s1.h / 2 }, { x: (s1.x + s1.w + s2.x) / 2, y: s1.y + 24 }, { x: s2.x, y: s2.y + s2.h / 2 }, u, accent, 'IR');
  }

  rrect(ctx, 28, 344, PSIM_W - 56, 46, 9, th.panel, th.panelBorder, 1.2);
  const foot = {
    emitc: '输出形态：可读 pto-isa C++（含 TASSIGN / set_flag / BufID） → BiSheng 编译为 Ascend A2/A3/A5 算子',
    vpto:  '输出形态：跳过 C++，经 VMI → VMIPAT → VPTO → LLVM 19 直接生成 A5 VReg / A3 UB 目标文件 (.o)',
    mixed: '输出形态：同一 .pto 按子模块混用 emitc + vpto，经 ld.lld -r 合并为单一 fatobj'
  }[pMode];
  txt(ctx, foot, PSIM_W / 2, 367, textCol, 11.5, 'center', '700');
  drawStageNote(ctx, '点击上方模块卡片查看细节；点击左侧或页面顶部的后端入口可进入对应后端的完整独立指南', th.muted);
}

document.addEventListener('DOMContentLoaded', () => {
  if (initCanvas('cPipe', PSIM_W, PSIM_H, drawPortalPipe)) {
    visObs.observe(document.getElementById('cPipe'));
    bindSimControls('cPipe', {
      pauseId: 'pausePipe', speedGroup: true, modeAttr: 'data-pipe-mode',
      onMode: val => {
        pMode = val; pSel = null;
        document.getElementById('pipeInfo').innerHTML = PORTAL_PIPELINES[val].summary;
      }
    });
    attachCanvasHitTest('cPipe', PSIM_W, PSIM_H, () => PORTAL_PIPELINES[pMode].stages, b => {
      pSel = b.id;
      document.getElementById('pipeInfo').innerHTML = b.desc;
    });
  }

  initPageChrome({
    chapters: [
      { type: 'ch', title: '01 · 三大方向总览', sub: '昇腾 (A3/A5/VPTO) · WSE (Linx Backend / pyCircuit) · Agentic Chip Design', href: '#sec-directions' },
      { type: 'ch', title: '02 · 昇腾编译管线全景', sub: 'EmitC / VPTO / Mixed Fatobj 交互式管线对比 (SIM 01)', href: '#sec-pipeline' },
      { type: 'ch', title: '03 · 昇腾路径对比与选型', sub: 'Ascend EmitC (A3/A5) 与 VPTO 架构差异速览', href: '#sec-compare' }
    ],
    crossPages: [
      { type: 'page', title: '昇腾 · Ascend A3（EmitC）', sub: '192KB UB · 8 EventID · L2G2L FFTS+ · PlanMemory · InsertSync', href: './ascend/#sec-a3', pillCls: 'pill-ascend', pillText: '昇腾 A3' },
      { type: 'page', title: '昇腾 · Ascend A5（EmitC）', sub: '256KB UB · 32×256B VReg · 32 BufID · MXFP8/4 · L2L · 118 Ops', href: './ascend/#sec-a5', pillCls: 'pill-ascend', pillText: '昇腾 A5' },
      { type: 'page', title: '昇腾 · Ascend VPTO（待更新）', sub: 'VPTO 章节内容整理与修订中', href: './vpto/', pillCls: 'pill-vpto', pillText: '待更新' },
      { type: 'page', title: '昇腾 · 分形布局（NZ / ZZ）与步长精解（A3 / A5）', sub: '5D 折叠动图 · NZ vs ZZ · C0 / Channel Split · 多核切分 stride[1]', href: './ascend/fractal-nz/', pillCls: 'pill-ub', pillText: 'A3 / A5 共有' },
      { type: 'page', title: '昇腾 · 多卡通信与卸载引擎精解（A3 / A5）', sub: 'AIV / SDMA / URMA / RDMA / CCU · SMMU 寻址 · A5 灵衢与片上 MS 融合', href: './ascend/comm/', pillCls: 'pill-ascend', pillText: 'A3 / A5 共有' },
      { type: 'page', title: '昇腾 A5 · MX 微缩放分组量化精解', sub: 'Group-of-32 · axis1 / axis0 · E8M0 & scaling · 8 组（16B）读窗', href: './ascend/a5/mx-quant/', pillCls: 'pill-vpto', pillText: 'A5 独有' },
      { type: 'page', external: true, title: 'WSE · Linx Backend 🔒', sub: '独立私有托管站 · GitHub OAuth 权限校验（需仓库授权）', href: LINX_PRIVATE_SITE_URL, pillCls: 'pill-linx', pillText: 'WSE 私有站' },
      { type: 'page', external: true, title: 'WSE · pyCircuit 🔒', sub: '独立私有托管站 · GitHub OAuth 权限校验（与 Linx 同门禁）', href: PYCIRCUIT_PRIVATE_SITE_URL, pillCls: 'pill-pycircuit', pillText: 'WSE 私有站' },
      { type: 'page', title: 'Agentic Chip Design（暂时入口）', sub: 'AI Agent 驱动芯片设计专题 · 内容待补充', href: './agentic-chip-design/', pillCls: 'pill-agentic', pillText: 'Agentic' },
      { type: 'page', title: '术语大全（58 条核心词条）', sub: '硬件存储 · 计算微架构 · 同步流水线 · 编译器 IR · 微缩放量化', href: './glossary/', pillCls: 'pill-green', pillText: '术语大全' },
      { type: 'page', title: '其他文档与资料索引', sub: '官方标准规范、延伸阅读与扩展笔记预留区', href: './docs/', pillCls: 'pill-slate', pillText: '其他文档' }
    ]
  });
});
