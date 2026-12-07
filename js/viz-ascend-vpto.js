// Dedicated 760x248 live Canvas animations for all Ascend EmitC & VPTO/VMI/UB/SIMT Ops
'use strict';

function avHeader(ctx, leftTag, rightTag, accent) {
  const th = T();
  txt(ctx, leftTag, 22, 17, accent || th.blueText, 11, 'left', '700', true);
  if (rightTag) txt(ctx, rightTag, OP_VIZ_W - 22, 17, th.muted, 10.5, 'right', '600', true);
}

function drawMemBox(ctx, x, y, w, h, title, sub, stroke, fill) {
  const th = T();
  rrect(ctx, x, y, w, h, 10, fill || th.panel, stroke || th.panelBorder, 1.5);
  txt(ctx, title, x + w / 2, y + 17, stroke || th.ink, 11.5, 'center', '700');
  if (sub) txt(ctx, sub, x + w / 2, y + 33, th.muted, 10, 'center', '600', true);
}

// 1. Views, Partition, Alloc, Multi-Tile, Subview, Ptr
function vizAvView(ctx, t) {
  const th = T();
  const p = (t % 3.6) / 3.6;
  const active = p > 0.35;
  avHeader(ctx, 'pto.make_tensor_view', '逻辑张量视图（零拷贝元数据）', th.blueText);

  drawMemBox(ctx, 26, 36, 176, 152, 'GM Raw Ptr', '!pto.ptr<f32>', th.amber, th.panel);
  for (let i = 0; i < 6; i++) {
    rrect(ctx, 42, 76 + i * 17, 144, 13, 3, i < 4 && active ? th.amberFill : th.panel2, i < 4 && active ? th.amber : th.slotBorder, 1);
    txt(ctx, `addr + ${i * 128}B`, 114, 82.5 + i * 17, th.ink2, 9.5, 'center', '600', true);
  }

  rrect(ctx, 228, 56, 168, 112, 10, th.blueFill, th.blue, 1.5);
  txt(ctx, 'shape & strides', 312, 78, th.blueText, 11.5, 'center', '700', true);
  txt(ctx, 'shape = [M, N]', 312, 104, th.ink, 10.5, 'center', '600', true);
  txt(ctx, 'stride = [N, 1]', 312, 124, th.ink, 10.5, 'center', '600', true);
  txt(ctx, 'offset(r,c) = r·N + c', 312, 146, th.muted, 9.5, 'center', '600', true);

  drawArrow(ctx, 206, 112, 224, 112, th.blue, 1.8);
  drawArrow(ctx, 400, 112, 434, 112, th.blue, 1.8);
  if (p < 0.7) drawPacket(ctx, { x: 204, y: 112 }, { x: 312, y: 78 }, { x: 438, y: 112 }, p / 0.7, th.blue, 'View Desc');

  drawMemBox(ctx, 440, 36, 294, 152, '!pto.tensor_view<32x64xf32>', '逻辑 2D/5D 坐标系', th.blue, th.panel);
  const hiRow = Math.floor((t * 1.4) % 4);
  drawMatrix(ctx, 472, 78, 52, 22, 6, 4, 4, (r, c) => `(${r},${c})`, {
    cellStyle: (r, c) => ({
      fill: r === hiRow ? th.blueFill : th.panel2,
      stroke: r === hiRow ? th.blue : th.slotBorder,
      text: r === hiRow ? th.blueText : th.ink2,
      size: 9.5
    })
  });
  drawStageNote(ctx, '不触发任何 DMA 搬运：只把裸指针 + 逻辑 shape/stride 封装成后续 partition / tload 可消费的视图描述符', th.blueText);
}

function vizAvPartition(ctx, t) {
  const th = T();
  const p = (t % 4.0) / 4.0;
  const tileIdx = Math.floor(p * 4) % 4;
  const tr = Math.floor(tileIdx / 2), tc = tileIdx % 2;
  avHeader(ctx, 'pto.partition_tensor_view', '按偏移与块大小切出分块窗口', th.blueText);

  drawMemBox(ctx, 28, 36, 300, 154, 'Parent tensor_view (128×128)', 'offsets = [r0, c0], sizes = [32, 32]', th.panelBorder, th.panel);
  drawMatrix(ctx, 58, 76, 56, 22, 6, 4, 4, (r, c) => `B${r}${c}`, {
    cellStyle: (r, c) => {
      const hit = r >= tr * 2 && r < tr * 2 + 2 && c >= tc * 2 && c < tc * 2 + 2;
      return { fill: hit ? th.blueFill : th.panel2, stroke: hit ? th.blue : th.slotBorder, text: hit ? th.blueText : th.muted, lw: hit ? 1.8 : 1, size: 10 };
    }
  });

  drawArrow(ctx, 336, 114, 424, 114, th.blue, 2);
  txt(ctx, `slice [${tr * 64}, ${tc * 64}]`, 380, 98, th.blueText, 10, 'center', '700', true);
  drawPacket(ctx, { x: 336, y: 114 }, { x: 380, y: 84 }, { x: 424, y: 114 }, (p * 4) % 1, th.blue);

  drawMemBox(ctx, 434, 36, 298, 154, '!pto.partition_tensor_view', '供单核 / 单步循环读取的 Tile 窗口', th.green, th.panel);
  drawMatrix(ctx, 496, 80, 82, 42, 8, 2, 2, (r, c) => `B${tr * 2 + r}${tc * 2 + c}`, {
    cellStyle: () => ({ fill: th.greenFill, stroke: th.green, text: th.greenText, size: 11 })
  });
  drawStageNote(ctx, '多核切分（SPMD）和外层 K/M/N 循环都通过 partition_tensor_view 滑动窗口，无额外内存拷贝', th.greenText);
}

function vizAvAllocTile(ctx, t, op) {
  const th = T();
  const isAssign = op.id === 'tassign';
  const p = (t % 4.0) / 4.0;
  const step = Math.floor(p * 3);
  avHeader(ctx, `pto.${op.id}`, isAssign ? 'PlanMemory 显式片上地址绑定' : '静态片上缓冲区声明', th.blueText);

  const locs = [
    { name: 'UB (loc=vec)', addr: '0x0000', sz: '4 KiB', c: th.blue, f: th.blueFill },
    { name: 'L1 (loc=mat)', addr: '0x4000', sz: '16 KiB', c: th.violet, f: th.violetFill },
    { name: 'L0A/L0B/L0C', addr: '0x0000', sz: '8 KiB', c: th.amber, f: th.amberFill }
  ];
  locs.forEach((L, i) => {
    const hi = i === step;
    rrect(ctx, 28, 42 + i * 50, 210, 42, 8, hi ? L.f : th.panel, hi ? L.c : th.panelBorder, hi ? 1.8 : 1.2);
    txt(ctx, L.name, 42, 57 + i * 50, hi ? L.c : th.ink, 11, 'left', '700', true);
    txt(ctx, `size = ${L.sz}  offset = ${L.addr}`, 42, 73 + i * 50, th.muted, 9.5, 'left', '600', true);
  });

  drawArrow(ctx, 246, 114, 304, 114, th.blue, 2);
  txt(ctx, isAssign ? 'TASSIGN' : 'PlanMemory', 275, 98, th.blueText, 9.5, 'center', '700', true);

  drawMemBox(ctx, 314, 36, 418, 154, '片上 SRAM 地址空间（静态偏移复用）', 'Valid Shape ≤ Physical Shape · 32B 对齐', th.blue, th.panel);
  // Show UB blocks with offset bar
  const segs = [
    { x: 334, w: 112, label: 't0 @ 0x0000', c: th.blue, f: th.blueFill },
    { x: 452, w: 112, label: 't1 @ 0x1000', c: th.green, f: th.greenFill },
    { x: 570, w: 142, label: 'td @ 0x2000 (复用)', c: th.violet, f: th.violetFill }
  ];
  segs.forEach((s, i) => {
    const active = p > i * 0.25;
    rrect(ctx, s.x, 82, s.w, 54, 7, active ? s.f : th.slotFill, active ? s.c : th.slotBorder, active ? 1.6 : 1);
    txt(ctx, s.label, s.x + s.w / 2, 102, active ? s.c : th.muted, 10, 'center', '700', true);
    txt(ctx, i === 2 ? 'Liveness 错峰' : '32B Aligned', s.x + s.w / 2, 121, th.muted, 9.5, 'center', '600');
  });
  txt(ctx, '0x0000                                  UB / L1 Address Space                                  Max', 523, 158, th.muted, 9.5, 'center', '600', true);
  drawStageNote(ctx, isAssign ? 'tassign 把 PlanMemory 计算出的字节偏移显式绑定到 tile_buf，EmitC 输出 TASSIGN(tile, addr)' : 'alloc_tile 声明逻辑片上 Tile 句柄；具体物理偏移由 PlanMemory Pass 根据生命周期统一分配与复用', th.blueText);
}

function vizAvMultiTile(ctx, t) {
  const th = T();
  const p = (t % 3.6) / 3.6;
  const activeSlot = Math.floor(p * 2);
  avHeader(ctx, 'pto.alloc_multi_tile', '双缓冲 / Ping-Pong 多槽位轮转', th.violetText);

  drawMemBox(ctx, 28, 38, 224, 150, 'Multi-Tile 句柄 (depth=2)', '同一循环中交替读写两个物理槽', th.violet, th.panel);
  for (let i = 0; i < 2; i++) {
    const isLoad = i === activeSlot;
    rrect(ctx, 48, 84 + i * 48, 184, 38, 8, isLoad ? th.blueFill : th.greenFill, isLoad ? th.blue : th.green, 1.6);
    txt(ctx, `Slot ${i}: ${isLoad ? 'MTE2 Loading' : 'Vector Computing'}`, 140, 103 + i * 48, isLoad ? th.blueText : th.greenText, 10.5, 'center', '700', true);
  }

  drawMemBox(ctx, 286, 38, 446, 150, 'Ping-Pong 流水线重叠时间轴', 'MTE2（搬入下一块）与 Vector/Cube（计算当前块）并行', th.panelBorder, th.panel);
  const cols = ['Iter k', 'Iter k+1', 'Iter k+2', 'Iter k+3'];
  cols.forEach((c, i) => {
    const x = 358 + i * 90;
    const hi = i % 2 === activeSlot;
    txt(ctx, c, x + 40, 82, th.muted, 9.5, 'center', '600', true);
    rrect(ctx, x, 96, 82, 28, 6, i % 2 === 0 ? th.blueFill : th.violetFill, i % 2 === 0 ? th.blue : th.violet, hi ? 1.8 : 1.1);
    txt(ctx, `Load S${i % 2}`, x + 41, 110, i % 2 === 0 ? th.blueText : th.violetText, 10, 'center', '700', true);
    rrect(ctx, x, 132, 82, 28, 6, i % 2 === 1 ? th.greenFill : th.amberFill, i % 2 === 1 ? th.green : th.amber, !hi ? 1.8 : 1.1);
    txt(ctx, `Comp S${(i + 1) % 2}`, x + 41, 146, i % 2 === 1 ? th.greenText : th.amberText, 10, 'center', '700', true);
  });
  txt(ctx, 'MTE2', 322, 110, th.blueText, 10.5, 'center', '700', true);
  txt(ctx, 'PIPE_V', 322, 146, th.greenText, 10.5, 'center', '700', true);
  drawStageNote(ctx, '通过多槽位（Double/Multi-Buffer）消除单缓冲区必须“算完再搬”的串行等待，提升硬件利用率', th.violetText);
}

function vizAvSubview(ctx, t) {
  const th = T();
  const sub = Math.floor((t % 3.2) / 1.6);
  avHeader(ctx, 'pto.subview', '片上 Tile 零拷贝子切片视图', th.tealText);

  drawMemBox(ctx, 36, 38, 290, 150, 'Parent Tile (UB 32×32)', '共享同一段片上内存，无数据搬运', th.panelBorder, th.panel);
  drawMatrix(ctx, 74, 78, 48, 22, 6, 4, 4, (r, c) => `r${r}c${c}`, {
    cellStyle: (r) => {
      const hit = sub === 0 ? r < 2 : r >= 2;
      return { fill: hit ? th.tealFill : th.panel2, stroke: hit ? th.teal : th.slotBorder, text: hit ? th.tealText : th.muted, size: 9.5 };
    }
  });
  drawArrow(ctx, 336, 114, 424, 114, th.teal, 2, true);
  txt(ctx, `offset=[${sub * 16},0]`, 380, 98, th.tealText, 10, 'center', '700', true);

  drawMemBox(ctx, 434, 38, 292, 150, 'Subview Tile (16×32)', 'Alias 父 Tile 地址，写入直接反映到父 Tile', th.teal, th.panel);
  drawMatrix(ctx, 472, 92, 48, 28, 6, 2, 4, (r, c) => `r${sub * 2 + r}c${c}`, {
    cellStyle: () => ({ fill: th.tealFill, stroke: th.teal, text: th.tealText, size: 10 })
  });
  drawStageNote(ctx, 'subview 仅调整基址偏移与逻辑 shape，不分配新 UB；PlanMemory 与 InsertSync 会跟踪其别名依赖', th.tealText);
}

function vizAvPtrOps(ctx, t, op) {
  const th = T();
  const p = (t % 3.2) / 3.2;
  avHeader(ctx, `pto.${op.id}`, '指针偏移 / 类型转换 / 基址获取', th.amberText);

  rrect(ctx, 38, 64, 180, 96, 10, th.panel, th.amber, 1.5);
  txt(ctx, op.id === 'vpto.tile_buf_addr' ? '!pto.tile_buf<vec>' : '!pto.ptr<T>', 128, 92, th.amberText, 11, 'center', '700', true);
  txt(ctx, 'base = 0x1000', 128, 122, th.ink, 11, 'center', '600', true);
  txt(ctx, op.id === 'addptr' ? '+ idx × sizeof(T)' : (op.id === 'castptr' ? 'bitcast elem type' : 'extract UB byte ptr'), 128, 144, th.muted, 9.5, 'center', '600', true);

  drawArrow(ctx, 224, 112, 316, 112, th.amber, 2);
  drawPacket(ctx, { x: 224, y: 112 }, { x: 270, y: 84 }, { x: 316, y: 112 }, p, th.amber, op.id);

  rrect(ctx, 324, 52, 404, 120, 10, th.panel, th.blue, 1.5);
  txt(ctx, op.id === 'castptr' ? '转换后指针 !pto.ptr<U>' : '计算后字节地址（0 开销标量算术）', 526, 74, th.blueText, 11.5, 'center', '700');
  const slots = ['0x1000', '0x1100', '0x1200', '0x1300', '0x1400'];
  const hi = Math.floor(p * slots.length) % slots.length;
  slots.forEach((s, i) => {
    const x = 342 + i * 74;
    rrect(ctx, x, 96, 66, 46, 7, i === hi ? th.blueFill : th.panel2, i === hi ? th.blue : th.slotBorder, i === hi ? 1.8 : 1);
    txt(ctx, s, x + 33, 113, i === hi ? th.blueText : th.ink2, 10, 'center', '700', true);
    txt(ctx, i === hi ? 'ptr' : `+${i * 256}`, x + 33, 131, th.muted, 9.5, 'center', '600', true);
  });
  drawStageNote(ctx, '指针运算在标量流水线（PIPE_S）完成，不产生片上数据搬运，常用于循环内步进访问或传给 vmi.load/store', th.amberText);
}

// 2. DMA & Data movement
function vizAvDma(ctx, t, dir, op) {
  const th = T();
  const p = (t % 3.2) / 3.2;
  const isLoad = dir === 'load';
  const isL1 = op.id.includes('l1');
  const dstName = isL1 ? 'L1 Buffer (loc=mat)' : 'UB Buffer (loc=vec)';
  const pipeName = isLoad ? 'PIPE_MTE2 (DMA 读入)' : 'PIPE_MTE3 (DMA 写出)';
  const col = isLoad ? th.blue : th.green;
  const fill = isLoad ? th.blueFill : th.greenFill;
  avHeader(ctx, `pto.${op.id}`, pipeName, col);

  const leftTitle = isLoad ? 'Global Memory (GM / HBM)' : dstName;
  const rightTitle = isLoad ? dstName : 'Global Memory (GM / HBM)';
  const leftC = isLoad ? th.amber : th.blue;
  const rightC = isLoad ? th.blue : th.amber;

  drawMemBox(ctx, 30, 38, 224, 150, leftTitle, isLoad ? 'tensor_view / partition' : 'tile_buf (RowMajor/DN)', leftC, th.panel);
  drawMatrix(ctx, 56, 78, 38, 22, 5, 4, 4, (r, c) => `d${r * 4 + c}`, {
    cellStyle: (r) => ({ fill: r === Math.floor(p * 4) ? fill : th.panel2, stroke: r === Math.floor(p * 4) ? col : th.slotBorder, text: th.ink2, size: 9.5 })
  });

  // Pipe tunnel
  rrect(ctx, 276, 84, 208, 60, 10, fill, col, 1.5);
  txt(ctx, pipeName, 380, 104, col, 11, 'center', '700', true);
  txt(ctx, isLoad ? '支持 Padding / ND→NZ 转换' : '支持原子累加 / 有效区裁剪', 380, 126, th.muted, 9.5, 'center', '600');
  drawArrow(ctx, 256, 114, 274, 114, col, 2);
  drawArrow(ctx, 486, 114, 504, 114, col, 2);
  drawPacket(ctx, { x: 256, y: 114 }, { x: 380, y: 60 }, { x: 506, y: 114 }, p, col, isLoad ? '2D Burst' : 'Store');

  drawMemBox(ctx, 508, 38, 224, 150, rightTitle, isLoad ? '32B 对齐片上布局' : '写回外部显存 GM', rightC, th.panel);
  drawMatrix(ctx, 534, 78, 38, 22, 5, 4, 4, (r, c) => (r <= Math.floor(p * 4) ? `d${r * 4 + c}` : '·'), {
    cellStyle: (r) => ({ fill: r <= Math.floor(p * 4) ? fill : th.slotFill, stroke: r <= Math.floor(p * 4) ? col : th.slotBorder, text: r <= Math.floor(p * 4) ? col : th.muted, size: 9.5 })
  });
  drawStageNote(ctx, isLoad ? 'MTE2 异步从 GM 搬入片上 SRAM；后续 Vector/Cube 计算前需通过 set_flag/wait_flag(MTE2→V/MTE1) 同步' : 'MTE3 异步把计算结果写回 GM；写回前需等待 PIPE_V 完成，下一轮复用 UB 前需等待 MTE3 完成', col);
}

