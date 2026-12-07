// Ascend A2/A3 (dav-c220) vs Ascend A5 (dav-c310) Per-Op Architecture Profiles
// Grounded in PTOAS official Tile-Op ISA Specs & Ascend hardware specifications
'use strict';

(function () {
  function swapDeviceSpec(code, arch) {
    if (!code) return code;
    const dev = arch === 'a3' ? 'Ascend910B3' : 'Ascend950PR';
    const cliArch = arch === 'a3' ? 'a3' : 'a5';
    let out = String(code);
    if (/pto\.device-spec/.test(out)) {
      out = out.replace(/"pto\.device-spec"\s*=\s*"[^"]+"/g, `"pto.device-spec" = "${dev}"`);
    } else if (!out.trimStart().startsWith('module')) {
      out = `// 目标架构: --pto-arch=${cliArch} (${dev})\n` + out;
    }
    return out;
  }

  function makeA3Incompatible(op, fallbackTitle, fallbackOperands, fallbackSemantics, fallbackRules, fallbackTip, fallbackIr, fallbackCpp) {
    return {
      diffSummary: `A5 专属硬件能力（A3 不支持）→ A3 替代方案：${fallbackTitle}`,
      a3: {
        supported: false,
        compatBadge: 'A2/A3 不支持 · 见替代方案',
        purpose: `【Ascend A2/A3 不支持此硬件 Op】${op.purpose} 在 A3 上需改用：${fallbackTitle}。`,
        operands: `【A3 无此原生指令】${fallbackOperands}`,
        semantics: `【A3 替代实现】${fallbackSemantics}`,
        rules: fallbackRules,
        tip: fallbackTip,
        module: fallbackIr,
        cpp: fallbackCpp,
        vpto: `// --pto-arch=a3 (dav-c220): A3 无原生 ${op.id} 指令，需在前端/展开阶段降级为上方替代组合`
      },
      a5: {
        supported: true,
        compatBadge: 'Ascend A5 原生硬件指令',
        diffNote: `Ascend A5 专属原生能力（--pto-arch=a5 / dav-c310）；若需兼容 A2/A3，请切换上方“Ascend A3”查看等价替代实现。`
      }
    };
  }

  // =========================================================================
  // CURATED PER-OP A3 vs A5 DIFFERENCES (Grounded in PTOAS tile-op & design specs)
  // =========================================================================
  const OP_ARCH_PROFILES = {
    // ---- 1. Views & Allocation ----
    make_tensor_view: {
      diffSummary: 'A3 支持 ND/NZ 常规视图；A5 新增 OCP MX !pto.f8E8M0 块缩放视图（按 scale 块计数步长）',
      a3: {
        operands: '输入：GM 基址指针 `!pto.ptr<T, gm>`（支持 `f32`/`f16`/`bf16`/`i32`/`i16`/`i8`）+ shape/stride；输出：`!pto.tensor_view<...>`。',
        semantics: 'A3 上纯标量构造 GM 描述符，供 MTE2 (`tload`) / MTE3 (`tstore`) 计算字节偏移；不支持 A5 OCP MX 缩放因子视图。',
        rules: [
          'A3 支持常规 ND 与分形 NZ 视图，不支持 `!pto.f8E8M0` MX 缩放布局',
          '对 `mgather`/`mscatter`，若 shape/stride 恰好撞上 rank-5 NZ 约定须显式标 `layout = #pto.layout<nd>`',
          '动态维度 `?` 经标量寄存器传入，零 DMA 开销'
        ],
        tip: 'A3 编译目标为 `--pto-arch=a3`（`Ascend910B3` / `dav-c220`），若矩阵需进 L1 供 Cube 计算，可由 `tload` 硬件随路完成 ND→NZ。',
        vpto: `// A3 VPTO (--pto-arch=a3 / dav-c220): 折叠为 GM 基址 + 动态 stride 标量地址算术`
      },
      a5: {
        operands: '输入：GM 基址指针 `!pto.ptr<T, gm>`（在 A3 基础上新增 `f8E4M3FN` / `f8E5M2` / `f4E2M1` / `f8E8M0FNU`）+ shape/stride；输出：`!pto.tensor_view<...>`。',
        semantics: 'A5 上除常规 ND/NZ 视图外，还原生支持 OCP MX rank-2 缩放视图（shape/stride 按每 32 元素 1 字节的 E8M0 scale 元素计数）。',
        rules: [
          'MX 缩放布局仅在 A5 合法，要求 rank-2 `!pto.tensor_view<...xf8E8M0FNU>`',
          '配合 A5 `tload` 支持超大 `gstride > uint16max` 与硬件边界自动补齐',
          '零拷贝元数据封装，不触发任何片上分配或 DMA'
        ],
        tip: '在 A5 上写 MXFP8/MXFP4 算子时，数据视图与 E8M0 缩放视图均通过 `make_tensor_view` 独立描述，注意缩放维长度等于 `K / 32`。',
        vpto: `// A5 VPTO (--pto-arch=a5 / dav-c310): 折叠进 mte_gm_ub / mte_gm_l1 与 MX scale 描述符`
      }
    },

    alloc_tile: {
      diffSummary: 'UB 192KB→256KB · L0C 128KB→256KB · BT 1KB→4KB · FP 2KB→4KB · A5 新增 ScaleL/R 4KB',
      a3: {
        operands: '可选动态 `valid_row`/`valid_col`；支持 `loc=vec`(UB 192KB) / `mat`(L1 512KB) / `left`(L0A 64KB) / `right`(L0B 64KB) / `acc`(L0C 128KB) / `bias`(BT 1KB) / `scaling`(FP 2KB)。',
        semantics: 'A3 上由 `PlanMemory` 在 **192 KB UB（16BG×3×4KB）**、**512 KB L1**、**128 KB L0C** 内静态分配 32B/512B 对齐字节偏移，EmitC 生成 `TASSIGN(tile, offset)`。',
        rules: [
          'A3 UB 上限仅 **192 KB**（比 A5 少 64 KB），L0C 上限 **128 KB**，BT 仅 **1 KB**、FP 仅 **2 KB**',
          'A3 **无** `loc=scale_left` / `loc=scale_right` 缓存域，不支持 FP8/FP4/MX Tile',
          'A3 向量算子常需额外 `alloc_tile` 申请 `%tmp` 暂存块供 `trowsum`/`txor`/`tsel`/`ttrans` 使用'
        ],
        tip: '在 A3 上规划 Softmax 或双缓冲分块时，务必按 192 KB UB 与 128 KB L0C 核算峰值，并给 `%tmp` 留出缓冲。',
        module: `module attributes {"pto.device-spec" = "Ascend910B3"} {\n  func.func @demo_alloc_a3(%vr: index, %vc: index) {\n    // A3: UB=192KB, L0C=128KB, BT=1KB, FP=2KB (无 ScaleL/R)\n    %ub  = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=f32, rows=32, cols=64, v_row=32, v_col=64, blayout=row_major, slayout=none_box, fractal=512, pad=0>\n    %l0c = pto.alloc_tile : !pto.tile_buf<loc=acc, dtype=f32, rows=64, cols=64, v_row=64, v_col=64, blayout=col_major, slayout=row_major, fractal=1024, pad=0>\n    return\n  }\n}`,
        cpp: `// Ascend A3 EmitC (--pto-arch=a3 / UB=192KB, L0C=128KB)\nTile<TileType::Vec, float, 32, 64, BLayout::RowMajor> ub;\nTile<TileType::Acc, float, 64, 64> l0c;\nTASSIGN(ub,  0x0);    // 8 KB / 192 KB UB\nTASSIGN(l0c, 0x0);    // 16 KB / 128 KB L0C`,
        vpto: `// A3 VPTO (VPTOUbOps): PlanMemory 在 192KB UB 内规划静态偏移，直接作为 pto.ub.* 操作数地址`
      },
      a5: {
        operands: '除 A3 全部 `loc` 外，A5 扩容 UB 至 **256 KB**、L0C 至 **256 KB**、BT/FP 至 **4 KB**，并新增 `loc=scale_left` / `loc=scale_right`（各 4 KB，存 E8M0）。',
        semantics: 'A5 上 `PlanMemory` 管理更大片上空间；AIV 256 KB UB 中最多 128 KB 可复用为 SIMT DCache，向量计算在 `vecscope` 内加载到 32×256B VReg 减少 UB 临时 Tile 需求。',
        rules: [
          'A5 UB 达 **256 KB（8BG×2×16KB）**、L0C 翻倍至 **256 KB**，支持更大输出分块与双缓冲',
          '新增 `loc=scale_left` / `loc=scale_right`（各 4 KB）专供 `tmatmul.mx` 的 `f8E8M0FNU` 缩放因子',
          '开启 SIMT DCache 时需扣除已划分容量（≤128 KB），避免 UB 越界'
        ],
        tip: 'A5 的 256 KB L0C 允许 128×128×FP32 双缓冲同时驻留，且 32-VReg 融合使多数向量算子无需在 UB 中开辟大量中间缓冲。',
        module: `module attributes {"pto.device-spec" = "Ascend950PR"} {\n  func.func @demo_alloc_a5() {\n    // A5: UB=256KB, L0C=256KB, BT=4KB, FP=4KB, 新增 ScaleL/R=4KB\n    %ub  = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=f32, rows=64, cols=64, v_row=64, v_col=64, blayout=row_major, slayout=none_box, fractal=512, pad=0>\n    %sa  = pto.alloc_tile : !pto.tile_buf<loc=scale_left, dtype=f8E8M0FNU, rows=64, cols=4, v_row=64, v_col=4, blayout=row_major, slayout=none_box, fractal=512, pad=0>\n    %l0c = pto.alloc_tile : !pto.tile_buf<loc=acc, dtype=f32, rows=128, cols=128, v_row=128, v_col=128, blayout=col_major, slayout=row_major, fractal=1024, pad=0>\n    return\n  }\n}`,
        cpp: `// Ascend A5 EmitC (--pto-arch=a5 / UB=256KB, L0C=256KB, ScaleL=4KB)\nTile<TileType::Vec, float, 64, 64, BLayout::RowMajor> ub;\nTile<TileType::ScaleLeft, uint8_t, 64, 4> sa;\nTile<TileType::Acc, float, 128, 128> l0c;\nTASSIGN(ub, 0x0); TASSIGN(sa, 0x0); TASSIGN(l0c, 0x0);`,
        vpto: `// A5 VPTO: PlanMemory 在 256KB UB 分配偏移，经 tile_buf_addr 喂给 vlds/vsts 进入 32×256B VReg`
      }
    },

    alloc_multi_tile: {
      diffSummary: 'A3 双缓冲须配 8-EventID（含循环 Prime/Drain）；A5 可直接搭配 32-Slot BufID 无锁轮转',
      a3: {
        semantics: 'A3 上在 192 KB UB / 512 KB L1 中预留 N 份槽位实现 Ping-Pong，但受限于无硬件 BufID，必须由 InsertSync 分配交替 `EVENT_ID0/1` 并插入循环前 Prime 与循环后 Drain 保护跨迭代 WAR。',
        rules: [
          'A3 UB 仅 192 KB，开启 `depth=2` 双缓冲时单个 Tile 尺寸需相应折半',
          '跨迭代 WAR 依赖通过 `set_flag/wait_flag`（最多 8 个 EventID）维护',
          '相邻迭代槽位切换通过 `i % 2` 索引 `multi_tile_get`'
        ],
        tip: 'A3 上每对流水线仅 8 个 EventID，多张量同时双缓冲时注意控制槽位总数避免事件冲突。',
        cpp: `// Ascend A3: 双缓冲 + EventID0/1 交替同步\nTile<TileType::Vec, half, 32, 64> mt[2];\nTASSIGN(mt[0], 0x0); TASSIGN(mt[1], 0x1000);\n// 循环外 Prime WAR EventID，循环内交替 wait_flag/set_flag`,
        vpto: `// A3 VPTO: 静态双槽 UB 偏移表 + EventID 交替保护`
      },
      a5: {
        semantics: 'A5 上 UB 扩容至 256 KB 且内置 32 个硬件 BufID 令牌：配合 `--enable-bufid-sync`，双缓冲/多缓冲槽位通过 `get_buf`/`rls_buf` 自动闭环 RAW+WAR，无需繁琐的循环 Prime/Drain。',
        rules: [
          'A5 UB 达 256 KB、L0C 达 256 KB，可轻松支撑更大双缓冲甚至三缓冲（depth=3）',
          '开启 `--enable-bufid-sync` 后每个缓冲槽绑定独立硬件 BufID（0..31），消除假依赖',
          '无循环 Peeling/Prime/Drain 代码膨胀'
        ],
        tip: '在 A5 上组合 `alloc_multi_tile` + `--enable-bufid-sync` 是隐藏 MTE2/MTE1 延迟最干净的工程写法。',
        cpp: `// Ascend A5: 双缓冲 + 32-Slot 硬件 BufID 无锁轮转\nTile<TileType::Vec, half, 32, 64> mt[2];\nTASSIGN(mt[0], 0x0); TASSIGN(mt[1], 0x1000);\n// MTE2: get_buf(id) -> TLOAD -> rls_buf(id); V: get_buf(id) -> Compute -> rls_buf(id)`,
        vpto: `// A5 VPTO: 静态偏移表 + 硬件 BufID / VecScopeMemBar 协同`
      }
    },

    // ---- 2. DMA & Data Movement ----
    tload: {
      diffSummary: 'A3 保留 GM→L0A/B 直连且无硬件 pad=max/min；A5 统一走 L2→L1/UB，新增硬件 pad=0/max/min、大 stride 与 FP8/FP4',
      a3: {
        operands: '输入：`ins(%src : !pto.tensor_view | !pto.partition_tensor_view)`；输出：`outs(%dst : !pto.tile_buf<loc=vec|mat|left|right>)`（支持 `f32`/`f16`/`bf16`/`i32`/`i16`/`i8`）。',
        semantics: 'A3 `PIPE_MTE2` 支持 GM/L2→UB（行主序）、GM/L2→L1（随路 ND→NZ），并保留了 GM/L2 经 MTE2 直达 L0A/L0B 通路；完成后须 `set_flag(MTE2→V/MTE1)`。',
        rules: [
          'A3 不支持硬件 `pad=max/min` 自动极值填充，尾块归约前须手动加 `pto.tfillpad`',
          'A3 不支持 `f8E4M3FN` / `f8E5M2` / `f4E2M1` / `f8E8M0FNU` 低比特微缩放类型',
          '异步搬运完成后须插 `set_flag/wait_flag(MTE2→V/MTE1)`（8 EventID 之一）'
        ],
        tip: '虽然 A3 硬件保留了 GM 直连 L0A/L0B，但为保持 A3/A5 可移植性，建议矩阵始终经 GM → L1 → L0A/L0B。',
        module: `module attributes {"pto.device-spec" = "Ascend910B3"} {\n  func.func @demo_tload_a3(%ptr: !pto.ptr<f16>) attributes {pto.kernel_kind = #pto.kernel_kind<vector>} {\n    %v = pto.make_tensor_view %ptr, shape = [32, 64] strides = [64, 1] : !pto.tensor_view<32x64xf16>\n    %ub = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=f16, rows=32, cols=64, v_row=32, v_col=64, blayout=row_major, slayout=none_box, fractal=512, pad=0>\n    pto.tload ins(%v : !pto.tensor_view<32x64xf16>) outs(%ub : !pto.tile_buf<loc=vec, dtype=f16, rows=32, cols=64, v_row=32, v_col=64, blayout=row_major, slayout=none_box, fractal=512, pad=0>)\n    // InsertSync(A3): set_flag/wait_flag<PIPE_MTE2, PIPE_V, EVENT_ID0>\n    return\n  }\n}`,
        cpp: `// Ascend A3 EmitC (dav-c220)\nTLOAD(ub, v); // PIPE_MTE2: GM -> 192KB UB\nset_flag(PIPE_MTE2, PIPE_V, EVENT_ID0);\nwait_flag(PIPE_MTE2, PIPE_V, EVENT_ID0);`,
        vpto: `// A3 VPTO (--pto-arch=a3): copy_gm_to_ubuf (UB) / copy_gm_to_cbuf_multi_nd2nz (L1)`
      },
      a5: {
        operands: '输入：`ins(%src : !pto.tensor_view | !pto.partition_tensor_view)`；输出：`outs(%dst : !pto.tile_buf<loc=vec|mat>)`（新增 `f8E4M3FN`/`f8E5M2`/`f4E2M1`/`f8E8M0FNU`）。',
        semantics: 'A5 取消了 GM 直连 L0A/L0B，统一走 L2→L1（再经 MTE1 进 L0A/L0B/ScaleL/R）或 L2→UB；原生支持硬件 `pad=0/max/min` 自动尾块填充、大跨度 `gstride > uint16max` 与 `BufID` 同步。',
        rules: [
          'A5 矩阵数据必须先 `tload` 进 L1 (`loc=mat`)，不可直接 `tload` 到 L0A/L0B',
          '原生支持 `pad=0/max/min` 边界自动填充与 `gstride > 65535` 超大步长',
          '配合 `--enable-bufid-sync` 使用 `get_buf`/`rls_buf` 实现零 Prime/Drain 无锁轮转'
        ],
        tip: '在 A5 上开启硬件 `pad=min`（填 `-∞`）或 `pad=0` 可直接省去一次独立 `tfillpad` 向量指令。',
        module: `module attributes {"pto.device-spec" = "Ascend950PR"} {\n  func.func @demo_tload_a5(%ptr: !pto.ptr<f8E4M3FN>) attributes {pto.kernel_kind = #pto.kernel_kind<cube>} {\n    %v = pto.make_tensor_view %ptr, shape = [64, 128] strides = [128, 1] : !pto.tensor_view<64x128xf8E4M3FN>\n    %l1 = pto.alloc_tile : !pto.tile_buf<loc=mat, dtype=f8E4M3FN, rows=64, cols=128, v_row=64, v_col=128, blayout=col_major, slayout=row_major, fractal=512, pad=0>\n    pto.tload ins(%v : !pto.tensor_view<64x128xf8E4M3FN>) outs(%l1 : !pto.tile_buf<loc=mat, dtype=f8E4M3FN, rows=64, cols=128, v_row=64, v_col=128, blayout=col_major, slayout=row_major, fractal=512, pad=0>)\n    return\n  }\n}`,
        cpp: `// Ascend A5 EmitC (dav-c310 · 统一经 L2->L1/UB · 支持 FP8 & BufID)\nget_buf(PIPE_MTE2, 0);\nTLOAD(l1, v); // 支持 pad=0/max/min 与超大 gstride\nrls_buf(PIPE_MTE2, 0);`,
        vpto: `// A5 VPTO (--pto-arch=a5): pto.vpto.mte_gm_ub / pto.vpto.mte_gm_l1 (配合 VecScopeMemBar)`
      }
    },

    tstore: {
      diffSummary: 'A3 L0C 仅能写回 GM/L1（FP Buffer 2KB）；A5 FixPipe 扩容 FP Buffer 至 4KB 并打通 L0C→UB 直通（见 tmov/TPipe）',
      a3: {
        semantics: 'A3 上 UB→GM 走 `PIPE_MTE3`（需 `EventID(V→MTE3)`）；L0C→GM 走 `PIPE_FIX`（FixPipe，配 2 KB FP Buffer 随路量化与 NZ→ND，Unit Flag 握手）。注意 A3 跨核 CV Mix 算子因无 L0C→UB 直通，不得不经 `tstore` 写 GM RingFIFO（L2G2L）。',
        rules: [
          'A3 UB 写出前须 `wait_flag(V→MTE3)`，写完须反向 `set_flag(MTE3→MTE2)` 归还 UB 槽位（WAR）',
          'A3 FixPipe 随路量化参数缓存（FP Buffer）容量为 **2 KB**',
          '支持按 `valid_shape` 裁剪尾块写出，避免踩踏 GM 越界区域'
        ],
        tip: '在 A3 FlashAttention 中，`tstore(l0c → gm_fifo)` 是 L2G2L 必经之路；迁移到 A5 后可改用片上直通彻底消除这次 GM 写出。',
        cpp: `// Ascend A3 EmitC\nwait_flag(PIPE_V, PIPE_MTE3, EVENT_ID1);\nTSTORE(v, ub); // PIPE_MTE3: 192KB UB -> GM\nset_flag(PIPE_MTE3, PIPE_MTE2, EVENT_ID2); // 显式 WAR 归还 UB`,
        vpto: `// A3 VPTO: copy_ubuf_to_gm (MTE3) / copy_matrix_cc_to_gm (FixPipe)`
      },
      a5: {
        semantics: 'A5 上 UB→GM 走 `PIPE_MTE3`（支持 `BufID` 自动 WAR + `continuous-short-store-membar` 保护）；L0C→GM 走 `PIPE_FIX`（FP Buffer 翻倍至 **4 KB**，支持 FP8/BF16/INT8 随路转换与 ReLU）。',
        rules: [
          'A5 FixPipe FP Buffer 扩容至 **4 KB**，支持更大 N 分块单次随路量化',
          'VPTO 路径针对连续短行写出自动插入 `continuous-short-store-membar` 保序',
          '若下游是同核组 AIV（如 FlashAttention），优先走片上 `tmov`/`TPipe` (L0C→UB) 免写 GM'
        ],
        tip: '在 A5 上开启 `--enable-bufid-sync` 后，`tstore` 结束调用 `rls_buf` 即自动完成对下轮 `tload` 的 WAR 放行。',
        cpp: `// Ascend A5 EmitC (BufID 自动闭环 WAR)\nget_buf(PIPE_MTE3, 0);\nTSTORE(v, ub); // PIPE_MTE3: 256KB UB -> GM (L0C->GM 走 4KB FP FixPipe)\nrls_buf(PIPE_MTE3, 0);`,
        vpto: `// A5 VPTO: pto.vpto.mte_ub_gm (出口自动插 vpto.membar) 或 pto.vpto.mte_l0c_gm`
      }
    },

    tmov: {
      diffSummary: 'A3 无 L0C→UB 直通与 UB→L1 回流（也不含 MX E8M0 X→ZZ）；A5 完整打通 L0C→UB / UB→L1 双向 L2L 直通与 MX 布局转换',
      a3: {
        operands: '输入：`ins(%src : !pto.tile_buf)`；输出：`outs(%dst : !pto.tile_buf)`。A3 合法路径：`L1→L0A/L0B/BT (MTE1)`、`L0C→L1 (FixPipe)`、`UB→UB (V)`。',
        semantics: 'A3 上承担 AIC 片内 `L1(NZ)→L0A(ZZ)/L0B(ZN)/BT`（`PIPE_MTE1`）、`L0C→L1`（`PIPE_FIX`）及 AIV 内 `UB→UB` 拷贝。**A3 硬件不支持 `L0C→UB` 与 `UB→L1` 片上直通**。',
        rules: [
          'A3 **禁止** `tmov` 从 `acc`(L0C) 直接搬向 `vec`(UB)，也**禁止** `vec`(UB) 直接搬向 `mat`(L1)',
          'A3 无 `scale_left`/`scale_right` 缓存，不支持 MX 指数 `X→ZZ` 布局转换',
          'L1→L0A/L0B 后必须同步 `MTE1→M`（EventID）才能启动 Cube'
        ],
        tip: '在 A3 上做 AIC↔AIV 跨核数据交换（如 FlashAttention）不能用 `tmov(l0c→ub)`，只能经 `tstore` 写 GM RingFIFO 再由 AIV `tload`（L2G2L）。',
        module: `module attributes {"pto.device-spec" = "Ascend910B3"} {\n  func.func @demo_tmov_a3() attributes {pto.kernel_kind = #pto.kernel_kind<cube>} {\n    // A3 合法片内搬运: L1(NZ) -> L0A(ZZ) [PIPE_MTE1]\n    %l1 = pto.alloc_tile : !pto.tile_buf<loc=mat, dtype=f16, rows=64, cols=64, v_row=64, v_col=64, blayout=col_major, slayout=row_major, fractal=512, pad=0>\n    %l0a = pto.alloc_tile : !pto.tile_buf<loc=left, dtype=f16, rows=64, cols=64, v_row=64, v_col=64, blayout=row_major, slayout=row_major, fractal=512, pad=0>\n    pto.tmov ins(%l1 : !pto.tile_buf<loc=mat, dtype=f16, rows=64, cols=64, v_row=64, v_col=64, blayout=col_major, slayout=row_major, fractal=512, pad=0>)\n             outs(%l0a : !pto.tile_buf<loc=left, dtype=f16, rows=64, cols=64, v_row=64, v_col=64, blayout=row_major, slayout=row_major, fractal=512, pad=0>)\n    return\n  }\n}`,
        cpp: `// Ascend A3 EmitC: L1(NZ) -> L0A(ZZ) (无 L0C->UB / UB->L1 直通)\nTMOV(l0a, l1); // PIPE_MTE1\nset_flag(PIPE_MTE1, PIPE_M, EVENT_ID1);`,
        vpto: `// A3 VPTO: load_cbuf_to_ca / load_cbuf_to_cb (MTE1) 或 UB 内搬运`
      },
      a5: {
        operands: '输入/输出 `!pto.tile_buf`。A5 除 A3 全通路外，**新增 `L0C→UB`（FixPipe Dual SplitM/N）、`UB→L1`（ND→NZ 回流）、`L1→ScaleL/R` 与 MX 指数 `X→ZZ`**。',
        semantics: 'A5 彻底打通 AIC↔AIV 双向片上直通（L2L，0 次 GM 往返），并支持把 `tquant.mx` 产出的 E8M0 缩放矩阵经独立 `tmov` 转为 `ZZ` 分形后送入 `ScaleL`/`ScaleR`。',
        rules: [
          'A5 支持 `L0C→UB`（PIPE_FIX 直通至 AIV0/AIV1）与 `UB→L1`（MTE3 随路 ND→NZ 回流 AIC）',
          'A5 支持将 `f8E8M0FNU` 缩放块经 `tmov` 完成 `X→ZZ` 重排并经 MTE1 载入 `ScaleL`/`ScaleR`',
          '恒等无意义 `tmov` 会在 `PTORemoveIdentityTMov` Pass 中自动消除'
        ],
        tip: '在 A5 FlashAttention 中，`L0C→UB` 与 `UB→L1` 片上直通配 SC 信号量可直接省去每轮 2 次 HBM 往返。',
        module: `module attributes {"pto.device-spec" = "Ascend950PR"} {\n  func.func @demo_tmov_a5() attributes {pto.kernel_kind = #pto.kernel_kind<cube>} {\n    // A5 新增通路示例: L0C(acc) -> UB(vec) 片上直通 (0 GM 往返!)\n    %l0c = pto.alloc_tile : !pto.tile_buf<loc=acc, dtype=f32, rows=64, cols=64, v_row=64, v_col=64, blayout=col_major, slayout=row_major, fractal=1024, pad=0>\n    %ub  = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=f32, rows=64, cols=64, v_row=64, v_col=64, blayout=row_major, slayout=none_box, fractal=512, pad=0>\n    pto.tmov ins(%l0c : !pto.tile_buf<loc=acc, dtype=f32, rows=64, cols=64, v_row=64, v_col=64, blayout=col_major, slayout=row_major, fractal=1024, pad=0>)\n             outs(%ub  : !pto.tile_buf<loc=vec, dtype=f32, rows=64, cols=64, v_row=64, v_col=64, blayout=row_major, slayout=none_box, fractal=512, pad=0>)\n    return\n  }\n}`,
        cpp: `// Ascend A5 EmitC: 支持 L1->L0A/Scale、L0C->UB 片上直通、UB->L1 回流\nTMOV_FP(ub, l0c); // PIPE_FIX: A5 L0C -> UB 直通 (Dual SplitM/N)`,
        vpto: `// A5 VPTO: pto.vpto.mte_l1_l0a / mte_l0c_ub (L2L) / mte_ub_l1 / VMI layout copy`
      }
    },

    tfillpad: {
      diffSummary: 'A3 仅支持 UB (loc=vec) 向量填充；A5 同时支持 vec 与同构 mat (L1) 重载及硬件 tload 随路 pad',
      a3: {
        operands: '输入/输出均为 `loc=vec` (192KB UB) 的 `!pto.tile_buf` + 填充值（`0`/`-inf`/`+inf`/自定义标量）。',
        semantics: 'A3 上因 `tload` 缺少硬件 `pad=max/min`，尾块归约（`trowsum`/`trowmax`）前必须显式在 `PIPE_V` 调用 `tfillpad` 清理无效尾槽，并插入 `pipe_barrier(PIPE_V)` 后再归约。',
        rules: [
          'A3 仅支持 UB (`loc=vec`) 尾块清理，不支持 L1 (`loc=mat`) 填充重载',
          '归约前须按数学幺元选值：Sum 填 `0.0`、Max 填 `-∞`、Min 填 `+∞`',
          'A3 同管道紧接归约算子时须插 `pipe_barrier(PIPE_V)`'
        ],
        tip: 'A3 上忘记 `tfillpad` 是尾块精度抖动第一大元凶，因为 PlanMemory 复用后的 UB 尾槽常残留旧 NaN 或大值。'
      },
      a5: {
        operands: '支持 `loc=vec` (256KB UB) 以及同构 `loc=mat` (L1) 重载（`12-fill-and-padding-ops.md`）。',
        semantics: 'A5 上 `tfillpad` 在 32×256B VReg / Mask 机制下高效完成尾槽覆盖；若仅需填 `0`/`min`/`max`，甚至可直接交给 A5 `tload` 的硬件 `pad` 属性随路完成。',
        rules: [
          'A5 原地与展开路径支持 `vec`，常规降级还额外支持同构 `mat` 重载',
          '若数据刚从 GM 搬入，可优先用 A5 `tload` 硬件 `pad=0/min/max` 省去单独 `tfillpad`',
          'VPTO 路径可结合 `!pto.vmi.mask` 避免无效通道参与计算'
        ],
        tip: 'A5 写 Softmax 尾块时，如果 `tload` 已设 `pad=min`，就无需再额外调一次 `tfillpad`。'
      }
    },

    // ---- 3. Reductions (Exact 06-reduction-ops.md A2/A3 %tmp vs A5 VCG & i8/ui8!) ----
    trowsum: {
      diffSummary: 'A3 必须分配真实 UB %tmp 做多轮 UB-to-UB 树形归约 + pipe_barrier；A5 %tmp 仅为兼容占位，在 32-VReg 内用 vcgadd 一步折叠',
      a3: {
        operands: '输入：`ins(%src, %tmp : !pto.tile_buf<vec>, !pto.tile_buf<vec>)`（**A3 必须提供真实有效 UB `%tmp` 工作区**）；输出：`outs(%dst : !pto.tile_buf<vec, Rx1>)`。',
        semantics: 'A3 无 VReg 寄存器文件，必须借助 `%tmp` 在 192 KB UB 中执行多轮 UB-to-UB 块折半累加（repeat + stride），每步中间结果落 UB 并受 `pipe_barrier(PIPE_V)` 保序。',
        rules: [
          'A3 要求 `%tmp` 占用真实 UB 空间（通常与 `%src` 同尺寸），计入 192 KB UB 峰值',
          'A3 支持 `f32`/`f16`（不支持 `bf16` 原生直接累加，须先 `tcvt` 转 `f32`）',
          '紧邻下游 `trowexpanddiv` 前须插 `pipe_barrier(PIPE_V)`'
        ],
        tip: '在 A3 上核算 UB 峰值时千万别漏算 `trowsum` 所需的 `%tmp` Tile！',
        module: `module attributes {"pto.device-spec" = "Ascend910B3"} {\n  func.func @demo_trowsum_a3() attributes {pto.kernel_kind = #pto.kernel_kind<vector>} {\n    %src = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=f32, rows=32, cols=64, v_row=32, v_col=64, blayout=row_major, slayout=none_box, fractal=512, pad=0>\n    %tmp = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=f32, rows=32, cols=64, v_row=32, v_col=64, blayout=row_major, slayout=none_box, fractal=512, pad=0>\n    %dst = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=f32, rows=32, cols=1, v_row=32, v_col=1, blayout=row_major, slayout=none_box, fractal=512, pad=0>\n    // A3 真实消耗 %tmp 做 UB-to-UB 树形归约\n    pto.trowsum ins(%src, %tmp : !pto.tile_buf<loc=vec, dtype=f32, rows=32, cols=64, v_row=32, v_col=64, blayout=row_major, slayout=none_box, fractal=512, pad=0>, !pto.tile_buf<loc=vec, dtype=f32, rows=32, cols=64, v_row=32, v_col=64, blayout=row_major, slayout=none_box, fractal=512, pad=0>) outs(%dst : !pto.tile_buf<loc=vec, dtype=f32, rows=32, cols=1, v_row=32, v_col=1, blayout=row_major, slayout=none_box, fractal=512, pad=0>)\n    return\n  }\n}`,
        cpp: `// Ascend A3 EmitC: 真实占用 UB tmp 缓冲 + UB-to-UB 折半累加\nTROWSUM(dst, src, tmp); // 192KB UB 内读写 tmp\npipe_barrier(PIPE_V);`,
        vpto: `// A3 VPTO (--pto-arch=a3): 降级为 pto.ub.* 块归约指令，真实读写 UB tmp`
      },
      a5: {
        operands: '输入：`ins(%src, %tmp)`（**A5 中 `%tmp` 仅作跨代际接口兼容占位，TileLib 模板不实际占用 UB 读写**）；输出：`outs(%dst)`。',
        semantics: 'A5 将行数据载入 256B VReg 后，直接调用硬件 32B VCG 组归约指令 `vcgadd` 在寄存器堆内完成折叠，无需中间写回 UB，可与上游 `texp` / 下游 `trowexpanddiv` 深度融合在同一个 `vecscope` 内。',
        rules: [
          'A5 保留 `%tmp` 参数仅为了与 A2/A3 保持同一份 `.pto` IR 签名，实际不触发 `%tmp` UB 访存',
          '在 VReg 内利用 8×32B VCG (`vcgadd`) 折叠，免除 `pipe_barrier(PIPE_V)`',
          'VPTO 路径可与 `vmi.group_reduce` + `vmi.group_broadcast` 零重排衔接'
        ],
        tip: '在 A5 上把 `texp → trowsum → trowexpanddiv` 放进同一 `vecscope` 融合链，可省去整块中间张量的 UB 往返！',
        module: `module attributes {"pto.device-spec" = "Ascend950PR"} {\n  func.func @demo_trowsum_a5() attributes {pto.kernel_kind = #pto.kernel_kind<vector>} {\n    %src = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=f32, rows=32, cols=64, v_row=32, v_col=64, blayout=row_major, slayout=none_box, fractal=512, pad=0>\n    %tmp = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=f32, rows=32, cols=64, v_row=32, v_col=64, blayout=row_major, slayout=none_box, fractal=512, pad=0>\n    %dst = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=f32, rows=32, cols=1, v_row=32, v_col=1, blayout=row_major, slayout=none_box, fractal=512, pad=0>\n    // A5: %tmp 仅跨代际兼容占位，底层在 32×256B VReg 中用 vcgadd 归约\n    pto.trowsum ins(%src, %tmp : !pto.tile_buf<loc=vec, dtype=f32, rows=32, cols=64, v_row=32, v_col=64, blayout=row_major, slayout=none_box, fractal=512, pad=0>, !pto.tile_buf<loc=vec, dtype=f32, rows=32, cols=64, v_row=32, v_col=64, blayout=row_major, slayout=none_box, fractal=512, pad=0>) outs(%dst : !pto.tile_buf<loc=vec, dtype=f32, rows=32, cols=1, v_row=32, v_col=1, blayout=row_major, slayout=none_box, fractal=512, pad=0>)\n    return\n  }\n}`,
        cpp: `// Ascend A5 EmitC: 32×256B VReg + 硬件 vcgadd 折叠 (%tmp 为兼容占位)\nTROWSUM(dst, src, tmp); // 零中间 UB 写回`,
        vpto: `// A5 VPTO (--pto-arch=a5): vlds -> pto.vmi.group_reduce (pto.vpto.vcgadd) -> vsts`
      }
    },

    trowmax: {
      diffSummary: 'A3 须真实 %tmp 且仅支持浮点；A5 %tmp 仅为兼容占位，在 VReg 内走 vcgmax 并新增支持 i8/si8/ui8 整数输入',
      a3: {
        operands: '输入：`ins(%src, %tmp)`（**A3 须真实 UB `%tmp` 工作区**，dtype 支持 `f32`/`f16`）；输出：`outs(%dst : Rx1)`。',
        semantics: 'A3 在 192 KB UB 中用 `%tmp` 执行多轮 UB-to-UB 归约求行最大值，结束后须 `pipe_barrier(PIPE_V)` 再喂给 `trowexpandsub`。',
        rules: [
          'A3 真实消耗 `%tmp` UB 空间，且不支持 8-bit 整数 (`i8`/`ui8`) 直接行最大归约',
          '非对齐尾块归约前必须先 `tfillpad` 填 `-∞`（不可填 `0`！）',
          '与下游 `trowexpandsub` 之间须插 `pipe_barrier(PIPE_V)`'
        ],
        tip: 'A3 Softmax 必须严格保证 `tfillpad(-inf) → pipe_barrier(V) → trowmax → pipe_barrier(V) → trowexpandsub`。',
        cpp: `// Ascend A3 EmitC: 真实读写 UB tmp + pipe_barrier\nTROWMAX(dst, src, tmp);\npipe_barrier(PIPE_V);`,
        vpto: `// A3 VPTO: pto.ub.* UB-to-UB 块最大值归约（使用 %tmp）`
      },
      a5: {
        operands: '输入：`ins(%src, %tmp)`（`%tmp` 仅兼容占位；**A5 额外支持 `i8`/`si8`/`ui8` 8-bit 整数输入**）；输出：`outs(%dst : Rx1)`。',
        semantics: 'A5 在 32×256B VReg 内经硬件 `vcgmax` 折叠；对于 8-bit 整数输入，A5 TileLib 模板无损宽化到 16-bit 归约后再落盘（`06-reduction-ops.md`）。',
        rules: [
          'A5 额外接受 `i8`/`si8`/`ui8` 源 Tile（硬件模板无损宽化至 16-bit 执行向量归约）',
          '`%tmp` 仅作跨代际兼容占位，不实际消耗 UB 带宽',
          '与下游 `trowexpandsub`/`trowexpandexpdif` 在 VReg 内直接融合，免 `pipe_barrier`'
        ],
        tip: 'A5 上做 Per-Row 量化统计 absmax 时，配合 `i8` 支持与 VReg `vcgmax` 吞吐远超 A3。',
        cpp: `// Ascend A5 EmitC: VReg vcgmax（支持 f32/f16/bf16 及新增 i8/ui8）\nTROWMAX(dst, src, tmp); // %tmp 为占位符，零中间 UB 往返`,
        vpto: `// A5 VPTO: vlds -> pto.vmi.group_reduce<max> (vcgmax) -> 驻留 VReg 供后续融合`
      }
    },

    trowmin: {
      diffSummary: 'A3 须真实 %tmp；A5 %tmp 为占位符，走 VReg vcgmin 并额外支持 i8/si8/ui8 整数源 Tile',
      a3: {
        operands: '输入：`ins(%src, %tmp)`（A3 真实消耗 `%tmp` UB 缓冲，支持 `f32`/`f16`）；输出：`outs(%dst : Rx1)`。',
        semantics: 'A3 在 192 KB UB 中用 `%tmp` 做多轮 UB-to-UB 最小值折叠，归约前尾块须 `tfillpad(+∞)`。',
        rules: ['A3 真实使用 `%tmp` 工作区，不支持 `i8`/`ui8` 输入', '尾块归约前必须填充 `+∞`', '相邻向量算子间须插 `pipe_barrier(PIPE_V)`'],
        tip: '注意求最小值时尾块填充安全值是 `+∞`（或 dtype 最大值），切勿误填 `0`。',
        cpp: `// Ascend A3 EmitC\nTROWMIN(dst, src, tmp);\npipe_barrier(PIPE_V);`,
        vpto: `// A3 VPTO: pto.ub.* UB-to-UB 块最小值归约`
      },
      a5: {
        operands: '输入：`ins(%src, %tmp)`（`%tmp` 兼容占位；**A5 新增支持 `i8`/`si8`/`ui8`**）；输出：`outs(%dst : Rx1)`。',
        semantics: 'A5 在 256B VReg 内经 `vcgmin` 折叠，8-bit 整数由 TileLib 无损宽化至 16-bit 归约。',
        rules: ['A5 新增 `i8`/`si8`/`ui8` 支持', '`%tmp` 仅跨代际兼容占位，零 UB 临时写回', '可在 `vecscope` 内与后续算子直接融合'],
        tip: '在 A5 上可直接将 `trowmin` 与后续非对称量化 `zero_point` 计算留在 VReg 中完成。',
        cpp: `// Ascend A5 EmitC: VReg vcgmin (支持 f32/f16/bf16/i8/ui8)\nTROWMIN(dst, src, tmp);`,
        vpto: `// A5 VPTO: vlds -> pto.vmi.group_reduce<min> (vcgmin)`
      }
    },

    tpartadd: {
      diffSummary: 'A3 须手动初始化未覆盖目标区；A5 模板对局部归约（partmax/min/add）自动以幺元初始化未覆盖区域',
      a3: {
        semantics: 'A3 在 UB-to-UB 模式下按固定步长做局部块归约，调用前需确保目标 Tile 未覆盖区域不含脏数据。',
        rules: ['A3 须关注 UB 对齐与未覆盖目标区域初始化', '同管道紧接后续消费指令须 `pipe_barrier(PIPE_V)`'],
        tip: 'A3 上做局部归约前建议先清零或填极值初始化目标缓冲。'
      },
      a5: {
        semantics: 'A5 TileLib 模板在合并操作数前自动用对应类型极值/幺元初始化 `dst` 未覆盖区域（`07-partial-elementwise.md`），并在 VReg 中执行局部折叠。',
        rules: ['A5 自动以类型幺元初始化未覆盖 `dst` 区域，语义更安全', '在 32×256B VReg 中执行，减少 UB 端口争用'],
        tip: 'A5 上可直接用于 MoE/分组归约而无需额外全块清零步骤。'
      }
    },

    // ---- 4. Row/Col Broadcast & Expand (Exact 10-broadcast-and-expansion-ops.md!) ----
    trowexpandadd: {
      diffSummary: 'A3 须 %tmp 兼容工作区且不含 bf16/ui8/ui16/ui32；A5 新增 bf16/ui8/ui16/ui32 且在 VReg 内 vcgbcast 融合免 %tmp',
      a3: {
        operands: '输入：`ins(%src0, %src1[, %tmp])`（A3 支持 `f32`/`f16`/`i32`）；输出：`outs(%dst)`。',
        semantics: 'A3 上通过 UB-to-UB 行步进循环将每行 `src1[r,0]` 广播加到 `src0[r,:]`，每步读写 192 KB UB。',
        rules: ['A3 不支持 `bf16` / `ui8` / `ui16` / `ui32` 直接行广播加', '紧接上游归约或下游算子须插 `pipe_barrier(PIPE_V)`'],
        tip: 'A3 上若输入是 `bf16`，需先 `tcvt` 宽化至 `f32` 再执行 `trowexpandadd`。',
        cpp: `// Ascend A3 EmitC (UB-to-UB)\nTROWEXPANDADD(dst, src0, src1);\npipe_barrier(PIPE_V);`,
        vpto: `// A3 VPTO: pto.ub.* 行步进广播加`
      },
      a5: {
        operands: '输入：`ins(%src0, %src1[, %tmp])`（**A5 新增支持 `bf16`/`ui8`/`ui16`/`ui32`**，`%tmp` 可省略或作占位）；输出：`outs(%dst)`。',
        semantics: 'A5 将行标量载入 VReg 后经硬件 `vcgbcast` 广播并与 `src0` 直接寄存器相加，零中间 UB 写回。',
        rules: ['A5 新增匹配类型的 `bf16`/`ui8`/`ui16`/`ui32` 支持（`10-broadcast-and-expansion-ops.md`）', '在 `vecscope` 内与 `vmi.group_broadcast` 直接融合'],
        tip: 'A5 上支持直接对 `bf16` Tile 执行融合行广播加，省去前后类型转换。',
        cpp: `// Ascend A5 EmitC (支持 bf16/ui8/ui16/ui32 + VReg vcgbcast)\nTROWEXPANDADD(dst, src0, src1);`,
        vpto: `// A5 VPTO: vmi.group_broadcast (vcgbcast) + vadd 寄存器融合`
      }
    },

    trowexpandsub: {
      diffSummary: 'A3 支持 f32/f16/i32 (UB-to-UB)；A5 新增 bf16/ui8/ui16/ui32 且在 VReg 内与 trowmax/texp 全程融合',
      a3: {
        semantics: 'A3 Softmax 中紧接 `trowmax` 执行 `x - rowmax`，直接读写 192 KB UB，前后均须 `pipe_barrier(PIPE_V)`。',
        rules: ['A3 支持 `f32`/`f16`/`i32`（不含 `bf16`/`ui8`/`ui16`/`ui32`）', '前后紧接 `trowmax`/`texp` 须插 `pipe_barrier(PIPE_V)`'],
        tip: 'A3 上无法用 `trowexpandexpdif` 一步融合减法与指数，须拆分为 `trowexpandsub → pipe_barrier(V) → texp`。',
        cpp: `// Ascend A3 EmitC\nTROWEXPANDSUB(dst, src0, rmax);\npipe_barrier(PIPE_V);`,
        vpto: `// A3 VPTO: pto.ub.* UB-to-UB 行广播减`
      },
      a5: {
        semantics: 'A5 新增支持 `bf16`/`ui8`/`ui16`/`ui32`；在 32×256B VReg 内经 `vcgbcast` + `vsub` 执行，若后接 `texp` 更可直接替换为 A5 专属 `pto.trowexpandexpdif`。',
        rules: ['A5 新增 `bf16`/`ui8`/`ui16`/`ui32` 类型支持', '在 Softmax 场景可直接升级为单条 A5 融合算子 `pto.trowexpandexpdif`'],
        tip: 'A5 写 FlashAttention/Softmax 时优先用 `trowexpandexpdif` 一步完成 `exp(x - rowmax)`！',
        cpp: `// Ascend A5 EmitC (VReg vcgbcast + vsub，或直接用 TROWEXPANDEXPDIF)\nTROWEXPANDSUB(dst, src0, rmax);`,
        vpto: `// A5 VPTO: vmi.group_broadcast (vcgbcast) + vsub (零 UB 写回)`
      }
    },

    trowexpandmul: {
      diffSummary: 'A3 UB-to-UB (f32/f16/i32)；A5 新增 bf16/ui8/ui16/ui32 + VReg vcgbcast 融合',
      a3: {
        rules: ['A3 支持 `f32`/`f16`/`i32`（UB-to-UB 写回 192KB UB）', '前后同流依赖须插 `pipe_barrier(PIPE_V)`'],
        tip: 'A3 LayerNorm/RMSNorm 中 `x * inv_rms` 常以 `trowexpandmul` 实现，注意 `bf16` 需先升 `f32`。'
      },
      a5: {
        rules: ['A5 新增 `bf16`/`ui8`/`ui16`/`ui32` 原生支持', '32×256B VReg 内 `vcgbcast` + `vmul` 融合执行，零中间 UB 往返'],
        tip: 'A5 上可将 `trowsum → trsqrt → trowexpandmul` 整条 RMSNorm 链驻留 VReg 一次写回。'
      }
    },

    trowexpanddiv: {
      diffSummary: 'A3 须 %tmp 且不支持 bf16/ui8/ui16/ui32；A5 无需 %tmp 真实工作区，新增 bf16/ui8/ui16/ui32 且支持 fastmath 倒数乘优化',
      a3: {
        operands: '输入：`ins(%src0, %src1[, %tmp])`（A3 支持 `f32`/`f16`）；输出：`outs(%dst)`。',
        semantics: 'A3 上 UB-to-UB 逐行广播除法；在 Softmax 尾步常先对行和 `rsum` 求倒数 `trecip` 再转 `trowexpandmul` 以避开慢速除法并节省 `%tmp`。',
        rules: ['A3 不支持 `bf16`/`ui8`/`ui16`/`ui32` 广播除', 'UB-to-UB 执行前后须 `pipe_barrier(PIPE_V)`'],
        tip: 'A3 上对 1×R 行和先做 `trecip` 再用 `trowexpandmul` 通常比直接 `trowexpanddiv` 更快！',
        cpp: `// Ascend A3 EmitC\nTROWEXPANDDIV(dst, src0, rsum);\npipe_barrier(PIPE_V);`,
        vpto: `// A3 VPTO: pto.ub.* 逐行广播除法`
      },
      a5: {
        operands: '输入：`ins(%src0, %src1)`（**A5 无需 `%tmp`**，新增支持 `bf16`/`ui8`/`ui16`/`ui32`）；输出：`outs(%dst)`。',
        semantics: 'A5 TileLib 逐点展开与 `tdiv` 相同序列，无需 `%tmp` 暂存块（`10-broadcast-and-expansion-ops.md`），并在 VReg 内与 `vcgbcast` 融合。',
        rules: ['A5 无需 `%tmp` 工作区，新增 `bf16`/`ui8`/`ui16`/`ui32` 支持', 'VPTO 路径配合 `--vmi-fastmath=true` 自动优化为高精度倒数乘'],
        tip: 'A5 上 `trowexpanddiv` 可直接与上游 `trowsum` 驻留 VReg，零 UB 往返完成 Softmax 归一化。',
        cpp: `// Ascend A5 EmitC (无需 tmp · 支持 bf16/ui8/ui16/ui32)\nTROWEXPANDDIV(dst, src0, rsum);`,
        vpto: `// A5 VPTO: vcgbcast + vmi.divf (fastmath 倒数乘) 全程 VReg 执行`
      }
    },

    texpands: {
      diffSummary: 'A3 支持常规浮点/有符号整型标量填充；A5 新增 ui8/ui16/ui32 无符号整型并可直接常驻 VReg',
      a3: {
        rules: ['A3 标量直接写满 UB 目标 Tile（支持 `f32`/`f16`/`i32`/`i16`）', '后续同流读取须 `pipe_barrier(PIPE_V)`']
      },
      a5: {
        rules: ['A5 新增 `ui8`/`ui16`/`ui32` 标量广播填充支持（`10-broadcast-and-expansion-ops.md`）', 'VPTO 中常直接折叠为 `vmi.broadcast` (`vdup`) 驻留 VReg，且属低代价 Remat 候选']
      }
    },

    // ---- 5. Bitwise / Compare / Select (Exact 08 & 11 ISA specs!) ----
    txor: {
      diffSummary: 'A3 硬件无单指令 XOR，必须传真实 UB %tmp 拆解实现；A5 %tmp 仅为兼容占位，在 VReg 内直接异或',
      a3: {
        operands: '输入：`ins(%src0, %src1, %tmp)`（**A3 必须提供真实 UB `%tmp` 暂存块**）；输出：`outs(%dst)`。',
        semantics: 'A3 向量单元无单拍 UB-to-UB 异或指令，底层借 `%tmp` 拆解为按位与/或/非组合完成，额外消耗一份 UB 空间与中间 `pipe_barrier`。',
        rules: ['A3 必须分配并传入与输入同形的 `%tmp` UB Tile', '仅支持整型位宽（`i16`/`u16`/`i32`/`u32`）', '计入 192 KB UB 峰值占用'],
        tip: '看到 `pto.txor` 带第三个 `%tmp` 操作数别惊讶——正是为兼容 A2/A3 硬件的拆解暂存区！',
        module: `module attributes {"pto.device-spec" = "Ascend910B3"} {\n  func.func @demo_txor_a3() attributes {pto.kernel_kind = #pto.kernel_kind<vector>} {\n    %a = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=i16, rows=32, cols=32, v_row=32, v_col=32, blayout=row_major, slayout=none_box, fractal=512, pad=0>\n    %b = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=i16, rows=32, cols=32, v_row=32, v_col=32, blayout=row_major, slayout=none_box, fractal=512, pad=0>\n    %tmp = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=i16, rows=32, cols=32, v_row=32, v_col=32, blayout=row_major, slayout=none_box, fractal=512, pad=0>\n    %d = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=i16, rows=32, cols=32, v_row=32, v_col=32, blayout=row_major, slayout=none_box, fractal=512, pad=0>\n    // A3 真实使用 %tmp 做按位组合拆解\n    pto.txor ins(%a, %b, %tmp : !pto.tile_buf<loc=vec, dtype=i16, rows=32, cols=32, v_row=32, v_col=32, blayout=row_major, slayout=none_box, fractal=512, pad=0>, !pto.tile_buf<loc=vec, dtype=i16, rows=32, cols=32, v_row=32, v_col=32, blayout=row_major, slayout=none_box, fractal=512, pad=0>, !pto.tile_buf<loc=vec, dtype=i16, rows=32, cols=32, v_row=32, v_col=32, blayout=row_major, slayout=none_box, fractal=512, pad=0>) outs(%d : !pto.tile_buf<loc=vec, dtype=i16, rows=32, cols=32, v_row=32, v_col=32, blayout=row_major, slayout=none_box, fractal=512, pad=0>)\n    return\n  }\n}`,
        cpp: `// Ascend A3 EmitC: 真实消耗 UB tmp 拆解按位异或\nTXOR(d, a, b, tmp);`,
        vpto: `// A3 VPTO: UB-to-UB 按位指令序列（使用 %tmp）`
      },
      a5: {
        operands: '输入：`ins(%src0, %src1, %tmp)`（**A5 中 `%tmp` 仅为跨代际兼容占位，不实际写入 UB**）；输出：`outs(%dst)`。',
        semantics: 'A5 在 256B VReg 寄存器堆内直接完成按位异或，保留 `%tmp` 仅使同一份 Tile IR 无需修改即可在 A3/A5 通编（`08-bitwise-shift-ops.md`）。',
        rules: ['A5 `%tmp` 为无副作用兼容占位符，不产生额外 UB 读写', '直接运行于 256B VReg，可与相邻位运算无缝融合'],
        tip: '在 A5 上写跨代际核时保留 `%tmp` 参数即可，编译器不会为它浪费额外执行周期。',
        cpp: `// Ascend A5 EmitC: 256B VReg 原生按位异或（%tmp 为兼容占位）\nTXOR(d, a, b, tmp);`,
        vpto: `// A5 VPTO: vlds -> VReg 原生 vxor -> vsts（零 %tmp 开销）`
      }
    },

    tsel: {
      diffSummary: 'A3 须真实 %tmp 与 UB 压缩 bitmask；A5 %tmp 仅为占位，TileLib 特化于 i8 掩码与 7 个物理 Predicate 寄存器 P0..P6',
      a3: {
        operands: '输入：`ins(%mask, %src0, %src1, %tmp)`（**A3 需真实 `%tmp` 暂存块**，mask 为 UB 压缩位掩码）；输出：`outs(%dst)`。',
        semantics: 'A3 上从 UB 读取位掩码并借助 `%tmp` 在 192 KB UB 中完成条件选择写回，前后同流依赖须插 `pipe_barrier(PIPE_V)`。',
        rules: ['A3 必须提供真实 UB `%tmp` 工作区', '位掩码须由 `tcmp`/`tcmps` 按 1-bit/elem 紧凑生成并满足 32B 对齐', '注意与上游 `tcmp` 间的 `pipe_barrier(PIPE_V)`'],
        tip: 'A3 上 `tcmp → pipe_barrier(V) → tsel` 必须走 UB 中转掩码 Tile。',
        cpp: `// Ascend A3 EmitC: UB 位掩码 + 真实 tmp 工作区\nTSEL(dst, mask, src0, src1, tmp);\npipe_barrier(PIPE_V);`,
        vpto: `// A3 VPTO: pto.ub.* 条件选择（读 UB 位掩码）`
      },
      a5: {
        operands: '输入：`ins(%mask, %src0, %src1, %tmp)`（`%tmp` 仅跨代际占位；**A5 TileLib 模板特化 `i8` 掩码**，VPTO 直连 7 个物理 `!pto.mask` P0..P6）。',
        semantics: 'A5 在 `vecscope` 内可直接将 `tcmp` 结果保活在物理 Predicate 寄存器（P0..P6）中立即驱动 `vsel`，零 UB 掩码落地与 `%tmp` 消耗（`11-selection-ops.md`）。',
        rules: ['A5 TileLib 模板特化于 `i8` mask 元素类型，`%tmp` 仅作跨代际占位', '物理 Predicate 寄存器上限 **7 个（P0..P6）**，由 VPTOScheduler 自动控压', '与 `tcmp` 同处 `vecscope` 时零 UB 写回'],
        tip: 'A5 上如果单个融合块内条件选择太多（活跃 mask > 7），VPTOScheduler 会自动触发有界重算避免掩码溢出。',
        cpp: `// Ascend A5 EmitC: 物理 Predicate 寄存器 P0..P6（%tmp 为占位）\nTSEL(dst, mask, src0, src1, tmp);`,
        vpto: `// A5 VPTO: !pto.vmi.mask -> 物理 P0..P6 + VReg vsel（零 UB 掩码落地）`
      }
    },

    tsels: {
      diffSummary: 'A3 须真实 %tmp；A5 %tmp 仅为兼容占位，支持直接由物理 Predicate P0..P6 选标量',
      a3: {
        operands: '输入：`ins(%mask, %src, %tmp, %scalar)`（A3 真实消耗 `%tmp` UB 工作区）；输出：`outs(%dst)`。',
        rules: ['A3 须分配真实 `%tmp` UB 缓冲', '与 `tcmps` 配对时须插 `pipe_barrier(PIPE_V)`']
      },
      a5: {
        operands: '输入：`ins(%mask, %src, %tmp, %scalar)`（A5 `%tmp` 为兼容占位，特化 `i8` 掩码 / P0..P6）；输出：`outs(%dst)`。',
        rules: ['A5 `%tmp` 仅为兼容占位，零额外 UB 带宽', '常用于 A5 Softmax/ReLU 掩码置 `-∞` 或 `0` 并在 VReg 中直接融合']
      }
    },

    tcmp: {
      diffSummary: 'A3 比较位掩码必须落回 UB；A5 可直接停留在 7 个物理 Predicate 寄存器 (P0..P6) 供后续 vsel/compress 消费',
      a3: {
        semantics: 'A3 逐元素比较后将紧凑 bitmask（1 byte = 8 lanes）写回 UB Mask Tile，下游 `tsel` 再经 `pipe_barrier(PIPE_V)` 从 UB 读出。',
        rules: ['A3 输出必须写入 32B 对齐的 UB Mask Tile', '下游 `tsel` 前须 `pipe_barrier(PIPE_V)`']
      },
      a5: {
        semantics: 'A5 硬件内置 7 个物理 Predicate 寄存器（P0..P6）：在 `vecscope`/VPTO 路径下比较结果直接驻留 `!pto.mask` 寄存器，零 UB 写回即可驱动 `tsel` 或 `vmi.compress_store`。',
        rules: ['A5 同时活跃掩码数受限于 7 个硬件 Predicate 寄存器', '支持与数据 VReg 保持 `deinterleaved=2` 等一致布局避免多余重排']
      }
    },

    // ---- 6. Gather / Scatter / Transpose ----
    tgather: {
      diffSummary: 'A3 走 UB-to-UB 查表（无 vgather2）；A5 原生支持 256B VReg 硬件指令 pto.vpto.vgather2',
      a3: {
        semantics: 'A3 在 192 KB UB 内执行 UB-to-UB 索引收集（`a2a3-vpto-tgather.md` 明确指出 A2/A3 无 `vreg`/`vgather2` 硬件指令，绝不可走 A5 路径）。',
        rules: [
          'A3 无 `vgather2` 物理向量指令，采用 UB 字节偏移查表路径',
          '索引越界不会自动截断，须在调用前保证范围合法',
          '索引表与数据表均需驻留 192 KB UB'
        ],
        tip: 'A3 上做高频小表查表（LUT）时注意 192 KB UB 空间预算，必要时用 `tgatherb` 直接传预乘好的字节偏移。',
        cpp: `// Ascend A3 EmitC (UB-to-UB 查表，无 vgather2)\nTGATHER(dst, src, indices);`,
        vpto: `// A3 VPTO (--pto-arch=a3): A2/A3 UB Gather 路径（禁用 A5 vgather2）`
      },
      a5: {
        semantics: 'A5 硬件提供原生 256B VReg 查表指令 `vgather2`，在 256 KB UB 与 32-VReg 之间高速按索引聚集数据，延迟显著低于 A3。',
        rules: [
          'A5 降级为原生 `pto.vpto.vgather2` 硬件指令',
          'UB 容量达 256 KB，可容纳更大片上查表词表 / RoPE 缓存',
          '索引与数据可在 VReg 融合链内直接生成并消费'
        ],
        tip: 'A5 上 `vgather2` 与 `vmi.gather` 原生打通，适合 MoE 稀疏路由与片上 LUT 查表加速。',
        cpp: `// Ascend A5 EmitC / VPTO: 原生硬件 vgather2 指令\nTGATHER(dst, src, indices); // 底层发射 A5 vgather2`,
        vpto: `// A5 VPTO (--pto-arch=a5): pto.vmi.gather -> pto.vpto.vgather2`
      }
    },

    tgatherb: {
      diffSummary: 'A3 UB-to-UB 字节偏移查表；A5 硬件 vgather2 原生加速',
      a3: { rules: ['A3 直接按字节偏移（`elem_idx * sizeof(T)`）在 192KB UB 查表', '避免运行期重复乘法，但无 A5 `vgather2` 加速'] },
      a5: { rules: ['A5 映射至硬件 `vgather2` 字节偏移查表模式，配合 256KB UB 吞吐更高'] }
    },

    ttrans: {
      diffSummary: 'A3 须显式 %tmp 做 16×16 UB-to-UB 转置 + pipe_barrier；A5 利用 VReg 降低 UB 带宽并简化临时缓冲',
      a3: {
        operands: '输入：`ins(%src, %tmp)`（A3 需真实 UB `%tmp` 中转块）；输出：`outs(%dst)`。',
        semantics: 'A3 在 192 KB UB 内按 16×16 硬件子块执行 UB-to-UB 转置，对 UB 读写带宽消耗较大，前后同流依赖须 `pipe_barrier(PIPE_V)`。',
        rules: ['A3 需分配 `%tmp` 辅助块，宽高通常需为 16 的倍数', '前后同流须插 `pipe_barrier(PIPE_V)`']
      },
      a5: {
        operands: '输入：`ins(%src[, %tmp])`；输出：`outs(%dst)`（A5 支持 256KB UB + VReg 辅助转置）。',
        semantics: 'A5 借助 32×256B VReg 显著减少转置过程中的 UB 反复读写；若后续是 Cube 矩阵乘，更可直接依赖 MTE2/MTE1 的硬件分形布局转换替代软件转置。',
        rules: ['A5 256 KB UB 支持更大分块转置', '能用 `tload`/`tmov` 分形排布解决的转置优先硬件随路完成']
      }
    },

    // ---- 7. Type Conversion & Quantization ----
    tcvt: {
      diffSummary: 'A3 支持 f32/f16/bf16/i32/i16/i8 互转（UB-to-UB）；A5 新增 FP8 (E4M3FN/E5M2) 转换，VPTO 中窄化产出 lane_stride=2 并由 VMIPAT 规划 vpack',
      a3: {
        operands: '输入：`ins(%src)`；输出：`outs(%dst)`；属性 `rmode`（`RN`/`RZ`/`RA`/`FLOOR`/`CEIL`）。支持 `f32 ↔ f16/bf16/i32/i16/i8`。',
        semantics: 'A3 在 192 KB UB 中执行 UB-to-UB 精度转换，输出直接紧密写回 UB；**不支持 FP8 (`f8E4M3FN`/`f8E5M2`) 与 FP4**。',
        rules: [
          'A3 不支持 FP8 / FP4 类型转换对',
          '位宽改变（如 `f32→f16`）后物理行字节数减半，须确保目标 Tile 仍满足 32B 对齐',
          '转换后若紧接同流运算须插 `pipe_barrier(PIPE_V)`'
        ],
        tip: 'A3 上做 Softmax/LayerNorm 时，先 `tcvt(bf16→f32)` 在 FP32 完成归约再 `tcvt(f32→bf16)` 落盘。',
        cpp: `// Ascend A3 EmitC (UB-to-UB · 不支持 FP8)\nTCVT(dst_bf16, src_f32, RoundMode::CAST_RINT);\npipe_barrier(PIPE_V);`,
        vpto: `// A3 VPTO: pto.ub.vconv (直接读写 192KB UB)`
      },
      a5: {
        operands: '在 A3 全类型对基础上，**A5 新增 `f8E4M3FN` / `f8E5M2` 浮点转换**，并支持默认 `sat_mode` 饱和选择（`2026-04-15-tcvt-tilelib`）。',
        semantics: 'A5 在 32×256B VReg 内执行 `vcvt`：窄化（如 `f32→bf16/f16`）自然产出 `lane_stride=2`，宽化（如 `f16→f32`）自然产出 `deinterleaved=2`，由 VMIPAT 全局决定最优 `vpack`/`vdintlv` 位置。',
        rules: [
          'A5 原生支持 `f8E4M3FN`/`f8E5M2` 转换（配合 Cube FP8 使用）',
          'VPTO 路径中 `vcvt` 的非连续输出布局无需立即重排，可沿融合链传递至出口再 `vpack`',
          '严格遵守 A5 硬件合法 `(src, dst)` 转换对（非法对为 UB）'
        ],
        tip: 'A5 上如果要量化到 OCP MXFP8/MXFP4 并同时生成 E8M0 块指数，请直接使用 `pto.tquant.mx`。',
        cpp: `// Ascend A5 EmitC: 支持 FP8 (E4M3FN/E5M2) 与 VReg 链式融合\nTCVT(dst_fp8, src_f32, RoundMode::CAST_RINT);`,
        vpto: `// A5 VPTO: vmi.truncf / vmi.extf -> pto.vpto.vcvt + VMIPAT (vpack)`
      }
    },

    tquant: {
      diffSummary: 'A3 聚焦 INT8/UINT8 缩放量化；A5 扩展 FP8 量化，微缩放块量化升级为 tquant.mx',
      a3: {
        semantics: 'A3 在 UB-to-UB 向量单元执行 `round(x * scale + zp)` 并饱和截断至 INT8/UINT8（不支持 FP8/FP4）。',
        rules: ['A3 仅支持 INT8/UINT8 量化输出（不支持 FP8/MXFP4）', '需在 192 KB UB 内预留输入、scale 与输出缓冲']
      },
      a5: {
        semantics: 'A5 除常规 INT8 缩放量化外，还支持 FP8 缩放量化并在 32-VReg 内融合执行；若采用 OCP MX 32 元素块缩放，请直接用 `pto.tquant.mx`。',
        rules: ['A5 支持 INT8 及 FP8 量化', 'OCP MXFP8 / MXFP4 分组量化请使用 A5 专属 `pto.tquant.mx`']
      }
    },

    // ---- 8. Cube Matmul ----
    tmatmul: {
      diffSummary: 'A3 L0C=128KB (FP16/BF16/INT8) + EventID；A5 L0C=256KB (2×) + FP8 原生支持 + BufID + FixPipe L0C→UB 直通',
      a3: {
        operands: '输入：`ins(%l0a : left, %l0b : right)`（支持 `f16`/`bf16`/`i8`/`f32`）；输出：`outs(%l0c : acc, 128KB 上限)`。',
        semantics: 'A3 Cube 16×16×16 阵列清零并计算 `L0C = A × B`。受限于 128 KB L0C，FP32 输出块上限为 32K 元素（如 128×256 单缓冲或 128×128 双缓冲）；写回经 FixPipe + Unit Flag，但不支持直通 UB。',
        rules: [
          'A3 L0C 上限 **128 KB**，支持 FP16/BF16/INT8/FP32（**不支持原生 FP8/FP4**）',
          'K 维首步用 `tmatmul`，后续用 `tmatmul.acc`；与 FixPipe 间用 1-bit Unit Flag 握手',
          'L0A/L0B K 维循环复用须通过 `EventID(M→MTE1)` 保护 WAR'
        ],
        tip: 'A3 上若结果需要立刻交给 AIV 做 Softmax（如 FlashAttention），必须经 FixPipe 写回 GM RingFIFO（L2G2L）。',
        module: `module attributes {"pto.device-spec" = "Ascend910B3"} {\n  func.func @demo_tmatmul_a3() attributes {pto.kernel_kind = #pto.kernel_kind<cube>} {\n    // A3: L0A=64KB, L0B=64KB, L0C=128KB (FP16/BF16/INT8)\n    %l0a = pto.alloc_tile : !pto.tile_buf<loc=left, dtype=f16, rows=64, cols=64, v_row=64, v_col=64, blayout=row_major, slayout=row_major, fractal=512, pad=0>\n    %l0b = pto.alloc_tile : !pto.tile_buf<loc=right, dtype=f16, rows=64, cols=64, v_row=64, v_col=64, blayout=col_major, slayout=row_major, fractal=512, pad=0>\n    %l0c = pto.alloc_tile : !pto.tile_buf<loc=acc, dtype=f32, rows=64, cols=64, v_row=64, v_col=64, blayout=col_major, slayout=row_major, fractal=1024, pad=0>\n    pto.tmatmul ins(%l0a, %l0b : !pto.tile_buf<loc=left, dtype=f16, rows=64, cols=64, v_row=64, v_col=64, blayout=row_major, slayout=row_major, fractal=512, pad=0>, !pto.tile_buf<loc=right, dtype=f16, rows=64, cols=64, v_row=64, v_col=64, blayout=col_major, slayout=row_major, fractal=512, pad=0>) outs(%l0c : !pto.tile_buf<loc=acc, dtype=f32, rows=64, cols=64, v_row=64, v_col=64, blayout=col_major, slayout=row_major, fractal=1024, pad=0>)\n    return\n  }\n}`,
        cpp: `// Ascend A3 EmitC (L0C=128KB · Unit Flag M->FIX · EventID M->MTE1)\nTMATMUL(l0c, l0a, l0b); // AccPhase::Init -> 置位 Unit Flag`,
        vpto: `// A3 VPTO: cube mad (dav-c220-cube, L0C=128KB)`
      },
      a5: {
        operands: '输入：`ins(%l0a, %l0b)`（除 FP16/BF16/INT8 外，**新增原生 FP8**）；输出：`outs(%l0c : acc, 256KB 上限)`。',
        semantics: 'A5 L0C 容量翻倍至 **256 KB**，可承载更大 M×N 分块提升算术强度；完成后既可经 FixPipe (4KB FP) 写 GM，也可经 FixPipe 片上直通 AIV UB（L2L），配合 32-Slot BufID 无锁轮转。',
        rules: [
          'A5 L0C 扩容至 **256 KB**（支持 128×128×FP32 双缓冲），支持原生 FP8 乘加',
          '若需 OCP MXFP8/MXFP4 微缩放乘加请用 `pto.tmatmul.mx`',
          '与 AIV 衔接时可经 FixPipe L0C→UB 直通，零 GM 往返'
        ],
        tip: 'A5 上充分利用 256 KB L0C 放大 M×N 输出块，可显著抬高 GEMM 算术强度逼近 Roofline 屋顶。',
        module: `module attributes {"pto.device-spec" = "Ascend950PR"} {\n  func.func @demo_tmatmul_a5() attributes {pto.kernel_kind = #pto.kernel_kind<cube>} {\n    // A5: L0C=256KB (翻倍!), 原生支持 FP8 + FixPipe L0C->UB 直通\n    %l0a = pto.alloc_tile : !pto.tile_buf<loc=left, dtype=f8E4M3FN, rows=64, cols=128, v_row=64, v_col=128, blayout=row_major, slayout=row_major, fractal=512, pad=0>\n    %l0b = pto.alloc_tile : !pto.tile_buf<loc=right, dtype=f8E4M3FN, rows=128, cols=64, v_row=128, v_col=64, blayout=col_major, slayout=row_major, fractal=512, pad=0>\n    %l0c = pto.alloc_tile : !pto.tile_buf<loc=acc, dtype=f32, rows=64, cols=64, v_row=64, v_col=64, blayout=col_major, slayout=row_major, fractal=1024, pad=0>\n    pto.tmatmul ins(%l0a, %l0b : !pto.tile_buf<loc=left, dtype=f8E4M3FN, rows=64, cols=128, v_row=64, v_col=128, blayout=row_major, slayout=row_major, fractal=512, pad=0>, !pto.tile_buf<loc=right, dtype=f8E4M3FN, rows=128, cols=64, v_row=128, v_col=64, blayout=col_major, slayout=row_major, fractal=512, pad=0>) outs(%l0c : !pto.tile_buf<loc=acc, dtype=f32, rows=64, cols=64, v_row=64, v_col=64, blayout=col_major, slayout=row_major, fractal=1024, pad=0>)\n    return\n  }\n}`,
        cpp: `// Ascend A5 EmitC (L0C=256KB · 原生 FP8 · 支持 BufID + L2L)\nTMATMUL(l0c, l0a, l0b); // 后续可经 TMOV_FP 直通 UB`,
        vpto: `// A5 VPTO: pto.vpto.mad (dav-c310-cube, L0C=256KB)`
      }
    },

    'tmatmul.acc': {
      diffSummary: 'A3 L0C 128KB + EventID K-loop WAR；A5 L0C 256KB + BufID K-loop 无锁轮转',
      a3: {
        rules: ['A3 L0C 上限 128 KB，K 循环中用 `EventID(M→MTE1)` 保护 L0A/L0B WAR', '末轮 K 切片置位 Unit Flag 通知 FixPipe']
      },
      a5: {
        rules: ['A5 L0C 上限 256 KB，支持更大分块累加与原生 FP8', '可配合 32-Slot BufID 无缝重叠下轮 MTE1 预取与当前 Cube 累加']
      }
    },

    'tmatmul.bias': {
      diffSummary: 'A3 BT Buffer 仅 1 KB（最多 256×f32）；A5 BT Buffer 翻四倍至 4 KB（最多 1024×f32）',
      a3: {
        operands: '输入：`ins(%l0a, %l0b, %bt)`，其中 `%bt` 位于 **1 KB BT Buffer**（`loc=bias`，最多容纳 256 个 FP32 偏置）；输出：`outs(%l0c)`。',
        rules: ['A3 BT Buffer 容量仅 **1 KB（64B 对齐）**，单次 N 分块超过 256×FP32 时须分段加载', '偏置须先由 MTE1 从 L1 搬入 BT Buffer']
      },
      a5: {
        operands: '输入：`ins(%l0a, %l0b, %bt)`，其中 `%bt` 位于 **4 KB BT Buffer**（扩容 4×，单次可存 1024 个 FP32 偏置）；输出：`outs(%l0c)`。',
        rules: ['A5 BT Buffer 扩容至 **4 KB**，轻松覆盖大 N 分块单次 Bias 融合', '配合 256 KB L0C 进一步放大矩阵乘输出块']
      }
    },

    // ---- 9. Sections & Sync ----
    'section.cube': {
      diffSummary: 'A3 AIC 无 L0C→UB 直通（跨核走 GM FIFO + FFTS+）；A5 AIC 具备 256KB L0C、ScaleL/R 与 L0C→UB 直通 + SC',
      a3: {
        semantics: 'A3 上标注 AIC 执行域（L1 512KB / L0A&B 64KB / L0C 128KB / BT 1KB / FP 2KB）。与 AIV 协同需经 GM RingFIFO（L2G2L）并用 `FFTS+ mode2` 广播唤醒。',
        rules: ['A3 AIC 无 FP8/FP4 与 ScaleL/R 缓存', '跨核交接必须经过 GM，同步走 FFTS+']
      },
      a5: {
        semantics: 'A5 上 AIC 升级为 L0C 256KB + BT/FP/ScaleL/R 各 4KB + OCP MX 矩阵乘，并可直接通过 FixPipe L0C→UB 片上直通（L2L）配 SC 32 信号量喂给 AIV0/AIV1。',
        rules: ['A5 支持 MXFP8/MXFP4 与片上 L2L 直通', '跨核通过 SC 信号量仅阻塞 AIV 单条流水线']
      }
    },

    'section.vector': {
      diffSummary: 'A3 AIV 为 192KB UB-to-UB（无 VReg/SIMT）；A5 AIV 为 256KB UB + 32×256B VReg + 7 Mask + SIMT',
      a3: {
        semantics: 'A3 上标注 AIV 向量执行域（192 KB UB，UB-to-UB 256B/repeat 执行模型，无向量寄存器堆）。跨核等待 `wait_flag_dev` 时整个 AIV Scalar SU 会冻结。',
        rules: ['A3 仅支持 UB-to-UB SIMD，无 32-VReg 与 SIMT 单元', '同流相邻 UB 写后读依赖须插 `pipe_barrier(PIPE_V)`']
      },
      a5: {
        semantics: 'A5 上标注 AIV 执行域（256 KB UB，32×256B 物理 VReg + 7 Mask + 可选 ≤128 KB SIMT DCache）。跨核等待 `wait_intra_core` 仅阻塞目标单管道，MTE2 可继续预取。',
        rules: ['A5 支持 `vecscope` 寄存器融合免去中间 UB 往返', '支持 32-Slot BufID 与 SC 单流精准阻塞']
      }
    },

    set_flag: {
      diffSummary: 'A3 跨流同步唯一主力（8 EventID）；A5 除 8 EventID 外新增 32-Slot BufID，且 mode-0 同步新增支持 Pipe.S',
      a3: {
        semantics: 'A3 上保护跨流水线（MTE2/MTE1/M/FIX/V/MTE3）RAW/WAR 的核心机制，每对管道共享 8 个 EventID（E0..E7），循环复用须配合 Prime/Drain。',
        rules: ['A3 无 BufID，所有非 UnitFlag 的跨流同步均走 `set_flag`/`wait_flag`', '每对流水线仅 8 个事件槽，必须严格 1:1 配对防死锁']
      },
      a5: {
        semantics: 'A5 上保留 8-EventID 机制，同时 mode-0 底层同步扩展支持 `Pipe.S` 标量端点（`10-sync-ops.md`）；对于循环双缓冲，推荐升级使用 32-Slot 硬件 `get_buf`/`rls_buf` 减少假依赖。',
        rules: ['A5 mode-0 同步额外支持 `Pipe.S` 端点', '循环缓冲区轮转优先开启 `--enable-bufid-sync` 自动升级为 BufID']
      }
    },

    wait_flag: {
      diffSummary: 'A3 仅支持数据管道端点；A5 扩展 Pipe.S 标量等待端点并可与 32-Slot BufID 互补',
      a3: {
        rules: ['A3 上必须与对应 `set_flag` 严格配对，循环 WAR 需在循环前 Prime', 'A3 无 BufID 替代']
      },
      a5: {
        rules: ['A5 额外支持 `Pipe.S` 标量侧等待端点（`10-sync-ops.md`）', '高频缓冲轮转可交由 `get_buf`/`rls_buf` 自动闭环']
      }
    },

    barrier: {
      diffSummary: 'A3 UB-to-UB 算子间高频插入 pipe_barrier(PIPE_V)；A5 寄存器融合链内无需 pipe_barrier(PIPE_V)（仅 UB 写→读重叠插轻量 mem_bar）',
      a3: {
        semantics: 'A3 上因为每条向量算子都落回 UB，连续两条存在写后读依赖的 `PIPE_V` 指令（如 Softmax 每步之间）必须插入 `pipe_barrier(PIPE_V)` 排空写缓冲。',
        rules: ['A3 Softmax/LayerNorm 等链式算子会频繁生成 `pipe_barrier(PIPE_V)`', '切忌滥用 `PIPE_ALL` 冲刷全部队列']
      },
      a5: {
        semantics: 'A5 上 32×256B VReg 寄存器之间的 RAW 依赖由硬件记分板自动保护，**`vecscope` 融合链内不生成 `pipe_barrier(PIPE_V)`**（`ptoas-auto-sync-design.md`）；仅在 `vsts→vlds` 同址 UB 重叠时插入轻量 `mem_bar(VST_VLD)`。',
        rules: ['A5 自动同步器在纯 VReg 融合组内免除 `pipe_barrier(PIPE_V)`', 'UB 写回后立即再读回同址由 `VecScopeMemBar` 插入轻量 `mem_bar(VST_VLD)`']
      }
    },

    // ---- 10. All 17 A5-ONLY OPS (Show explicit A3 incompatibility + exact A3 workaround!) ----
    'tquant.mx': makeA3Incompatible(
      { id: 'tquant.mx', purpose: 'A5 OCP Microscaling (MXFP8/MXFP4) 块量化，一次产出低比特数据与每 32 元素共享 E8M0 缩放因子。' },
      '普通 INT8 缩放量化 pto.tquant（逐张量/逐通道）',
      'A3 硬件无 FP8/FP4 与 E8M0FNU 编码器；A3 上应使用 `pto.tquant ins(%src, %scale)` 量化为 `i8`/`u8`。',
      '在 A3 上用 Vector 单元执行 `trowmax(abs(x))` 计算行级缩放系数，再调用 `pto.tquant` 生成 INT8 Tile 送入 INT8 Cube。',
      ['Ascend A2/A3 **不支持** `pto.tquant.mx` 及 `f8E4M3FN`/`f4E2M1`/`f8E8M0FNU`', 'A3 替代方案：使用 `pto.tquant` 执行 Per-Token / Per-Channel INT8 量化', '切回「Ascend A5」查看原生 OCP MXFP8/MXFP4 硬件块量化'],
      '若同一模型需同时部署 A3 与 A5，可在编译前端按 `--pto-arch` 分支：A5 走 `tquant.mx` (MXFP8/4)，A3 走 `tquant` (INT8) 或 BF16。',
      `module attributes {"pto.device-spec" = "Ascend910B3"} {\n  func.func @fallback_quant_a3() attributes {pto.kernel_kind = #pto.kernel_kind<vector>} {\n    // A3 不支持 tquant.mx -> 替代方案：普通 INT8 tquant\n    %x = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=f16, rows=32, cols=64, v_row=32, v_col=64, blayout=row_major, slayout=none_box, fractal=512, pad=0>\n    %q = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=i8,  rows=32, cols=64, v_row=32, v_col=64, blayout=row_major, slayout=none_box, fractal=512, pad=0>\n    pto.tquant ins(%x : !pto.tile_buf<loc=vec, dtype=f16, rows=32, cols=64, v_row=32, v_col=64, blayout=row_major, slayout=none_box, fractal=512, pad=0>) outs(%q : !pto.tile_buf<loc=vec, dtype=i8, rows=32, cols=64, v_row=32, v_col=64, blayout=row_major, slayout=none_box, fractal=512, pad=0>)\n    return\n  }\n}`,
      `// Ascend A3 替代方案（A3 无 MXFP8/MXFP4 硬件）\nTQUANT(q_int8, x_fp16, scale_fp16); // 退化为 INT8 量化`
    ),

    'tmatmul.mx': makeA3Incompatible(
      { id: 'tmatmul.mx', purpose: 'A5 Cube 原生 OCP MXFP8/MXFP4 微缩放矩阵乘，直接消费 ScaleL/ScaleR 中的 E8M0 块指数。' },
      'FP16/BF16/INT8 常规 pto.tmatmul（或先在 AIV 反量化至 FP16）',
      'A3 无 `ScaleL`/`ScaleR` 专用缓存，也不支持 FP8/FP4 Cube 乘加；A3 只能向 `pto.tmatmul` 喂入 `f16`/`bf16`/`i8` 的 `L0A`/`L0B`。',
      '若权重以低比特存放，A3 需先在 AIV UB 中用 `tdequant` 反量化为 FP16/BF16，经 GM/L1 再送入 AIC 执行常规 `tmatmul`。',
      ['Ascend A2/A3 **无 ScaleL / ScaleR 缓存**，编译 `tmatmul.mx` 会直接报错', 'A3 替代方案：`tmatmul`（FP16/BF16/INT8），权重压缩需 AIV 先反量化', '切回「Ascend A5」查看 ScaleL/ScaleR 同步喂入 Cube MX 动图'],
      'A5 相对 A3 在低比特推理上的最大代际红利之一，正是 `tmatmul.mx` 免除了 A3 的 UB 反量化瓶颈。',
      `module attributes {"pto.device-spec" = "Ascend910B3"} {\n  func.func @fallback_matmul_a3() attributes {pto.kernel_kind = #pto.kernel_kind<cube>} {\n    // A3 不支持 tmatmul.mx -> 退化为 FP16/BF16 常规 tmatmul\n    %l0a = pto.alloc_tile : !pto.tile_buf<loc=left,  dtype=f16, rows=64, cols=64, v_row=64, v_col=64, blayout=row_major, slayout=row_major, fractal=512, pad=0>\n    %l0b = pto.alloc_tile : !pto.tile_buf<loc=right, dtype=f16, rows=64, cols=64, v_row=64, v_col=64, blayout=col_major, slayout=row_major, fractal=512, pad=0>\n    %l0c = pto.alloc_tile : !pto.tile_buf<loc=acc,   dtype=f32, rows=64, cols=64, v_row=64, v_col=64, blayout=col_major, slayout=row_major, fractal=1024, pad=0>\n    pto.tmatmul ins(%l0a, %l0b : !pto.tile_buf<loc=left, dtype=f16, rows=64, cols=64, v_row=64, v_col=64, blayout=row_major, slayout=row_major, fractal=512, pad=0>, !pto.tile_buf<loc=right, dtype=f16, rows=64, cols=64, v_row=64, v_col=64, blayout=col_major, slayout=row_major, fractal=512, pad=0>) outs(%l0c : !pto.tile_buf<loc=acc, dtype=f32, rows=64, cols=64, v_row=64, v_col=64, blayout=col_major, slayout=row_major, fractal=1024, pad=0>)\n    return\n  }\n}`,
      `// Ascend A3 替代方案：FP16/BF16/INT8 常规矩阵乘（无 ScaleL/ScaleR）\nTMATMUL(l0c, l0a_fp16, l0b_fp16);`
    ),

    tgemv: makeA3Incompatible(
      { id: 'tgemv', purpose: 'A5 专用低 Batch 矩阵-向量乘（1×K × K×N）。' },
      'M 维补齐至 16 的常规 pto.tmatmul 或 AIV 逐元素乘加归约',
      'A3 无专用硬件 `tgemv` 模板；需将 1×K 向量补齐为 16×K 调用 `pto.tmatmul`，或在 AIV 用 `trowexpandmul` + `tcolsum`。',
      'Decode 阶段 Batch=1 在 A3 上用 `tmatmul(M=16)` 会浪费 15/16 的 M 维槽位，小矩阵也可改由 AIV 向量核直接算点积。',
      ['Ascend A2/A3 无专用 `pto.tgemv` 指令', 'A3 替代方案：M=16 补零走 `tmatmul`，或 AIV `tmul` + `trowsum`'],
      'A5 针对大模型 Decode (Batch=1..8) 新增专用 `tgemv` / `tgemv.mx` 路径以提升有效带宽利用率。',
      `module attributes {"pto.device-spec" = "Ascend910B3"} {\n  func.func @fallback_gemv_a3() attributes {pto.kernel_kind = #pto.kernel_kind<cube>} {\n    // A3 无专用 tgemv -> 向量补齐 M=16 后走 tmatmul\n    %l0a = pto.alloc_tile : !pto.tile_buf<loc=left,  dtype=f16, rows=16, cols=64, v_row=1,  v_col=64, blayout=row_major, slayout=row_major, fractal=512, pad=0>\n    %l0b = pto.alloc_tile : !pto.tile_buf<loc=right, dtype=f16, rows=64, cols=64, v_row=64, v_col=64, blayout=col_major, slayout=row_major, fractal=512, pad=0>\n    %l0c = pto.alloc_tile : !pto.tile_buf<loc=acc,   dtype=f32, rows=16, cols=64, v_row=1,  v_col=64, blayout=col_major, slayout=row_major, fractal=1024, pad=0>\n    pto.tmatmul ins(%l0a, %l0b : !pto.tile_buf<loc=left, dtype=f16, rows=16, cols=64, v_row=1, v_col=64, blayout=row_major, slayout=row_major, fractal=512, pad=0>, !pto.tile_buf<loc=right, dtype=f16, rows=64, cols=64, v_row=64, v_col=64, blayout=col_major, slayout=row_major, fractal=512, pad=0>) outs(%l0c : !pto.tile_buf<loc=acc, dtype=f32, rows=16, cols=64, v_row=1, v_col=64, blayout=col_major, slayout=row_major, fractal=1024, pad=0>)\n    return\n  }\n}`,
      `// Ascend A3 替代方案：M=16 补零后走 TMATMUL（或 AIV 向量点积）\nTMATMUL(l0c_16x64, l0a_16x64, l0b_64x64);`
    ),

    'tgemv.mx': makeA3Incompatible(
      { id: 'tgemv.mx', purpose: 'A5 OCP MXFP8/MXFP4 矩阵-向量乘，直接以压缩态加速 Decode。' },
      'AIV 反量化权重至 FP16 + 常规 tmatmul(M=16) 或 AIV 乘加归约',
      'A3 既无 `tgemv` 也无 `ScaleL/ScaleR` MX 硬件；权重须先在 AIV 解包为 FP16/BF16。',
      'A3 上做权重量化 Decode 需在 UB 执行 `tdequant` 解包后算 `tmul + trowsum` 或送入 `tmatmul`。',
      ['Ascend A2/A3 不支持 `tgemv.mx` 与 OCP MXFP4/MXFP8', 'A3 替代方案：AIV `tdequant` + 常规 `tmatmul` / 向量归约'],
      'Decode 阶段严重受限于 HBM 带宽，A5 `tgemv.mx` 可免反量化直接释放 4× 权重压缩红利。',
      `// A3 不支持 tgemv.mx：请改用 AIV tdequant(weight -> f16) + tmatmul(M=16)`,
      `// Ascend A3 替代方案\nTDEQUANT(w_f16, w_int8, scale); // 先在 UB 反量化\n// 再走常规矩阵乘或向量点积`
    ),

    'section.simt': makeA3Incompatible(
      { id: 'section.simt', purpose: 'A5 新增的线程级 SIMT 执行域（Warp/Threads + ≤128KB UB 复用 DCache）。' },
      'Scalar (PIPE_S) 循环 + UB-to-UB SIMD（section.vector）',
      'A3 AIV **无 SIMT 线程硬件与 Warp Shuffle 单元**，仅有 Scalar 标量核与 256B 宽 UB-to-UB SIMD。',
      '在 A3 上遇到不规则分支或细粒度索引逻辑，只能写在 `section.vector` 中，以 Scalar 控制流配合 `tcmp`/`tsel` 掩码屏蔽或小块 `tgather` 实现。',
      ['Ascend A2/A3 硬件不存在 SIMT 核域，使用 `section.simt` 编译报错', 'A3 替代方案：使用 `section.vector` + 无分支 `tcmp`/`tsel` 掩码'],
      'SIMT 是 A5 解决不规则算子与稀疏分支的重要硬件升级；跨代际核应把主路径留在 `section.vector`。',
      `module attributes {"pto.device-spec" = "Ascend910B3"} {\n  func.func @fallback_nosimt_a3() {\n    // A3 无 section.simt -> 在 section.vector 用无分支 tcmp + tsel 表达条件逻辑\n    pto.section.vector {\n      // tcmp + pipe_barrier(PIPE_V) + tsel\n    }\n    return\n  }\n}`,
      `// Ascend A3 替代方案：无 SIMT 线程域，改用 PIPE_S 标量循环 + PIPE_V 掩码选择`
    ),

    get_buf: makeA3Incompatible(
      { id: 'get_buf', purpose: 'A5 专属 32-Slot 硬件 BufID 令牌获取原语，天然闭环 RAW+WAR。' },
      'wait_flag<SRC, DST, EVENT_ID0..7>（8-EventID 事件同步）',
      'A3 硬件 BufID 槽位数为 **0**，不支持 `get_buf`；跨管道等待须使用 `pto.wait_flag[<SRC>, <DST>, <EVENT_IDk>]`。',
      '在 A3 上由 `InsertSync` 分配 `EVENT_ID0..7`，循环双缓冲需在循环前 Prime 反向 WAR 事件并在循环后 Drain。',
      ['Ascend A2/A3 **无硬件 BufID（0 Slots）**，`get_buf` 仅合法于 `--pto-arch=a5`', 'A3 替代方案：`pto.wait_flag` + `pto.set_flag`（每流对 8 个 EventID）'],
      '只要保持高层 Tile IR 不手写同步，由 PTOAS `InsertSync` 自动按 `--pto-arch=a3` 生成 EventID、按 `--pto-arch=a5 --enable-bufid-sync` 生成 BufID 即可一套 IR 通吃两代！',
      `// Ascend A3 替代方案（使用 8-EventID wait_flag）\npto.wait_flag[<PIPE_MTE2>, <PIPE_V>, <EVENT_ID0>]`,
      `// Ascend A3 替代方案 (无硬件 BufID)\nwait_flag(PIPE_MTE2, PIPE_V, EVENT_ID0);`
    ),

    rls_buf: makeA3Incompatible(
      { id: 'rls_buf', purpose: 'A5 专属 32-Slot 硬件 BufID 令牌释放/移交原语。' },
      'set_flag<SRC, DST, EVENT_ID0..7>（8-EventID 事件同步）',
      'A3 无硬件 BufID，生产者完成写入后须用 `pto.set_flag[<SRC>, <DST>, <EVENT_IDk>]` 显式发事件信号。',
      'A3 上 RAW 与 WAR 需分别配置正向与反向两对 `set_flag/wait_flag`，而不像 A5 `rls_buf` 自动移交令牌。',
      ['Ascend A2/A3 **无硬件 BufID**，`rls_buf` 仅支持 `--pto-arch=a5`', 'A3 替代方案：`pto.set_flag` 显式配对 RAW 与 WAR 事件'],
      '推荐由 `InsertSync` 自动管理，无需手工在 A3/A5 间切换 `set_flag` 与 `rls_buf`。',
      `// Ascend A3 替代方案（使用 8-EventID set_flag）\npto.set_flag[<PIPE_MTE2>, <PIPE_V>, <EVENT_ID0>]`,
      `// Ascend A3 替代方案 (无硬件 BufID)\nset_flag(PIPE_MTE2, PIPE_V, EVENT_ID0);`
    ),

    talloc: makeA3Incompatible(
      { id: 'talloc', purpose: 'A5 跨核片上环形队列 TPipe 申请空槽（配合 L0C→UB / UB→L1 L2L 直通与 SC 信号量）。' },
      'GM RingFIFO 槽位索引（slot = iter % N）+ FFTS+ 跨核等待',
      'A3 无片上 L2L 直通与 SC 信号量，跨核队列需在 GM 预分配 RingFIFO 缓冲，并通过 `FFTS+ mode2` 同步空槽可用状态。',
      '在 A3 上 AIC 通过 `wait_flag_dev` 等待 AIV 释放 GM RingFIFO 槽位（注意会整核阻塞 AIC/AIV Scalar SU）。',
      ['A3 无硬件片上 TPipe L2L 通路，须走 GM RingFIFO (`L2G2L`) + `FFTS+`', '注意 A3 `wait_flag_dev` 会冻结整个 Scalar SU，降低队列并行度'],
      '高层编写 FlashAttention 时可用统一跨核抽象，编译到 A3 降级为 L2G2L + FFTS+，编译到 A5 自动升级为片上 L2L + SC！',
      `// Ascend A3 跨核替代：在 GM 开辟 RingFIFO[DEPTH] + FFTS+ 同步\n%gm_slot = pto.partition_view %gm_fifo, offsets = [%slot_off, %c0], sizes = [32, 64]`,
      `// Ascend A3 替代方案 (L2G2L GM RingFIFO + FFTS+)\nwait_flag_dev(1); // 等对端释放 GM FIFO 槽位（阻塞整核 SU）`
    ),

    tpush: makeA3Incompatible(
      { id: 'tpush', purpose: 'A5 TPipe 推入数据并触发 SC 跨核信号（片上 L0C→UB 或 UB→L1，0 GM 往返）。' },
      'pto.tstore 写回 GM RingFIFO + ffts_cross_core_sync(mode=2)',
      'A3 需先将 L0C/UB 数据通过 `tstore` 写回 GM RingFIFO，再发送 `ffts_cross_core_sync(mode=2, id)` 广播唤醒对端核。',
      '每轮跨核交换必然经历一次 GM 写出与一次 GM 读回（L2G2L），由 L2 Cache 尽可能兜底带宽。',
      ['A3 无片上 L0C→UB 直通，须经 `tstore` 落 GM RingFIFO', '发送前须确保 `set_ffts_base_addr` 已初始化'],
      'A5 的 `tpush` 结合 FixPipe `SubBlockId` 可一次把 L0C 拆成上下半块直推两颗 AIV 的 UB，性能提升显著。',
      `// Ascend A3 替代方案：FixPipe 写 GM RingFIFO + FFTS+ 广播\npto.tstore ins(%l0c_s) outs(%gm_fifo_slot)\n// EmitC: ffts_cross_core_sync<PIPE_FIX>(0x2, 0);`,
      `// Ascend A3 替代方案 (L2G2L + FFTS+)\nTSTORE(gm_fifo[slot], l0c_s);\nffts_cross_core_sync<PIPE_FIX>(0x2, 0); // 广播唤醒 AIV0 + AIV1`
    ),

    tpop: makeA3Incompatible(
      { id: 'tpop', purpose: 'A5 TPipe 消费者取出片上直通数据（仅阻塞目标单条流水线，SC 信号量门控）。' },
      'wait_flag_dev(id) + pto.tload 从 GM RingFIFO 读入 UB/L1',
      'A3 消费者核先调用 `wait_flag_dev(id)`（冻结整个 SU）等待 FFTS+ 信号，解冻后再发 `tload` 从 GM FIFO 搬入片上。',
      '相比 A5 SC 单流挂起，A3 消费者在等数据时无法同时让 MTE2/MTE3 并行工作。',
      ['A3 无片上 L2L 弹出队列，须先 `wait_flag_dev` 再 `tload`', '须与生产者 `ffts_cross_core_sync` 严格配对'],
      '升级到 A5 后，`tpop` 直接拿到 FixPipe 刚送入 UB 的热数据，省去整次 MTE2 搬运。',
      `// Ascend A3 替代方案：wait_flag_dev + tload(gm_fifo -> ub)\npto.tload ins(%gm_fifo_slot) outs(%ub_s)`,
      `// Ascend A3 替代方案\nwait_flag_dev(0); // 冻结 AIV Scalar SU 直到 AIC 发 FFTS+\nTLOAD(ub_s, gm_fifo[slot]);`
    ),

    tfree: makeA3Incompatible(
      { id: 'tfree', purpose: 'A5 TPipe 消费者释放片上槽位并经 SC 信号量通知生产者。' },
      'ffts_cross_core_sync(mode=2, ack_id) 归还 GM FIFO 槽位',
      'A3 消费者算完后通过反向 `ffts_cross_core_sync` 归约唤醒生产者（如 2 AIV 全部消费完才通知 1 AIC 复用槽位）。',
      '必须保证 1:2 核群中两颗 AIV 都发送释放信号，否则 AIC 会永久阻塞在 `wait_flag_dev`。',
      ['A3 通过反向 FFTS+ 通知归还 GM RingFIFO 槽位', '1 AIC : 2 AIV 下两颗 AIV 均须归还以免死锁'],
      '使用高层 TPipe 抽象可避免手写易错的 1:2 FFTS+ 计数配对。',
      `// Ascend A3 替代方案：反向 FFTS+ 归还 GM FIFO 槽位`,
      `// Ascend A3 替代方案\nffts_cross_core_sync<PIPE_MTE3>(0x2, 1); // 归约唤醒 AIC`
    ),

    'comm.tput_async_gather': makeA3Incompatible(
      { id: 'comm.tput_async_gather', purpose: 'A5 URMA 多段 Gather 异步聚合直写远端显存（GatherSegment + AsyncSession）。' },
      '循环多次 pto.comm.tput_async 或先 UB/GM 打包再单次 comm.tput_async',
      'A3 不支持 URMA `GatherSegment` 硬件多段聚集描述符（`a5-urma-gather-emitc-design.md` 明确限定 A5）。',
      '在 A3 上若需发送多段非连续 GM 数据，可循环提交多次 `comm.tput_async`，或先用 `tload`/`tstore` 整理为连续 staging 区再一次发出。',
      ['URMA 多段 Gather 硬件仅在 **Ascend A5** 启用，A3 编译报错', 'A3 替代方案：多段循环 `comm.tput_async` 或先本地聚合打包'],
      '在 A5 MoE All-to-All 中，`comm.tput_async_gather` 用单次硬件描述符聚合零散 Token 片段，大幅减少发送启动开销。',
      `// Ascend A3 替代方案：循环发起多次点对点异步发送\nscf.for %i = %c0 to %num_segs step %c1 {\n  // pto.comm.tput_async(remote_dst[i], local_seg[i])\n}`,
      `// Ascend A3 替代方案（无 URMA SGE Gather 描述符）\nfor (int i = 0; i < num_segs; ++i) { TPUT_ASYNC(rmt[i], seg[i], session); }`
    ),

    tinterleave: makeA3Incompatible(
      { id: 'tinterleave', purpose: 'A5 硬件双路奇偶穿插交织指令（用于 RoPE / 复数 / 通道打包）。' },
      '基于索引表的 pto.tgather 或 UB-to-UB 重排组合',
      'A3 无专用单指令 `tinterleave`，需预先构造交织下标表并调 `pto.tgather` / `tscatter` 实现。',
      '在 A3 上可通过 `tci` 构造奇偶索引再执行 `tgather` 完成交织，吞吐低于 A5 原生交织指令。',
      ['Ascend A2/A3 无原生 `pto.tinterleave`', 'A3 替代方案：预生成索引表 + `pto.tgather`'],
      'A5 在 RoPE 与 VPTO `vpack` 布局转换中广泛使用硬件交织/解交织指令。',
      `// Ascend A3 替代方案：用预计算索引表 + pto.tgather 模拟双路交织`,
      `// Ascend A3 替代方案\nTGATHER(dst, src_concat, interleave_idx);`
    ),

    tdeinterleave: makeA3Incompatible(
      { id: 'tdeinterleave', purpose: 'A5 硬件奇偶通道拆分指令（vdintlv），用于 RoPE 实/虚部分离。' },
      '索引表 + pto.tgather（分别抽取偶/奇下标）',
      'A3 无原生 `tdeinterleave` / `vdintlv`，需用偶/奇索引表分别调用两次 `pto.tgather` 拆出两路连续向量。',
      'A3 上拆奇偶需额外维护索引表并两次扫 UB，而 A5 单条 `vdintlv` 在 VReg 内直接完成。',
      ['Ascend A2/A3 无原生 `pto.tdeinterleave`', 'A3 替代方案：偶/奇索引表 + 两次 `pto.tgather`'],
      '若编写跨代际 RoPE 算子，可考虑把前后半段拆分（Half-Rotate）替代奇偶交错以在 A3 上获得更高效率。',
      `// Ascend A3 替代方案：分别按偶/奇索引调用 tgather`,
      `// Ascend A3 替代方案\nTGATHER(dst_even, src, even_idx);\nTGATHER(dst_odd,  src, odd_idx);`
    ),

    thistogram: makeA3Incompatible(
      { id: 'thistogram', purpose: 'A5 硬件直方图分桶计数指令（用于 MoE Expert Token 统计与量化分析）。' },
      'Scalar (PIPE_S) 标量桶累加循环或 One-Hot 掩码 + trowsum',
      'A3 无硬件 `thistogram` 向量指令；分桶数少时可用 `tcmps(EQ, b)` + `trowsum` 统计各桶，或用 Scalar 循环计数。',
      '当 MoE Expert 数较多（如 64/256）时，A3 往往需退化到 Scalar 标量逐元素计数或分块归约，开销显著高于 A5。',
      ['Ascend A2/A3 无硬件 `pto.thistogram` 指令', 'A3 替代方案：小桶数用 `tcmps` + 归约，大桶数走 Scalar 计数'],
      'A5 硬件 `thistogram` 让 MoE 路由分桶计数速度实现数量级提升。',
      `// Ascend A3 替代方案：对每个桶 b 比较相等后求归约计数（或 Scalar 循环）`,
      `// Ascend A3 替代方案 (Scalar 统计)\nfor (int i = 0; i < N; ++i) bins[ids[i]] += 1;`
    ),

    trowexpandexpdif: makeA3Incompatible(
      { id: 'trowexpandexpdif', purpose: 'A5 Softmax 专用融合指令：一步计算 exp(src0[r,c] - src1[r,0])。' },
      'pto.trowexpandsub + pipe_barrier(PIPE_V) + pto.texp 两步组合',
      'A3 无融合 `trowexpandexpdif`；必须拆成 `trowexpandsub` 与 `texp` 两条指令，并在中间插入 `pipe_barrier(PIPE_V)`。',
      'A3 上中间差值 `x - rowmax` 必须先写回 192 KB UB 再被 `texp` 读出；而 A5 在 VReg 内单步融合零 UB 往返。',
      ['Ascend A2/A3 无融合指令 `pto.trowexpandexpdif`', 'A3 替代方案：`trowexpandsub` → `pipe_barrier(PIPE_V)` → `texp`'],
      '这是 A3 vs A5 Softmax 性能差距最直观的例子之一：A5 一条融合指令替代 A3 两次 UB 往返加一次栅栏。',
      `module attributes {"pto.device-spec" = "Ascend910B3"} {\n  func.func @fallback_expdif_a3() attributes {pto.kernel_kind = #pto.kernel_kind<vector>} {\n    // A3 替代方案：两步 UB-to-UB + pipe_barrier(PIPE_V)\n    %x = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=f32, rows=32, cols=64, v_row=32, v_col=64, blayout=row_major, slayout=none_box, fractal=512, pad=0>\n    %m = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=f32, rows=32, cols=1,  v_row=32, v_col=1,  blayout=row_major, slayout=none_box, fractal=512, pad=0>\n    pto.trowexpandsub ins(%x, %m : !pto.tile_buf<loc=vec, dtype=f32, rows=32, cols=64, v_row=32, v_col=64, blayout=row_major, slayout=none_box, fractal=512, pad=0>, !pto.tile_buf<loc=vec, dtype=f32, rows=32, cols=1, v_row=32, v_col=1, blayout=row_major, slayout=none_box, fractal=512, pad=0>) outs(%x : !pto.tile_buf<loc=vec, dtype=f32, rows=32, cols=64, v_row=32, v_col=64, blayout=row_major, slayout=none_box, fractal=512, pad=0>)\n    pto.barrier <PIPE_V>\n    pto.texp ins(%x : !pto.tile_buf<loc=vec, dtype=f32, rows=32, cols=64, v_row=32, v_col=64, blayout=row_major, slayout=none_box, fractal=512, pad=0>) outs(%x : !pto.tile_buf<loc=vec, dtype=f32, rows=32, cols=64, v_row=32, v_col=64, blayout=row_major, slayout=none_box, fractal=512, pad=0>)\n    return\n  }\n}`,
      `// Ascend A3 替代方案（两步 UB-to-UB + barrier）\nTROWEXPANDSUB(x, x, rowmax);\npipe_barrier(PIPE_V);\nTEXP(x, x);`
    ),

    trandom: makeA3Incompatible(
      { id: 'trandom', purpose: 'A5 片上硬件伪随机数生成指令（Dropout / 采样）。' },
      '外部预先生成随机掩码经 tload 搬入，或软件 Philox PRNG 位运算序列',
      'A3 无片上硬件 `trandom` 随机数生成器，需用软件 Philox 位运算/乘加组合在 UB 生成或从 GM 读入预生成随机掩码。',
      '在 A3 上用软件 PRNG 需占用多条整型乘加与移位指令及 UB 中间缓冲。',
      ['Ascend A2/A3 无硬件 `pto.trandom` 指令', 'A3 替代方案：软件 Philox PRNG 序列或 GM 预生成掩码 `tload`'],
      'A5 硬件 `trandom` 省去了 Dropout 算子读入大随机掩码的 HBM 带宽开销。',
      `// Ascend A3 替代方案：从 GM tload 预生成随机掩码，或用 tci + 位运算实现 Philox PRNG`,
      `// Ascend A3 替代方案\nTLOAD(ub_mask, gm_dropout_mask); // 从 GM 搬入预生成掩码`
    )
  };

  // =========================================================================
  // FAMILY-LEVEL SMART A3 vs A5 ENRICHMENT (Covers all remaining shared Ops)
  // =========================================================================
  function enrichByFamily(op, arch) {
    const isA3 = arch === 'a3';
    const isVec = ['向量算术与数学', '位运算、比较与选择', '归约与行列广播', '重排、排序与序列', '类型转换与量化'].includes(op.family);
    const isComm = op.family === '多卡通信原语';
    const isCube = op.family === 'Cube 矩阵与 GEMV';

    let diffSummary = '';
    let extraRule = '';
    let extraTip = '';
    let vptoNote = op.vpto || '';
    let cppPrefix = '';

    if (isVec) {
      diffSummary = isA3
        ? 'A3 执行模型：192KB UB-to-UB SIMD（256B/repeat · 中间结果落 UB · 同流依赖须插 pipe_barrier(V)）'
        : 'A5 执行模型：256KB UB + 32×256B VReg 寄存器融合（零中间 UB 写回 · 支持 BufID 与 VPTO 调度交错）';
      extraRule = isA3
        ? 'Ascend A3 (`dav-c220`)：无向量寄存器堆，操作数与结果均直接驻留 192 KB UB，连续同流算子间须 `pipe_barrier(PIPE_V)`'
        : 'Ascend A5 (`dav-c310`)：通过 `vlds`/`vsts` 在 32×256B VReg 内链式融合，免除相邻向量算子间的 `pipe_barrier(PIPE_V)`';
      extraTip = isA3
        ? '当前为 **Ascend A3** 视图（`--pto-arch=a3`）：注意 UB 192 KB 容量上限及 `pipe_barrier(PIPE_V)` 开销；点击上方「Ascend A5」可对比 32-VReg 融合差异。'
        : '当前为 **Ascend A5** 视图（`--pto-arch=a5`）：在 256 KB UB + 32×256B VReg 上可与相邻逐元素/归约算子全程寄存器融合（VPTO 走 `VMI → VMIPAT → VPTOScheduler`）。';
      cppPrefix = isA3
        ? `// [Ascend A3 · --pto-arch=a3 · dav-c220 · 192KB UB-to-UB]\n`
        : `// [Ascend A5 · --pto-arch=a5 · dav-c310 · 256KB UB + 32×256B VReg]\n`;
      if (isA3) {
        vptoNote = `// Ascend A3 VPTO (--pto-arch=a3 / dav-c220-vec): 走 VPTOUbOps (pto.ub.*) UB-to-UB 原生路径，不使用 A5 32-VReg\n` + (op.vpto || '');
      } else {
        vptoNote = `// Ascend A5 VPTO (--pto-arch=a5 / dav-c310-vec): ExpandTileOp -> VMI -> VMIPAT -> 256B !pto.vreg (VPTOScheduler)\n` + (op.vpto || '');
      }
    } else if (isComm) {
      diffSummary = isA3
        ? 'A3 跨卡通信：HCCS/RoCE 核内直发（配合 A3 EventID / syncall，不含 A5 URMA 多段 Gather）'
        : 'A5 跨卡通信：HCCS/RoCE/URMA 异步会话（配合 A5 BufID 与 SC 协调，支持多段 Gather）';
      extraRule = isA3
        ? 'Ascend A3：核内通信与计算同步依赖 8-EventID；跨卡信号量完成后再启动下轮 MTE2'
        : 'Ascend A5：可结合 32-Slot BufID 与 `AsyncSession` 实现更高深度的通信-计算重叠';
      cppPrefix = isA3 ? `// [Ascend A3 · --pto-arch=a3 · HCCS/SDMA]\n` : `// [Ascend A5 · --pto-arch=a5 · HCCS/RDMA/URMA]\n`;
    } else if (isCube) {
      diffSummary = isA3
        ? 'A3 Cube：L0C 128KB · BT 1KB · FP 2KB · FP16/BF16/INT8（无 FP8/MX）'
        : 'A5 Cube：L0C 256KB · BT 4KB · FP 4KB · ScaleL/R 4KB · 原生 FP8/FP4/MX';
      extraRule = isA3
        ? 'Ascend A3：L0C 容量 128 KB，FixPipe 仅写 GM/L1（无 L0C→UB 直通）'
        : 'Ascend A5：L0C 翻倍至 256 KB，FixPipe 新增 L0C→UB 片上直通（Dual SplitM/N）';
      cppPrefix = isA3 ? `// [Ascend A3 · --pto-arch=a3 · L0C=128KB]\n` : `// [Ascend A5 · --pto-arch=a5 · L0C=256KB]\n`;
    } else {
      diffSummary = isA3
        ? 'Ascend A3 (dav-c220)：UB 192KB · L0C 128KB · 8-EventID · FFTS+'
        : 'Ascend A5 (dav-c310)：UB 256KB · L0C 256KB · 32-VReg · 32-BufID · SC';
      extraRule = isA3
        ? 'Ascend A3 目标编译开关：`--pto-arch=a3`（`Ascend910B3`）'
        : 'Ascend A5 目标编译开关：`--pto-arch=a5`（`Ascend950PR`，可开启 `--enable-bufid-sync`）';
      cppPrefix = isA3 ? `// [Ascend A3 · --pto-arch=a3]\n` : `// [Ascend A5 · --pto-arch=a5]\n`;
    }

    const baseModule = swapDeviceSpec(op.module || op.stmt || '', arch);
    let baseCpp = op.cpp || '';
    if (baseCpp && !baseCpp.startsWith('// [Ascend')) {
      baseCpp = cppPrefix + baseCpp;
      if (isA3 && isVec && !baseCpp.includes('pipe_barrier')) {
        baseCpp = baseCpp.replace(/\}\s*$/, '  pipe_barrier(PIPE_V); // A3 同流 UB 写后读保序\n}');
      }
    }

    return {
      diffSummary,
      rules: [...(op.rules || []), extraRule],
      tip: extraTip || op.tip,
      module: baseModule,
      cpp: baseCpp,
      vpto: vptoNote
    };
  }

  // =========================================================================
  // PUBLIC RESOLVER: returns an arch-adapted view of any Ascend Op
  // =========================================================================
  function resolveAscendOpForArch(op, arch) {
    if (!op) return op;
    const normArch = (arch === 'a3' || arch === 'a5') ? arch : 'a5';
    const isA5Only = String(op.arch || '').trim() === 'A5';
    const curated = OP_ARCH_PROFILES[op.id];
    const fam = enrichByFamily(op, normArch);
    const over = curated && curated[normArch];

    const out = Object.assign({}, op, {
      activeArch: normArch,
      isA5Only,
      archSupported: over && typeof over.supported === 'boolean' ? over.supported : !(isA5Only && normArch === 'a3'),
      archBadge: (over && over.compatBadge) || (normArch === 'a3' ? 'Ascend A3 (dav-c220)' : 'Ascend A5 (dav-c310)'),
      archDiffSummary: (curated && curated.diffSummary) || fam.diffSummary,
      purpose: (over && over.purpose) || op.purpose,
      operands: (over && over.operands) || op.operands,
      semantics: (over && over.semantics) || op.semantics,
      rules: (over && over.rules) || fam.rules,
      tip: (over && over.tip) || fam.tip,
      module: (over && over.module) || fam.module,
      cpp: (over && over.cpp) || fam.cpp,
      vpto: (over && over.vpto) || fam.vpto
    });
    return out;
  }

  window.resolveAscendOpForArch = resolveAscendOpForArch;
  window.ASCEND_OP_ARCH_PROFILES = OP_ARCH_PROFILES;
})();
