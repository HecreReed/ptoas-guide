// AI Chip & Compiler Architecture Glossary Controller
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
  // ================= 硬件与存储层级 =================
  {
    term: 'AIC',
    full: 'AI Cube Core · 矩阵计算核',
    cat: 'hw',
    scope: 'Ascend A3 / A5',
    desc: '专门承担矩阵乘加（GEMM / Conv）的物理核心。在昇腾 A2/A3 与 A5 上采用 1 AIC : 2 AIV 分离部署架构，内部配有独立的 Scalar 单元、L1、L0A/L0B、BT/FP、Cube 与 L0C。',
    href: '../ascend/#sec-a3',
    linkLabel: '查看 SIM A1 / A2 硬件架构'
  },
  {
    term: 'AIV',
    full: 'AI Vector Core · 向量计算核',
    cat: 'hw',
    scope: 'Ascend A3 / A5',
    desc: '专门承担逐元素、归约（Softmax / LayerNorm）、重排与量化计算的物理核心。A2/A3 为 UB-to-UB 执行模型；A5 升级为 Load/Store 32×256B VReg 寄存器文件 + SIMT 单元。',
    href: '../ascend/#sec-a5',
    linkLabel: '对照 A3 vs A5 AIV 差异'
  },
  {
    term: 'Scalar / SU (PIPE_S)',
    full: 'Scalar Unit · 标量控制与指令发射单元',
    cat: 'hw',
    scope: 'Ascend A3 / A5',
    desc: '每个 AIC 与 AIV 各自独立的控制面单元，负责地址计算、循环控制以及超前向各异步硬件队列（MTE2 / MTE1 / Vector / Cube / FixPipe / MTE3）发射指令。',
    href: '../ascend/#sec-sync',
    linkLabel: '查看 Scalar 超前发射动图'
  },
  {
    term: 'GM / HBM',
    full: 'Global Memory / High Bandwidth Memory · 全局显存',
    cat: 'hw',
    scope: '通用 NPU / GPU',
    desc: '全芯片所有计算核共享的片外高带宽显存。带宽远低于片上 SRAM（UB / L1 / L0），因此高性能算子核心目标都是通过 Tiling 与片上复用最小化 GM 往返次数。',
    href: '../ascend/#sec-a3',
    linkLabel: '查看存储层级拓扑'
  },
  {
    term: 'L2 Cache',
    full: 'Level-2 Shared On-Chip Cache · 片上共享二级缓存',
    cat: 'hw',
    scope: 'Ascend A3 / A5',
    desc: '位于 GM 与所有 AIC/AIV 之间的片上共享缓存，用于缓存权重、高频输入以及跨核通信数据，降低片外 HBM 访问压力。',
    href: '../ascend/#sec-a3',
    linkLabel: '查看片上数据通路'
  },
  {
    term: 'L1 Buffer (loc=mat)',
    full: 'Level-1 Matrix Buffer (__cbuf__) · 一级矩阵片上缓存',
    cat: 'hw',
    scope: 'Ascend A3 / A5',
    desc: 'AIC 核内 512 KB 片上 SRAM，32B 对齐，常以 FRACTAL_NZ 格式暂存矩阵分块，供 MTE1 搬入 L0A/L0B/BT 或供 FixPipe 写出。',
    href: '../ascend/#sec-a3',
    linkLabel: '查看 AIC 存储规格'
  },
  {
    term: 'L0A / L0B (loc=left / right)',
    full: 'Cube Left / Right Input Buffers (__ca__ / __cb__)',
    cat: 'hw',
    scope: 'Ascend A3 / A5',
    desc: '直接喂给 Cube 矩阵单元的左右输入片上缓存，各 64 KB、512B 对齐。左矩阵 L0A 为 ZZ 分形排布，右矩阵 L0B 为 ZN 分形排布。',
    href: '../ascend/#sec-a3',
    linkLabel: '查看 TMatmul 数据流'
  },
  {
    term: 'L0C (loc=acc)',
    full: 'Cube Accumulator Buffer (__cc__) · 矩阵累加缓存',
    cat: 'hw',
    scope: 'Ascend A3 / A5',
    desc: '存放 Cube 矩阵乘累加结果的片上缓存（FP32 / INT32）。A2/A3 容量为 128 KB；A5 翻倍至 256 KB，支持更大输出分块并可经 FixPipe 片上直通 UB。',
    href: '../ascend/#sec-a5',
    linkLabel: '对比 A3 / A5 L0C 容量'
  },
  {
    term: 'UB (loc=vec)',
    full: 'Unified Buffer · 向量统一片上缓存',
    cat: 'hw',
    scope: 'Ascend A3 / A5',
    desc: 'AIV 向量核核心片上 SRAM（32B 对齐）。A2/A3 为 192 KB（Vector 指令直接读写 UB）；A5 扩容至 256 KB（可复用 ≤128 KB 作为 SIMT DCache）。',
    href: '../ascend/#sec-types',
    linkLabel: '查看 UB 32B 对齐计算器'
  },
  {
    term: 'BT / FP Buffer',
    full: 'BiasTable Buffer & FixPipe Buffer',
    cat: 'hw',
    scope: 'Ascend A3 / A5',
    desc: 'BT（loc=bias）存放矩阵乘 Bias 偏置（A3 1 KB / A5 4 KB）；FP（loc=scaling）存放 FixPipe 随路量化/反量化参数（A3 2 KB / A5 4 KB）。',
    href: '../ascend/#sec-a5',
    linkLabel: '查看 A3 vs A5 规格对照表'
  },
  {
    term: 'ScaleL / ScaleR',
    full: 'Microscaling Left / Right Scale Buffers',
    cat: 'hw',
    scope: 'Ascend A5',
    desc: 'A5 新增的各 4 KB 专用片上缓存（loc=scale_left / scale_right），存放 OCP MXFP8 / MXFP4 的 E8M0 分组缩放因子，与 L0A/L0B 同步喂入 Cube MX 单元。',
    href: '../ascend/#sec-a5-comm',
    linkLabel: '查看 A5 MXFP8/4 详解'
  },
  {
    term: 'VReg (32 × 256B)',
    full: 'Vector Register File · 物理向量寄存器堆',
    cat: 'hw',
    scope: 'Ascend A5 / VPTO',
    desc: 'A5 AIV 新增的 32 个 256 字节物理向量寄存器（配 7 个 Mask 寄存器），支持 Softmax 等多步算子在寄存器内全程融合执行，彻底免去 A3 的中间 UB 反复读写与 pipe_barrier。',
    href: '../vpto/#sec-sched',
    linkLabel: '查看 32-VReg 调度动图'
  },
  {
    term: 'L2G2L vs L2L',
    full: 'Local-to-Global-to-Local vs Local-to-Local On-Chip Direct',
    cat: 'hw',
    scope: 'Ascend A3 vs A5',
    desc: '跨核 CV Mix 算子（如 FlashAttention）的数据交换路径：A3 无片上直通，只能 L0C→GM→UB→GM→L1（L2G2L，2 次 GM 往返）；A5 支持 FixPipe L0C→UB 与 UB→L1 双向片上直通（L2L，0 次 GM 往返）。',
    href: '../ascend/#sec-a5',
    linkLabel: '对比 FlashAttention 动图'
  },
  {
    term: 'Bank Conflict',
    full: 'SRAM Bank Conflict · 存储体访问冲突',
    cat: 'hw',
    scope: '通用芯片架构',
    desc: '当同一周期多个并行内存请求落入同一个 SRAM Bank 时触发的串行化停顿。合理设置分块步长（Stride）与 32B/256B 对齐可显著减少 UB/L1 Bank Conflict。',
    href: '../ascend/#sec-types',
    linkLabel: '查看 32B 对齐与补齐'
  },
  {
    term: 'WSE',
    full: 'Wafer-Scale Engine · 晶圆级计算引擎',
    cat: 'hw',
    scope: '通用架构概念',
    desc: '将整片硅晶圆集成成单一超大芯片的架构路线，通过片上二维网格互联（NoC）与分布式片上 SRAM 消除传统多芯片封装与片外显存墙瓶颈。',
    href: '../',
    linkLabel: '返回三大方向总览'
  },

  // ================= 计算与数据排布 =================
  {
    term: 'Cube Unit',
    full: 'Matrix Multiply-Accumulate Unit (16×16×16)',
    cat: 'compute',
    scope: 'Ascend A3 / A5',
    desc: 'AIC 内的三维脉动/矩阵乘加引擎，单拍完成 16×16×16（FP16/BF16）或更高吞吐的 FP8/FP4/MX 乘加并累加至 L0C。',
    href: '../ascend/#sec-a3',
    linkLabel: '查看 TMatmul 执行流程'
  },
  {
    term: 'UB-to-UB SIMD',
    full: 'Memory-to-Memory Vector Execution Model',
    cat: 'compute',
    scope: 'Ascend A2 / A3',
    desc: 'A2/A3 的向量执行方式：没有显式向量寄存器，每条向量指令（256B/repeat，64-lane FP32）直接从 UB 读取源操作数并把结果写回 UB，因此同流相邻依赖须插 pipe_barrier(PIPE_V)。',
    href: '../ascend/#sec-a3',
    linkLabel: '查看 A3 Softmax 动图'
  },
  {
    term: 'SIMT',
    full: 'Single Instruction, Multiple Threads · 单指令多线程',
    cat: 'compute',
    scope: 'Ascend A5 / GPU',
    desc: 'A5 AIV 新增的线程级并行执行单元（Warp + Threads，可复用 ≤128 KB UB 作 DCache），适合不规则访存、稀疏索引、标量密集分支等传统宽 SIMD 不擅长的算子。',
    href: '../ascend/#sec-a5',
    linkLabel: '查看 A5 SIMT 单元位置'
  },
  {
    term: 'FixPipe (PIPE_FIX)',
    full: 'Fixed-Function Post-Processing Pipeline · 矩阵后处理直通管',
    cat: 'compute',
    scope: 'Ascend A3 / A5',
    desc: '挂载在 L0C 出口的专用硬件后处理管道，可在 L0C 写出到 GM/L2/L1（以及 A5 上的 UB）途中随路完成偏置、量化/反量化、激活与 NZ→ND 格式转换。',
    href: '../ascend/#sec-a3',
    linkLabel: '查看 TMatmul FixPipe 阶段'
  },
  {
    term: 'FRACTAL_NZ / ZZ / ZN',
    full: 'Fractal Tiled Matrix Layouts · 分形矩阵排布',
    cat: 'compute',
    scope: 'Ascend Cube',
    desc: '按 16×16 硬件分形块组织的内存排布：NZ（L1 推荐格式，块间列主序、块内行主序）、ZZ（L0A 左矩阵格式）、ZN（L0B 右矩阵格式），匹配 Cube 取数带宽与 Bank 映射。',
    href: '../ascend/#sec-a3',
    linkLabel: '查看 L1/L0A/L0B 排布'
  },
  {
    term: 'ND Layout',
    full: 'N-Dimensional Row-Major Layout · 常规多维连续排布',
    cat: 'compute',
    scope: '通用张量格式',
    desc: '深度学习框架（PyTorch 等）在 GM 中默认的常规多维行优先布局。MTE2 搬入 L1 时可硬件随路完成 ND→NZ 转换，FixPipe 写出时可完成 NZ→ND 还原。',
    href: '../ascend/#sec-types',
    linkLabel: '查看 Tile 视图与排布'
  },
  {
    term: 'FlashAttention / Online Softmax',
    full: 'IO-Aware Fused Attention · 分块融合注意力',
    cat: 'compute',
    scope: 'AI 算子核心模式',
    desc: '通过将 Q/K/V 按 Tile 分块并在片上以 Online Softmax（动态维护行最大值 m 与指数和 l）迭代更新，避免将完整的 N×N 注意力矩阵 S/P 落盘到 HBM，是检验 AIC↔AIV 跨核协同效率的经典算子。',
    href: '../ascend/#sec-a5',
    linkLabel: '对比 A3/A5 FlashAttention'
  },
  {
    term: 'Roofline Model',
    full: 'Compute vs Memory Bandwidth Roofline · 屋顶线性能模型',
    cat: 'compute',
    scope: '性能分析',
    desc: '以算术强度（FLOPs / Byte）区分算子属于计算受限（Compute-Bound，如大 GEMM）还是访存受限（Memory-Bound，如 Softmax / Elementwise），指导算子融合与 Tiling 策略。'
  },
  {
    term: 'Tiling',
    full: 'Loop Tiling / Tensor Blocking · 张量分块切分',
    cat: 'compute',
    scope: '算子编译核心',
    desc: '将无法整体放入片上 SRAM（UB / L1 / L0）的大张量切分为适配硬件容量与对齐约束的二维/多维子块（Tile），在片上循环搬运与计算以最大化数据局部性。',
    href: '../ascend/#sec-types',
    linkLabel: '查看 Tile 类型系统'
  },

  // ================= 同步与异步流水线 =================
  {
    term: 'MTE1 / MTE2 / MTE3',
    full: 'Memory Transfer Engines · 异步数据搬运引擎',
    cat: 'sync',
    scope: 'Ascend A3 / A5',
    desc: '三条独立 DMA 流水线：MTE2 负责 GM/L2 → 片上（UB / L1）；MTE1 负责 AIC 片内 L1 → L0A/L0B/BT/Scale；MTE3 负责 UB → L2/GM（A5 上还支持 UB→L1 跨核回流）。',
    href: '../ascend/#sec-sync',
    linkLabel: '查看六条硬件流水线'
  },
  {
    term: 'RAW / WAR / WAW',
    full: 'Read-After-Write / Write-After-Read / Write-After-Write',
    cat: 'sync',
    scope: '并发与同步基础',
    desc: '异步流水线必须保护的三类数据冒险：RAW（真依赖，消费者等生产者写完）、WAR（反依赖，下轮搬入等消费者读完旧槽位）、WAW（输出依赖，保证两次写同地址的先后顺序）。',
    href: '../ascend/#sec-sync',
    linkLabel: '查看同步机制详解'
  },
  {
    term: 'EventID (set_flag / wait_flag)',
    full: 'Hardware Event Flags (E0..E7) · 跨流水线事件同步',
    cat: 'sync',
    scope: 'Ascend A2 / A3 / A5',
    desc: '硬件提供的 8 个跨流水线同步信号槽（EVENT_ID0..7）。生产者流水线执行完成后置位 set_flag，消费者流水线在 wait_flag 处等待，用于保护 MTE2→V、V→MTE3、M→MTE1 等跨流 RAW/WAR。',
    href: '../ascend/#sec-sync',
    linkLabel: '查看 SIM A5 同步动图'
  },
  {
    term: 'pipe_barrier',
    full: 'Intra-Pipe Memory Barrier · 同流水线栅栏',
    cat: 'sync',
    scope: 'Ascend A2 / A3 / A5',
    desc: '保证同一条流水线（最常见为 PIPE_V）上前后两条读写相同片上缓冲区指令的严格顺序，防止后端乱序或流水线重叠导致读到未写完的中间结果。',
    href: '../ascend/#sec-a3',
    linkLabel: '查看 A3 Softmax Barrier'
  },
  {
    term: 'Unit Flag',
    full: '1-Bit Hardware Handshake (PIPE_M ↔ PIPE_FIX)',
    cat: 'sync',
    scope: 'Ascend A3 / A5',
    desc: 'Cube 与 FixPipe 之间专用的 1-bit 硬件状态机：Cube 累加完毕置位 SET 通知 FixPipe 读出，FixPipe 写完清零 CLR 放行下一块累加；单标记同时替代 RAW+WAR 两对 EventID，零事件槽占用。',
    href: '../ascend/#sec-sync',
    linkLabel: '切换 SIM A5 Unit Flag 模式'
  },
  {
    term: 'BufID (get_buf / rls_buf)',
    full: '32-Slot Hardware Buffer Token · 硬件缓冲区令牌同步',
    cat: 'sync',
    scope: 'Ascend A5',
    desc: 'A5 专属的 32 槽位硬件同步机制（A3 为 0）。生产者与消费者通过 get_buf / rls_buf 轮转持有同一缓冲区 ID，天然闭环 RAW 与 WAR，省去手工循环 Prime/Drain 配对。',
    href: '../ascend/#sec-sync',
    linkLabel: '切换 SIM A5 BufID 模式'
  },
  {
    term: 'FFTS+',
    full: 'Fast Flow Task Scheduler Cross-Core Sync · A3 跨核同步',
    cat: 'sync',
    scope: 'Ascend A2 / A3',
    desc: 'A2/A3 上 AIC 与 AIV 间的硬件跨核通知（mode2 广播/归约）。其局限在于对端执行 wait_flag_dev 等待时会冻结整个标量单元（SU），导致该核所有队列暂时停摆。',
    href: '../ascend/#sec-a3',
    linkLabel: '查看 A3 FlashAttention 停顿'
  },
  {
    term: 'SC (32 Semaphores)',
    full: 'Sub-Core Coordinator Semaphores · A5 核间信号量控制器',
    cat: 'sync',
    scope: 'Ascend A5',
    desc: 'A5 新增的 32 路细粒度核间信号量（0–15 归 AIV0、16–31 归 AIV1）。wait_intra_core 仅阻塞目标单条流水线（如 PIPE_V），允许 MTE2 等其他流水线继续并发预取。',
    href: '../ascend/#sec-a5',
    linkLabel: '查看 A5 SC 单流阻塞动图'
  },
  {
    term: 'mem_bar (VST_VLD)',
    full: 'Vector Store-to-Load Memory Barrier · 向量访存保序栅栏',
    cat: 'sync',
    scope: 'Ascend A5 / VPTO',
    desc: 'A5 上在 vsts（VReg 写 UB）与后续 vlds（UB 读入 VReg）存在地址重叠时插入的轻量级访存保序指令，确保标量/向量访存一致性；VPTO 中由 VecScopeMemBar Pass 自动插入。',
    href: '../vpto/#sec-sched',
    linkLabel: '查看 VecScopeMemBar 详解'
  },
  {
    term: 'Double Buffering (Ping-Pong)',
    full: 'Ping-Pong Pipeline Overlap · 双缓冲流水掩盖',
    cat: 'sync',
    scope: '通用算子优化',
    desc: '为同一逻辑 Tile 分配两块交替物理槽位（Buffer 0 / Buffer 1），使第 k+1 块的 MTE2 搬入、第 k 块的计算与第 k-1 块的 MTE3 写回在时间上完全重叠，隐藏访存延迟。',
    href: '../ascend/#sec-mem',
    linkLabel: '查看 SIM A4 Ping-Pong 动图'
  },
  {
    term: 'TPipe',
    full: 'Cross-Core Tile Pipe (talloc / tpush / tpop / tfree)',
    cat: 'sync',
    scope: 'Ascend CV Mix',
    desc: '描述 AIC 与 AIV 之间异步生产者-消费者队列的高层原语（方向特化为 talloc_to_aiv / tpush_to_aiv / tpop_from_aic / tfree_from_aic 等），在 A3 降级为 GM RingFIFO + FFTS+，在 A5 降级为片上 L2L + SC。',
    href: '../ascend/#sec-a5',
    linkLabel: '查看 FlashAttention IR 源码'
  },

  // ================= 编译器与 IR =================
  {
    term: 'MLIR',
    full: 'Multi-Level Intermediate Representation · 多层中间表示框架',
    cat: 'compiler',
    scope: '现代 AI 编译器',
    desc: 'LLVM 生态下的可扩展编译器基础设施，允许通过自定义 Dialect、Type 与 Pass 渐进式降低抽象层次（从高层张量/Tile 逐级降级至硬件指令或 LLVM IR）。'
  },
  {
    term: 'Dialect / Op / Pass',
    full: 'MLIR 方言 / 算子操作 / 编译遍',
    cat: 'compiler',
    scope: 'MLIR 基础概念',
    desc: 'Dialect 是命名空间（如 pto、vmi、vpto）；Op 是方言内的具体操作指令（如 pto.tmatmul）；Pass 是对 IR 执行分析或改写的转换阶段（如 PlanMemory、InsertSync）。'
  },
  {
    term: 'SSA',
    full: 'Static Single Assignment · 静态单赋值形式',
    cat: 'compiler',
    scope: '编译器基础',
    desc: 'IR 中每个虚拟变量（如 %vx、%ve）只被赋值一次的表示形式，极大简化数据流分析、活跃区间计算、公共子表达式消除与寄存器分配。'
  },
  {
    term: 'EmitC Backend',
    full: 'C++ Source Emission Backend · C++ 源码生成后端',
    cat: 'compiler',
    scope: 'Ascend A3 / A5',
    desc: '将 Tile IR 经由 PlanMemory 与 InsertSync 降级后，直接输出可读、可人工审计的 pto-isa C++ 源码，再交由 BiSheng 编译器生成设备端目标文件。',
    href: '../ascend/',
    linkLabel: '进入 Ascend EmitC 指南'
  },
  {
    term: 'VPTO',
    full: 'Vector / Virtual PTO Native Backend · 原生编译后端',
    cat: 'compiler',
    scope: 'Ascend VPTO',
    desc: '跳过 C++ 源码层、经 ExpandTileOp → VMI → VMIPAT → VPTOScheduler 直接接入 LLVM 19（feature-vpto）输出设备端 .o 的原生后端，深度释放 A5 32-VReg 融合潜力。',
    href: '../vpto/',
    linkLabel: '进入 Ascend VPTO 指南'
  },
  {
    term: 'VMI',
    full: 'Vector Machine Intermediate · 逻辑向量中间层',
    cat: 'compiler',
    scope: 'Ascend VPTO',
    desc: 'VPTO 后端的逻辑向量表示层：允许在硬件无关的合法有限长度域上编写融合向量计算，延迟物理 256B VReg 切分与布局决策，交由 VMIPAT 统一求解。',
    href: '../vpto/#sec-vmi',
    linkLabel: '查看 VMI 布局映射动图'
  },
  {
    term: 'VMIPAT',
    full: 'VMI Physical-Layout Assignment & Tiling · 布局求解器',
    cat: 'compiler',
    scope: 'Ascend VPTO',
    desc: '对 VMI 计算图全局求解最优物理寄存器布局，以最小代价插入 ensure_layout 转换，并将逻辑向量精确切分为 256B 物理 !pto.vreg 与 !pto.mask 操作。',
    href: '../vpto/#sec-vmi',
    linkLabel: '查看 SIM V2 VMIPAT 求解'
  },
  {
    term: 'PlanMemory',
    full: 'Static On-Chip Memory Planning Pass · 静态片上内存规划',
    cat: 'compiler',
    scope: 'Ascend EmitC',
    desc: '编译期分析所有 alloc_tile 的生命周期与活跃区间，利用 Largest-First-Fit 算法复用互不重叠的 UB/L1 空间，生成确定性的 TASSIGN 字节偏移。',
    href: '../ascend/#sec-mem',
    linkLabel: '查看 SIM A4 内存复用动图'
  },
  {
    term: 'InsertSync',
    full: 'Automatic Pipeline Synchronization Pass · 自动同步插入',
    cat: 'compiler',
    scope: 'Ascend EmitC',
    desc: '静态分析跨流水线 RAW/WAR 依赖与同流水线写后读冒险，自动插入最精简的 set_flag/wait_flag、pipe_barrier、Unit Flag 或 A5 BufID 同步指令。',
    href: '../ascend/#sec-sync',
    linkLabel: '查看 InsertSync 四模式动图'
  },
  {
    term: 'vecscope',
    full: 'Vector Register Scope · 物理向量寄存器融合作用域',
    cat: 'compiler',
    scope: 'Ascend A5 / VPTO',
    desc: '界定一段完全在 32×256B VReg 内部执行的融合计算区域，明确进出 UB 的 vlds / vsts 边界，配合 VecScopeMemBar 与调度器最大化寄存器驻留。',
    href: '../vpto/#sec-sched',
    linkLabel: '查看 SIM V3 vecscope 调度'
  },
  {
    term: 'Rematerialization (Remat)',
    full: 'Bounded Rematerialization · 有界重算缓解寄存器溢出',
    cat: 'compiler',
    scope: 'Ascend VPTO / LLVM',
    desc: '当活跃向量寄存器数逼近 32 VReg 上限时，不把低代价中间值溢出（Spill）到 UB，而是在使用点附近重新计算以节省片上访存带宽；若收益为负则自动回滚。',
    href: '../vpto/#sec-sched',
    linkLabel: '查看 VPTOScheduler & Remat'
  },
  {
    term: 'Mixed Fatobj',
    full: 'Heterogeneous Multi-Backend Fat Object · 混合编译胖目标文件',
    cat: 'compiler',
    scope: 'Ascend EmitC + VPTO',
    desc: '同一 .pto 模块内不同子函数可分别标注 emitc 与 vpto 后端（如 Cube/Comm 走 EmitC、融合 Vector 走 VPTO），最终通过 ld.lld -r 链接为单一设备目标文件。',
    href: '../vpto/#sec-bridge',
    linkLabel: '查看 Mixed Fatobj 管线'
  },
  {
    term: 'PTODSL',
    full: 'Python Tile-Oriented DSL · Python 算子前端',
    cat: 'compiler',
    scope: 'Ascend 开发前端',
    desc: '基于 Python 装饰器（@to_ir_module）的声明式算子编程接口，可直接生成规范的 .pto Tile IR 模块，大幅降低手写 MLIR 文本的门槛。',
    href: '../ascend/#sec-lab',
    linkLabel: '查看 PTODSL 示例与 CLI'
  },

  // ================= 数据类型与微缩放 =================
  {
    term: 'FP16 / BF16 / FP32',
    full: 'IEEE Half / Brain Float 16 / Single Precision',
    cat: 'dtype',
    scope: '通用 AI 数值格式',
    desc: 'FP16（1-5-10）精度高但动态范围小；BF16（1-8-7）与 FP32 同指数位、训练不易溢出；FP32（1-8-23）广泛用于 L0C 累加器与 Softmax/Norm 高精度归约。'
  },
  {
    term: 'FP8 (E4M3FN / E5M2)',
    full: '8-bit Floating Point Formats · 8 比特浮点格式',
    cat: 'dtype',
    scope: 'Ascend A5 / 现代 AI 芯片',
    desc: 'E4M3FN（4 指数 3 尾数，无无穷大）精度更高，常用于前向激活与权重；E5M2（5 指数 2 尾数）动态范围更大，常用于反向梯度。'
  },
  {
    term: 'FP4 (E2M1)',
    full: '4-bit Floating Point · 4 比特极低精度浮点',
    cat: 'dtype',
    scope: 'Ascend A5 / OCP MX',
    desc: '仅 1 位符号、2 位指数、1 位尾数，单字节可打包 2 个元素；单独使用动态范围极窄，通常必须搭配每 32 元素共享的 E8M0 缩放因子构成 MXFP4。',
    href: '../ascend/#sec-a5-comm',
    linkLabel: '查看 FP4 位宽交互解析'
  },
  {
    term: 'MXFP8 / MXFP4',
    full: 'OCP Microscaling Formats v1.0 · 微缩放块浮点格式',
    cat: 'dtype',
    scope: 'Ascend A5 / OCP 标准',
    desc: '由 Open Compute Project 制定的分组量化标准：每 32 个 FP8/FP4 元素共享 1 个 8-bit 共享指数缩放因子（E8M0），在保持接近 BF16 精度的同时将显存带宽与矩阵算力翻倍。',
    href: '../ascend/#sec-a5',
    linkLabel: '查看 A5 TMatmul.mx 动图'
  },
  {
    term: 'E8M0FNU',
    full: '8-bit Exponent-Only Unsigned Scale · 纯指数缩放因子',
    cat: 'dtype',
    scope: 'OCP MX / Ascend A5',
    desc: '无符号、无尾数的 8-bit 纯指数格式（代表 2^(e-127)），硬件在 Cube MX 乘加过程中仅需整数指数相加即可实时完成反缩放，几乎零额外面积与延迟开销。',
    href: '../ascend/#sec-a5-comm',
    linkLabel: '查看 tquant.mx / tmatmul.mx'
  },
  {
    term: '32B Alignment & tfillpad',
    full: '32-Byte Row Alignment & Safe Padding · 32 字节对齐与安全填充',
    cat: 'dtype',
    scope: 'Ascend UB / L1',
    desc: '昇腾片上 UB/L1 要求每行物理跨度按 32 字节向上对齐；当逻辑有效列数（Valid Shape）小于物理对齐列数（Physical Shape）时，归约前须用 tfillpad 填充安全值（如 0 或 -∞）防止脏尾数据污染结果。',
    href: '../ascend/#sec-types',
    linkLabel: '体验 32B 对齐交互模拟器'
  },

  // ================= Agentic 芯片设计 =================
  {
    term: 'Agentic Chip Design',
    full: 'AI-Agent Driven Chip & Architecture Design · 智能体驱动芯片设计',
    cat: 'agentic',
    scope: '方向 03',
    desc: '利用具备规划、工具调用与闭环验证能力的多智能体系统，自动化参与微架构探索（DSE）、RTL 生成、测试平台构建、形式化验证、EDA 综合调优及算子/编译器协同设计。',
    href: '../agentic-chip-design/',
    linkLabel: '前往 Agentic 专题入口'
  },
  {
    term: 'PPA',
    full: 'Power, Performance, and Area · 功耗、性能与面积',
    cat: 'agentic',
    scope: '芯片架构评估核心',
    desc: '衡量芯片微架构与物理实现优劣的三大核心指标。芯片设计本质上是在目标工艺节点与散热预算约束下，对 PPA 进行多目标帕累托（Pareto）最优搜索。'
  },
  {
    term: 'DSE',
    full: 'Design Space Exploration · 架构设计空间探索',
    cat: 'agentic',
    scope: '硬件架构 / Agentic',
    desc: '在庞大的硬件参数空间（核配比、SRAM 容量、阵列规模、互联拓扑、流水深度）中结合仿真器与代理模型快速定位最优 PPA 配置的过程。'
  },
  {
    term: 'RTL & Formal Verification',
    full: 'Register-Transfer Level & Formal Equivalence / Property Checking',
    cat: 'agentic',
    scope: '芯片验证闭环',
    desc: 'RTL 是描述数字电路寄存器传输行为的硬件代码（SystemVerilog / Chisel 等）；形式化验证通过数学证明而非随机仿真穷举验证设计属性与等价性，是 Agentic 自动生成 RTL 的关键安全护栏。'
  }
];