function vizAvTmovAscend(ctx, t, op) {
  const th = T();
  const p = (t % 4.5) / 4.5;
  const path = op.id === 'vpto.mte_l1_l0a' ? 0 : Math.floor(p * 3);
  const paths = [
    { from: 'L1 (mat)', to: 'L0A / L0B (left/right)', pipe: 'PIPE_MTE1', note: 'Cube 左/右矩阵分形加载 (NZ→ZZ/ZN)', c: th.violet, f: th.violetFill },
    { from: 'L0C (acc)', to: 'UB / L1 / GM', pipe: 'PIPE_FIX', note: 'FixPipe 写回与后处理（FP32→FP16/量化/ReLU）', c: th.green, f: th.greenFill },
    { from: 'UB (vec)', to: 'UB / L1', pipe: 'PIPE_V / MTE3', note: '片上跨区或布局重排拷贝', c: th.blue, f: th.blueFill }
  ];
  const cur = paths[path];
  avHeader(ctx, `pto.${op.id}`, `片上层级搬运 · ${cur.pipe}`, cur.c);

  drawMemBox(ctx, 36, 46, 200, 134, cur.from, 'Source On-Chip Buffer', cur.c, th.panel);
  drawMatrix(ctx, 64, 90, 34, 24, 5, 3, 4, (r, c) => `a${r}${c}`, {
    cellStyle: () => ({ fill: cur.f, stroke: cur.c, text: cur.c, size: 9.5 })
  });

  rrect(ctx, 274, 82, 212, 64, 10, cur.f, cur.c, 1.6);
  txt(ctx, cur.pipe, 380, 104, cur.c, 12, 'center', '700', true);
  txt(ctx, '根据源/目 loc 自动选硬件通路', 380, 126, th.muted, 9.5, 'center', '600');
  drawArrow(ctx, 242, 114, 270, 114, cur.c, 2);
  drawArrow(ctx, 490, 114, 518, 114, cur.c, 2);
  drawPacket(ctx, { x: 242, y: 114 }, { x: 380, y: 58 }, { x: 520, y: 114 }, (p * 3) % 1, cur.c, 'TMOV');

  drawMemBox(ctx, 524, 46, 200, 134, cur.to, 'Destination On-Chip Buffer', cur.c, th.panel);
  drawMatrix(ctx, 552, 90, 34, 24, 5, 3, 4, (r, c) => `a${r}${c}`, {
    cellStyle: () => ({ fill: cur.f, stroke: cur.c, text: cur.c, size: 9.5 })
  });
  drawStageNote(ctx, cur.note, cur.c);
}

function vizAvExtractInsert(ctx, t, isInsert) {
  const th = T();
  const p = (t % 3.2) / 3.2;
  const col = isInsert ? th.green : th.blue;
  const fill = isInsert ? th.greenFill : th.blueFill;
  avHeader(ctx, isInsert ? 'pto.tinsert' : 'pto.textract', isInsert ? '将子块写入大 Tile 指定坐标' : '从大 Tile 按坐标提取子块', col);

  const srcX = isInsert ? 452 : 34;
  const dstX = isInsert ? 34 : 452;

  drawMemBox(ctx, srcX, 38, 274, 150, 'Large Tile (64×64)', 'Window at [row=16, col=16]', th.panelBorder, th.panel);
  drawMatrix(ctx, srcX + 38, 78, 46, 22, 5, 4, 4, (r, c) => `T${r}${c}`, {
    cellStyle: (r, c) => {
      const hit = r >= 1 && r <= 2 && c >= 1 && c <= 2;
      return { fill: hit ? fill : th.panel2, stroke: hit ? col : th.slotBorder, text: hit ? col : th.muted, size: 9.5 };
    }
  });

  drawMemBox(ctx, dstX, 52, 274, 122, 'Sub-Tile (32×32)', isInsert ? '待插入的子块数据' : '提取出的独立 Tile', col, th.panel);
  drawMatrix(ctx, dstX + 68, 92, 64, 30, 8, 2, 2, (r, c) => `T${r + 1}${c + 1}`, {
    cellStyle: () => ({ fill, stroke: col, text: col, size: 10.5 })
  });

  if (isInsert) {
    drawArrow(ctx, 314, 114, 444, 114, col, 2);
    drawPacket(ctx, { x: 314, y: 114 }, { x: 380, y: 78 }, { x: 444, y: 114 }, p, col, 'TINSERT');
  } else {
    drawArrow(ctx, 314, 114, 444, 114, col, 2);
    drawPacket(ctx, { x: 314, y: 114 }, { x: 380, y: 78 }, { x: 444, y: 114 }, p, col, 'TEXTRACT');
  }
  drawStageNote(ctx, isInsert ? 'tinsert 把子块数据写回大 Tile 指定偏移（产生真实片上拷贝，区别于零拷贝 subview）' : 'textract 从大 Tile 复制出一个子窗口到目标 Tile，便于独立计算或格式转换', col);
}

function vizAvFillPad(ctx, t, op) {
  const th = T();
  const p = (t % 3.2) / 3.2;
  const filled = p > 0.4;
  avHeader(ctx, `pto.${op.id}`, '有效区 vs 无效 Padding 区填充', th.tealText);

  drawMemBox(ctx, 36, 38, 290, 150, 'Valid = 3×3 / Physical = 4×4', '尾块越界区域存在旧垃圾值', th.panelBorder, th.panel);
  drawMatrix(ctx, 68, 78, 52, 22, 6, 4, 4, (r, c) => (r < 3 && c < 3 ? `${(r * 3 + c + 1).toFixed(0)}` : '?'), {
    cellStyle: (r, c) => ({
      fill: r < 3 && c < 3 ? th.blueFill : th.roseFill,
      stroke: r < 3 && c < 3 ? th.blue : th.rose,
      text: r < 3 && c < 3 ? th.blueText : th.roseText,
      size: 10
    })
  });

  drawArrow(ctx, 336, 114, 424, 114, th.teal, 2);
  txt(ctx, op.id === 'set_validshape' ? 'update meta' : 'pad = 0 / -∞', 380, 96, th.tealText, 10, 'center', '700', true);
  if (p < 0.7) drawPacket(ctx, { x: 336, y: 114 }, { x: 380, y: 84 }, { x: 424, y: 114 }, p / 0.7, th.teal);

  drawMemBox(ctx, 434, 38, 290, 150, '填充安全值后（供 Reduce / Matmul）', '避免无效位污染 Softmax / Sum', th.teal, th.panel);
  drawMatrix(ctx, 466, 78, 52, 22, 6, 4, 4, (r, c) => (r < 3 && c < 3 ? `${(r * 3 + c + 1).toFixed(0)}` : (filled ? '0.0' : '?')), {
    cellStyle: (r, c) => ({
      fill: r < 3 && c < 3 ? th.blueFill : (filled ? th.tealFill : th.roseFill),
      stroke: r < 3 && c < 3 ? th.blue : (filled ? th.teal : th.rose),
      text: r < 3 && c < 3 ? th.blueText : (filled ? th.tealText : th.roseText),
      size: 10
    })
  });
  drawStageNote(ctx, '处理非对齐尾块（Tail Tile）时，归约或矩阵乘前先用 tfillpad 填 0 或 -∞，保证结果数学正确', th.tealText);
}

function vizAvImg2Col(ctx, t) {
  const th = T();
  const p = (t % 4.0) / 4.0;
  const win = Math.floor(p * 4) % 4;
  const wr = Math.floor(win / 2), wc = win % 2;
  avHeader(ctx, 'pto.timg2col', '卷积滑窗展开：L1 Feature Map → L0A 矩阵', th.violetText);

  drawMemBox(ctx, 32, 38, 254, 150, 'L1 输入特征图 (3×3)', '2×2 卷积核滑动窗口', th.blue, th.panel);
  drawMatrix(ctx, 84, 78, 46, 28, 6, 3, 3, (r, c) => `x${r}${c}`, {
    cellStyle: (r, c) => {
      const hit = r >= wr && r < wr + 2 && c >= wc && c < wc + 2;
      return { fill: hit ? th.violetFill : th.panel2, stroke: hit ? th.violet : th.slotBorder, text: hit ? th.violetText : th.muted, lw: hit ? 1.8 : 1, size: 10 };
    }
  });

  drawArrow(ctx, 294, 114, 374, 114, th.violet, 2);
  txt(ctx, `win #${win}`, 334, 96, th.violetText, 10, 'center', '700', true);
  drawPacket(ctx, { x: 294, y: 114 }, { x: 334, y: 80 }, { x: 374, y: 114 }, (p * 4) % 1, th.violet);

  drawMemBox(ctx, 384, 38, 344, 150, 'L0A 展开矩阵 (4 窗口 × 4 核元素)', '每行对应一个滑窗，可直接送入 tmatmul', th.violet, th.panel);
  const rows = [
    ['x00', 'x01', 'x10', 'x11'],
    ['x01', 'x02', 'x11', 'x12'],
    ['x10', 'x11', 'x20', 'x21'],
    ['x11', 'x12', 'x21', 'x22']
  ];
  drawMatrix(ctx, 422, 78, 62, 22, 6, 4, 4, (r, c) => rows[r][c], {
    cellStyle: (r) => ({
      fill: r === win ? th.violetFill : (r < win ? th.greenFill : th.slotFill),
      stroke: r === win ? th.violet : (r < win ? th.green : th.slotBorder),
      text: r === win ? th.violetText : th.ink2,
      size: 10
    })
  });
  drawStageNote(ctx, '硬件 MTE1 边搬运边做 Img2Col（load3d），把 2D 卷积直接转化为 Cube 可执行的矩阵乘法', th.violetText);
}

function vizAvPrefetch(ctx, t) {
  const th = T();
  const p = (t % 3.2) / 3.2;
  avHeader(ctx, 'pto.tprefetch', 'GM → L2 Cache 异步预取（隐藏访存延迟）', th.blueText);

  drawMemBox(ctx, 30, 44, 184, 138, 'HBM / GM', '高延迟远端显存', th.amber, th.panel);
  drawMatrix(ctx, 52, 86, 42, 26, 6, 3, 3, (r, c) => `K${r}${c}`, {
    cellStyle: () => ({ fill: th.amberFill, stroke: th.amber, text: th.amberText, size: 10 })
  });

  drawArrow(ctx, 220, 114, 306, 114, th.blue, 2, true);
  drawPacket(ctx, { x: 220, y: 114 }, { x: 263, y: 80 }, { x: 306, y: 114 }, p, th.blue, 'Prefetch');

  drawMemBox(ctx, 314, 44, 184, 138, 'Shared L2 Cache', '提前预热下一轮块', th.blue, th.panel);
  drawMatrix(ctx, 336, 86, 42, 26, 6, 3, 3, (r, c) => (p > 0.45 ? `K${r}${c}` : '·'), {
    cellStyle: () => ({ fill: p > 0.45 ? th.blueFill : th.slotFill, stroke: p > 0.45 ? th.blue : th.slotBorder, text: th.blueText, size: 10 })
  });

  drawArrow(ctx, 504, 114, 548, 114, th.green, 2);
  drawMemBox(ctx, 554, 44, 176, 138, 'AI Core MTE2', '后续 tload 命中 L2', th.green, th.panel);
  txt(ctx, 'Latency ↓', 642, 118, th.greenText, 14, 'center', '800', true);
  txt(ctx, '非阻塞提示指令', 642, 146, th.muted, 10, 'center', '600');
  drawStageNote(ctx, 'tprefetch 仅发出硬件预取提示，不改变程序语义，也不需要额外同步即可在下一轮循环降低 MTE2 延迟', th.blueText);
}

function vizAvMgatherScatter(ctx, t, isScatter) {
  const th = T();
  const p = (t % 3.6) / 3.6;
  const idx = [5, 1, 7, 2];
  const active = Math.floor(p * 4) % 4;
  const col = isScatter ? th.amber : th.blue;
  const fill = isScatter ? th.amberFill : th.blueFill;
  avHeader(ctx, isScatter ? 'pto.mscatter' : 'pto.mgather', isScatter ? '按索引表分散写回 GM' : '按索引表从 GM 稀疏收集到 UB', col);

  // Left: GM array
  drawMemBox(ctx, 26, 36, 224, 154, 'GM Sparse Table [0..7]', '离散偏移地址访问', th.amber, th.panel);
  drawMatrix(ctx, 42, 76, 44, 44, 6, 2, 4, (r, c) => {
    const k = r * 4 + c;
    return `[${k}]`;
  }, {
    cellStyle: (r, c) => {
      const k = r * 4 + c;
      const hit = k === idx[active];
      const used = idx.includes(k);
      return { fill: hit ? fill : (used ? th.panel2 : th.slotFill), stroke: hit ? col : (used ? col : th.slotBorder), text: hit ? col : th.ink2, lw: hit ? 2 : 1, size: 10 };
    }
  });

  // Middle: Index Tile
  rrect(ctx, 290, 56, 178, 114, 10, th.violetFill, th.violet, 1.5);
  txt(ctx, 'Index Tile (i32/u32)', 379, 76, th.violetText, 11, 'center', '700', true);
  idx.forEach((v, i) => {
    const x = 304 + i * 39;
    rrect(ctx, x, 96, 34, 46, 6, i === active ? th.violet : th.panel, th.violet, 1.3);
    txt(ctx, String(v), x + 17, 119, i === active ? '#ffffff' : th.violetText, 11.5, 'center', '800', true);
  });

  // Right: UB dense tile
  drawMemBox(ctx, 508, 36, 224, 154, 'UB Dense Tile [0..3]', isScatter ? '源紧凑向量' : '收集结果紧凑向量', th.blue, th.panel);
  idx.forEach((v, i) => {
    const y = 78 + i * 26;
    const hit = i === active;
    rrect(ctx, 534, y, 172, 21, 5, hit ? fill : th.panel2, hit ? col : th.slotBorder, hit ? 1.8 : 1);
    txt(ctx, `lane[${i}]  ←→  GM[${v}]`, 620, y + 10.5, hit ? col : th.ink2, 10, 'center', '700', true);
  });

  if (isScatter) {
    drawPacket(ctx, { x: 506, y: 114 }, { x: 380, y: 42 }, { x: 252, y: 114 }, (p * 4) % 1, col, `→[${idx[active]}]`);
  } else {
    drawPacket(ctx, { x: 252, y: 114 }, { x: 380, y: 42 }, { x: 506, y: 114 }, (p * 4) % 1, col, `[${idx[active]}]→`);
  }
  drawStageNote(ctx, isScatter ? 'mscatter 根据片上索引表把 UB 连续元素离散写回 GM，常用于 MoE / Embedding 梯度回写' : 'mgather 按片上索引表从 GM 不连续地址收集数据到 UB，常用于查表与稀疏注意力', col);
}

// 3. Elementwise Binary / Scalar / Unary / Compare / Select
function vizAvElemBin(ctx, t, op) {
  const th = T();
  const sym = (op.viz && op.viz.op) || '+';
  const p = (t % 3.2) / 3.2;
  const hi = Math.floor(p * 6) % 6;
  const hr = Math.floor(hi / 3), hc = hi % 3;
  avHeader(ctx, `pto.${op.id}`, `逐元素二元向量运算 (${sym}) · PIPE_V`, th.blueText);

  const A = [[2, 4, 6], [1, 3, 5]];
  const B = [[1, 2, 2], [3, 1, 2]];
  const calc = (a, b) => {
    if (sym === '+') return a + b;
    if (sym === '−' || sym === '-') return a - b;
    if (sym === '×' || sym === '*') return a * b;
    if (sym === '÷' || sym === '/') return (a / b).toFixed(1);
    if (sym === 'max') return Math.max(a, b);
    if (sym === 'min') return Math.min(a, b);
    if (sym === '&') return a & b;
    if (sym === '|') return a | b;
    if (sym === '^') return a ^ b;
    if (sym === '<<') return a << 1;
    if (sym === '>>') return a >> 1;
    return `${a}${sym}${b}`;
  };

  drawMemBox(ctx, 26, 40, 194, 146, 'src0 (UB Tile)', 'RowMajor 向量', th.blue, th.panel);
  drawMatrix(ctx, 44, 86, 48, 38, 6, 2, 3, (r, c) => A[r][c], {
    cellStyle: (r, c) => ({ fill: r === hr && c === hc ? th.blueFill : th.panel2, stroke: r === hr && c === hc ? th.blue : th.slotBorder, text: r === hr && c === hc ? th.blueText : th.ink, size: 12 })
  });

  txt(ctx, sym, 244, 114, th.violet, 18, 'center', '800', true);

  drawMemBox(ctx, 268, 40, 194, 146, 'src1 (UB Tile)', '同形同 dtype', th.violet, th.panel);
  drawMatrix(ctx, 286, 86, 48, 38, 6, 2, 3, (r, c) => B[r][c], {
    cellStyle: (r, c) => ({ fill: r === hr && c === hc ? th.violetFill : th.panel2, stroke: r === hr && c === hc ? th.violet : th.slotBorder, text: r === hr && c === hc ? th.violetText : th.ink, size: 12 })
  });

  drawArrow(ctx, 468, 114, 524, 114, th.green, 2);
  txt(ctx, '=', 496, 96, th.green, 16, 'center', '800');

  drawMemBox(ctx, 532, 40, 202, 146, 'dst (UB Tile)', '逐通道 SIMD 并行输出', th.green, th.panel);
  drawMatrix(ctx, 550, 86, 50, 38, 6, 2, 3, (r, c) => calc(A[r][c], B[r][c]), {
    cellStyle: (r, c) => ({ fill: r === hr && c === hc ? th.greenFill : th.panel2, stroke: r === hr && c === hc ? th.green : th.slotBorder, text: r === hr && c === hc ? th.greenText : th.ink, size: 11.5 })
  });
  drawStageNote(ctx, `SIMD 向量单元（256B 宽）对 src0[i] ${sym} src1[i] 并行计算并写入 dst[i]，支持原地覆盖 dst==src0`, th.greenText);
}

