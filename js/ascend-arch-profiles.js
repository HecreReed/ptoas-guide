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
        : 'Ascend A5 目标编译开关：`--pto-arch=a5`（`Ascend950PR`，可显式开启 `--enable-bufid_sync`）';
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
    const fam = enrichByFamily(op, normArch);
    const over = op[normArch];

    const out = Object.assign({}, op, {
      activeArch: normArch,
      isA5Only,
      archSupported: over && typeof over.supported === 'boolean' ? over.supported : !(isA5Only && normArch === 'a3'),
      archBadge: (over && over.compatBadge) || (normArch === 'a3' ? 'Ascend A3 (dav-c220)' : 'Ascend A5 (dav-c310)'),
      archDiffSummary: op.diffSummary || fam.diffSummary,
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
})();