function renderGlossary(activeCat, query) {
  const grid = document.getElementById('glossaryGrid');
  const countEl = document.getElementById('glossaryCount');
  const totalEl = document.getElementById('glossaryTotal');
  if (!grid) return;

  const q = (query || '').trim().toLowerCase();
  const filtered = GLOSSARY_TERMS.filter(item => {
    if (activeCat !== 'all' && item.cat !== activeCat) return false;
    if (!q) return true;
    return (
      item.term.toLowerCase().includes(q) ||
      item.full.toLowerCase().includes(q) ||
      item.desc.toLowerCase().includes(q) ||
      (item.scope || '').toLowerCase().includes(q)
    );
  });

  if (totalEl) totalEl.textContent = String(GLOSSARY_TERMS.length);
  if (countEl) countEl.textContent = String(filtered.length);

  if (filtered.length === 0) {
    grid.innerHTML = `<div class="glossary-empty">没有找到与 <code>${escHtml(query)}</code> 匹配的术语，请尝试更短的关键词或切换为「全部术语」。</div>`;
    return;
  }

  grid.innerHTML = filtered.map(item => {
    const catInfo = CAT_PILL[item.cat] || { cls: 'pill-slate', label: '术语' };
    const linkHtml = item.href
      ? `<a class="glossary-link" href="${item.href}">${escHtml(item.linkLabel || '查看详情')} →</a>`
      : `<span style="font-size:11.5px;color:var(--muted);">通用架构词条</span>`;
    return `
      <article class="glossary-card" id="term-${encodeURIComponent(item.term.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}">
        <div class="glossary-card-head">
          <div>
            <div class="glossary-term">${escHtml(item.term)}</div>
            <div class="glossary-sub">${escHtml(item.full)}</div>
          </div>
          <span class="pill ${catInfo.cls}">${catInfo.label}</span>
        </div>
        <p class="glossary-desc">${escHtml(item.desc)}</p>
        <div class="glossary-foot">
          <span class="pill pill-slate">${escHtml(item.scope || '通用')}</span>
          ${linkHtml}
        </div>
      </article>
    `;
  }).join('');
}

