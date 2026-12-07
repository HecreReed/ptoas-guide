// Bidirectional IR <-> Lowered Code Comparison Labs across all 3 PTOAS backends
'use strict';

const UNIFIED_LABS = {
  emitc_vec: {
    leftTitle: 'ASCEND TILE IR (.pto)',
    rightTitle: 'GENERATED PTO-ISA C++ (EmitC)',
    rightLang: 'cpp',
    note: 'Ascend EmitC 路径中，PlanMemory 为每个 alloc_tile 分配静态 UB 偏移（TASSIGN），InsertSync 在 MTE2→V→MTE3 跨流水线边界自动插入 set_flag / wait_flag。',
    ir: [
      ['// Vector Kernel: y = x0 + x1 (Ascend A3 / A5 EmitC)', 0],
      ['func.func @vec_add(%x0: !pto.ptr<f32>, %x1: !pto.ptr<f32>, %y: !pto.ptr<f32>)', 0],
      ['    attributes {pto.kernel_kind = #pto.kernel_kind<vector>} {', 0],
      ['  %v0 = pto.make_tensor_view %x0, shape=[32, 32] strides=[32, 1]', 1],
      ['      : !pto.tensor_view<32x32xf32>', 1],
      ['  %t0 = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=f32, rows=32, cols=32>', 2],
      ['  %t1 = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=f32, rows=32, cols=32>', 2],
      ['  %td = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=f32, rows=32, cols=32>', 2],
      ['  pto.tload ins(%v0) outs(%t0)', 3],
      ['  pto.tload ins(%v1) outs(%t1)', 3],
      ['  // InsertSync 在 MTE2 -> V 边界自动插入同步', 4],
      ['  pto.tadd ins(%t0, %t1) outs(%td)', 5],
      ['  // InsertSync 在 V -> MTE3 边界自动插入同步', 6],
      ['  pto.tstore ins(%td) outs(%vy)', 7],
      ['  return', 0],
      ['}', 0]
    ],
    cpp: [
      ['__global__ AICORE void vec_add(__gm__ float* x0, __gm__ float* x1, __gm__ float* y) {', 0],
      ['  GlobalTensor<float, Shape<1,1,1,32,32>, Stride<1024,1024,1024,32,1>> v0(x0);', 1],
      ['  Tile<TileType::Vec, float, 32, 32, BLayout::RowMajor> t0, t1, td;', 2],
      ['  TASSIGN(t0, 0x0);     // PlanMemory 静态分配 UB 偏移 0 KiB', 2],
      ['  TASSIGN(t1, 0x1000);  // UB 偏移 4 KiB', 2],
      ['  TASSIGN(td, 0x2000);  // UB 偏移 8 KiB', 2],
      ['  TLOAD(t0, v0);        // PIPE_MTE2: GM -> UB', 3],
      ['  TLOAD(t1, v1);        // PIPE_MTE2: GM -> UB', 3],
      ['  set_flag(PIPE_MTE2, PIPE_V, EVENT_ID0);', 4],
      ['  wait_flag(PIPE_MTE2, PIPE_V, EVENT_ID0);', 4],
      ['  TADD(td, t0, t1);     // PIPE_V: UB 向量逐元素加', 5],
      ['  set_flag(PIPE_V, PIPE_MTE3, EVENT_ID0);', 6],
      ['  wait_flag(PIPE_V, PIPE_MTE3, EVENT_ID0);', 6],
      ['  TSTORE(vy, td);       // PIPE_MTE3: UB -> GM', 7],
      ['}', 0]
    ]
  },
  emitc_cube_mx: {
    leftTitle: 'ASCEND A5 CUBE + MXFP8 (.pto)',
    rightTitle: 'GENERATED PTO-ISA C++ (EmitC)',
    rightLang: 'cpp',
    note: 'A5 Cube 矩阵乘遵循 GM → L1 (mat) → L0A/L0B (left/right) → L0C (acc) → FixPipe 写回 GM；MXFP8 量化通过 tquant.mx 生成 fp8 数据与 E8M0 块指数。',
    ir: [
      ['// A5 MXFP8 量化 + Cube 矩阵乘主干流程', 0],
      ['%q = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=f8E4M3FN, rows=32, cols=64>', 1],
      ['%exp = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=f8E8M0FNU, rows=32, cols=2>', 1],
      ['pto.tquant.mx ins(%src) outs(%q, %exp, %max, %scale)', 2],
      ['    {quant_type = #pto<quant_type MXFP8>, grpAxis = #pto<mx_grp_axis axis1>}', 2],
      ['// Cube 侧：L1 -> L0A / L0B -> L0C', 3],
      ['pto.tload ins(%gm_a) outs(%l1_a)', 3],
      ['pto.tmov ins(%l1_a) outs(%l0a)     // MTE1: L1 -> L0A (Left)', 4],
      ['pto.tmov ins(%l1_b) outs(%l0b)     // MTE1: L1 -> L0B (Right)', 4],
      ['pto.tmatmul.mx ins(%l0a, %sa, %l0b, %sb) outs(%l0c)', 5],
      ['pto.tstore ins(%l0c) outs(%gm_c)   // PIPE_FIX: L0C -> GM (FixPipe)', 6]
    ],
    cpp: [
      ['// A5 Vector 侧 MXFP8 块量化 (32 元素共享 1 个 E8M0 指数)', 0],
      ['Tile<TileType::Vec, fp8_e4m3fn_t, 32, 64> q;', 1],
      ['Tile<TileType::Vec, fp8_e8m0_t, 32, 2> exp;', 1],
      ['TQUANT<1, QuantScaleAlg::OCP>(q, src, &exp, &max, &scale);', 2],
      ['// A5 Cube 侧分形加载与 MX 矩阵乘', 3],
      ['TLOAD(l1_a, gm_a);                 // PIPE_MTE2: GM -> L1 (ND2NZ)', 3],
      ['TMOV(l0a, l1_a);                   // PIPE_MTE1: L1 -> L0A (RowMajor/ZZ)', 4],
      ['TMOV(l0b, l1_b);                   // PIPE_MTE1: L1 -> L0B (ZN)', 4],
      ['TMATMUL_MX(l0c, l0a, sa, l0b, sb); // PIPE_M: 带 E8M0 缩放矩阵乘', 5],
      ['TSTORE(gm_c, l0c);                 // PIPE_FIX: L0C FP32 -> GM', 6]
    ]
  },
  vmi_to_vpto: {
    leftTitle: 'VMI 逻辑向量 IR (.pto)',
    rightTitle: 'VMIPAT LOWERED VPTO IR (A5 256B VReg)',
    rightLang: 'pto',
    note: 'VMI 层只写逻辑向量类型 !pto.vmi.vreg<128xf32>；VMIPAT 布局求解器根据硬件指令自然产出（如 f32→bf16 vcvt 产生 stride=2）自动插入 ensure_layout，并生成 256B 物理 VPTO 指令。',
    ir: [
      ['// 1. Surface VMI：前端只关心 128 个逻辑元素，不关心 256B 拆法', 0],
      ['%x = pto.vmi.load %ptr : !pto.ptr<f32, vec> -> !pto.vmi.vreg<128xf32>', 1],
      ['%y = pto.vmi.addf %x, %bias : !pto.vmi.vreg<128xf32>', 2],
      ['// 2. Layout Assignment 后：truncf 自然产出 lane_stride = 2', 3],
      ['%narrow = pto.vmi.truncf %y {saturate = "SAT"}', 3],
      ['    : !pto.vmi.vreg<128xf32, #pto.vmi.layout<contiguous>>', 3],
      ['    -> !pto.vmi.vreg<128xbf16, #pto.vmi.layout<contiguous, lane_stride = 2>>', 3],
      ['// 3. 显式重排为紧密连续，再存回 UB', 4],
      ['%dense = pto.vmi.ensure_layout %narrow', 4],
      ['    : !pto.vmi.vreg<128xbf16, #pto.vmi.layout<contiguous, lane_stride = 2>>', 4],
      ['    -> !pto.vmi.vreg<128xbf16, #pto.vmi.layout<contiguous>>', 4],
      ['pto.vmi.store %dense, %out : !pto.vmi.vreg<128xbf16>, !pto.ptr<bf16, vec>', 5]
    ],
    cpp: [
      ['// VMIPAT 展开后：128×f32 = 512B -> 拆为 2 个 256B 物理 !pto.vreg', 0],
      ['%p0 = pto.vlds %ptr[0]   : !pto.vreg<64xf32>  // lanes 0..63', 1],
      ['%p1 = pto.vlds %ptr[256] : !pto.vreg<64xf32>  // lanes 64..127', 1],
      ['%a0 = pto.vadd %p0, %b0  : !pto.vreg<64xf32>', 2],
      ['%a1 = pto.vadd %p1, %b1  : !pto.vreg<64xf32>', 2],
      ['// f32 -> bf16 物理指令每次产出隔行分布 (lane_stride = 2)', 3],
      ['%c0 = pto.vcvt %a0 {round = "R", sat = "SAT"} : !pto.vreg<64xf32> -> !pto.vreg<128xbf16>', 3],
      ['%c1 = pto.vcvt %a1 {round = "R", sat = "SAT"} : !pto.vreg<64xf32> -> !pto.vreg<128xbf16>', 3],
      ['// ensure_layout 降级为物理 vpack 打包为单个 256B bf16 寄存器', 4],
      ['%packed = pto.vpack %c0, %c1 : (!pto.vreg<128xbf16>, !pto.vreg<128xbf16>) -> !pto.vreg<128xbf16>', 4],
      ['pto.vsts %packed, %out[0] : !pto.vreg<128xbf16> // 单条 256B 写入 UB', 5]
    ]
  },
  mixed_fatobj: {
    leftTitle: 'MIXED BACKEND MODULE (.pto)',
    rightTitle: 'DRIVER DISPATCH & OBJECT LINKING',
    rightLang: 'bash',
    note: '同一 .pto 容器允许包含 pto.backend = "emitc" 和 pto.backend = "vpto" 两个子模块；Driver 自动分派编译，并由 ObjectEmission 链接成单个 fatobj。跨模块接口只允许 GM 指针与标量。',
    ir: [
      ['// 容器 module 包含两个不同后端的子模块', 0],
      ['module attributes {pto.target_arch = "a5"} {', 0],
      ['  // 子模块 A：走 EmitC 路径（适合快速接入 pto-isa Tile/Comm）', 1],
      ['  module @emitc_part attributes {pto.backend = "emitc"} {', 1],
      ['    func.func private @vpto_post(%gm: !pto.ptr<f32>, %n: i32)', 2],
      ['    func.func @entry(%x: !pto.ptr<f32>, %y: !pto.ptr<f32>, %n: i32)', 1],
      ['        attributes {pto.kernel} {', 1],
      ['      // Tile 加载、加和、写回 GM 后，调用 VPTO 子核做精细后处理', 1],
      ['      func.call @vpto_post(%y, %n) : (!pto.ptr<f32>, i32) -> ()', 2],
      ['      return', 1],
      ['    }', 1],
      ['  }', 1],
      ['  // 子模块 B：走 VPTO 路径（原生 LLVM 19 + VMI + 调度器）', 3],
      ['  module @vpto_part attributes {pto.backend = "vpto"} {', 3],
      ['    func.func @vpto_post(%gm: !pto.ptr<f32>, %n: i32) {', 3],
      ['      pto.vecscope { ... }', 3],
      ['      return', 3],
      ['    }', 3],
      ['  }', 3],
      ['}', 0]
    ],
    cpp: [
      ['# 1. 不传 --pto-backend 时，Driver 读取各子模块的 pto.backend 自动进入 Mixed 模式', 0],
      ['ptoas --pto-arch=a5 mixed_kernel.pto -o mixed_kernel.o', 0],
      ['# 2. Job 1 (emitc_part): PTO -> PlanMemory/InsertSync -> EmitC C++ -> bisheng -c -> emitc.o', 1],
      ['# 3. 跨子模块 ABI 校验：仅允许 GM 指针与标量，禁止 !pto.tile_buf / !pto.vmi.* 跨边界', 2],
      ['# 4. Job 2 (vpto_part):  PTO -> VMI/VMIPAT -> VPTO -> VPTOScheduler -> LLVM IR -> bisheng -c -> vpto.o', 3],
      ['# 5. ObjectEmission 统一打包：ld.lld -r 合并设备对象 + 生成 Host stub -> 最终 fatobj', 0]
    ]
  },
  pipe_comm: {
    leftTitle: 'CV MIX PIPE & COMM IR (.pto)',
    rightTitle: 'GENERATED PTO-ISA C++ (EmitC)',
    rightLang: 'cpp',
    note: 'A5 CV Mix 核内通过 TPipe（TALLOC/TPUSH/TPOP/TFREE）在 AIC 与 AIV 间异步接力，无需手工插跨核 flag；跨卡通信则通过 pto::comm::TPUT / TNOTIFY / TWAIT / TPUT_ASYNC 完成。',
    ir: [
      ['// 1. AIC -> AIV 核内跨核流水接力（TPipe）', 0],
      ['pto.section.cube {', 0],
      ['  %slot = pto.talloc_to_aiv %pipe : !pto.tile_buf<loc=vec, ...>', 1],
      ['  pto.tmatmul ins(%a, %b) outs(%acc)', 1],
      ['  pto.tpush_to_aiv %pipe, %acc : ...', 2],
      ['}', 0],
      ['pto.section.vector {', 0],
      ['  %in = pto.tpop_from_aic %pipe : !pto.tile_buf<loc=vec, ...>', 3],
      ['  pto.trelu ins(%in) outs(%out)', 3],
      ['  pto.tfree_from_aic %pipe', 4],
      ['}', 0],
      ['// 2. 跨 NPU 点对点写 + 信号通知（A3/A5 pto::comm）', 5],
      ['pto.comm.tput dst(%rmt_gm) src(%loc_gm) staging(%ub_tile)', 5],
      ['pto.comm.tnotify dst(%rmt_sig) value(%c1) {op = #pto.notify_op<set>}', 6]
    ],
    cpp: [
      ['// AIC 侧：分配槽位 -> 矩阵乘 -> 经 FixPipe 推入管道', 0],
      ['TALLOC(pipe_c2v);', 1],
      ['TMATMUL(acc, a, b);', 1],
      ['TPUSH(pipe_c2v, acc);', 2],
      ['// AIV 侧：从管道弹出 -> 向量计算 -> 释放槽位回给 AIC', 0],
      ['TPOP(pipe_c2v, in_tile);', 3],
      ['TRELU(out_tile, in_tile);', 3],
      ['TFREE(pipe_c2v);', 4],
      ['// 跨卡同步点对点写（经 UB 中转）与远端信号置位', 5],
      ['pto::comm::TPUT(rmt_gm, loc_gm, ub_tile);', 5],
      ['pto::comm::TNOTIFY(rmt_sig, 1, pto::comm::NotifyOp::Set);', 6]
    ]
  }
};
