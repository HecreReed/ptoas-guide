// Shared Glossary Knowledge Base (58 core terms with full detail pages & auto-link aliases)
'use strict';

const GLOSSARY_CATEGORIES = [
  { id: 'all', label: '全部术语' },
  { id: 'hw', label: '硬件与存储层级' },
  { id: 'compute', label: '计算与数据排布' },
  { id: 'sync', label: '同步与异步流水线' },
  { id: 'compiler', label: '编译器与 IR' },
  { id: 'dtype', label: '数据类型与微缩放' },
  { id: 'agentic', label: 'Agentic 芯片设计' }
];

const CAT_PILL = {
  hw: { cls: 'pill-blue', label: '硬件与存储' },
  compute: { cls: 'pill-violet', label: '计算与排布' },
  sync: { cls: 'pill-amber', label: '同步与流水线' },
  compiler: { cls: 'pill-green', label: '编译器与 IR' },
  dtype: { cls: 'pill-rose', label: '数据类型与量化' },
  agentic: { cls: 'pill-slate', label: 'Agentic 设计' }
};

const GLOSSARY_TERMS = [
  // ================= 硬件与存储层级 (15) =================
  {
    slug: 'aic',
    term: 'AIC',
    full: 'AI Cube Core · 矩阵计算核',
    cat: 'hw',
    scope: 'Ascend A3 / A5',
    aliases: ['AI Cube Core', 'AIC'],
    desc: '专门承担矩阵乘加（GEMM / Conv）的物理核心。在昇腾 A2/A3 与 A5 上采用 1 AIC : 2 AIV 分离部署架构，内部配有独立的 Scalar 单元、L1、L0A/L0B、BT/FP、Cube 与 L0C。',
    href: 'ascend/#sec-a3',
    linkLabel: '查看 SIM A1 / A2 硬件架构',
    specs: [
      { k: '核心职责', v: '高算力矩阵乘（tmatmul / tmatmul.mx / tgemv）与卷积（timg2col）' },
      { k: '物理核配比', v: '1 AIC : 2 AIV（分离式达芬奇核群）' },
      { k: '核内片上存储', v: 'L1 (512 KB)、L0A/L0B (各 64 KB)、L0C (A3 128 KB / A5 256 KB)、BT/FP' },
      { k: '核内指令队列', v: 'PIPE_S（标量发射）→ MTE2 / MTE1 / Cube (PIPE_M) / FixPipe (PIPE_FIX)' }
    ],
    mechanics: [
      {
        title: '四级存储流水分工',
        body: '矩阵数据从 GM/L2 经 MTE2 搬入 L1 Buffer（常转为 FRACTAL_NZ），再由 MTE1 搬入 L0A / L0B 与 BT 缓存，Cube 阵列在 PIPE_M 累加到 L0C，最后由 FixPipe（PIPE_FIX）随路量化、激活、还原排布写出。'
      },
      {
        title: 'A2/A3 与 A5 的跨核演进',
        body: '在 A2/A3 上 AIC 无法直接把 L0C 数据送给 AIV，必须经 GM RingFIFO（L2G2L）绕道显存并用 FFTS+ 同步；在 A5 上 FixPipe 新增 L0C→UB 直通（L2L）并配合 SC 信号量，实现零 GM 往返的 FlashAttention 协同。'
      },
      {
        title: 'PTO IR 核域声明',
        body: '在 CV Mix 混合核函数中，使用 pto.section.cube { ... } 显式标注由 AIC 执行的代码段，与 pto.section.vector 严格隔离并通过 TPipe 原语接力。'
      }
    ],
    example: {
      title: 'PTO IR 中的 AIC Cube 执行域示例',
      lang: 'pto',
      code: `pto.section.cube {
  %l1_a = pto.alloc_tile : !pto.tile_buf<mat, 64x64xf16>
  %l0a  = pto.alloc_tile : !pto.tile_buf<left, 64x64xf16>
  %l0b  = pto.alloc_tile : !pto.tile_buf<right, 64x64xf16>
  %l0c  = pto.alloc_tile : !pto.tile_buf<acc, 64x64xf32>
  pto.tload ins(%gm_a) outs(%l1_a)
  pto.tmov  ins(%l1_a) outs(%l0a)
  pto.tmatmul ins(%l0a, %l0b) outs(%l0c)
}`,
      caption: 'AIC 拥有独立的片上内存域（mat / left / right / acc）和独立 Scalar 调度器，与 AIV 并行推进。'
    },
    pitfalls: [
      'AIC 核内没有 UB 与通用 Vector ALU：不要试图在 pto.section.cube 内执行 Softmax、Exp 或逐元素向量运算。',
      '1 个 AIC 对应 2 个 AIV：在 CV Mix 算子切分（如 FlashAttention）中通常按行将 L0C 输出拆分（SplitM）分别喂给 AIV0 和 AIV1，避免单 AIV 成为瓶颈。'
    ],
    related: ['aiv', 'cube-unit', 'l1-buffer', 'l0a-l0b', 'l0c', 'fixpipe', 'tpipe']
  },
  {
    slug: 'aiv',
    term: 'AIV',
    full: 'AI Vector Core · 向量计算核',
    cat: 'hw',
    scope: 'Ascend A3 / A5',
    aliases: ['AI Vector Core', 'AIV'],
    desc: '专门承担逐元素、归约（Softmax / LayerNorm）、重排与量化计算的物理核心。A2/A3 为 UB-to-UB 执行模型；A5 升级为 Load/Store 32×256B VReg 寄存器文件 + SIMT 单元。',
    href: 'ascend/#sec-a5',
    linkLabel: '对照 A3 vs A5 AIV 差异',
    specs: [
      { k: '核心职责', v: '逐元素算术、超越函数、行/列归约、排序、量化（tquant.mx）与不规则索引' },
      { k: '核心片上 SRAM', v: 'UB：A2/A3 为 192 KB；A5 扩容至 256 KB（可复用 ≤128 KB 作 SIMT DCache）' },
      { k: '执行模型演进', v: 'A2/A3：UB-to-UB SIMD（无 VReg）；A5：32×256B VReg + 7 Mask + SIMT' },
      { k: '核内指令队列', v: 'PIPE_S → MTE2（GM→UB）/ Vector (PIPE_V) / MTE3（UB→GM 或 A5 UB→L1）' }
    ],
    mechanics: [
      {
        title: 'A2/A3 的 UB-to-UB 向量模式',
        body: 'A2/A3 上每条向量指令直接以 UB 字节偏移作为源/目标操作数，每次 Repeat 吞吐 256B。由于中间结果全部写回 UB，相邻依赖的 Vector 指令必须插入 pipe_barrier(PIPE_V) 保证片上可见性。'
      },
      {
        title: 'A5 的 32-VReg 寄存器与 SIMT 双模升级',
        body: 'A5 引入 32 个 256B 物理向量寄存器（VReg）与 7 个 Predicate Mask，Softmax 等多步融合算子通过 vlds 一次载入 VReg 后全程在寄存器内计算，零中间 UB 写回；同时新增 SIMT 线程域处理不规则分支与线程级 Shuffle。'
      }
    ],
    example: {
      title: 'A5 VPTO 路径下的 AIV 寄存器融合示例',
      lang: 'pto',
      code: `pto.section.vector {
  pto.vecscope {
    %vx = pto.vlds %ub_x : !pto.vreg<64xf32>
    %vm = pto.vcgmax %vx : !pto.vreg<64xf32>
    %vd = pto.vsub %vx, %vm : !pto.vreg<64xf32>
    %ve = pto.vexp %vd : !pto.vreg<64xf32>
    pto.vsts %ve, %ub_y : !pto.vreg<64xf32>
    pto.mem_bar "VST_VLD"
  }
}`,
      caption: '在 A5 上借助 VReg 与 vecscope，多步向量计算避免反复落回 UB，极大降低 UB 带宽争用。'
    },
    pitfalls: [
      'A2/A3 与 A5 的 UB 容量不同（192 KB vs 256 KB），迁移 Tiling 策略或开启 Ping-Pong Double Buffering 时需重新核算 UB 峰值占用。',
      '在 A5 上写融合向量核时，应控制同时活跃的 VReg ≤ 32、Mask ≤ 7，否则会触发昂贵的 UB Spill（或由 VPTOScheduler 启动 Remat）。'
    ],
    related: ['aic', 'ub', 'vreg', 'ub-to-ub-simd', 'simt', 'vpto', 'vecscope']
  },
  {
    slug: 'scalar-su',
    term: 'Scalar / SU (PIPE_S)',
    full: 'Scalar Unit · 标量控制与指令发射单元',
    cat: 'hw',
    scope: 'Ascend A3 / A5',
    aliases: ['Scalar Unit', 'PIPE_S', 'Scalar / SU'],
    desc: '每个 AIC 与 AIV 各自独立的控制面单元，负责地址计算、循环控制以及超前向各异步硬件队列（MTE2 / MTE1 / Vector / Cube / FixPipe / MTE3）发射指令。',
    href: 'ascend/#sec-sync',
    linkLabel: '查看 Scalar 超前发射动图',
    specs: [
      { k: '流水线标识', v: 'PIPE_S（标量指令流）' },
      { k: '核心功能', v: '循环迭代、地址/指针算术（addptr）、标量分支、向各物理队列发射命令' },
      { k: '执行特点', v: '超前非阻塞发射（Fire-and-Forget），后端执行队列按 FIFO 异步消化' },
      { k: '同步交互', v: '通过 set_flag/wait_flag、BufID、FFTS+ 或 SC 协调标量与数据队列' }
    ],
    mechanics: [
      {
        title: '控制面与数据面解耦',
        body: 'Scalar 核从 ICache 取指并用 DCache 存标量变量；遇到 tload / tmatmul / tadd 等数据指令时，PIPE_S 只需把指令描述符压入对应的硬件 FIFO（MTE2/M/V/MTE3）即可立即继续执行下一条标量循环代码，实现极高的指令级异步重叠。'
      },
      {
        title: '跨核等待时的代际差异',
        body: '在 A2/A3 上执行 wait_flag_dev（FFTS+ 跨核等待）会直接卡住整个 Scalar SU，导致该核无法继续往 MTE2/MTE3 等空闲队列发射预取指令；在 A5 上 SC 的 wait_intra_block 仅阻塞单个目标流水线，Scalar SU 保持自由推进。'
      }
    ],
    example: {
      title: 'PIPE_S 超前发射与队列异步解耦',
      lang: 'pto',
      code: `// PIPE_S 顺序发射，但 MTE2 与 PIPE_V 异步并行执行
pto.tload ins(%gm_x) outs(%ub_x)                  // 压入 MTE2 队列
pto.set_flag[<PIPE_MTE2>, <PIPE_V>, <EVENT_ID0>]  // MTE2 完成后发信号
pto.wait_flag[<PIPE_MTE2>, <PIPE_V>, <EVENT_ID0>] // V 队列挂起等信号
pto.tadd ins(%ub_x, %ub_y) outs(%ub_z)            // 压入 PIPE_V 队列`,
      caption: 'Scalar 核自身不会在 wait_flag 处停下，而是把 wait 指令投入目标队列由硬件门控。'
    },
    pitfalls: [
      '若 Scalar 标量指令要直接读取由 PIPE_V 或 MTE2 刚写入 UB 的某个标量值，必须插入 PIPE_V→PIPE_S 或 PIPE_MTE2→PIPE_S 的同步，否则标量会读到过期数据。',
      '循环内过度密集的标量分支/除法会让 PIPE_S 发射跟不上数据流水线（Scalar-Bound），应尽量把地址步进预计算为简单加法。'
    ],
    related: ['mte', 'eventid', 'ffts-plus', 'sc-semaphores', 'insertsync']
  },
  {
    slug: 'gm-hbm',
    term: 'GM / HBM',
    full: 'Global Memory / High Bandwidth Memory · 全局显存',
    cat: 'hw',
    scope: '通用 NPU / GPU',
    aliases: ['Global Memory', 'HBM', 'GM / HBM', 'GM'],
    desc: '全芯片所有计算核共享的片外高带宽显存。带宽远低于片上 SRAM（UB / L1 / L0），因此高性能算子核心目标都是通过 Tiling 与片上复用最小化 GM 往返次数。',
    href: 'ascend/#sec-a3',
    linkLabel: '查看存储层级拓扑',
    specs: [
      { k: '容量层级', v: '数十 GB 级（片外堆叠 HBM），全核共享可见' },
      { k: '访问通路', v: '大块张量经 L2 与 MTE2（读）/ MTE3 或 FixPipe（写）；标量控制数据经 Scalar↔DCache（dcci/dsb）双向读写；A5 另支持 SIMT __ldg/__stg 直访' },
      { k: '典型格式', v: 'ND Row-Major 连续张量，由 !pto.ptr<T> 与 !pto.tensor_view 描述' },
      { k: '性能特征', v: '高延迟、受限于显存带宽墙；需通过大突发长度 + Double Buffering 掩盖' }
    ],
    mechanics: [
      {
        title: '逻辑视图与异步 DMA 访问',
        body: '计算单元不能直接对 GM 地址做矩阵/向量算术，必须先通过 make_tensor_view + partition_tensor_view 构造逻辑窗口，再由 MTE2（tload）异步搬入 UB/L1，计算完经 MTE3/FixPipe（tstore）落盘。'
      },
      {
        title: '消除无效 GM 往返（算子融合的核心动机）',
        body: '对于 Softmax、LayerNorm、FlashAttention 等访存受限算子，每减少一次中间张量写回 GM 再读出，就能带来成倍的端到端加速。A5 引入 L2L 片上直通正是为了消除 A3 的 2 次 GM 往返。'
      }
    ],
    example: {
      title: '用 tensor_view 包装 GM 裸指针并切块搬入',
      lang: 'pto',
      code: `%tv = pto.make_tensor_view %gm_ptr, shape = [%M, %N] strides = [%N, %c1]
      : !pto.tensor_view<?x?xf16>
%pv = pto.partition_tensor_view %tv, offsets = [%r0, %c0], sizes = [32, 64]
      : !pto.tensor_view<?x?xf16> -> !pto.partition_tensor_view<32x64xf16>
pto.tload ins(%pv) outs(%ub_tile)`,
      caption: 'make_tensor_view 与 partition_tensor_view 是零拷贝元数据封装，真正的 HBM 事务发生在 tload/tstore。'
    },
    pitfalls: [
      '连续访问（Coalesced Burst）与离散单元素访问（mgather/mscatter）的有效 HBM 带宽相差可达一个数量级。',
      '跨 AI Core 通过 GM 交换中间数据时，单靠核内 EventID 不够，必须使用 syncall 或跨核信号确保写结果已刷出到全局可见层级。'
    ],
    related: ['l2-cache', 'ub', 'l1-buffer', 'tiling', 'roofline', 'l2g2l-vs-l2l']
  },
  {
    slug: 'l2-cache',
    term: 'L2 Cache',
    full: 'Level-2 Shared On-Chip Cache · 片上共享二级缓存',
    cat: 'hw',
    scope: 'Ascend A3 / A5',
    aliases: ['L2 Cache'],
    desc: '位于 GM 与所有 AIC/AIV 之间的片上共享缓存，用于缓存权重、高频输入以及跨核通信数据，降低片外 HBM 访问压力。',
    href: 'ascend/#sec-a3',
    linkLabel: '查看片上数据通路',
    specs: [
      { k: '层级位置', v: '介于片外 HBM (GM) 与各 AI Core 的 L1 / UB 之间' },
      { k: '共享范围', v: '全芯片（或 Die 内）所有 AIC 与 AIV 共同共享' },
      { k: '关键优化手段', v: 'tprefetch 异步预热、Swizzle 分块访问顺序提升权重 L2 命中率' },
      { k: '典型受益场景', v: '大 GEMM 权重多核复用、A3 L2G2L RingFIFO 热点命中' }
    ],
    mechanics: [
      {
        title: '透明缓存与非阻塞预取',
        body: 'MTE2 发起 tload 时硬件会自动先查询 L2 Cache；开发者可通过 pto.tprefetch 提前一轮迭代向 L2 发送非阻塞预取提示，在不改变数据语义的前提下显著压缩 MTE2 等待延迟。'
      },
      {
        title: '多核分块顺序（Swizzling）提升命中率',
        body: '当几十个 AI Core 并行切分大矩阵 M×N 时，按局部二维块（Swizzled Grid）分配核任务，可让相邻核同时复用同一批 A/B 权重切片，大幅提升 L2 命中率。'
      }
    ],
    example: {
      title: '循环内使用 tprefetch 提前预热下一轮 K 块到 L2',
      lang: 'pto',
      code: `scf.for %k = %c0 to %K step %c64 {
  %next_pv = pto.partition_tensor_view %tv_b, offsets = [%k_next, %n0], sizes = [64, 64]
  pto.tprefetch ins(%next_pv)  // 非阻塞预取提示，无需同步
  pto.tload ins(%cur_pv) outs(%l1_b)
  ...
}`,
      caption: 'tprefetch 只影响缓存驻留状态，不需要插入任何 EventID 或 barrier。'
    },
    pitfalls: [
      '如果单个工作集（Working Set）远大于 L2 容量且无规律扫过，过早 tprefetch 反而可能把正在复用的热块踢出 L2（Cache Thrashing）。'
    ],
    related: ['gm-hbm', 'l1-buffer', 'mte', 'tiling', 'l2g2l-vs-l2l']
  },
  {
    slug: 'l1-buffer',
    term: 'L1 Buffer (loc=mat)',
    full: 'Level-1 Matrix Buffer (__cbuf__) · 一级矩阵片上缓存',
    cat: 'hw',
    scope: 'Ascend A3 / A5',
    aliases: ['L1 Buffer', 'loc=mat', '__cbuf__', 'L1'],
    desc: 'AIC 核内 512 KB 片上 SRAM，32B 对齐，常以 FRACTAL_NZ 格式暂存矩阵分块，供 MTE1 搬入 L0A/L0B/BT 或供 FixPipe 写出。',
    href: 'ascend/#sec-a3',
    linkLabel: '查看 AIC 存储规格',
    specs: [
      { k: '物理容量', v: '512 KB / AIC（A2/A3 与 A5 均为 512 KB）' },
      { k: 'PTO 空间标记', v: 'loc=mat（EmitC 对应 __cbuf__ 地址空间）' },
      { k: '对齐要求', v: '32 字节对齐；推荐 FRACTAL_NZ 分形排布' },
      { k: '关联通路', v: 'MTE2（GM→L1）、MTE1（L1→L0A/L0B/BT/Scale）、FixPipe（L0C→L1）、A5 UB→L1' }
    ],
    mechanics: [
      {
        title: '承上启下的矩阵复用池',
        body: 'L0A/L0B 各仅 64 KB，而 L1 有 512 KB，因此大矩阵乘通常在 L1 驻留更大的 M/N 切片并用 Double Buffering 掩盖 MTE2，然后由高带宽的 MTE1 反复切小块喂给 L0A/L0B，显著减少对 GM/L2 的重复读取。'
      },
      {
        title: 'A5 跨核回流入口',
        body: '在 A5 FlashAttention 中，AIV 算完 Softmax 概率矩阵 P 后，可直接通过 UB→L1 硬件通道将 P（随路 ND→NZ）送入 AIC 的 L1 Buffer，免去 A3 写回 GM 再读回的开销。'
      }
    ],
    example: {
      title: '分配 L1 矩阵 Tile 并从 GM 搬入',
      lang: 'pto',
      code: `%l1_a = pto.alloc_tile : !pto.tile_buf<mat, 128x64xf16>
pto.tload ins(%gm_a_part) outs(%l1_a)   // MTE2: GM -> L1 (可随路 ND->NZ)
pto.tmov  ins(%l1_a_sub)  outs(%l0a)    // MTE1: L1 -> L0A (A2/A3 ZZ, A5 NZ)`,
      caption: 'PlanMemory 会根据所有 loc=mat Tile 的活跃区间静态规划 512 KB 内的字节偏移。'
    },
    pitfalls: [
      'A5 架构取消了 A2/A3 保留的 GM/L2 经 MTE2 直达 L0A/L0B 通路，所有矩阵数据统一经 L2 → L1 → L0A/L0B，编写可移植 IR 时应始终经过 L1。',
      '开启 L1 Double Buffering 时需核对 A 块 + B 块双份总容量不超过 512 KB。'
    ],
    related: ['aic', 'l0a-l0b', 'fractal-nz', 'mte', 'planmemory', 'l2g2l-vs-l2l']
  },
  {
    slug: 'l0a-l0b',
    term: 'L0A / L0B (loc=left / right)',
    full: 'Cube Left / Right Input Buffers (__ca__ / __cb__)',
    cat: 'hw',
    scope: 'Ascend A3 / A5',
    aliases: ['L0A / L0B', 'L0A', 'L0B', 'loc=left', 'loc=right'],
    desc: '直接喂给 Cube 矩阵单元的左右输入片上缓存，各 64 KB、512B 对齐。左矩阵 L0A 在 A2/A3 为 ZZ、在 A5 为 NZ 分形排布；右矩阵 L0B 统一为 ZN 分形排布。',
    href: 'ascend/fractal-nz/',
    linkLabel: '查看分形布局专题',
    specs: [
      { k: '物理容量', v: 'L0A = 64 KB，L0B = 64 KB（A3 / A5 相同）' },
      { k: 'PTO 空间标记', v: 'loc=left (__ca__) 与 loc=right (__cb__)' },
      { k: '对齐与排布', v: '512 字节对齐；L0A 在 A2/A3 为 ZZ、A5 为 NZ，L0B 为 ZN 分形' },
      { k: '搬运引擎', v: '由 PIPE_MTE1 执行 tmov（或 timg2col 卷积展开）从 L1 载入' }
    ],
    mechanics: [
      {
        title: '专为 16×16 脉动阵列设计的分形排布',
        body: 'L0A 存放左操作数（M×K，A2/A3 ZZ / A5 NZ）与 L0B 存放右操作数（K×N，ZN 排布），使 Cube 硬件能以单周期最高位宽同时馈送整行与整列，避免 Bank 冲突或转置气泡。'
      },
      {
        title: 'K 维循环双缓冲复用',
        body: '由于各 64 KB 容量有限，典型 K 维循环将 L0A/L0B 对半拆分为 32 KB × 2 双缓冲槽：Cube 正在计算当前 K 切片的同时，MTE1 异步搬入下一 K 切片，通过 EventID(M→MTE1) 或 A5 BufID 保护 WAR 依赖。'
      }
    ],
    example: {
      title: 'L0A / L0B 声明与 K 维矩阵乘累加',
      lang: 'pto',
      code: `%l0a = pto.alloc_tile : !pto.tile_buf<left, 64x64xf16>
%l0b = pto.alloc_tile : !pto.tile_buf<right, 64x64xf16>
pto.tmov ins(%l1_a) outs(%l0a)
pto.tmov ins(%l1_b) outs(%l0b)
pto.tmatmul.acc ins(%l0c, %l0a, %l0b) outs(%l0c)`,
      caption: 'L0A 与 L0B 专供 Cube 只读消费，不能作为 Vector 或 MTE3 的源/目标。'
    },
    pitfalls: [
      '512B 对齐要求比 L1/UB 的 32B 严格得多，切分 M/K/N 时必须保证满足 16×16 分形尺寸倍数。',
      '不要在 L0A/L0B 之间互相拷贝，也不要直接从 L0A/L0B 写回 GM。'
    ],
    related: ['l1-buffer', 'l0c', 'cube-unit', 'fractal-nz', 'mte', 'scale-l-r']
  },
  {
    slug: 'l0c',
    term: 'L0C (loc=acc)',
    full: 'Cube Accumulator Buffer (__cc__) · 矩阵累加缓存',
    cat: 'hw',
    scope: 'Ascend A3 / A5',
    aliases: ['L0C', 'loc=acc', '__cc__'],
    desc: '存放 Cube 矩阵乘累加结果的片上缓存（FP32 / INT32）。A2/A3 容量为 128 KB；A5 翻倍至 256 KB，支持更大输出分块并可经 FixPipe 片上直通 UB。',
    href: 'ascend/#sec-a5',
    linkLabel: '对比 A3 / A5 L0C 容量',
    specs: [
      { k: '物理容量', v: 'A2/A3：128 KB；A5：256 KB（容量翻倍）' },
      { k: 'PTO 空间标记', v: 'loc=acc（EmitC 对应 __cc__）' },
      { k: '累加精度', v: 'FP32（浮点 GEMM）或 INT32（整型量化 GEMM），硬件 512B 对齐（PlanMemory 规划 4096B）' },
      { k: '唯一读出通道', v: 'PIPE_FIX（FixPipe）：写出至 GM/L2/L1，A5 额外支持直通 AIV UB' }
    ],
    mechanics: [
      {
        title: 'K 维原地高精度累加',
        body: '矩阵乘首轮 K 块调用 pto.tmatmul（或 tmatmul.bias）初始化 L0C，后续 K 块全部调用 pto.tmatmul.acc 在 L0C 原地累加，整个 K 维遍历期间零写出开销，有效防止 FP16/FP8 累加精度损失。'
      },
      {
        title: 'Unit Flag 零槽位握手与 A5 L0C→UB 直通',
        body: 'Cube 与 FixPipe 通过硬件 2-bit Unit Flag 控制域（X_t[33:32]）自动接力。在 A5 上，256 KB L0C 不仅允许更大的 M×N 输出分块或双缓冲，还能经 FixPipe Dual SplitM/SplitN 直接将结果分送两颗 AIV 的 UB。'
      }
    ],
    example: {
      title: 'K 维循环首步清零 + 后续累加 + FixPipe 写出',
      lang: 'pto',
      code: `%l0c = pto.alloc_tile : !pto.tile_buf<acc, 64x64xf32>
// K == 0：初始化累加器
pto.tmatmul ins(%l0a_0, %l0b_0) outs(%l0c)
// K > 0：原地高精度累加（acc 在首位）
pto.tmatmul.acc ins(%l0c, %l0a_k, %l0b_k) outs(%l0c)
// 经 FixPipe 随路降精度与 NZ->ND 写出
pto.tstore ins(%l0c) outs(%gm_c)`,
      caption: 'L0C 不能被 MTE3 直接读取，所有写出操作都经过 FixPipe 硬件流水线。'
    },
    pitfalls: [
      '不要忘了 K 循环首步用 tmatmul（而非 tmatmul.acc），否则会叠加 L0C 中残留的上一块脏累加值。',
      'L0C 中单个元素占 4 字节（FP32/S32），因此 128 KB 最多容纳 32K 个元素（如 128×256 单缓冲或 128×128 双缓冲）。'
    ],
    related: ['cube-unit', 'fixpipe', 'unit-flag', 'l0a-l0b', 'l2g2l-vs-l2l']
  },
  {
    slug: 'ub',
    term: 'UB (loc=vec)',
    full: 'Unified Buffer · 向量统一片上缓存',
    cat: 'hw',
    scope: 'Ascend A3 / A5',
    aliases: ['Unified Buffer', 'loc=vec', '__ubuf__', 'UB'],
    desc: 'AIV 向量核核心片上 SRAM（32B 对齐）。A2/A3 为 192 KB（Vector 指令直接读写 UB）；A5 扩容至 256 KB（可复用 ≤128 KB 作为 SIMT DCache）。',
    href: 'ascend/#sec-types',
    linkLabel: '查看 UB 32B 对齐计算器',
    specs: [
      { k: '物理容量', v: 'A2/A3：192 KB（16 BG × 3 Bank × 4 KB）；A5：256 KB（8 BG × 2 × 16 KB）' },
      { k: 'PTO 空间标记', v: 'loc=vec（EmitC 对应 __ubuf__）' },
      { k: '硬件对齐约束', v: '起始地址与每行 Row Stride 均须 32 字节（256-bit）对齐' },
      { k: 'A5 增强特性', v: '支持与 32×256B VReg 通过 vlds/vsts 高速交换，且最多 128 KB 可切分给 SIMT DCache' }
    ],
    mechanics: [
      {
        title: 'PlanMemory 静态片上地址规划',
        body: 'UB 不存在运行期 malloc/free；PTOAS 的 PlanMemory Pass 在编译期分析所有 loc=vec 的 alloc_tile 活跃区间，通过代价驱动的 ReuseGroup 复用不重叠槽位，将静态字节偏移写回 alloc_tile 的 addr 属性，并在 EmitC 阶段生成确定性 TASSIGN(tile, addr)。'
      },
      {
        title: 'Valid Shape 与 Physical Shape 分离',
        body: '由于每行必须按 32B 向上对齐（例如 10 个 f32 = 40B 必须物理占 64B = 16 个 f32），Tile 类型同时记录逻辑 Valid Shape 与物理对齐尺寸，归约前用 tfillpad 清理尾部填充槽。'
      }
    ],
    example: {
      title: '在 UB 声明 Tile 并通过 PlanMemory 复用偏移',
      lang: 'pto',
      code: `%ub_x = pto.alloc_tile : !pto.tile_buf<vec, 32x64xf32>
%ub_y = pto.alloc_tile : !pto.tile_buf<vec, 32x64xf32>
pto.tload ins(%gm_x) outs(%ub_x)
pto.texp  ins(%ub_x) outs(%ub_y)
pto.tstore ins(%ub_y) outs(%gm_y)`,
      caption: '若 %ub_x 在 texp 后不再活跃，PlanMemory 可将其 UB 空间复用给后续不重叠的临时 Tile。'
    },
    pitfalls: [
      'UB 溢出（A2/A3 超 192 KB，A5 PlanMemory 可分配上限 248 KB = 253,952 B）会直接导致 PlanMemory 编译报错，需减小 Tiling 尺寸或缩短临时缓冲生命周期。',
      '非 32B 对齐的列数如果不做 tfillpad，在执行 trowsum / trowmax 时会把 UB 尾部旧残留值一起算进结果。'
    ],
    related: ['aiv', 'alignment-32b', 'planmemory', 'bank-conflict', 'vreg', 'ub-to-ub-simd']
  },
  {
    slug: 'bt-fp-buffer',
    term: 'BT / FP Buffer',
    full: 'BiasTable Buffer & FixPipe Buffer',
    cat: 'hw',
    scope: 'Ascend A3 / A5',
    aliases: ['BT / FP Buffer', 'BiasTable', 'BT Buffer', 'FP Buffer', 'loc=bias', 'loc=scaling'],
    desc: 'BT（loc=bias）存放矩阵乘 Bias 偏置（A3 1 KB / A5 4 KB）；FP（loc=scaling）存放 FixPipe 随路量化/反量化参数（A3 2 KB / A5 4 KB）。',
    href: 'ascend/#sec-a5',
    linkLabel: '查看 A3 vs A5 规格对照表',
    specs: [
      { k: 'BT Buffer (loc=bias)', v: 'A2/A3：1 KB（64B 对齐）；A5：4 KB — 存放偏置向量 b' },
      { k: 'FP Buffer (loc=scaling)', v: 'A2/A3：2 KB（128B 对齐）；A5：4 KB — 存放量化 Scale 参数' },
      { k: '加载通路', v: '均从 L1 搬入（BT 经 MTE1，FP 经 FixPipe 参数通道）' },
      { k: '性能价值', v: '将 Bias Add 与 Per-Channel 量化直接融合进 Cube/FixPipe，零额外 Vector 核开销' }
    ],
    mechanics: [
      {
        title: 'BT Buffer 与 tmatmul.bias',
        body: '执行 C = A×B + bias 时，MTE1 将 1×N 偏置向量从 L1 载入 BT Buffer，Cube 在首轮 K 切片累加初始化阶段直接把 BT 注入 L0C，无需等矩阵乘结束再起 Vector 核做广播加。'
      },
      {
        title: 'FP Buffer 与 FixPipe 随路缩放',
        body: '量化矩阵乘中，每通道（Per-Channel）缩放系数存放在 FP Buffer，FixPipe 在把 L0C 的 FP32/INT32 结果写回 GM/UB 时硬件实时乘入 Scale 并截断，免去一次完整 UB 往返。'
      }
    ],
    example: {
      title: '通过 loc=bias 加载 BT Buffer 并执行融合偏置矩阵乘',
      lang: 'pto',
      code: `%l1_bias = pto.alloc_tile : !pto.tile_buf<mat, 1x64xf32>
%bt      = pto.alloc_tile : !pto.tile_buf<bias, 1x64xf32>
pto.tload ins(%gm_bias) outs(%l1_bias)
pto.tmov  ins(%l1_bias) outs(%bt)
pto.tmatmul.bias ins(%l0a, %l0b, %bt) outs(%l0c)`,
      caption: 'A5 将 BT 与 FP 均扩容至 4 KB，能支撑更大 N 维度的分块一次完成偏置与随路缩放。'
    },
    pitfalls: [
      'BT Buffer 容量很小（A3 仅 1 KB = 256 个 f32），当 N 分块大于 256 时需要分段加载或切换策略。'
    ],
    related: ['aic', 'l1-buffer', 'l0c', 'fixpipe', 'scale-l-r']
  },
  {
    slug: 'scale-l-r',
    term: 'ScaleL / ScaleR',
    full: 'Microscaling Left / Right Scale Buffers',
    cat: 'hw',
    scope: 'Ascend A5',
    aliases: ['ScaleL / ScaleR', 'ScaleL', 'ScaleR'],
    desc: 'A5 新增的各 4 KB 专用片上缓存（PTO IR 统一使用 loc=scaling 空间与 fractal=32 布局，ScaleL 为 ZZ、ScaleR 为 NN），存放 OCP MXFP8 / MXFP4 的 !pto.f8E8M0 分组缩放因子，与 L0A/L0B 同步喂入 Cube MX 单元。',
    href: 'ascend/a5/mx-quant/',
    linkLabel: '查看 A5 MX 微缩放专题',
    specs: [
      { k: '硬件代数', v: 'Ascend A5 专属（A2/A3 无此缓存）' },
      { k: '物理容量', v: 'ScaleL = 4 KB，ScaleR = 4 KB' },
      { k: 'PTO 空间标记', v: 'loc=scaling（ScaleL=ZZ、ScaleR=NN，fractal=32）' },
      { k: '元素类型', v: '!pto.f8E8M0（OCP E8M0FNU，每 32 个 FP8/FP4 元素共享 1B 纯指数）' }
    ],
    mechanics: [
      {
        title: '双路同步喂入 Cube MX 阵列',
        body: '在 A5 执行 pto.tmatmul.mx 时，MTE1 一边把低比特矩阵数据搬入 L0A/L0B，一边把对应的 E8M0 块指数搬入 ScaleL/ScaleR；硬件乘法器按每 32 元素一组自动将左右指数相加并作用于乘积累加结果。'
      },
      {
        title: '免反量化直算',
        body: '传统低比特量化需先在 Vector 核反量化到 FP16 再送入 Cube，耗尽 UB 带宽；ScaleL/ScaleR 使 MXFP8/MXFP4 直接以压缩态进 Cube，实现真正的带宽与算力双倍红利。'
      }
    ],
    example: {
      title: 'A5 tmatmul.mx 搭配 loc=scaling（ScaleL / ScaleR）',
      lang: 'pto',
      code: `%l0a = pto.alloc_tile : !pto.tile_buf<left, 64x128xf8E4M3FN>
%sa  = pto.alloc_tile : !pto.tile_buf<loc=scaling, dtype=!pto.f8E8M0, rows=64, cols=4, blayout=row_major, slayout=row_major, fractal=32>
%l0b = pto.alloc_tile : !pto.tile_buf<right, 128x64xf8E4M3FN>
%sb  = pto.alloc_tile : !pto.tile_buf<loc=scaling, dtype=!pto.f8E8M0, rows=4, cols=64, blayout=col_major, slayout=col_major, fractal=32>
pto.tmatmul.mx ins(%l0a, %sa, %l0b, %sb) outs(%l0c)`,
      caption: 'K=128 按 32 元素一组划分，因此 ScaleL 形状为 64×4，ScaleR 形状为 4×64。'
    },
    pitfalls: [
      'ScaleL/ScaleR 的分组维度必须严格等于数据矩阵 K 维除以 32（OCP MX 固定块大小 32），否则校验报错。'
    ],
    related: ['mxfp8-mxfp4', 'e8m0fnu', 'fp8', 'fp4', 'l0a-l0b', 'cube-unit']
  },
  {
    slug: 'vreg',
    term: 'VReg (32 × 256B)',
    full: 'Vector Register File · 物理向量寄存器堆',
    cat: 'hw',
    scope: 'Ascend A5 / VPTO',
    aliases: ['32×256B VReg', '32-VReg', 'VReg'],
    desc: 'A5 AIV 新增的 32 个 256 字节物理向量寄存器（配 7 个 Mask 寄存器），支持 Softmax 等多步算子在寄存器内全程融合执行，彻底免去 A3 的中间 UB 反复读写与 pipe_barrier。',
    href: 'vpto/',
    linkLabel: 'VPTO 专题（待更新）',
    specs: [
      { k: '寄存器规模', v: '32 个物理向量寄存器 V0..V31（每个固定 256B = 2048-bit）' },
      { k: '配套掩码寄存器', v: '7 个物理 Predicate Mask 寄存器（P1..P7；P0 为常真无掩码）' },
      { k: '单寄存器元素数', v: '64 × FP32/INT32 · 128 × FP16/BF16 · 256 × FP8/INT8' },
      { k: '内部硬件分组', v: '每个 256B VReg 由 8 个 32B VCG（Vector Core Group）构成' }
    ],
    mechanics: [
      {
        title: '从 UB-to-UB 转向 Load/Store 寄存器架构',
        body: '数据经 pto.vlds / vldsx2 从 256 KB UB 加载到 VReg 后，连续的加减乘除、类型转换、组规约（vcgadd）和掩码选择全部在寄存器堆内由硬件记分板自动保序完成，最后仅用一次 pto.vsts 写回 UB。'
      },
      {
        title: '32 VReg 压力控制与有界重算',
        body: '256B 寄存器若发生 Spill（溢出写回 UB 再读回）代价极高。VPTO 后端的 VPTOScheduler 在 vecscope 窗口内同时监控活跃 VReg（≤32）与 Mask（≤7），超限时自动启用 Bounded Remat 重算廉价中间值。'
      }
    ],
    example: {
      title: '在 VPTO IR 中使用 256B 物理 !pto.vreg',
      lang: 'pto',
      code: `pto.vecscope {
  %v0 = pto.vlds %ptr_x : !pto.vreg<64xf32>
  %v1 = pto.vlds %ptr_y : !pto.vreg<64xf32>
  %v2 = pto.vadd %v0, %v1 : !pto.vreg<64xf32>
  pto.vsts %v2, %ptr_z : !pto.vreg<64xf32>
  pto.mem_bar "VST_VLD"
}`,
      caption: 'VPTO 直接面向物理 256B VReg 生成机器码，由 LLVM 19 寄存器分配器完成最终着色。'
    },
    pitfalls: [
      '手动展开过大循环因子或把过多中间结果跨越长距离保活，会瞬间打满 32 个 VReg 导致严重性能回退。',
      '物理 Mask 仅有 7 个，复杂多分支条件过滤时同样要注意 Mask 活跃数。'
    ],
    related: ['aiv', 'vpto', 'vmi', 'vmipat', 'vecscope', 'remat', 'mem-bar']
  },
  {
    slug: 'l2g2l-vs-l2l',
    term: 'L2G2L vs L2L',
    full: 'Local-to-Global-to-Local vs Local-to-Local On-Chip Direct',
    cat: 'hw',
    scope: 'Ascend A3 vs A5',
    aliases: ['L2G2L vs L2L', 'L2G2L', 'L2L'],
    desc: '跨核 CV Mix 算子（如 FlashAttention）的数据交换路径：A3 无片上直通，只能 L0C→GM→UB→GM→L1（L2G2L，2 次 GM 往返）；A5 支持 FixPipe L0C→UB 与 UB→L1 双向片上直通（L2L，0 次 GM 往返）。',
    href: 'ascend/#sec-a5',
    linkLabel: '对比 FlashAttention 动图',
    specs: [
      { k: 'L2G2L (A2/A3)', v: 'L0C → FixPipe → GM RingFIFO → MTE2 → UB → MTE3 → GM → MTE2 → L1' },
      { k: 'L2L (A5 新增)', v: 'L0C → FixPipe 片上直通 UB；AIV 算完经 UB→L1（随路 ND→NZ）回流 AIC' },
      { k: 'GM 流量对比', v: 'FlashAttention 每轮块迭代：A3 需 2 次 GM 往返；A5 为 0 次 GM 往返' },
      { k: '配套跨核同步', v: 'A3 使用 FFTS+（整核 SU 阻塞）；A5 使用 SC 32 信号量（单流水线阻塞）' }
    ],
    mechanics: [
      {
        title: '为什么 A3 不得不走 L2G2L',
        body: 'A2/A3 的 AIC 与 AIV 之间没有片上数据直连总线，虽然共享 L2 Cache 可部分缓解 HBM 压力，但逻辑上仍需在 GM 开辟环形 RingFIFO 缓冲区，且必须经过完整的 MTE3 写出与 MTE2 读回流水线。'
      },
      {
        title: 'A5 L2L 直通如何释放 CV Mix 算力',
        body: 'A5 在硬件上打通了 FixPipe L0C→UB（支持 Dual SplitM / SplitN 拆给 2 颗 AIV）与 MTE3 UB→L1 两条片上高速公路；同一套高层 TPipe 原语在编译到 A5 时自动降级为 L2L，彻底消除片外带宽瓶颈。'
      }
    ],
    example: {
      title: '同一份 TPipe IR 在 A3 (L2G2L) 与 A5 (L2L) 自动降级',
      lang: 'pto',
      code: `// AIC 侧推入 Q@K^T 分块 S
pto.section.cube {
  pto.talloc_to_aiv {id = 0, split = 0}
  pto.tmatmul ins(%l0a_q, %l0b_k) outs(%l0c_s)
  pto.tpush_to_aiv %l0c_s {id = 0, split = 0}  // A3 -> GM FIFO; A5 -> 片上 L0C->UB 直通!
}
// AIV 侧取出算 Softmax
pto.section.vector {
  %ub_s = pto.tpop_from_aic {id = 0, split = 0} : !pto.tile_buf<vec, 32x64xf32>
  ...
}`,
      caption: '使用高层 TPipe 抽象可让算子源码保持架构无关，由编译器按 --pto-arch 选择最优物理通路。'
    },
    pitfalls: [
      'A5 开启 L2L 时目标 UB 空间须由生产者-消费者共同遵守 TPipe 槽位容量，不可越界写覆盖。'
    ],
    related: ['flashattention', 'tpipe', 'ffts-plus', 'sc-semaphores', 'fixpipe', 'gm-hbm']
  },
  {
    slug: 'bank-conflict',
    term: 'Bank Conflict',
    full: 'SRAM Bank Conflict · 存储体访问冲突',
    cat: 'hw',
    scope: '通用芯片架构',
    aliases: ['Bank Conflict', '存储体访问冲突'],
    desc: '当同一周期多个并行内存请求落入同一个 SRAM Bank 时触发的串行化停顿。合理设置分块步长（Stride）与 32B/256B 对齐可显著减少 UB/L1 Bank Conflict。',
    href: 'ascend/#sec-types',
    linkLabel: '查看 32B 对齐与补齐',
    specs: [
      { k: '触发条件', v: '同一拍多个读写端口同时访问同一个物理 SRAM Bank 的不同地址' },
      { k: 'A3 UB 组织', v: '16 Bank Group × 3 Bank × 4 KB = 192 KB' },
      { k: 'A5 UB 组织', v: '8 Bank Group × 2 Bank × 16 KB = 256 KB' },
      { k: '缓解手段', v: '32B/256B 对齐、错开读写 Tile 偏移、A5 尽量留在 VReg 减少 UB 访存' }
    ],
    mechanics: [
      {
        title: '为什么多端口并发会冲突',
        body: '片上 SRAM 为了提供极高带宽被切成多个独立可并行访问的 Bank。在 A2/A3 的 UB-to-UB 指令中，单条指令同时需要读 Src0、读 Src1、写 Dst；如果三个缓冲区的行起始地址恰好落在同一个 Bank Group，就会被迫串行拆拍执行。'
      },
      {
        title: '软件与编译器规避策略',
        body: '一方面保证访问跨度对齐 32B/256B 并适当调整步长（Padding）；另一方面在 A5 上通过 VReg 驻留大幅减少 UB 读写频次，从根源上降低 Bank 竞争概率。'
      }
    ],
    example: {
      title: '步长错开与寄存器驻留规避 UB Bank Conflict',
      lang: 'pto',
      code: `// 反例：A3 上 Src0=0x0000、Src1=0x1000(4KB)、Dst=0x2000(8KB) 恰好对齐同 Bank 周期 → 三口串行拆拍
// 改善 1：错开偏移 (+256B) 或采用 RowPlusOne 补齐打破整周期同 Bank 碰撞
// 改善 2（A5）：vlds 载入 VReg 后在寄存器内连算，大幅降低 UB 端口竞争
%v0 = pto.vlds %ub_a[0]   : !pto.vreg<64xf32>
%v1 = pto.vlds %ub_b[256] : !pto.vreg<64xf32>
%v2 = pto.vmul %v0, %v1   : !pto.vreg<64xf32>`,
      caption: '错开 2 的大整数幂对齐步长并在 A5 将算术留在 VReg，可显著减少 UB Bank 串行停顿。'
    },
    pitfalls: [
      '2 的大整数幂步长（如恰好跨过所有 Bank 周期）容易造成所有线程/通道撞在同一个 Bank 上，必要时可检查 Tile 物理跨度。'
    ],
    related: ['ub', 'alignment-32b', 'vreg', 'ub-to-ub-simd', 'fractal-nz']
  },
  {
    slug: 'wse',
    term: 'WSE',
    full: 'Wafer-Scale Engine · 晶圆级计算引擎',
    cat: 'hw',
    scope: '通用架构概念',
    aliases: ['Wafer-Scale Engine', 'WSE'],
    desc: '将整片硅晶圆集成成单一超大芯片的架构路线，通过片上二维网格互联（NoC）与分布式片上 SRAM 消除传统多芯片封装与片外显存墙瓶颈。',
    href: '',
    linkLabel: '返回三大方向总览',
    specs: [
      { k: '集成尺度', v: '整片 300mm 晶圆级单一芯片，免除跨封装 SerDes / PCB 损耗' },
      { k: '核心存储特征', v: '分布式超大片上 SRAM 紧耦合海量计算阵列，带宽达 PB/s 级' },
      { k: '片上互联', v: '二维网格片上网络（2D Mesh NoC），极低延迟近邻通信' },
      { k: '编译挑战', v: '大规模空间映射（Spatial Mapping）、片上流式数据路由与负载均衡' }
    ],
    mechanics: [
      {
        title: '突破传统片外 HBM 内存墙',
        body: '传统 GPU/NPU 受限于单芯片光罩尺寸，模型权重不得不存放在片外 HBM 中反复搬运；WSE 架构通过在整片晶圆上铺设海量紧耦合 SRAM 与二维片上网络，让大部分权重与激活常驻片上。'
      },
      {
        title: '数据流与空间编译范式',
        body: '与传统面向单卡 HBM Tiling 的时间复用编程不同，晶圆级架构高度依赖编译器将算子图按空间切分并映射到网格阵列，最小化跨跳通信距离并平衡各核计算密度。'
      }
    ],
    example: {
      title: '芯片架构范式对照（概念）',
      lang: 'bash',
      code: `# 传统单封装 NPU/GPU：计算核 <--(片上 SRAM)--> L2 <--(HBM 显存墙)--> 外部显存
# 晶圆级架构 (WSE)：  数以十万计计算核 <--(2D Mesh NoC)--> 分布式片上 SRAM`,
      caption: '两种架构在存储层级、通信代价与编译器优化目标上存在根本差异。'
    },
    pitfalls: [
      '晶圆级架构虽大幅缓解片外内存带宽墙，但对晶圆良率冗余设计、供电散热以及分布式空间编译调度提出了极高要求。'
    ],
    related: ['gm-hbm', 'roofline', 'tiling', 'ppa', 'dse']
  },

  // ================= 计算与数据排布 (9) =================
  {
    slug: 'cube-unit',
    term: 'Cube Unit',
    full: 'Matrix Multiply-Accumulate Unit (16×16×16)',
    cat: 'compute',
    scope: 'Ascend A3 / A5',
    aliases: ['Cube Unit', 'Cube 单元', 'Cube 阵列', 'PIPE_M'],
    desc: 'AIC 内的三维脉动/矩阵乘加引擎，单拍完成 16×16×16（FP16/BF16）或更高吞吐的 FP8/FP4/MX 乘加并累加至 L0C。',
    href: 'ascend/#sec-a3',
    linkLabel: '查看 TMatmul 执行流程',
    specs: [
      { k: '流水线标识', v: 'PIPE_M（矩阵计算流水线）' },
      { k: '基础硬件维度', v: '16 × 16 × 16（FP16/BF16 每拍 4096 次乘加）' },
      { k: 'A5 新增精度', v: '原生支持 FP8 (E4M3/E5M2)、FP4 (E2M1) 与 OCP MXFP8/MXFP4 微缩放' },
      { k: '输入 / 输出缓存', v: '读 L0A + L0B (+ BT + ScaleL/R)，累加写 L0C' }
    ],
    mechanics: [
      {
        title: '三维脉动乘加与算力密度',
        body: 'Cube Unit 将 M×K×N 的矩阵乘法硬件化为单条高吞吐指令（pto.tmatmul / tmatmul.acc），是 AI 芯片总算力（TOPS/TFLOPS）的绝对主力，其峰值算力通常比同核 Vector ALU 高一个数量级以上。'
      },
      {
        title: '高效喂数与流水掩盖',
        body: '要让 Cube 接近理论 Roofline 屋顶，关键是避免 MTE1/MTE2 喂数饥饿：合理放大 M/N 分块提高算术强度，并在 K 维上用 L0A/L0B 双缓冲重叠搬运与计算。'
      }
    ],
    example: {
      title: 'Cube Unit 矩阵乘指令家族',
      lang: 'pto',
      code: `pto.tmatmul      ins(%l0a, %l0b) outs(%l0c)           // 初始化累加 C = A * B
pto.tmatmul.acc  ins(%l0c, %l0a, %l0b) outs(%l0c)     // 累加 C += A * B（acc 在首位）
pto.tmatmul.bias ins(%l0a, %l0b, %bt) outs(%l0c)      // 带偏置 C = A * B + b
pto.tmatmul.mx   ins(%l0a, %sa, %l0b, %sb) outs(%l0c) // A5 OCP MX 微缩放乘加`,
      caption: '四条核心指令覆盖初始化、K 维累加、偏置融合与 A5 微缩放低比特矩阵乘。'
    },
    pitfalls: [
      '当 M/K/N 不是 16 的倍数时，硬件仍按 16 分形计算，尾块必须补零以免污染累加结果且会损失有效利用率。'
    ],
    related: ['aic', 'l0a-l0b', 'l0c', 'fractal-nz', 'unit-flag', 'mxfp8-mxfp4']
  },
  {
    slug: 'ub-to-ub-simd',
    term: 'UB-to-UB SIMD',
    full: 'Memory-to-Memory Vector Execution Model',
    cat: 'compute',
    scope: 'Ascend A2 / A3',
    aliases: ['UB-to-UB SIMD', 'UB-to-UB'],
    desc: 'A2/A3 的向量执行方式：没有显式向量寄存器，每条向量指令（256B/repeat，64-lane FP32）直接从 UB 读取源操作数并把结果写回 UB，因此同流相邻依赖须插 pipe_barrier(PIPE_V)。',
    href: 'ascend/#sec-a3',
    linkLabel: '查看 A3 Softmax 动图',
    specs: [
      { k: '适用架构', v: 'Ascend A2 / A3（无 32×256B VReg 寄存器文件）' },
      { k: '单次发射宽度', v: '每 Repeat 处理 256 字节（64 × FP32 或 128 × FP16），配 64-bit Mask' },
      { k: '同步要求', v: '连续两条读写同一 UB 区域的 PIPE_V 指令之间须插入 pipe_barrier(PIPE_V)' },
      { k: 'VPTO 对应层', v: 'VPTOUbOps（28 个 pto.ub.* 指令，含 ub.set_mask）' }
    ],
    mechanics: [
      {
        title: '内存到内存的重复步进（Repeat + Stride）',
        body: '指令本身编码源/目 UB 地址、块步长（Block/Repeat Stride）、重复次数（Repeat，最高 255）和有效通道掩码（Mask），单条发射即可扫过一整块 UB Tile，省去标量内层循环开销。'
      },
      {
        title: '中间结果落 UB 的代价',
        body: '在 Softmax（max → sub → exp → sum → div）这类多步链式向量算子中，每一步输出都必须先写回 UB 再被下一步从 UB 读出，并在步间插入 pipe_barrier(PIPE_V)，这也是 A5 引入 32-VReg 寄存器架构的直接原因。'
      }
    ],
    example: {
      title: 'A2/A3 VPTOUbOps 的 UB-to-UB 向量指令示意',
      lang: 'pto',
      code: `pto.ub.set_mask 64                       // 设置单拍有效通道数 (256B / 4B)
pto.ub.vadd %ub_dst, %ub_src0, %ub_src1 {repeat = 4}
pto.barrier <PIPE_V>                     // 同管道 UB 写后读保序
pto.ub.vexp %ub_out, %ub_dst {repeat = 4}`,
      caption: 'A2/A3 上无需 vlds/vsts，直接以 UB 地址驱动 Vector ALU。'
    },
    pitfalls: [
      '遗漏相邻依赖指令间的 pipe_barrier(PIPE_V) 会导致偶发数值错误（后条指令提前读到 UB 旧值）；InsertSync Pass 会自动补全。'
    ],
    related: ['aiv', 'ub', 'pipe-barrier', 'vreg', 'vpto']
  },
  {
    slug: 'simt',
    term: 'SIMT',
    full: 'Single Instruction, Multiple Threads · 单指令多线程',
    cat: 'compute',
    scope: 'Ascend A5 / GPU',
    aliases: ['SIMT'],
    desc: 'A5 AIV 新增的线程级并行执行单元（Warp + Threads，可复用 ≤128 KB UB 作 DCache），适合不规则访存、稀疏索引、标量密集分支等传统宽 SIMD 不擅长的算子。',
    href: 'ascend/#sec-a5',
    linkLabel: '查看 A5 SIMT 单元位置',
    specs: [
      { k: '硬件代数', v: 'Ascend A5 AIV 新增（A2/A3 无 SIMT 单元）' },
      { k: '缓存共享', v: '最多可从 256 KB UB 中划分 128 KB 作为 SIMT 数据缓存（DCache）' },
      { k: 'PTO IR 原语', v: 'pto.section.simt / pto.simt_launch / pto.shuffle_bfly' },
      { k: '擅长场景', v: '动态稀疏索引、复杂条件分支、不规则归约、Warp 蝶形寄存器 Shuffle' }
    ],
    mechanics: [
      {
        title: 'SIMD 与 SIMT 异构互补',
        body: '规整的连续大向量计算（如 Elementwise、Exp、规则 Softmax）继续走 256B 宽 SIMD/VReg 获得最高能效比；遇到每个元素控制流不同、稀疏查表或线程协作归约时，可直接在同一 Kernel 中切入 SIMT 执行域。'
      },
      {
        title: 'Warp 内无内存寄存器交换（Shuffle）',
        body: '通过 pto.shuffle_bfly 等蝶形交换指令，同一线程束内的相邻线程可在 log2(N) 步内直接交换寄存器数据完成快速归约，无需绕道共享 UB 内存。'
      }
    ],
    example: {
      title: 'A5 SIMT 执行域与蝶形 Shuffle 示例',
      lang: 'pto',
      code: `pto.section.simt <<<32, 1, 1>>> {
  %peer  = pto.shuffle_bfly %val, %c1 : f32
  %sum1  = arith.addf %val, %peer : f32
  %peer2 = pto.shuffle_bfly %sum1, %c2 : f32
  %sum2  = arith.addf %sum1, %peer2 : f32
}`,
      caption: 'Warp 内线程直接通过蝶形掩码 XOR 交换寄存器，零 UB 访存完成局部归约。'
    },
    pitfalls: [
      '开启 SIMT DCache 会占用 AIV 的 256 KB UB 空间（最高 128 KB），需为同核 SIMD 向量缓冲区留足余量。',
      'Warp 内严重分支发散（Warp Divergence）仍会降低有效吞吐，应尽量让同束线程走一致分支。'
    ],
    related: ['aiv', 'ub', 'vreg', 'vpto']
  },
  {
    slug: 'fixpipe',
    term: 'FixPipe (PIPE_FIX)',
    full: 'Fixed-Function Post-Processing Pipeline · 矩阵后处理直通管',
    cat: 'compute',
    scope: 'Ascend A3 / A5',
    aliases: ['FixPipe', 'PIPE_FIX'],
    desc: '挂载在 L0C 出口的专用硬件后处理管道，可在 L0C 写出到 GM/L2/L1（以及 A5 上的 UB）途中随路完成偏置、量化/反量化、激活与 NZ→ND 格式转换。',
    href: 'ascend/#sec-a3',
    linkLabel: '查看 TMatmul FixPipe 阶段',
    specs: [
      { k: '流水线标识', v: 'PIPE_FIX（固定功能融合后处理管道）' },
      { k: '数据通路', v: 'L0C → GM/L2、L0C → L1；A5 新增 L0C → AIV UB 片上直通' },
      { k: '随路融合能力', v: 'FP32→FP16/BF16/INT8 转换、Per-Channel 量化（FP Buffer）、ReLU、NZ→ND' },
      { k: '同步机制', v: '与 Cube (PIPE_M) 间使用 2-bit Unit Flag 硬件控制域自动握手' }
    ],
    mechanics: [
      {
        title: '零额外 UB 往返的 Epilogue 融合',
        body: '矩阵乘累加结果在 L0C 中是 FP32 分形格式。若没有 FixPipe，就需要先落盘或搬到 UB 再做转精度、量化、ReLU 和格式还原；FixPipe 把这三步全部硬件流水化，数据出 L0C 的同时即刻变成目标格式与精度。'
      },
      {
        title: 'A5 Dual SplitM / SplitN 跨核直写',
        body: 'A5 上 FixPipe 不仅把 FP Buffer 扩容至 4 KB，还支持直接把 L0C 矩阵按行或列拆开送入两颗 AIV 的 UB，支撑零 GM 往返的 FlashAttention。'
      }
    ],
    example: {
      title: 'L0C 经 FixPipe 随路转换与写出',
      lang: 'pto',
      code: `// Cube 写完 L0C 后置位 Unit Flag (acc 在首位)
pto.tmatmul.acc ins(%l0c, %l0a, %l0b) outs(%l0c)
// FixPipe 消费 Unit Flag，随路 FP32->FP16 + NZ->ND 写出
pto.tstore ins(%l0c) outs(%gm_c)
// VPTO 物理指令对应：pto.mte_l0c_gm`,
      caption: 'FixPipe 把精度转换、激活与布局还原全部隐藏在 L0C 写回延迟中。'
    },
    pitfalls: [
      '复杂的非线性激活（如 Softmax、GELU、SiLU）无法在 FixPipe 内完成，必须交给 AIV 向量核处理。'
    ],
    related: ['l0c', 'cube-unit', 'bt-fp-buffer', 'unit-flag', 'fractal-nz', 'l2g2l-vs-l2l']
  },
  {
    slug: 'fractal-nz',
    term: 'FRACTAL_NZ / ZZ / ZN',
    full: 'Fractal Tiled Matrix Layouts · 分形矩阵排布',
    cat: 'compute',
    scope: 'Ascend Cube',
    aliases: ['FRACTAL_NZ', 'FRACTAL_ZZ', 'FRACTAL_ZN'],
    desc: '按 16×C0 硬件分形块组织的内存排布：NZ（L1、L0C 及 A5 L0A 格式，块间列主序、块内行主序）、ZZ（A2/A3 L0A 左矩阵及 MX ScaleL 格式）、ZN（L0B 右矩阵格式），匹配 Cube 取数带宽与 Bank 映射。',
    href: 'ascend/fractal-nz/',
    linkLabel: '查看分形布局专题',
    specs: [
      { k: '基本分形粒度', v: '32B 规范块：f32 为 16×8、f16/bf16 为 16×16、fp8/i8 为 16×32（L0C 硬件原生 16×16）' },
      { k: 'FRACTAL_NZ', v: 'L1 / L0C 与 A5 L0A 格式：大块间列主序（N）、块内行主序（Z）' },
      { k: 'FRACTAL_ZZ', v: 'A2/A3 L0A 左矩阵与 MX ScaleL 格式：块间与块内均按行主序（Z）排布' },
      { k: 'FRACTAL_ZN', v: 'L0B 右矩阵输入格式：块间行主序（Z）、块内列主序（N）以适配转置乘' }
    ],
    mechanics: [
      {
        title: '硬件随路转换消除软件重排开销',
        body: 'GM 中的张量通常是普通行优先 ND Layout。MTE2 搬入 L1 时硬件自动随路执行 ND→NZ；MTE1 搬入 L0A/L0B 时自动完成 NZ→ZZ(A2/A3)/NZ(A5) 与 NZ→ZN；计算完毕后 FixPipe 写出时自动执行 NZ→ND，开发者无需手写重排循环。'
      },
      {
        title: '为什么采用分形排布',
        body: '常规行优先矩阵在按列读取 B 矩阵时会产生严重跨步跳访与 Bank 冲突；按 16×16 分形打包后，每个分形块在物理 SRAM 中连续占据 512 字节，正好匹配 L0A/L0B 512B 对齐和 Cube 单拍取数位宽。'
      }
    ],
    example: {
      title: '分形排布在矩阵乘全链路中的自动转换',
      lang: 'bash',
      code: `GM (ND Row-Major)
  ──[MTE2: ND→NZ]──▶ L1 Buffer (FRACTAL_NZ)
  ──[MTE1: 随路转换]──▶ L0A (A2/A3: ZZ · A5: NZ) / L0B (ZN)
  ──[Cube PIPE_M]──▶ L0C (FRACTAL_NZ, FP32)
  ──[FixPipe: NZ→ND]──▶ GM (ND Row-Major)`,
      caption: '整条链路的布局转换均由搬运引擎在数据流动途中硬件完成。'
    },
    pitfalls: [
      'AIV 向量核按行优先 ND 视角操作 UB 数据；若通过 FixPipe 直接把 L0C 送入 UB，须确保格式转换配置为 ND 或在后续算子中匹配分形索引。'
    ],
    related: ['nd-layout', 'l1-buffer', 'l0a-l0b', 'cube-unit', 'fixpipe']
  },
  {
    slug: 'nd-layout',
    term: 'ND Layout',
    full: 'N-Dimensional Row-Major Layout · 常规多维连续排布',
    cat: 'compute',
    scope: '通用张量格式',
    aliases: ['ND Layout', 'Row-Major'],
    desc: '深度学习框架（PyTorch 等）在 GM 中默认的常规多维行优先布局。MTE2 搬入 L1 时可硬件随路完成 ND→NZ 转换，FixPipe 写出时可完成 NZ→ND 还原。',
    href: 'ascend/#sec-types',
    linkLabel: '查看 Tile 视图与排布',
    specs: [
      { k: '排布顺序', v: '最内维（最后一维）在内存中地址连续（C-Contiguous / Row-Major）' },
      { k: '适用位置', v: 'GM 全局显存张量、UB 向量核 Tile 默认视角' },
      { k: '硬件随路互转', v: 'MTE2 支持 ND→NZ（读入 L1）；FixPipe 支持 NZ→ND（写出 L0C）' },
      { k: '对齐注意', v: '进入 UB 后每行物理跨度须向上 32B 对齐（Valid Shape ≤ Physical Shape）' }
    ],
    mechanics: [
      {
        title: '框架接口标准格式',
        body: '上层 PyTorch / MindSpore 张量在 HBM 中默认采用 ND（如 [B, S, H] 或 [M, K]）。在 PTO IR 中通过 make_tensor_view 指定 shape 与 strides 即可零拷贝描述任意连续或非连续（Strided）ND 视图。'
      }
    ],
    example: {
      title: '构造 2D ND 行优先张量视图',
      lang: 'pto',
      code: `// 行步长 = N，列步长 = 1（标准 ND Row-Major）
%tv = pto.make_tensor_view %ptr, shape = [%M, %N] strides = [%N, %c1]
      : !pto.tensor_view<?x?xf32>`,
      caption: '通过调整 strides 也可以直接描述转置视图或子切片视图，无需在 GM 拷贝。'
    },
    pitfalls: [
      '当 ND 张量最后一维不是 32B 整数倍时，MTE2 搬入 UB 会触发硬件补齐（Pad），归约前应配合 tfillpad 确保尾槽安全。'
    ],
    related: ['fractal-nz', 'gm-hbm', 'alignment-32b', 'tiling']
  },
  {
    slug: 'flashattention',
    term: 'FlashAttention / Online Softmax',
    full: 'IO-Aware Fused Attention · 分块融合注意力',
    cat: 'compute',
    scope: 'AI 算子核心模式',
    aliases: ['FlashAttention', 'Online Softmax'],
    desc: '通过将 Q/K/V 按 Tile 分块并在片上以 Online Softmax（动态维护行最大值 m 与指数和 l）迭代更新，避免将完整的 N×N 注意力矩阵 S/P 落盘到 HBM，是检验 AIC↔AIV 跨核协同效率的经典算子。',
    href: 'ascend/#sec-a5',
    linkLabel: '对比 A3/A5 FlashAttention',
    specs: [
      { k: '核心算法', v: '按 Q/KV 分块 + 在线维护 (m_i, l_i) 增量重缩放 O_i' },
      { k: 'HBM IO 复杂度', v: '从 O(N²) 降至 O(N²d / M_SRAM)，长序列加速数倍' },
      { k: 'A3 执行路径', v: 'AIC (Q@K^T) → GM RingFIFO → FFTS+ → AIV (Online Softmax) → GM → AIC (P@V)' },
      { k: 'A5 执行路径', v: 'AIC → FixPipe L0C→UB 直通 → SC → AIV (32-VReg 融合) → UB→L1 回流 → AIC' }
    ],
    mechanics: [
      {
        title: 'Online Softmax 递推公式',
        body: '传统 Softmax 需要扫完一整行 N 个分数才能算全局 max 和 sum；Online Softmax 每收到新一块 S_j = Q_i K_j^T，只更新局部最大值 m_new = max(m_old, rowmax(S_j))，并用修正因子 exp(m_old - m_new) 对旧累积和 l 与旧输出 O 在线重缩放，只需一次遍历。'
      },
      {
        title: 'AIC 与 AIV 异构流水接力',
        body: 'Q@K^T 和 P@V 属于高算力矩阵乘（运行在 AIC Cube），而 Online Softmax（trowmax / trowexpandsub / texp / trowsum / trowexpanddiv）运行在 AIV Vector。通过 TPipe 将两者的多个分块流水化重叠，使 AIC 与 AIV 同时满载。'
      }
    ],
    example: {
      title: 'FlashAttention 单步 Online Softmax 核心向量更新',
      lang: 'pto',
      code: `pto.trowmax ins(%ub_s) outs(%m_cur)
pto.tmax    ins(%m_old, %m_cur) outs(%m_new)
pto.trowexpandsub ins(%ub_s, %m_new) outs(%ub_p)
pto.texp    ins(%ub_p) outs(%ub_p)             // P_j = exp(S_j - m_new)
pto.tsub    ins(%m_old, %m_new) outs(%alpha)
pto.texp    ins(%alpha) outs(%alpha)           // alpha = exp(m_old - m_new)`,
      caption: '利用 alpha 因子实时修正历史累加输出 O，避免在 HBM 中物化 N×N 中间矩阵。'
    },
    pitfalls: [
      'Online Softmax 的行最大值 m 与指数和 l 必须保持 FP32 累加精度，直接用 FP16 极易产生下溢或 NaN。',
      '因果注意力（Causal Mask）下三角尾块须配合 ttri 填 -∞，避免未来 token 泄漏进 Softmax。'
    ],
    related: ['l2g2l-vs-l2l', 'tpipe', 'aic', 'aiv', 'ffts-plus', 'sc-semaphores', 'vreg']
  },
  {
    slug: 'roofline',
    term: 'Roofline Model',
    full: 'Compute vs Memory Bandwidth Roofline · 屋顶线性能模型',
    cat: 'compute',
    scope: '性能分析',
    aliases: ['Roofline Model', 'Roofline', '算术强度'],
    desc: '以算术强度（FLOPs / Byte）区分算子属于计算受限（Compute-Bound，如大 GEMM）还是访存受限（Memory-Bound，如 Softmax / Elementwise），指导算子融合与 Tiling 策略。',
    href: '',
    linkLabel: '',
    specs: [
      { k: '核心公式', v: 'Attainable Perf = min(Peak FLOPS, Arithmetic_Intensity × Peak BW)' },
      { k: '拐点（Ridge Point）', v: 'Peak FLOPS / Peak HBM Bandwidth（现代 AI 芯片通常为数百 FLOPs/Byte）' },
      { k: 'Memory-Bound 算子', v: 'Elementwise、RMSNorm、Softmax、Decode 阶段 GEMV（算术强度低）' },
      { k: 'Compute-Bound 算子', v: '大 Batch / Prefill 阶段 GEMM、大通道卷积（算术强度高于拐点）' }
    ],
    mechanics: [
      {
        title: '用算术强度定位真正的瓶颈',
        body: '如果一个算子落在 Roofline 斜坡段（Memory-Bound），再怎么优化算术指令发射数都无法提速，唯一有效手段是减少 HBM 读写字节数——即算子融合（Kernel Fusion）、低比特量化（FP8/MXFP4）或利用 A5 L2L 片上直通。'
      },
      {
        title: '用 Tiling 抬高有效算术强度',
        body: '对于矩阵乘 C[M,N] = A[M,K]×B[K,N]，分块越大则每次从 GM 搬入的 A/B 字节被 Cube 复用次数越多（复用率 ~ M·N/(M+N)），从而将算子推向 Roofline 水平算力屋顶。'
      }
    ],
    example: {
      title: '典型算子算术强度估算对照',
      lang: 'bash',
      code: `# 1. Vector Add (z = x + y, FP16): 1 FLOP / (3 * 2B) = 0.17 FLOPs/Byte  --> 严重 Memory-Bound
# 2. GEMV (M=1, K=4096, N=4096, FP16): ~1 FLOP/Byte                     --> 严重 Memory-Bound (受益于 MXFP4 压缩)
# 3. GEMM (M=N=K=4096, FP16): 2*M*N*K / (2*(MK+KN+MN)) ≈ 1365 FLOPs/B  --> Compute-Bound (需吃满 Cube)`,
      caption: '理解算子处于 Roofline 的哪一侧，是选择融合、量化还是 Tiling 调优的第一步。'
    },
    pitfalls: [
      '不要只看 HBM Roofline：在 A2/A3 上如果 UB Bank 冲突或中间反复落 UB，算子还可能受限于片上 UB 带宽或 Scalar 发射速率。'
    ],
    related: ['tiling', 'gm-hbm', 'flashattention', 'mxfp8-mxfp4', 'ppa']
  },
  {
    slug: 'tiling',
    term: 'Tiling',
    full: 'Loop Tiling / Tensor Blocking · 张量分块切分',
    cat: 'compute',
    scope: '算子编译核心',
    aliases: ['Loop Tiling', 'Tiling'],
    desc: '将无法整体放入片上 SRAM（UB / L1 / L0）的大张量切分为适配硬件容量与对齐约束的二维/多维子块（Tile），在片上循环搬运与计算以最大化数据局部性。',
    href: 'ascend/#sec-types',
    linkLabel: '查看 Tile 类型系统',
    specs: [
      { k: '切分目标', v: '适配 UB (192/256 KB)、L1 (512 KB)、L0A/L0B (64 KB)、L0C (128/256 KB)' },
      { k: '两级维度', v: '核间切分（SPMD Multi-Core）+ 核内循环切分（Single-Core Loop）' },
      { k: 'PTO 核心原语', v: 'pto.partition_tensor_view（零拷贝窗口滑动）+ pto.alloc_tile' },
      { k: '关键权衡', v: '分块越大复用越好，但须留足 Double Buffering 双份空间与 32B/512B 对齐' }
    ],
    mechanics: [
      {
        title: '核间 SPMD 与核内流水两级切分',
        body: '外层根据 get_block_idx() 把大矩阵按输出块均衡分派到多颗 AIC/AIV；内层在单核循环里通过 partition_tensor_view 沿归约维（如 K 维或序列维）逐块搬入片上 SRAM，配合 Ping-Pong 掩盖访存。'
      },
      {
        title: '尾块（Tail Tile）处理',
        body: '当张量总维度不能被分块尺寸整除时，最后一个分块会出现 Valid Shape < Physical Shape；PTO 通过动态 valid_shape 参数与 tfillpad 避免为尾块编写重复代码。'
      }
    ],
    example: {
      title: '核内循环按 Tile 分块搬运计算',
      lang: 'pto',
      code: `scf.for %i = %c0 to %N step %c64 {
  %pv_x = pto.partition_tensor_view %tv_x, offsets = [%row, %i], sizes = [32, 64]
  %pv_y = pto.partition_tensor_view %tv_y, offsets = [%row, %i], sizes = [32, 64]
  pto.tload  ins(%pv_x) outs(%ub_x)
  pto.trelu  ins(%ub_x) outs(%ub_y)
  pto.tstore ins(%ub_y) outs(%pv_y)
}`,
      caption: '标准 PTO 核内 Tiling 模板：分块视图 → 搬入 → 片上计算 → 写回。'
    },
    pitfalls: [
      '盲目追求最大单块尺寸往往会挤掉 Double Buffering 空间，使 MTE2 与计算串行化，实测性能反而不如半尺寸双缓冲。'
    ],
    related: ['gm-hbm', 'ub', 'l1-buffer', 'double-buffering', 'alignment-32b', 'roofline']
  },

  // ================= 同步与异步流水线 (11) =================
  {
    slug: 'mte',
    term: 'MTE1 / MTE2 / MTE3',
    full: 'Memory Transfer Engines · 异步数据搬运引擎',
    cat: 'sync',
    scope: 'Ascend A3 / A5',
    aliases: ['PIPE_MTE1', 'PIPE_MTE2', 'PIPE_MTE3', 'MTE1', 'MTE2', 'MTE3'],
    desc: '三条独立 DMA 流水线：MTE2 负责 GM/L2 → 片上（UB / L1）；MTE1 负责 AIC 片内 L1 → L0A/L0B/BT/Scale；MTE3 负责 UB → L2/GM（A5 上还支持 UB→L1 跨核回流）。',
    href: 'ascend/#sec-sync',
    linkLabel: '查看六条硬件流水线',
    specs: [
      { k: 'PIPE_MTE2', v: 'GM/L2 → UB (AIV) 或 L1 (AIC)；对应 pto.tload / mte_gm_ub / mte_gm_l1' },
      { k: 'PIPE_MTE1', v: 'AIC 片内 L1 → L0A/L0B/BT/Scale；对应 pto.tmov / timg2col / mte_l1_l0a' },
      { k: 'PIPE_MTE3', v: 'UB → L2/GM（A5 新增 UB→L1 跨核回流）；对应 pto.tstore / mte_ub_gm' },
      { k: '并发特性', v: '与 PIPE_V、PIPE_M、PIPE_FIX 完全独立异步并行执行' }
    ],
    mechanics: [
      {
        title: '异步解耦带来计算与搬运重叠',
        body: 'Scalar 核向 MTE2/MTE1/MTE3 发射指令后立即返回，搬运引擎在后台自主完成 2D 突发传输与格式变换（如 ND→NZ、Img2Col），使 Vector/Cube 能够在同一时刻计算上一个分块。'
      },
      {
        title: '跨流水线同步边界',
        body: '因为三条 MTE 与计算管线异步推进，必须在搬运与计算交界处用 EventID（set_flag/wait_flag）或 A5 BufID（get_buf/rls_buf）保护 RAW 与 WAR 冒险。'
      }
    ],
    example: {
      title: 'AIV 上 MTE2 / PIPE_V / MTE3 三级流水协同',
      lang: 'pto',
      code: `pto.tload ins(%gm_x) outs(%ub_x)                  // PIPE_MTE2
pto.set_flag[<PIPE_MTE2>, <PIPE_V>, <EVENT_ID0>]
pto.wait_flag[<PIPE_MTE2>, <PIPE_V>, <EVENT_ID0>]
pto.texp  ins(%ub_x) outs(%ub_y)                  // PIPE_V
pto.set_flag[<PIPE_V>, <PIPE_MTE3>, <EVENT_ID1>]
pto.wait_flag[<PIPE_V>, <PIPE_MTE3>, <EVENT_ID1>]
pto.tstore ins(%ub_y) outs(%gm_y)                 // PIPE_MTE3`,
      caption: '开启 Double Buffering 后，三段流水线可对不同分块同时并行工作。'
    },
    pitfalls: [
      '不要混淆 MTE3 与 FixPipe：UB 写回 GM 走 MTE3，而 Cube L0C 写回 GM/UB 走的是 FixPipe（PIPE_FIX）。'
    ],
    related: ['scalar-su', 'eventid', 'bufid', 'fixpipe', 'double-buffering', 'hazards']
  },
  {
    slug: 'hazards',
    term: 'RAW / WAR / WAW',
    full: 'Read-After-Write / Write-After-Read / Write-After-Write',
    cat: 'sync',
    scope: '并发与同步基础',
    aliases: ['RAW / WAR / WAW', 'RAW', 'WAR', 'WAW'],
    desc: '异步流水线必须保护的三类数据冒险：RAW（真依赖，消费者等生产者写完）、WAR（反依赖，下轮搬入等消费者读完旧槽位）、WAW（输出依赖，保证两次写同地址的先后顺序）。',
    href: 'ascend/#sec-sync',
    linkLabel: '查看同步机制详解',
    specs: [
      { k: 'RAW (写后读)', v: '真数据依赖：如 MTE2 写 UB → Vector 读 UB，未同步会读到未就绪旧值' },
      { k: 'WAR (读后写)', v: '复用反依赖：如 Vector 正在读 UB 槽位 → 下轮 MTE2 想覆盖同一槽位' },
      { k: 'WAW (写后写)', v: '输出依赖：两条不同管道向同一缓冲区写入，需保序避免新结果被旧写覆盖' },
      { k: '自动分析器', v: 'PTOAS InsertSync Pass 通过静态区间重叠分析自动插入最小同步集' }
    ],
    mechanics: [
      {
        title: '循环复用中最容易忽略的是 WAR',
        body: '编写循环算子时，搬入后的 RAW 依赖直观易记，而跨迭代的 WAR（必须等上一轮计算或写出读完该 UB/L0 槽位后，下一轮 MTE2/MTE1 才能覆盖写入）最容易遗漏。'
      },
      {
        title: '消除假依赖的手段：双缓冲与 BufID',
        body: 'WAR 与 WAW 本质上是存储槽位复用引起的“假依赖”。给同一逻辑 Tile 分配两块交替槽位（Ping-Pong）即可解开相邻迭代的 WAR 串行化；在 A5 上使用 BufID 令牌更可自动闭环 RAW+WAR。'
      }
    ],
    example: {
      title: '循环内同时保护 RAW 与 WAR 的典型模式',
      lang: 'pto',
      code: `// RAW: MTE2 写完 -> PIPE_V 读
pto.set_flag[<PIPE_MTE2>, <PIPE_V>, <EVENT_ID0>]
pto.wait_flag[<PIPE_MTE2>, <PIPE_V>, <EVENT_ID0>]
// ... PIPE_V 消费 %ub_x ...
// WAR: PIPE_V 读完 -> 下轮 MTE2 才可覆写 %ub_x
pto.set_flag[<PIPE_V>, <PIPE_MTE2>, <EVENT_ID1>]
pto.wait_flag[<PIPE_V>, <PIPE_MTE2>, <EVENT_ID1>]`,
      caption: '跨迭代 WAR 用 EventID 实现时，往往需要在循环外 Prime（预置）并在循环后 Drain（消费）避免死锁。'
    },
    pitfalls: [
      '用 PlanMemory 复用物理偏移时，逻辑上看似无关的两个 Tile 可能共享同一段 UB 地址，因此同步分析必须在内存规划之后基于物理地址别名执行。'
    ],
    related: ['eventid', 'pipe-barrier', 'bufid', 'unit-flag', 'insertsync', 'double-buffering']
  },
  {
    slug: 'eventid',
    term: 'EventID (set_flag / wait_flag)',
    full: 'Hardware Event Flags (E0..E7) · 跨流水线事件同步',
    cat: 'sync',
    scope: 'Ascend A2 / A3 / A5',
    aliases: ['EventID', 'set_flag', 'wait_flag', 'EVENT_ID0', 'EVENT_ID1'],
    desc: '硬件提供的 8 个跨流水线同步信号槽（EVENT_ID0..7）。生产者流水线执行完成后置位 set_flag，消费者流水线在 wait_flag 处等待，用于保护 MTE2→V、V→MTE3、M→MTE1 等跨流 RAW/WAR。',
    href: 'ascend/#sec-sync',
    linkLabel: '查看 SIM A5 同步动图',
    specs: [
      { k: '硬件资源数量', v: '每对方向流水线共有 8 个硬件 EventID（EVENT_ID0 .. EVENT_ID7）' },
      { k: '配对原语', v: 'pto.set_flag[<SRC>, <DST>, <ID>] 与 pto.wait_flag[<SRC>, <DST>, <ID>]' },
      { k: '适用范围', v: 'Ascend A2 / A3 / A5 均支持（跨流水线通用同步基石）' },
      { k: '注意事项', v: '必须严格 1:1 配对；跨循环 WAR 需做循环前 Prime 与循环后 Drain' }
    ],
    mechanics: [
      {
        title: '非阻塞硬件计分牌事件',
        body: 'Scalar 核先后把 set_flag 投进源管道队列、把 wait_flag 投进目标管道队列。目标管道运行到 wait_flag 时自动暂停，直到源管道完成前序指令并触发对应 EventID 信号后瞬间放行。'
      },
      {
        title: '与 Unit Flag / BufID 的分工',
        body: 'EventID 通用性最强，但每对仅 8 个槽位且需要手动处理 Prime/Drain；因此在 Cube↔FixPipe 优先用零槽位的 Unit Flag，在 A5 上高频缓冲轮转优先用 32 槽位的 BufID。'
      }
    ],
    example: {
      title: '双缓冲使用 EVENT_ID0 / EVENT_ID1 交替同步',
      lang: 'pto',
      code: `// Buffer 0 走 E0，Buffer 1 走 E1，互不阻塞
pto.tload ins(%gm_0) outs(%ub_0)
pto.set_flag[<PIPE_MTE2>, <PIPE_V>, <EVENT_ID0>]
pto.tload ins(%gm_1) outs(%ub_1)
pto.set_flag[<PIPE_MTE2>, <PIPE_V>, <EVENT_ID1>]
pto.wait_flag[<PIPE_MTE2>, <PIPE_V>, <EVENT_ID0>]
pto.texp  ins(%ub_0) outs(%ub_0)`,
      caption: '给不同 Ping-Pong 槽位分配独立 EventID，可让下块搬入与当前计算真正重叠。'
    },
    pitfalls: [
      'set_flag 与 wait_flag 次数不匹配或分支里少发一次 set_flag，会导致硬件队列永久挂起（AI Core 死锁超时）。',
      '同一个 EventID 在被 wait_flag 消费前不要重复覆盖复用，否则可能触发硬件计数器溢出或假唤醒。'
    ],
    related: ['hazards', 'pipe-barrier', 'unit-flag', 'bufid', 'insertsync', 'mte']
  },
  {
    slug: 'pipe-barrier',
    term: 'pipe_barrier',
    full: 'Intra-Pipe Memory Barrier · 同流水线栅栏',
    cat: 'sync',
    scope: 'Ascend A2 / A3 / A5',
    aliases: ['pipe_barrier', 'PIPE_ALL', 'pto.barrier'],
    desc: '保证同一条流水线（最常见为 PIPE_V）上前后两条读写相同片上缓冲区指令的严格顺序，防止后端乱序或流水线重叠导致读到未写完的中间结果。',
    href: 'ascend/#sec-a3',
    linkLabel: '查看 A3 Softmax Barrier',
    specs: [
      { k: '适用场景', v: '同一硬件管道内部的数据冒险（最常见：PIPE_V 连续读写 UB）' },
      { k: 'PTO IR 原语', v: 'pto.barrier <PIPE_V>（或 PIPE_MTE2 / PIPE_M / PIPE_ALL）' },
      { k: 'A3 vs A5 频次', v: 'A3 UB-to-UB 算子频繁使用；A5 32-VReg 链式计算内无需插 pipe_barrier' },
      { k: '全局兜底形式', v: 'PIPE_ALL 会冲刷全部流水线，仅在调试或极少数全局同步点使用' }
    ],
    mechanics: [
      {
        title: '为什么同一条流水线也需要栅栏',
        body: '硬件执行管道本身存在多级流水深度：指令 1 的尾部元素尚未写完 UB 时，指令 2 的首拍就可能已经开始读 UB。插入 pipe_barrier(PIPE_V) 会让硬件排空该管道前序指令写缓冲后再发射下一条。'
      },
      {
        title: '不要把 PIPE_ALL 当成万能补丁',
        body: 'PIPE_ALL 会强制把 MTE2、MTE1、Cube、Vector、MTE3 全部排空停顿，彻底摧毁双缓冲并行重叠；生产代码中应精确到具体管道（如 PIPE_V）或交给 InsertSync 自动决策。'
      }
    ],
    example: {
      title: 'A2/A3 Softmax 中同管道 UB 依赖插入 pipe_barrier',
      lang: 'pto',
      code: `pto.trowmax ins(%ub_x) outs(%rmax)
pto.barrier <PIPE_V>                          // 等 rmax 完全落 UB
pto.trowexpandsub ins(%ub_x, %rmax) outs(%ub_x)
pto.barrier <PIPE_V>                          // 等减法完全落 UB
pto.texp ins(%ub_x) outs(%ub_x)`,
      caption: '每当两条同管道指令存在 UB 写后读依赖，InsertSync 都会自动插入精确的 pipe_barrier。'
    },
    pitfalls: [
      'A5 物理 VReg 寄存器之间的 RAW 依赖由硬件寄存器记分板自动保护，不需要插 pipe_barrier；但 vsts 写 UB 后立刻 vlds 读回同址仍需轻量 mem_bar(VST_VLD)。'
    ],
    related: ['ub-to-ub-simd', 'hazards', 'eventid', 'mem-bar', 'insertsync']
  },
  {
    slug: 'unit-flag',
    term: 'Unit Flag',
    full: '2-Bit Hardware Control Field (PIPE_M ↔ PIPE_FIX)',
    cat: 'sync',
    scope: 'Ascend A3 / A5',
    aliases: ['Unit Flag'],
    desc: 'Cube 与 FixPipe 之间专用的 2-bit 硬件控制域（位于 FixPipe Xt[33:32]）：Cube 累加完毕置位通知 FixPipe 读出，FixPipe 写完清零放行下一块累加；同时替代 RAW+WAR 两对 EventID，零事件槽占用。',
    href: 'ascend/#sec-sync',
    linkLabel: '切换 SIM A5 Unit Flag 模式',
    specs: [
      { k: '适用流水线对', v: '专用于 PIPE_M（Cube）↔ PIPE_FIX（FixPipe）之间的 L0C 接力' },
      { k: '硬件开销', v: '2-bit 硬件控制域（X_t[33:32]），0 个 EventID 槽位占用' },
      { k: '状态机闭环', v: 'Cube 结束时置位（RAW 通知）；FixPipe 读完清零（WAR 放行）' },
      { k: '适用代数', v: 'Ascend A3 与 A5 均支持，由 InsertSync 自动开启' }
    ],
    mechanics: [
      {
        title: '一石二鸟：单标志同时覆盖 RAW 与 WAR',
        body: '常规做法需要在 Cube→FixPipe 配一对 EventID 保护 RAW，再在 FixPipe→Cube 配另一对 EventID 保护 WAR（外加循环 Prime/Drain）。Unit Flag 将这对乒乓语义直接熔铸进 Cube 与 FixPipe 指令属性中，大幅减少同步指令发射数。'
      },
      {
        title: '双缓冲 L0C 流水无气泡',
        body: '配合 L0C 双缓冲或连续 M/N 输出块，Cube 写完块 k 立即 SET 并切到下一槽位，FixPipe 在后台读出块 k 并在完成瞬间 CLR，几乎零同步延迟。'
      }
    ],
    example: {
      title: 'Cube ↔ FixPipe 的 Unit Flag 握手示意',
      lang: 'pto',
      code: `// K-loop 最后一拍：Cube 累加完成后硬件置位 Unit Flag (acc 在首位)
pto.tmatmul.acc ins(%l0c, %l0a, %l0b) outs(%l0c)   // unit_flag_ctrl = ENABLE_WAIT_SET
// FixPipe 硬件自动等待并读出，写出完毕后清零放行下一轮
pto.tstore ins(%l0c) outs(%gm_c)                   // Xt[33:32] 编码 unitFlagCtrl`,
      caption: '无需额外插入 set_flag/wait_flag，也不消耗稀缺的 8 个 EventID 槽位。'
    },
    pitfalls: [
      'Unit Flag 仅存在于 Cube 与 FixPipe 之间；MTE2→MTE1、MTE1→Cube、MTE2→Vector 等其他管道对仍需使用 EventID 或 A5 BufID。'
    ],
    related: ['cube-unit', 'fixpipe', 'l0c', 'eventid', 'bufid', 'insertsync']
  },
  {
    slug: 'bufid',
    term: 'BufID (get_buf / rls_buf)',
    full: '32-Slot Hardware Buffer Token · 硬件缓冲区令牌同步',
    cat: 'sync',
    scope: 'Ascend A5',
    aliases: ['BufID', 'get_buf', 'rls_buf'],
    desc: 'A5 专属的 32 槽位硬件同步机制（A3 为 0）。生产者与消费者通过 get_buf / rls_buf 轮转持有同一缓冲区 ID，天然闭环 RAW 与 WAR，省去手工循环 Prime/Drain 配对。',
    href: 'ascend/#sec-sync',
    linkLabel: '切换 SIM A5 BufID 模式',
    specs: [
      { k: '硬件代数', v: 'Ascend A5 专属硬件特性（A2/A3 为 0 槽位）' },
      { k: '令牌数量', v: '全核 32 个全局硬件缓冲区 ID 槽位（0 .. 31）' },
      { k: '配对原语', v: 'pto.get_buf[<PIPE>, <id>, <mode>]（申请所有权）与 pto.rls_buf[<PIPE>, <id>, <mode>]（移交/归还）' },
      { k: '核心收益', v: '天然闭环 RAW + WAR，消除跨迭代假依赖与繁琐的循环 Prime/Drain' }
    ],
    mechanics: [
      {
        title: '基于“缓冲区所有权令牌”的同步模型',
        body: '传统 EventID 面向“点对点事件”，循环复用时需双向配对并处理首尾边界；BufID 面向“物理缓冲区本身”：MTE2 get_buf(0) 拿到所有权写完后 rls_buf(0) 交给 PIPE_V，PIPE_V get_buf(0) 算完 rls_buf(0) 交给 MTE3，MTE3 写完再 rls_buf(0) 自动归还给下轮 MTE2。'
      },
      {
        title: '32 个槽位支撑深度多缓冲',
        body: '相比 EventID 每流对仅 8 个槽位，32 个硬件 BufID 可轻松支持复杂融合算子中的多张量、多级 Ping-Pong 轮转而不发生槽位冲突。'
      }
    ],
    example: {
      title: 'A5 上用 BufID B0 串起 MTE2 → V → MTE3 无锁闭环',
      lang: 'pto',
      code: `pto.get_buf[<PIPE_MTE2>, <0>, <2>]
pto.tload ins(%gm_x) outs(%ub_x)
pto.rls_buf[<PIPE_MTE2>, <0>, <2>]  // 移交 B0 给下一消费管道

pto.get_buf[<PIPE_V>, <0>, <2>]
pto.texp ins(%ub_x) outs(%ub_y)
pto.rls_buf[<PIPE_V>, <0>, <2>]     // 移交 B0 给 MTE3

pto.get_buf[<PIPE_MTE3>, <0>, <2>]
pto.tstore ins(%ub_y) outs(%gm_y)
pto.rls_buf[<PIPE_MTE3>, <0>, <2>]  // 自动归还 B0，形成下轮 WAR 保护`,
      caption: 'A5 下通过 --enable-bufid_sync 启用独立 BufID 同步 Pass（与 --enable-insert-sync 互斥）。'
    },
    pitfalls: [
      'A2/A3 硬件不存在 BufID，针对 A3 编译时切勿强制生成 get_buf / rls_buf。'
    ],
    related: ['eventid', 'unit-flag', 'hazards', 'insertsync', 'double-buffering']
  },
  {
    slug: 'ffts-plus',
    term: 'FFTS+',
    full: 'Fast Flow Task Scheduler Cross-Core Sync · A3 跨核同步',
    cat: 'sync',
    scope: 'Ascend A2 / A3',
    aliases: ['FFTS+', 'wait_flag_dev', 'ffts_cross_core_sync'],
    desc: 'A2/A3 上 AIC 与 AIV 间的硬件跨核通知（mode2 广播/归约）。其局限在于对端执行 wait_flag_dev 等待时会冻结整个标量单元（SU），导致该核所有队列暂时停摆。',
    href: 'ascend/#sec-a3',
    linkLabel: '查看 A3 FlashAttention 停顿',
    specs: [
      { k: '适用代数', v: 'Ascend A2 / A3 跨核同步硬件机制' },
      { k: '典型模式', v: 'mode2：1 AIC 广播唤醒 2 AIV（C→V）或 2 AIV 归约唤醒 1 AIC（V→C）' },
      { k: '核心局限', v: 'wait_flag_dev 直接阻塞整个 Scalar SU，MTE2/V/MTE3 全部无法超前发射' },
      { k: 'A5 替代方案', v: '升级为 SC（32 路 Sub-Core 信号量，仅阻塞目标单条流水线）' }
    ],
    mechanics: [
      {
        title: '1:2 异构核群的跨核接力',
        body: '因为 AIC 与 AIV 是物理分离的独立核（各有独立 Scalar），普通核内 EventID 无法跨核生效。A2/A3 借助 FFTS+ 硬件调度器发送跨核信号，配合 GM RingFIFO 完成 FlashAttention 等 CV Mix 算子的数据接力。'
      },
      {
        title: '为什么整核 SU 停顿伤性能',
        body: '当 AIV 等待 AIC 刚算出的第 k 块 Q@K^T 时，原本 AIV 的 MTE2 可以趁空档去预取其他向量参数或由 MTE3 写出第 k-1 块结果；但 wait_flag_dev 冻结了整个 Scalar 核，导致所有队列都被迫一起空转。'
      }
    ],
    example: {
      title: 'A2/A3 FlashAttention 中 FFTS+ 跨核同步示意',
      lang: 'cpp',
      code: `// AIC 写完 GM FIFO 后，广播唤醒 AIV0 + AIV1 (mode=2, flag_id=0)
ffts_cross_core_sync<PIPE_FIX>(0x2, 0);

// AIV 侧等待（注意：此指令会阻塞整个 AIV Scalar SU 直到信号到达）
wait_flag_dev(0);`,
      caption: '使用高层 TPipe 时，编译器在 A3 后端自动生成 set_ffts_base_addr 与 FFTS+ 同步对。'
    },
    pitfalls: [
      'A2/A3 核内启动 FFTS+ 前必须先调用 set_ffts_base_addr 初始化硬件基址，否则跨核通知无效。',
      '尽量缩短 wait_flag_dev 的等待空窗，通过合理排布双缓冲深度让 AIC 提前生产数据。'
    ],
    related: ['sc-semaphores', 'l2g2l-vs-l2l', 'tpipe', 'scalar-su', 'flashattention']
  },
  {
    slug: 'sc-semaphores',
    term: 'SC (32 Semaphores)',
    full: 'Sub-Core Coordinator Semaphores · A5 核间信号量控制器',
    cat: 'sync',
    scope: 'Ascend A5',
    aliases: ['Sub-Core Coordinator', 'wait_intra_block', 'set_intra_block', 'SC (32 Semaphores)', 'SC 信号量', 'SC 32'],
    desc: 'A5 新增的 32 路细粒度核间信号量（0–15 归 AIV0、16–31 归 AIV1）。wait_intra_block 仅阻塞目标单条流水线（如 PIPE_V），允许 MTE2 等其他流水线继续并发预取。',
    href: 'ascend/#sec-a5',
    linkLabel: '查看 A5 SC 单流阻塞动图',
    specs: [
      { k: '硬件代数', v: 'Ascend A5 专属跨核协调硬件（取代 A3 FFTS+ 整核阻塞）' },
      { k: '信号量规模', v: '32 路硬件信号量：0–15 面向 AIV0，16–31 面向 AIV1' },
      { k: '核心突破', v: '单流水线精准阻塞（如只挂起 PIPE_V），Scalar SU 与 MTE2/MTE3 继续并发' },
      { k: '黄金搭档', v: '与 A5 FixPipe L0C→UB / UB→L1 片上直通（L2L）及 TPipe 协同工作' }
    ],
    mechanics: [
      {
        title: '从“整核冻结”到“单流挂起”',
        body: '当 AIC 还在计算 Q@K^T 时，AIV 仅让 PIPE_V 在 wait_intra_block(PIPE_V, sem0) 上等待片上直通数据，而 Scalar SU 照常运行、MTE2 照常预取旁路偏置/掩码、MTE3 照常回写上一轮结果，极大压缩跨核同步气泡。'
      }
    ],
    example: {
      title: 'A5 上 TPipe 降级为 L2L + SC 信号量',
      lang: 'pto',
      code: `// AIC 侧：FixPipe L0C->UB 直通后释放 SC 信号量 sem0
pto.tpush_to_aiv %l0c_s {id = 0, split = 0}   // 底层触发 set_intra_block(sem0)

// AIV 侧：仅阻塞 PIPE_V 等待 sem0，MTE2 可继续并发预取！
%ub_s = pto.tpop_from_aic {id = 0, split = 0} // 底层触发 wait_intra_block(PIPE_V, sem0)`,
      caption: 'SC 信号量把跨核等待的粒度从“整个 AI Core”细化到了“单条硬件执行管道”。'
    },
    pitfalls: [
      'AIV0 与 AIV1 使用各自独立的信号量编号区间（0..15 与 16..31），手写底层同步时切勿交叉错配。'
    ],
    related: ['ffts-plus', 'l2g2l-vs-l2l', 'tpipe', 'scalar-su', 'flashattention']
  },
  {
    slug: 'mem-bar',
    term: 'mem_bar (VST_VLD)',
    full: 'Vector Store-to-Load Memory Barrier · 向量访存保序栅栏',
    cat: 'sync',
    scope: 'Ascend A5 / VPTO',
    aliases: ['mem_bar', 'VST_VLD', 'VecScopeMemBar'],
    desc: 'A5 上在 vsts（VReg 写 UB）与后续 vlds（UB 读入 VReg）存在地址重叠时插入的轻量级访存保序指令，确保标量/向量访存一致性；VPTO 中由 VecScopeMemBar Pass 自动插入。',
    href: 'vpto/',
    linkLabel: 'VPTO 专题（待更新）',
    specs: [
      { k: '硬件代数', v: 'Ascend A5 VReg Load/Store 架构专属' },
      { k: '典型参数', v: 'VST_VLD（保证前序向量写 UB 对后续向量读 UB 可见）' },
      { k: '编译自动管理', v: 'VPTO VecScopeMemBar Pass 在 pto.vecscope 边界自动插入' },
      { k: '对比 pipe_barrier', v: '比全管道排空轻量得多，仅保序向量访存单元（VLD/VST）' }
    ],
    mechanics: [
      {
        title: '解决 VReg Load/Store 乱序可见性',
        body: 'A5 向量核为了最大化吞吐允许向量读（vlds）与向量写（vsts）在访存队列中重叠推进。当后续 vlds 需要读取刚才 vsts 写入的同一 UB 区域，或 vecscope 退出移交给外部 MTE3 时，必须通过 mem_bar 确立严格先后顺序。'
      },
      {
        title: 'VecScopeMemBar 自动插入策略',
        body: 'VPTO 开发者无需手工到处塞 mem_bar：只要合理用 pto.vecscope 圈定物理 VReg 融合块，VecScopeMemBar 会自动在作用域出入口与潜在地址重叠点补齐最精简的栅栏。'
      }
    ],
    example: {
      title: 'pto.vecscope 边界自动插入 mem_bar',
      lang: 'pto',
      code: `pto.vecscope {
  %v = pto.vlds %ptr_x : !pto.vreg<64xf32>
  %o = pto.vadd %v, %v : !pto.vreg<64xf32>
  pto.vsts %o, %ptr_y  : !pto.vreg<64xf32>
  pto.mem_bar "VST_VLD"
}`,
      caption: '既保证 UB 内存一致性，又避免把不必要的全局屏障插进 vecscope 内部打断调度器交错。'
    },
    pitfalls: [
      '不要在每个 vadd 后盲目插 mem_bar：纯 VReg 到 VReg 的数据依赖由硬件寄存器记分板自动保序，只有经过 UB 内存中转时才需要。'
    ],
    related: ['vecscope', 'vreg', 'pipe-barrier', 'vpto']
  },
  {
    slug: 'double-buffering',
    term: 'Double Buffering (Ping-Pong)',
    full: 'Ping-Pong Pipeline Overlap · 双缓冲流水掩盖',
    cat: 'sync',
    scope: '通用算子优化',
    aliases: ['Double Buffering', 'Ping-Pong', '双缓冲'],
    desc: '为同一逻辑 Tile 分配两块交替物理槽位（Buffer 0 / Buffer 1），使第 k+1 块的 MTE2 搬入、第 k 块的计算与第 k-1 块的 MTE3 写回在时间上完全重叠，隐藏访存延迟。',
    href: 'ascend/#sec-mem',
    linkLabel: '查看 SIM A4 Ping-Pong 动图',
    specs: [
      { k: '缓冲深度', v: 'depth = 2（Ping-Pong 双槽，也可扩展至 3/4 槽 Multi-Tile）' },
      { k: '核心收益', v: '消除“搬完再算、算完再搬”的串行气泡，理论吞吐可逼近 max(T_dma, T_comp)' },
      { k: '空间代价', v: '目标片上缓冲区（UB / L1 / L0A / L0B）占用翻倍' },
      { k: 'PTO IR 原语', v: 'pto.alloc_multi_tile 或两份独立 alloc_tile + 交替 EventID / BufID' }
    ],
    mechanics: [
      {
        title: '时间重叠原理',
        body: '单缓冲下，下一轮 MTE2 必须苦等当前轮计算完毕（WAR 依赖）才能覆盖同一片 SRAM。拆成 Ping(槽0) 与 Pong(槽1) 后，当计算单元在槽 0 忙碌时，DMA 可毫无阻碍地把下一块数据写入槽 1，实现流水线满载。'
      },
      {
        title: '需要配合独立同步槽位',
        body: '仅仅分配了两块内存还不够：Ping 与 Pong 必须绑定各自独立的 EventID（如 E0 与 E1）或 A5 BufID，否则两条流水线仍会在同一个事件槽上互相阻塞。'
      }
    ],
    example: {
      title: '使用 alloc_multi_tile 声明双缓冲槽',
      lang: 'pto',
      code: `%mt_x = pto.alloc_multi_tile : !pto.multi_tile_buf<!pto.tile_buf<vec, 32x64xf16>, count=2>
// 迭代 k 使用 slot = k % 2：MTE2 搬入 slot[k+1] 与 PIPE_V 计算 slot[k] 完全并发`,
      caption: '双缓冲是昇腾核内算子性能调优中投入产出比最高的通用优化手段。'
    },
    pitfalls: [
      '若片上容量紧张，强行开启双缓冲而把单块尺寸砍得太小（导致每次 DMA 突发长度过短），反而可能降低整体带宽利用率，需结合实测权衡。'
    ],
    related: ['tiling', 'planmemory', 'hazards', 'eventid', 'bufid', 'mte']
  },
  {
    slug: 'tpipe',
    term: 'TPipe',
    full: 'Cross-Core Tile Pipe (talloc / tpush / tpop / tfree)',
    cat: 'sync',
    scope: 'Ascend CV Mix',
    aliases: ['TPipe', 'talloc_to_aiv', 'tpush_to_aiv', 'tpop_from_aic', 'tfree_from_aic'],
    desc: '描述 AIC 与 AIV 之间异步生产者-消费者队列的高层原语（方向特化为 talloc_to_aiv / tpush_to_aiv / tpop_from_aic / tfree_from_aic 等），在 A3 降级为 GM RingFIFO + FFTS+，在 A5 降级为片上 L2L + SC。',
    href: 'ascend/#sec-a5',
    linkLabel: '查看 FlashAttention IR 源码',
    specs: [
      { k: '四步闭环原语', v: 'TALLOC（申请空槽）→ TPUSH（推入数据）→ TPOP（取出消费）→ TFREE（归还空槽）' },
      { k: '跨核方向特化', v: 'AIC→AIV（*_to_aiv / *_from_aic）与 AIV→AIC（*_to_aic / *_from_aiv）' },
      { k: 'A3 降级目标', v: 'GM RingFIFO 环形显存队列 + FFTS+ 跨核同步' },
      { k: 'A5 降级目标', v: 'FixPipe L0C→UB / MTE3 UB→L1 片上直通（L2L）+ SC 信号量' }
    ],
    mechanics: [
      {
        title: '屏蔽代际硬件差异的高层队列抽象',
        body: '手写跨核 CV Mix 算子最痛苦的是在 A3 和 A5 之间重写两套完全不同的缓冲区与跨核同步逻辑。TPipe 将跨核数据流抽象为有界环形管道，开发者只需按标准四步闭环书写一次，编译器按目标架构自动选择 L2G2L 或 L2L 物理实现。'
      },
      {
        title: 'VPTO Bridge 默认支持',
        body: '在 VPTO 后端中，--vpto-bridge-policy 默认开启 pipe 桥接，确保含 TPipe 跨核通信的混合算子在 VPTO 路径下也能无缝端到端链接运行。'
      }
    ],
    example: {
      title: 'TPipe 标准生产者-消费者四步闭环',
      lang: 'pto',
      code: `// 生产者 (AIC)
pto.talloc_to_aiv {id = 0, split = 0}
pto.tmatmul ins(%l0a, %l0b) outs(%l0c)
pto.tpush_to_aiv %l0c {id = 0, split = 0}

// 消费者 (AIV)
%ub_s = pto.tpop_from_aic {id = 0, split = 0} : !pto.tile_buf<vec, 32x64xf32>
// ... 在 UB/VReg 中计算 Softmax ...
pto.tfree_from_aic {id = 0, split = 0}`,
      caption: '四步原语必须严格成对调用：缺一次 tfree 会导致环形队列满载后永久死锁。'
    },
    pitfalls: [
      '生产者每次 talloc/tpush 必须与消费者侧的 tpop/tfree 次数完全一致，循环早退或条件分支跳过时尤其容易引发跨核死锁。'
    ],
    related: ['l2g2l-vs-l2l', 'ffts-plus', 'sc-semaphores', 'flashattention', 'aic', 'aiv']
  },

  // ================= 编译器与 IR (13) =================
  {
    slug: 'mlir',
    term: 'MLIR',
    full: 'Multi-Level Intermediate Representation · 多层中间表示框架',
    cat: 'compiler',
    scope: '现代 AI 编译器',
    aliases: ['MLIR'],
    desc: 'LLVM 生态下的可扩展编译器基础设施，允许通过自定义 Dialect、Type 与 Pass 渐进式降低抽象层次（从高层张量/Tile 逐级降级至硬件指令或 LLVM IR）。',
    href: '',
    linkLabel: '',
    specs: [
      { k: '设计理念', v: '渐进式降级（Progressive Lowering），拒绝“一刀切”单一 IR' },
      { k: '核心扩展单元', v: 'Dialect（方言）、Operation（操作）、Type/Attr（类型与属性）、Pass（遍）' },
      { k: 'PTOAS 实践', v: '高层 PTO Tile IR →（EmitC 路径）C++ 源码 或（VPTO 路径）VMI → VPTO → LLVM 19' },
      { k: '调试工具', v: 'pto-test-opt 支持逐 Pass 打印与验证每一步 IR 变换结果' }
    ],
    mechanics: [
      {
        title: '把优化放在最合适的抽象层做',
        body: '内存规划（PlanMemory）、同步插入（InsertSync）在高层 Tile IR 上看清了整块语义，远比在底层汇编做容易；而 256B VReg 布局求解（VMIPAT）和指令交错（VPTOScheduler）则放在中/低层 VMI/VPTO 做，各司其职。'
      }
    ],
    example: {
      title: '使用 pto-test-opt 逐 Pass 观察 MLIR 渐进降级',
      lang: 'bash',
      code: `pto-test-opt --pto-plan-memory --pto-insert-sync kernel.pto
# 或观察 VPTO 原生管线：
pto-test-opt --pto-expand-tile-op --pto-vmi-layout-assignment --pto-vmi-to-vpto kernel.pto`,
      caption: '每一级 IR 都具备人类可读的文本格式和静态 Verifier 合法性校验。'
    },
    pitfalls: [
      '跨层降级时若在过早阶段丢失高层语义（如提前打散 2D Tile 形状），会让后续硬件指令选择与布局求解变得异常困难。'
    ],
    related: ['dialect-op-pass', 'ssa', 'emitc', 'vpto', 'vmi', 'ptodsl']
  },
  {
    slug: 'dialect-op-pass',
    term: 'Dialect / Op / Pass',
    full: 'MLIR 方言 / 算子操作 / 编译遍',
    cat: 'compiler',
    scope: 'MLIR 基础概念',
    aliases: ['Dialect / Op / Pass', 'Dialect'],
    desc: 'Dialect 是命名空间（如 pto、vmi、vpto）；Op 是方言内的具体操作指令（如 pto.tmatmul）；Pass 是对 IR 执行分析或改写的转换阶段（如 PlanMemory、InsertSync）。',
    href: '',
    linkLabel: '',
    specs: [
      { k: 'Dialect (方言)', v: '一组相关 Op、Type 与 Attribute 的命名空间集合（如 pto / scf / arith）' },
      { k: 'Op (操作)', v: 'IR 中的基本指令节点，带有操作数、属性、结果值与静态合法性校验器' },
      { k: 'Pass (编译遍)', v: '遍历 IR 模块并执行分析（如活跃度）或转换（如布局分配、同步插入）的独立模块' },
      { k: '组合方式', v: '多个 Pass 串联成 Pass Pipeline，由 ptoas Driver 按目标后端自动组装' }
    ],
    mechanics: [
      {
        title: '模块化复用的编译器架构',
        body: '在 PTOAS 中，EmitC 与 VPTO 共用前端的 PTO Tile Dialect 与部分通用分析 Pass；之后 EmitC 接入 PlanMemory/InsertSync/EmitC Pass，而 VPTO 接入 ExpandTileOp/VMIPAT/VPTOScheduler Pass，大幅降低多后端维护成本。'
      }
    ],
    example: {
      title: '一条典型 MLIR Op 的构成解剖',
      lang: 'pto',
      code: `// 结果 SSA 值    方言.操作名       操作数            静态类型签名
%res =           pto.vmi.vadd     %a, %b          : !pto.vmi.vreg<64xf32>`,
      caption: '每条 Op 自带强类型签名与 Verifier，编译期即可拦截非法的内存域或形状不匹配。'
    },
    pitfalls: [
      '修改 IR 时若破坏了某条 Op 的 Verifier 约束（例如将 L0C Tile 传给 Vector Op），Pass 结束后 MLIR 会立即报错中止，便于第一时间定位问题。'
    ],
    related: ['mlir', 'ssa', 'planmemory', 'insertsync', 'vmipat']
  },
  {
    slug: 'ssa',
    term: 'SSA',
    full: 'Static Single Assignment · 静态单赋值形式',
    cat: 'compiler',
    scope: '编译器基础',
    aliases: ['Static Single Assignment', 'SSA'],
    desc: 'IR 中每个虚拟变量（如 %vx、%ve）只被赋值一次的表示形式，极大简化数据流分析、活跃区间计算、公共子表达式消除与寄存器分配。',
    href: '',
    linkLabel: '',
    specs: [
      { k: '核心不变式', v: '每个值（%v）在词法上只有一个定义点（Def），可被多处使用（Use）' },
      { k: '数据流优势', v: 'Use-Def 链显式可见，使死代码消除、指令重排与 Remat 分析极其高效' },
      { k: 'Tile IR 混合形态', v: 'DPS（Destination-Passing Style）Buffer 语义与 SSA 值语义共存' },
      { k: 'VPTO 寄存器层', v: 'VMI 与 VPTO 的 !pto.vreg 全程保持纯 SSA 值语义，直至 LLVM 寄存器分配' }
    ],
    mechanics: [
      {
        title: '为什么 VMI/VPTO 坚持纯 SSA 向量值',
        body: '在纯 SSA 形式下，%v2 = pto.vadd %v0, %v1 不产生任何隐藏内存副作用，VMIPAT 布局求解器与 VPTOScheduler 可以轻松追踪每个值的精确生命周期与重算代价；而在高层 Tile Buffer（如 !pto.tile_buf）上因为显式表示可复用片上内存，所以采用 ins/outs 目标传递形式（DPS）。'
      }
    ],
    example: {
      title: '纯 SSA 值语义（VReg）vs DPS 内存语义（TileBuf）',
      lang: 'pto',
      code: `// 1. 纯 SSA 值语义：每个结果都是不可变新值
%v1 = pto.vadd %v0, %bias : !pto.vreg<64xf32>
%v2 = pto.vmul %v1, %scale : !pto.vreg<64xf32>

// 2. DPS 内存语义：显式指定写入的片上缓冲区 outs(...)
pto.tadd ins(%ub_a, %ub_b) outs(%ub_dst)`,
      caption: '理解 SSA 值与 DPS 缓冲区的区别，就能看懂为何 Tile IR 需要 PlanMemory 而 VReg 层由寄存器分配器接管。'
    },
    pitfalls: [
      '对同一个 !pto.tile_buf 进行原地覆盖（outs == ins）时，不能仅靠 SSA Use-Def 判断依赖，必须考虑内存别名（Alias）与写入顺序。'
    ],
    related: ['mlir', 'dialect-op-pass', 'vmi', 'vreg', 'remat']
  },
  {
    slug: 'emitc',
    term: 'EmitC Backend',
    full: 'C++ Source Emission Backend · C++ 源码生成后端',
    cat: 'compiler',
    scope: 'Ascend A3 / A5',
    aliases: ['EmitC Backend', 'EmitC'],
    desc: '将 Tile IR 经由 PlanMemory 与 InsertSync 降级后，直接输出可读、可人工审计的 pto-isa C++ 源码，再交由 BiSheng 编译器生成设备端目标文件。',
    href: 'ascend/',
    linkLabel: '进入 Ascend EmitC 指南',
    specs: [
      { k: '核心管线', v: 'PTO Tile IR → PlanMemory → InsertSync → EmitC → pto-isa C++ → BiSheng → .o' },
      { k: '覆盖范围', v: '手册精选 118 个高频 Ascend Op（完整覆盖 Cube/Vector/TPipe/Comm；编译器支持 400+ Pattern）' },
      { k: '核心优势', v: '生成的 C++ 源码可读可调试、与成熟 pto-isa 模板生态完全兼容' },
      { k: '对比 VPTO', v: '无需等待 C++ 模板实例化耗时且需极深 VReg 融合时，可切换到 VPTO 或 Mixed Fatobj' }
    ],
    mechanics: [
      {
        title: '面向工程可审计性的源码生成',
        body: 'EmitC 后端把每条 Tile Op 精确映射为 pto-isa C++ 内联模板（如 TLOAD / TMATMUL / TASSIGN / set_flag），算法与算子工程师可以直接阅读生成的 .cpp 源码核对同步、偏移与性能热点。'
      },
      {
        title: '与 VPTO 互补共存（Mixed Fatobj）',
        body: '复杂多卡集合通信（comm.*）与传统 Cube 模板可继续留在 emitc 子模块，而对 32-VReg 融合与调度极其敏感的 Vector 子核可迁移至 vpto 子模块，合并为单个 fatobj。'
      }
    ],
    example: {
      title: '使用 EmitC 后端将 .pto 编译为 pto-isa C++ 源码',
      lang: 'bash',
      code: `# 编译到 Ascend A3 / A5 并输出可读 C++ 源码
ptoas --pto-arch=a5 --pto-backend=emitc kernel.pto -o kernel.cpp`,
      caption: 'EmitC 是昇腾算子成熟稳定的生产路径，本手册收录 118 个高频核心 Op（编译器支持 400+ Pattern）。'
    },
    pitfalls: [
      'C++ 模板深度展开在大型融合算子上会带来较长的后端编译时间；若遇到编译耗时瓶颈或 A5 寄存器调度需求，可评估 VPTO 路径。'
    ],
    related: ['vpto', 'planmemory', 'insertsync', 'mixed-fatobj', 'ptodsl']
  },
  {
    slug: 'vpto',
    term: 'VPTO',
    full: 'Vector / Virtual PTO Native Backend · 原生编译后端',
    cat: 'compiler',
    scope: 'Ascend VPTO',
    aliases: ['VPTO'],
    desc: '跳过 C++ 源码层、经 ExpandTileOp → VMI → VMIPAT → VPTOScheduler 直接接入 LLVM 19（feature-vpto）输出设备端 .o 的原生后端，深度释放 A5 32-VReg 融合潜力。',
    href: 'vpto/',
    linkLabel: 'VPTO 专题（待更新）',
    specs: [
      { k: '核心管线 (A5)', v: 'Tile IR → ExpandTileOp → VMI → VMIPAT → VPTO → Scheduler/Remat → LLVM 19 → .o' },
      { k: 'A2/A3 兼容路径', v: '通过 VPTOUbOps（28 个 pto.ub.*）直接生成 A2/A3 UB-to-UB 原生机器码' },
      { k: '桥接策略', v: '--vpto-bridge-policy 默认开启 pipe 与 print，cube 按需开启' },
      { k: '核心收益', v: '绕开 C++ 模板实例化耗时，实现全局 VReg 布局求解、指令交错与有界重算' }
    ],
    mechanics: [
      {
        title: '端到端编译器掌控寄存器与调度',
        body: '传统 EmitC 路径受限于 C++ 源码抽象，难以在全局层面做跨算子 VReg 布局求解与精确 32-VReg / 7-Mask 压力控制；VPTO 全链路驻留在 MLIR + LLVM 19 内，使编译器能直接做全局最优决策。'
      },
      {
        title: '三模式渐进迁移',
        body: '支持纯 A5 VReg 原生模式、A2/A3 UB 原生模式，以及与 EmitC 混编的 Mixed Fatobj 模式，让工程团队能够逐核平滑迁移。'
      }
    ],
    example: {
      title: 'A5 VPTO 原生后端编译命令',
      lang: 'bash',
      code: `ptoas --pto-arch=a5 --pto-backend=vpto --emit-vpto-device-object \\
      --vpto-scheduler=on --vpto-scheduler-remat=true kernel.pto -o kernel_a5.o`,
      caption: '直接输出可重定位设备目标文件 _mix_aiv.o / _mix_aic.o，跳过 C++ 编译环节。'
    },
    pitfalls: [
      'A5 超越函数（exp/log/erf/tanh）由 SoftOps 展开为多项式，默认 --vmi-fastmath=true；若对 ULP 精度极其严苛需核验 fastmath 开关。'
    ],
    related: ['vmi', 'vmipat', 'vecscope', 'remat', 'mixed-fatobj', 'emitc', 'vreg']
  },
  {
    slug: 'vmi',
    term: 'VMI',
    full: 'Vector Machine Intermediate · 逻辑向量中间层',
    cat: 'compiler',
    scope: 'Ascend VPTO',
    aliases: ['VMI'],
    desc: 'VPTO 后端的逻辑向量表示层：允许在硬件无关的合法有限长度域上编写融合向量计算，延迟物理 256B VReg 切分与布局决策，交由 VMIPAT 统一求解。',
    href: 'vpto/',
    linkLabel: 'VPTO 专题（待更新）',
    specs: [
      { k: '核心类型', v: '!pto.vmi.vreg<N×T, #pto.vmi.layout<...>> 与 !pto.vmi.mask<N>' },
      { k: '合法逻辑长度域', v: '1 / 2 / 4 / 8 / 64 / 128 / 256 等硬件友好长度' },
      { k: '四大物理布局', v: 'contiguous、deinterleaved=2、block_deinterleaved=4、groups (8×32B VCG)' },
      { k: '显式重排原语', v: 'pto.vmi.ensure_layout（将重排代价显式暴露给全局求解器）' }
    ],
    mechanics: [
      {
        title: '解耦“向量数学逻辑”与“物理 256B 排布”',
        body: '在 A5 硬件上，f16→f32 宽化会自然产出奇偶分离（deinterleaved=2）的两个 VReg，而 f32→bf16 窄化会产出隔槽有效（lane_stride=2）的稀疏 VReg。如果每条指令后都强行重排回连续布局，会浪费大量 vpack/vdintlv 周期。VMI 允许后续算子继续在奇偶分离布局下直接计算，直到真正必须写回 UB 边界才插入一次重排。'
      }
    ],
    example: {
      title: 'VMI 逻辑向量宽化与延迟布局规整',
      lang: 'pto',
      code: `%vh = pto.vmi.load %ptr_h : !pto.vmi.vreg<128xf16>
// extf 自然产出 deinterleaved=2 布局，后续 addf 直接沿用免重排！
%vf = pto.vmi.extf %vh : !pto.vmi.vreg<128xf16> -> !pto.vmi.vreg<128xf32>
%vo = pto.vmi.vadd %vf, %vf : !pto.vmi.vreg<128xf32>
%vp = pto.vmi.ensure_layout %vo : !pto.vmi.vreg<128xf32, #pto.vmi.layout<contiguous>>`,
      caption: '前端和 ExpandTileOp 只需聚焦数学语义，布局优化全权交给 VMIPAT。'
    },
    pitfalls: [
      '不要跨子模块 ABI 边界传递 !pto.vmi.* 值；不同后端子模块之间只允许传递 GM 指针与标量。'
    ],
    related: ['vmipat', 'vpto', 'vreg', 'ssa', 'vecscope']
  },
  {
    slug: 'vmipat',
    term: 'VMIPAT',
    full: 'VMI Physical-Layout Assignment & Tiling · 布局求解器',
    cat: 'compiler',
    scope: 'Ascend VPTO',
    aliases: ['VMIPAT'],
    desc: '对 VMI 计算图全局求解最优物理寄存器布局，以最小代价插入 ensure_layout 转换，并将逻辑向量精确切分为 256B 物理 !pto.vreg 与 !pto.mask 操作。',
    href: 'vpto/',
    linkLabel: 'VPTO 专题（待更新）',
    specs: [
      { k: '核心职责', v: '全局布局代价求解 + 最小化插入 ensure_layout + 256B 物理 VReg 切分' },
      { k: '对应 Pass', v: '--pto-vmi-layout-assignment 与 --pto-vmi-to-vpto' },
      { k: '物理映射指令', v: 'vpack（压紧 lane_stride=2）、vdintlv（解交织）、vcgadd / vcgbcast（32B 组操作）' },
      { k: '性能收益', v: '大幅消除冗余寄存器重排指令，减少物理 VReg 占用峰值' }
    ],
    mechanics: [
      {
        title: '全局图级代价权衡',
        body: 'VMIPAT 检查整张 VMI 数据流图上每个节点的生产者自然布局与消费者偏好布局，通过代价模型决定是“维持非连续布局一路传递下去”还是“在某个汇聚点插一条 vpack 统一压紧”，从而避免局部贪心导致的来回折腾。'
      },
      {
        title: '自动按 256B 切块降级',
        body: '确定布局后，VMIPAT 将超过 256B 的逻辑向量（如 128×f32 = 512B）自动拆分成多条物理 256B vlds/vadd/vsts 指令，并保持数据寄存器与 Mask 寄存器的通道对齐一致。'
      }
    ],
    example: {
      title: '用 pto-test-opt 检查 VMIPAT 布局求解结果',
      lang: 'bash',
      code: `pto-test-opt --pto-expand-tile-op --pto-vmi-layout-assignment \\
             --pto-vmi-to-vpto kernel.pto`,
      caption: '对比 --pto-vmi-layout-assignment 前后的 ensure_layout 数量，即可直接评估重排开销是否收敛。'
    },
    pitfalls: [
      '如果手写 VMI IR 时强行在每步之间插入 ensure_layout<contiguous>，会束缚 VMIPAT 的全局优化空间。'
    ],
    related: ['vmi', 'vpto', 'vreg', 'vecscope']
  },
  {
    slug: 'planmemory',
    term: 'PlanMemory',
    full: 'Static On-Chip Memory Planning Pass · 静态片上内存规划',
    cat: 'compiler',
    scope: 'Ascend EmitC',
    aliases: ['PlanMemory', 'TASSIGN'],
    desc: '编译期分析所有 alloc_tile 的生命周期与活跃区间，通过代价驱动的 ReuseGroup 复用互不重叠的片上空间，将静态字节偏移写回 alloc_tile 的 addr 属性（EmitC 阶段降级为 TASSIGN）。',
    href: 'ascend/#sec-mem',
    linkLabel: '查看 SIM A4 内存复用动图',
    specs: [
      { k: '规划对象', v: '全部片上内存域（UB / L1 / L0A / L0B / L0C / BT / FP / Scale；A5 UB 可分配上限 248 KB）' },
      { k: '核心算法', v: '活跃区间分析（Liveness）+ 代价驱动的 ReuseGroup 区间复用' },
      { k: '输出结果', v: '将确定性对齐字节偏移写回 alloc_tile 的 addr 属性，EmitC 输出 TASSIGN(tile, addr)' },
      { k: '运行期开销', v: '0 字节运行期堆管理开销（完全静态编译期确定）' }
    ],
    mechanics: [
      {
        title: '按生命周期错峰复用有限 SRAM',
        body: '片上 UB 空间有限（A2/A3 192 KB，A5 物理 256 KB / PlanMemory 可分配上限 248 KB = 253,952 B），而复杂算子可能声明十几个临时 Tile。PlanMemory 计算出每个 Tile 的首次写入与最后一次读取区间，把生命周期互不重叠的 Tile 放到同一段物理地址，显著压低峰值内存。'
      },
      {
        title: '跟踪 subview 别名与 Multi-Tile 槽位',
        body: '对于 pto.subview 产生的零拷贝子视图，PlanMemory 自动将其生命周期合并回父 Tile，防止父 Tile 被提前回收复用导致数据踩踏。'
      }
    ],
    example: {
      title: 'PlanMemory 为 Tile 写回静态 addr 属性（EmitC 输出 TASSIGN）',
      lang: 'pto',
      code: `// PlanMemory 前：只声明逻辑 alloc_tile
%t0 = pto.alloc_tile : !pto.tile_buf<vec, 32x64xf32>  // 8 KB
%t1 = pto.alloc_tile : !pto.tile_buf<vec, 32x64xf32>  // 8 KB
// PlanMemory 后：偏移写回 alloc_tile addr 属性（EmitC 降级为 TASSIGN）
%t0_p = pto.alloc_tile addr = 0    : !pto.tile_buf<vec, 32x64xf32>
%t1_p = pto.alloc_tile addr = 8192 : !pto.tile_buf<vec, 32x64xf32>`,
      caption: '偏移严格满足硬件对齐约束（UB/L1 32B，L0A/L0B 512B，L0C 规划 4096B）。'
    },
    pitfalls: [
      '若不小心在循环末尾继续引用了一个原本只在前段使用的 Tile，会拉长它的 Liveness 区间，阻止 PlanMemory 复用其空间，进而造成 UB OOM。'
    ],
    related: ['ub', 'l1-buffer', 'double-buffering', 'insertsync', 'emitc']
  },
  {
    slug: 'insertsync',
    term: 'InsertSync',
    full: 'Automatic Pipeline Synchronization Pass · 自动同步插入',
    cat: 'compiler',
    scope: 'Ascend EmitC',
    aliases: ['InsertSync'],
    desc: '静态分析跨流水线 RAW/WAR 依赖与同流水线写后读冒险，自动插入最精简的 set_flag/wait_flag、pipe_barrier 与 Unit Flag（--enable-insert-sync，与 A5 独立 BufID Pass --enable-bufid_sync 及 --enable-unified-sync 互斥）。',
    href: 'ascend/#sec-sync',
    linkLabel: '查看同步机制动图',
    specs: [
      { k: '执行时机', v: '运行在 PlanMemory 之后（基于真实物理片上地址区间分析冒险）' },
      { k: '同步 Pass 家族', v: '--enable-insert-sync（EventID / barrier / Unit Flag）、--enable-bufid_sync（A5 BufID）、--enable-unified-sync（互斥三选一）' },
      { k: '优化目标', v: '冗余消除（消除被传递依赖覆盖的多余同步）+ 最大化异步流水重叠' },
      { k: '循环处理', v: '自动插入跨迭代 WAR 保护以及循环前后的 Prime / Drain 边界配对' }
    ],
    mechanics: [
      {
        title: '基于物理地址重叠的精确依赖图',
        body: 'InsertSync 读取 PlanMemory 分配的物理字节范围，追踪每条指令归属的物理管道（MTE2 / MTE1 / M / FIX / V / MTE3 / S）和读写地址集合，精确区分同管道冒险（插 pipe_barrier）与跨管道 RAW/WAR/WAW 冒险（插 EventID / Unit Flag / BufID）。'
      },
      {
        title: '自动消除冗余同步',
        body: '若 A→B 之间已有同步且 B→C 之间已有同步，则被传递覆盖的 A→C 同步可被安全裁剪，减少不必要队列停顿与 EventID 槽位消耗。'
      }
    ],
    example: {
      title: '用 pto-test-opt 单独检查自动同步插入结果',
      lang: 'bash',
      code: `pto-test-opt --pto-plan-memory --pto-insert-sync kernel.pto`,
      caption: '在定位算子精度抖动或死锁问题时，检查 InsertSync 输出的同步配对是最直接的手段。'
    },
    pitfalls: [
      '不要同时混用手工硬编码同步与自动 InsertSync 对同一段缓冲做重复管理，容易造成多余同步或 EventID 槽位冲突。'
    ],
    related: ['hazards', 'eventid', 'pipe-barrier', 'unit-flag', 'bufid', 'planmemory']
  },
  {
    slug: 'vecscope',
    term: 'vecscope',
    full: 'Vector Register Scope · 物理向量寄存器融合作用域',
    cat: 'compiler',
    scope: 'Ascend A5 / VPTO',
    aliases: ['pto.vecscope', 'strict_vecscope', 'vecscope'],
    desc: '界定一段完全在 32×256B VReg 内部执行的融合计算区域，明确进出 UB 的 vlds / vsts 边界，配合 VecScopeMemBar 与调度器最大化寄存器驻留。',
    href: 'vpto/',
    linkLabel: 'VPTO 专题（待更新）',
    specs: [
      { k: 'PTO IR 原语', v: 'pto.vecscope { ... } 与更严格的 pto.strict_vecscope' },
      { k: '边界自动化', v: 'VecScopeMemBar 在出入口自动补齐 MTE2→V 与 V→MTE3 内存栅栏' },
      { k: '调度窗口', v: 'VPTOScheduler 以单个 vecscope 为 DAG 调度与压力监控窗口' },
      { k: '寄存器约束', v: '窗口内监控峰值活跃 VReg ≤ 32 与 Predicate Mask ≤ 7' }
    ],
    mechanics: [
      {
        title: '为什么需要显式划分向量作用域',
        body: '在混合了 DMA（MTE2/MTE3）、标量控制与物理 VReg 运算的核函数中，如果缺乏清晰作用域边界，编译器很难判断哪些地方需要插内存栅栏、哪些指令链可以安全交错调度。vecscope 把“纯物理向量域”圈出来，既让边界同步自动化，又给调度器划定了无副作用的优化舞台。'
      }
    ],
    example: {
      title: '在 vecscope 中交错调度双路独立子链',
      lang: 'pto',
      code: `pto.vecscope {
  %a0 = pto.vlds %ub_x[0]   : !pto.vreg<64xf32>
  %b0 = pto.vlds %ub_x[256] : !pto.vreg<64xf32>
  %a1 = pto.vadd %a0, %bias : !pto.vreg<64xf32>
  %b1 = pto.vadd %b0, %bias : !pto.vreg<64xf32>
  pto.vsts %a1, %ub_y[0]    : !pto.vreg<64xf32>
  pto.vsts %b1, %ub_y[256]  : !pto.vreg<64xf32>
}`,
      caption: 'VPTOScheduler 会自动把 A/B 两条独立链的 vlds/vadd/vsts 交错发射，隐藏访存与执行延迟。'
    },
    pitfalls: [
      '不要把阻塞式跨核通信或大段标量 DMA 塞进同一个 vecscope 内，以免人为切断寄存器调度窗口或引入多余屏障。'
    ],
    related: ['vreg', 'mem-bar', 'remat', 'vpto', 'vmipat']
  },
  {
    slug: 'remat',
    term: 'Rematerialization (Remat)',
    full: 'Bounded Rematerialization · 有界重算缓解寄存器溢出',
    cat: 'compiler',
    scope: 'Ascend VPTO / LLVM',
    aliases: ['Bounded Rematerialization', 'Rematerialization', 'Remat'],
    desc: '当活跃向量寄存器数逼近 32 VReg 上限时，不把低代价中间值溢出（Spill）到 UB，而是在使用点附近重新计算以节省片上访存带宽；若收益为负则自动回滚。',
    href: 'vpto/',
    linkLabel: 'VPTO 专题（待更新）',
    specs: [
      { k: '触发条件', v: 'vecscope 内活跃 256B VReg 峰值逼近/超过 32（或 Mask 超过 7）' },
      { k: '编译开关', v: '--vpto-scheduler=on --vpto-scheduler-remat=true' },
      { k: '核心策略', v: '有界重算（Bounded）：优先重算廉价常量/掩码/简单算术，而非写回 UB 再读回' },
      { k: '安全回滚', v: '若重算后峰值压力未能下降或代价变差，自动完整回滚 IR 保证不劣化' }
    ],
    mechanics: [
      {
        title: '算术比 256B Spill 便宜得多',
        body: '一个 256B VReg 发生 Spill 意味着插入一次 256B vsts 写 UB、一次 mem_bar 保序、以及使用点的一次 256B vlds 读回，不仅浪费宝贵的 UB 空间还引发 Bank 竞争。相比之下，在使用点重新生成常量向量或掩码仅需 1 拍 ALU。'
      },
      {
        title: '“有界 + 回滚”防止负优化',
        body: '无节制的重算可能导致代码膨胀和指令数暴增；VPTO 的 Bounded Remat 对重算链长度和指令预算设有硬上限，且只有在确实压低寄存器峰值时才提交变换。'
      }
    ],
    example: {
      title: '开启 VPTOScheduler 与有界重算',
      lang: 'bash',
      code: `ptoas --pto-arch=a5 --pto-backend=vpto --emit-vpto-device-object \\
      --vpto-scheduler=on --vpto-scheduler-remat=true softmax_a5.pto -o softmax_a5.o`,
      caption: '在大型融合算子（如 RMSNorm+SwiGLU 或 Online Softmax）上常能将峰值 VReg 从 38~40 压回 ≤30，实现零 Spill。'
    },
    pitfalls: [
      'Remat 不是无限扩容魔术：如果算子中同时保活了 35 个不可重算的外部输入 Tile，仍需适当缩小单次向量展开宽度。'
    ],
    related: ['vreg', 'vecscope', 'vpto', 'ssa', 'ub']
  },
  {
    slug: 'mixed-fatobj',
    term: 'Mixed Fatobj',
    full: 'Heterogeneous Multi-Backend Fat Object · 混合编译胖目标文件',
    cat: 'compiler',
    scope: 'Ascend EmitC + VPTO',
    aliases: ['Mixed Fatobj', 'fatobj'],
    desc: '同一 .pto 模块内不同子函数可分别标注 emitc 与 vpto 后端（如 Cube/Comm 走 EmitC、融合 Vector 走 VPTO），最终通过 ld.lld -r 链接为单一设备目标文件。',
    href: 'vpto/',
    linkLabel: 'VPTO 专题（待更新）',
    specs: [
      { k: '触发方式', v: '不强制传 --pto-backend，由子模块上的 pto.backend 属性自动分派' },
      { k: '链接打包', v: 'emitc.o + vpto.o 经 ObjectEmission 与 ld.lld -r 合并为单一 fatobj' },
      { k: 'ABI 边界约束', v: '跨子模块只允许传递 GM 指针（!pto.ptr<T>）与标量参数' },
      { k: '工程价值', v: '支持大型算子库逐核渐进迁往 VPTO，无需一次性重写全部算子' }
    ],
    mechanics: [
      {
        title: '双后端扬长避短',
        body: '复杂多卡通信（comm.*）和成熟 Cube 模板留在 EmitC 子模块稳妥复用 pto-isa，而对 A5 32-VReg 融合和寄存器调度最敏感的 Vector 算子放进 VPTO 子模块走 LLVM 19 原生代码生成，外部调用者只看到一个统一的 fatobj。'
      },
      {
        title: '严格 ABI 隔离防错',
        body: '因为两个后端分别维护各自的片上内存布局与寄存器约定，Compiler Driver 会在边界严格禁止跨子模块直接传递 !pto.tile_buf 或 !pto.vmi.* 句柄。'
      }
    ],
    example: {
      title: '同一容器 .pto 混编 EmitC 与 VPTO 子模块',
      lang: 'bash',
      code: `# 无需传 --pto-backend，Driver 自动读取各子模块的 pto.backend = "emitc" / "vpto"
ptoas --pto-arch=a5 mixed_kernel.pto -o mixed_fatobj.o`,
      caption: 'ObjectEmission 自动生成统一的 Host Stub 与合并设备对象。'
    },
    pitfalls: [
      '命令行显式传入 --pto-backend=emitc 或 --pto-backend=vpto 会覆盖自动混编分派行为。'
    ],
    related: ['emitc', 'vpto', 'gm-hbm', 'mlir']
  },
  {
    slug: 'ptodsl',
    term: 'PTODSL',
    full: 'Python Tile-Oriented DSL · Python 算子前端',
    cat: 'compiler',
    scope: 'Ascend 开发前端',
    aliases: ['PTODSL', '@pto.jit'],
    desc: '基于 Python 装饰器（@pto.jit）的声明式算子编程接口，可直接生成规范的 .pto Tile IR 模块，大幅降低手写 MLIR 文本的门槛。',
    href: 'ascend/#sec-lab',
    linkLabel: '查看 PTODSL 示例与 CLI',
    specs: [
      { k: '宿主语言', v: 'Python（通过 @pto.jit 与类型注解描述 Tile 形状、内存域与循环）' },
      { k: '产出产物', v: '标准可验证的 .pto MLIR 模块，下游无缝对接 EmitC 与 VPTO 双后端' },
      { k: '核心优势', v: '支持 Python 元编程自动生成不同 Tiling / Dtype 变体，免去手拼冗长 MLIR 语法' },
      { k: '典型工作流', v: 'PTODSL (.py) → 导出 .pto → ptoas 编译（EmitC 或 VPTO）→ 设备 .o' }
    ],
    mechanics: [
      {
        title: '用 Python 表达力驾驭底层 Tile 硬件',
        body: '手写数百行带复杂类型签名的 MLIR 文本既耗时又易错；PTODSL 允许用熟悉的 Python 控制流、函数封装与参数化配置，把不同芯片规格（A3 vs A5）和分块尺寸统一参数化，一键产出干净的 .pto IR。'
      }
    ],
    example: {
      title: '使用 PTODSL @pto.jit 描述向量加法核',
      lang: 'python',
      code: `from ptodsl import pto, tile

@pto.jit
def vec_add(gm_a: pto.PtrType[pto.f32], gm_b: pto.PtrType[pto.f32], gm_c: pto.PtrType[pto.f32]):
    tv_a = pto.as_tensor(pto.TensorType([32, 64], pto.f32), ptr=gm_a, shape=[32, 64], strides=[64, 1])
    tv_b = pto.as_tensor(pto.TensorType([32, 64], pto.f32), ptr=gm_b, shape=[32, 64], strides=[64, 1])
    tv_c = pto.as_tensor(pto.TensorType([32, 64], pto.f32), ptr=gm_c, shape=[32, 64], strides=[64, 1])
    ub_a = tile.alloc(pto.TileType.vec([32, 64], pto.f32))
    ub_b = tile.alloc(pto.TileType.vec([32, 64], pto.f32))
    ub_c = tile.alloc(pto.TileType.vec([32, 64], pto.f32))
    tile.load(tv_a[0:32, 0:64], ub_a); tile.load(tv_b[0:32, 0:64], ub_b)
    tile.add(ub_a, ub_b, ub_c)
    tile.store(ub_c, tv_c[0:32, 0:64])`,
      caption: 'PTODSL 既保留了对 Tile 内存域和硬件语义的精确控制，又大幅提升开发与搜索效率。'
    },
    pitfalls: [
      '注意区分 Python 编译期元循环（展开成多份 IR）与生成的核内运行期循环（scf.for），避免无意中将大循环完全展开导致代码体积暴涨。'
    ],
    related: ['mlir', 'emitc', 'vpto', 'tiling']
  },

  // ================= 数据类型与微缩放 (6) =================
  {
    slug: 'fp16-bf16-fp32',
    term: 'FP16 / BF16 / FP32',
    full: 'IEEE Half / Brain Float 16 / Single Precision',
    cat: 'dtype',
    scope: '通用 AI 数值格式',
    aliases: ['FP16 / BF16 / FP32', 'FP16', 'BF16', 'FP32'],
    desc: 'FP16（1-5-10）精度高但动态范围小；BF16（1-8-7）与 FP32 同指数位、训练不易溢出；FP32（1-8-23）广泛用于 L0C 累加器与 Softmax/Norm 高精度归约。',
    href: '',
    linkLabel: '',
    specs: [
      { k: 'FP16 (1-5-10)', v: '2 字节；尾数 10-bit 精度高，但最大仅 ~65504，训练常需 Loss Scaling' },
      { k: 'BF16 (1-8-7)', v: '2 字节；指数位与 FP32 同宽（±3.4e38），大模型训练首选主格式' },
      { k: 'FP32 (1-8-23)', v: '4 字节；L0C 矩阵乘累加器、Softmax/RMSNorm 归约与主权重标准精度' },
      { k: '混合精度惯例', v: 'GEMM 输入用 FP16/BF16，L0C 内部 FP32 累加，再经 FixPipe 转回 16-bit' }
    ],
    mechanics: [
      {
        title: '为何大模型训练普遍偏好 BF16 + FP32 累加',
        body: '深度神经网络的梯度跨度极大，FP16 仅 5 位指数很容易上溢（Inf）或下溢为 0；BF16 牺牲 3 位尾数换取与 FP32 完全一致的 8 位指数，且与 FP32 互转只需截断/补零低 16 位，硬件代价极低。'
      }
    ],
    example: {
      title: '典型混合精度转换与高精度累加',
      lang: 'pto',
      code: `// 输入 BF16 经 Cube 在 L0C 以 FP32 累加
%l0a = pto.alloc_tile : !pto.tile_buf<left, 64x64xbf16>
%l0b = pto.alloc_tile : !pto.tile_buf<right, 64x64xbf16>
%l0c = pto.alloc_tile : !pto.tile_buf<acc, 64x64xf32>
pto.tmatmul ins(%l0a, %l0b) outs(%l0c)`,
      caption: '在 VPTO 上 f32→bf16 窄化（vmi.truncf）会自然产生 lane_stride=2，由 VMIPAT 自动用 vpack 压紧。'
    },
    pitfalls: [
      '在 Softmax、LayerNorm 或长序列累加中直接用 BF16 做行求和，仅 7 位尾数会迅速累积大舍入误差，应先宽化（extf / tcvt）到 FP32 再归约。'
    ],
    related: ['fp8', 'fp4', 'mxfp8-mxfp4', 'l0c', 'fixpipe']
  },
  {
    slug: 'fp8',
    term: 'FP8 (E4M3FN / E5M2)',
    full: '8-bit Floating Point Formats · 8 比特浮点格式',
    cat: 'dtype',
    scope: 'Ascend A5 / 现代 AI 芯片',
    aliases: ['E4M3FN', 'E5M2', 'FP8'],
    desc: 'E4M3FN（4 指数 3 尾数，无无穷大）精度更高，常用于前向激活与权重；E5M2（5 指数 2 尾数）动态范围更大，常用于反向梯度。',
    href: '',
    linkLabel: '',
    specs: [
      { k: 'E4M3FN', v: '1 符号 + 4 指数 + 3 尾数；无 Inf（FN=Finite），最大 ±448，精度优先' },
      { k: 'E5M2', v: '1 符号 + 5 指数 + 2 尾数；支持 Inf/NaN，范围接近 FP16（±57344）' },
      { k: '带宽与算力收益', v: '相比 FP16/BF16 显存体积减半，Ascend A5 Cube 算力吞吐翻倍' },
      { k: '配合微缩放', v: '每 32 元素配 1 字节 E8M0FNU 即升级为 OCP MXFP8' }
    ],
    mechanics: [
      {
        title: '前向 E4M3 与反向 E5M2 的分工',
        body: '前向推理与训练激活值分布较集中，3 位尾数的 E4M3FN 能更好保真模型精度；而反向传播梯度动态范围宽广，5 位指数的 E5M2 可防止梯度下溢清零。'
      }
    ],
    example: {
      title: 'A5 上声明 FP8 E4M3FN 左/右输入 Tile',
      lang: 'pto',
      code: `%l0a = pto.alloc_tile : !pto.tile_buf<left, 64x128xf8E4M3FN>
%l0b = pto.alloc_tile : !pto.tile_buf<right, 128x64xf8E4M3FN>`,
      caption: 'Ascend A5 原生支持 FP8 计算，A2/A3 不支持原生 FP8 Cube 乘加。'
    },
    pitfalls: [
      '单纯 Per-Tensor FP8 面对大模型激活异常值（Outliers）容易饱和截断，在 A5 上优先搭配 Per-Block 的 MXFP8 获得更稳健精度。'
    ],
    related: ['mxfp8-mxfp4', 'e8m0fnu', 'fp4', 'fp16-bf16-fp32', 'scale-l-r']
  },
  {
    slug: 'fp4',
    term: 'FP4 (E2M1)',
    full: '4-bit Floating Point · 4 比特极低精度浮点',
    cat: 'dtype',
    scope: 'Ascend A5 / OCP MX',
    aliases: ['E2M1', 'FP4'],
    desc: '仅 1 位符号、2 位指数、1 位尾数，单字节可打包 2 个元素；单独使用动态范围极窄，通常必须搭配每 32 元素共享的 E8M0 缩放因子构成 MXFP4。',
    href: 'ascend/a5/mx-quant/',
    linkLabel: '查看 A5 MX 微缩放专题',
    specs: [
      { k: '位域结构', v: '1 符号 + 2 指数 + 1 尾数（共 16 个可表示离散值：±0, 0.5, 1, 1.5, 2, 3, 4, 6）' },
      { k: '存储密度', v: '0.5 字节/元素（1 字节打包 2 个 FP4），较 FP16 压缩 4 倍' },
      { k: '核心依赖', v: '几乎总与每 32 元素共享的 E8M0FNU 缩放因子组成 OCP MXFP4' },
      { k: '硬件支持', v: 'Ascend A5 原生支持 tquant.mx + tmatmul.mx 端到端低比特加速' }
    ],
    mechanics: [
      {
        title: '极端压缩释放 Decode 显存墙',
        body: '大模型推理 Decode 阶段（Batch 较小）是典型的 HBM 带宽受限（Memory-Bound）。将权重与激活压到 FP4（MXFP4），可将每 Token 权重搬运字节数降到 BF16 的近 1/4，同时硬件 Cube 乘加吞吐大幅提升。'
      }
    ],
    example: {
      title: 'A5 上用 tquant.mx 生成 FP4 数据 + E8M0 块指数',
      lang: 'pto',
      code: `// 一次向量块量化同时产出打包 FP4 (!pto.f4E2M1x2, Cols%64==0) 与共享 E8M0/max/scaling
pto.tquant.mx ins(%ub_bf16) outs(%ub_fp4, %ub_exp, %ub_max, %ub_scaling)
  {group_axis = #pto<mx_group_axis axis1>, quant_type = #pto<mx_quant_type mxfp4_e2m1>}`,
      caption: '2 个 FP4 元素紧密打包在 1 字节中，配合 E8M0 块指数后动态范围可扩展至 FP32 级别。'
    },
    pitfalls: [
      '不要在不加细粒度块缩放的情况下直接把张量截断成裸 FP4：最大绝对值仅 6.0，几乎会瞬间损失全部模型精度。'
    ],
    related: ['mxfp8-mxfp4', 'e8m0fnu', 'fp8', 'scale-l-r', 'roofline']
  },
  {
    slug: 'mxfp8-mxfp4',
    term: 'MXFP8 / MXFP4',
    full: 'OCP Microscaling Formats v1.0 · 微缩放块浮点格式',
    cat: 'dtype',
    scope: 'Ascend A5 / OCP 标准',
    aliases: ['MXFP8 / MXFP4', 'MXFP8', 'MXFP4', 'OCP MX', 'Microscaling'],
    desc: '由 Open Compute Project 制定的分组量化标准：每 32 个 FP8/FP4 元素共享 1 个 8-bit 共享指数缩放因子（E8M0），在保持接近 BF16 精度的同时将显存带宽与矩阵算力翻倍。',
    href: 'ascend/a5/mx-quant/',
    linkLabel: '查看 A5 MX 微缩放专题',
    specs: [
      { k: '标准来源', v: 'OCP Microscaling (MX) Formats Specification v1.0' },
      { k: '固定分组大小', v: 'k = 32 个连续元素共享 1 个 8-bit E8M0FNU 缩放因子' },
      { k: '等效位宽', v: 'MXFP8 ≈ 8.25 bit/elem；MXFP4 ≈ 4.25 bit/elem（几乎零元数据膨胀）' },
      { k: 'A5 端到端指令', v: 'AIV 执行 pto.tquant.mx 量化 → AIC ScaleL/ScaleR + pto.tmatmul.mx 直算' }
    ],
    mechanics: [
      {
        title: '细粒度块浮点对抗异常值（Outliers）',
        body: '大模型激活值常在个别通道出现大幅离群值。传统整张量缩放会被单个大值拉垮整体精度；MX 按 32 元素极细粒度分配独立 2^k 指数，离群值只影响本组 32 个元素，其余块均保留满尾数精度。'
      },
      {
        title: 'Ascend A5 全链路硬件加速',
        body: 'A5 在 AIV 提供硬件块量化指令 tquant.mx，在 AIC 新增 ScaleL/ScaleR 专用缓存和 Cube MX 乘法器，无需反量化回 FP16 即可直接以 MX 形态完成矩阵乘并累加至 FP32 L0C。'
      }
    ],
    example: {
      title: 'A5 MXFP8 端到端量化与矩阵乘衔接',
      lang: 'pto',
      code: `// Step 1 (AIV): BF16/FP32 块量化 -> 4 输出 (dst, exp, max, scaling)
pto.tquant.mx ins(%ub_x) outs(%ub_q, %ub_exp, %ub_max, %ub_scaling)
  {group_axis = #pto<mx_group_axis axis1>, quant_type = #pto<mx_quant_type mxfp8_e4m3>}

// Step 2 (AIC): L0A/L0B 与 loc=scaling (!pto.f8E8M0) 同步送入 Cube MX 累加到 FP32 L0C
pto.tmatmul.mx ins(%l0a, %scale_l, %l0b, %scale_r) outs(%l0c)`,
      caption: '硬件在点积累加过程中直接将左右共享指数相加，零反量化带宽开销。'
    },
    pitfalls: [
      '缩放分组方向必须沿矩阵乘的归约维（K 维）对齐，即左矩阵按行每 32 列共享一个 E8M0，右矩阵按列每 32 行共享一个 E8M0。'
    ],
    related: ['e8m0fnu', 'scale-l-r', 'fp8', 'fp4', 'cube-unit']
  },
  {
    slug: 'e8m0fnu',
    term: 'E8M0FNU',
    full: '8-bit Exponent-Only Unsigned Scale · 纯指数缩放因子',
    cat: 'dtype',
    scope: 'OCP MX / Ascend A5',
    aliases: ['E8M0FNU', '!pto.f8E8M0', 'E8M0'],
    desc: '无符号、无尾数的 8-bit 纯指数格式（PTOAS IR 类型为 !pto.f8E8M0，代表 2^(e-127)），硬件在 Cube MX 乘加过程中仅需整数指数相加即可实时完成反缩放，几乎零额外面积与延迟开销。',
    href: 'ascend/a5/mx-quant/',
    linkLabel: '查看 A5 MX 微缩放专题',
    specs: [
      { k: '位域组成', v: '0 符号位 + 8 指数位 + 0 尾数位（FNU = Finite, No negative, Unsigned）' },
      { k: '数值含义', v: '存储字节 e ∈ [0..254] 表示 2^(e - 127)；0xFF 保留为 NaN' },
      { k: '覆盖动态范围', v: '2^-127 至 2^+127，与标准 IEEE FP32 指数范围完全一致' },
      { k: '硬件存储位置', v: 'A5 AIC 专用 ScaleL / ScaleR Buffer（各 4 KB）' }
    ],
    mechanics: [
      {
        title: '为什么选“纯 2 的幂”而非任意 FP16 缩放因子',
        body: '若每 32 元素的缩放因子是任意浮点数，硬件在每组点积上都要额外做一次浮点乘法，芯片面积与功耗剧增；采用纯 2 的幂（E8M0），左右块缩放相乘只需把两个 8-bit 整数相加再移位叠加到 FP32 累加器指数位即可完成。'
      }
    ],
    example: {
      title: '共享指数 E8M0 计算规则示例',
      lang: 'bash',
      code: `# 假设某 32 元素块最大绝对值 max|x| = 12.4，目标 FP8 E4M3 最大可表示值约 448 (或按块规约到 2^3)
# 共享指数 e = 127 + 3 = 130  --> 对应缩放倍率 2^(130 - 127) = 8.0
# 反量化还原：x_real = q_fp8 * 2^(e - 127)`,
      caption: 'pto.tquant.mx 会按 OCP MX v1.0 规则自动计算每 32 元素块的 E8M0 字节。'
    },
    pitfalls: [
      'E8M0 为无符号非负数（符号全部编码在低比特数据 FP8/FP4 元素自身中），且编码值 255 表示 NaN 而非 2^128。'
    ],
    related: ['mxfp8-mxfp4', 'scale-l-r', 'fp8', 'fp4']
  },
  {
    slug: 'alignment-32b',
    term: '32B Alignment & tfillpad',
    full: '32-Byte Row Alignment & Safe Padding · 32 字节对齐与安全填充',
    cat: 'dtype',
    scope: 'Ascend UB / L1',
    aliases: ['32B Alignment', 'tfillpad', 'set_validshape', 'Valid Shape', '32B 对齐'],
    desc: '昇腾片上 UB/L1 要求每行物理跨度按 32 字节向上对齐；当逻辑有效列数（Valid Shape）小于物理对齐列数（Physical Shape）时，归约前须用 tfillpad 填充安全值（如 0 或 -∞）防止脏尾数据污染结果。',
    href: 'ascend/#sec-types',
    linkLabel: '体验 32B 对齐交互模拟器',
    specs: [
      { k: '对齐粒度', v: '32 字节（256-bit）：对应 8×FP32 / 16×FP16 / 32×INT8' },
      { k: '核心概念', v: 'Physical Shape（满足 32B 整除的物理分配尺寸）≥ Valid Shape（实际有效逻辑尺寸）' },
      { k: '安全填充值', v: '求和归约（trowsum）填 0.0；最大值归约（trowmax）填 -∞；最小值填 +∞' },
      { k: 'PTO 原语', v: 'pto.tfillpad（填充无效尾区）与 pto.set_validshape（动态更新有效维度）' }
    ],
    mechanics: [
      {
        title: '为什么会产生“脏尾区”',
        body: '假如某矩阵尾块每行只有 10 个 FP32（40 字节），硬件要求按 32B 向上对齐到 64 字节（16 个 FP32），多出来的第 10..15 槽位可能残留着 PlanMemory 之前复用该段 UB 时留下的任意旧浮点数甚至 NaN。'
      },
      {
        title: 'tfillpad 保障尾块数学正确性',
        body: '逐元素运算通常不受尾槽影响（写回 GM 时按 Valid Shape 裁剪）；但行归约（trowsum / trowmax）或矩阵乘会把整行物理槽位一起折叠，因此必须在归约前调用 tfillpad 将 [validCols..physCols) 覆盖为数学幺元（0 或 -∞）。'
      }
    ],
    example: {
      title: '尾块归约前用 tfillpad 填充安全值',
      lang: 'pto',
      code: `// 物理宽度 16 个 f32 (64B)，当前尾块有效宽度 10 个 f32
// 填充值由目标 tile_buf 的 pad=min/zero/max 枚举配置（非 tfillpad 属性）
%ub_pad = pto.alloc_tile : !pto.tile_buf<loc=vec, dtype=f32, rows=32, cols=16, v_row=32, v_col=10, pad=min>
pto.tload    ins(%gm_tail) outs(%ub_x)
pto.tfillpad ins(%ub_x) outs(%ub_pad)   // 将无效尾区 [10..15] 填为 -inf (min)
pto.trowmax  ins(%ub_pad, %tmp) outs(%rmax)`,
      caption: '用 tfillpad 搭配动态 Valid Shape，一套 Kernel 即可统一处理对齐主块与任意长度尾块。'
    },
    pitfalls: [
      '千万不要在 trowmax 前用 0.0 填充全负数输入行的尾区——否则 0.0 会胜过所有负数成为错误的最大值！最大值归约必须填 -∞（或数据类型最小值）。'
    ],
    related: ['ub', 'tiling', 'bank-conflict', 'planmemory', 'nd-layout']
  },

  // ================= Agentic 芯片设计 (4) =================
  {
    slug: 'agentic-chip-design',
    term: 'Agentic Chip Design',
    full: 'AI-Agent Driven Chip & Architecture Design · 智能体驱动芯片设计',
    cat: 'agentic',
    scope: '方向 03',
    aliases: ['Agentic Chip Design'],
    desc: '利用具备规划、工具调用与闭环验证能力的多智能体系统，自动化参与微架构探索（DSE）、RTL 生成、测试平台构建、形式化验证、EDA 综合调优及算子/编译器协同设计。',
    href: 'agentic-chip-design/',
    linkLabel: '前往 Agentic 专题入口',
    specs: [
      { k: '核心范式', v: 'Planner + Generator + Simulator/EDA Tool + Verifier 自动闭环迭代' },
      { k: '覆盖层级', v: '架构级 DSE → RTL 生成与验证 → 综合/布局布线 PPA 调优 → 算子/编译器协同' },
      { k: '安全护栏', v: '仿真断言、形式化等价性验证（FEC）与物理签核规则检查' },
      { k: '优化目标', v: '压缩芯片设计周期，探索人工难以穷举的 PPA 帕累托前沿' }
    ],
    mechanics: [
      {
        title: '从“单次生成”走向“验证驱动闭环”',
        body: '单纯让大模型一次性写 SystemVerilog 极易出现时序违例或边角状态机 Bug；Agentic Chip Design 的核心在于赋予智能体调用仿真器、综合工具、形式化证明器与性能建模器的权限，基于精确报错与 PPA 反馈持续自我修正。'
      },
      {
        title: '软硬件协同（HW-SW Co-Design）',
        body: '结合 AI 编译器（如 PTOAS）与性能仿真器，智能体可同时探索片上 SRAM 容配、核配比、指令集原语与对应算子 Tiling 策略，避免“硬件造出来了却难以编译吃满”的脱节。'
      }
    ],
    example: {
      title: 'Agentic 硬件设计闭环流程（概念）',
      lang: 'bash',
      code: `Spec 需求 ──▶ Agent 架构 DSE (PPA 代理模型)
           ──▶ Agent 生成 RTL & Testbench
           ──▶ 自动仿真 + Formal Verification (不通过则解析波形/反例自动修复)
           ──▶ EDA 综合反馈 PPA ──▶ 迭代收敛最优设计`,
      caption: '可验证反馈闭环是 Agentic 芯片设计区别于普通代码补全的本质特征。'
    },
    pitfalls: [
      '脱离严格测试基准与形式化护栏的自动优化可能产生“绕过检查但破坏功能”的假最优设计，验证集完备性必须作为第一前提。'
    ],
    related: ['ppa', 'dse', 'rtl-formal', 'roofline']
  },
  {
    slug: 'ppa',
    term: 'PPA',
    full: 'Power, Performance, and Area · 功耗、性能与面积',
    cat: 'agentic',
    scope: '芯片架构评估核心',
    aliases: ['PPA'],
    desc: '衡量芯片微架构与物理实现优劣的三大核心指标。芯片设计本质上是在目标工艺节点与散热预算约束下，对 PPA 进行多目标帕累托（Pareto）最优搜索。',
    href: '',
    linkLabel: '',
    specs: [
      { k: 'Power (功耗)', v: '动态开关功耗（C·V²·f）+ 静态漏电功耗，受封装散热 TDP 硬约束' },
      { k: 'Performance (性能)', v: '峰值算力（TFLOPS）、有效带宽、主频（Fmax）与端到端算子时延' },
      { k: 'Area (面积)', v: '硅片 Die 面积（mm²），直接决定晶圆切割颗数、良率与单颗制造成本' },
      { k: '常见衍生态指标', v: 'TOPS/W（能效比）与 TOPS/mm²（面积效率）' }
    ],
    mechanics: [
      {
        title: '三者之间的硬约束权衡',
        body: '例如增加片上 UB/L1 容量或引入 32×256B VReg 寄存器文件会增加 SRAM/寄存器面积与静态功耗，但如果它消除了大量片外 HBM 搬运（每 bit HBM 访存功耗比片上 SRAM 高数十倍），整机系统级能效比（TOPS/W）反而大幅跃升。'
      }
    ],
    example: {
      title: '典型微架构决策的 PPA 权衡示例',
      lang: 'bash',
      code: `# 例子：在 Cube 中引入 MXFP8/MXFP4 支持
# Area:        +少量 ScaleL/ScaleR 缓存与指数加法器 (极小面积增量)
# Performance: 矩阵吞吐与有效显存带宽 2x~4x 提升
# Power:       低比特乘法器与减少 HBM 搬运 -> 系统能效比 (TOPS/W) 显著提高`,
      caption: '真正优秀的微架构创新能将整个 PPA 帕累托前沿整体向外推进。'
    },
    pitfalls: [
      '只看纸面峰值 TFLOPS 而忽视片上 SRAM、互联带宽与编译器可编程性，常会导致实测算力利用率（MFU）低下。'
    ],
    related: ['dse', 'agentic-chip-design', 'rtl-formal', 'roofline', 'wse']
  },
  {
    slug: 'dse',
    term: 'DSE',
    full: 'Design Space Exploration · 架构设计空间探索',
    cat: 'agentic',
    scope: '硬件架构 / Agentic',
    aliases: ['Design Space Exploration', 'DSE'],
    desc: '在庞大的硬件参数空间（核配比、SRAM 容量、阵列规模、互联拓扑、流水深度）中结合仿真器与代理模型快速定位最优 PPA 配置的过程。',
    href: '',
    linkLabel: '',
    specs: [
      { k: '典型探索维度', v: 'AIC:AIV 配比、UB/L1/L0/L2 容量、Cube 尺寸、数据精度、NoC 拓扑' },
      { k: '加速手段', v: '贝叶斯优化、进化搜索、解析 Roofline 模型 + 周期精确仿真分层过滤' },
      { k: '目标负载', v: '面向真实大模型工作负载（Prefill / Decode / MoE / Attention）联合评估' },
      { k: '与 Agentic 结合', v: 'LLM 智能体提出架构假设、编排评估实验并从瓶颈日志归纳改进方向' }
    ],
    mechanics: [
      {
        title: '多保真度分层搜索',
        body: '完整 RTL 综合与周期级仿真动辄数小时，无法遍历数百万种组合。工程上通常先用快速解析模型（毫秒级）筛掉明显劣解，再用事务级/周期级仿真（分钟级）精排候选集，最后只对 Top 候选跑 RTL 综合验证 PPA。'
      }
    ],
    example: {
      title: '参数化架构空间示意',
      lang: 'bash',
      code: `Space = {
  aic_aiv_ratio: [1:1, 1:2, 1:4],
  ub_kb:         [192, 256, 384],
  l0c_kb:        [128, 256],
  vreg_count:    [0, 16, 32],
  cross_core:    ["L2G2L+FFTS+", "L2L+SC"]
}`,
      caption: '昇腾 A3 到 A5 的多项核心演进，本质上正是在新一代大模型负载下 DSE 权衡的产物。'
    },
    pitfalls: [
      '评估 DSE 时如果固定死同一套旧的 Tiling 参数去跑不同硬件配置，会严重误判新硬件的真实潜力——必须联合搜索硬件参数与编译器映射策略。'
    ],
    related: ['ppa', 'agentic-chip-design', 'roofline', 'wse', 'rtl-formal']
  },
  {
    slug: 'rtl-formal',
    term: 'RTL & Formal Verification',
    full: 'Register-Transfer Level & Formal Equivalence / Property Checking',
    cat: 'agentic',
    scope: '芯片验证闭环',
    aliases: ['Formal Verification', 'RTL & Formal Verification', 'SystemVerilog', 'RTL'],
    desc: 'RTL 是描述数字电路寄存器传输行为的硬件代码（SystemVerilog / Chisel 等）；形式化验证通过数学证明而非随机仿真穷举验证设计属性与等价性，是 Agentic 自动生成 RTL 的关键安全护栏。',
    href: '',
    linkLabel: '',
    specs: [
      { k: 'RTL 语言', v: 'SystemVerilog / Verilog / Chisel / PyMTL 等硬件描述语言' },
      { k: '形式化属性验证 (FPV)', v: '利用 SAT/SMT 求解器穷举证明断言（SVA）在所有合法输入序列下永不违背' },
      { k: '等价性验证 (FEC)', v: '数学证明优化/重构后的 RTL 与黄金参考模型（Golden Spec）在逐拍行为上严格等价' },
      { k: '核心价值', v: '直接捕获随机仿真极难碰到的深层死锁、并发边界条件与数据竞争 Bug' }
    ],
    mechanics: [
      {
        title: '为何传统随机仿真不足以支撑自动芯片设计',
        body: '一个包含多级异步队列与同步信号（如 EventID / BufID / SC）的硬件模块状态空间高达 2^N，靠随机激励很难覆盖恰好在特定周期同时撞车引发死锁的 corner case；形式化验证可在数学上给出反例波形（Counterexample）或证明无反例。'
      },
      {
        title: '面向 Agentic 的结构化反例反馈',
        body: '形式化工具给出的最短反例波形（Trace）非常紧凑清晰，极易转译为结构化诊断上下文喂回给智能体，引导其精准修复 RTL 缺陷。'
      }
    ],
    example: {
      title: 'SystemVerilog 形式化断言示例（FIFO 永不溢出）',
      lang: 'cpp',
      code: `// SVA 形式化属性：队列满时绝不允许在无弹出情况下发生有效写入
assert property (@(posedge clk) disable iff (!rst_n)
  (full && !pop) |-> !push
);`,
      caption: '形式化求解器会尝试构造任意长度的输入序列去攻破断言；若攻不破则从数学上证毕。'
    },
    pitfalls: [
      '形式化验证面对超大位宽乘法器或深层全局状态机容易遭遇“状态空间爆炸”，通常需做模块拆分、抽象位宽或归纳边界（BMC + k-Induction）。'
    ],
    related: ['agentic-chip-design', 'ppa', 'dse']
  }
];

const GLOSSARY_BY_SLUG = new Map(GLOSSARY_TERMS.map(t => [t.slug, t]));