document.addEventListener('DOMContentLoaded', () => {
  const totalCount = GLOSSARY_TERMS.length;
  const kpiTotal = document.getElementById('kpiTotalTerms');
  const navBadge = document.getElementById('navGlossaryBadge');
  if (kpiTotal) kpiTotal.textContent = `${totalCount} 条`;
  if (navBadge) navBadge.textContent = String(totalCount);

  let activeCat = 'all';
  const catsEl = document.getElementById('glossaryCats');
  const inputEl = document.getElementById('glossaryInput');

  if (catsEl) {
    catsEl.innerHTML = GLOSSARY_CATEGORIES.map(c => {
      const n = c.id === 'all' ? totalCount : GLOSSARY_TERMS.filter(t => t.cat === c.id).length;
      return `<button type="button" class="glossary-cat-btn${c.id === 'all' ? ' active' : ''}" data-gcat="${c.id}" role="tab" aria-selected="${c.id === 'all'}">${c.label} (${n})</button>`;
    }).join('');
    catsEl.querySelectorAll('.glossary-cat-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        activeCat = btn.getAttribute('data-gcat') || 'all';
        catsEl.querySelectorAll('.glossary-cat-btn').forEach(b => {
          const on = b === btn;
          b.classList.toggle('active', on);
          b.setAttribute('aria-selected', String(on));
        });
        renderGlossary(activeCat, inputEl ? inputEl.value : '');
      });
    });
  }

  if (inputEl) {
    inputEl.addEventListener('input', () => {
      renderGlossary(activeCat, inputEl.value);
    });
  }

  renderGlossary('all', '');

  initPageChrome({
    chapters: GLOSSARY_CATEGORIES.filter(c => c.id !== 'all').map((c, idx) => ({
      type: 'ch',
      title: `分类 0${idx + 1} · ${c.label}`,
      sub: `筛选「${c.label}」分类下的全部核心术语`,
      href: '#sec-glossary'
    })),
    crossPages: [
      { type: 'page', title: '返回：总览页', sub: '昇腾 (A3/A5/VPTO) · WSE (Linx/pyCircuit) · Agentic Chip Design', href: '../', pillCls: 'pill-slate', pillText: '总览' },
      { type: 'page', title: '昇腾 · Ascend A3 / A5 EmitC 指南', sub: 'A2/A3/A5 架构动图 · PlanMemory · InsertSync · 118 Ops', href: '../ascend/', pillCls: 'pill-ascend', pillText: '昇腾 A3/A5' },
      { type: 'page', title: '昇腾 · Ascend VPTO 原生后端', sub: 'VMI / VMIPAT / 32-VReg 调度 / Mixed Fatobj (50 Ops)', href: '../vpto/', pillCls: 'pill-vpto', pillText: '昇腾 VPTO' },
      { type: 'page', external: true, title: 'WSE · Linx Backend 🔒', sub: '独立私有托管站 · GitHub OAuth 权限校验', href: LINX_PRIVATE_SITE_URL, pillCls: 'pill-linx', pillText: 'WSE 私有站' },
      { type: 'page', external: true, title: 'WSE · pyCircuit 🔒', sub: '独立私有托管站 · GitHub OAuth 权限校验（与 Linx 同门禁）', href: PYCIRCUIT_PRIVATE_SITE_URL, pillCls: 'pill-pycircuit', pillText: 'WSE 私有站' },
      { type: 'page', title: 'Agentic Chip Design（暂时入口）', sub: 'AI Agent 驱动芯片设计专题 · 内容待补充', href: '../agentic-chip-design/', pillCls: 'pill-agentic', pillText: 'Agentic' },
      { type: 'page', title: '其他文档与资料索引', sub: '官方标准规范、延伸阅读与扩展笔记预留区', href: '../docs/', pillCls: 'pill-slate', pillText: '其他文档' }
    ]
  });
});