function vizAvElemScalar(ctx, t, op) {
  const th = T();
  const sym = (op.viz && op.viz.op) || '+ s';
  const p = (t % 3.0) / 3.0;
  const hi = Math.floor(p * 6) % 6;
  const hr = Math.floor(hi / 3), hc = hi % 3;
  avHeader(ctx, `pto.${op.id}`, `向量-标量运算 (${sym}) · PIPE_V`, th.blueText);

  const A = [[2, 4, 6], [1, 3, 5]];
  const s = 2;
  drawMemBox(ctx, 28, 40, 210, 146, 'src (UB Tile)', '2D 向量缓冲区', th.blue, th.panel);
  drawMatrix(ctx, 48, 86, 52, 38, 6, 2, 3, (r, c) => A[r][c], {
    cellStyle: (r, c) => ({ fill: r === hr && c === hc ? th.blueFill : th.panel2, stroke: r === hr && c === hc ? th.blue : th.slotBorder, text: th.ink, size: 12 })
  });

  rrect(ctx, 276, 74, 152, 78, 10, th.amberFill, th.amber, 1.6);
  txt(ctx, 'Scalar Reg', 352, 96, th.amberText, 11, 'center', '700', true);
  txt(ctx, `s = ${s}  (${sym})`, 352, 126, th.ink, 13, 'center', '800', true);

  drawArrow(ctx, 244, 114, 272, 114, th.blue, 1.8);
  drawArrow(ctx, 434, 114, 496, 114, th.green, 2);
  drawPacket(ctx, { x: 434, y: 114 }, { x: 465, y: 86 }, { x: 496, y: 114 }, (p * 3) % 1, th.amber);

  drawMemBox(ctx, 504, 40, 228, 146, 'dst (UB Tile)', '每个元素应用同一标量', th.green, th.panel);
  drawMatrix(ctx, 526, 86, 56, 38, 6, 2, 3, (r, c) => {
    const v = A[r][c];
    if (sym.includes('×') || sym.includes('*')) return v * s;
    if (sym.includes('−') || sym.includes('-')) return v - s;
    if (sym.includes('÷') || sym.includes('/')) return (v / s).toFixed(1);
    if (sym.includes('max')) return Math.max(v, s);
    if (sym.includes('min')) return Math.min(v, s);
    if (sym.includes('a·x')) return s * v + 1;
    return v + s;
  }, {
    cellStyle: (r, c) => ({ fill: r === hr && c === hc ? th.greenFill : th.panel2, stroke: r === hr && c === hc ? th.green : th.slotBorder, text: r === hr && c === hc ? th.greenText : th.ink, size: 11.5 })
  });
  drawStageNote(ctx, `标量参数 s 直接编码进向量指令立即数/标量寄存器，无需在 UB 中额外广播成整块 Tile`, th.amberText);
}

function vizAvElemUnary(ctx, t, op) {
  const th = T();
  const sym = (op.viz && op.viz.op) || 'f(x)';
  const p = (t % 3.0) / 3.0;
  const hi = Math.floor(p * 6) % 6;
  const hr = Math.floor(hi / 3), hc = hi % 3;
  avHeader(ctx, `pto.${op.id}`, `逐元素一元函数 ${sym} · PIPE_V`, th.violetText);

  const X = [[-2, 0, 1], [4, -1, 2]];
  const fn = v => {
    if (sym.includes('|x|')) return Math.abs(v);
    if (sym.includes('-x')) return -v;
    if (sym.includes('exp')) return Math.exp(v).toFixed(1);
    if (sym.includes('log') || sym.includes('ln')) return v > 0 ? Math.log(v).toFixed(1) : 'NaN';
    if (sym.includes('√') || sym.includes('sqrt')) return v >= 0 ? Math.sqrt(v).toFixed(1) : 'NaN';
    if (sym.includes('1/x') || sym.includes('recip')) return v !== 0 ? (1 / v).toFixed(2) : '∞';
    if (sym.includes('relu') || sym.includes('max(0')) return Math.max(0, v);
    if (sym.includes('~')) return `~${v}`;
    return `f(${v})`;
  };

  drawMemBox(ctx, 36, 40, 224, 146, 'src (UB Tile)', '输入向量', th.blue, th.panel);
  drawMatrix(ctx, 58, 86, 54, 38, 6, 2, 3, (r, c) => X[r][c], {
    cellStyle: (r, c) => ({ fill: r === hr && c === hc ? th.blueFill : th.panel2, stroke: r === hr && c === hc ? th.blue : th.slotBorder, text: th.ink, size: 12 })
  });

  rrect(ctx, 304, 80, 152, 66, 10, th.violetFill, th.violet, 1.6);
  txt(ctx, sym, 380, 105, th.violetText, 14, 'center', '800', true);
  txt(ctx, 'Vector ALU', 380, 128, th.muted, 10, 'center', '600', true);
  drawArrow(ctx, 266, 114, 298, 114, th.violet, 2);
  drawArrow(ctx, 462, 114, 496, 114, th.green, 2);

  drawMemBox(ctx, 502, 40, 224, 146, 'dst (UB Tile)', '逐元素映射结果', th.green, th.panel);
  drawMatrix(ctx, 524, 86, 54, 38, 6, 2, 3, (r, c) => fn(X[r][c]), {
    cellStyle: (r, c) => ({ fill: r === hr && c === hc ? th.greenFill : th.panel2, stroke: r === hr && c === hc ? th.green : th.slotBorder, text: r === hr && c === hc ? th.greenText : th.ink, size: 11 })
  });
  drawStageNote(ctx, `对 Tile 内每个有效元素独立计算 ${sym}；如为 VPTO 后端且硬件无原生单指令，则由 SoftOps 展开为多项式逼近`, th.violetText);
}

function vizAvCmpSel(ctx, t, isSel) {
  const th = T();
  const p = (t % 3.2) / 3.2;
  const hi = Math.floor(p * 4) % 4;
  const A = [5, 1, 8, 3], B = [3, 4, 8, 2];
  const mask = A.map((v, i) => v > B[i] ? 1 : 0);
  avHeader(ctx, isSel ? 'pto.tsel' : 'pto.tcmp / tcmps', isSel ? '按位掩码条件选择 (Mask ? A : B)' : '逐元素比较生成位掩码 (u8/i1 Mask)', th.amberText);

  if (!isSel) {
    drawMemBox(ctx, 26, 40, 200, 146, 'src0 vs src1', '比较条件: GT (>)', th.blue, th.panel);
    for (let i = 0; i < 4; i++) {
      const y = 78 + i * 25;
      rrect(ctx, 42, y, 168, 20, 5, i === hi ? th.blueFill : th.panel2, i === hi ? th.blue : th.slotBorder, 1.2);
      txt(ctx, `${A[i]}  >  ${B[i]}`, 126, y + 10, th.ink, 11, 'center', '700', true);
    }
    drawArrow(ctx, 234, 114, 326, 114, th.amber, 2);
    drawPacket(ctx, { x: 234, y: 114 }, { x: 280, y: 84 }, { x: 326, y: 114 }, (p * 4) % 1, th.amber, 'CMP');

    drawMemBox(ctx, 336, 40, 396, 146, 'Mask Tile (每 bit 对应 1 个元素)', '可直接传给 tsel 做无分支条件选择', th.amber, th.panel);
    mask.forEach((m, i) => {
      const x = 368 + i * 86;
      rrect(ctx, x, 86, 72, 62, 8, m ? th.greenFill : th.roseFill, m ? th.green : th.rose, i === hi ? 2.2 : 1.2);
      txt(ctx, m ? '1 (T)' : '0 (F)', x + 36, 110, m ? th.greenText : th.roseText, 13, 'center', '800', true);
      txt(ctx, `bit ${i}`, x + 36, 134, th.muted, 9.5, 'center', '600', true);
    });
    drawStageNote(ctx, '比较结果以紧凑 bitmask 存入 Mask Tile（1 byte 存 8 个布尔结果），大幅减少后续分支开销', th.amberText);
  } else {
    drawMemBox(ctx, 26, 38, 196, 150, 'Mask Bits', '1→src0, 0→src1', th.amber, th.panel);
    mask.forEach((m, i) => {
      const y = 78 + i * 25;
      rrect(ctx, 46, y, 156, 20, 5, m ? th.greenFill : th.roseFill, m ? th.green : th.rose, i === hi ? 2 : 1);
      txt(ctx, `lane ${i}: mask = ${m}`, 124, y + 10, m ? th.greenText : th.roseText, 10, 'center', '700', true);
    });
    drawMemBox(ctx, 250, 38, 210, 150, 'src0 / src1 候选值', '蓝=src0 · 紫=src1', th.blue, th.panel);
    for (let i = 0; i < 4; i++) {
      const y = 78 + i * 25;
      rrect(ctx, 264, y, 84, 20, 5, mask[i] ? th.blueFill : th.panel2, mask[i] ? th.blue : th.slotBorder, 1.2);
      txt(ctx, `A=${A[i]}`, 306, y + 10, mask[i] ? th.blueText : th.muted, 10, 'center', '700', true);
      rrect(ctx, 358, y, 84, 20, 5, !mask[i] ? th.violetFill : th.panel2, !mask[i] ? th.violet : th.slotBorder, 1.2);
      txt(ctx, `B=${B[i]}`, 400, y + 10, !mask[i] ? th.violetText : th.muted, 10, 'center', '700', true);
    }
    drawArrow(ctx, 466, 114, 514, 114, th.green, 2);
    drawMemBox(ctx, 520, 38, 212, 150, 'dst (无分支输出)', 'mask[i] ? src0[i] : src1[i]', th.green, th.panel);
    for (let i = 0; i < 4; i++) {
      const y = 78 + i * 25;
      const val = mask[i] ? A[i] : B[i];
      rrect(ctx, 544, y, 164, 20, 5, i === hi ? th.greenFill : th.panel2, i === hi ? th.green : th.slotBorder, i === hi ? 1.8 : 1);
      txt(ctx, `dst[${i}] = ${val} (${mask[i] ? 'A' : 'B'})`, 626, y + 10, th.greenText, 10.5, 'center', '700', true);
    }
    drawStageNote(ctx, 'tsel 是无分支 SIMD 选择指令，常与 tcmp 配对实现 Causal Mask、Clamp、ReLU 变体与过滤逻辑', th.greenText);
  }
}

// 4. Row/Col Reduce & Expand
function vizAvRowColReduce(ctx, t, isCol, op) {
  const th = T();
  const sym = (op.viz && op.viz.op) || 'Σ';
  const p = (t % 3.6) / 3.6;
  const active = Math.floor(p * 4) % 4;
  const vals = [[1, 3, 2, 4], [5, 1, 2, 0], [2, 2, 6, 1], [0, 4, 3, 2]];
  const agg = arr => sym === 'max' ? Math.max(...arr) : (sym === 'min' ? Math.min(...arr) : arr.reduce((a, b) => a + b, 0));
  avHeader(ctx, `pto.${op.id}`, isCol ? `按列归约 (${sym}) → 1×C 行向量` : `按行归约 (${sym}) → R×1 列向量`, th.violetText);

  drawMemBox(ctx, 32, 36, 280, 154, 'src (4×4 Tile)', isCol ? `归约第 ${active} 列` : `归约第 ${active} 行`, th.blue, th.panel);
  drawMatrix(ctx, 64, 76, 48, 22, 6, 4, 4, (r, c) => vals[r][c], {
    cellStyle: (r, c) => {
      const hit = isCol ? c === active : r === active;
      return { fill: hit ? th.violetFill : th.panel2, stroke: hit ? th.violet : th.slotBorder, text: hit ? th.violetText : th.ink2, lw: hit ? 1.8 : 1, size: 10.5 };
    }
  });

  drawArrow(ctx, 320, 114, 412, 114, th.violet, 2);
  txt(ctx, sym, 366, 94, th.violet, 15, 'center', '800', true);
  drawPacket(ctx, { x: 320, y: 114 }, { x: 366, y: 84 }, { x: 412, y: 114 }, (p * 4) % 1, th.violet);

  drawMemBox(ctx, 422, 36, 308, 154, isCol ? 'dst (1×4 Row Vector)' : 'dst (4×1 Col Vector)', '常需临时 tmp Tile 做树形折叠', th.green, th.panel);
  if (!isCol) {
    for (let r = 0; r < 4; r++) {
      const res = agg(vals[r]);
      rrect(ctx, 512, 76 + r * 28, 128, 22, 6, r === active ? th.greenFill : th.panel2, r === active ? th.green : th.slotBorder, r === active ? 1.8 : 1);
      txt(ctx, `row ${r} → ${res}`, 576, 87 + r * 28, r === active ? th.greenText : th.ink2, 10.5, 'center', '700', true);
    }
  } else {
    for (let c = 0; c < 4; c++) {
      const res = agg(vals.map(row => row[c]));
      rrect(ctx, 446 + c * 66, 98, 58, 44, 7, c === active ? th.greenFill : th.panel2, c === active ? th.green : th.slotBorder, c === active ? 1.8 : 1);
      txt(ctx, `c${c}`, 475 + c * 66, 111, th.muted, 9.5, 'center', '600', true);
      txt(ctx, String(res), 475 + c * 66, 129, c === active ? th.greenText : th.ink, 12, 'center', '800', true);
    }
  }
  drawStageNote(ctx, isCol ? '列归约把每一列压成单个标量；在 Softmax / LayerNorm 反向梯度聚合中高频使用' : '行归约把每一行压成单个标量（如 Softmax 的 rowmax / rowsum），常配合 tmp 缓冲分步规约', th.violetText);
}

function vizAvRowColExpand(ctx, t, isCol, op) {
  const th = T();
  const sym = (op.viz && op.viz.op) || 'bcast';
  const p = (t % 3.6) / 3.6;
  const active = Math.floor(p * 4) % 4;
  const vec = [10, 20, 30, 40];
  avHeader(ctx, `pto.${op.id}`, isCol ? '列广播 (1×C → R×C)' : `行广播融合 (${sym}: R×1 → R×C)`, th.tealText);

  drawMemBox(ctx, 32, 38, 198, 150, isCol ? '1×4 Row Vector' : '4×1 Col Vector', '广播源向量', th.teal, th.panel);
  if (!isCol) {
    vec.forEach((v, r) => {
      rrect(ctx, 84, 78 + r * 26, 94, 21, 5, r === active ? th.tealFill : th.panel2, r === active ? th.teal : th.slotBorder, r === active ? 1.8 : 1);
      txt(ctx, `v[${r}] = ${v}`, 131, 88.5 + r * 26, r === active ? th.tealText : th.ink, 10, 'center', '700', true);
    });
  } else {
    vec.forEach((v, c) => {
      rrect(ctx, 44 + c * 44, 102, 40, 36, 6, c === active ? th.tealFill : th.panel2, c === active ? th.teal : th.slotBorder, c === active ? 1.8 : 1);
      txt(ctx, String(v), 64 + c * 44, 120, c === active ? th.tealText : th.ink, 10.5, 'center', '700', true);
    });
  }

  drawArrow(ctx, 238, 114, 342, 114, th.teal, 2);
  txt(ctx, sym === 'bcast' ? 'broadcast' : `bcast + ${sym}`, 290, 96, th.tealText, 10, 'center', '700', true);
  drawPacket(ctx, { x: 238, y: 114 }, { x: 290, y: 82 }, { x: 342, y: 114 }, (p * 4) % 1, th.teal);

  drawMemBox(ctx, 352, 38, 378, 150, 'dst (4×4 Expanded Tile)', sym === 'bcast' ? '沿整行/整列复制' : `逐元素与广播值执行 ${sym}`, th.green, th.panel);
  drawMatrix(ctx, 404, 76, 64, 22, 6, 4, 4, (r, c) => {
    const v = isCol ? vec[c] : vec[r];
    return sym === 'bcast' ? String(v) : `x${sym}${v}`;
  }, {
    cellStyle: (r, c) => {
      const hit = isCol ? c === active : r === active;
      return { fill: hit ? th.greenFill : th.panel2, stroke: hit ? th.green : th.slotBorder, text: hit ? th.greenText : th.ink2, size: 9.5 };
    }
  });
  drawStageNote(ctx, sym === 'bcast' ? '将低维向量广播扩展为 2D Tile；若后续紧跟加/减/乘/除，优先使用融合版 trowexpandsub/div 省去中间 UB' : `融合指令直接完成“广播 + ${sym}”（例如 Softmax 的 x - rowmax、x / rowsum），省去显式广播 Tile`, th.tealText);
}

