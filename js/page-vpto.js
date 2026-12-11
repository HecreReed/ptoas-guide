// Dedicated VPTO Backend Page Controller (4 Live Sims + 50-Op Workbench + 3 Labs)
'use strict';

const VSIM_W = 900;
const VSIM_H = 436;

// =========================================================================
// SIM V1: VPTO Compiler Pipeline (A5 Native / A2-A3 UB Native / Mixed Fatobj)
// =========================================================================
let vPipeMode = 'a5';
let vPipeSel = null;

const VPTO_PIPES = {
  a5: {
    colorKey: 'violet',
    summary: '<strong>Ascend A5 VPTO 原生管线</strong>：高层 Tile IR 经 <code>ExpandTileOp</code>（TileLib + SoftOps）展开为逻辑向量 <code>VMI</code>，由 <code>VMIPAT</code> 求解 256B VReg 布局并降级为物理 <code>VPTO</code>，再经 <code>VecScopeMemBar</code> + <code>VPTOScheduler/Remat</code> 接入 LLVM 19（<code>feature-vpto</code>）直接输出设备 <code>.o</code>。点击任意阶段查看细节。',
    stages: [
      { id: 'exp', x: 26, y: 120, w: 146, h: 120, title: 'ExpandTileOp', sub: 'TileLib + SoftOps', desc: '<strong>Tile 展开层（TileLib + SoftOps）</strong>：将高层 <code>tadd/texp/trowsum</code> 按目标特性拆分为循环与 <code>VMI</code> 原语；硬件无单指令的超越函数（exp/log/erf/tanh）由 SoftOps 展开为多项式逼近（<code>--vmi-fastmath</code> 默认 <code>true</code>）。' },
      { id: 'vmi', x: 200, y: 120, w: 152, h: 120, title: 'VMI + VMIPAT', sub: '布局求解与 256B 切分', desc: '<strong>VMI 逻辑层 &amp; VMIPAT 布局求解器</strong>：前端只写逻辑长度（1/2/4/8/64/128/256），求解器结合硬件指令自然产出（如 <code>vcvt</code> 的 <code>lane_stride=2</code>、<code>extf</code> 的 <code>deinterleaved=2</code>）插入最少 <code>ensure_layout</code> 并拆为物理 256B <code>!pto.vreg</code>。' },
      { id: 'sched', x: 380, y: 120, w: 156, h: 120, title: 'VPTO Scheduler', sub: 'MemBar + Remat', desc: '<strong>VecScopeMemBar + VPTOScheduler</strong>：自动在 <code>pto.vecscope</code> 边界插入 <code>vpto.membar</code>；调度器交错独立子链隐藏延迟，同时控压（≤32 VReg / ≤7 Mask），超限时启动 Bounded Remat（失败则完整回滚）。' },
      { id: 'bridge', x: 564, y: 120, w: 140, h: 120, title: 'Bridge Policy', sub: 'pipe / print / cube', desc: '<strong>VPTO Bridge 桥接策略</strong>：<code>--vpto-bridge-policy</code> 默认开启 <code>pipe</code>（TPipe）与 <code>print</code>（tprint），<code>cube</code> 按需开启；把未原生化的外围能力桥接到 C++ Helper 对象再合并链接。' },
      { id: 'llvm', x: 732, y: 120, w: 142, h: 120, title: 'LLVM 19 → .o', sub: 'feature-vpto', desc: '<strong>LLVM 19 原生代码生成</strong>：通过 <code>feature-vpto</code> 目标特性直接发射设备机器码；<code>--emit-vpto-device-object</code> 输出可重定位目标文件 <code>&lt;name&gt;_mix_aiv.o</code> / <code>_mix_aic.o</code>。' }
    ]
  },
  a3: {
    colorKey: 'teal',
    summary: '<strong>Ascend A2/A3 VPTO 路径（VPTOUbOps）</strong>：A2/A3 硬件没有 32 个 256B 物理 VReg 寄存器文件，因此 ExpandTileOp 将向量操作降级到专门的 28 个 <code>pto.ub.*</code>（UB-to-UB 指令 + <code>ub.set_mask</code>），同样走 LLVM 19 直接出目标文件。',
    stages: [
      { id: 'a3_tile', x: 34, y: 120, w: 156, h: 120, title: 'PTO Tile IR', sub: '--pto-arch=a3', desc: '<strong>输入 Tile IR</strong>：与 A5 共用同一份高层 PTO IR（<code>alloc_tile / tload / tadd / tstore</code>），无需针对 A3 单独重写前端算子代码。' },
      { id: 'a3_mem', x: 224, y: 120, w: 164, h: 120, title: 'PlanMemory', sub: 'UB 字节偏移规划', desc: '<strong>PlanMemory</strong>：为所有 <code>loc=vec</code> Tile 分配静态 32B 对齐的 UB 地址；A3 指令直接以 UB 指针作为操作数。' },
      { id: 'a3_ub', x: 422, y: 120, w: 186, h: 120, title: 'VPTOUbOps', sub: '28 个 pto.ub.* 指令', desc: '<strong>VPTOUbOps（A2/A3 专用）</strong>：把向量计算降级为 <code>ub.set_mask</code> + <code>ub.vadd / vmul / vexp</code> 等 UB-to-UB 重复发射指令（repeat + mask），绕开 A5 专属 VReg 层。' },
      { id: 'a3_llvm', x: 642, y: 120, w: 224, h: 120, title: 'LLVM 19 Native → .o', sub: '跳过 EmitC C++ 编译', desc: '<strong>LLVM 19 原生输出</strong>：同样绕开 EmitC C++ 模板实例化耗时，直接经 LLVM 19 生成 A2/A3 设备对象文件。' }
    ]
  },
  mixed: {
    colorKey: 'green',
    summary: '<strong>Mixed Fatobj 混合模式</strong>：同一 <code>.pto</code> 容器内并存 <code>pto.backend = "emitc"</code> 与 <code>pto.backend = "vpto"</code> 两个子模块；Driver 自动分派编译并由 <code>ObjectEmission</code> 链接成单个 fatobj。跨子模块只允许传 GM 指针与标量。',
    stages: [
      { id: 'm0', x: 34, y: 140, w: 170, h: 112, title: 'Container .pto', sub: 'Driver 自动分派', desc: '<strong>多子模块容器</strong>：不强制传 <code>--pto-backend</code> 时，Driver 读取各子模块上的 <code>pto.backend</code> 属性自动启用 Mixed 编译流。' },
      { id: 'm1', x: 266, y: 66, w: 236, h: 98, title: 'Submodule: emitc', sub: 'PlanMemory → EmitC → emitc.o', desc: '<strong>EmitC 子模块</strong>：保留既有 <code>pto-isa</code> 模板（如复杂 Cube/多卡 Comm），经 BiSheng 编译为 <code>emitc.o</code>。' },
      { id: 'm2', x: 266, y: 224, w: 236, h: 98, title: 'Submodule: vpto', sub: 'VMI/VMIPAT → LLVM 19 → vpto.o', desc: '<strong>VPTO 子模块</strong>：将对寄存器压力、算子融合最敏感的 Vector 核迁往 VPTO，由原生调度器生成 <code>vpto.o</code>。' },
      { id: 'm3', x: 544, y: 140, w: 148, h: 112, title: 'ABI 边界校验', sub: '仅 GM 指针 + 标量', desc: '<strong>严格 ABI 隔离</strong>：禁止跨子模块传递 <code>!pto.tile_buf</code> 或 <code>!pto.vmi.*</code>，只允许通过 GM 指针 <code>!pto.ptr&lt;T&gt;</code> 与标量交换数据。' },
      { id: 'm4', x: 726, y: 140, w: 140, h: 112, title: 'ObjectEmission', sub: 'ld.lld -r → fatobj', desc: '<strong>统一合并打包</strong>：通过 <code>ld.lld -r</code> 合并两个设备对象并生成 Host Stub，交付单一 fatobj。' }
    ]
  }
};