// 5. Rearrange, Sort, Sequence, Gather/Scatter, Interleave, Histogram, Print
function vizAvTranspose(ctx, t) {
  const th = T();
  const p = (t % 3.4) / 3.4;
  const hi = Math.floor(p * 6) % 6;
  const hr = Math.floor(hi / 3), hc = hi % 3;
  avHeader(ctx, 'pto.ttrans', '片上 2D 矩阵转置 (M×N → N×M)', th.violetText);

  drawMemBox(ctx, 40, 38, 224, 150, 'src (2×3 Tile)', 'Row-major 原始排布', th.blue, th.panel);
  drawMatrix(ctx, 64, 86, 52, 36, 6, 2, 3, (r, c) => `a${r}${c}`, {
    cellStyle: (r, c) => ({ fill: r === hr && c === hc ? th.blueFill : th.panel2, stroke: r === hr && c === hc ? th.blue : th.slotBorder, text: r === hr && c === hc ? th.blueText : th.ink, size: 11 })
  });

  drawArrow(ctx, 274, 114, 434, 114, th.violet, 2);
  txt(ctx, 'dst[c, r] = src[r, c]', 354, 94, th.violetText, 11, 'center', '700', true);
  drawPacket(ctx, { x: 274, y: 114 }, { x: 354, y: 72 }, { x: 434, y: 114 }, (p * 3) % 1, th.violet, `a${hr}${hc}`);

  drawMemBox(ctx, 444, 38, 274, 150, 'dst (3×2 Tile)', '行列互换（需 tmp 辅助块）', th.violet, th.panel);
  drawMatrix(ctx, 518, 76, 58, 28, 6, 3, 2, (r, c) => `a${c}${r}`, {
    cellStyle: (r, c) => ({ fill: r === hc && c === hr ? th.violetFill : th.panel2, stroke: r === hc && c === hr ? th.violet : th.slotBorder, text: r === hc && c === hr ? th.violetText : th.ink, size: 11 })
  });
  drawStageNote(ctx, 'ttrans 在 UB 内以 16×16 硬件子块为单位完成转置，常用于 Attention Q·K^T 或列归约前的数据整理', th.violetText);
}

function vizAvReshapeConcat(ctx, t, isConcat) {
  const th = T();
  const p = (t % 3.2) / 3.2;
  avHeader(ctx, isConcat ? 'pto.tconcat' : 'pto.treshape', isConcat ? '将两个同高/同宽 Tile 拼接为一个大 Tile' : '保持线性存储顺序，改变逻辑行列形状', th.blueText);

  if (isConcat) {
    drawMemBox(ctx, 28, 38, 174, 150, 'src0 (2×2)', '左侧/上半部分', th.blue, th.panel);
    drawMatrix(ctx, 52, 86, 56, 36, 8, 2, 2, (r, c) => `A${r}${c}`, { cellStyle: () => ({ fill: th.blueFill, stroke: th.blue, text: th.blueText, size: 11 }) });
    drawMemBox(ctx, 222, 38, 174, 150, 'src1 (2×2)', '右侧/下半部分', th.violet, th.panel);
    drawMatrix(ctx, 246, 86, 56, 36, 8, 2, 2, (r, c) => `B${r}${c}`, { cellStyle: () => ({ fill: th.violetFill, stroke: th.violet, text: th.violetText, size: 11 }) });
    drawArrow(ctx, 404, 114, 446, 114, th.green, 2);
    drawMemBox(ctx, 454, 38, 276, 150, 'dst (2×4 Concatenated)', '沿指定维度拼合', th.green, th.panel);
    drawMatrix(ctx, 474, 86, 54, 36, 6, 2, 4, (r, c) => (c < 2 ? `A${r}${c}` : `B${r}${c - 2}`), {
      cellStyle: (r, c) => ({ fill: c < 2 ? th.blueFill : th.violetFill, stroke: c < 2 ? th.blue : th.violet, text: c < 2 ? th.blueText : th.violetText, size: 10.5 })
    });
    drawStageNote(ctx, 'tconcat 按 concatDim 拼接两个片上 Tile；A3/A5 上需保证拼接维度满足 32B 对齐要求', th.greenText);
  } else {
    drawMemBox(ctx, 34, 38, 260, 150, 'src (2×4 = 8 elems)', '线性顺序: 0,1,2,3,4,5,6,7', th.blue, th.panel);
    drawMatrix(ctx, 54, 86, 48, 36, 6, 2, 4, (r, c) => r * 4 + c, {
      cellStyle: (r, c) => ({ fill: (r * 4 + c) === Math.floor(p * 8) ? th.blueFill : th.panel2, stroke: (r * 4 + c) === Math.floor(p * 8) ? th.blue : th.slotBorder, text: th.ink, size: 11 })
    });
    drawArrow(ctx, 304, 114, 424, 114, th.teal, 2);
    txt(ctx, 'same bytes', 364, 96, th.tealText, 10, 'center', '700', true);
    drawMemBox(ctx, 434, 38, 290, 150, 'dst (4×2 = 8 elems)', '重解释行列维度', th.teal, th.panel);
    drawMatrix(ctx, 514, 74, 58, 22, 6, 4, 2, (r, c) => r * 2 + c, {
      cellStyle: (r, c) => ({ fill: (r * 2 + c) === Math.floor(p * 8) ? th.tealFill : th.panel2, stroke: (r * 2 + c) === Math.floor(p * 8) ? th.teal : th.slotBorder, text: th.ink, size: 11 })
    });
    drawStageNote(ctx, 'treshape 要求前后总元素数相等；在不改变底层字节布局时仅重塑逻辑视图', th.tealText);
  }
}

function vizAvOnChipGatherScatter(ctx, t, isScatter, op) {
  const th = T();
  const p = (t % 3.6) / 3.6;
  const idx = [3, 0, 5, 2];
  const hi = Math.floor(p * 4) % 4;
  const col = isScatter ? th.amber : th.teal;
  const fill = isScatter ? th.amberFill : th.tealFill;
  avHeader(ctx, `pto.${op.id}`, isScatter ? 'UB 片上按索引散射写入' : 'UB 片上按索引查表收集', col);

  drawMemBox(ctx, 28, 38, 250, 150, isScatter ? 'dst UB Table [0..5]' : 'src UB Table [0..5]', '片上低延迟索引表', th.blue, th.panel);
  drawMatrix(ctx, 52, 82, 58, 38, 8, 2, 3, (r, c) => `v${r * 3 + c}`, {
    cellStyle: (r, c) => {
      const k = r * 3 + c;
      const hit = k === idx[hi];
      return { fill: hit ? fill : th.panel2, stroke: hit ? col : th.slotBorder, text: hit ? col : th.ink2, lw: hit ? 2 : 1, size: 11 };
    }
  });

  rrect(ctx, 308, 62, 144, 102, 10, th.violetFill, th.violet, 1.4);
  txt(ctx, 'indices', 380, 82, th.violetText, 11, 'center', '700', true);
  txt(ctx, `[${idx.join(', ')}]`, 380, 114, th.ink, 12, 'center', '700', true);
  txt(ctx, `step ${hi}: idx=${idx[hi]}`, 380, 140, th.violetText, 10, 'center', '600', true);

  drawMemBox(ctx, 482, 38, 248, 150, isScatter ? 'src Dense [0..3]' : 'dst Collected [0..3]', '连续寄存器/Tile 槽位', col, th.panel);
  idx.forEach((v, i) => {
    const y = 78 + i * 25;
    rrect(ctx, 510, y, 192, 20, 5, i === hi ? fill : th.panel2, i === hi ? col : th.slotBorder, i === hi ? 1.8 : 1);
    txt(ctx, `slot[${i}] ←→ v${v}`, 606, y + 10, i === hi ? col : th.ink2, 10.5, 'center', '700', true);
  });
  drawPacket(ctx, { x: isScatter ? 480 : 280, y: 114 }, { x: 380, y: 42 }, { x: isScatter ? 280 : 480, y: 114 }, (p * 4) % 1, col);
  drawStageNote(ctx, isScatter ? 'tscatter 在 UB 内按索引表将元素写入目标位置，无需回写 GM' : 'tgather / tgatherb 在 UB 内按字节偏移或元素索引高速查表（A5 支持 vgather2 物理向量指令）', col);
}

function vizAvSort(ctx, t, isMrg) {
  const th = T();
  const p = (t % 3.8) / 3.8;
  const done = p > 0.5;
  avHeader(ctx, isMrg ? 'pto.tmrgsort' : 'pto.tsort32', isMrg ? '多路有序列表归并排序 (Top-K 合并)' : '硬件 32 元素段内降序排序 + 保留原索引', th.violetText);

  if (!isMrg) {
    const raw = [[3.2, 0], [8.5, 1], [1.4, 2], [6.1, 3]];
    const sorted = [[8.5, 1], [6.1, 3], [3.2, 0], [1.4, 2]];
    drawMemBox(ctx, 32, 38, 286, 150, 'src Score + Index (32-elem Block)', '输入无序键值对', th.blue, th.panel);
    raw.forEach((pair, i) => {
      rrect(ctx, 52, 76 + i * 26, 246, 21, 5, th.blueFill, th.blue, 1.2);
      txt(ctx, `score=${pair[0].toFixed(1)}   orig_idx=${pair[1]}`, 175, 86.5 + i * 26, th.blueText, 10.5, 'center', '700', true);
    });
    drawArrow(ctx, 326, 114, 424, 114, th.violet, 2);
    txt(ctx, 'Sort32', 375, 96, th.violetText, 11, 'center', '700', true);
    drawPacket(ctx, { x: 326, y: 114 }, { x: 375, y: 80 }, { x: 424, y: 114 }, p, th.violet);
    drawMemBox(ctx, 434, 38, 294, 150, 'dst (Score, Index) 交错对', '每 32 个元素独立按 Score 降序排列', th.violet, th.panel);
    (done ? sorted : raw).forEach((pair, i) => {
      rrect(ctx, 454, 76 + i * 26, 254, 21, 5, done ? th.violetFill : th.panel2, done ? th.violet : th.slotBorder, 1.3);
      txt(ctx, `#${i + 1}: score=${pair[0].toFixed(1)}  idx=${pair[1]}`, 581, 86.5 + i * 26, done ? th.violetText : th.muted, 10.5, 'center', '700', true);
    });
    drawStageNote(ctx, 'tsort32 硬件单指令完成 32 元素段排序并保留原始下标，通常作为 Top-K 算子的第一阶段', th.violetText);
  } else {
    const L1 = [9.2, 6.4, 2.1], L2 = [8.7, 5.0, 3.3], out = [9.2, 8.7, 6.4, 5.0, 3.3, 2.1];
    drawMemBox(ctx, 28, 38, 260, 150, '多路已排序段 (Up to 4-way)', '来自 tsort32 的有序序列', th.blue, th.panel);
    rrect(ctx, 46, 82, 224, 38, 7, th.blueFill, th.blue, 1.3);
    txt(ctx, `Way 0: [${L1.join(', ')}]`, 158, 101, th.blueText, 10.5, 'center', '700', true);
    rrect(ctx, 46, 130, 224, 38, 7, th.tealFill, th.teal, 1.3);
    txt(ctx, `Way 1: [${L2.join(', ')}]`, 158, 149, th.tealText, 10.5, 'center', '700', true);
    drawArrow(ctx, 296, 114, 384, 114, th.violet, 2);
    txt(ctx, '4-way Merge', 340, 96, th.violetText, 10, 'center', '700', true);
    drawMemBox(ctx, 394, 38, 336, 150, '全局有序合并序列', '支持 Top-K 采样与 Beam Search', th.green, th.panel);
    const showN = Math.min(6, Math.floor(p * 7) + 1);
    out.forEach((v, i) => {
      const x = 410 + i * 51;
      const on = i < showN;
      rrect(ctx, x, 96, 45, 48, 7, on ? th.greenFill : th.slotFill, on ? th.green : th.slotBorder, on ? 1.6 : 1);
      txt(ctx, on ? v.toFixed(1) : '·', x + 22.5, 120, on ? th.greenText : th.muted, 11, 'center', '800', true);
    });
    drawStageNote(ctx, 'tmrgsort 硬件多路归并已排序的 32 元素块（最多 4 路并行），组合成全局有序的 Top-K 序列', th.greenText);
  }
}

function vizAvInterleave(ctx, t, isDeintlv, op) {
  const th = T();
  const p = (t % 3.2) / 3.2;
  const col = isDeintlv ? th.amber : th.teal;
  const fill = isDeintlv ? th.amberFill : th.tealFill;
  avHeader(ctx, `pto.${op.id}`, isDeintlv ? '解交织：按偶/奇或通道拆分 (Deinterleave)' : '交织 / 打包：按槽位穿插合并 (Interleave / Pack)', col);

  const pairs = ['a0', 'b0', 'a1', 'b1', 'a2', 'b2', 'a3', 'b3'];
  if (!isDeintlv) {
    drawMemBox(ctx, 26, 38, 254, 150, 'src0 & src1 (两路连续序列)', 'A = [a0..a3], B = [b0..b3]', th.blue, th.panel);
    for (let i = 0; i < 4; i++) {
      rrect(ctx, 46 + i * 54, 82, 48, 32, 6, th.blueFill, th.blue, 1.3);
      txt(ctx, `a${i}`, 70 + i * 54, 98, th.blueText, 11, 'center', '700', true);
      rrect(ctx, 46 + i * 54, 128, 48, 32, 6, th.violetFill, th.violet, 1.3);
      txt(ctx, `b${i}`, 70 + i * 54, 144, th.violetText, 11, 'center', '700', true);
    }
    drawArrow(ctx, 288, 114, 344, 114, col, 2);
    drawPacket(ctx, { x: 288, y: 114 }, { x: 316, y: 84 }, { x: 344, y: 114 }, p, col);
    drawMemBox(ctx, 352, 38, 380, 150, 'dst (穿插交织结果)', '常用于复数/RoPE/双路打包', col, th.panel);
    pairs.forEach((s, i) => {
      const isA = s[0] === 'a';
      rrect(ctx, 368 + i * 44, 98, 39, 44, 6, isA ? th.blueFill : th.violetFill, isA ? th.blue : th.violet, 1.3);
      txt(ctx, s, 387.5 + i * 44, 120, isA ? th.blueText : th.violetText, 10.5, 'center', '700', true);
    });
    drawStageNote(ctx, '交织/打包把两路同位元素相邻放置；在 VPTO 后端里 vpack 用于把两个 lane_stride=2 寄存器压成紧密连续布局', col);
  } else {
    drawMemBox(ctx, 26, 38, 352, 150, 'src (交织输入序列)', '偶数位=a，奇数位=b', th.panelBorder, th.panel);
    pairs.forEach((s, i) => {
      const isA = s[0] === 'a';
      rrect(ctx, 42 + i * 40, 98, 35, 44, 6, isA ? th.blueFill : th.amberFill, isA ? th.blue : th.amber, 1.3);
      txt(ctx, s, 59.5 + i * 40, 120, isA ? th.blueText : th.amberText, 10, 'center', '700', true);
    });
    drawArrow(ctx, 386, 114, 442, 114, col, 2);
    drawPacket(ctx, { x: 386, y: 114 }, { x: 414, y: 84 }, { x: 442, y: 114 }, p, col);
    drawMemBox(ctx, 450, 38, 282, 150, 'dst0 / dst1 (按奇偶抽出)', 'RoPE 实部/虚部拆分、VMI 解交织', col, th.panel);
    for (let i = 0; i < 4; i++) {
      rrect(ctx, 474 + i * 58, 82, 50, 32, 6, th.blueFill, th.blue, 1.3);
      txt(ctx, `a${i}`, 499 + i * 58, 98, th.blueText, 11, 'center', '700', true);
      rrect(ctx, 474 + i * 58, 128, 50, 32, 6, th.amberFill, th.amber, 1.3);
      txt(ctx, `b${i}`, 499 + i * 58, 144, th.amberText, 11, 'center', '700', true);
    }
    drawStageNote(ctx, '解交织按 stride 抽取偶/奇通道到独立连续寄存器，是 RoPE 旋转位置编码与 VMI 布局变换的核心原语', col);
  }
}

function vizAvSeqTriHistPrint(ctx, t, kind, op) {
  const th = T();
  const p = (t % 3.2) / 3.2;
  if (kind === 'tci' || kind === 'ttri') {
    const isTri = kind === 'ttri';
    avHeader(ctx, `pto.${op.id}`, isTri ? '上/下三角掩码生成（Causal Mask）' : '等差索引序列生成 (start + i·step)', th.blueText);
    drawMemBox(ctx, 32, 38, 228, 150, isTri ? '参数: diag = 0, upper' : '参数: S = 0, step = 1', '片上直接生成，无需从 GM 读表', th.blue, th.panel);
    txt(ctx, isTri ? 'r ≤ c → 1.0' : 'val[r,c] = S + (r·N+c)', 146, 112, th.ink, 11, 'center', '700', true);
    txt(ctx, isTri ? 'r > c → 0 / -∞' : '支持 S 升/降序与 2D 网格', 146, 138, th.muted, 10, 'center', '600');
    drawArrow(ctx, 268, 114, 336, 114, th.blue, 2);
    drawMemBox(ctx, 344, 38, 386, 150, 'dst (4×4 Generated Tile)', isTri ? '三角掩码矩阵' : '连续整数索引表', th.green, th.panel);
    const reveal = Math.floor(p * 16) + 1;
    drawMatrix(ctx, 412, 76, 56, 22, 6, 4, 4, (r, c) => {
      if (isTri) return r >= c ? '1' : '-∞';
      return String(r * 4 + c);
    }, {
      cellStyle: (r, c) => {
        const on = (r * 4 + c) < reveal;
        if (isTri) {
          const keep = r >= c;
          return { fill: !on ? th.slotFill : (keep ? th.greenFill : th.roseFill), stroke: !on ? th.slotBorder : (keep ? th.green : th.rose), text: keep ? th.greenText : th.roseText, size: 10.5 };
        }
        return { fill: on ? th.blueFill : th.slotFill, stroke: on ? th.blue : th.slotBorder, text: on ? th.blueText : th.muted, size: 10.5 };
      }
    });
    drawStageNote(ctx, isTri ? 'ttri / tril / triu 在片上直接生成因果注意力下三角掩码，避免把大掩码矩阵从 GM 搬进 UB' : 'tci 在片上向量单元直接生成索引序列，常用于 tsort32 原始下标初始化或查表偏移构造', th.blueText);
  } else if (kind === 'thistogram') {
    const samples = [1, 3, 1, 2, 0, 1, 3, 2];
    const k = Math.min(samples.length, Math.floor(p * 9));
    const bins = [0, 0, 0, 0];
    for (let i = 0; i < k; i++) bins[samples[i]]++;
    avHeader(ctx, 'pto.thistogram', '片上直方图分桶计数 (A5 硬件指令)', th.violetText);
    drawMemBox(ctx, 28, 38, 270, 150, 'src 类别/分桶 ID 序列', '逐元素累加到对应 bin', th.blue, th.panel);
    samples.forEach((v, i) => {
      const r = Math.floor(i / 4), c = i % 4;
      rrect(ctx, 48 + c * 58, 84 + r * 44, 50, 34, 6, i < k ? th.blueFill : th.panel2, i === k - 1 ? th.violet : (i < k ? th.blue : th.slotBorder), i === k - 1 ? 2 : 1.2);
      txt(ctx, `b${v}`, 73 + c * 58, 101 + r * 44, i < k ? th.blueText : th.muted, 11, 'center', '700', true);
    });
    drawArrow(ctx, 306, 114, 360, 114, th.violet, 2);
    drawMemBox(ctx, 368, 38, 362, 150, 'dst Histogram Bins [0..3]', '实时计数柱状图', th.violet, th.panel);
    bins.forEach((cnt, b) => {
      const x = 406 + b * 78;
      const bh = cnt * 24;
      rrect(ctx, x, 154 - bh, 52, Math.max(4, bh), 5, th.violetFill, th.violet, 1.5);
      txt(ctx, String(cnt), x + 26, 144 - bh, th.violetText, 11.5, 'center', '800', true);
      txt(ctx, `bin ${b}`, x + 26, 170, th.muted, 10, 'center', '600', true);
    });
    drawStageNote(ctx, 'thistogram 在片上统计离散索引出现频次，常用于 MoE Expert Token 计数、量化统计与直方图算子', th.violetText);
  } else {
    // tprint
    avHeader(ctx, 'pto.tprint', '核内调试打印（仅开发调试使用）', th.amberText);
    drawMemBox(ctx, 36, 44, 240, 138, 'UB Tile 数据快照', 'Kernel 运行期触发打印', th.blue, th.panel);
    drawMatrix(ctx, 64, 88, 56, 36, 8, 2, 3, (r, c) => (r * 3 + c + 0.5).toFixed(1), {
      cellStyle: () => ({ fill: th.blueFill, stroke: th.blue, text: th.blueText, size: 10.5 })
    });
    drawArrow(ctx, 284, 114, 362, 114, th.amber, 2);
    drawPacket(ctx, { x: 284, y: 114 }, { x: 323, y: 84 }, { x: 362, y: 114 }, p, th.amber, 'Dump');
    rrect(ctx, 370, 44, 354, 138, 10, '#131720', th.amber, 1.5);
    txt(ctx, 'Host Console / Device Print Buffer', 547, 66, '#fbbf24', 11, 'center', '700', true);
    txt(ctx, '[Block 0] Tile(2x3, f32):', 392, 98, '#94a3b8', 10.5, 'left', '600', true);
    txt(ctx, '  row 0: [ 0.5,  1.5,  2.5 ]', 392, 122, '#7ee787', 11, 'left', '600', true);
    txt(ctx, '  row 1: [ 3.5,  4.5,  5.5 ]', 392, 144, '#7ee787', 11, 'left', '600', true);
    drawStageNote(ctx, 'VPTO 后端通过 --vpto-bridge-policy 默认开启 print 桥接，使 tprint 在原生 LLVM 路径下也能正常工作', th.amberText);
  }
}

// 6. Type Conversion & Quantization (tcvt, tquant, tquant.mx)
function vizAvCvtQuant(ctx, t, kind, op) {
  const th = T();
  const p = (t % 3.4) / 3.4;
  if (kind === 'tquant_mx') {
    avHeader(ctx, 'pto.tquant.mx', 'A5 OCP Microscaling (MXFP8 / MXFP4) 块量化', th.violetText);
    drawMemBox(ctx, 24, 38, 224, 150, 'FP32/BF16 输入块 (32 元素)', '每 32 个连续元素为 1 个缩放组', th.blue, th.panel);
    const xs = ['12.4', '-8.1', '3.7', '0.9'];
    xs.forEach((v, i) => {
      rrect(ctx, 42, 82 + i * 24, 188, 19, 4, th.blueFill, th.blue, 1.1);
      txt(ctx, `x[${i * 8}..${i * 8 + 7}]  max≈${v}`, 136, 91.5 + i * 24, th.blueText, 9.5, 'center', '700', true);
    });
    drawArrow(ctx, 254, 114, 326, 114, th.violet, 2);
    txt(ctx, 'OCP MX', 290, 96, th.violetText, 10, 'center', '700', true);
    drawPacket(ctx, { x: 254, y: 114 }, { x: 290, y: 80 }, { x: 326, y: 114 }, p, th.violet);

    drawMemBox(ctx, 334, 38, 196, 150, 'FP8/FP4 量化数据', '每元素 8bit / 4bit', th.green, th.panel);
    drawMatrix(ctx, 352, 84, 36, 36, 5, 2, 4, (r, c) => `q${r * 4 + c}`, {
      cellStyle: () => ({ fill: th.greenFill, stroke: th.green, text: th.greenText, size: 10 })
    });

    drawMemBox(ctx, 548, 38, 188, 150, '共享指数 (E8M0)', '每 32 元素 1 字节 2^(E-127)', th.amber, th.panel);
    rrect(ctx, 574, 88, 136, 36, 7, th.amberFill, th.amber, 1.6);
    txt(ctx, 'E8M0 = 130 (2³)', 642, 106, th.amberText, 11, 'center', '800', true);
    txt(ctx, '直接喂给 tmatmul.mx', 642, 146, th.muted, 10, 'center', '600');
    drawStageNote(ctx, 'tquant.mx 一次输出低比特数据 Tile + 共享 E8M0 块指数 Tile，与 A5 Cube 的 tmatmul.mx 无缝衔接', th.violetText);
  } else {
    const isQuant = kind === 'tquant';
    avHeader(ctx, `pto.${op.id}`, isQuant ? '缩放量化 / 反量化 (FP ↔ INT8/FP8)' : '数据类型转换 + 舍入模式 (RN/RZ/RA/R)', th.tealText);
    drawMemBox(ctx, 32, 40, 232, 146, isQuant ? 'src (FP16/FP32)' : 'src (e.g. f32 · 4B/elem)', '源位宽', th.blue, th.panel);
    const vals = ['1.49', '-2.73', '0.51', '3.88'];
    vals.forEach((v, i) => {
      rrect(ctx, 54, 80 + i * 24, 188, 19, 5, th.blueFill, th.blue, 1.2);
      txt(ctx, v, 148, 89.5 + i * 24, th.blueText, 10.5, 'center', '700', true);
    });
    rrect(ctx, 294, 78, 168, 70, 10, th.tealFill, th.teal, 1.6);
    txt(ctx, isQuant ? 'round(x · scale + zp)' : 'RoundMode = RN/SAT', 378, 104, th.tealText, 10.5, 'center', '700', true);
    txt(ctx, isQuant ? 'Clamp to [-128, 127]' : '注意位宽变化导致步长改变', 378, 128, th.muted, 9.5, 'center', '600');
    drawArrow(ctx, 270, 114, 290, 114, th.teal, 2);
    drawArrow(ctx, 466, 114, 492, 114, th.green, 2);
    drawMemBox(ctx, 498, 40, 232, 146, isQuant ? 'dst (INT8 / FP8)' : 'dst (e.g. bf16/f16 · 2B)', '目标位宽', th.green, th.panel);
    const out = isQuant ? ['19', '-35', '7', '50'] : ['1.50', '-2.73', '0.51', '3.88'];
    out.forEach((v, i) => {
      rrect(ctx, 520, 80 + i * 24, 188, 19, 5, th.greenFill, th.green, 1.2);
      txt(ctx, v, 614, 89.5 + i * 24, th.greenText, 10.5, 'center', '700', true);
    });
    drawStageNote(ctx, isQuant ? 'tquant / tdequant 在 Vector 单元完成逐元素缩放、偏移、舍入与饱和截断' : 'tcvt 支持浮点/整数互相转换与多种硬件舍入模式；VPTO 路径中 f32→bf16 会自然产出 lane_stride=2', th.tealText);
  }
}

// 7. Cube Matmul & GEMV
function vizAvCube(ctx, t, isGemv, op) {
  const th = T();
  const mode = (op.viz && op.viz.mode) || 'init';
  const p = (t % 3.8) / 3.8;
  const kStep = Math.floor(p * 3);
  avHeader(ctx, `pto.${op.id}`, isGemv ? '矩阵-向量乘 (GEMV) · PIPE_M' : `Cube 硬件矩阵乘 (${mode}) · PIPE_M`, th.violetText);

  // L0A
  drawMemBox(ctx, 24, 38, 166, 150, isGemv ? 'L0A Vector (1×K)' : 'L0A Left (M×K)', 'RowMajor / ZZ', th.blue, th.panel);
  drawMatrix(ctx, 42, 84, 40, isGemv ? 38 : 26, 5, isGemv ? 1 : 3, 3, (r, c) => `A${r}${c}`, {
    cellStyle: (r, c) => ({ fill: c === kStep ? th.blueFill : th.panel2, stroke: c === kStep ? th.blue : th.slotBorder, text: c === kStep ? th.blueText : th.muted, size: 9.5 })
  });

  txt(ctx, '×', 204, 114, th.violet, 18, 'center', '800');

  // L0B
  drawMemBox(ctx, 218, 38, 166, 150, 'L0B Right (K×N)', 'ColMajor / ZN', th.teal, th.panel);
  drawMatrix(ctx, 236, 84, 40, 26, 5, 3, 3, (r, c) => `B${r}${c}`, {
    cellStyle: (r) => ({ fill: r === kStep ? th.tealFill : th.panel2, stroke: r === kStep ? th.teal : th.slotBorder, text: r === kStep ? th.tealText : th.muted, size: 9.5 })
  });

  // Cube engine
  drawArrow(ctx, 390, 114, 426, 114, th.violet, 2);
  rrect(ctx, 432, 66, 108, 96, 10, th.violetFill, th.violet, 1.8);
  txt(ctx, 'Cube Array', 486, 94, th.violetText, 11.5, 'center', '800');
  txt(ctx, mode === 'acc' ? 'C += A·B' : (mode === 'bias' ? 'C = A·B+b' : (mode === 'mx' ? 'A·Sa × B·Sb' : 'C = A·B')), 486, 118, th.ink, 10.5, 'center', '700', true);
  txt(ctx, `K-slice ${kStep + 1}/3`, 486, 140, th.muted, 9.5, 'center', '600', true);
  drawArrow(ctx, 544, 114, 574, 114, th.green, 2);

  // L0C
  drawMemBox(ctx, 580, 38, 154, 150, 'L0C Acc (M×N)', 'FP32 / S32 累加器', th.green, th.panel);
  drawMatrix(ctx, 598, 84, 36, isGemv ? 38 : 26, 5, isGemv ? 1 : 3, 3, (r, c) => `C${r}${c}`, {
    cellStyle: () => ({ fill: th.greenFill, stroke: th.green, text: th.greenText, size: 9.5 })
  });
  drawStageNote(ctx, mode === 'mx' ? 'A5 MX 矩阵乘在硬件乘法器内直接乘入 E8M0 块指数，免去先反量化到 FP16 的 UB 带宽消耗' : 'K 维循环首步用 tmatmul (清零累加器)，后续 K 块用 tmatmul.acc 在 L0C 原地累加，最后经 FixPipe 写回', th.violetText);
}

// 8. Sections, Sync, Barrier, BufID, SyncAll, TPipe
function vizAvSections(ctx, t, isSimt, op) {
  const th = T();
  const p = (t % 3.6) / 3.6;
  avHeader(ctx, `pto.${op.id}`, isSimt ? 'A5 标量/线程级 SIMT 执行域' : 'CV Mix 异构核域划分 (AIC Cube vs AIV Vector)', th.violetText);

  if (!isSimt) {
    const activeCube = p < 0.5;
    rrect(ctx, 32, 42, 322, 146, 11, activeCube ? th.violetFill : th.panel, th.violet, activeCube ? 2 : 1.3);
    txt(ctx, 'pto.section.cube  (AIC)', 193, 66, th.violetText, 12.5, 'center', '800', true);
    txt(ctx, 'L1 · L0A · L0B · L0C · FixPipe', 193, 92, th.ink2, 10.5, 'center', '600', true);
    txt(ctx, '负责大矩阵乘、卷积与量化前传', 193, 120, th.muted, 10.5, 'center', '600');
    rrect(ctx, 94, 142, 198, 28, 7, th.panel, th.violet, 1.2);
    txt(ctx, '1 AIC : 2 AIV 物理配比', 193, 156, th.violetText, 10, 'center', '700', true);

    rrect(ctx, 406, 42, 322, 146, 11, !activeCube ? th.blueFill : th.panel, th.blue, !activeCube ? 2 : 1.3);
    txt(ctx, 'pto.section.vector  (AIV × 2)', 567, 66, th.blueText, 12.5, 'center', '800', true);
    txt(ctx, 'UB (256KB) · 256B VReg · SIMD ALU', 567, 92, th.ink2, 10.5, 'center', '600', true);
    txt(ctx, '负责 Softmax、LayerNorm、激活、量化', 567, 120, th.muted, 10.5, 'center', '600');
    rrect(ctx, 468, 142, 198, 28, 7, th.panel, th.blue, 1.2);
    txt(ctx, '核间通过 TPipe / Flag 接力', 567, 156, th.blueText, 10, 'center', '700', true);

    drawArrow(ctx, 358, 102, 402, 102, th.green, 2);
    drawArrow(ctx, 402, 130, 358, 130, th.amber, 2);
    drawStageNote(ctx, '在同一个 Mix Kernel 函数内，用 section.cube 和 section.vector 隔离 AIC 与 AIV 各自执行的代码段', th.violetText);
  } else {
    drawMemBox(ctx, 32, 40, 206, 148, 'AIV Vector 域', '大块规整 256B 向量算子', th.blue, th.panel);
    txt(ctx, 'Vector Loop', 135, 116, th.blueText, 12, 'center', '700', true);
    drawArrow(ctx, 244, 114, 304, 114, th.teal, 2);
    txt(ctx, 'launch', 274, 96, th.tealText, 10, 'center', '700', true);
    drawMemBox(ctx, 312, 40, 416, 148, 'A5 SIMT 线程域 (Warp / Thread Grid)', '适合不规则分支、精细归约、线程级 Shuffle', th.teal, th.panel);
    for (let i = 0; i < 8; i++) {
      const r = Math.floor(i / 4), c = i % 4;
      const x = 342 + c * 92, y = 84 + r * 44;
      const on = (i === Math.floor(p * 8));
      rrect(ctx, x, y, 80, 34, 6, on ? th.tealFill : th.panel2, on ? th.teal : th.slotBorder, on ? 1.8 : 1.1);
      txt(ctx, `T${i} (tid=${i})`, x + 40, y + 17, on ? th.tealText : th.ink2, 10, 'center', '700', true);
    }
    drawStageNote(ctx, 'A5 新增 SIMT 执行域（section.simt / vpto.simt_launch），允许在同一算子中对不规则逻辑切入线程级编程', th.tealText);
  }
}

function vizAvSyncFlag(ctx, t) {
  const th = T();
  const p = (t % 3.6) / 3.6;
  const fired = p > 0.45;
  avHeader(ctx, 'pto.set_flag / pto.wait_flag', '跨硬件流水线异步事件同步（RAW / WAR）', th.amberText);

  // Two swimlanes
  rrect(ctx, 28, 44, 704, 62, 9, th.panel, th.blue, 1.3);
  txt(ctx, 'PIPE_MTE2', 82, 75, th.blueText, 11, 'center', '800', true);
  rrect(ctx, 144, 56, 190, 38, 7, th.blueFill, th.blue, 1.6);
  txt(ctx, 'TLOAD(t0, gm)', 239, 75, th.blueText, 11, 'center', '700', true);
  rrect(ctx, 344, 56, 118, 38, 7, th.amberFill, th.amber, 1.6);
  txt(ctx, 'set_flag(E0)', 403, 75, th.amberText, 10.5, 'center', '700', true);

  rrect(ctx, 28, 122, 704, 62, 9, th.panel, th.green, 1.3);
  txt(ctx, 'PIPE_V', 82, 153, th.greenText, 11, 'center', '800', true);
  rrect(ctx, 344, 134, 124, 38, 7, fired ? th.amberFill : th.roseFill, fired ? th.amber : th.rose, 1.6);
  txt(ctx, fired ? 'wait_flag ✓' : 'wait_flag ⏳', 406, 153, fired ? th.amberText : th.roseText, 10.5, 'center', '700', true);
  rrect(ctx, 480, 134, 226, 38, 7, fired ? th.greenFill : th.slotFill, fired ? th.green : th.slotBorder, fired ? 1.8 : 1);
  txt(ctx, 'TADD(td, t0, t1)', 593, 153, fired ? th.greenText : th.muted, 11, 'center', '700', true);

  drawArrow(ctx, 403, 96, 403, 132, th.amber, 2);
  if (p >= 0.25 && p <= 0.65) drawPacket(ctx, { x: 403, y: 94 }, { x: 422, y: 114 }, { x: 403, y: 134 }, (p - 0.25) / 0.4, th.amber, 'EV0');
  drawStageNote(ctx, 'Ascend 各物理流水线并行发射：InsertSync Pass 自动分析依赖并配对插入 set_flag/wait_flag（共 8 个硬件 EventID）', th.amberText);
}