function drawVptoPipe(ctx, t) {
  const th = T();
  drawGridBg(ctx, VSIM_W, VSIM_H);
  const cfg = VPTO_PIPES[vPipeMode];
  const accent = th[cfg.colorKey], fill = th[cfg.colorKey + 'Fill'], textCol = th[cfg.colorKey + 'Text'];
  const p = (t % 4.8) / 4.8;
  const stgs = cfg.stages;

  txt(ctx, `SIM V1 · VPTO 编译管线 — ${vPipeMode === 'a5' ? 'A5 VReg 原生路径' : (vPipeMode === 'a3' ? 'A2/A3 UB 原生路径' : 'MIXED FATOBJ 混编路径')}`, 28, 30, textCol, 12.5, 'left', '800', true);
  txt(ctx, '点击任意编译阶段查看详细说明', VSIM_W - 28, 30, th.muted, 11.2, 'right', '600');

  // Arrows behind cards
  if (vPipeMode === 'mixed') {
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

  // Stage cards
  stgs.forEach((s, idx) => {
    const isSel = vPipeSel === s.id;
    const pulse = Math.floor(p * stgs.length) === idx;
    const bc = vPipeMode === 'mixed' ? (s.id === 'm1' ? th.blue : s.id === 'm2' ? th.violet : s.id === 'm4' ? th.green : th.teal) : accent;
    const bf = vPipeMode === 'mixed' ? (s.id === 'm1' ? th.blueFill : s.id === 'm2' ? th.violetFill : s.id === 'm4' ? th.greenFill : th.tealFill) : fill;
    rrect(ctx, s.x, s.y, s.w, s.h, 12, isSel || pulse ? bf : th.panel, isSel || pulse ? bc : th.panelBorder, isSel ? 2.4 : (pulse ? 1.8 : 1.3));
    txt(ctx, `0${idx + 1}`, s.x + 14, s.y + 22, bc, 10.5, 'left', '800', true);
    txt(ctx, s.title, s.x + s.w / 2, s.y + s.h * 0.44, th.ink, 13, 'center', '800', true);
    txt(ctx, s.sub, s.x + s.w / 2, s.y + s.h * 0.68, th.muted, 10.5, 'center', '600');
  });

  // Animated packets ON TOP of stage cards
  if (vPipeMode === 'mixed') {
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

  rrect(ctx, 28, 344, VSIM_W - 56, 46, 9, th.panel, th.panelBorder, 1.2);
  const foot = {
    a5: '关键优势：无需经过 C++ 模板实例化，直接在 MLIR + LLVM 19 层做全局布局求解、跨指令交错与 32-VReg 压力控制',
    a3: 'A2/A3 兼容：用 VPTOUbOps (pto.ub.*) 精准匹配无 VReg 硬件，保持同一套高层 PTO IR 前端不分裂',
    mixed: '渐进迁移：老算子/复杂通信保留在 emitc 子模块，核心融合 Vector 迁至 vpto 子模块，单 fatobj 透明交付'
  }[vPipeMode];
  txt(ctx, foot, VSIM_W / 2, 367, textCol, 11.5, 'center', '700');
  drawStageNote(ctx, '点击上方任意编译阶段方框可在下方查看该 Pass 的输入输出与编译开关', th.muted);
}

// =========================================================================
// SIM V2: VMI Logical Lane -> A5 256B Physical VReg Layout Mapper
// =========================================================================
let vmiMode = 'contiguous';

function drawVmiLayout(ctx, t) {
  const th = T();
  drawGridBg(ctx, VSIM_W, VSIM_H);
  const p = (t % 4.0) / 4.0;
  const hi = Math.floor(p * 8) % 8;

  const meta = {
    contiguous: { title: 'contiguous：128×f32（512B）→ 2 个 256B VReg 顺序切块', note: '默认线性布局：逻辑元素 [0..63] 落入 VReg 0，[64..127] 落入 VReg 1，单条 vlds/vsts 直接读写 256B' },
    deintlv: { title: 'deinterleaved = 2：f16/bf16→f32 宽化自然产出偶/奇分离双 VReg', note: '偶数元素 [0,2,4,6...] 落 VReg 0，奇数元素 [1,3,5,7...] 落 VReg 1；后续逐元素算子可直接保持此布局免重排' },
    block_deintlv: { title: 'block_deinterleaved = 4（32B VCG 块粒度）：按硬件 8×32B 组解交织', note: '每个 32B 是一个硬件 VCG（Vector Core Group），按块步长交错分配到物理 VReg，适配多倍位宽转换' },
    groups: { title: 'num_groups = 8, slots = 1：8 个 32B VCG 组，每组首槽存归约标量', note: '对应 vmi.group_reduce 的自然输出布局，紧接 vmi.group_broadcast (vcgbcast) 即可零重排广播回整组' }
  }[vmiMode];

  txt(ctx, `SIM V2 · VMI 逻辑向量 ⇄ A5 256B 物理 VReg 布局映射 — ${meta.title}`, 28, 30, th.violetText, 12, 'left', '800', true);

  rrect(ctx, 32, 54, 836, 98, 11, th.panel, th.blue, 1.5);
  txt(ctx, 'Logical VMI Vector: !pto.vmi.vreg<N × T, #pto.vmi.layout<...>>（前端视角：连续逻辑下标 0..7）', 450, 74, th.blueText, 11.5, 'center', '700', true);
  for (let i = 0; i < 8; i++) {
    const x = 58 + i * 99;
    const active = i === hi;
    const lbl = vmiMode === 'groups' ? `G${i} sum` : (vmiMode === 'block_deintlv' ? `Blk ${i}` : `e[${i}]`);
    rrect(ctx, x, 94, 88, 44, 7, active ? th.blueFill : th.panel2, active ? th.blue : th.slotBorder, active ? 2.2 : 1.2);
    txt(ctx, lbl, x + 44, 116, active ? th.blueText : th.ink, 11.5, 'center', '800', true);
  }

  const drawPhys = (regIdx, y, title, slotFn) => {
    rrect(ctx, 32, y, 836, 92, 11, th.panel, regIdx === 0 ? th.violet : th.teal, 1.5);
    txt(ctx, title, 450, y + 20, regIdx === 0 ? th.violetText : th.tealText, 11, 'center', '800', true);
    for (let s = 0; s < 8; s++) {
      const x = 58 + s * 99;
      const info = slotFn(s);
      const isHit = info.srcIdx === hi;
      rrect(ctx, x, y + 36, 88, 42, 6, info.empty ? th.slotFill : (isHit ? (regIdx === 0 ? th.violetFill : th.tealFill) : th.panel2), info.empty ? th.slotBorder : (isHit ? (regIdx === 0 ? th.violet : th.teal) : th.panelBorder), isHit ? 2.2 : 1.1);
      txt(ctx, info.text, x + 44, y + 51, info.empty ? th.muted : (isHit ? (regIdx === 0 ? th.violetText : th.tealText) : th.ink), 10.5, 'center', '700', true);
      txt(ctx, `VCG${s}`, x + 44, y + 68, th.muted, 8.8, 'center', '600', true);
      if (isHit && !info.empty) {
        drawArrow(ctx, 58 + hi * 99 + 44, 140, x + 44, y + 34, regIdx === 0 ? th.violet : th.teal, 2.2);
      }
    }
  };

  if (vmiMode === 'contiguous') {
    drawPhys(0, 190, 'Physical VReg 0 (256B): lanes [0..3] (前一半逻辑元素)', s => s < 4 ? { text: `e[${s}]`, srcIdx: s } : { text: '…', empty: true, srcIdx: -1 });
    drawPhys(1, 294, 'Physical VReg 1 (256B): lanes [4..7] (后一半逻辑元素)', s => s < 4 ? { text: `e[${s + 4}]`, srcIdx: s + 4 } : { text: '…', empty: true, srcIdx: -1 });
  } else if (vmiMode === 'deintlv') {
    drawPhys(0, 190, 'Physical VReg 0 (256B): 偶数通道 [e0, e2, e4, e6]', s => s < 4 ? { text: `e[${s * 2}]`, srcIdx: s * 2 } : { text: '…', empty: true, srcIdx: -1 });
    drawPhys(1, 294, 'Physical VReg 1 (256B): 奇数通道 [e1, e3, e5, e7]', s => s < 4 ? { text: `e[${s * 2 + 1}]`, srcIdx: s * 2 + 1 } : { text: '…', empty: true, srcIdx: -1 });
  } else if (vmiMode === 'block_deintlv') {
    drawPhys(0, 190, 'Physical VReg 0 (256B): 32B VCG 偶块 [Blk0, Blk2, Blk4, Blk6]', s => s % 2 === 0 ? { text: `Blk ${s}`, srcIdx: s } : { text: 'stride', empty: true, srcIdx: -1 });
    drawPhys(1, 294, 'Physical VReg 1 (256B): 32B VCG 奇块 [Blk1, Blk3, Blk5, Blk7]', s => s % 2 === 1 ? { text: `Blk ${s}`, srcIdx: s } : { text: 'stride', empty: true, srcIdx: -1 });
  } else {
    drawPhys(0, 190, 'Physical VReg 0 (256B): 8 × 32B VCG，每组仅 Slot 0 持有有效标量结果', s => ({ text: `G${s}:s0`, srcIdx: s }));
    drawPhys(1, 294, 'After vmi.group_broadcast (vcgbcast): 每组其余槽位全部填满同一组值', s => ({ text: `[s${s}×8]`, srcIdx: s }));
  }
  drawStageNote(ctx, meta.note, th.violetText);
}

// =========================================================================
// SIM V3: VPTOScheduler Interleaving + 32-VReg Pressure/Remat + VecScope MemBar
// =========================================================================
let vSchedMode = 'interleave';

function drawVptoSched(ctx, t) {
  const th = T();
  drawGridBg(ctx, VSIM_W, VSIM_H);
  const p = (t % 4.4) / 4.4;

  if (vSchedMode === 'interleave') {
    txt(ctx, 'SIM V3 · VPTOScheduler 指令交错：A0,B0,A1,B1 交叉发射隐藏访存与流水线延迟', 28, 30, th.violetText, 12.5, 'left', '800', true);
    rrect(ctx, 28, 58, 844, 134, 11, th.panel, th.rose, 1.3);
    txt(ctx, '调度前（顺序执行 Chain A 再执行 Chain B）：大量 RAW 等待气泡（Stall）', 48, 80, th.roseText, 11.5, 'left', '800');
    const seq = [
      { lbl: 'A0: vlds', w: 86, c: th.blue, f: th.blueFill }, { lbl: 'STALL', w: 68, c: th.rose, f: th.roseFill },
      { lbl: 'A1: vadd', w: 86, c: th.blue, f: th.blueFill }, { lbl: 'STALL', w: 68, c: th.rose, f: th.roseFill },
      { lbl: 'A2: vsts', w: 86, c: th.blue, f: th.blueFill }, { lbl: 'B0: vlds', w: 86, c: th.green, f: th.greenFill },
      { lbl: 'STALL', w: 68, c: th.rose, f: th.roseFill }, { lbl: 'B1: vadd', w: 86, c: th.green, f: th.greenFill },
      { lbl: 'B2: vsts', w: 86, c: th.green, f: th.greenFill }
    ];
    let sx = 46;
    seq.forEach(s => { rrect(ctx, sx, 102, s.w - 6, 56, 7, s.f, s.c, 1.3); txt(ctx, s.lbl, sx + (s.w - 6) / 2, 130, s.c, 10, 'center', '700', true); sx += s.w; });
    txt(ctx, '总耗时：14 周期（3 个空转气泡）', 852, 174, th.roseText, 10.5, 'right', '700', true);

    rrect(ctx, 28, 214, 844, 160, 11, th.panel, th.green, 1.5);
    txt(ctx, 'VPTOScheduler 调度后（独立子链 A/B 交错发射，严格控压 VReg ≤ 32、Mask ≤ 7）：零气泡满载', 48, 236, th.greenText, 11.5, 'left', '800');
    const opt = [
      { lbl: 'A0: vlds', c: th.blue, f: th.blueFill }, { lbl: 'B0: vlds', c: th.green, f: th.greenFill },
      { lbl: 'A1: vadd', c: th.blue, f: th.blueFill }, { lbl: 'B1: vadd', c: th.green, f: th.greenFill },
      { lbl: 'A2: vsts', c: th.blue, f: th.blueFill }, { lbl: 'B2: vsts', c: th.green, f: th.greenFill }
    ];
    const activeIdx = Math.floor(p * opt.length);
    opt.forEach((o, i) => {
      const x = 48 + i * 116;
      rrect(ctx, x, 260, 106, 62, 8, o.f, o.c, i === activeIdx ? 2.4 : 1.3);
      txt(ctx, o.lbl, x + 53, 284, o.c, 11, 'center', '800', true);
      txt(ctx, `cycle ${i + 1}`, x + 53, 306, th.muted, 9.5, 'center', '600', true);
    });
    rrect(ctx, 756, 260, 98, 62, 8, th.greenFill, th.green, 1.5);
    txt(ctx, '节省 35%+', 805, 284, th.greenText, 12, 'center', '800');
    txt(ctx, 'VReg 峰值 8', 805, 306, th.muted, 9.5, 'center', '700', true);
    txt(ctx, '总耗时：9 周期（A 链与 B 链相互隐藏延迟）', 852, 348, th.greenText, 10.5, 'right', '700', true);
    drawStageNote(ctx, '--vpto-scheduler=on 在 A5 上默认开启，以单个 pto.vecscope 为调度窗口构建依赖 DAG', th.greenText);
  } else if (vSchedMode === 'remat') {
    txt(ctx, 'SIM V3 · 活跃 256B VReg 压力曲线（上限 32）与 Bounded Remat 有界重算', 28, 30, th.amberText, 12.5, 'left', '800', true);
    const ox = 86, oy = 68, gw = 776, gh = 266;
    rrect(ctx, ox, oy, gw, gh, 10, th.panel, th.panelBorder, 1.3);
    const limitY = oy + gh - (32 / 42) * gh;
    ctx.save(); ctx.strokeStyle = th.rose; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.moveTo(ox, limitY); ctx.lineTo(ox + gw, limitY); ctx.stroke(); ctx.restore();
    txt(ctx, 'A5 物理上限: 32 VRegs（超出触发 UB Spill）· 另有 7 Predicate Mask 上限', ox + gw - 12, limitY - 12, th.roseText, 10.2, 'right', '800', true);
    [0, 16, 32, 40].forEach(v => txt(ctx, String(v), ox - 12, oy + gh - (v / 42) * gh, th.muted, 10, 'right', '700', true));

    const rawC = [6, 14, 22, 30, 38, 40, 35, 26, 18, 10];
    const remC = [6, 14, 22, 27, 29, 30, 27, 22, 16, 10];
    const drawC = (pts, col, dashed) => {
      ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = 2.6; if (dashed) ctx.setLineDash([5, 4]);
      ctx.beginPath();
      pts.forEach((v, i) => {
        const x = ox + 32 + i * ((gw - 64) / (pts.length - 1)), y = oy + gh - (v / 42) * gh;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke(); ctx.restore();
      pts.forEach((v, i) => {
        const x = ox + 32 + i * ((gw - 64) / (pts.length - 1)), y = oy + gh - (v / 42) * gh;
        ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
      });
    };
    drawC(rawC, th.rose, true);
    drawC(remC, th.green, false);

    const on = p > 0.35;
    rrect(ctx, ox + 250, oy + 14, 286, 48, 8, on ? th.greenFill : th.roseFill, on ? th.green : th.rose, 1.5);
    txt(ctx, on ? 'Bounded Remat 生效：峰值 40 → 30 ✓' : '检测到峰值 40 > 32 → 启动有界重算', ox + 393, oy + 32, on ? th.greenText : th.roseText, 10.5, 'center', '800', true);
    txt(ctx, '重算廉价常量/掩码；若仍无法降压则完整回滚', ox + 393, oy + 50, th.muted, 9.5, 'center', '600');
    txt(ctx, '--- 红色虚线：原始峰值（溢出到 UB）', ox + 24, oy + gh + 22, th.roseText, 10.5, 'left', '700');
    txt(ctx, '━━━ 绿色实线：--vpto-scheduler-remat 重算后（≤32 零溢出）', ox + 356, oy + gh + 22, th.greenText, 10.5, 'left', '700');
    drawStageNote(ctx, '256B VReg 溢出写 UB 再读回代价极高；重算廉价中间值可彻底避免 Spill，且失败回滚保证绝不劣化 IR', th.amberText);
  } else {
    txt(ctx, 'SIM V3 · pto.vecscope 与 VecScopeMemBar Pass 自动内存栅栏机制', 28, 30, th.violetText, 12.5, 'left', '800', true);
    const st = Math.floor(p * 3);
    rrect(ctx, 28, 86, 178, 250, 12, st === 0 ? th.blueFill : th.panel, th.blue, st === 0 ? 2.2 : 1.4);
    txt(ctx, '1. MTE2 搬入 UB', 117, 130, th.blueText, 12, 'center', '800');
    txt(ctx, 'vpto.mte_gm_ub', 117, 166, th.ink, 11, 'center', '700', true);
    txt(ctx, '异步 DMA 写入 UB', 117, 198, th.muted, 10, 'center', '600');

    rrect(ctx, 236, 62, 428, 300, 13, st === 1 ? th.violetFill : th.panel, th.violet, st === 1 ? 2.2 : 1.6);
    txt(ctx, '2. pto.vecscope { ... }  (物理 VReg 生命周期作用域)', 450, 90, th.violetText, 12, 'center', '800', true);
    rrect(ctx, 262, 114, 376, 48, 8, th.roseFill, th.rose, 1.5);
    txt(ctx, '入口自动插入：vpto.membar / mem_bar(VST_VLD) (MTE2→V)', 450, 138, th.roseText, 10.3, 'center', '800', true);
    rrect(ctx, 262, 176, 376, 98, 8, th.panel, th.violet, 1.4);
    txt(ctx, 'VPTOScheduler 在此窗口内调度物理向量指令 (A5 256KB UB)', 450, 206, th.ink, 10.8, 'center', '700');
    txt(ctx, 'vlds → vadd / vcvt / vpack / vcgadd → vsts', 450, 238, th.violetText, 11, 'center', '700', true);
    rrect(ctx, 262, 288, 376, 48, 8, th.roseFill, th.rose, 1.5);
    txt(ctx, '出口自动插入：vpto.membar / mem_bar(VST_VLD) (V→MTE3)', 450, 312, th.roseText, 10.3, 'center', '800', true);

    rrect(ctx, 694, 86, 178, 250, 12, st === 2 ? th.greenFill : th.panel, th.green, st === 2 ? 2.2 : 1.4);
    txt(ctx, '3. MTE3 写回 GM', 783, 130, th.greenText, 12, 'center', '800');
    txt(ctx, 'vpto.mte_ub_gm', 783, 166, th.ink, 11, 'center', '700', true);
    txt(ctx, '安全读出 UB 落盘', 783, 198, th.muted, 10, 'center', '600');

    drawArrow(ctx, 210, 212, 232, 212, th.violet, 2.2);
    drawArrow(ctx, 668, 212, 690, 212, th.green, 2.2);
    drawStageNote(ctx, 'VecScopeMemBar 保证物理向量域与外部 DMA 严格保序，同时避免向 vecscope 内部插入多余的全局同步点', th.violetText);
  }
}

// =========================================================================
// SIM V4: A2/A3 UB vs A5 VReg/SIMT & Bridge / Mixed Fatobj
// =========================================================================
const VSIM4_H = 490;
let vArchMode = 'a3_vs_a5';

function drawVptoArch(ctx, t) {
  const th = T();
  drawGridBg(ctx, VSIM_W, VSIM4_H);
  const p = (t % 4.4) / 4.4;

  if (vArchMode === 'a3_vs_a5') {
    txt(ctx, 'SIM V4 · VPTO 硬件代际精准对照：Ascend A2/A3 vs Ascend A5', 24, 26, th.tealText, 12.2, 'left', '800', true);

    // ---- LEFT: Ascend A2/A3 ----
    rrect(ctx, 24, 52, 414, 386, 12, th.panel, th.teal, 1.6);
    txt(ctx, 'Ascend A2 / A3 — VPTOUbOps (pto.ub.*)', 231, 76, th.tealText, 12.2, 'center', '800', true);
    txt(ctx, 'UB 192 KB (16BG×3×4KB) · 无 VReg · 每步算子都须写回 UB', 231, 97, th.muted, 9.5, 'center', '600');

    rrect(ctx, 48, 116, 366, 52, 8, th.blueFill, th.blue, 1.3);
    txt(ctx, 'UB Src0 / Src1  (192 KB · 32B 对齐字节地址)', 231, 134, th.blueText, 10.5, 'center', '800', true);
    txt(ctx, 'MTE2 从 L2/GM 搬入 · 每次中间结果都占 UB 带宽', 231, 154, th.muted, 9.0, 'center', '600');

    rrect(ctx, 48, 188, 366, 66, 8, th.tealFill, th.teal, 1.6);
    txt(ctx, 'Scalar SU → pto.ub.set_mask(64) + pto.ub.vadd', 231, 209, th.tealText, 10.4, 'center', '800', true);
    txt(ctx, 'UB-to-UB 256B/repeat · 同管道写后读须 pipe_barrier(PIPE_V)', 231, 232, th.ink2, 9.2, 'center', '600');

    rrect(ctx, 48, 274, 366, 50, 8, th.greenFill, th.green, 1.3);
    txt(ctx, 'UB Dst  (必须落回 UB，再供下条 UB 指令读取)', 231, 299, th.greenText, 10.4, 'center', '800', true);

    // A3 Sync & Cross-Core footer card
    rrect(ctx, 48, 340, 366, 82, 8, th.amberFill, th.amber, 1.3);
    txt(ctx, 'A2/A3 硬件流水与同步约束', 231, 358, th.amberText, 10.2, 'center', '800');
    txt(ctx, '• 核内：8 EventID / 流对 (0 BufID) + 全流水 pipe_barrier', 231, 379, th.ink2, 9.2, 'center', '600');
    txt(ctx, '• 跨核：无 L0C→UB 直通 · 须 L2G2L (GM FIFO) + FFTS+ 整核阻塞', 231, 401, th.roseText, 9.0, 'center', '700');

    drawArrow(ctx, 231, 168, 231, 186, th.teal, 2);
    drawArrow(ctx, 231, 254, 231, 272, th.green, 2);
    // Live UB round-trip packet on A3
    drawPacket(ctx, { x: 108, y: 168 }, { x: 84, y: 220 }, { x: 108, y: 274 }, p, th.teal, 'UB↔UB');

    // ---- RIGHT: Ascend A5 ----
    rrect(ctx, 462, 52, 414, 386, 12, th.panel, th.violet, 1.8);
    txt(ctx, 'Ascend A5 — VMI → VMIPAT → pto.vpto.*', 669, 76, th.violetText, 12.2, 'center', '800', true);
    txt(ctx, 'UB 256 KB (8BG×2×16KB, ≤128KB SIMT DCache) · 32×256B VReg', 669, 97, th.muted, 9.5, 'center', '600');

    rrect(ctx, 486, 116, 366, 52, 8, th.blueFill, th.blue, 1.3);
    txt(ctx, 'vlds / vldsx2：256KB UB → 物理 V0..V31 (256B)', 669, 134, th.blueText, 10.5, 'center', '800', true);
    txt(ctx, '支持从 FixPipe L0C→UB 片上直通直接消费数据 (L2L)', 669, 154, th.tealText, 9.0, 'center', '700');

    rrect(ctx, 486, 188, 366, 66, 8, th.violetFill, th.violet, 1.7);
    txt(ctx, '32×256B VReg + 7 Mask 寄存器链式融合（零 UB 往返）', 669, 209, th.violetText, 10.4, 'center', '800');
    txt(ctx, 'vadd → vcvt → vpack → vcgadd + SIMT Warp 线程域', 669, 232, th.ink2, 9.2, 'center', '700', true);

    rrect(ctx, 486, 274, 366, 50, 8, th.greenFill, th.green, 1.3);
    txt(ctx, 'vsts / vstsx2 + mem_bar(VST_VLD)：结果一次落 UB', 669, 299, th.greenText, 10.3, 'center', '800', true);

    // A5 Sync & Cross-Core footer card
    rrect(ctx, 486, 340, 366, 82, 8, th.tealFill, th.teal, 1.4);
    txt(ctx, 'A5 硬件流水与同步升级', 669, 358, th.tealText, 10.2, 'center', '800');
    txt(ctx, '• 核内：32-Slot 全局 BufID + VecScopeMemBar (VReg 硬件计分板)', 669, 379, th.ink2, 9.2, 'center', '600');
    txt(ctx, '• 跨核：L0C→UB / UB→L1 直通 + SC 32 信号量 (单流阻塞)', 669, 401, th.tealText, 9.0, 'center', '800');

    drawArrow(ctx, 669, 168, 669, 186, th.violet, 2);
    drawArrow(ctx, 669, 254, 669, 272, th.green, 2);
    drawPacket(ctx, { x: 790, y: 168 }, { x: 822, y: 220 }, { x: 790, y: 274 }, p, th.violet, 'VReg');

    drawStageNote(ctx, 'A5 的 32×256B VReg + 256KB UB + 32-BufID + L2L 片上直通使 VPTO 寄存器调度与融合算子收益倍增', th.violetText);
  } else {
    txt(ctx, 'SIM V4 · --vpto-bridge-policy 桥接策略与 Mixed Fatobj 链接架构', 28, 30, th.blueText, 12.5, 'left', '800', true);
    rrect(ctx, 32, 74, 250, 336, 12, th.panel, th.violet, 1.6);
    txt(ctx, 'VPTO 原生模块 (.o)', 157, 104, th.violetText, 12.5, 'center', '800');
    ['vmi.load / store', 'vpto.vadd / vcvt / vpack', 'vpto.vcgadd / vgather2', 'VPTOScheduler + Remat', 'VecScopeMemBar (VST_VLD)'].forEach((s, i) => {
      rrect(ctx, 50, 128 + i * 52, 214, 40, 7, th.violetFill, th.violet, 1.2);
      txt(ctx, s, 157, 148 + i * 52, th.violetText, 10.2, 'center', '700', true);
    });

    rrect(ctx, 336, 74, 232, 336, 12, th.panel, th.amber, 1.6);
    txt(ctx, '--vpto-bridge-policy', 452, 104, th.amberText, 12, 'center', '800', true);
    [
      { k: 'pipe = ON (默认)', d: 'TPipe 跨核队列 Helper', c: th.green, f: th.greenFill },
      { k: 'print = ON (默认)', d: 'tprint 核内调试 Helper', c: th.green, f: th.greenFill },
      { k: 'cube = OPT-IN', d: '按需桥接 pto-isa Cube', c: th.amber, f: th.amberFill }
    ].forEach((b, i) => {
      rrect(ctx, 354, 140 + i * 82, 196, 62, 8, b.f, b.c, 1.4);
      txt(ctx, b.k, 452, 162 + i * 82, b.c, 10.5, 'center', '800', true);
      txt(ctx, b.d, 452, 184 + i * 82, th.ink2, 9.5, 'center', '600');
    });

    rrect(ctx, 622, 74, 246, 336, 12, th.panel, th.green, 1.6);
    txt(ctx, 'ObjectEmission 产物', 745, 104, th.greenText, 12.5, 'center', '800');
    rrect(ctx, 642, 142, 206, 78, 8, th.greenFill, th.green, 1.4);
    txt(ctx, '单后端 VPTO 模式', 745, 168, th.greenText, 11, 'center', '800');
    txt(ctx, '<name>_mix_aiv.o', 745, 194, th.ink, 10.5, 'center', '700', true);
    rrect(ctx, 642, 248, 206, 114, 8, th.blueFill, th.blue, 1.4);
    txt(ctx, 'Mixed Fatobj 模式', 745, 276, th.blueText, 11, 'center', '800');
    txt(ctx, 'emitc.o + vpto.o', 745, 304, th.ink, 10.5, 'center', '700', true);
    txt(ctx, 'ld.lld -r → fatobj', 745, 332, th.blueText, 10, 'center', '700', true);

    drawArrow(ctx, 286, 242, 332, 242, th.amber, 2.2);
    drawArrow(ctx, 572, 242, 618, 242, th.green, 2.2);
    drawPacket(ctx, { x: 286, y: 242 }, { x: 452, y: 52 }, { x: 620, y: 242 }, p, th.green, 'Link');
    drawStageNote(ctx, 'Bridge 策略和 Mixed Fatobj 让项目可以逐核平滑切换至 VPTO，无需一次性重写全部依赖算子', th.blueText);
  }
}

// Extra VPTO VecScope Lab
const VPTO_VECSCOPE_LAB = {
  leftTitle: 'VPTO VECSCOPE + SCHEDULER IR (.pto)',
  rightTitle: 'LLVM 19 NATIVE LOWERING & SCHEDULE NOTES',
  rightLang: 'bash',
  note: 'VecScopeMemBar 在 vecscope 边界自动插入内存栅栏，VPTOScheduler 在作用域内对独立子链 A/B 交错排程并控制活跃 VReg ≤ 32、Mask ≤ 7。',
  ir: [
    ['// 1. DMA 异步搬入 UB（位于 vecscope 外）', 0],
    ['pto.vpto.mte_gm_ub %gm_x, %ub_x, bytes=512', 0],
    ['// 2. 进入 vecscope：VecScopeMemBar 自动插入 MTE2->V 栅栏', 1],
    ['pto.vecscope {', 1],
    ['  pto.vpto.membar {from = "mte2", to = "vec"}', 1],
    ['  // 独立子链 A 与 B 由 VPTOScheduler 交错发射', 2],
    ['  %a0 = pto.vlds %ub_x[0]   : !pto.vreg<64xf32>', 2],
    ['  %b0 = pto.vlds %ub_x[256] : !pto.vreg<64xf32>', 2],
    ['  %a1 = pto.vadd %a0, %bias : !pto.vreg<64xf32>', 3],
    ['  %b1 = pto.vadd %b0, %bias : !pto.vreg<64xf32>', 3],
    ['  pto.vsts %a1, %ub_y[0]    : !pto.vreg<64xf32>', 3],
    ['  pto.vsts %b1, %ub_y[256]  : !pto.vreg<64xf32>', 3],
    ['  pto.vpto.membar {from = "vec", to = "mte3"}', 4],
    ['}', 4],
    ['// 3. 退出 vecscope 后安全写回 GM', 5],
    ['pto.vpto.mte_ub_gm %ub_y, %gm_y, bytes=512', 5]
  ],
  cpp: [
    ['# Step 0: MTE2 发起 512B 突发读入 UB', 0],
    ['# Step 1: VecScopeMemBar 在 vecscope 入口生成等待栅栏', 1],
    ['# Step 2: Scheduler 将 A0/B0 两条 vlds 连续发射，重叠 UB 读延迟', 2],
    ['# Step 3: 监控实时压力 live_vreg=4 (<=32), live_mask=0 (<=7) -> 无需 Remat', 3],
    ['# Step 4: vecscope 出口自动插入 V->MTE3 栅栏，保证 vsts 全部落 UB', 4],
    ['# Step 5: LLVM 19 (feature-vpto) 直接发射设备机器码 -> kernel_mix_aiv.o', 5]
  ]
};

// =========================================================================
// BOOTSTRAP VPTO PAGE
// =========================================================================
document.addEventListener('DOMContentLoaded', () => {
  // SIM V1
  if (initCanvas('cVptoPipe', VSIM_W, VSIM_H, drawVptoPipe)) {
    visObs.observe(document.getElementById('cVptoPipe'));
    bindSimControls('cVptoPipe', {
      pauseId: 'pausePipe', speedGroup: true, modeAttr: 'data-vpipe-mode',
      onMode: val => {
        vPipeMode = val; vPipeSel = null;
        document.getElementById('vPipeInfo').innerHTML = VPTO_PIPES[val].summary;
      }
    });
    attachCanvasHitTest('cVptoPipe', VSIM_W, VSIM_H, () => VPTO_PIPES[vPipeMode].stages, b => {
      vPipeSel = b.id;
      document.getElementById('vPipeInfo').innerHTML = b.desc;
    });
  }

  // SIM V2
  if (initCanvas('cVmiLayout', VSIM_W, VSIM_H, drawVmiLayout)) {
    visObs.observe(document.getElementById('cVmiLayout'));
    bindSimControls('cVmiLayout', {
      pauseId: 'pauseVmi', speedGroup: true, modeAttr: 'data-vmi-mode',
      onMode: val => {
        vmiMode = val;
        const m = {
          contiguous: '<strong>contiguous 紧密连续布局</strong>：最直观的线性排布，超过 256B 自动拆成多个物理 VReg（如 <code>128×f32 = 2 VReg</code>）。',
          deintlv: '<strong>deinterleaved = 2 奇偶解交织</strong>：A5 硬件 <code>f16/bf16 → f32</code> 宽化的自然输出，后续逐元素算子可直接保持此布局免重排。',
          block_deintlv: '<strong>block_deinterleaved = 4（32B VCG 块粒度）</strong>：按 A5 硬件 32B VCG 为单位交错存放，适配多倍位宽变换。',
          groups: '<strong>num_groups = 8, slots = 1（组规约布局）</strong>：A5 256B VReg 含 8 个 32B VCG；<code>group_reduce</code> 在每组首槽输出归约标量，可直接喂给 <code>group_broadcast</code>。'
        };
        document.getElementById('vmiInfo').innerHTML = m[val];
      }
    });
  }

  // SIM V3
  if (initCanvas('cVptoSched', VSIM_W, VSIM_H, drawVptoSched)) {
    visObs.observe(document.getElementById('cVptoSched'));
    bindSimControls('cVptoSched', {
      pauseId: 'pauseSched', speedGroup: true, modeAttr: 'data-sched-mode',
      onMode: val => {
        vSchedMode = val;
        const m = {
          interleave: '<strong>VPTOScheduler 指令交错</strong>：在单个 <code>pto.vecscope</code> 内识别互不依赖的计算链 A 与 B，交错发射 <code>vlds/vadd/vsts</code> 隐藏访存与执行延迟。',
          remat: '<strong>32-VReg 压力监控与 Bounded Remat</strong>：当活跃 256B VReg 超过 32 时触发有界重算以消除 UB Spill；若重算未能有效降压则完整回滚。',
          vecscope: '<strong>pto.vecscope 与 VecScopeMemBar</strong>：用显式作用域界定物理 VReg 生命周期，由 Pass 在出入口自动补齐 MTE2→V 与 V→MTE3 内存栅栏。'
        };
        document.getElementById('schedInfo').innerHTML = m[val];
      }
    });
  }

  // SIM V4
  if (initCanvas('cVptoArch', VSIM_W, VSIM4_H, drawVptoArch)) {
    visObs.observe(document.getElementById('cVptoArch'));
    bindSimControls('cVptoArch', {
      pauseId: 'pauseArch', speedGroup: true, modeAttr: 'data-arch-mode',
      onMode: val => {
        vArchMode = val;
        document.getElementById('archInfo').innerHTML = val === 'a3_vs_a5'
          ? '<strong>Ascend A2/A3 vs A5 执行与同步对照</strong>：A2/A3 在 <code>192KB UB</code> 上执行 <code>pto.ub.*</code> UB-to-UB 运算（8 EventID / <code>pipe_barrier(V)</code> / FFTS+ L2G2L）；A5 在 <code>256KB UB</code> 上通过 <code>vlds/vsts</code> 驱动 <strong>32×256B VReg + 7 Mask + SIMT</strong>，配合 <code>mem_bar(VST_VLD)</code>、32-Slot BufID 与片上 <code>L0C→UB</code> 直通。'
          : '<strong>Bridge 与 Mixed Fatobj</strong>：默认对 <code>pipe</code> 与 <code>print</code> 开启桥接（<code>cube</code> 按需开启），支持与 EmitC 子模块在 <code>ObjectEmission</code> 链接成单个 fatobj。';
      }
    });
  }

  // VPTO 50-Op Workbench
  const workbench = createOpWorkbench(VPTO_OPS, {
    defaultOp: 'vmi.ensure_layout',
    cppTabTitle: '物理指令 / 目标降级',
    cppTabBar: 'LOWERED VPTO / HARDWARE INSTRUCTION',
    vptoTabTitle: '补充展开视图'
  });

  // VPTO Labs (3 scenarios)
  initBidirectionalLab({
    vmi_to_vpto: UNIFIED_LABS.vmi_to_vpto,
    vpto_vecscope: VPTO_VECSCOPE_LAB,
    mixed_fatobj: UNIFIED_LABS.mixed_fatobj
  }, 'vmi_to_vpto');

  // Chrome + Cmd+K
  initPageChrome({
    workbench,
    chapters: [
      { type: 'ch', title: '01 · VPTO 原生后端与全链路管线', sub: 'A5 VReg / A3 UB / Mixed Fatobj 三路径全景 (SIM V1)', href: '#sec-pipe' },
      { type: 'ch', title: '02 · ExpandTileOp、TileLib 与 SoftOps', sub: '高层 Tile 展开、超越函数多项式与 --vmi-fastmath', href: '#sec-expand' },
      { type: 'ch', title: '03 · VMI 逻辑向量与 VMIPAT 布局求解', sub: '合法长度域、四大物理布局与 ensure_layout (SIM V2)', href: '#sec-vmi' },
      { type: 'ch', title: '04 · vecscope、VPTOScheduler 与 Remat', sub: '指令交错、32-VReg/7-Mask 压力曲线与自动 MemBar (SIM V3)', href: '#sec-sched' },
      { type: 'ch', title: '05 · A3 UB、Bridge 与 Mixed Fatobj', sub: 'VPTOUbOps、--vpto-bridge-policy 与跨模块 ABI 边界 (SIM V4)', href: '#sec-bridge' },
      { type: 'ch', title: '06 · 50 个 VPTO / VMI / UB / SIMT Op 详解', sub: '全量 VMI + VPTO 物理 + A3 UB + SIMT 实时动图', href: '#sec-ops' },
      { type: 'ch', title: '07 · 双向代码实验室与调试排障清单', sub: 'VMI ⇄ VPTO / Mixed 联动与 pto-test-opt 调试命令', href: '#sec-lab' }
    ],
    crossPages: [
      { type: 'page', title: '返回：总览页', sub: '昇腾 (A3/A5/VPTO) · WSE (Linx/pyCircuit) · Agentic Chip Design', href: '../', pillCls: 'pill-slate', pillText: '总览' },
      { type: 'page', title: '昇腾 · Ascend A3 / A5 EmitC 指南', sub: 'A2/A3/A5 Tile / PlanMemory / InsertSync / Comm (118 Ops)', href: '../ascend/', pillCls: 'pill-ascend', pillText: '昇腾 A3/A5' },
      { type: 'page', title: '昇腾 · 分形布局（NZ / ZZ）与步长精解（A3 / A5）', sub: '5D 折叠动图 · NZ vs ZZ · C0 / Channel Split · 多核切分 stride[1]', href: '../ascend/fractal-nz/', pillCls: 'pill-ub', pillText: 'A3 / A5 共有' },
      { type: 'page', title: '昇腾 · 多卡通信与卸载引擎精解（A3 / A5）', sub: 'AIV / SDMA / URMA / RDMA / CCU · SMMU 寻址 · A5 灵衢与片上 MS 融合', href: '../ascend/comm/', pillCls: 'pill-ascend', pillText: 'A3 / A5 共有' },
      { type: 'page', title: '昇腾 A5 · MX 微缩放分组量化精解', sub: 'Group-of-32 · axis1 / axis0 · E8M0 & scaling · 8 组（16B）读窗', href: '../ascend/a5/mx-quant/', pillCls: 'pill-vpto', pillText: 'A5 独有' },
      { type: 'page', external: true, title: 'WSE · Linx Backend 🔒', sub: '独立私有托管站 · GitHub OAuth 权限校验（需仓库授权）', href: LINX_PRIVATE_SITE_URL, pillCls: 'pill-linx', pillText: 'WSE 私有站' },
      { type: 'page', external: true, title: 'WSE · pyCircuit 🔒', sub: '独立私有托管站 · GitHub OAuth 权限校验（与 Linx 同门禁）', href: PYCIRCUIT_PRIVATE_SITE_URL, pillCls: 'pill-pycircuit', pillText: 'WSE 私有站' },
      { type: 'page', title: 'Agentic Chip Design（暂时入口）', sub: 'AI Agent 驱动芯片设计专题 · 内容待补充', href: '../agentic-chip-design/', pillCls: 'pill-agentic', pillText: 'Agentic' },
      { type: 'page', title: '术语大全（58 条核心词条）', sub: '硬件存储 · 计算微架构 · 同步流水线 · 编译器 IR · 微缩放量化', href: '../glossary/', pillCls: 'pill-green', pillText: '术语大全' },
      { type: 'page', title: '其他文档与资料索引', sub: '官方标准规范、延伸阅读与扩展笔记预留区', href: '../docs/', pillCls: 'pill-slate', pillText: '其他文档' }
    ],
    codeBlocks: {
      codeVptoCli: {
        lang: 'bash',
        text: `# 1. A5 VPTO 原生后端编译为可重定位设备对象 (.o，开启调度与有界重算)
ptoas --pto-arch=a5 --pto-backend=vpto --emit-vpto-device-object \\
      --vpto-scheduler=on --vpto-scheduler-remat=on kernel.pto -o kernel_a5.o

# 2. A3 VPTO 路径（自动走 VPTOUbOps / pto.ub.*）
ptoas --pto-arch=a3 --pto-backend=vpto --emit-vpto-device-object kernel.pto -o kernel_a3.o

# 3. 逐 Pass 检查 VMI 展开、布局分配、VPTO 降级与调度结果（最常用的性能定位手段）
pto-test-opt --pto-expand-tile-op --pto-vmi-layout-assignment \\
             --pto-vmi-to-vpto --pto-vpto-scheduler kernel.pto

# 4. 调整 Bridge 策略（默认 pipe,print；如需桥接 Cube 模板则显式加上 cube）
ptoas --pto-arch=a5 --pto-backend=vpto --vpto-bridge-policy=pipe,print,cube kernel.pto -o out.o

# 5. Mixed Fatobj 混合编译：不传 --pto-backend，由子模块 pto.backend 属性自动分派
ptoas --pto-arch=a5 mixed_kernel.pto -o mixed_fatobj.o`
      }
    }
  });
});