function vizAvBarrier(ctx, t, op) {
  const th = T();
  const p = (t % 3.2) / 3.2;
  const pass = p > 0.5;
  avHeader(ctx, `pto.${op.id}`, '同流水线顺序栅栏 (PIPE_V / PIPE_ALL)', th.roseText);

  rrect(ctx, 36, 58, 688, 108, 11, th.panel, th.panelBorder, 1.4);
  txt(ctx, 'PIPE_V 指令流', 102, 112, th.blueText, 11.5, 'center', '800', true);

  rrect(ctx, 174, 80, 174, 64, 8, th.blueFill, th.blue, 1.5);
  txt(ctx, 'Op 1: TADD(t1, t0)', 261, 104, th.blueText, 11, 'center', '700', true);
  txt(ctx, '写入 t1', 261, 126, th.muted, 10, 'center', '600');

  // Vertical barrier gate
  rrect(ctx, 368, 68, 86, 88, 8, th.roseFill, th.rose, 2);
  txt(ctx, 'BARRIER', 411, 100, th.roseText, 11, 'center', '800', true);
  txt(ctx, pass ? 'FLUSH ✓' : 'DRAIN...', 411, 124, th.roseText, 10, 'center', '700', true);

  rrect(ctx, 474, 80, 224, 64, 8, pass ? th.greenFill : th.slotFill, pass ? th.green : th.slotBorder, pass ? 1.8 : 1);
  txt(ctx, 'Op 2: TMUL(t2, t1)', 586, 104, pass ? th.greenText : th.muted, 11, 'center', '700', true);
  txt(ctx, '读取 t1（等待 Op 1 写完）', 586, 126, th.muted, 10, 'center', '600');
  drawStageNote(ctx, '同一条流水线内部存在数据冒险（如连续两条 PIPE_V 指令读写同一 UB）时，插入 pipe_barrier 保证先后顺序', th.roseText);
}

function vizAvBufId(ctx, t) {
  const th = T();
  const p = (t % 4.0) / 4.0;
  const active = Math.floor(p * 4) % 4;
  avHeader(ctx, 'pto.get_buf / pto.rls_buf', 'Ascend A5 专属硬件 32-Slot BufID 令牌机制（A3 无此硬件）', th.violetText);

  drawMemBox(ctx, 28, 38, 250, 150, 'A5 硬件 BufID 池 (0..31)', '细粒度缓冲区所有权令牌', th.violet, th.panel);
  for (let i = 0; i < 8; i++) {
    const r = Math.floor(i / 4), c = i % 4;
    const x = 44 + c * 56, y = 84 + r * 44;
    const held = i === active;
    rrect(ctx, x, y, 48, 34, 6, held ? th.violetFill : th.panel2, held ? th.violet : th.slotBorder, held ? 2 : 1);
    txt(ctx, `B${i}`, x + 24, y + 17, held ? th.violetText : th.ink2, 11, 'center', '700', true);
  }

  drawMemBox(ctx, 306, 38, 426, 150, '无锁流水线轮转：get_buf → 读写 → rls_buf', '无需全局停顿，每条管道只等自己用到的 BufID', th.blue, th.panel);
  const stages = [
    { name: '1. get_buf(MTE2, id)', c: th.blue, f: th.blueFill },
    { name: '2. TLOAD → rls_buf(MTE2→V)', c: th.teal, f: th.tealFill },
    { name: '3. get_buf(V, id) → TADD', c: th.green, f: th.greenFill },
    { name: '4. rls_buf(V→MTE2) 归还槽位', c: th.violet, f: th.violetFill }
  ];
  stages.forEach((s, i) => {
    const hi = i === active;
    rrect(ctx, 332, 76 + i * 26, 374, 21, 5, hi ? s.f : th.panel2, hi ? s.c : th.slotBorder, hi ? 1.8 : 1);
    txt(ctx, s.name, 519, 86.5 + i * 26, hi ? s.c : th.ink2, 10.5, 'center', '700', true);
  });
  drawStageNote(ctx, 'A5 上开启 BufID 同步后，InsertSync 可利用 32 个硬件令牌替代部分 EventID，显著减少跨迭代假依赖', th.violetText);
}

function vizAvSyncAll(ctx, t) {
  const th = T();
  const p = (t % 3.2) / 3.2;
  const arrived = p > 0.5;
  avHeader(ctx, 'pto.syncall', '全设备所有 AI Core 跨核栅栏同步', th.roseText);

  for (let i = 0; i < 4; i++) {
    const x = 36 + i * 176;
    rrect(ctx, x, 42, 154, 62, 9, arrived ? th.greenFill : th.blueFill, arrived ? th.green : th.blue, 1.5);
    txt(ctx, `AI Core #${i}`, x + 77, 65, arrived ? th.greenText : th.blueText, 11.5, 'center', '700', true);
    txt(ctx, arrived ? '同步完成 ✓' : '写入 GM 中...', x + 77, 86, th.muted, 10, 'center', '600');
    drawArrow(ctx, x + 77, 106, x + 77, 134, arrived ? th.green : th.rose, 1.8);
  }
  rrect(ctx, 36, 138, 682, 46, 9, arrived ? th.greenFill : th.roseFill, arrived ? th.green : th.rose, 1.8);
  txt(ctx, arrived ? 'SYNCALL BARRIER RELEASED — 所有核继续读取共享 GM' : 'SYNCALL WAITING — 等待全部参与核到达栅栏', 377, 161, arrived ? th.greenText : th.roseText, 11.5, 'center', '800', true);
  drawStageNote(ctx, 'syncall 保证不同 AI Core 通过 GM 交换中间结果时的全局可见性（注意所有参与核都必须执行到 syncall，否则死锁）', th.roseText);
}

function vizAvTPipe(ctx, t, op) {
  const th = T();
  const p = (t % 4.0) / 4.0;
  const curStep = (op.viz && typeof op.viz.step === 'number') ? op.viz.step : Math.floor(p * 4);
  const animStep = Math.floor(p * 4) % 4;
  avHeader(ctx, `pto.${op.id}`, 'A5 AIC ↔ AIV 核间异步环形管道 (TPipe)', th.greenText);

  // Producer AIC
  rrect(ctx, 26, 42, 198, 144, 10, th.violetFill, th.violet, 1.6);
  txt(ctx, 'AIC (Producer)', 125, 64, th.violetText, 12, 'center', '800');
  rrect(ctx, 44, 84, 162, 38, 7, curStep === 0 || animStep === 0 ? th.violet : th.panel, th.violet, 1.4);
  txt(ctx, '1. TALLOC (申请空槽)', 125, 103, curStep === 0 || animStep === 0 ? '#fff' : th.violetText, 10, 'center', '700', true);
  rrect(ctx, 44, 132, 162, 38, 7, curStep === 1 || animStep === 1 ? th.violet : th.panel, th.violet, 1.4);
  txt(ctx, '2. TPUSH (推入数据)', 125, 151, curStep === 1 || animStep === 1 ? '#fff' : th.violetText, 10, 'center', '700', true);

  // Ring buffer
  drawMemBox(ctx, 258, 42, 244, 144, 'TPipe 环形队列 (Depth=N)', '硬件同步队列 · 隐藏跨核延迟', th.amber, th.panel);
  for (let i = 0; i < 4; i++) {
    const x = 274 + i * 54;
    const filled = i <= (animStep % 3);
    rrect(ctx, x, 94, 46, 56, 7, filled ? th.amberFill : th.slotFill, filled ? th.amber : th.slotBorder, 1.5);
    txt(ctx, `S${i}`, x + 23, 114, filled ? th.amberText : th.muted, 11, 'center', '700', true);
    txt(ctx, filled ? 'Full' : 'Free', x + 23, 134, th.muted, 9, 'center', '600', true);
  }
  drawArrow(ctx, 228, 114, 254, 114, th.violet, 2);
  drawArrow(ctx, 506, 114, 532, 114, th.blue, 2);
  drawPacket(ctx, { x: 228, y: 114 }, { x: 380, y: 58 }, { x: 534, y: 114 }, p, th.amber, 'Tile');

  // Consumer AIV
  rrect(ctx, 536, 42, 198, 144, 10, th.blueFill, th.blue, 1.6);
  txt(ctx, 'AIV (Consumer)', 635, 64, th.blueText, 12, 'center', '800');
  rrect(ctx, 554, 84, 162, 38, 7, curStep === 2 || animStep === 2 ? th.blue : th.panel, th.blue, 1.4);
  txt(ctx, '3. TPOP (取出计算)', 635, 103, curStep === 2 || animStep === 2 ? '#fff' : th.blueText, 10, 'center', '700', true);
  rrect(ctx, 554, 132, 162, 38, 7, curStep === 3 || animStep === 3 ? th.blue : th.panel, th.blue, 1.4);
  txt(ctx, '4. TFREE (归还槽位)', 635, 151, curStep === 3 || animStep === 3 ? '#fff' : th.blueText, 10, 'center', '700', true);

  drawStageNote(ctx, 'TPipe 用 TALLOC → TPUSH → TPOP → TFREE 四个原语构成标准生产者-消费者闭环，省去手工跨核 flag 管理', th.greenText);
}

// 9. Multi-card Comm (P2P, Sig, Async, URMA Gather, Collective)
function vizAvComm(ctx, t, kind, op) {
  const th = T();
  const p = (t % 3.6) / 3.6;
  const dir = (op.viz && op.viz.dir) || 'put';
  if (kind === 'urma_gather') {
    avHeader(ctx, `pto.${op.id}`, '多段 Gather → 远端单块写出（注意 pto-isa !2194 接口演进）', th.roseText);
    drawMemBox(ctx, 24, 38, 224, 150, 'Local Rank GM (非连续分段)', 'segments = [{ptr, len} × N]', th.blue, th.panel);
    for (let i = 0; i < 3; i++) {
      rrect(ctx, 42, 80 + i * 32, 188, 24, 5, th.blueFill, th.blue, 1.3);
      txt(ctx, `Seg ${i}: [src_${i}, len_${i}]`, 136, 92 + i * 32, th.blueText, 10, 'center', '700', true);
    }
    rrect(ctx, 278, 74, 198, 78, 10, th.roseFill, th.rose, 1.6);
    txt(ctx, 'URMA / SDMA Async', 377, 98, th.roseText, 11, 'center', '800', true);
    txt(ctx, 'pto-isa !2194 已重构为', 377, 118, th.ink2, 9.5, 'center', '600');
    txt(ctx, 'URMA_SGE + AsyncSession', 377, 136, th.roseText, 9.5, 'center', '700', true);
    drawArrow(ctx, 252, 114, 274, 114, th.rose, 2);
    drawArrow(ctx, 480, 114, 504, 114, th.rose, 2);
    drawPacket(ctx, { x: 252, y: 114 }, { x: 377, y: 50 }, { x: 506, y: 114 }, p, th.rose, 'SGE Batch');
    drawMemBox(ctx, 510, 38, 224, 150, 'Remote Rank GM (连续区)', '无需 CPU 参与，硬件直写', th.green, th.panel);
    rrect(ctx, 534, 88, 176, 68, 7, th.greenFill, th.green, 1.5);
    txt(ctx, 'Seg0 | Seg1 | Seg2', 622, 114, th.greenText, 10.5, 'center', '700', true);
    txt(ctx, 'Compact Remote Dst', 622, 136, th.muted, 9.5, 'center', '600');
    drawStageNote(ctx, 'URMA Gather/Scatter 用单次硬件描述符聚合多段零散 GM 数据；pto-isa !2194 后需按 GatherSegment + AsyncSession 传递', th.roseText);
  } else if (kind === 'comm_coll') {
    avHeader(ctx, `pto.${op.id}`, '多卡集合通信 (Broadcast / AllReduce)', th.roseText);
    const ranks = [
      { x: 64, y: 46, lbl: 'Rank 0 (Root)' },
      { x: 540, y: 46, lbl: 'Rank 1' },
      { x: 64, y: 126, lbl: 'Rank 2' },
      { x: 540, y: 126, lbl: 'Rank 3' }
    ];
    rrect(ctx, 294, 76, 172, 68, 12, th.roseFill, th.rose, 1.8);
    txt(ctx, 'HCCS / RoCE Ring', 380, 102, th.roseText, 11.5, 'center', '800', true);
    txt(ctx, 'ParallelGroup', 380, 124, th.muted, 10, 'center', '600', true);
    ranks.forEach((rk, i) => {
      rrect(ctx, rk.x, rk.y, 156, 52, 9, i === 0 ? th.blueFill : th.greenFill, i === 0 ? th.blue : th.green, 1.5);
      txt(ctx, rk.lbl, rk.x + 78, rk.y + 26, i === 0 ? th.blueText : th.greenText, 11, 'center', '700', true);
      const cx = rk.x < 300 ? rk.x + 156 : rk.x;
      const cy = rk.y + 26;
      const tx = rk.x < 300 ? 294 : 466;
      drawPacket(ctx, { x: cx, y: cy }, { x: (cx + tx) / 2, y: 110 }, { x: tx, y: 110 }, (p + i * 0.2) % 1, th.rose);
    });
    drawStageNote(ctx, '集合通信原语直接由 NPU 核内发起（无需退回 Host 调度），适合细粒度 MoE All-to-All 与 Tensor Parallel 融合', th.roseText);
  } else {
    const isSig = kind === 'comm_sig';
    const isAsync = kind === 'comm_async';
    const isGet = dir === 'get';
    avHeader(ctx, `pto.${op.id}`, isSig ? '跨卡硬件信号量同步 (TNOTIFY / TWAIT)' : (isAsync ? '异步 RDMA / SDMA 非阻塞传输' : '同步点对点跨卡搬运 (TPUT / TGET)'), th.roseText);

    drawMemBox(ctx, 32, 42, 224, 144, 'Local NPU (Rank i)', isSig ? '发出信号 / 等待门控' : 'Local GM / UB Staging', th.blue, th.panel);
    txt(ctx, isSig ? 'flag_val = 1' : (isGet ? '← 接收目标' : '发送源数据 →'), 144, 118, th.blueText, 11.5, 'center', '700', true);

    rrect(ctx, 294, 78, 172, 72, 10, th.roseFill, th.rose, 1.6);
    txt(ctx, isAsync ? 'AsyncSession' : (isSig ? 'Signal Channel' : 'HCCS / RDMA'), 380, 102, th.roseText, 11.5, 'center', '800', true);
    txt(ctx, isAsync ? '返回 Event 句柄重叠计算' : (isSig ? 'set / add / wait_ge' : '点对点直达远端 GM'), 380, 126, th.muted, 9.5, 'center', '600');

    drawMemBox(ctx, 504, 42, 224, 144, 'Remote NPU (Rank j)', isSig ? '远端信号内存地址' : 'Remote GM Window', th.green, th.panel);
    txt(ctx, isSig ? 'rmt_sig += 1' : (isGet ? '← 远端源数据' : '远端目标 GM →'), 616, 118, th.greenText, 11.5, 'center', '700', true);

    if (isGet) {
      drawArrow(ctx, 500, 114, 470, 114, th.rose, 2);
      drawArrow(ctx, 290, 114, 260, 114, th.rose, 2);
      drawPacket(ctx, { x: 500, y: 114 }, { x: 380, y: 54 }, { x: 260, y: 114 }, p, th.rose, isAsync ? 'TGET_ASYNC' : 'TGET');
    } else {
      drawArrow(ctx, 260, 114, 290, 114, th.rose, 2);
      drawArrow(ctx, 470, 114, 500, 114, th.rose, 2);
      drawPacket(ctx, { x: 260, y: 114 }, { x: 380, y: 54 }, { x: 500, y: 114 }, p, th.rose, isSig ? 'SIGNAL' : (isAsync ? 'TPUT_ASYNC' : 'TPUT'));
    }
    drawStageNote(ctx, isSig ? '通常在 TPUT 写完远端数据后调用 TNOTIFY 通知对端，对端通过 TWAIT 确认数据落地再开始计算' : (isAsync ? '异步接口提交任务后立即返回，允许计算与跨卡传输完全重叠，末尾再统一 wait AsyncEvent' : '核内点对点通信直接经高速互联写/读对端显存，免去 Host 侧启动开销'), th.roseText);
  }
}

// 10. VMI Layer Visualizations (load, store, compress, layout, mask, bitcast, eltwise, extf, truncf, group_reduce, group_bcast)
function vizAvVmiLoadStore(ctx, t, isStore, isCompress, op) {
  const th = T();
  const p = (t % 3.4) / 3.4;
  const col = isStore ? th.green : th.violet;
  const fill = isStore ? th.greenFill : th.violetFill;
  avHeader(ctx, `pto.${op.id}`, isCompress ? 'VMI 掩码压缩写回 (跳过 mask=0 通道)' : (isStore ? 'VMI 逻辑向量 → UB 存回' : 'UB 内存 → VMI 逻辑向量加载'), col);

  const mask = [1, 0, 1, 1, 0, 1, 1, 0];
  if (isCompress) {
    drawMemBox(ctx, 26, 38, 324, 150, 'src !pto.vmi.vreg<8xf32> + mask', '仅保留 mask=1 的有效通道', th.violet, th.panel);
    mask.forEach((m, i) => {
      const x = 40 + i * 37;
      rrect(ctx, x, 86, 33, 56, 6, m ? th.violetFill : th.slotFill, m ? th.violet : th.slotBorder, m ? 1.6 : 1);
      txt(ctx, `v${i}`, x + 16.5, 104, m ? th.violetText : th.muted, 10, 'center', '700', true);
      txt(ctx, `m=${m}`, x + 16.5, 126, m ? th.greenText : th.roseText, 9, 'center', '700', true);
    });
    drawArrow(ctx, 358, 114, 424, 114, th.green, 2);
    drawPacket(ctx, { x: 358, y: 114 }, { x: 391, y: 82 }, { x: 424, y: 114 }, p, th.green, 'pack');
    drawMemBox(ctx, 434, 38, 298, 150, 'UB 连续紧密输出 (仅 5 个元素)', '跳过 0 掩码，不留空洞', th.green, th.panel);
    const kept = [0, 2, 3, 5, 6];
    kept.forEach((k, i) => {
      rrect(ctx, 456 + i * 52, 96, 46, 42, 6, th.greenFill, th.green, 1.5);
      txt(ctx, `v${k}`, 479 + i * 52, 117, th.greenText, 11, 'center', '700', true);
    });
    drawStageNote(ctx, 'compress_store 按位掩码过滤有效通道并连续写回 UB，常用于稀疏过滤与条件收集输出', th.greenText);
    return;
  }

  drawMemBox(ctx, 28, 38, 250, 150, isStore ? '!pto.vmi.vreg<128xf32>' : 'UB 内存 (!pto.ptr<f32, vec>)', isStore ? '2 × 256B 逻辑向量' : '32B/256B 对齐地址', isStore ? th.violet : th.blue, th.panel);
  for (let i = 0; i < 2; i++) {
    rrect(ctx, 48, 84 + i * 44, 210, 34, 7, isStore ? th.violetFill : th.blueFill, isStore ? th.violet : th.blue, 1.4);
    txt(ctx, `Chunk ${i}: lanes [${i * 64}..${i * 64 + 63}] (256B)`, 153, 101 + i * 44, isStore ? th.violetText : th.blueText, 10, 'center', '700', true);
  }
  drawArrow(ctx, 286, 114, 412, 114, col, 2);
  txt(ctx, isStore ? '2× pto.vsts' : '2× pto.vlds', 349, 94, col, 10.5, 'center', '700', true);
  drawPacket(ctx, { x: 286, y: 114 }, { x: 349, y: 78 }, { x: 412, y: 114 }, p, col);

  drawMemBox(ctx, 420, 38, 312, 150, isStore ? 'UB 内存 (!pto.ptr<f32, vec>)' : '物理 256B !pto.vreg 组', 'VMIPAT 自动切分为硬件 256B 指令', isStore ? th.blue : th.violet, th.panel);
  for (let i = 0; i < 2; i++) {
    rrect(ctx, 442, 84 + i * 44, 268, 34, 7, fill, col, 1.5);
    txt(ctx, isStore ? `UB[ptr + ${i * 256}B] ← vreg_${i}` : `vreg_${i} : !pto.vreg<64xf32> (256B)`, 576, 101 + i * 44, col, 10.5, 'center', '700', true);
  }
  drawStageNote(ctx, '前端只写逻辑长度（1/2/4/8/64/128/256），VMIPAT 在降级阶段按硬件 256B 寄存器宽度自动拆分成物理 vlds/vsts', col);
}

function vizAvVmiLayout(ctx, t, op) {
  const th = T();
  const p = (t % 3.6) / 3.6;
  const packed = p > 0.45;
  avHeader(ctx, `pto.${op.id}`, 'VMIPAT 显式布局转换：lane_stride=2 → contiguous', th.violetText);

  drawMemBox(ctx, 26, 38, 326, 150, '转换前：lane_stride = 2 (隔槽有效)', '例如 f32→bf16 vcvt 的自然输出布局', th.amber, th.panel);
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 6; c++) {
      const valid = c % 2 === 0;
      const x = 42 + c * 49, y = 84 + r * 44;
      rrect(ctx, x, y, 44, 34, 5, valid ? th.amberFill : th.slotFill, valid ? th.amber : th.slotBorder, valid ? 1.5 : 1);
      txt(ctx, valid ? `e${r * 3 + c / 2}` : '—', x + 22, y + 17, valid ? th.amberText : th.muted, 10, 'center', '700', true);
    }
  }

  drawArrow(ctx, 358, 114, 424, 114, th.violet, 2);
  txt(ctx, 'vpack', 391, 96, th.violetText, 10.5, 'center', '700', true);
  drawPacket(ctx, { x: 358, y: 114 }, { x: 391, y: 80 }, { x: 424, y: 114 }, p, th.violet);

  drawMemBox(ctx, 434, 38, 298, 150, '转换后：#pto.vmi.layout<contiguous>', '2 个稀疏 VReg 压成 1 个紧密 VReg', th.green, th.panel);
  for (let i = 0; i < 6; i++) {
    const x = 452 + i * 44;
    rrect(ctx, x, 96, 39, 44, 6, packed ? th.greenFill : th.slotFill, packed ? th.green : th.slotBorder, packed ? 1.6 : 1);
    txt(ctx, packed ? `e${i}` : '·', x + 19.5, 118, packed ? th.greenText : th.muted, 10.5, 'center', '700', true);
  }
  drawStageNote(ctx, 'VMI 把数据重排显式化为 ensure_layout：Solver 全局权衡代价，只在必要边界插入硬件 vpack / vdintlv', th.violetText);
}

function vizAvVmiMask(ctx, t, op) {
  const th = T();
  const p = (t % 3.2) / 3.2;
  avHeader(ctx, `pto.${op.id}`, 'VMI 逻辑掩码寄存器 (!pto.vmi.mask<N>) · 最多 7 个物理 mask', th.amberText);

  drawMemBox(ctx, 32, 40, 260, 146, '逻辑掩码 !pto.vmi.mask<N>', '支持 contiguous / deinterleaved 布局', th.amber, th.panel);
  const bits = [1, 1, 0, 1, 0, 0, 1, 1];
  bits.forEach((b, i) => {
    const x = 46 + i * 29;
    rrect(ctx, x, 96, 25, 42, 5, b ? th.greenFill : th.roseFill, b ? th.green : th.rose, 1.3);
    txt(ctx, String(b), x + 12.5, 117, b ? th.greenText : th.roseText, 11, 'center', '800', true);
  });

  drawArrow(ctx, 300, 114, 386, 114, th.amber, 2);
  drawPacket(ctx, { x: 300, y: 114 }, { x: 343, y: 84 }, { x: 386, y: 114 }, p, th.amber, 'Mask');

  drawMemBox(ctx, 396, 40, 334, 146, 'A5 物理 Predicate 寄存器 (P0..P6)', '与数据 VReg 保持完全一致的通道对齐', th.blue, th.panel);
  for (let i = 0; i < 7; i++) {
    const x = 414 + i * 43;
    const on = i === Math.floor(p * 7) % 7;
    rrect(ctx, x, 92, 37, 50, 6, on ? th.blueFill : th.panel2, on ? th.blue : th.slotBorder, on ? 1.8 : 1);
    txt(ctx, `P${i}`, x + 18.5, 110, on ? th.blueText : th.ink2, 11, 'center', '700', true);
    txt(ctx, on ? 'use' : 'idle', x + 18.5, 130, th.muted, 8.5, 'center', '600', true);
  }
  drawStageNote(ctx, 'A5 硬件仅提供 7 个物理 predicate 寄存器（!pto.mask），VPTOScheduler 会同时控制向量压力 ≤32 与掩码压力 ≤7', th.amberText);
}

function vizAvVmiBitcast(ctx, t) {
  const th = T();
  const p = (t % 3.0) / 3.0;
  avHeader(ctx, 'pto.vmi.bitcast', '零开销按位重解释（相同总位宽，不改物理位）', th.tealText);

  rrect(ctx, 34, 48, 250, 132, 10, th.blueFill, th.blue, 1.5);
  txt(ctx, '!pto.vmi.vreg<64xf32>', 159, 76, th.blueText, 12, 'center', '700', true);
  txt(ctx, '0x3F800000  (1.0f)', 159, 112, th.ink, 12.5, 'center', '700', true);
  txt(ctx, '总位宽 = 256 Bytes', 159, 144, th.muted, 10, 'center', '600');

  drawArrow(ctx, 294, 114, 464, 114, th.teal, 2, true);
  txt(ctx, '0-cost bitcast (无指令发射)', 379, 94, th.tealText, 10.5, 'center', '700');
  drawPacket(ctx, { x: 294, y: 114 }, { x: 379, y: 114 }, { x: 464, y: 114 }, p, th.teal);

  rrect(ctx, 474, 48, 250, 132, 10, th.tealFill, th.teal, 1.5);
  txt(ctx, '!pto.vmi.vreg<64xi32>', 599, 76, th.tealText, 12, 'center', '700', true);
  txt(ctx, '1065353216  (int32)', 599, 112, th.ink, 12.5, 'center', '700', true);
  txt(ctx, '同一物理 VReg 句柄', 599, 144, th.muted, 10, 'center', '600');
  drawStageNote(ctx, 'vmi.bitcast 常用于 SoftOps 快速指数/对数多项式逼近中对 IEEE-754 浮点的指数位做整数位操作', th.tealText);
}

function vizAvVmiWidenNarrow(ctx, t, isNarrow, op) {
  const th = T();
  const p = (t % 3.6) / 3.6;
  const col = isNarrow ? th.amber : th.blue;
  const fill = isNarrow ? th.amberFill : th.blueFill;
  avHeader(ctx, `pto.${op.id}`, isNarrow ? '窄化转换 (f32→f16/bf16)：2 VReg → 1 VReg (常带 stride=2)' : '宽化转换 (f16/bf16→f32)：1 VReg → 2 VReg (常带 deinterleaved=2)', col);

  if (!isNarrow) {
    drawMemBox(ctx, 30, 56, 224, 116, '1 × 256B VReg (128×f16)', '紧凑 bf16 / f16 输入', th.teal, th.panel);
    for (let i = 0; i < 4; i++) {
      rrect(ctx, 48 + i * 48, 112, 42, 36, 5, th.tealFill, th.teal, 1.3);
      txt(ctx, `h${i}`, 69 + i * 48, 130, th.tealText, 10.5, 'center', '700', true);
    }
    drawArrow(ctx, 260, 104, 376, 78, th.blue, 2);
    drawArrow(ctx, 260, 124, 376, 150, th.violet, 2);
    drawPacket(ctx, { x: 260, y: 104 }, { x: 318, y: 74 }, { x: 376, y: 78 }, p, th.blue, 'even');
    drawPacket(ctx, { x: 260, y: 124 }, { x: 318, y: 152 }, { x: 376, y: 150 }, p, th.violet, 'odd');

    rrect(ctx, 384, 38, 344, 68, 9, th.blueFill, th.blue, 1.5);
    txt(ctx, 'VReg 0 (f32 偶数位): [f0, f2, f4, ...]', 556, 72, th.blueText, 11, 'center', '700', true);
    rrect(ctx, 384, 120, 344, 68, 9, th.violetFill, th.violet, 1.5);
    txt(ctx, 'VReg 1 (f32 奇数位): [f1, f3, f5, ...]', 556, 154, th.violetText, 11, 'center', '700', true);
    drawStageNote(ctx, 'A5 硬件 f16→f32 拓宽时自然产出 deinterleaved=2 分布；只要后续计算保持对称布局，就不必立即重排', th.blueText);
  } else {
    rrect(ctx, 30, 38, 250, 68, 9, th.blueFill, th.blue, 1.5);
    txt(ctx, 'VReg 0 (64×f32): [0..63]', 155, 72, th.blueText, 11, 'center', '700', true);
    rrect(ctx, 30, 120, 250, 68, 9, th.violetFill, th.violet, 1.5);
    txt(ctx, 'VReg 1 (64×f32): [64..127]', 155, 154, th.violetText, 11, 'center', '700', true);
    drawArrow(ctx, 286, 78, 396, 108, th.amber, 2);
    drawArrow(ctx, 286, 150, 396, 120, th.amber, 2);
    drawPacket(ctx, { x: 286, y: 78 }, { x: 340, y: 80 }, { x: 396, y: 108 }, p, th.amber, 'vcvt');

    drawMemBox(ctx, 404, 42, 326, 144, 'lane_stride = 2 → ensure_layout → 1 VReg', '饱和(SAT) + 舍入(RN/RZ/RA)', th.amber, th.panel);
    for (let i = 0; i < 6; i++) {
      const valid = i % 2 === 0;
      rrect(ctx, 424 + i * 48, 102, 42, 42, 6, valid ? th.amberFill : th.slotFill, valid ? th.amber : th.slotBorder, 1.4);
      txt(ctx, valid ? `b${i / 2}` : 'gap', 445 + i * 48, 123, valid ? th.amberText : th.muted, 10, 'center', '700', true);
    }
    drawStageNote(ctx, '窄化指令（truncf / fptosi）每个 VReg 只填满半数槽位（lane_stride=2），由 VMIPAT 自动插入 vpack 压紧后再存回 UB', th.amberText);
  }
}

function vizAvVmiGroupOp(ctx, t, isBcast, op) {
  const th = T();
  const p = (t % 3.6) / 3.6;
  const activeGrp = Math.floor(p * 4) % 4;
  avHeader(ctx, `pto.${op.id}`, isBcast ? 'VMI 组内广播 (num_groups=G, slots=1 → slots=K)' : 'VMI 组内归约 (num_groups=G, slots=K → slots=1)', th.emerald || th.greenText);

  drawMemBox(ctx, 26, 38, 304, 150, isBcast ? '每组 1 个标量槽 (4 groups × 1)' : '每组 4 个元素槽 (4 groups × 4)', '对应 A5 32B VCG (Vector Core Group)', th.blue, th.panel);
  for (let g = 0; g < 4; g++) {
    const y = 78 + g * 26;
    const hi = g === activeGrp;
    if (isBcast) {
      rrect(ctx, 114, y, 128, 21, 5, hi ? th.blueFill : th.panel2, hi ? th.blue : th.slotBorder, hi ? 1.8 : 1);
      txt(ctx, `G${g}: [s${g}]`, 178, y + 10.5, hi ? th.blueText : th.ink2, 10, 'center', '700', true);
    } else {
      for (let k = 0; k < 4; k++) {
        rrect(ctx, 44 + k * 68, y, 62, 21, 5, hi ? th.blueFill : th.panel2, hi ? th.blue : th.slotBorder, hi ? 1.6 : 1);
        txt(ctx, `g${g}_${k}`, 75 + k * 68, y + 10.5, hi ? th.blueText : th.ink2, 9.5, 'center', '600', true);
      }
    }
  }

  drawArrow(ctx, 338, 114, 418, 114, th.green, 2);
  txt(ctx, isBcast ? 'vcgbcast' : 'vcgadd/max', 378, 94, th.greenText, 10, 'center', '700', true);
  drawPacket(ctx, { x: 338, y: 114 }, { x: 378, y: 80 }, { x: 418, y: 114 }, (p * 4) % 1, th.green);

  drawMemBox(ctx, 426, 38, 304, 150, isBcast ? '组内填满 4 个槽 (4 groups × 4)' : '每组归约为 1 个槽 (4 groups × 1)', '硬件单条 VCG 指令完成', th.green, th.panel);
  for (let g = 0; g < 4; g++) {
    const y = 78 + g * 26;
    const hi = g === activeGrp;
    if (!isBcast) {
      rrect(ctx, 514, y, 128, 21, 5, hi ? th.greenFill : th.panel2, hi ? th.green : th.slotBorder, hi ? 1.8 : 1);
      txt(ctx, `G${g} → sum${g}`, 578, y + 10.5, hi ? th.greenText : th.ink2, 10, 'center', '700', true);
    } else {
      for (let k = 0; k < 4; k++) {
        rrect(ctx, 444 + k * 68, y, 62, 21, 5, hi ? th.greenFill : th.panel2, hi ? th.green : th.slotBorder, hi ? 1.6 : 1);
        txt(ctx, `s${g}`, 475 + k * 68, y + 10.5, hi ? th.greenText : th.ink2, 10, 'center', '700', true);
      }
    }
  }
  drawStageNote(ctx, 'A5 256B 向量寄存器内部由 8 个 32B VCG 组构成；group_reduce/broadcast 直接映射到硬件 vcgadd/vcgmax/vcgbcast', th.greenText);
}

// 11. VPTO vecscope, bridge, vreg ldst, fixpipe, ub_vec, simt_shuffle
function vizAvVptoVecScope(ctx, t, op) {
  const th = T();
  const p = (t % 3.6) / 3.6;
  const stage = Math.floor(p * 3);
  avHeader(ctx, `pto.${op.id}`, 'VPTO 向量作用域 + VecScopeMemBar 自动插入内存栅栏', th.violetText);

  rrect(ctx, 28, 40, 160, 146, 10, stage === 0 ? th.blueFill : th.panel, th.blue, stage === 0 ? 2 : 1.3);
  txt(ctx, 'MTE2 搬入 UB', 108, 96, th.blueText, 11.5, 'center', '700');
  txt(ctx, 'mte_gm_ub', 108, 122, th.muted, 10, 'center', '600', true);

  rrect(ctx, 214, 34, 330, 158, 12, stage === 1 ? th.violetFill : th.panel, th.violet, stage === 1 ? 2 : 1.5);
  txt(ctx, 'pto.vecscope { ... }', 379, 56, th.violetText, 12, 'center', '800', true);
  rrect(ctx, 232, 74, 294, 26, 6, th.roseFill, th.rose, 1.3);
  txt(ctx, 'entry: vpto.membar (MTE2 → V)', 379, 87, th.roseText, 10, 'center', '700', true);
  rrect(ctx, 232, 108, 294, 38, 6, th.panel, th.violet, 1.3);
  txt(ctx, 'VReg 计算域：vlds → vadd/vcvt → vsts', 379, 127, th.ink, 10, 'center', '700', true);
  rrect(ctx, 232, 154, 294, 26, 6, th.roseFill, th.rose, 1.3);
  txt(ctx, 'exit: vpto.membar (V → MTE3)', 379, 167, th.roseText, 10, 'center', '700', true);

  rrect(ctx, 570, 40, 162, 146, 10, stage === 2 ? th.greenFill : th.panel, th.green, stage === 2 ? 2 : 1.3);
  txt(ctx, 'MTE3 写回 GM', 651, 96, th.greenText, 11.5, 'center', '700');
  txt(ctx, 'mte_ub_gm', 651, 122, th.muted, 10, 'center', '600', true);

  drawArrow(ctx, 192, 114, 210, 114, th.violet, 2);
  drawArrow(ctx, 548, 114, 566, 114, th.green, 2);
  drawStageNote(ctx, 'vecscope 界定物理 VReg 活跃区；VecScopeMemBar Pass 在作用域出入口自动插入硬件内存栅栏，且是 VPTOScheduler 的调度单元', th.violetText);
}

function vizAvVptoBridge(ctx, t) {
  const th = T();
  const p = (t % 3.4) / 3.4;
  avHeader(ctx, 'pto.vpto.bridge.call', '--vpto-bridge-policy: VPTO 原生 IR 桥接调用 pto-isa C++ Helper', th.amberText);

  drawMemBox(ctx, 28, 42, 224, 144, 'VPTO 原生 LLVM 路径', 'Vector / VMI 走原生代码生成', th.violet, th.panel);
  txt(ctx, 'vecscope { ... }', 140, 108, th.violetText, 11, 'center', '700', true);
  txt(ctx, '遇到 pipe / print / cube', 140, 134, th.muted, 10, 'center', '600');

  drawArrow(ctx, 258, 102, 344, 102, th.amber, 2);
  drawArrow(ctx, 344, 130, 258, 130, th.green, 2);
  drawPacket(ctx, { x: 258, y: 102 }, { x: 301, y: 74 }, { x: 344, y: 102 }, p, th.amber, 'ABI Call');

  drawMemBox(ctx, 352, 42, 378, 144, 'Bridge Helper (.o ← pto-isa C++ 编译)', '默认开启 pipe + print · cube 可选开启', th.amber, th.panel);
  const items = [
    { t: 'pipe (默认 ON)', d: 'TPipe / TALLOC / TPUSH', on: true },
    { t: 'print (默认 ON)', d: 'tprint 核内打印', on: true },
    { t: 'cube (按需 OPT-IN)', d: '未原生化的 Cube 模板', on: false }
  ];
  items.forEach((it, i) => {
    const x = 368 + i * 118;
    rrect(ctx, x, 86, 110, 78, 8, it.on ? th.greenFill : th.panel2, it.on ? th.green : th.slotBorder, 1.4);
    txt(ctx, it.t, x + 55, 110, it.on ? th.greenText : th.muted, 9.5, 'center', '700');
    txt(ctx, it.d, x + 55, 138, th.ink2, 9, 'center', '600');
  });
  drawStageNote(ctx, 'Bridge 机制让 VPTO 无需等所有外围功能重写完就能端到端运行：编译期把桥接函数编成 .o 与 VPTO 对象链接', th.amberText);
}

function vizAvVregLdSt(ctx, t, op) {
  const th = T();
  const isSt = (op.viz && op.viz.dir) === 'st';
  const isX2 = op.id.includes('x2');
  const p = (t % 3.2) / 3.2;
  const col = isSt ? th.green : th.violet;
  const fill = isSt ? th.greenFill : th.violetFill;
  avHeader(ctx, `pto.${op.id}`, `A5 256B 物理 VReg ${isSt ? '写回 UB' : '从 UB 加载'}${isX2 ? '（双寄存器 512B 宽指令）' : ''}`, col);

  const nReg = isX2 ? 2 : 1;
  drawMemBox(ctx, 28, 40, 260, 146, 'UB 片上内存 (32B Bank)', isX2 ? '512B 连续跨两个 256B 段' : '256B 连续对齐块', th.blue, th.panel);
  for (let i = 0; i < nReg; i++) {
    rrect(ctx, 48, 88 + i * 44, 220, 34, 6, th.blueFill, th.blue, 1.4);
    txt(ctx, `UB[base + ${i * 256}B .. ${(i + 1) * 256 - 1}B]`, 158, 105 + i * 44, th.blueText, 10, 'center', '700', true);
  }

  if (isSt) {
    drawArrow(ctx, 434, 114, 296, 114, col, 2);
    drawPacket(ctx, { x: 434, y: 114 }, { x: 365, y: 78 }, { x: 296, y: 114 }, p, col, op.id.replace('vpto.', ''));
  } else {
    drawArrow(ctx, 296, 114, 434, 114, col, 2);
    drawPacket(ctx, { x: 296, y: 114 }, { x: 365, y: 78 }, { x: 434, y: 114 }, p, col, op.id.replace('vpto.', ''));
  }

  drawMemBox(ctx, 444, 40, 286, 146, 'A5 物理向量寄存器文件 (V0..V31)', '每个 VReg 固定 256B = 64×f32 / 128×f16', th.violet, th.panel);
  for (let i = 0; i < nReg; i++) {
    rrect(ctx, 464, 88 + i * 44, 246, 34, 6, fill, col, 1.6);
    txt(ctx, `V${i} : !pto.vreg<256B>  (${isX2 ? 'Pair ' + i : 'Single'})`, 587, 105 + i * 44, col, 10.5, 'center', '700', true);
  }
  drawStageNote(ctx, 'A5 架构将 Vector 计算从 UB-to-UB 改为 Load/Store 寄存器架构（32 × 256B VReg），大幅降低 UB 端口冲突', col);
}

function vizAvFixPipe(ctx, t) {
  const th = T();
  const p = (t % 3.6) / 3.6;
  avHeader(ctx, 'pto.vpto.mte_l0c_gm', 'FixPipe 硬件后处理直写通路 (L0C → GM)', th.greenText);

  drawMemBox(ctx, 24, 44, 152, 138, 'L0C Acc', 'FP32 累加结果', th.violet, th.panel);
  txt(ctx, '32×32×f32', 100, 122, th.violetText, 11, 'center', '700', true);

  // FixPipe 3-stage hardware pipeline
  rrect(ctx, 206, 44, 344, 138, 11, th.greenFill, th.green, 1.6);
  txt(ctx, 'PIPE_FIX 融合硬件流水线（零额外 UB 往返）', 378, 66, th.greenText, 11, 'center', '800');
  const stgs = ['1. Quant / Cvt\nf32→f16/int8', '2. Pre-ReLU\nmax(0, x)', '3. NZ → ND\n格式还原'];
  const hi = Math.floor(p * 3) % 3;
  stgs.forEach((s, i) => {
    const x = 222 + i * 108;
    const lines = s.split('\n');
    rrect(ctx, x, 88, 98, 72, 8, i === hi ? th.green : th.panel, th.green, 1.4);
    txt(ctx, lines[0], x + 49, 112, i === hi ? '#fff' : th.greenText, 10, 'center', '700');
    txt(ctx, lines[1], x + 49, 136, i === hi ? '#ecfdf5' : th.muted, 9.5, 'center', '600', true);
  });

  drawArrow(ctx, 180, 114, 202, 114, th.green, 2);
  drawArrow(ctx, 554, 114, 578, 114, th.green, 2);
  drawMemBox(ctx, 584, 44, 150, 138, 'GM Output', 'ND 最终矩阵', th.amber, th.panel);
  txt(ctx, '直接落盘', 659, 122, th.amberText, 11.5, 'center', '700');
  drawStageNote(ctx, 'FixPipe 把精度转换、ReLU 激活与 NZ→ND 格式转换直接融合在 L0C 写回通道中，无需把矩阵先搬进 UB', th.greenText);
}

function vizAvUbVec(ctx, t, op) {
  const th = T();
  const lbl = (op.viz && op.viz.op) || op.id;
  const p = (t % 3.2) / 3.2;
  const blk = Math.floor(p * 4) % 4;
  avHeader(ctx, `pto.${op.id}`, 'Ascend A2/A3 UB-to-UB 向量指令 (无 256B VReg 寄存器文件)', th.tealText);

  drawMemBox(ctx, 28, 40, 210, 146, 'UB Src Buffers', '指令直接以 UB 地址为操作数', th.blue, th.panel);
  for (let i = 0; i < 4; i++) {
    rrect(ctx, 48, 82 + i * 24, 170, 19, 4, i === blk ? th.blueFill : th.panel2, i === blk ? th.blue : th.slotBorder, 1.2);
    txt(ctx, `Repeat ${i}: UB[0x${(i * 256).toString(16)}]`, 133, 91.5 + i * 24, th.blueText, 9.5, 'center', '700', true);
  }

  rrect(ctx, 268, 72, 224, 82, 10, th.tealFill, th.teal, 1.6);
  txt(ctx, `A2/A3 Vector ALU`, 380, 96, th.tealText, 11.5, 'center', '800');
  txt(ctx, `${lbl} (repeat=4, mask=64)`, 380, 120, th.ink, 10.5, 'center', '700', true);
  txt(ctx, '每 Repeat 处理 256B', 380, 140, th.muted, 9.5, 'center', '600');

  drawArrow(ctx, 244, 114, 264, 114, th.teal, 2);
  drawArrow(ctx, 496, 114, 520, 114, th.green, 2);

  drawMemBox(ctx, 526, 40, 206, 146, 'UB Dst Buffer', '直接写回 UB 目标偏移', th.green, th.panel);
  for (let i = 0; i < 4; i++) {
    rrect(ctx, 546, 82 + i * 24, 166, 19, 4, i <= blk ? th.greenFill : th.slotFill, i <= blk ? th.green : th.slotBorder, 1.2);
    txt(ctx, i <= blk ? `Out[${i}] Done` : 'pending', 629, 91.5 + i * 24, i <= blk ? th.greenText : th.muted, 9.5, 'center', '700', true);
  }
  drawStageNote(ctx, 'A2/A3 硬件没有 32 个向量寄存器，VPTO 后端使用专门的 VPTOUbOps (pto.ub.*) 生成带 repeat 与 mask 的 UB-to-UB 指令', th.tealText);
}

function vizAvSimtShuffle(ctx, t) {
  const th = T();
  const p = (t % 3.6) / 3.6;
  const xorMask = p < 0.5 ? 1 : 2;
  avHeader(ctx, 'pto.vpto.shuffle_bfly', `A5 SIMT Warp 蝶形寄存器交换 (mask = ${xorMask})`, th.tealText);

  for (let i = 0; i < 4; i++) {
    const x = 96 + i * 150;
    rrect(ctx, x, 46, 116, 42, 8, th.blueFill, th.blue, 1.5);
    txt(ctx, `Lane ${i}: val=${i + 1}`, x + 58, 67, th.blueText, 11, 'center', '700', true);

    const partner = i ^ xorMask;
    const px = 96 + partner * 150;
    drawArrow(ctx, x + 58, 90, px + 58, 138, i < partner ? th.teal : th.violet, 1.8);
    if (i < partner) drawPacket(ctx, { x: x + 58, y: 90 }, { x: (x + px) / 2 + 58, y: 114 }, { x: px + 58, y: 138 }, (p * 2) % 1, th.teal);

    rrect(ctx, x, 142, 116, 42, 8, th.greenFill, th.green, 1.5);
    txt(ctx, `Got Lane ${partner} (${partner + 1})`, x + 58, 163, th.greenText, 10.5, 'center', '700', true);
  }
  drawStageNote(ctx, 'shuffle_bfly 让同一线程束内的相邻线程直接交换寄存器数据（不经过 UB），用于 log2(N) 步快速归约', th.tealText);
}

// ---------------- MASTER DISPATCHER ----------------
function drawAscendVptoOpViz(ctx, t, op) {
  drawGridBg(ctx, OP_VIZ_W, OP_VIZ_H);
  const k = (op && op.viz && op.viz.kind) || '';

  switch (k) {
    case 'view': return vizAvView(ctx, t);
    case 'partition': return vizAvPartition(ctx, t);
    case 'alloc_tile': return vizAvAllocTile(ctx, t, op);
    case 'multi_tile': return vizAvMultiTile(ctx, t);
    case 'subview': return vizAvSubview(ctx, t);
    case 'ptr_ops': return vizAvPtrOps(ctx, t, op);
    case 'tload': return vizAvDma(ctx, t, 'load', op);
    case 'tstore': return vizAvDma(ctx, t, 'store', op);
    case 'tmov_ascend': return vizAvTmovAscend(ctx, t, op);
    case 'textract': return vizAvExtractInsert(ctx, t, false);
    case 'tinsert': return vizAvExtractInsert(ctx, t, true);
    case 'tfillpad': return vizAvFillPad(ctx, t, op);
    case 'timg2col': return vizAvImg2Col(ctx, t);
    case 'tprefetch': return vizAvPrefetch(ctx, t);
    case 'mgather': return vizAvMgatherScatter(ctx, t, false);
    case 'mscatter': return vizAvMgatherScatter(ctx, t, true);
    case 'elem_bin':
    case 'vmi_eltwise': return vizAvElemBin(ctx, t, op);
    case 'elem_scalar': return vizAvElemScalar(ctx, t, op);
    case 'elem_unary': return vizAvElemUnary(ctx, t, op);
    case 'tcmp': return vizAvCmpSel(ctx, t, false);
    case 'tsel': return vizAvCmpSel(ctx, t, true);
    case 'row_reduce': return vizAvRowColReduce(ctx, t, false, op);
    case 'col_reduce': return vizAvRowColReduce(ctx, t, true, op);
    case 'row_expand': return vizAvRowColExpand(ctx, t, false, op);
    case 'col_expand': return vizAvRowColExpand(ctx, t, true, op);
    case 'ttrans': return vizAvTranspose(ctx, t);
    case 'treshape': return vizAvReshapeConcat(ctx, t, false);
    case 'tconcat': return vizAvReshapeConcat(ctx, t, true);
    case 'tgather': return vizAvOnChipGatherScatter(ctx, t, false, op);
    case 'tscatter': return vizAvOnChipGatherScatter(ctx, t, true, op);
    case 'tsort32': return vizAvSort(ctx, t, false);
    case 'tmrgsort': return vizAvSort(ctx, t, true);
    case 'interleave': return vizAvInterleave(ctx, t, false, op);
    case 'deinterleave': return vizAvInterleave(ctx, t, true, op);
    case 'tci':
    case 'ttri':
    case 'thistogram':
    case 'tprint': return vizAvSeqTriHistPrint(ctx, t, k, op);
    case 'tcvt':
    case 'tquant':
    case 'tquant_mx': return vizAvCvtQuant(ctx, t, k, op);
    case 'tmatmul': return vizAvCube(ctx, t, false, op);
    case 'tgemv': return vizAvCube(ctx, t, true, op);
    case 'sections': return vizAvSections(ctx, t, false, op);
    case 'simt_section': return vizAvSections(ctx, t, true, op);
    case 'sync_flag': return vizAvSyncFlag(ctx, t);
    case 'barrier': return vizAvBarrier(ctx, t, op);
    case 'bufid': return vizAvBufId(ctx, t);
    case 'syncall': return vizAvSyncAll(ctx, t);
    case 'tpipe': return vizAvTPipe(ctx, t, op);
    case 'comm_p2p':
    case 'comm_sig':
    case 'comm_async':
    case 'urma_gather':
    case 'comm_coll': return vizAvComm(ctx, t, k, op);
    case 'vmi_load': return vizAvVmiLoadStore(ctx, t, false, false, op);
    case 'vmi_store': return vizAvVmiLoadStore(ctx, t, true, false, op);
    case 'vmi_compress': return vizAvVmiLoadStore(ctx, t, true, true, op);
    case 'vmi_layout': return vizAvVmiLayout(ctx, t, op);
    case 'vmi_mask': return vizAvVmiMask(ctx, t, op);
    case 'vmi_bitcast': return vizAvVmiBitcast(ctx, t);
    case 'vmi_extf': return vizAvVmiWidenNarrow(ctx, t, false, op);
    case 'vmi_truncf': return vizAvVmiWidenNarrow(ctx, t, true, op);
    case 'vmi_group_reduce': return vizAvVmiGroupOp(ctx, t, false, op);
    case 'vmi_group_bcast': return vizAvVmiGroupOp(ctx, t, true, op);
    case 'vpto_vecscope': return vizAvVptoVecScope(ctx, t, op);
    case 'vpto_bridge': return vizAvVptoBridge(ctx, t);
    case 'vpto_vreg_ldst': return vizAvVregLdSt(ctx, t, op);
    case 'fixpipe': return vizAvFixPipe(ctx, t);
    case 'ub_vec': return vizAvUbVec(ctx, t, op);
    case 'simt_shuffle': return vizAvSimtShuffle(ctx, t);
    default: return vizAvElemBin(ctx, t, op);
  }
}
