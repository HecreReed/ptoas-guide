// Dedicated 760x248 live Canvas animations with Interactive Parameter Selection & Custom Input
// Covers all 118 Ascend EmitC Ops + all 50 Ascend VPTO/VMI/UB/SIMT Ops (168 Ops total)
'use strict';

// =========================================================================
// INTERACTIVE PARAMETER ENGINE (.op-viz-params)
// =========================================================================
const avVizState = {};

function parseNumList(str, fallback, count) {
  const raw = String(str == null ? '' : str)
    .split(/[\s,，;]+/)
    .map(s => s.trim())
    .filter(Boolean)
    .map(Number)
    .filter(v => Number.isFinite(v));
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push(i < raw.length ? raw[i] : fallback[i % fallback.length]);
  }
  return out;
}

function parseIntClampedList(str, fallback, count, lo, hi) {
  return parseNumList(str, fallback, count).map(v => Math.max(lo, Math.min(hi, Math.round(v))));
}

function parseBitList(str, fallback, count) {
  const s = String(str == null ? '' : str).trim();
  let bits;
  if (/^[01]+$/.test(s) && s.length >= 2) {
    bits = s.split('').map(c => (c === '1' ? 1 : 0));
  } else {
    bits = s.split(/[\s,，;]+/).filter(Boolean).map(tok => (Number(tok) ? 1 : 0));
  }
  const out = [];
  for (let i = 0; i < count; i++) out.push(i < bits.length ? bits[i] : fallback[i % fallback.length]);
  return out;
}

function fmtNum(v) {
  if (typeof v === 'string') return v;
  if (!Number.isFinite(v)) return v > 0 ? '+∞' : (v < 0 ? '-∞' : 'NaN');
  if (Math.abs(v) >= 1000) return v.toFixed(0);
  if (Math.abs(v - Math.round(v)) < 1e-6) return String(Math.round(v));
  return Number(v.toFixed(2)).toString();
}

function parseHexAddr(str, fallback = 0x1000) {
  const s = String(str || '').trim().replace(/^0x/i, '');
  const n = parseInt(s, 16);
  return Number.isFinite(n) && n >= 0 ? (n & 0xFFFFF) : fallback;
}

function avStateKey(op) {
  const id = (op && op.id) || 'default';
  const arch = (op && op.activeArch) || '';
  return arch ? `${id}__${arch}` : id;
}

function avIsA3(op) {
  return Boolean(op && op.activeArch === 'a3');
}

function avArchLabel(op) {
  if (!op || !op.activeArch) return '';
  return op.activeArch === 'a3' ? '[A3] ' : '[A5] ';
}

function getAvVizParamDefs(op) {
  if (op && op.archSupported === false) {
    return [
      { k: 'fallbackView', l: 'A3 视图', t: 'select', opts: [['compare', '对比 A5 原生 vs A3 替代'], ['fallback', '聚焦 A3 替代数据流']], def: 'compare' }
    ];
  }
  const k = (op && op.viz && op.viz.kind) || '';
  const id = (op && op.id) || '';
  const sym = (op && op.viz && op.viz.op) || '';
  const isA3 = avIsA3(op);
  const stKey = avStateKey(op);

  switch (k) {
    case 'view':
      return [
        { k: 'M', l: 'M', t: 'number', min: 8, max: 1024, step: 8, def: 32, w: 56 },
        { k: 'N', l: 'N', t: 'number', min: 8, max: 1024, step: 8, def: 64, w: 56 },
        { k: 'dtype', l: 'dtype', t: 'select', opts: isA3 ? ['f32', 'f16', 'bf16', 'i8'] : ['f32', 'f16', 'bf16', 'f8E4M3FN', 'f8E8M0FNU', 'i8'], def: 'f32' },
        { k: 'stride0', l: 'rowStride', t: 'number', min: 8, max: 2048, step: 8, def: 64, w: 58 }
      ];
    case 'partition':
      return [
        { k: 'parent', l: 'Parent', t: 'select', opts: ['128×128', '256×256', '64×128'], def: '128×128' },
        { k: 'tile', l: 'Tile', t: 'select', opts: ['32×32', '64×64', '32×64'], def: '32×32' },
        { k: 'mode', l: '窗口', t: 'select', opts: [['auto', '自动轮播'], ['0', '块 (0,0)'], ['1', '块 (0,1)'], ['2', '块 (1,0)'], ['3', '块 (1,1)']], def: 'auto' }
      ];
    case 'alloc_tile':
      return [
        { k: 'loc', l: '内存域', t: 'select', opts: isA3
          ? [['auto', '自动巡检'], ['vec', 'UB (192KB)'], ['mat', 'L1 (512KB)'], ['acc', 'L0C (128KB)']]
          : [['auto', '自动巡检'], ['vec', 'UB (256KB)'], ['mat', 'L1 (512KB)'], ['acc', 'L0C (256KB) / ScaleL·R']], def: 'auto' },
        { k: 'rows', l: 'Rows', t: 'select', opts: ['16', '32', '64'], def: '32' },
        { k: 'cols', l: 'Cols', t: 'select', opts: ['32', '64', '128'], def: '64' },
        { k: 'baseHex', l: '基址', t: 'text', def: '0x0000', w: 66 }
      ];
    case 'multi_tile':
      return [
        { k: 'depth', l: '缓冲深度', t: 'select', opts: isA3 ? [['2', 'depth=2 (EventID Ping-Pong)'], ['3', 'depth=3']] : [['2', 'depth=2 (BufID Ping-Pong)'], ['3', 'depth=3 (Triple)'], ['4', 'depth=4']], def: '2' },
        { k: 'loc', l: '位置', t: 'select', opts: isA3 ? ['UB (192KB)', 'L1 (512KB)'] : ['UB (256KB)', 'L1 (512KB)'], def: isA3 ? 'UB (192KB)' : 'UB (256KB)' }
      ];
    case 'subview':
      return [
        { k: 'offR', l: 'row偏移', t: 'select', opts: [['auto', '自动切换'], ['0', 'row=0'], ['1', 'row=8'], ['2', 'row=16']], def: 'auto' },
        { k: 'offC', l: 'col偏移', t: 'select', opts: [['0', 'col=0'], ['1', 'col=8'], ['2', 'col=16']], def: '0' },
        { k: 'subH', l: '子高', t: 'select', opts: [['2', '16 行'], ['1', '8 行']], def: '2' }
      ];
    case 'ptr_ops':
      return [
        { k: 'baseHex', l: 'base', t: 'text', def: '0x1000', w: 66 },
        { k: 'elemB', l: '元素位宽', t: 'select', opts: [['4', '4B (f32/i32)'], ['2', '2B (f16/bf16)'], ['1', '1B (i8/fp8)']], def: '4' },
        { k: 'stepElems', l: '步进元素', t: 'number', min: 1, max: 512, step: 8, def: 64, w: 56 }
      ];
    case 'tload':
    case 'tstore':
      return [
        { k: 'loc', l: '片上域', t: 'select', opts: isA3
          ? [['vec', 'UB (192KB)'], ['mat', 'L1 (512KB)']]
          : [['vec', 'UB (256KB)'], ['mat', 'L1 (512KB)']], def: id.includes('l1') ? 'mat' : 'vec' },
        { k: 'dtype', l: 'dtype', t: 'select', opts: isA3 ? ['f16', 'f32', 'bf16', 'i8'] : ['f16', 'f32', 'bf16', 'f8E4M3FN', 'i8'], def: 'f16' },
        { k: 'validC', l: '有效列(1-4)', t: 'number', min: 1, max: 4, step: 1, def: 4, w: 46 },
        { k: 'pad', l: '模式', t: 'select', opts: k === 'tload'
          ? (isA3 ? ['NONE', 'ND→NZ'] : ['NONE', 'PAD_ZERO', 'PAD_MIN(-∞)', 'ND→NZ'])
          : ['NORMAL', 'ATOMIC_ADD', 'CLIP_VALID'], def: k === 'tload' ? 'NONE' : 'NORMAL' }
      ];
    case 'tmov_ascend':
      return [
        { k: 'path', l: '搬运通路', t: 'select', opts: isA3
          ? [['auto', '自动轮播 (A3 合法通路)'], ['0', 'L1 → L0A/B (MTE1)'], ['1', 'L0C → L1 (FixPipe · 无UB直通)'], ['2', 'UB → UB (PIPE_V)']]
          : [['auto', '自动轮播 (A5 全通路)'], ['0', 'L1 → L0A/B/Scale (MTE1)'], ['1', 'L0C → UB 直通 (FixPipe L2L)'], ['2', 'UB → L1 回流 (MTE3 ND→NZ)']], def: id === 'vpto.mte_l1_l0a' ? '0' : 'auto' },
        { k: 'dtype', l: 'dtype', t: 'select', opts: isA3 ? ['f16', 'bf16', 'f32'] : ['f16', 'bf16', 'f32', 'f8E4M3FN', 'E8M0'], def: 'f16' }
      ];
    case 'textract':
    case 'tinsert':
      return [
        { k: 'winR', l: 'row起点(0-2)', t: 'number', min: 0, max: 2, step: 1, def: 1, w: 46 },
        { k: 'winC', l: 'col起点(0-2)', t: 'number', min: 0, max: 2, step: 1, def: 1, w: 46 },
        { k: 'subSz', l: '子块', t: 'select', opts: [['2x2', '32×32 (2×2)'], ['1x2', '16×32 (1×2)'], ['2x1', '32×16 (2×1)']], def: '2x2' }
      ];
    case 'tfillpad':
      return [
        { k: 'validR', l: 'validR(1-4)', t: 'number', min: 1, max: 4, step: 1, def: 3, w: 46 },
        { k: 'validC', l: 'validC(1-4)', t: 'number', min: 1, max: 4, step: 1, def: 3, w: 46 },
        { k: 'padMode', l: 'pad_val', t: 'select', opts: [['0.0', '0.0 (Sum)'], ['-∞', '-∞ (Max)'], ['+∞', '+∞ (Min)'], ['custom', '自定义']], def: '0.0', rebuild: true },
        ...(avVizState[stKey] && avVizState[stKey].padMode === 'custom'
          ? [{ k: 'customPad', l: '数值', t: 'number', min: -9999, max: 9999, step: 1, def: -1, w: 58 }]
          : [])
      ];
    case 'timg2col':
      return [
        { k: 'ksize', l: '卷积核', t: 'select', opts: [['2', '2×2 (4窗口)'], ['3', '3×3 (1窗口)']], def: '2' },
        { k: 'win', l: '滑窗', t: 'select', opts: [['auto', '自动滑窗'], ['0', 'win #0'], ['1', 'win #1'], ['2', 'win #2'], ['3', 'win #3']], def: 'auto' }
      ];
    case 'tprefetch':
      return [
        { k: 'tileKB', l: '块大小(KB)', t: 'number', min: 8, max: 512, step: 8, def: 64, w: 56 },
        { k: 'lead', l: '提前轮次', t: 'number', min: 1, max: 4, step: 1, def: 1, w: 46 },
        { k: 'hint', l: '策略', t: 'select', opts: ['L2 Normal', 'L2 Keep', 'L2 Stream'], def: 'L2 Normal' }
      ];
    case 'mgather':
    case 'mscatter':
      return [
        { k: 'indices', l: 'indices[0..7]', t: 'text', def: '5, 1, 7, 2', w: 108 },
        { k: 'dtype', l: 'dtype', t: 'select', opts: ['f32', 'f16', 'i32'], def: 'f32' }
      ];
    case 'elem_bin':
    case 'vmi_eltwise':
      return [
        { k: 'src0', l: 'src0(6值)', t: 'text', def: '2, 4, 6, 1, 3, 5', w: 120 },
        { k: 'src1', l: 'src1(6值)', t: 'text', def: '1, 2, 2, 3, 1, 2', w: 120 },
        { k: 'dtype', l: 'dtype', t: 'select', opts: ['f32', 'f16', 'bf16', 'i32'], def: 'f32' }
      ];
    case 'elem_scalar': {
      const isLrelu = sym === 'LReLU' || id === 'tlrelu';
      const isFill = sym === 'fill s' || sym === 'dup';
      return [
        { k: 's', l: isLrelu ? 'slope' : (sym.includes('a·x') ? 'a' : 'scalar s'), t: 'number', min: -100, max: 100, step: isLrelu ? 0.1 : 1, def: isLrelu ? 0.1 : 2, w: 58 },
        ...(isFill ? [] : [{ k: 'src0', l: 'src(6值)', t: 'text', def: isLrelu ? '-4, 2, -1, 3, 0, -2' : '2, 4, 6, 1, 3, 5', w: 128 }]),
        ...(sym.includes('a·x') ? [{ k: 'bias', l: 'y初值', t: 'number', min: -50, max: 50, step: 1, def: 1, w: 50 }] : [])
      ];
    }
    case 'elem_unary':
      return [
        { k: 'src0', l: 'src(6值)', t: 'text', def: '-2, 0, 1, 4, -1, 2', w: 132 },
        { k: 'dtype', l: 'dtype', t: 'select', opts: ['f32', 'f16', 'bf16'], def: 'f32' }
      ];
    case 'tcmp':
      return [
        { k: 'cmp', l: '条件', t: 'select', opts: [['GT', 'GT (>)'], ['GE', 'GE (≥)'], ['LT', 'LT (<)'], ['LE', 'LE (≤)'], ['EQ', 'EQ (=)'], ['NE', 'NE (≠)']], def: 'GT' },
        { k: 'srcA', l: 'src0', t: 'text', def: '5, 1, 8, 3', w: 96 },
        { k: 'srcB', l: id === 'tcmps' ? '标量 s' : 'src1', t: 'text', def: id === 'tcmps' ? '4, 4, 4, 4' : '3, 4, 8, 2', w: 96 }
      ];
    case 'tsel':
      return [
        { k: 'mask', l: 'mask(4位)', t: 'text', def: '1, 0, 0, 1', w: 88 },
        { k: 'srcA', l: 'src0(T)', t: 'text', def: '5, 1, 8, 3', w: 92 },
        { k: 'srcB', l: 'src1(F)', t: 'text', def: '3, 4, 8, 2', w: 92 }
      ];
    case 'row_reduce':
    case 'col_reduce':
      return [
        { k: 'preset', l: '数据矩阵', t: 'select', opts: [['def', '默认示例'], ['neg', '含负数'], ['inc', '递增矩阵']], def: 'def' },
        { k: 'validN', l: k === 'row_reduce' ? '有效列(1-4)' : '有效行(1-4)', t: 'number', min: 1, max: 4, step: 1, def: 4, w: 46 },
        { k: 'scale', l: '倍率', t: 'number', min: -10, max: 10, step: 1, def: 1, w: 48 }
      ];
    case 'row_expand':
    case 'col_expand':
      return [
        { k: 'vec', l: '源向量(4值)', t: 'text', def: '10, 20, 30, 40', w: 112 },
        ...(sym === 'bcast' ? [] : [{ k: 'baseX', l: '矩阵基值 x', t: 'number', min: -100, max: 200, step: 1, def: 12, w: 56 }])
      ];
    case 'ttrans':
      return [
        { k: 'rows', l: '原行数 M', t: 'select', opts: ['2', '3'], def: '2' },
        { k: 'cols', l: '原列数 N', t: 'select', opts: ['3', '2', '4'], def: '3' },
        { k: 'fmt', l: '内容', t: 'select', opts: [['idx', '下标 a_rc'], ['num', '数字 1..MN']], def: 'idx' }
      ];
    case 'treshape':
      return [
        { k: 'shape', l: '目标形状', t: 'select', opts: [['4x2', '2×4 → 4×2'], ['1x8', '2×4 → 1×8']], def: '4x2' },
        { k: 'vals', l: '元素(8值)', t: 'text', def: '0, 1, 2, 3, 4, 5, 6, 7', w: 136 }
      ];
    case 'tconcat':
      return [
        { k: 'dim', l: '拼接维', t: 'select', opts: [['1', 'dim=1 (横向 2×4)'], ['0', 'dim=0 (纵向 4×2)']], def: '1' },
        { k: 'prefixA', l: 'A标签', t: 'text', def: 'A', w: 40 },
        { k: 'prefixB', l: 'B标签', t: 'text', def: 'B', w: 40 }
      ];
    case 'tgather':
    case 'tscatter':
      return [
        { k: 'indices', l: 'indices[0..5]', t: 'text', def: '3, 0, 5, 2', w: 104 },
        { k: 'unit', l: '索引单位', t: 'select', opts: [['elem', '元素下标'], ['byte', '字节偏移 (×4B)']], def: id === 'tgatherb' ? 'byte' : 'elem' }
      ];
    case 'tsort32':
      return [
        { k: 'scores', l: 'scores(4值)', t: 'text', def: '3.2, 8.5, 1.4, 6.1', w: 132 },
        { k: 'order', l: '顺序', t: 'select', opts: [['desc', '降序 (硬件默认)'], ['asc', '升序预览']], def: 'desc' }
      ];
    case 'tmrgsort':
      return [
        { k: 'way0', l: 'Way0', t: 'text', def: '9.2, 6.4, 2.1', w: 108 },
        { k: 'way1', l: 'Way1', t: 'text', def: '8.7, 5.0, 3.3', w: 108 },
        { k: 'topK', l: 'Top-K', t: 'number', min: 2, max: 6, step: 1, def: 6, w: 46 }
      ];
    case 'interleave':
    case 'deinterleave':
      return [
        { k: 'aPrefix', l: 'A通道', t: 'text', def: 'a', w: 40 },
        { k: 'bPrefix', l: 'B通道', t: 'text', def: 'b', w: 40 },
        { k: 'stride', l: '通道步长', t: 'select', opts: [['2', 'stride=2 (奇偶)'], ['4', 'stride=4 (四路)']], def: '2' }
      ];
    case 'tci':
      return [
        { k: 'start', l: 'start S', t: 'number', min: -64, max: 128, step: 1, def: 0, w: 54 },
        { k: 'step', l: 'step', t: 'number', min: -16, max: 16, step: 1, def: 1, w: 50 },
        { k: 'dtype', l: 'dtype', t: 'select', opts: ['i32', 'f32', 'i16'], def: 'i32' }
      ];
    case 'ttri':
      return [
        { k: 'tri', l: '模式', t: 'select', opts: [['tril', '下三角 (tril)'], ['triu', '上三角 (triu)']], def: 'tril' },
        { k: 'diag', l: 'diagonal', t: 'number', min: -3, max: 3, step: 1, def: 0, w: 48 },
        { k: 'maskVal', l: '掩码值', t: 'select', opts: ['-∞', '0', '-1e9'], def: '-∞' }
      ];
    case 'thistogram':
      return [
        { k: 'samples', l: '样本 bin[0..3]', t: 'text', def: '1, 3, 1, 2, 0, 1, 3, 2', w: 148 }
      ];
    case 'tprint':
      return [
        { k: 'blockId', l: 'Block ID', t: 'number', min: 0, max: 31, step: 1, def: 0, w: 48 },
        { k: 'dtype', l: 'dtype', t: 'select', opts: ['f32', 'f16', 'i32'], def: 'f32' },
        { k: 'vals', l: '数据(6值)', t: 'text', def: '0.5, 1.5, 2.5, 3.5, 4.5, 5.5', w: 146 }
      ];
    case 'tcvt':
      return [
        { k: 'srcT', l: 'src', t: 'select', opts: isA3 ? ['f32', 'f16', 'bf16', 'i32'] : ['f32', 'f16', 'bf16', 'f8E4M3FN', 'i32'], def: 'f32' },
        { k: 'dstT', l: 'dst', t: 'select', opts: isA3 ? ['bf16', 'f16', 'i8', 'f32'] : ['bf16', 'f16', 'f8E4M3FN', 'i8', 'f32'], def: 'bf16' },
        { k: 'rm', l: '舍入', t: 'select', opts: [['RN', 'RN (最近偶)'], ['RZ', 'RZ (向零)'], ['RA', 'RA (四舍五入)'], ['FLOOR', 'FLOOR']], def: 'RN' },
        { k: 'vals', l: '输入(4值)', t: 'text', def: '1.49, -2.73, 0.51, 3.88', w: 142 }
      ];
    case 'tquant':
      return [
        { k: 'scale', l: 'scale', t: 'number', min: 0.1, max: 128, step: 0.5, def: 12.8, w: 56 },
        { k: 'zp', l: 'zero_pt', t: 'number', min: -128, max: 128, step: 1, def: 0, w: 50 },
        { k: 'dstT', l: '目标', t: 'select', opts: isA3 ? [['i8', 'INT8 [-128,127]'], ['u8', 'UINT8 [0,255]']] : [['i8', 'INT8 [-128,127]'], ['u8', 'UINT8 [0,255]'], ['fp8', 'FP8 (A5)']], def: 'i8' },
        { k: 'vals', l: '输入(4值)', t: 'text', def: '1.49, -2.73, 0.51, 3.88', w: 136 }
      ];
    case 'tquant_mx':
      return [
        { k: 'fmt', l: 'MX格式', t: 'select', opts: [['mxfp8', 'MXFP8 (E4M3)'], ['mxfp4', 'MXFP4 (E2M1)']], def: 'mxfp8' },
        { k: 'vals', l: '4组峰值', t: 'text', def: '12.4, -8.1, 3.7, 0.9', w: 132 }
      ];
    case 'tmatmul':
    case 'tgemv':
      return [
        { k: 'M', l: 'M', t: 'select', opts: k === 'tgemv' ? ['1'] : ['32', '64', '128'], def: k === 'tgemv' ? '1' : '64' },
        { k: 'K', l: 'K', t: 'select', opts: ['32', '64', '128'], def: '64' },
        { k: 'N', l: 'N', t: 'select', opts: ['32', '64', '128'], def: '64' },
        { k: 'kSlice', l: 'K切片', t: 'select', opts: [['auto', '自动步进'], ['0', 'K-slice 1/3'], ['1', 'K-slice 2/3'], ['2', 'K-slice 3/3']], def: 'auto' }
      ];
    case 'sections':
      return [
        { k: 'ratio', l: '核配比', t: 'select', opts: ['1 AIC : 2 AIV', '1 AIC : 1 AIV'], def: '1 AIC : 2 AIV' },
        { k: 'focus', l: '执行域', t: 'select', opts: [['auto', '自动交替'], ['cube', '聚焦 AIC (Cube)'], ['vec', '聚焦 AIV (Vector)']], def: 'auto' }
      ];
    case 'simt_section':
      return [
        { k: 'threads', l: 'Warp规模', t: 'select', opts: ['8', '16', '32'], def: '32' },
        { k: 'tid', l: '高亮线程', t: 'select', opts: [['auto', '自动轮播'], ['0', 'T0'], ['1', 'T1'], ['2', 'T2'], ['3', 'T3'], ['4', 'T4'], ['5', 'T5'], ['6', 'T6'], ['7', 'T7']], def: 'auto' }
      ];
    case 'sync_flag':
      return [
        { k: 'srcP', l: '源流', t: 'select', opts: isA3 ? ['PIPE_MTE2', 'PIPE_MTE1', 'PIPE_V', 'PIPE_M', 'PIPE_MTE3'] : ['PIPE_MTE2', 'PIPE_MTE1', 'PIPE_V', 'PIPE_M', 'PIPE_MTE3', 'PIPE_S'], def: 'PIPE_MTE2' },
        { k: 'dstP', l: '目标流', t: 'select', opts: isA3 ? ['PIPE_V', 'PIPE_MTE3', 'PIPE_M', 'PIPE_MTE1', 'PIPE_MTE2'] : ['PIPE_V', 'PIPE_MTE3', 'PIPE_M', 'PIPE_MTE1', 'PIPE_MTE2', 'PIPE_S'], def: 'PIPE_V' },
        { k: 'ev', l: 'EventID', t: 'select', opts: ['E0', 'E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7'], def: 'E0' }
      ];
    case 'barrier':
      return [
        { k: 'pipe', l: '栅栏管道', t: 'select', opts: ['PIPE_V', 'PIPE_MTE2', 'PIPE_M', 'PIPE_ALL'], def: 'PIPE_V' }
      ];
    case 'bufid':
      return [
        { k: 'slot', l: '令牌ID', t: 'select', opts: [['auto', '自动轮转'], ['0', 'B0'], ['1', 'B1'], ['2', 'B2'], ['3', 'B3'], ['4', 'B4'], ['5', 'B5'], ['6', 'B6'], ['7', 'B7']], def: 'auto' },
        { k: 'depth', l: '池规模', t: 'select', opts: ['32 Slots (A5)', '8 Slots 预览'], def: '32 Slots (A5)' }
      ];
    case 'syncall':
      return [
        { k: 'cores', l: '参与核数', t: 'select', opts: ['4', '8', '16', '24'], def: '4' },
        { k: 'mode', l: '模式', t: 'select', opts: ['全核栅栏', '子组同步'], def: '全核栅栏' }
      ];
    case 'tpipe':
      return [
        { k: 'depth', l: '队列深度', t: 'select', opts: ['2', '4', '8'], def: '4' },
        { k: 'step', l: '阶段', t: 'select', opts: [['auto', '自动循环'], ['0', '1. TALLOC'], ['1', '2. TPUSH'], ['2', '3. TPOP'], ['3', '4. TFREE']], def: 'auto' }
      ];
    case 'comm_p2p':
    case 'comm_sig':
    case 'comm_async':
      return [
        { k: 'srcRank', l: 'Local Rank', t: 'number', min: 0, max: 7, step: 1, def: 0, w: 46 },
        { k: 'dstRank', l: 'Remote Rank', t: 'number', min: 0, max: 7, step: 1, def: 1, w: 46 },
        { k: 'payload', l: k === 'comm_sig' ? '信号增量' : '数据量(KB)', t: 'number', min: 1, max: 4096, step: k === 'comm_sig' ? 1 : 16, def: k === 'comm_sig' ? 1 : 64, w: 58 }
      ];
    case 'urma_gather':
      return [
        { k: 'segs', l: '分段数', t: 'select', opts: ['2', '3', '4'], def: '3' },
        { k: 'segKB', l: '每段(KB)', t: 'number', min: 4, max: 256, step: 4, def: 16, w: 54 }
      ];
    case 'comm_coll':
      return [
        { k: 'opMode', l: '集合类型', t: 'select', opts: ['Broadcast', 'AllReduce(Sum)', 'AllReduce(Max)'], def: id.includes('reduce') ? 'AllReduce(Sum)' : 'Broadcast' },
        { k: 'root', l: 'Root Rank', t: 'number', min: 0, max: 3, step: 1, def: 0, w: 46 }
      ];
    case 'vmi_load':
    case 'vmi_store':
      return [
        { k: 'elems', l: '逻辑长度', t: 'select', opts: [['64', '64×f32 (1 VReg)'], ['128', '128×f32 (2 VReg)'], ['256', '256×f32 (4 VReg)']], def: '128' },
        { k: 'dtype', l: 'dtype', t: 'select', opts: ['f32', 'f16', 'bf16'], def: 'f32' }
      ];
    case 'vmi_compress':
      return [
        { k: 'mask', l: 'mask(8位)', t: 'text', def: '1,0,1,1,0,1,1,0', w: 126 }
      ];
    case 'vmi_layout':
      return [
        { k: 'srcLay', l: '源布局', t: 'select', opts: [['stride2', 'lane_stride = 2'], ['deintlv2', 'deinterleaved = 2']], def: 'stride2' },
        { k: 'hwOp', l: '物理指令', t: 'select', opts: ['vpack', 'vdintlv'], def: 'vpack' }
      ];
    case 'vmi_mask':
      return [
        { k: 'mask', l: 'mask(8位)', t: 'text', def: '1,1,0,1,0,0,1,1', w: 126 },
        { k: 'preg', l: '物理Mask', t: 'select', opts: [['auto', '自动轮转'], ['0', 'P0'], ['1', 'P1'], ['2', 'P2'], ['3', 'P3'], ['4', 'P4'], ['5', 'P5'], ['6', 'P6']], def: 'auto' }
      ];
    case 'vmi_bitcast':
      return [
        { k: 'fval', l: 'f32 数值', t: 'number', min: -1e6, max: 1e6, step: 0.25, def: 1.0, w: 76 }
      ];
    case 'vmi_extf':
    case 'vmi_truncf':
      return [
        { k: 'pair', l: '类型转换', t: 'select', opts: k === 'vmi_extf' ? ['f16 → f32', 'bf16 → f32'] : ['f32 → bf16', 'f32 → f16'], def: k === 'vmi_extf' ? 'f16 → f32' : 'f32 → bf16' },
        ...(k === 'vmi_truncf' ? [{ k: 'rm', l: '舍入', t: 'select', opts: ['RN', 'RZ', 'RA', 'SAT'], def: 'RN' }] : [])
      ];
    case 'vmi_group_reduce':
    case 'vmi_group_bcast':
      return [
        { k: 'agg', l: '组运算', t: 'select', opts: k === 'vmi_group_bcast' ? ['vcgbcast'] : [['sum', 'sum (vcgadd)'], ['max', 'max (vcgmax)'], ['min', 'min (vcgmin)']], def: k === 'vmi_group_bcast' ? 'vcgbcast' : 'sum' },
        { k: 'base', l: '数据初值', t: 'number', min: -20, max: 50, step: 1, def: 1, w: 54 }
      ];
    case 'vpto_vecscope':
      return [
        { k: 'mode', l: '作用域', t: 'select', opts: ['pto.vecscope', 'pto.strict_vecscope'], def: id.includes('strict') ? 'pto.strict_vecscope' : 'pto.vecscope' },
        { k: 'membar', l: 'VecScopeMemBar', t: 'select', opts: [['on', '自动插入 (ON)'], ['off', '关闭(演示风险)']], def: 'on' }
      ];
    case 'vpto_bridge':
      return [
        { k: 'pipe', l: 'pipe', t: 'select', opts: ['ON', 'OFF'], def: 'ON' },
        { k: 'print', l: 'print', t: 'select', opts: ['ON', 'OFF'], def: 'ON' },
        { k: 'cube', l: 'cube', t: 'select', opts: ['OFF', 'ON'], def: 'OFF' }
      ];
    case 'vpto_vreg_ldst':
      return [
        { k: 'width', l: '指令宽', t: 'select', opts: [['1', 'Single (256B)'], ['2', 'Pair x2 (512B)']], def: id.includes('x2') ? '2' : '1' },
        { k: 'baseHex', l: 'UB基址', t: 'text', def: '0x0000', w: 66 },
        { k: 'vreg', l: '目标VReg', t: 'select', opts: ['V0', 'V4', 'V8', 'V16', 'V28'], def: 'V0' }
      ];
    case 'fixpipe':
      return [
        { k: 'cvt', l: '精度转换', t: 'select', opts: ['f32→f16', 'f32→bf16', 'f32→int8', 'f32 (直通)'], def: 'f32→f16' },
        { k: 'relu', l: 'Pre-ReLU', t: 'select', opts: ['ON', 'OFF'], def: 'ON' },
        { k: 'nz2nd', l: 'NZ→ND', t: 'select', opts: ['ON', 'OFF'], def: 'ON' }
      ];
    case 'ub_vec':
      return [
        { k: 'repeat', l: 'repeat(1-4)', t: 'number', min: 1, max: 4, step: 1, def: 4, w: 46 },
        { k: 'mask', l: 'mask', t: 'select', opts: ['64 (f32)', '128 (f16)', '32'], def: '64 (f32)' },
        { k: 'baseHex', l: 'UB起始', t: 'text', def: '0x0000', w: 66 }
      ];
    case 'simt_shuffle':
      return [
        { k: 'mask', l: 'XOR mask', t: 'select', opts: [['auto', '自动交替 (1→2)'], ['1', 'mask = 1 (相邻)'], ['2', 'mask = 2 (跨2)'], ['3', 'mask = 3 (反转)']], def: 'auto' },
        { k: 'vals', l: 'Lane 0..3', t: 'text', def: '1, 2, 3, 4', w: 96 }
      ];
    default:
      return [
        { k: 'src0', l: 'src0(6值)', t: 'text', def: '2, 4, 6, 1, 3, 5', w: 120 },
        { k: 'src1', l: 'src1(6值)', t: 'text', def: '1, 2, 2, 3, 1, 2', w: 120 }
      ];
  }
}

function getAvVizP(op) {
  const id = avStateKey(op);
  const defs = getAvVizParamDefs(op);
  if (!avVizState[id]) avVizState[id] = {};
  const st = avVizState[id];
  const out = {};
  for (const d of defs) {
    out[d.k] = (st[d.k] !== undefined) ? st[d.k] : d.def;
  }
  return out;
}

function setAvVizP(op, key, val) {
  const id = avStateKey(op);
  if (!avVizState[id]) avVizState[id] = {};
  avVizState[id][key] = val;
}

function resetAvVizP(op) {
  const id = avStateKey(op);
  delete avVizState[id];
}

function renderAvVizParamBar(op) {
  const defs = getAvVizParamDefs(op);
  if (!defs || !defs.length) return '';
  const p = getAvVizP(op);
  const esc = typeof escHtml === 'function'
    ? escHtml
    : s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const controls = defs.map(d => {
    const val = p[d.k];
    const rb = d.rebuild ? ' data-av-rebuild="1"' : '';
    if (d.t === 'select') {
      const optsHtml = d.opts.map(o => {
        const ov = Array.isArray(o) ? o[0] : o;
        const ol = Array.isArray(o) ? o[1] : o;
        return `<option value="${esc(ov)}"${String(val) === String(ov) ? ' selected' : ''}>${esc(ol)}</option>`;
      }).join('');
      return `<label class="op-p-grp"><span class="op-p-lbl">${esc(d.l)}</span><select class="op-p-sel" data-av-param="${esc(d.k)}"${rb}>${optsHtml}</select></label>`;
    }
    if (d.t === 'number') {
      return `<label class="op-p-grp"><span class="op-p-lbl">${esc(d.l)}</span><input type="number" class="op-p-in" style="width:${d.w || 58}px" data-av-param="${esc(d.k)}" value="${esc(val)}" min="${d.min}" max="${d.max}" step="${d.step || 1}"${rb} /></label>`;
    }
    return `<label class="op-p-grp"><span class="op-p-lbl">${esc(d.l)}</span><input type="text" class="op-p-in" style="width:${d.w || 100}px" data-av-param="${esc(d.k)}" value="${esc(val)}" spellcheck="false"${rb} /></label>`;
  }).join('');

  return `${controls}<button type="button" class="btn btn-sm op-p-reset" data-av-reset="1">重置参数</button>`;
}

// =========================================================================
// COMMON DRAWING HELPERS
// =========================================================================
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

// =========================================================================
// 1. Views, Partition, Alloc, Multi-Tile, Subview, Ptr
// =========================================================================
function vizAvView(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const M = Math.max(1, Math.round(Number(prm.M) || 32));
  const N = Math.max(1, Math.round(Number(prm.N) || 64));
  const st0 = Math.max(1, Math.round(Number(prm.stride0) || N));
  const dt = prm.dtype || 'f32';
  const elemB = dt === 'f32' ? 4 : (dt === 'i8' ? 1 : 2);
  const rowB = st0 * elemB;

  const p = (t % 3.6) / 3.6;
  const active = p > 0.35;
  avHeader(ctx, 'pto.make_tensor_view', `逻辑张量视图（${M}×${N} ${dt} · 零拷贝元数据）`, th.blueText);

  drawMemBox(ctx, 26, 36, 176, 152, 'GM Raw Ptr', `!pto.ptr<${dt}>`, th.amber, th.panel);
  for (let i = 0; i < 6; i++) {
    rrect(ctx, 42, 76 + i * 17, 144, 13, 3, i < 4 && active ? th.amberFill : th.panel2, i < 4 && active ? th.amber : th.slotBorder, 1);
    txt(ctx, `addr + ${i * rowB}B`, 114, 82.5 + i * 17, th.ink2, 9.5, 'center', '600', true);
  }

  rrect(ctx, 228, 56, 168, 112, 10, th.blueFill, th.blue, 1.5);
  txt(ctx, 'shape & strides', 312, 78, th.blueText, 11.5, 'center', '700', true);
  txt(ctx, `shape = [${M}, ${N}]`, 312, 104, th.ink, 10.5, 'center', '600', true);
  txt(ctx, `stride = [${st0}, 1]`, 312, 124, th.ink, 10.5, 'center', '600', true);
  txt(ctx, `rowBytes = ${rowB}B`, 312, 146, th.muted, 9.5, 'center', '600', true);

  drawArrow(ctx, 206, 112, 224, 112, th.blue, 1.8);
  drawArrow(ctx, 400, 112, 434, 112, th.blue, 1.8);
  if (p < 0.7) drawPacket(ctx, { x: 204, y: 112 }, { x: 312, y: 78 }, { x: 438, y: 112 }, p / 0.7, th.blue, 'View Desc');

  drawMemBox(ctx, 440, 36, 294, 152, `!pto.tensor_view<${M}x${N}x${dt}>`, `总字节 ≈ ${(M * N * elemB / 1024).toFixed(1)} KiB`, th.blue, th.panel);
  const hiRow = Math.floor((t * 1.4) % 4);
  drawMatrix(ctx, 472, 78, 52, 22, 6, 4, 4, (r, c) => `(${r},${c})`, {
    cellStyle: (r, c) => ({
      fill: r === hiRow ? th.blueFill : th.panel2,
      stroke: r === hiRow ? th.blue : th.slotBorder,
      text: r === hiRow ? th.blueText : th.ink2,
      size: 9.5
    })
  });
  drawStageNote(ctx, `不触发任何 DMA 搬运：offset(r,c) = r×${st0} + c，行字节跨度 ${rowB}B（${rowB % 32 === 0 ? '满足 32B 对齐 ✓' : '非 32B 整除'}）`, th.blueText);
}

function vizAvPartition(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const p = (t % 4.0) / 4.0;
  const tileIdx = prm.mode === 'auto' ? (Math.floor(p * 4) % 4) : (parseInt(prm.mode, 10) || 0);
  const tr = Math.floor(tileIdx / 2), tc = tileIdx % 2;
  const [pM, pN] = String(prm.parent || '128×128').split('×').map(Number);
  const [tM, tN] = String(prm.tile || '32×32').split('×').map(Number);
  const offR = tr * Math.round(pM / 2), offC = tc * Math.round(pN / 2);

  avHeader(ctx, 'pto.partition_tensor_view', `切出 [${tM}×${tN}] 分块窗口 @ offsets=[${offR}, ${offC}]`, th.blueText);

  drawMemBox(ctx, 28, 36, 300, 154, `Parent tensor_view (${pM}×${pN})`, `offsets=[${offR},${offC}], sizes=[${tM},${tN}]`, th.panelBorder, th.panel);
  drawMatrix(ctx, 58, 76, 56, 22, 6, 4, 4, (r, c) => `B${r}${c}`, {
    cellStyle: (r, c) => {
      const hit = r >= tr * 2 && r < tr * 2 + 2 && c >= tc * 2 && c < tc * 2 + 2;
      return { fill: hit ? th.blueFill : th.panel2, stroke: hit ? th.blue : th.slotBorder, text: hit ? th.blueText : th.muted, lw: hit ? 1.8 : 1, size: 10 };
    }
  });

  drawArrow(ctx, 336, 114, 424, 114, th.blue, 2);
  txt(ctx, `slice [${offR}, ${offC}]`, 380, 96, th.blueText, 10, 'center', '700', true);
  drawPacket(ctx, { x: 336, y: 114 }, { x: 380, y: 76 }, { x: 424, y: 114 }, (p * 4) % 1, th.blue);

  drawMemBox(ctx, 434, 36, 298, 154, `!pto.partition_tensor_view<${tM}x${tN}>`, '供单核 / 单步循环读取的 Tile 窗口', th.green, th.panel);
  drawMatrix(ctx, 496, 80, 82, 42, 8, 2, 2, (r, c) => `B${tr * 2 + r}${tc * 2 + c}`, {
    cellStyle: () => ({ fill: th.greenFill, stroke: th.green, text: th.greenText, size: 11 })
  });
  drawStageNote(ctx, `零拷贝窗口切分：从 ${pM}×${pN} 父视图滑动切出偏移 [${offR},${offC}]、尺寸 ${tM}×${tN} 的子窗口`, th.greenText);
}

function vizAvAllocTile(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const isAssign = op.id === 'tassign';
  const p = (t % 4.0) / 4.0;
  const locIdx = prm.loc === 'vec' ? 0 : (prm.loc === 'mat' ? 1 : (prm.loc === 'acc' ? 2 : Math.floor(p * 3)));
  const rows = parseInt(prm.rows, 10) || 32;
  const cols = parseInt(prm.cols, 10) || 64;
  const bytes = rows * cols * 2; // f16 baseline
  const base = parseHexAddr(prm.baseHex, 0x0000);
  const hex = n => '0x' + n.toString(16).toUpperCase().padStart(4, '0');

  const isA3 = avIsA3(op);
  avHeader(ctx, `${avArchLabel(op)}pto.${op.id}`, `${isAssign ? '显式片上地址绑定' : '静态片上缓冲区声明'} · ${isA3 ? 'UB 192KB / L0C 128KB' : 'UB 256KB / L0C 256KB + ScaleL/R'}`, th.blueText);

  const locs = isA3
    ? [
      { name: 'UB (192KB · vec)', addr: hex(base), sz: `${(bytes / 1024).toFixed(1)} KiB`, c: th.blue, f: th.blueFill },
      { name: 'L1 (512KB · mat)', addr: hex(base + 0x4000), sz: `${(bytes * 2 / 1024).toFixed(1)} KiB`, c: th.violet, f: th.violetFill },
      { name: 'L0C 128KB / BT 1KB', addr: hex(base), sz: `${(bytes * 2 / 1024).toFixed(1)} KiB`, c: th.amber, f: th.amberFill }
    ]
    : [
      { name: 'UB (256KB · vec)', addr: hex(base), sz: `${(bytes / 1024).toFixed(1)} KiB`, c: th.blue, f: th.blueFill },
      { name: 'L1 (512KB · mat)', addr: hex(base + 0x4000), sz: `${(bytes * 2 / 1024).toFixed(1)} KiB`, c: th.violet, f: th.violetFill },
      { name: 'L0C 256KB / Scale 4KB', addr: hex(base), sz: `${(bytes * 2 / 1024).toFixed(1)} KiB`, c: th.amber, f: th.amberFill }
    ];
  locs.forEach((L, i) => {
    const hi = i === locIdx;
    rrect(ctx, 28, 42 + i * 50, 210, 42, 8, hi ? L.f : th.panel, hi ? L.c : th.panelBorder, hi ? 1.8 : 1.2);
    txt(ctx, L.name, 42, 57 + i * 50, hi ? L.c : th.ink, 11, 'left', '700', true);
    txt(ctx, `size=${L.sz}  off=${L.addr}`, 42, 73 + i * 50, th.muted, 9.5, 'left', '600', true);
  });

  drawArrow(ctx, 246, 114, 304, 114, th.blue, 2);
  txt(ctx, isAssign ? 'TASSIGN' : 'PlanMemory', 275, 98, th.blueText, 9.5, 'center', '700', true);

  drawMemBox(ctx, 314, 36, 418, 154, '片上 SRAM 地址空间（静态偏移复用）', `基址 ${hex(base)} · 单块 ${bytes}B (${bytes % 32 === 0 ? '32B 对齐 ✓' : '需补齐'})`, th.blue, th.panel);
  const segs = [
    { x: 334, w: 112, label: `t0 @ ${hex(base)}`, c: th.blue, f: th.blueFill },
    { x: 452, w: 112, label: `t1 @ ${hex(base + bytes)}`, c: th.green, f: th.greenFill },
    { x: 570, w: 142, label: `td @ ${hex(base + bytes * 2)}`, c: th.violet, f: th.violetFill }
  ];
  segs.forEach((s, i) => {
    const active = p > i * 0.25;
    rrect(ctx, s.x, 82, s.w, 54, 7, active ? s.f : th.slotFill, active ? s.c : th.slotBorder, active ? 1.6 : 1);
    txt(ctx, s.label, s.x + s.w / 2, 102, active ? s.c : th.muted, 9.6, 'center', '700', true);
    txt(ctx, i === 2 ? 'Liveness 错峰' : `${(bytes / 1024).toFixed(1)} KiB`, s.x + s.w / 2, 121, th.muted, 9.5, 'center', '600');
  });
  txt(ctx, `${hex(base)}                             ${locs[locIdx].name} Space                             ${hex(base + bytes * 3)}`, 523, 158, th.muted, 9.2, 'center', '600', true);
  drawStageNote(ctx, isAssign ? `tassign 将基址 ${hex(base)} 显式绑定到 tile_buf（EmitC 输出 TASSIGN(tile, ${hex(base)})）` : `PlanMemory 按生命周期为 ${rows}×${cols} (${bytes}B) 片上 Tile 静态规划连续复用地址`, th.blueText);
}

function vizAvMultiTile(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const depth = Math.max(2, Math.min(4, parseInt(prm.depth, 10) || 2));
  const p = (t % 3.6) / 3.6;
  const activeSlot = Math.floor(p * depth) % depth;
  const isA3 = avIsA3(op);
  avHeader(ctx, `${avArchLabel(op)}pto.alloc_multi_tile`, `${prm.loc} · depth=${depth} · ${isA3 ? 'EventID (须 Prime/Drain)' : '32-Slot BufID 无锁轮转'}`, th.violetText);

  drawMemBox(ctx, 28, 38, 224, 150, `Multi-Tile (${prm.loc}, depth=${depth})`, `共 ${depth} 个物理槽位交替复用`, th.violet, th.panel);
  const rowH = depth <= 2 ? 38 : (depth === 3 ? 28 : 22);
  const gap = depth <= 2 ? 10 : 6;
  for (let i = 0; i < depth; i++) {
    const isLoad = i === activeSlot;
    const isComp = i === (activeSlot + depth - 1) % depth;
    const y = 76 + i * (rowH + gap);
    const col = isLoad ? th.blue : (isComp ? th.green : th.slotBorder);
    const fill = isLoad ? th.blueFill : (isComp ? th.greenFill : th.panel2);
    const st = isLoad ? 'MTE2 Loading' : (isComp ? 'Computing' : 'Queued/Free');
    rrect(ctx, 46, y, 188, rowH, 7, fill, col, isLoad || isComp ? 1.6 : 1);
    txt(ctx, `Slot ${i}: ${st}`, 140, y + rowH / 2, isLoad ? th.blueText : (isComp ? th.greenText : th.muted), depth > 3 ? 9.5 : 10.2, 'center', '700', true);
  }

  drawMemBox(ctx, 286, 38, 446, 150, `depth=${depth} 流水线重叠时间轴`, 'MTE2 搬入下块 与 Vector/Cube 计算当前块并行', th.panelBorder, th.panel);
  const cols = ['Iter k', 'Iter k+1', 'Iter k+2', 'Iter k+3'];
  cols.forEach((c, i) => {
    const x = 358 + i * 90;
    const sLoad = i % depth;
    const sComp = (i + depth - 1) % depth;
    const hi = sLoad === activeSlot;
    txt(ctx, c, x + 40, 82, th.muted, 9.5, 'center', '600', true);
    rrect(ctx, x, 96, 82, 28, 6, hi ? th.blueFill : th.panel2, hi ? th.blue : th.violet, hi ? 1.8 : 1.1);
    txt(ctx, `Load S${sLoad}`, x + 41, 110, hi ? th.blueText : th.violetText, 10, 'center', '700', true);
    rrect(ctx, x, 132, 82, 28, 6, hi ? th.greenFill : th.panel2, hi ? th.green : th.amber, hi ? 1.8 : 1.1);
    txt(ctx, `Comp S${sComp}`, x + 41, 146, hi ? th.greenText : th.amberText, 10, 'center', '700', true);
  });
  txt(ctx, 'MTE2', 322, 110, th.blueText, 10.5, 'center', '700', true);
  txt(ctx, 'PIPE_V', 322, 146, th.greenText, 10.5, 'center', '700', true);
  drawStageNote(ctx, `depth=${depth} 在 ${prm.loc} 分配 ${depth} 个交替槽位：容量占 ${depth}×，彻底消除单缓冲的 WAR 串行等待`, th.violetText);
}

function vizAvSubview(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const subH = parseInt(prm.subH, 10) || 2;
  const maxR = 4 - subH;
  const offR = prm.offR === 'auto' ? (Math.floor((t % 3.2) / 1.6) * Math.min(2, maxR)) : Math.min(maxR, parseInt(prm.offR, 10) || 0);
  const offC = Math.min(2, parseInt(prm.offC, 10) || 0);
  const subW = 4 - offC;
  avHeader(ctx, 'pto.subview', `片上 Tile 零拷贝子切片 · offset=[${offR * 8}, ${offC * 8}], size=[${subH * 8}, ${subW * 8}]`, th.tealText);

  drawMemBox(ctx, 36, 38, 290, 150, 'Parent Tile (UB 32×32)', '共享同一段片上内存，无数据搬运', th.panelBorder, th.panel);
  drawMatrix(ctx, 74, 78, 48, 22, 6, 4, 4, (r, c) => `r${r}c${c}`, {
    cellStyle: (r, c) => {
      const hit = r >= offR && r < offR + subH && c >= offC;
      return { fill: hit ? th.tealFill : th.panel2, stroke: hit ? th.teal : th.slotBorder, text: hit ? th.tealText : th.muted, lw: hit ? 1.7 : 1, size: 9.5 };
    }
  });
  drawArrow(ctx, 336, 114, 424, 114, th.teal, 2, true);
  txt(ctx, `off=[${offR * 8},${offC * 8}]`, 380, 96, th.tealText, 10, 'center', '700', true);

  drawMemBox(ctx, 434, 38, 292, 150, `Subview Tile (${subH * 8}×${subW * 8})`, 'Alias 父 Tile 地址，写入直接反映到父 Tile', th.teal, th.panel);
  drawMatrix(ctx, 434 + Math.max(18, (292 - subW * 54) / 2), subH === 1 ? 106 : 90, 48, 28, 6, subH, subW, (r, c) => `r${offR + r}c${offC + c}`, {
    cellStyle: () => ({ fill: th.tealFill, stroke: th.teal, text: th.tealText, size: 10 })
  });
  drawStageNote(ctx, `subview 仅调整基址偏移 [${offR * 8}, ${offC * 8}] 与逻辑 shape，不分配新 UB；PlanMemory 与 InsertSync 自动追踪别名依赖`, th.tealText);
}

function vizAvPtrOps(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const base = parseHexAddr(prm.baseHex, 0x1000);
  const elemB = parseInt(prm.elemB, 10) || 4;
  const stepElems = Math.max(1, Math.round(Number(prm.stepElems) || 64));
  const stepB = stepElems * elemB;
  const hex = n => '0x' + n.toString(16).toUpperCase().padStart(4, '0');
  const p = (t % 3.2) / 3.2;
  avHeader(ctx, `pto.${op.id}`, `指针运算 · base=${hex(base)}, step=${stepElems}×${elemB}B=${stepB}B`, th.amberText);

  rrect(ctx, 38, 64, 180, 96, 10, th.panel, th.amber, 1.5);
  txt(ctx, op.id === 'vpto.tile_buf_addr' ? '!pto.tile_buf<vec>' : `!pto.ptr<${elemB}B>`, 128, 92, th.amberText, 11, 'center', '700', true);
  txt(ctx, `base = ${hex(base)}`, 128, 120, th.ink, 11, 'center', '600', true);
  txt(ctx, op.id === 'addptr' ? `+ i × ${stepB}B` : (op.id === 'castptr' ? 'bitcast elem type' : 'extract UB byte ptr'), 128, 144, th.muted, 9.5, 'center', '600', true);

  drawArrow(ctx, 224, 112, 316, 112, th.amber, 2);
  drawPacket(ctx, { x: 224, y: 112 }, { x: 270, y: 80 }, { x: 316, y: 112 }, p, th.amber, `+${stepB}B`);

  rrect(ctx, 324, 52, 404, 120, 10, th.panel, th.blue, 1.5);
  txt(ctx, op.id === 'castptr' ? '转换后指针 !pto.ptr<U> (同一物理字节地址)' : `步进地址序列（每步 +${stepB}B · 标量 PIPE_S 完成）`, 526, 74, th.blueText, 11, 'center', '700');
  const hi = Math.floor(p * 5) % 5;
  for (let i = 0; i < 5; i++) {
    const x = 342 + i * 74;
    const addr = base + i * stepB;
    rrect(ctx, x, 96, 66, 46, 7, i === hi ? th.blueFill : th.panel2, i === hi ? th.blue : th.slotBorder, i === hi ? 1.8 : 1);
    txt(ctx, hex(addr), x + 33, 113, i === hi ? th.blueText : th.ink2, 9.6, 'center', '700', true);
    txt(ctx, i === hi ? 'active' : `+${i * stepB}`, x + 33, 131, th.muted, 9.2, 'center', '600', true);
  }
  drawStageNote(ctx, `标量地址计算零数据搬运：第 i 步地址 = ${hex(base)} + i × ${stepB}B（${stepB % 32 === 0 ? '32B 对齐 ✓' : '注意非 32B 对齐'}）`, th.amberText);
}

// =========================================================================
// 2. DMA & Data movement
// =========================================================================
function vizAvDma(ctx, t, dir, op) {
  const th = T();
  const prm = getAvVizP(op);
  const p = (t % 3.2) / 3.2;
  const isLoad = dir === 'load';
  const isL1 = prm.loc === 'mat';
  const validC = Math.max(1, Math.min(4, Math.round(Number(prm.validC) || 4)));
  const isA3 = avIsA3(op);
  const dstName = isL1 ? `L1 (512KB · ${prm.dtype})` : `UB (${isA3 ? '192KB' : '256KB'} · ${prm.dtype})`;
  const pipeName = isLoad ? 'PIPE_MTE2 (DMA 读入)' : 'PIPE_MTE3 (DMA 写出)';
  const col = isLoad ? th.blue : th.green;
  const fill = isLoad ? th.blueFill : th.greenFill;
  avHeader(ctx, `${avArchLabel(op)}pto.${op.id}`, `${pipeName} · ${prm.pad} · ${isA3 ? '8-EventID' : '32-BufID'} · validC=${validC}/4`, col);

  const leftTitle = isLoad ? `Global Memory (${prm.dtype})` : dstName;
  const rightTitle = isLoad ? dstName : `Global Memory (${prm.dtype})`;
  const leftC = isLoad ? th.amber : th.blue;
  const rightC = isLoad ? th.blue : th.amber;

  drawMemBox(ctx, 30, 38, 224, 150, leftTitle, isLoad ? 'tensor_view / partition' : 'tile_buf (RowMajor)', leftC, th.panel);
  drawMatrix(ctx, 56, 78, 38, 22, 5, 4, 4, (r, c) => (c < validC ? `d${r * 4 + c}` : (prm.pad === 'PAD_ZERO' ? '0' : '·')), {
    cellStyle: (r, c) => {
      const valid = c < validC;
      const hi = r === Math.floor(p * 4);
      return { fill: !valid ? th.slotFill : (hi ? fill : th.panel2), stroke: !valid ? th.slotBorder : (hi ? col : th.slotBorder), text: valid ? th.ink2 : th.muted, size: 9.5 };
    }
  });

  rrect(ctx, 276, 84, 208, 60, 10, fill, col, 1.5);
  txt(ctx, pipeName, 380, 104, col, 11, 'center', '700', true);
  txt(ctx, `模式: ${prm.pad} · ${prm.dtype}`, 380, 126, th.muted, 9.5, 'center', '600', true);
  drawArrow(ctx, 256, 114, 274, 114, col, 2);
  drawArrow(ctx, 486, 114, 504, 114, col, 2);
  drawPacket(ctx, { x: 256, y: 114 }, { x: 380, y: 54 }, { x: 506, y: 114 }, p, col, isLoad ? '2D Burst' : prm.pad);

  drawMemBox(ctx, 508, 38, 224, 150, rightTitle, isLoad ? (prm.pad === 'ND→NZ' ? 'FRACTAL_NZ 分形排布' : '32B 对齐片上布局') : '写回外部显存 GM', rightC, th.panel);
  drawMatrix(ctx, 534, 78, 38, 22, 5, 4, 4, (r, c) => {
    if (r > Math.floor(p * 4)) return '·';
    if (c >= validC) return prm.pad === 'PAD_ZERO' ? '0' : (isLoad ? 'pad' : 'skip');
    return `d${r * 4 + c}`;
  }, {
    cellStyle: (r, c) => {
      const arrived = r <= Math.floor(p * 4);
      const valid = c < validC;
      return {
        fill: !arrived ? th.slotFill : (valid ? fill : (prm.pad === 'PAD_ZERO' ? th.tealFill : th.amberFill)),
        stroke: !arrived ? th.slotBorder : (valid ? col : th.amber),
        text: !arrived ? th.muted : (valid ? col : th.amberText),
        size: 9.2
      };
    }
  });
  drawStageNote(ctx, isLoad ? `MTE2 搬入 ${dstName}（有效列 ${validC}/4，模式 ${prm.pad}）；下游消费前须等待 MTE2→V/MTE1 同步` : `MTE3 写回 GM（有效列 ${validC}/4，模式 ${prm.pad}）；下轮复用 UB 前须保证 WAR 同步`, col);
}

function vizAvTmovAscend(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const p = (t % 4.5) / 4.5;
  const path = prm.path === 'auto' ? Math.floor(p * 3) : (parseInt(prm.path, 10) || 0);
  const isA3 = avIsA3(op);
  const paths = isA3
    ? [
      { from: `L1 (mat · ${prm.dtype})`, to: `L0A / L0B (${prm.dtype})`, pipe: 'PIPE_MTE1', note: 'A3 Cube 分形加载 (NZ→ZZ/ZN)；完成后须 EventID(MTE1→M)', c: th.violet, f: th.violetFill },
      { from: 'L0C (128KB · f32)', to: `L1 (512KB · ${prm.dtype})`, pipe: 'PIPE_FIX', note: 'A3 FixPipe 仅支持 L0C→L1/GM（无 L0C→UB 片上直通！）', c: th.amber, f: th.amberFill },
      { from: `UB (192KB · ${prm.dtype})`, to: `UB (192KB · ${prm.dtype})`, pipe: 'PIPE_V', note: 'A3 仅支持 UB→UB 片内拷贝（无 UB→L1 跨核回流）', c: th.blue, f: th.blueFill }
    ]
    : [
      { from: `L1 (mat · ${prm.dtype})`, to: `L0A/B/Scale (${prm.dtype})`, pipe: 'PIPE_MTE1', note: 'A5 除 L0A/L0B 外还支持将 E8M0 缩放块搬入 4KB ScaleL/ScaleR', c: th.violet, f: th.violetFill },
      { from: 'L0C (256KB · f32)', to: `AIV UB (256KB · ${prm.dtype})`, pipe: 'PIPE_FIX (L2L)', note: 'A5 新增 FixPipe L0C→UB 片上直通（Dual SplitM/N，0 GM 往返！）', c: th.green, f: th.greenFill },
      { from: `AIV UB (256KB · ${prm.dtype})`, to: `AIC L1 (512KB · NZ)`, pipe: 'PIPE_MTE3 (L2L)', note: 'A5 新增 UB→L1 片上回流（随路 ND→NZ，支撑零 GM FlashAttention）', c: th.blue, f: th.blueFill }
    ];
  const cur = paths[path % 3];
  avHeader(ctx, `${avArchLabel(op)}pto.${op.id}`, `片上层级搬运 · ${cur.pipe}`, cur.c);

  drawMemBox(ctx, 36, 46, 200, 134, cur.from, 'Source On-Chip Buffer', cur.c, th.panel);
  drawMatrix(ctx, 64, 90, 34, 24, 5, 3, 4, (r, c) => `a${r}${c}`, {
    cellStyle: () => ({ fill: cur.f, stroke: cur.c, text: cur.c, size: 9.5 })
  });

  rrect(ctx, 274, 82, 212, 64, 10, cur.f, cur.c, 1.6);
  txt(ctx, cur.pipe, 380, 104, cur.c, 12, 'center', '700', true);
  txt(ctx, '根据源/目 loc 自动选硬件通路', 380, 126, th.muted, 9.5, 'center', '600');
  drawArrow(ctx, 242, 114, 270, 114, cur.c, 2);
  drawArrow(ctx, 490, 114, 518, 114, cur.c, 2);
  drawPacket(ctx, { x: 242, y: 114 }, { x: 380, y: 54 }, { x: 520, y: 114 }, (p * 3) % 1, cur.c, 'TMOV');

  drawMemBox(ctx, 524, 46, 200, 134, cur.to, 'Destination On-Chip Buffer', cur.c, th.panel);
  drawMatrix(ctx, 552, 90, 34, 24, 5, 3, 4, (r, c) => `a${r}${c}`, {
    cellStyle: () => ({ fill: cur.f, stroke: cur.c, text: cur.c, size: 9.5 })
  });
  drawStageNote(ctx, cur.note, cur.c);
}

function vizAvExtractInsert(ctx, t, isInsert, op) {
  const th = T();
  const prm = getAvVizP(op);
  const p = (t % 3.2) / 3.2;
  const [sh, sw] = String(prm.subSz || '2x2').split('x').map(Number);
  const wr = Math.max(0, Math.min(4 - sh, Math.round(Number(prm.winR) || 0)));
  const wc = Math.max(0, Math.min(4 - sw, Math.round(Number(prm.winC) || 0)));
  const col = isInsert ? th.green : th.blue;
  const fill = isInsert ? th.greenFill : th.blueFill;
  avHeader(ctx, isInsert ? 'pto.tinsert' : 'pto.textract', `窗口 [${wr * 16}, ${wc * 16}] · 子块 ${sh * 16}×${sw * 16}`, col);

  const srcX = isInsert ? 452 : 34;
  const dstX = isInsert ? 34 : 452;

  drawMemBox(ctx, srcX, 38, 274, 150, 'Large Tile (64×64)', `Window at [row=${wr * 16}, col=${wc * 16}]`, th.panelBorder, th.panel);
  drawMatrix(ctx, srcX + 38, 78, 46, 22, 5, 4, 4, (r, c) => `T${r}${c}`, {
    cellStyle: (r, c) => {
      const hit = r >= wr && r < wr + sh && c >= wc && c < wc + sw;
      return { fill: hit ? fill : th.panel2, stroke: hit ? col : th.slotBorder, text: hit ? col : th.muted, lw: hit ? 1.8 : 1, size: 9.5 };
    }
  });

  drawMemBox(ctx, dstX, 52, 274, 122, `Sub-Tile (${sh * 16}×${sw * 16})`, isInsert ? '待插入的子块数据' : '提取出的独立 Tile', col, th.panel);
  const cw = sw === 1 ? 86 : 64, ch = sh === 1 ? 42 : 30;
  drawMatrix(ctx, dstX + (274 - (sw * cw + (sw - 1) * 8)) / 2, sh === 1 ? 102 : 92, cw, ch, 8, sh, sw, (r, c) => `T${r + wr}${c + wc}`, {
    cellStyle: () => ({ fill, stroke: col, text: col, size: 10.5 })
  });

  drawArrow(ctx, 314, 114, 444, 114, col, 2);
  drawPacket(ctx, { x: 314, y: 114 }, { x: 380, y: 74 }, { x: 444, y: 114 }, p, col, isInsert ? 'TINSERT' : 'TEXTRACT');
  drawStageNote(ctx, isInsert ? `tinsert 将 ${sh * 16}×${sw * 16} 子块真实拷贝写回大 Tile 偏移 [${wr * 16}, ${wc * 16}]` : `textract 从大 Tile 偏移 [${wr * 16}, ${wc * 16}] 复制出独立 ${sh * 16}×${sw * 16} 子块`, col);
}

function vizAvFillPad(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const vR = Math.max(1, Math.min(4, Math.round(Number(prm.validR) || 3)));
  const vC = Math.max(1, Math.min(4, Math.round(Number(prm.validC) || 3)));
  const padStr = prm.padMode === 'custom' ? fmtNum(Number(prm.customPad)) : (prm.padMode || '0.0');
  const p = (t % 3.2) / 3.2;
  const filled = p > 0.35;
  avHeader(ctx, `pto.${op.id}`, `Valid=${vR}×${vC} / Phys=4×4 · pad_val = ${padStr}`, th.tealText);

  drawMemBox(ctx, 36, 38, 290, 150, `Valid = ${vR}×${vC} / Physical = 4×4`, '尾块越界区域存在旧垃圾值', th.panelBorder, th.panel);
  drawMatrix(ctx, 68, 78, 52, 22, 6, 4, 4, (r, c) => (r < vR && c < vC ? `${r * vC + c + 1}` : '?'), {
    cellStyle: (r, c) => ({
      fill: r < vR && c < vC ? th.blueFill : th.roseFill,
      stroke: r < vR && c < vC ? th.blue : th.rose,
      text: r < vR && c < vC ? th.blueText : th.roseText,
      size: 10
    })
  });

  drawArrow(ctx, 336, 114, 424, 114, th.teal, 2);
  txt(ctx, op.id === 'set_validshape' ? `valid=${vR}×${vC}` : `pad=${padStr}`, 380, 96, th.tealText, 10, 'center', '700', true);
  if (p < 0.7) drawPacket(ctx, { x: 336, y: 114 }, { x: 380, y: 76 }, { x: 424, y: 114 }, p / 0.7, th.teal);

  drawMemBox(ctx, 434, 38, 290, 150, `填充安全值 (${padStr}) 后`, '避免无效尾区污染 Reduce / Matmul', th.teal, th.panel);
  drawMatrix(ctx, 466, 78, 52, 22, 6, 4, 4, (r, c) => (r < vR && c < vC ? `${r * vC + c + 1}` : (filled ? padStr : '?')), {
    cellStyle: (r, c) => ({
      fill: r < vR && c < vC ? th.blueFill : (filled ? th.tealFill : th.roseFill),
      stroke: r < vR && c < vC ? th.blue : (filled ? th.teal : th.rose),
      text: r < vR && c < vC ? th.blueText : (filled ? th.tealText : th.roseText),
      size: 10
    })
  });
  drawStageNote(ctx, `共 ${16 - vR * vC} 个无效尾槽被安全覆写为 ${padStr}（Sum 选 0.0，Max 选 -∞，Min 选 +∞）`, th.tealText);
}

function vizAvImg2Col(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const ksz = parseInt(prm.ksize, 10) || 2;
  const p = (t % 4.0) / 4.0;
  const numWin = ksz === 3 ? 1 : 4;
  const win = prm.win === 'auto' ? (Math.floor(p * numWin) % numWin) : Math.min(numWin - 1, parseInt(prm.win, 10) || 0);
  const wr = ksz === 3 ? 0 : Math.floor(win / 2), wc = ksz === 3 ? 0 : (win % 2);
  avHeader(ctx, 'pto.timg2col', `卷积滑窗展开 · Kernel=${ksz}×${ksz} · win #${win}`, th.violetText);

  drawMemBox(ctx, 32, 38, 254, 150, 'L1 输入特征图 (3×3)', `${ksz}×${ksz} 卷积核滑动窗口`, th.blue, th.panel);
  drawMatrix(ctx, 84, 78, 46, 28, 6, 3, 3, (r, c) => `x${r}${c}`, {
    cellStyle: (r, c) => {
      const hit = r >= wr && r < wr + ksz && c >= wc && c < wc + ksz;
      return { fill: hit ? th.violetFill : th.panel2, stroke: hit ? th.violet : th.slotBorder, text: hit ? th.violetText : th.muted, lw: hit ? 1.8 : 1, size: 10 };
    }
  });

  drawArrow(ctx, 294, 114, 374, 114, th.violet, 2);
  txt(ctx, `win #${win}`, 334, 96, th.violetText, 10, 'center', '700', true);
  drawPacket(ctx, { x: 294, y: 114 }, { x: 334, y: 76 }, { x: 374, y: 114 }, (p * numWin) % 1, th.violet);

  if (ksz === 3) {
    drawMemBox(ctx, 384, 38, 344, 150, 'L0A 展开行 (1 窗口 × 9 核元素)', '3×3 整图展平为 1×9 行向量送入 Cube', th.violet, th.panel);
    const flat = ['x00', 'x01', 'x02', 'x10', 'x11', 'x12', 'x20', 'x21', 'x22'];
    flat.forEach((v, i) => {
      const x = 398 + i * 35;
      rrect(ctx, x, 100, 31, 42, 5, th.violetFill, th.violet, 1.4);
      txt(ctx, v, x + 15.5, 121, th.violetText, 9.2, 'center', '700', true);
    });
  } else {
    drawMemBox(ctx, 384, 38, 344, 150, 'L0A 展开矩阵 (4 窗口 × 4 核元素)', '每行对应一个 2×2 滑窗，直接送入 tmatmul', th.violet, th.panel);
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
  }
  drawStageNote(ctx, `硬件 MTE1 边搬运边执行 ${ksz}×${ksz} Img2Col（load3d），将 2D 卷积直接转化为 Cube 矩阵乘法`, th.violetText);
}

function vizAvPrefetch(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const tileKB = Math.round(Number(prm.tileKB) || 64);
  const lead = Math.max(1, Math.round(Number(prm.lead) || 1));
  const p = (t % 3.2) / 3.2;
  avHeader(ctx, 'pto.tprefetch', `GM → L2 异步预取 · ${tileKB} KB · 提前 ${lead} 轮 (${prm.hint})`, th.blueText);

  drawMemBox(ctx, 30, 44, 184, 138, `HBM / GM (Iter k+${lead})`, `${tileKB} KB 目标分块`, th.amber, th.panel);
  drawMatrix(ctx, 52, 86, 42, 26, 6, 3, 3, (r, c) => `K${r}${c}`, {
    cellStyle: () => ({ fill: th.amberFill, stroke: th.amber, text: th.amberText, size: 10 })
  });

  drawArrow(ctx, 220, 114, 306, 114, th.blue, 2, true);
  drawPacket(ctx, { x: 220, y: 114 }, { x: 263, y: 74 }, { x: 306, y: 114 }, p, th.blue, `${tileKB}KB`);

  drawMemBox(ctx, 314, 44, 184, 138, 'Shared L2 Cache', `策略: ${prm.hint}`, th.blue, th.panel);
  drawMatrix(ctx, 336, 86, 42, 26, 6, 3, 3, (r, c) => (p > 0.45 ? `K${r}${c}` : '·'), {
    cellStyle: () => ({ fill: p > 0.45 ? th.blueFill : th.slotFill, stroke: p > 0.45 ? th.blue : th.slotBorder, text: th.blueText, size: 10 })
  });

  drawArrow(ctx, 504, 114, 548, 114, th.green, 2);
  drawMemBox(ctx, 554, 44, 176, 138, 'AI Core MTE2', `Iter k+${lead} 命中 L2`, th.green, th.panel);
  txt(ctx, `Lead +${lead}`, 642, 114, th.greenText, 14, 'center', '800', true);
  txt(ctx, '非阻塞预取提示', 642, 144, th.muted, 10, 'center', '600');
  drawStageNote(ctx, `提前 ${lead} 轮预取 ${tileKB} KB 分块至 L2（${prm.hint}），无需同步即可隐藏 MTE2 访问 HBM 延迟`, th.blueText);
}

function vizAvMgatherScatter(ctx, t, isScatter, op) {
  const th = T();
  const prm = getAvVizP(op);
  const p = (t % 3.6) / 3.6;
  const idx = parseIntClampedList(prm.indices, [5, 1, 7, 2], 4, 0, 7);
  const active = Math.floor(p * 4) % 4;
  const col = isScatter ? th.amber : th.blue;
  const fill = isScatter ? th.amberFill : th.blueFill;
  avHeader(ctx, isScatter ? 'pto.mscatter' : 'pto.mgather', `indices=[${idx.join(',')}] · ${prm.dtype}`, col);

  drawMemBox(ctx, 26, 36, 224, 154, `GM Sparse Table [0..7] (${prm.dtype})`, '离散偏移地址访问', th.amber, th.panel);
  drawMatrix(ctx, 42, 76, 44, 44, 6, 2, 4, (r, c) => `[${r * 4 + c}]`, {
    cellStyle: (r, c) => {
      const k = r * 4 + c;
      const hit = k === idx[active];
      const used = idx.includes(k);
      return { fill: hit ? fill : (used ? th.panel2 : th.slotFill), stroke: hit ? col : (used ? col : th.slotBorder), text: hit ? col : th.ink2, lw: hit ? 2 : 1, size: 10 };
    }
  });

  rrect(ctx, 290, 56, 178, 114, 10, th.violetFill, th.violet, 1.5);
  txt(ctx, 'Index Tile (i32/u32)', 379, 76, th.violetText, 11, 'center', '700', true);
  idx.forEach((v, i) => {
    const x = 304 + i * 39;
    rrect(ctx, x, 96, 34, 46, 6, i === active ? th.violet : th.panel, th.violet, 1.3);
    txt(ctx, String(v), x + 17, 119, i === active ? '#ffffff' : th.violetText, 11.5, 'center', '800', true);
  });

  drawMemBox(ctx, 508, 36, 224, 154, 'UB Dense Tile [0..3]', isScatter ? '源紧凑向量' : '收集结果紧凑向量', th.blue, th.panel);
  idx.forEach((v, i) => {
    const y = 78 + i * 26;
    const hit = i === active;
    rrect(ctx, 534, y, 172, 21, 5, hit ? fill : th.panel2, hit ? col : th.slotBorder, hit ? 1.8 : 1);
    txt(ctx, `lane[${i}] ${isScatter ? '→' : '←'} GM[${v}]`, 620, y + 10.5, hit ? col : th.ink2, 10, 'center', '700', true);
  });

  if (isScatter) {
    drawPacket(ctx, { x: 506, y: 114 }, { x: 380, y: 38 }, { x: 252, y: 114 }, (p * 4) % 1, col, `→[${idx[active]}]`);
  } else {
    drawPacket(ctx, { x: 252, y: 114 }, { x: 380, y: 38 }, { x: 506, y: 114 }, (p * 4) % 1, col, `[${idx[active]}]→`);
  }
  drawStageNote(ctx, isScatter ? `mscatter 按自定义索引 [${idx.join(', ')}] 将 UB 元素离散写回 GM` : `mgather 按自定义索引 [${idx.join(', ')}] 从 GM 稀疏收集至紧凑 UB 向量`, col);
}

// =========================================================================
// 3. Elementwise Binary / Scalar / Unary / Compare / Select
// =========================================================================
function vizAvElemBin(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const sym = (op.viz && op.viz.op) || '+';
  const id = (op && op.id) || '';
  const p = (t % 3.2) / 3.2;
  const hi = Math.floor(p * 6) % 6;
  const hr = Math.floor(hi / 3), hc = hi % 3;

  const flatA = parseNumList(prm.src0, [2, 4, 6, 1, 3, 5], 6);
  const flatB = parseNumList(prm.src1, [1, 2, 2, 3, 1, 2], 6);
  const A = [flatA.slice(0, 3), flatA.slice(3, 6)];
  const B = [flatB.slice(0, 3), flatB.slice(3, 6)];

  const calc = (a, b) => {
    if (sym === '+' || sym === 'vadd') return fmtNum(a + b);
    if (sym === '−' || sym === '-') return fmtNum(a - b);
    if (sym === '×' || sym === '*') return fmtNum(a * b);
    if (sym === '÷' || sym === '/') return b !== 0 ? fmtNum(a / b) : '∞';
    if (sym === 'max') return fmtNum(Math.max(a, b));
    if (sym === 'min') return fmtNum(Math.min(a, b));
    if (sym === '&') return String(Math.trunc(a) & Math.trunc(b));
    if (sym === '|') return String(Math.trunc(a) | Math.trunc(b));
    if (sym === '^' && id === 'tpow') return fmtNum(Math.pow(a, b));
    if (sym === '^') return String(Math.trunc(a) ^ Math.trunc(b));
    if (sym === '<<') return String(Math.trunc(a) << Math.max(0, Math.min(16, Math.trunc(b))));
    if (sym === '>>') return String(Math.trunc(a) >> Math.max(0, Math.min(16, Math.trunc(b))));
    if (sym === '%') return b !== 0 ? fmtNum(a % b) : 'NaN';
    if (sym === 'PReLU') return fmtNum(a >= 0 ? a : a * b);
    return fmtNum(a + b);
  };

  const isA3 = avIsA3(op);
  const archExec = op && op.activeArch
    ? (isA3 ? 'A3 UB-to-UB (192KB · pipe_barrier)' : 'A5 32×256B VReg 融合')
    : 'PIPE_V';
  avHeader(ctx, `${avArchLabel(op)}pto.${op.id}`, `二元运算 (${sym}) · ${prm.dtype} · ${archExec}`, th.blueText);

  drawMemBox(ctx, 26, 40, 194, 146, `src0 (${prm.dtype})`, '可直接在上方修改数值', th.blue, th.panel);
  drawMatrix(ctx, 44, 86, 48, 38, 6, 2, 3, (r, c) => fmtNum(A[r][c]), {
    cellStyle: (r, c) => ({ fill: r === hr && c === hc ? th.blueFill : th.panel2, stroke: r === hr && c === hc ? th.blue : th.slotBorder, text: r === hr && c === hc ? th.blueText : th.ink, size: 11.5 })
  });

  txt(ctx, sym === 'vadd' ? '+' : sym, 244, 114, th.violet, sym.length > 2 ? 12 : 17, 'center', '800', true);

  drawMemBox(ctx, 268, 40, 194, 146, `src1 (${prm.dtype})`, '同形同 dtype', th.violet, th.panel);
  drawMatrix(ctx, 286, 86, 48, 38, 6, 2, 3, (r, c) => fmtNum(B[r][c]), {
    cellStyle: (r, c) => ({ fill: r === hr && c === hc ? th.violetFill : th.panel2, stroke: r === hr && c === hc ? th.violet : th.slotBorder, text: r === hr && c === hc ? th.violetText : th.ink, size: 11.5 })
  });

  drawArrow(ctx, 468, 114, 524, 114, th.green, 2);
  txt(ctx, '=', 496, 96, th.green, 16, 'center', '800');

  drawMemBox(ctx, 532, 40, 202, 146, `dst (${prm.dtype})`, '实时计算结果', th.green, th.panel);
  drawMatrix(ctx, 550, 86, 50, 38, 6, 2, 3, (r, c) => calc(A[r][c], B[r][c]), {
    cellStyle: (r, c) => ({ fill: r === hr && c === hc ? th.greenFill : th.panel2, stroke: r === hr && c === hc ? th.green : th.slotBorder, text: r === hr && c === hc ? th.greenText : th.ink, size: 11 })
  });
  drawStageNote(ctx, `当前高亮 (${hr},${hc}): ${fmtNum(A[hr][hc])} ${sym} ${fmtNum(B[hr][hc])} = ${calc(A[hr][hc], B[hr][hc])}（256B 宽 SIMD 并行计算）`, th.greenText);
}

function vizAvElemScalar(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const sym = (op.viz && op.viz.op) || '+ s';
  const isFill = sym === 'fill s' || sym === 'dup';
  const isLrelu = sym === 'LReLU' || op.id === 'tlrelu';
  const p = (t % 3.0) / 3.0;
  const hi = Math.floor(p * 6) % 6;
  const hr = Math.floor(hi / 3), hc = hi % 3;
  const s = Number.isFinite(Number(prm.s)) ? Number(prm.s) : 2;
  const bias = Number.isFinite(Number(prm.bias)) ? Number(prm.bias) : 1;
  const flatA = parseNumList(prm.src0, isLrelu ? [-4, 2, -1, 3, 0, -2] : [2, 4, 6, 1, 3, 5], 6);
  const A = [flatA.slice(0, 3), flatA.slice(3, 6)];

  const evalS = v => {
    if (isFill) return fmtNum(s);
    if (isLrelu) return fmtNum(v >= 0 ? v : v * s);
    if (sym.includes('a·x')) return fmtNum(s * v + bias);
    if (sym.includes('×') || sym.includes('*')) return fmtNum(v * s);
    if (sym.includes('−') || sym.includes('-')) return fmtNum(v - s);
    if (sym.includes('÷') || sym.includes('/')) return s !== 0 ? fmtNum(v / s) : '∞';
    if (sym.includes('max')) return fmtNum(Math.max(v, s));
    if (sym.includes('min')) return fmtNum(Math.min(v, s));
    return fmtNum(v + s);
  };

  const isA3 = avIsA3(op);
  const archExec = op && op.activeArch ? (isA3 ? 'A3 UB-to-UB' : 'A5 32-VReg 融合') : 'PIPE_V';
  avHeader(ctx, `${avArchLabel(op)}pto.${op.id}`, `向量-标量 (${sym}) · s=${fmtNum(s)} · ${archExec}`, th.blueText);

  drawMemBox(ctx, 28, 40, 210, 146, isFill ? '无源 Tile (纯标量填充)' : 'src (UB Tile)', isFill ? '直接以标量广播填满目标 Tile' : '2D 向量缓冲区', th.blue, th.panel);
  if (isFill) {
    txt(ctx, `fill = ${fmtNum(s)}`, 133, 120, th.blueText, 15, 'center', '800', true);
  } else {
    drawMatrix(ctx, 48, 86, 52, 38, 6, 2, 3, (r, c) => fmtNum(A[r][c]), {
      cellStyle: (r, c) => ({ fill: r === hr && c === hc ? th.blueFill : th.panel2, stroke: r === hr && c === hc ? th.blue : th.slotBorder, text: th.ink, size: 11.5 })
    });
  }

  rrect(ctx, 276, 74, 152, 78, 10, th.amberFill, th.amber, 1.6);
  txt(ctx, 'Scalar Reg', 352, 96, th.amberText, 11, 'center', '700', true);
  txt(ctx, isLrelu ? `slope = ${fmtNum(s)}` : (sym.includes('a·x') ? `${fmtNum(s)}·x + ${fmtNum(bias)}` : `s = ${fmtNum(s)} (${sym})`), 352, 126, th.ink, 12, 'center', '800', true);

  drawArrow(ctx, 244, 114, 272, 114, th.blue, 1.8);
  drawArrow(ctx, 434, 114, 496, 114, th.green, 2);
  drawPacket(ctx, { x: 434, y: 114 }, { x: 465, y: 80 }, { x: 496, y: 114 }, (p * 3) % 1, th.amber);

  drawMemBox(ctx, 504, 40, 228, 146, 'dst (UB Tile)', '每个元素应用实时标量参数', th.green, th.panel);
  drawMatrix(ctx, 526, 86, 56, 38, 6, 2, 3, (r, c) => evalS(A[r][c]), {
    cellStyle: (r, c) => ({ fill: r === hr && c === hc ? th.greenFill : th.panel2, stroke: r === hr && c === hc ? th.green : th.slotBorder, text: r === hr && c === hc ? th.greenText : th.ink, size: 11 })
  });
  drawStageNote(ctx, isFill ? `标量 ${fmtNum(s)} 直接广播填充至全部通道，无需先写 UB 再拷贝` : `实时结果 (${hr},${hc}): x=${fmtNum(A[hr][hc])} → ${evalS(A[hr][hc])}（标量参数直接编码进指令寄存器）`, th.amberText);
}

function vizAvElemUnary(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const sym = (op.viz && op.viz.op) || 'f(x)';
  const p = (t % 3.0) / 3.0;
  const hi = Math.floor(p * 6) % 6;
  const hr = Math.floor(hi / 3), hc = hi % 3;
  const flatX = parseNumList(prm.src0, [-2, 0, 1, 4, -1, 2], 6);
  const X = [flatX.slice(0, 3), flatX.slice(3, 6)];

  const fn = v => {
    const sl = sym.toLowerCase();
    if (sym.includes('|x|')) return fmtNum(Math.abs(v));
    if (sym.includes('-x')) return fmtNum(-v);
    if (sl.includes('exp')) return fmtNum(Math.exp(Math.max(-20, Math.min(10, v))));
    if (sl.includes('log') || sl.includes('ln')) return v > 0 ? fmtNum(Math.log(v)) : 'NaN';
    if (sym.includes('1/√') || sl.includes('rsqrt')) return v > 0 ? fmtNum(1 / Math.sqrt(v)) : 'NaN';
    if (sym.includes('√') || sl.includes('sqrt')) return v >= 0 ? fmtNum(Math.sqrt(v)) : 'NaN';
    if (sym.includes('1/x') || sl.includes('recip')) return v !== 0 ? fmtNum(1 / v) : '∞';
    if (sl.includes('relu') || sym.includes('max(0')) return fmtNum(Math.max(0, v));
    if (sym.includes('~')) return String(~Math.trunc(v));
    return fmtNum(v);
  };

  const isA3 = avIsA3(op);
  const archExec = op && op.activeArch ? (isA3 ? 'A3 UB-to-UB' : 'A5 32-VReg / SoftOps') : 'PIPE_V';
  avHeader(ctx, `${avArchLabel(op)}pto.${op.id}`, `一元函数 ${sym} · ${prm.dtype} · ${archExec}`, th.violetText);

  drawMemBox(ctx, 36, 40, 224, 146, `src (${prm.dtype})`, '自定义输入向量', th.blue, th.panel);
  drawMatrix(ctx, 58, 86, 54, 38, 6, 2, 3, (r, c) => fmtNum(X[r][c]), {
    cellStyle: (r, c) => ({ fill: r === hr && c === hc ? th.blueFill : th.panel2, stroke: r === hr && c === hc ? th.blue : th.slotBorder, text: th.ink, size: 11.5 })
  });

  rrect(ctx, 304, 80, 152, 66, 10, th.violetFill, th.violet, 1.6);
  txt(ctx, sym, 380, 105, th.violetText, 14, 'center', '800', true);
  txt(ctx, 'Vector ALU', 380, 128, th.muted, 10, 'center', '600', true);
  drawArrow(ctx, 266, 114, 298, 114, th.violet, 2);
  drawArrow(ctx, 462, 114, 496, 114, th.green, 2);

  drawMemBox(ctx, 502, 40, 224, 146, `dst (${prm.dtype})`, '逐元素映射结果', th.green, th.panel);
  drawMatrix(ctx, 524, 86, 54, 38, 6, 2, 3, (r, c) => fn(X[r][c]), {
    cellStyle: (r, c) => ({ fill: r === hr && c === hc ? th.greenFill : th.panel2, stroke: r === hr && c === hc ? th.green : th.slotBorder, text: r === hr && c === hc ? th.greenText : th.ink, size: 10.8 })
  });
  drawStageNote(ctx, `当前元素 (${hr},${hc}): ${sym} | x=${fmtNum(X[hr][hc])} → ${fn(X[hr][hc])}（VPTO 后端超越函数由 SoftOps 多项式展开）`, th.violetText);
}

function vizAvCmpSel(ctx, t, isSel, op) {
  const th = T();
  const prm = getAvVizP(op);
  const p = (t % 3.2) / 3.2;
  const hi = Math.floor(p * 4) % 4;
  const A = parseNumList(prm.srcA, [5, 1, 8, 3], 4);
  const B = parseNumList(prm.srcB, [3, 4, 8, 2], 4);

  if (!isSel) {
    const cmp = prm.cmp || 'GT';
    const opMap = { GT: '>', GE: '≥', LT: '<', LE: '≤', EQ: '=', NE: '≠' };
    const test = (a, b) => (cmp === 'GT' ? a > b : cmp === 'GE' ? a >= b : cmp === 'LT' ? a < b : cmp === 'LE' ? a <= b : cmp === 'EQ' ? a === b : a !== b) ? 1 : 0;
    const mask = A.map((v, i) => test(v, B[i]));
    const isA3 = avIsA3(op);
    avHeader(ctx, `${avArchLabel(op)}pto.${op.id}`, `逐元素比较 (${cmp}) → ${isA3 ? 'UB 压缩 bitmask' : '7 物理 Predicate P0..P6'} [${mask.join('')}]`, th.amberText);

    drawMemBox(ctx, 26, 40, 200, 146, 'src0 vs src1', `比较条件: ${cmp} (${opMap[cmp]})`, th.blue, th.panel);
    for (let i = 0; i < 4; i++) {
      const y = 78 + i * 25;
      rrect(ctx, 42, y, 168, 20, 5, i === hi ? th.blueFill : th.panel2, i === hi ? th.blue : th.slotBorder, 1.2);
      txt(ctx, `${fmtNum(A[i])}  ${opMap[cmp]}  ${fmtNum(B[i])}`, 126, y + 10, th.ink, 10.5, 'center', '700', true);
    }
    drawArrow(ctx, 234, 114, 326, 114, th.amber, 2);
    drawPacket(ctx, { x: 234, y: 114 }, { x: 280, y: 76 }, { x: 326, y: 114 }, (p * 4) % 1, th.amber, cmp);

    drawMemBox(ctx, 336, 40, 396, 146, `Mask Tile = 0b${mask.slice().reverse().join('')} (LSB=bit0)`, '可直接传给 tsel 做无分支条件选择', th.amber, th.panel);
    mask.forEach((m, i) => {
      const x = 368 + i * 86;
      rrect(ctx, x, 86, 72, 62, 8, m ? th.greenFill : th.roseFill, m ? th.green : th.rose, i === hi ? 2.2 : 1.2);
      txt(ctx, m ? '1 (T)' : '0 (F)', x + 36, 110, m ? th.greenText : th.roseText, 13, 'center', '800', true);
      txt(ctx, `bit ${i}`, x + 36, 134, th.muted, 9.5, 'center', '600', true);
    });
    drawStageNote(ctx, `比较结果紧凑打包为位掩码 [${mask.join(', ')}]（1 byte 存 8 个布尔值），零分支开销`, th.amberText);
  } else {
    const mask = parseBitList(prm.mask, [1, 0, 0, 1], 4);
    const isA3 = avIsA3(op);
    avHeader(ctx, `${avArchLabel(op)}pto.${op.id}`, `条件选择 · mask=[${mask.join(',')}] · ${isA3 ? '真实 %tmp + UB' : 'P0..P6 (%tmp占位)'}`, th.amberText);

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
      txt(ctx, `A=${fmtNum(A[i])}`, 306, y + 10, mask[i] ? th.blueText : th.muted, 10, 'center', '700', true);
      rrect(ctx, 358, y, 84, 20, 5, !mask[i] ? th.violetFill : th.panel2, !mask[i] ? th.violet : th.slotBorder, 1.2);
      txt(ctx, `B=${fmtNum(B[i])}`, 400, y + 10, !mask[i] ? th.violetText : th.muted, 10, 'center', '700', true);
    }
    drawArrow(ctx, 466, 114, 514, 114, th.green, 2);
    drawMemBox(ctx, 520, 38, 212, 150, 'dst (无分支输出)', 'mask[i] ? src0[i] : src1[i]', th.green, th.panel);
    for (let i = 0; i < 4; i++) {
      const y = 78 + i * 25;
      const val = mask[i] ? A[i] : B[i];
      rrect(ctx, 544, y, 164, 20, 5, i === hi ? th.greenFill : th.panel2, i === hi ? th.green : th.slotBorder, i === hi ? 1.8 : 1);
      txt(ctx, `dst[${i}] = ${fmtNum(val)} (${mask[i] ? 'A' : 'B'})`, 626, y + 10, th.greenText, 10.2, 'center', '700', true);
    }
    drawStageNote(ctx, `tsel 按自定义掩码 [${mask.join(',')}] 无分支选出 [${mask.map((m, i) => fmtNum(m ? A[i] : B[i])).join(', ')}]`, th.greenText);
  }
}

// =========================================================================
// 4. Row/Col Reduce & Expand
// =========================================================================
function vizAvRowColReduce(ctx, t, isCol, op) {
  const th = T();
  const prm = getAvVizP(op);
  const sym = (op.viz && op.viz.op) || 'Σ';
  const p = (t % 3.6) / 3.6;
  const active = Math.floor(p * 4) % 4;
  const validN = Math.max(1, Math.min(4, Math.round(Number(prm.validN) || 4)));
  const scale = Number.isFinite(Number(prm.scale)) ? Number(prm.scale) : 1;

  const presets = {
    def: [[1, 3, 2, 4], [5, 1, 2, 0], [2, 2, 6, 1], [0, 4, 3, 2]],
    neg: [[-3, 2, -1, 4], [-5, -2, -8, -1], [4, -4, 3, 0], [1, -2, 5, -3]],
    inc: [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16]]
  };
  const baseMat = presets[prm.preset] || presets.def;
  const vals = baseMat.map(row => row.map(v => v * scale));

  const agg = arr => {
    const sub = arr.slice(0, validN);
    if (sym === 'max') return fmtNum(Math.max(...sub));
    if (sym === 'min') return fmtNum(Math.min(...sub));
    if (sym === 'argmax') {
      let bi = 0;
      for (let i = 1; i < sub.length; i++) if (sub[i] > sub[bi]) bi = i;
      return `idx=${bi} (${fmtNum(sub[bi])})`;
    }
    return fmtNum(sub.reduce((a, b) => a + b, 0));
  };

  const isA3 = avIsA3(op);
  avHeader(ctx, `${avArchLabel(op)}pto.${op.id}`, `${isCol ? '按列归约' : '按行归约'} (${sym}) · ${isA3 ? '真实 %tmp + UB-to-UB' : '32-VReg vcg 折叠 (%tmp占位)'}`, th.violetText);

  drawMemBox(ctx, 32, 36, 280, 154, 'src (4×4 Tile)', isCol ? `归约第 ${active} 列（前 ${validN} 行有效）` : `归约第 ${active} 行（前 ${validN} 列有效）`, th.blue, th.panel);
  drawMatrix(ctx, 64, 76, 48, 22, 6, 4, 4, (r, c) => fmtNum(vals[r][c]), {
    cellStyle: (r, c) => {
      const inValid = isCol ? r < validN : c < validN;
      const hit = inValid && (isCol ? c === active : r === active);
      return {
        fill: !inValid ? th.slotFill : (hit ? th.violetFill : th.panel2),
        stroke: !inValid ? th.slotBorder : (hit ? th.violet : th.slotBorder),
        text: !inValid ? th.muted : (hit ? th.violetText : th.ink2),
        lw: hit ? 1.8 : 1,
        size: 10
      };
    }
  });

  drawArrow(ctx, 320, 114, 412, 114, th.violet, 2);
  txt(ctx, sym, 366, 94, th.violet, sym.length > 3 ? 11.5 : 15, 'center', '800', true);
  drawPacket(ctx, { x: 320, y: 114 }, { x: 366, y: 76 }, { x: 412, y: 114 }, (p * 4) % 1, th.violet);

  drawMemBox(ctx, 422, 36, 308, 154, isCol ? 'dst (1×4 Row Vector)' : 'dst (4×1 Col Vector)', `仅归约有效区 [0..${validN - 1}]`, th.green, th.panel);
  if (!isCol) {
    for (let r = 0; r < 4; r++) {
      const res = agg(vals[r]);
      rrect(ctx, 492, 76 + r * 28, 168, 22, 6, r === active ? th.greenFill : th.panel2, r === active ? th.green : th.slotBorder, r === active ? 1.8 : 1);
      txt(ctx, `row ${r} → ${res}`, 576, 87 + r * 28, r === active ? th.greenText : th.ink2, 10.2, 'center', '700', true);
    }
  } else {
    for (let c = 0; c < 4; c++) {
      const res = agg(vals.map(row => row[c]));
      rrect(ctx, 446 + c * 66, 98, 58, 44, 7, c === active ? th.greenFill : th.panel2, c === active ? th.green : th.slotBorder, c === active ? 1.8 : 1);
      txt(ctx, `c${c}`, 475 + c * 66, 111, th.muted, 9.5, 'center', '600', true);
      txt(ctx, String(res), 475 + c * 66, 129, c === active ? th.greenText : th.ink, 11.5, 'center', '800', true);
    }
  }
  drawStageNote(ctx, isCol ? `列归约（有效行 ${validN}/4）：灰色尾行不计入归约，避免未对齐尾块污染结果` : `行归约（有效列 ${validN}/4）：归约前须配合 tfillpad 确保灰区为安全值`, th.violetText);
}

function vizAvRowColExpand(ctx, t, isCol, op) {
  const th = T();
  const prm = getAvVizP(op);
  const sym = (op.viz && op.viz.op) || 'bcast';
  const p = (t % 3.6) / 3.6;
  const active = Math.floor(p * 4) % 4;
  const vec = parseNumList(prm.vec, [10, 20, 30, 40], 4);
  const bx = Number.isFinite(Number(prm.baseX)) ? Number(prm.baseX) : 12;

  const evalCell = (r, c, v) => {
    if (sym === 'bcast') return fmtNum(v);
    const x = bx + r + c;
    if (sym === '+') return fmtNum(x + v);
    if (sym === '−' || sym === '-') return fmtNum(x - v);
    if (sym === '×' || sym === '*') return fmtNum(x * v);
    if (sym === '÷' || sym === '/') return v !== 0 ? fmtNum(x / v) : '∞';
    if (sym === 'exp(−)') return fmtNum(Math.exp(Math.max(-10, Math.min(5, x - v))));
    return `${x}${sym}${v}`;
  };

  const isA3 = avIsA3(op);
  avHeader(ctx, `${avArchLabel(op)}pto.${op.id}`, `${isCol ? '列广播' : `行广播融合 (${sym})`} · ${isA3 ? 'A3 UB-to-UB (f32/f16)' : 'A5 VReg vcgbcast (+bf16/ui8)'}`, th.tealText);

  drawMemBox(ctx, 32, 38, 198, 150, isCol ? '1×4 Row Vector' : '4×1 Col Vector', '可修改源向量数值', th.teal, th.panel);
  if (!isCol) {
    vec.forEach((v, r) => {
      rrect(ctx, 76, 78 + r * 26, 110, 21, 5, r === active ? th.tealFill : th.panel2, r === active ? th.teal : th.slotBorder, r === active ? 1.8 : 1);
      txt(ctx, `v[${r}] = ${fmtNum(v)}`, 131, 88.5 + r * 26, r === active ? th.tealText : th.ink, 10, 'center', '700', true);
    });
  } else {
    vec.forEach((v, c) => {
      rrect(ctx, 44 + c * 44, 102, 40, 36, 6, c === active ? th.tealFill : th.panel2, c === active ? th.teal : th.slotBorder, c === active ? 1.8 : 1);
      txt(ctx, fmtNum(v), 64 + c * 44, 120, c === active ? th.tealText : th.ink, 10, 'center', '700', true);
    });
  }

  drawArrow(ctx, 238, 114, 342, 114, th.teal, 2);
  txt(ctx, sym === 'bcast' ? 'broadcast' : `bcast + ${sym}`, 290, 96, th.tealText, 10, 'center', '700', true);
  drawPacket(ctx, { x: 238, y: 114 }, { x: 290, y: 76 }, { x: 342, y: 114 }, (p * 4) % 1, th.teal);

  drawMemBox(ctx, 352, 38, 378, 150, 'dst (4×4 Expanded Tile)', sym === 'bcast' ? '沿整行/整列复制' : `x[r,c]=${bx}+r+c，逐元素执行 ${sym}`, th.green, th.panel);
  drawMatrix(ctx, 404, 76, 64, 22, 6, 4, 4, (r, c) => evalCell(r, c, isCol ? vec[c] : vec[r]), {
    cellStyle: (r, c) => {
      const hit = isCol ? c === active : r === active;
      return { fill: hit ? th.greenFill : th.panel2, stroke: hit ? th.green : th.slotBorder, text: hit ? th.greenText : th.ink2, size: 9.5 };
    }
  });
  drawStageNote(ctx, sym === 'bcast' ? `源向量 [${vec.map(fmtNum).join(', ')}] 沿整${isCol ? '列' : '行'}复制扩展为 4×4 Tile` : `融合广播 + ${sym}（以 x[r,c]=${bx}+r+c 为例），省去单独分配广播中间 UB`, th.tealText);
}

// =========================================================================
// 5. Rearrange, Sort, Sequence, Gather/Scatter, Interleave, Histogram, Print
// =========================================================================
function vizAvTranspose(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const M = parseInt(prm.rows, 10) || 2;
  const N = parseInt(prm.cols, 10) || 3;
  const tot = M * N;
  const p = (t % 3.4) / 3.4;
  const hi = Math.floor(p * tot) % tot;
  const hr = Math.floor(hi / N), hc = hi % N;
  const cellLbl = (r, c) => prm.fmt === 'num' ? String(r * N + c + 1) : `a${r}${c}`;

  avHeader(ctx, 'pto.ttrans', `片上 2D 矩阵转置 (${M}×${N} → ${N}×${M})`, th.violetText);

  drawMemBox(ctx, 40, 38, 224, 150, `src (${M}×${N} Tile)`, 'Row-major 原始排布', th.blue, th.panel);
  const sw = N >= 4 ? 42 : 52, sh = M >= 3 ? 28 : 36;
  drawMatrix(ctx, 40 + (224 - (N * sw + (N - 1) * 5)) / 2, 82, sw, sh, 5, M, N, (r, c) => cellLbl(r, c), {
    cellStyle: (r, c) => ({ fill: r === hr && c === hc ? th.blueFill : th.panel2, stroke: r === hr && c === hc ? th.blue : th.slotBorder, text: r === hr && c === hc ? th.blueText : th.ink, size: 10.5 })
  });

  drawArrow(ctx, 274, 114, 434, 114, th.violet, 2);
  txt(ctx, `dst[${hc},${hr}] = src[${hr},${hc}]`, 354, 94, th.violetText, 10.5, 'center', '700', true);
  drawPacket(ctx, { x: 274, y: 114 }, { x: 354, y: 68 }, { x: 434, y: 114 }, (p * 3) % 1, th.violet, cellLbl(hr, hc));

  drawMemBox(ctx, 444, 38, 274, 150, `dst (${N}×${M} Tile)`, '行列互换（需 tmp 辅助块）', th.violet, th.panel);
  const dw = M >= 3 ? 52 : 58, dh = N >= 4 ? 22 : 28;
  drawMatrix(ctx, 444 + (274 - (M * dw + (M - 1) * 6)) / 2, N >= 4 ? 72 : 76, dw, dh, 6, N, M, (r, c) => cellLbl(c, r), {
    cellStyle: (r, c) => ({ fill: r === hc && c === hr ? th.violetFill : th.panel2, stroke: r === hc && c === hr ? th.violet : th.slotBorder, text: r === hc && c === hr ? th.violetText : th.ink, size: 10.5 })
  });
  drawStageNote(ctx, `ttrans 将 ${M}×${N} 矩阵转置为 ${N}×${M}（硬件以 16×16 子块为单位执行，常用于 Q·Kᵀ 与列归约前整理）`, th.violetText);
}

function vizAvReshapeConcat(ctx, t, isConcat, op) {
  const th = T();
  const prm = getAvVizP(op);
  const p = (t % 3.2) / 3.2;

  if (isConcat) {
    const dim = prm.dim || '1';
    const pa = (prm.prefixA || 'A').slice(0, 2);
    const pb = (prm.prefixB || 'B').slice(0, 2);
    avHeader(ctx, 'pto.tconcat', dim === '1' ? '沿 dim=1 横向拼接 (2×2 + 2×2 → 2×4)' : '沿 dim=0 纵向拼接 (2×2 + 2×2 → 4×2)', th.blueText);

    drawMemBox(ctx, 28, 38, 174, 150, 'src0 (2×2)', dim === '1' ? '左侧块' : '上半块', th.blue, th.panel);
    drawMatrix(ctx, 52, 86, 56, 36, 8, 2, 2, (r, c) => `${pa}${r}${c}`, { cellStyle: () => ({ fill: th.blueFill, stroke: th.blue, text: th.blueText, size: 11 }) });
    drawMemBox(ctx, 222, 38, 174, 150, 'src1 (2×2)', dim === '1' ? '右侧块' : '下半块', th.violet, th.panel);
    drawMatrix(ctx, 246, 86, 56, 36, 8, 2, 2, (r, c) => `${pb}${r}${c}`, { cellStyle: () => ({ fill: th.violetFill, stroke: th.violet, text: th.violetText, size: 11 }) });
    drawArrow(ctx, 404, 114, 446, 114, th.green, 2);

    if (dim === '1') {
      drawMemBox(ctx, 454, 38, 276, 150, 'dst (2×4 Concatenated)', 'dim = 1 横向拼合', th.green, th.panel);
      drawMatrix(ctx, 474, 86, 54, 36, 6, 2, 4, (r, c) => (c < 2 ? `${pa}${r}${c}` : `${pb}${r}${c - 2}`), {
        cellStyle: (r, c) => ({ fill: c < 2 ? th.blueFill : th.violetFill, stroke: c < 2 ? th.blue : th.violet, text: c < 2 ? th.blueText : th.violetText, size: 10.5 })
      });
    } else {
      drawMemBox(ctx, 454, 38, 276, 150, 'dst (4×2 Concatenated)', 'dim = 0 纵向拼合', th.green, th.panel);
      drawMatrix(ctx, 526, 74, 62, 22, 6, 4, 2, (r, c) => (r < 2 ? `${pa}${r}${c}` : `${pb}${r - 2}${c}`), {
        cellStyle: (r) => ({ fill: r < 2 ? th.blueFill : th.violetFill, stroke: r < 2 ? th.blue : th.violet, text: r < 2 ? th.blueText : th.violetText, size: 10.5 })
      });
    }
    drawStageNote(ctx, `tconcat 沿 concatDim=${dim} 拼合两块片上 Tile；需保证拼接后行步长满足 32B 对齐`, th.greenText);
  } else {
    const vals = parseNumList(prm.vals, [0, 1, 2, 3, 4, 5, 6, 7], 8);
    const is1x8 = prm.shape === '1x8';
    const hi = Math.floor(p * 8) % 8;
    avHeader(ctx, 'pto.treshape', is1x8 ? '保持线性字节序：2×4 → 1×8 展平' : '保持线性字节序：2×4 → 4×2 重塑', th.blueText);

    drawMemBox(ctx, 34, 38, 260, 150, 'src (2×4 = 8 elems)', `线性顺序: ${vals.map(fmtNum).join(',')}`, th.blue, th.panel);
    drawMatrix(ctx, 54, 86, 48, 36, 6, 2, 4, (r, c) => fmtNum(vals[r * 4 + c]), {
      cellStyle: (r, c) => ({ fill: (r * 4 + c) === hi ? th.blueFill : th.panel2, stroke: (r * 4 + c) === hi ? th.blue : th.slotBorder, text: th.ink, size: 11 })
    });
    drawArrow(ctx, 304, 114, 424, 114, th.teal, 2);
    txt(ctx, 'same bytes', 364, 96, th.tealText, 10, 'center', '700', true);
    if (is1x8) {
      drawMemBox(ctx, 434, 38, 294, 150, 'dst (1×8 = 8 elems)', '重解释为 1 行 8 列', th.teal, th.panel);
      drawMatrix(ctx, 444, 102, 30, 38, 4, 1, 8, (r, c) => fmtNum(vals[c]), {
        cellStyle: (r, c) => ({ fill: c === hi ? th.tealFill : th.panel2, stroke: c === hi ? th.teal : th.slotBorder, text: th.ink, size: 10 })
      });
    } else {
      drawMemBox(ctx, 434, 38, 294, 150, 'dst (4×2 = 8 elems)', '重解释为 4 行 2 列', th.teal, th.panel);
      drawMatrix(ctx, 514, 74, 58, 22, 6, 4, 2, (r, c) => fmtNum(vals[r * 2 + c]), {
        cellStyle: (r, c) => ({ fill: (r * 2 + c) === hi ? th.tealFill : th.panel2, stroke: (r * 2 + c) === hi ? th.teal : th.slotBorder, text: th.ink, size: 11 })
      });
    }
    drawStageNote(ctx, `treshape 保持 8 个元素底层顺序不变，仅重塑逻辑维度为 ${is1x8 ? '1×8' : '4×2'}`, th.tealText);
  }
}

function vizAvOnChipGatherScatter(ctx, t, isScatter, op) {
  const th = T();
  const prm = getAvVizP(op);
  const p = (t % 3.6) / 3.6;
  const idx = parseIntClampedList(prm.indices, [3, 0, 5, 2], 4, 0, 5);
  const isByte = prm.unit === 'byte';
  const hi = Math.floor(p * 4) % 4;
  const col = isScatter ? th.amber : th.teal;
  const fill = isScatter ? th.amberFill : th.tealFill;
  const isA3 = avIsA3(op);
  avHeader(ctx, `${avArchLabel(op)}pto.${op.id}`, `${isScatter ? 'UB 索引散射' : (isA3 ? 'A3 UB-to-UB 查表 (无 vgather2)' : 'A5 原生 256B vgather2')} · ${isByte ? '字节偏移' : '元素下标'}`, col);

  drawMemBox(ctx, 28, 38, 250, 150, isScatter ? 'dst UB Table [0..5]' : 'src UB Table [0..5]', '片上低延迟索引表', th.blue, th.panel);
  drawMatrix(ctx, 52, 82, 58, 38, 8, 2, 3, (r, c) => `v${r * 3 + c}`, {
    cellStyle: (r, c) => {
      const k = r * 3 + c;
      const hit = k === idx[hi];
      return { fill: hit ? fill : th.panel2, stroke: hit ? col : th.slotBorder, text: hit ? col : th.ink2, lw: hit ? 2 : 1, size: 11 };
    }
  });

  rrect(ctx, 308, 62, 144, 102, 10, th.violetFill, th.violet, 1.4);
  txt(ctx, isByte ? 'byte_offsets' : 'indices', 380, 82, th.violetText, 11, 'center', '700', true);
  txt(ctx, `[${idx.map(v => isByte ? v * 4 : v).join(', ')}]`, 380, 114, th.ink, 11.5, 'center', '700', true);
  txt(ctx, `step ${hi}: idx=${idx[hi]}${isByte ? ` (${idx[hi] * 4}B)` : ''}`, 380, 140, th.violetText, 9.8, 'center', '600', true);

  drawMemBox(ctx, 482, 38, 248, 150, isScatter ? 'src Dense [0..3]' : 'dst Collected [0..3]', '连续寄存器/Tile 槽位', col, th.panel);
  idx.forEach((v, i) => {
    const y = 78 + i * 25;
    rrect(ctx, 510, y, 192, 20, 5, i === hi ? fill : th.panel2, i === hi ? col : th.slotBorder, i === hi ? 1.8 : 1);
    txt(ctx, `slot[${i}] ${isScatter ? '→' : '←'} v${v}`, 606, y + 10, i === hi ? col : th.ink2, 10.5, 'center', '700', true);
  });
  drawPacket(ctx, { x: isScatter ? 480 : 280, y: 114 }, { x: 380, y: 38 }, { x: isScatter ? 280 : 480, y: 114 }, (p * 4) % 1, col);
  drawStageNote(ctx, isScatter ? `tscatter 在 UB 内按 [${idx.join(',')}] 散射写回，无需绕道 GM` : `片上按 [${idx.map(v => isByte ? v * 4 + 'B' : v).join(', ')}] 查表收集结果 [v${idx.join(', v')}]`, col);
}

function vizAvSort(ctx, t, isMrg, op) {
  const th = T();
  const prm = getAvVizP(op);
  const p = (t % 3.8) / 3.8;
  const done = p > 0.45;

  if (!isMrg) {
    const sc = parseNumList(prm.scores, [3.2, 8.5, 1.4, 6.1], 4);
    const raw = sc.map((v, i) => [v, i]);
    const sorted = raw.slice().sort((a, b) => prm.order === 'asc' ? (a[0] - b[0]) : (b[0] - a[0]));
    avHeader(ctx, 'pto.tsort32', `32元素段内${prm.order === 'asc' ? '升序' : '降序'}排序 + 保留原始索引`, th.violetText);

    drawMemBox(ctx, 32, 38, 286, 150, 'src Score + Index', '可自定义上方 4 个分数值', th.blue, th.panel);
    raw.forEach((pair, i) => {
      rrect(ctx, 52, 76 + i * 26, 246, 21, 5, th.blueFill, th.blue, 1.2);
      txt(ctx, `score=${fmtNum(pair[0])}   orig_idx=${pair[1]}`, 175, 86.5 + i * 26, th.blueText, 10.5, 'center', '700', true);
    });
    drawArrow(ctx, 326, 114, 424, 114, th.violet, 2);
    txt(ctx, 'Sort32', 375, 96, th.violetText, 11, 'center', '700', true);
    drawPacket(ctx, { x: 326, y: 114 }, { x: 375, y: 74 }, { x: 424, y: 114 }, p, th.violet);
    drawMemBox(ctx, 434, 38, 294, 150, 'dst (Score, Index) 交错对', `实时排序结果（${prm.order === 'asc' ? '升序' : '降序'}）`, th.violet, th.panel);
    (done ? sorted : raw).forEach((pair, i) => {
      rrect(ctx, 454, 76 + i * 26, 254, 21, 5, done ? th.violetFill : th.panel2, done ? th.violet : th.slotBorder, 1.3);
      txt(ctx, `#${i + 1}: score=${fmtNum(pair[0])}  idx=${pair[1]}`, 581, 86.5 + i * 26, done ? th.violetText : th.muted, 10.5, 'center', '700', true);
    });
    drawStageNote(ctx, `tsort32 硬件单指令排序并携带 orig_idx：Top1 = ${fmtNum(sorted[0][0])} (原下标 ${sorted[0][1]})`, th.violetText);
  } else {
    const L1 = parseNumList(prm.way0, [9.2, 6.4, 2.1], 3).sort((a, b) => b - a);
    const L2 = parseNumList(prm.way1, [8.7, 5.0, 3.3], 3).sort((a, b) => b - a);
    const topK = Math.max(2, Math.min(6, Math.round(Number(prm.topK) || 6)));
    const out = [...L1, ...L2].sort((a, b) => b - a).slice(0, topK);
    avHeader(ctx, 'pto.tmrgsort', `多路有序列表归并排序 · 输出 Top-${topK}`, th.violetText);

    drawMemBox(ctx, 28, 38, 260, 150, '两路已降序段 (Up to 4-way)', '自动按降序预整理后归并', th.blue, th.panel);
    rrect(ctx, 46, 82, 224, 38, 7, th.blueFill, th.blue, 1.3);
    txt(ctx, `Way 0: [${L1.map(fmtNum).join(', ')}]`, 158, 101, th.blueText, 10.2, 'center', '700', true);
    rrect(ctx, 46, 130, 224, 38, 7, th.tealFill, th.teal, 1.3);
    txt(ctx, `Way 1: [${L2.map(fmtNum).join(', ')}]`, 158, 149, th.tealText, 10.2, 'center', '700', true);
    drawArrow(ctx, 296, 114, 384, 114, th.violet, 2);
    txt(ctx, 'Merge', 340, 96, th.violetText, 10.5, 'center', '700', true);
    drawMemBox(ctx, 394, 38, 336, 150, `全局 Top-${topK} 合并序列`, '支持 Top-K 采样与 Beam Search', th.green, th.panel);
    const showN = Math.min(topK, Math.floor(p * (topK + 1)) + 1);
    const boxW = Math.min(52, Math.floor(306 / topK) - 5);
    const startX = 394 + (336 - (topK * (boxW + 5) - 5)) / 2;
    out.forEach((v, i) => {
      const x = startX + i * (boxW + 5);
      const on = i < showN;
      rrect(ctx, x, 96, boxW, 48, 7, on ? th.greenFill : th.slotFill, on ? th.green : th.slotBorder, on ? 1.6 : 1);
      txt(ctx, on ? fmtNum(v) : '·', x + boxW / 2, 120, on ? th.greenText : th.muted, 10.5, 'center', '800', true);
    });
    drawStageNote(ctx, `tmrgsort 实时归并输出 Top-${topK} = [${out.map(fmtNum).join(', ')}]`, th.greenText);
  }
}

function vizAvInterleave(ctx, t, isDeintlv, op) {
  const th = T();
  const prm = getAvVizP(op);
  const aP = (prm.aPrefix || 'a').slice(0, 2);
  const bP = (prm.bPrefix || 'b').slice(0, 2);
  const stride = parseInt(prm.stride, 10) || 2;
  const p = (t % 3.2) / 3.2;
  const col = isDeintlv ? th.amber : th.teal;
  avHeader(ctx, `pto.${op.id}`, `${isDeintlv ? '解交织' : '交织/打包'} · stride=${stride} · 通道 ${aP}/${bP}`, col);

  const pairs = stride === 4
    ? [`${aP}0`, `${aP}1`, `${bP}0`, `${bP}1`, `${aP}2`, `${aP}3`, `${bP}2`, `${bP}3`]
    : [`${aP}0`, `${bP}0`, `${aP}1`, `${bP}1`, `${aP}2`, `${bP}2`, `${aP}3`, `${bP}3`];

  if (!isDeintlv) {
    drawMemBox(ctx, 26, 38, 254, 150, 'src0 & src1 (两路连续序列)', `${aP}[0..3], ${bP}[0..3]`, th.blue, th.panel);
    for (let i = 0; i < 4; i++) {
      rrect(ctx, 46 + i * 54, 82, 48, 32, 6, th.blueFill, th.blue, 1.3);
      txt(ctx, `${aP}${i}`, 70 + i * 54, 98, th.blueText, 11, 'center', '700', true);
      rrect(ctx, 46 + i * 54, 128, 48, 32, 6, th.violetFill, th.violet, 1.3);
      txt(ctx, `${bP}${i}`, 70 + i * 54, 144, th.violetText, 11, 'center', '700', true);
    }
    drawArrow(ctx, 288, 114, 344, 114, col, 2);
    drawPacket(ctx, { x: 288, y: 114 }, { x: 316, y: 80 }, { x: 344, y: 114 }, p, col);
    drawMemBox(ctx, 352, 38, 380, 150, `dst (stride=${stride} 穿插交织)`, '常用于复数/RoPE/双路打包', col, th.panel);
    pairs.forEach((s, i) => {
      const isA = s.startsWith(aP);
      rrect(ctx, 368 + i * 44, 98, 39, 44, 6, isA ? th.blueFill : th.violetFill, isA ? th.blue : th.violet, 1.3);
      txt(ctx, s, 387.5 + i * 44, 120, isA ? th.blueText : th.violetText, 10, 'center', '700', true);
    });
    drawStageNote(ctx, `按 stride=${stride} 把 ${aP}/${bP} 两路通道穿插交织为 [${pairs.join(', ')}]`, col);
  } else {
    drawMemBox(ctx, 26, 38, 352, 150, `src (stride=${stride} 交织序列)`, `抽出 ${aP} 与 ${bP} 两路连续向量`, th.panelBorder, th.panel);
    pairs.forEach((s, i) => {
      const isA = s.startsWith(aP);
      rrect(ctx, 42 + i * 40, 98, 35, 44, 6, isA ? th.blueFill : th.amberFill, isA ? th.blue : th.amber, 1.3);
      txt(ctx, s, 59.5 + i * 40, 120, isA ? th.blueText : th.amberText, 9.8, 'center', '700', true);
    });
    drawArrow(ctx, 386, 114, 442, 114, col, 2);
    drawPacket(ctx, { x: 386, y: 114 }, { x: 414, y: 80 }, { x: 442, y: 114 }, p, col);
    drawMemBox(ctx, 450, 38, 282, 150, `dst0 (${aP}) / dst1 (${bP})`, 'RoPE 实部/虚部拆分、VMI 解交织', col, th.panel);
    for (let i = 0; i < 4; i++) {
      rrect(ctx, 474 + i * 58, 82, 50, 32, 6, th.blueFill, th.blue, 1.3);
      txt(ctx, `${aP}${i}`, 499 + i * 58, 98, th.blueText, 11, 'center', '700', true);
      rrect(ctx, 474 + i * 58, 128, 50, 32, 6, th.amberFill, th.amber, 1.3);
      txt(ctx, `${bP}${i}`, 499 + i * 58, 144, th.amberText, 11, 'center', '700', true);
    }
    drawStageNote(ctx, `按 stride=${stride} 拆分出独立连续通道 ${aP}[0..3] 与 ${bP}[0..3]`, col);
  }
}

function vizAvSeqTriHistPrint(ctx, t, kind, op) {
  const th = T();
  const prm = getAvVizP(op);
  const p = (t % 3.2) / 3.2;

  if (kind === 'tci') {
    const S = Number.isFinite(Number(prm.start)) ? Number(prm.start) : 0;
    const step = Number.isFinite(Number(prm.step)) ? Number(prm.step) : 1;
    avHeader(ctx, `pto.${op.id}`, `等差序列生成 · S=${S}, step=${step}, ${prm.dtype}`, th.blueText);
    drawMemBox(ctx, 32, 38, 228, 150, `参数: S=${S}, step=${step}`, `片上直接生成 ${prm.dtype} 序列`, th.blue, th.panel);
    txt(ctx, `val[i] = ${S} + i × (${step})`, 146, 112, th.ink, 11, 'center', '700', true);
    txt(ctx, `末项 [15] = ${S + 15 * step}`, 146, 138, th.blueText, 10.5, 'center', '700', true);
    drawArrow(ctx, 268, 114, 336, 114, th.blue, 2);
    drawMemBox(ctx, 344, 38, 386, 150, `dst (4×4 ${prm.dtype} Tile)`, '无需从 GM 读索引表', th.green, th.panel);
    const reveal = Math.floor(p * 16) + 1;
    drawMatrix(ctx, 412, 76, 56, 22, 6, 4, 4, (r, c) => String(S + (r * 4 + c) * step), {
      cellStyle: (r, c) => {
        const on = (r * 4 + c) < reveal;
        return { fill: on ? th.blueFill : th.slotFill, stroke: on ? th.blue : th.slotBorder, text: on ? th.blueText : th.muted, size: 10.5 };
      }
    });
    drawStageNote(ctx, `tci 片上直接生成 [${S}, ${S + step}, ${S + 2 * step}, …, ${S + 15 * step}]，常用于 tsort32 下标初始化`, th.blueText);
  } else if (kind === 'ttri') {
    const isTril = (prm.tri || 'tril') === 'tril';
    const diag = Math.max(-3, Math.min(3, Math.round(Number(prm.diag) || 0)));
    const mVal = prm.maskVal || '-∞';
    avHeader(ctx, `pto.${op.id}`, `${isTril ? '下三角 (tril)' : '上三角 (triu)'} · diagonal=${diag} · mask=${mVal}`, th.blueText);
    drawMemBox(ctx, 32, 38, 228, 150, `${isTril ? 'tril' : 'triu'} (diag=${diag})`, '片上直接生成因果掩码', th.blue, th.panel);
    txt(ctx, isTril ? `保留: c ≤ r + (${diag})` : `保留: c ≥ r + (${diag})`, 146, 112, th.ink, 10.8, 'center', '700', true);
    txt(ctx, `屏蔽区填充: ${mVal}`, 146, 138, th.roseText, 10.5, 'center', '700', true);
    drawArrow(ctx, 268, 114, 336, 114, th.blue, 2);
    drawMemBox(ctx, 344, 38, 386, 150, 'dst (4×4 Triangle Mask)', '绿=保留(1) · 红=屏蔽', th.green, th.panel);
    const reveal = Math.floor(p * 16) + 1;
    drawMatrix(ctx, 412, 76, 56, 22, 6, 4, 4, (r, c) => {
      const keep = isTril ? (c <= r + diag) : (c >= r + diag);
      return keep ? '1' : mVal;
    }, {
      cellStyle: (r, c) => {
        const on = (r * 4 + c) < reveal;
        const keep = isTril ? (c <= r + diag) : (c >= r + diag);
        return { fill: !on ? th.slotFill : (keep ? th.greenFill : th.roseFill), stroke: !on ? th.slotBorder : (keep ? th.green : th.rose), text: keep ? th.greenText : th.roseText, size: 10.5 };
      }
    });
    drawStageNote(ctx, `ttri 在片上生成 ${isTril ? '下三角' : '上三角'} 掩码（对角偏移 ${diag}，屏蔽值 ${mVal}），免去从 GM 搬运大掩码矩阵`, th.blueText);
  } else if (kind === 'thistogram') {
    const samples = parseIntClampedList(prm.samples, [1, 3, 1, 2, 0, 1, 3, 2], 8, 0, 3);
    const k = Math.min(samples.length, Math.floor(p * 9));
    const bins = [0, 0, 0, 0];
    for (let i = 0; i < k; i++) bins[samples[i]]++;
    const fullBins = [0, 0, 0, 0];
    samples.forEach(v => fullBins[v]++);
    const maxB = Math.max(1, ...fullBins);

    avHeader(ctx, 'pto.thistogram', `片上直方图分桶计数 · 总计数=[${fullBins.join(', ')}]`, th.violetText);
    drawMemBox(ctx, 28, 38, 270, 150, 'src 类别 ID 序列 [0..3]', '可自定义上方 8 个样本桶号', th.blue, th.panel);
    samples.forEach((v, i) => {
      const r = Math.floor(i / 4), c = i % 4;
      rrect(ctx, 48 + c * 58, 84 + r * 44, 50, 34, 6, i < k ? th.blueFill : th.panel2, i === k - 1 ? th.violet : (i < k ? th.blue : th.slotBorder), i === k - 1 ? 2 : 1.2);
      txt(ctx, `b${v}`, 73 + c * 58, 101 + r * 44, i < k ? th.blueText : th.muted, 11, 'center', '700', true);
    });
    drawArrow(ctx, 306, 114, 360, 114, th.violet, 2);
    drawMemBox(ctx, 368, 38, 362, 150, 'dst Histogram Bins [0..3]', '实时累加柱状图', th.violet, th.panel);
    bins.forEach((cnt, b) => {
      const x = 406 + b * 78;
      const bh = Math.round((cnt / maxB) * 68);
      rrect(ctx, x, 154 - bh, 52, Math.max(4, bh), 5, th.violetFill, th.violet, 1.5);
      txt(ctx, String(cnt), x + 26, 144 - bh, th.violetText, 11.5, 'center', '800', true);
      txt(ctx, `bin ${b}`, x + 26, 170, th.muted, 10, 'center', '600', true);
    });
    drawStageNote(ctx, `thistogram 最终统计结果：bin0=${fullBins[0]}, bin1=${fullBins[1]}, bin2=${fullBins[2]}, bin3=${fullBins[3]}`, th.violetText);
  } else {
    const blk = Math.max(0, Math.round(Number(prm.blockId) || 0));
    const vals = parseNumList(prm.vals, [0.5, 1.5, 2.5, 3.5, 4.5, 5.5], 6);
    avHeader(ctx, 'pto.tprint', `核内调试打印 · Block ${blk} (${prm.dtype})`, th.amberText);
    drawMemBox(ctx, 36, 44, 240, 138, `UB Tile (2×3 ${prm.dtype})`, 'Kernel 运行期触发打印', th.blue, th.panel);
    drawMatrix(ctx, 64, 88, 56, 36, 8, 2, 3, (r, c) => fmtNum(vals[r * 3 + c]), {
      cellStyle: () => ({ fill: th.blueFill, stroke: th.blue, text: th.blueText, size: 10.5 })
    });
    drawArrow(ctx, 284, 114, 362, 114, th.amber, 2);
    drawPacket(ctx, { x: 284, y: 114 }, { x: 323, y: 80 }, { x: 362, y: 114 }, p, th.amber, 'Dump');
    rrect(ctx, 370, 44, 354, 138, 10, '#131720', th.amber, 1.5);
    txt(ctx, 'Host Console / Device Print Buffer', 547, 66, '#fbbf24', 11, 'center', '700', true);
    txt(ctx, `[Block ${blk}] Tile(2x3, ${prm.dtype}):`, 392, 98, '#94a3b8', 10.5, 'left', '600', true);
    txt(ctx, `  row 0: [ ${vals.slice(0, 3).map(fmtNum).join(',  ')} ]`, 392, 122, '#7ee787', 11, 'left', '600', true);
    txt(ctx, `  row 1: [ ${vals.slice(3, 6).map(fmtNum).join(',  ')} ]`, 392, 144, '#7ee787', 11, 'left', '600', true);
    drawStageNote(ctx, `VPTO 后端通过 --vpto-bridge-policy 默认开启 print 桥接，输出 Block ${blk} 实时快照`, th.amberText);
  }
}

// =========================================================================
// 6. Type Conversion & Quantization (tcvt, tquant, tquant.mx)
// =========================================================================
function vizAvCvtQuant(ctx, t, kind, op) {
  const th = T();
  const prm = getAvVizP(op);
  const p = (t % 3.4) / 3.4;

  if (kind === 'tquant_mx') {
    const isFp4 = prm.fmt === 'mxfp4';
    const xs = parseNumList(prm.vals, [12.4, -8.1, 3.7, 0.9], 4);
    const maxAbs = Math.max(1e-6, ...xs.map(Math.abs));
    const maxElem = isFp4 ? 6 : 448;
    const expShift = Math.floor(Math.log2(maxAbs)) - (isFp4 ? 2 : 0);
    const e8m0 = Math.max(0, Math.min(254, 127 + expShift));
    const scalePow = Math.pow(2, e8m0 - 127);

    avHeader(ctx, 'pto.tquant.mx', `A5 OCP ${isFp4 ? 'MXFP4 (E2M1)' : 'MXFP8 (E4M3)'} 块量化 · E8M0=${e8m0} (2^${e8m0 - 127})`, th.violetText);
    drawMemBox(ctx, 24, 38, 224, 150, 'FP32/BF16 输入块 (32 元素)', `max|x| = ${fmtNum(maxAbs)}`, th.blue, th.panel);
    xs.forEach((v, i) => {
      rrect(ctx, 42, 82 + i * 24, 188, 19, 4, th.blueFill, th.blue, 1.1);
      txt(ctx, `sub[${i}]: peak = ${fmtNum(v)}`, 136, 91.5 + i * 24, th.blueText, 9.8, 'center', '700', true);
    });
    drawArrow(ctx, 254, 114, 326, 114, th.violet, 2);
    txt(ctx, isFp4 ? 'MXFP4' : 'MXFP8', 290, 96, th.violetText, 10, 'center', '700', true);
    drawPacket(ctx, { x: 254, y: 114 }, { x: 290, y: 76 }, { x: 326, y: 114 }, p, th.violet);

    drawMemBox(ctx, 334, 38, 196, 150, isFp4 ? 'FP4 量化数据 (4b)' : 'FP8 量化数据 (8b)', `x / 2^${e8m0 - 127} (max=${maxElem})`, th.green, th.panel);
    drawMatrix(ctx, 352, 84, 36, 36, 5, 2, 4, (r, c) => fmtNum(xs[c] / scalePow), {
      cellStyle: () => ({ fill: th.greenFill, stroke: th.green, text: th.greenText, size: 9.2 })
    });

    drawMemBox(ctx, 548, 38, 188, 150, '共享指数 (E8M0FNU)', '每 32 元素 1B 共享 2^(e-127)', th.amber, th.panel);
    rrect(ctx, 566, 88, 152, 38, 7, th.amberFill, th.amber, 1.6);
    txt(ctx, `E8M0 = ${e8m0} (2^${e8m0 - 127})`, 642, 107, th.amberText, 10.5, 'center', '800', true);
    txt(ctx, '直接喂入 ScaleL/ScaleR', 642, 148, th.muted, 9.8, 'center', '600');
    drawStageNote(ctx, `按 max|x|=${fmtNum(maxAbs)} 实时推导出共享指数 E8M0=${e8m0}（倍率 ${fmtNum(scalePow)}），零反量化衔接 tmatmul.mx`, th.violetText);
  } else if (kind === 'tquant') {
    const scale = Number.isFinite(Number(prm.scale)) ? Number(prm.scale) : 12.8;
    const zp = Math.round(Number(prm.zp) || 0);
    const isU8 = prm.dstT === 'u8';
    const lo = isU8 ? 0 : -128, hi = isU8 ? 255 : 127;
    const vals = parseNumList(prm.vals, [1.49, -2.73, 0.51, 3.88], 4);
    const out = vals.map(x => Math.max(lo, Math.min(hi, Math.round(x * scale + zp))));

    avHeader(ctx, `pto.${op.id}`, `缩放量化 · scale=${scale}, zp=${zp} → ${isU8 ? 'UINT8' : 'INT8'}`, th.tealText);
    drawMemBox(ctx, 32, 40, 232, 146, 'src (FP16/FP32)', '自定义浮点输入', th.blue, th.panel);
    vals.forEach((v, i) => {
      rrect(ctx, 54, 80 + i * 24, 188, 19, 5, th.blueFill, th.blue, 1.2);
      txt(ctx, fmtNum(v), 148, 89.5 + i * 24, th.blueText, 10.5, 'center', '700', true);
    });
    rrect(ctx, 294, 78, 168, 70, 10, th.tealFill, th.teal, 1.6);
    txt(ctx, `round(x·${scale} + ${zp})`, 378, 104, th.tealText, 10.2, 'center', '700', true);
    txt(ctx, `Clamp [${lo}, ${hi}]`, 378, 128, th.muted, 9.5, 'center', '600', true);
    drawArrow(ctx, 270, 114, 290, 114, th.teal, 2);
    drawArrow(ctx, 466, 114, 492, 114, th.green, 2);
    drawMemBox(ctx, 498, 40, 232, 146, `dst (${isU8 ? 'UINT8' : 'INT8'})`, '实时饱和量化输出', th.green, th.panel);
    out.forEach((v, i) => {
      rrect(ctx, 520, 80 + i * 24, 188, 19, 5, th.greenFill, th.green, 1.2);
      txt(ctx, String(v), 614, 89.5 + i * 24, th.greenText, 10.5, 'center', '700', true);
    });
    drawStageNote(ctx, `量化结果 = [${out.join(', ')}]（公式：clamp(round(x × ${scale} + ${zp}), ${lo}, ${hi})）`, th.tealText);
  } else {
    const vals = parseNumList(prm.vals, [1.49, -2.73, 0.51, 3.88], 4);
    const rm = prm.rm || 'RN';
    const isIntDst = prm.dstT === 'i8';
    const cvt = v => {
      if (isIntDst) {
        let q;
        if (rm === 'RZ') q = Math.trunc(v);
        else if (rm === 'FLOOR') q = Math.floor(v);
        else if (rm === 'RA') q = v >= 0 ? Math.floor(v + 0.5) : Math.ceil(v - 0.5);
        else { // RN ties-to-even
          const f = Math.floor(v), d = v - f;
          q = d > 0.5 ? f + 1 : (d < 0.5 ? f : (f % 2 === 0 ? f : f + 1));
        }
        return String(Math.max(-128, Math.min(127, q)));
      }
      if (prm.dstT === 'bf16') {
        const dv = new DataView(new ArrayBuffer(4));
        dv.setFloat32(0, v);
        let u = dv.getUint32(0);
        if (rm === 'RN') u = (u + 0x7FFF + ((u >> 16) & 1)) & 0xFFFF0000;
        else u = u & 0xFFFF0000;
        dv.setUint32(0, u);
        return fmtNum(dv.getFloat32(0));
      }
      return fmtNum(Number(v.toFixed(2)));
    };

    avHeader(ctx, `pto.${op.id}`, `类型转换 ${prm.srcT} → ${prm.dstT} · 舍入模式 ${rm}`, th.tealText);
    drawMemBox(ctx, 32, 40, 232, 146, `src (${prm.srcT})`, '源数据类型', th.blue, th.panel);
    vals.forEach((v, i) => {
      rrect(ctx, 54, 80 + i * 24, 188, 19, 5, th.blueFill, th.blue, 1.2);
      txt(ctx, fmtNum(v), 148, 89.5 + i * 24, th.blueText, 10.5, 'center', '700', true);
    });
    rrect(ctx, 294, 78, 168, 70, 10, th.tealFill, th.teal, 1.6);
    txt(ctx, `RoundMode = ${rm}`, 378, 104, th.tealText, 10.8, 'center', '700', true);
    txt(ctx, `${prm.srcT} → ${prm.dstT}`, 378, 128, th.ink, 10.5, 'center', '700', true);
    drawArrow(ctx, 270, 114, 290, 114, th.teal, 2);
    drawArrow(ctx, 466, 114, 492, 114, th.green, 2);
    drawMemBox(ctx, 498, 40, 232, 146, `dst (${prm.dstT})`, '按所选舍入模式实时转换', th.green, th.panel);
    vals.forEach((v, i) => {
      rrect(ctx, 520, 80 + i * 24, 188, 19, 5, th.greenFill, th.green, 1.2);
      txt(ctx, cvt(v), 614, 89.5 + i * 24, th.greenText, 10.5, 'center', '700', true);
    });
    drawStageNote(ctx, `${prm.srcT} → ${prm.dstT} (${rm}) 实时转换：[${vals.map(cvt).join(', ')}]；VPTO 中 f32→bf16 自然产出 lane_stride=2`, th.tealText);
  }
}

// =========================================================================
// 7. Cube Matmul & GEMV
// =========================================================================
function vizAvCube(ctx, t, isGemv, op) {
  const th = T();
  const prm = getAvVizP(op);
  const mode = (op.viz && op.viz.mode) || 'init';
  const M = prm.M || (isGemv ? '1' : '64'), K = prm.K || '64', N = prm.N || '64';
  const p = (t % 3.8) / 3.8;
  const kStep = prm.kSlice === 'auto' ? Math.floor(p * 3) : (parseInt(prm.kSlice, 10) || 0);
  const macs = Number(M) * Number(K) * Number(N);
  const isA3 = avIsA3(op);
  avHeader(ctx, `${avArchLabel(op)}pto.${op.id}`, `${isGemv ? 'GEMV' : 'Cube Matmul'} (${M}×${K}×${N}) · ${isA3 ? 'L0C 128KB · BT 1KB · EventID' : 'L0C 256KB · BT/Scale 4KB · BufID'}`, th.violetText);

  drawMemBox(ctx, 24, 38, 166, 150, isGemv ? `L0A (1×${K})` : `L0A (${M}×${K})`, 'loc=left · ZZ', th.blue, th.panel);
  drawMatrix(ctx, 42, 84, 40, isGemv ? 38 : 26, 5, isGemv ? 1 : 3, 3, (r, c) => `A${r}${c}`, {
    cellStyle: (r, c) => ({ fill: c === kStep ? th.blueFill : th.panel2, stroke: c === kStep ? th.blue : th.slotBorder, text: c === kStep ? th.blueText : th.muted, size: 9.5 })
  });

  txt(ctx, '×', 204, 114, th.violet, 18, 'center', '800');

  drawMemBox(ctx, 218, 38, 166, 150, `L0B (${K}×${N})`, 'loc=right · ZN', th.teal, th.panel);
  drawMatrix(ctx, 236, 84, 40, 26, 5, 3, 3, (r, c) => `B${r}${c}`, {
    cellStyle: (r) => ({ fill: r === kStep ? th.tealFill : th.panel2, stroke: r === kStep ? th.teal : th.slotBorder, text: r === kStep ? th.tealText : th.muted, size: 9.5 })
  });

  drawArrow(ctx, 390, 114, 426, 114, th.violet, 2);
  rrect(ctx, 432, 66, 108, 96, 10, th.violetFill, th.violet, 1.8);
  txt(ctx, 'Cube Array', 486, 94, th.violetText, 11.5, 'center', '800');
  txt(ctx, mode === 'acc' ? 'C += A·B' : (mode === 'bias' ? 'C = A·B+b' : (mode === 'mx' ? 'A·Sa × B·Sb' : 'C = A·B')), 486, 118, th.ink, 10.5, 'center', '700', true);
  txt(ctx, `K-slice ${kStep + 1}/3`, 486, 140, th.muted, 9.5, 'center', '600', true);
  drawArrow(ctx, 544, 114, 574, 114, th.green, 2);

  drawMemBox(ctx, 580, 38, 154, 150, `L0C (${M}×${N})`, `FP32 占 ${(Number(M) * Number(N) * 4 / 1024).toFixed(1)} KB`, th.green, th.panel);
  drawMatrix(ctx, 598, 84, 36, isGemv ? 38 : 26, 5, isGemv ? 1 : 3, 3, (r, c) => `C${r}${c}`, {
    cellStyle: () => ({ fill: th.greenFill, stroke: th.green, text: th.greenText, size: 9.5 })
  });
  drawStageNote(ctx, mode === 'mx' ? `A5 MX (${M}×${K}×${N})：硬件直接将 ScaleL/ScaleR 的 E8M0 块指数叠加至累加器，免反量化` : `单块 ${M}×${K}×${N} 共 ${(2 * macs / 1024).toFixed(0)}K FLOPs，L0C 占用 ${(Number(M) * Number(N) * 4 / 1024).toFixed(1)} KB`, th.violetText);
}

// =========================================================================
// 8. Sections, Sync, Barrier, BufID, SyncAll, TPipe
// =========================================================================
function vizAvSections(ctx, t, isSimt, op) {
  const th = T();
  const prm = getAvVizP(op);
  const p = (t % 3.6) / 3.6;

  if (!isSimt) {
    const activeCube = prm.focus === 'cube' ? true : (prm.focus === 'vec' ? false : p < 0.5);
    const isA3 = avIsA3(op);
    avHeader(ctx, `${avArchLabel(op)}pto.${op.id}`, `${prm.ratio} · ${isA3 ? 'A3: 192KB UB · L2G2L + FFTS+' : 'A5: 256KB UB + 32-VReg · L2L + SC'}`, th.violetText);

    rrect(ctx, 32, 42, 322, 146, 11, activeCube ? th.violetFill : th.panel, th.violet, activeCube ? 2.2 : 1.3);
    txt(ctx, 'pto.section.cube  (AIC)', 193, 66, th.violetText, 12.5, 'center', '800', true);
    txt(ctx, isA3 ? 'L1 512K · L0C 128K · BT 1K · FP 2K' : 'L1 512K · L0C 256K · BT/FP/Scale 4K', 193, 92, th.ink2, 10, 'center', '600', true);
    txt(ctx, isA3 ? 'FP16/BF16/INT8 · 无 L0C→UB 直通' : '原生 FP8/FP4/MX · FixPipe L0C→UB 直通', 193, 120, th.muted, 10, 'center', '600');
    rrect(ctx, 94, 142, 198, 28, 7, th.panel, th.violet, 1.2);
    txt(ctx, prm.ratio, 193, 156, th.violetText, 10, 'center', '700', true);

    rrect(ctx, 406, 42, 322, 146, 11, !activeCube ? th.blueFill : th.panel, th.blue, !activeCube ? 2.2 : 1.3);
    txt(ctx, `pto.section.vector  (${prm.ratio.includes('2 AIV') ? 'AIV × 2' : 'AIV × 1'})`, 567, 66, th.blueText, 12.5, 'center', '800', true);
    txt(ctx, isA3 ? 'UB 192KB · UB-to-UB SIMD (无 VReg)' : 'UB 256KB · 32×256B VReg · SIMT', 567, 92, th.ink2, 10, 'center', '600', true);
    txt(ctx, isA3 ? '跨核走 GM FIFO + FFTS+ (整核阻塞)' : '跨核走 L2L 片上直通 + SC (单流阻塞)', 567, 120, th.muted, 10, 'center', '600');
    rrect(ctx, 468, 142, 198, 28, 7, th.panel, th.blue, 1.2);
    txt(ctx, isA3 ? 'L2G2L + FFTS+ mode2' : 'L2L 直通 + SC 32 信号量', 567, 156, th.blueText, 10, 'center', '700', true);

    drawArrow(ctx, 358, 102, 402, 102, th.green, 2);
    drawArrow(ctx, 402, 130, 358, 130, th.amber, 2);
    drawStageNote(ctx, `物理核配比 ${prm.ratio}：在同一 Mix Kernel 中隔离 AIC 与 AIV 各自执行的代码段`, th.violetText);
  } else {
    const activeTid = prm.tid === 'auto' ? (Math.floor(p * 8) % 8) : (parseInt(prm.tid, 10) || 0);
    avHeader(ctx, `pto.${op.id}`, `A5 SIMT 线程域 · Warp=${prm.threads} Threads · 高亮 T${activeTid}`, th.tealText);

    drawMemBox(ctx, 32, 40, 206, 148, 'AIV Vector 域', '大块规整 256B 向量算子', th.blue, th.panel);
    txt(ctx, 'Vector Loop', 135, 116, th.blueText, 12, 'center', '700', true);
    drawArrow(ctx, 244, 114, 304, 114, th.teal, 2);
    txt(ctx, 'launch', 274, 96, th.tealText, 10, 'center', '700', true);
    drawMemBox(ctx, 312, 40, 416, 148, `A5 SIMT Grid (Warp=${prm.threads}, 展示 T0..T7)`, '共享 ≤128KB UB 作为 SIMT DCache', th.teal, th.panel);
    for (let i = 0; i < 8; i++) {
      const r = Math.floor(i / 4), c = i % 4;
      const x = 342 + c * 92, y = 84 + r * 44;
      const on = i === activeTid;
      rrect(ctx, x, y, 80, 34, 6, on ? th.tealFill : th.panel2, on ? th.teal : th.slotBorder, on ? 1.8 : 1.1);
      txt(ctx, `T${i} (tid=${i})`, x + 40, y + 17, on ? th.tealText : th.ink2, 10, 'center', '700', true);
    }
    drawStageNote(ctx, `A5 SIMT 线程域（Warp=${prm.threads}，当前观察 tid=${activeTid}），适合不规则分支与线程级 Shuffle`, th.tealText);
  }
}

function vizAvSyncFlag(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const p = (t % 3.6) / 3.6;
  const fired = p > 0.45;
  const srcP = prm.srcP || 'PIPE_MTE2';
  const dstP = prm.dstP || 'PIPE_V';
  const ev = prm.ev || 'E0';
  const srcOp = srcP === 'PIPE_MTE2' ? 'TLOAD(t0, gm)' : (srcP === 'PIPE_MTE1' ? 'TMOV(l0a, l1)' : (srcP === 'PIPE_M' ? 'TMATMUL(l0c)' : (srcP === 'PIPE_V' ? 'TADD(td, t0)' : 'TSTORE(gm, td)')));
  const dstOp = dstP === 'PIPE_V' ? 'TADD(td, t0)' : (dstP === 'PIPE_MTE3' ? 'TSTORE(gm, td)' : (dstP === 'PIPE_M' ? 'TMATMUL(l0c)' : (dstP === 'PIPE_MTE1' ? 'TMOV(l0a, l1)' : 'TLOAD(t0, gm)')));

  avHeader(ctx, 'pto.set_flag / pto.wait_flag', `${srcP} → ${dstP} (${ev}) 跨流异步同步`, th.amberText);

  rrect(ctx, 28, 44, 704, 62, 9, th.panel, th.blue, 1.3);
  txt(ctx, srcP, 82, 75, th.blueText, 10.5, 'center', '800', true);
  rrect(ctx, 144, 56, 190, 38, 7, th.blueFill, th.blue, 1.6);
  txt(ctx, srcOp, 239, 75, th.blueText, 10.8, 'center', '700', true);
  rrect(ctx, 344, 56, 128, 38, 7, th.amberFill, th.amber, 1.6);
  txt(ctx, `set_flag(${ev})`, 408, 75, th.amberText, 10.5, 'center', '700', true);

  rrect(ctx, 28, 122, 704, 62, 9, th.panel, th.green, 1.3);
  txt(ctx, dstP, 82, 153, th.greenText, 10.5, 'center', '800', true);
  rrect(ctx, 344, 134, 128, 38, 7, fired ? th.amberFill : th.roseFill, fired ? th.amber : th.rose, 1.6);
  txt(ctx, fired ? `wait(${ev}) ✓` : `wait(${ev}) ⏳`, 408, 153, fired ? th.amberText : th.roseText, 10.5, 'center', '700', true);
  rrect(ctx, 484, 134, 222, 38, 7, fired ? th.greenFill : th.slotFill, fired ? th.green : th.slotBorder, fired ? 1.8 : 1);
  txt(ctx, dstOp, 595, 153, fired ? th.greenText : th.muted, 10.8, 'center', '700', true);

  drawArrow(ctx, 408, 96, 408, 132, th.amber, 2);
  if (p >= 0.25 && p <= 0.65) drawPacket(ctx, { x: 408, y: 94 }, { x: 432, y: 114 }, { x: 408, y: 134 }, (p - 0.25) / 0.4, th.amber, ev);
  drawStageNote(ctx, `set_flag<${srcP}, ${dstP}, ${ev}> 与 wait_flag 严格配对（每对流水线共有 E0..E7 共 8 个硬件事件槽）`, th.amberText);
}

function vizAvBarrier(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const pipe = prm.pipe || 'PIPE_V';
  const p = (t % 3.2) / 3.2;
  const pass = p > 0.5;
  const isA3 = avIsA3(op);
  avHeader(ctx, `${avArchLabel(op)}pto.${op.id}`, `同流水线栅栏 (${pipe}) · ${isA3 ? 'A3 UB-to-UB 高频必插' : 'A5 VReg 融合链内可省略'}`, th.roseText);

  rrect(ctx, 36, 58, 688, 108, 11, th.panel, th.panelBorder, 1.4);
  txt(ctx, `${pipe} 指令流`, 102, 112, th.blueText, 11, 'center', '800', true);

  rrect(ctx, 174, 80, 174, 64, 8, th.blueFill, th.blue, 1.5);
  txt(ctx, pipe === 'PIPE_ALL' ? '所有前序队列指令' : 'Op 1: 写入 Tile t1', 261, 104, th.blueText, 10.8, 'center', '700', true);
  txt(ctx, `执行于 ${pipe}`, 261, 126, th.muted, 10, 'center', '600');

  rrect(ctx, 368, 68, 86, 88, 8, th.roseFill, th.rose, 2);
  txt(ctx, 'BARRIER', 411, 96, th.roseText, 10.5, 'center', '800', true);
  txt(ctx, pipe.replace('PIPE_', ''), 411, 115, th.ink, 9.5, 'center', '700', true);
  txt(ctx, pass ? 'FLUSH ✓' : 'DRAIN...', 411, 134, th.roseText, 9.5, 'center', '700', true);

  rrect(ctx, 474, 80, 224, 64, 8, pass ? th.greenFill : th.slotFill, pass ? th.green : th.slotBorder, pass ? 1.8 : 1);
  txt(ctx, pipe === 'PIPE_ALL' ? '后续全局安全指令' : 'Op 2: 读取 Tile t1', 586, 104, pass ? th.greenText : th.muted, 10.8, 'center', '700', true);
  txt(ctx, '确保 Op 1 写完后可见', 586, 126, th.muted, 10, 'center', '600');
  drawStageNote(ctx, pipe === 'PIPE_ALL' ? 'PIPE_ALL 会排空全部物理流水线，吞吐代价最高，仅用于调试或全局边界' : `pipe_barrier(${pipe}) 仅对 ${pipe} 内部同地址写后读保序，不阻塞其他独立管道`, th.roseText);
}

function vizAvBufId(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const p = (t % 4.0) / 4.0;
  const activeStage = Math.floor(p * 4) % 4;
  const heldSlot = prm.slot === 'auto' ? activeStage : (parseInt(prm.slot, 10) || 0);
  avHeader(ctx, 'pto.get_buf / pto.rls_buf', `A5 专属硬件 BufID 令牌 · 当前槽位 B${heldSlot} (${prm.depth})`, th.violetText);

  drawMemBox(ctx, 28, 38, 250, 150, `A5 硬件 BufID 池 (${prm.depth})`, '细粒度缓冲区所有权令牌', th.violet, th.panel);
  for (let i = 0; i < 8; i++) {
    const r = Math.floor(i / 4), c = i % 4;
    const x = 44 + c * 56, y = 84 + r * 44;
    const held = i === heldSlot;
    rrect(ctx, x, y, 48, 34, 6, held ? th.violetFill : th.panel2, held ? th.violet : th.slotBorder, held ? 2 : 1);
    txt(ctx, `B${i}`, x + 24, y + 17, held ? th.violetText : th.ink2, 11, 'center', '700', true);
  }

  drawMemBox(ctx, 306, 38, 426, 150, `令牌 B${heldSlot} 轮转：get_buf → 读写 → rls_buf`, '自动闭环 RAW + WAR，省去手工 Prime/Drain', th.blue, th.panel);
  const stages = [
    { name: `1. get_buf(MTE2, B${heldSlot})`, c: th.blue, f: th.blueFill },
    { name: `2. TLOAD → rls_buf(MTE2→V, B${heldSlot})`, c: th.teal, f: th.tealFill },
    { name: `3. get_buf(V, B${heldSlot}) → TADD`, c: th.green, f: th.greenFill },
    { name: `4. rls_buf(V→MTE2, B${heldSlot}) 归还`, c: th.violet, f: th.violetFill }
  ];
  stages.forEach((s, i) => {
    const hi = i === activeStage;
    rrect(ctx, 332, 76 + i * 26, 374, 21, 5, hi ? s.f : th.panel2, hi ? s.c : th.slotBorder, hi ? 1.8 : 1);
    txt(ctx, s.name, 519, 86.5 + i * 26, hi ? s.c : th.ink2, 10.5, 'center', '700', true);
  });
  drawStageNote(ctx, `令牌 B${heldSlot} 在 MTE2 与 PIPE_V 间无锁流转（A5 提供 32 个硬件 BufID，A2/A3 为 0）`, th.violetText);
}

function vizAvSyncAll(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const cores = parseInt(prm.cores, 10) || 4;
  const p = (t % 3.2) / 3.2;
  const arrived = p > 0.5;
  avHeader(ctx, 'pto.syncall', `${prm.mode} · 共 ${cores} 个 AI Core 跨核栅栏`, th.roseText);

  const showN = Math.min(4, cores);
  for (let i = 0; i < showN; i++) {
    const x = 36 + i * 176;
    const lbl = (cores > 4 && i === 3) ? `AI Core #${cores - 1}` : `AI Core #${i}`;
    rrect(ctx, x, 42, 154, 62, 9, arrived ? th.greenFill : th.blueFill, arrived ? th.green : th.blue, 1.5);
    txt(ctx, lbl, x + 77, 65, arrived ? th.greenText : th.blueText, 11.5, 'center', '700', true);
    txt(ctx, arrived ? '同步完成 ✓' : '写入 GM 中...', x + 77, 86, th.muted, 10, 'center', '600');
    drawArrow(ctx, x + 77, 106, x + 77, 134, arrived ? th.green : th.rose, 1.8);
  }
  rrect(ctx, 36, 138, 682, 46, 9, arrived ? th.greenFill : th.roseFill, arrived ? th.green : th.rose, 1.8);
  txt(ctx, arrived ? `SYNCALL RELEASED — 全部 ${cores} 核可见共享 GM` : `SYNCALL WAITING — 等待全部 ${cores} 个参与核到达栅栏`, 377, 161, arrived ? th.greenText : th.roseText, 11.5, 'center', '800', true);
  drawStageNote(ctx, `syncall (${prm.mode} · ${cores} 核)：所有参与核均须执行到栅栏，缺一核即会死锁`, th.roseText);
}

function vizAvTPipe(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const depth = parseInt(prm.depth, 10) || 4;
  const p = (t % 4.0) / 4.0;
  const animStep = prm.step === 'auto' ? (Math.floor(p * 4) % 4) : (parseInt(prm.step, 10) || 0);
  avHeader(ctx, `pto.${op.id}`, `AIC ↔ AIV 环形管道 (TPipe · Depth=${depth})`, th.greenText);

  rrect(ctx, 26, 42, 198, 144, 10, th.violetFill, th.violet, 1.6);
  txt(ctx, 'AIC (Producer)', 125, 64, th.violetText, 12, 'center', '800');
  rrect(ctx, 44, 84, 162, 38, 7, animStep === 0 ? th.violet : th.panel, th.violet, 1.4);
  txt(ctx, '1. TALLOC (申请空槽)', 125, 103, animStep === 0 ? '#fff' : th.violetText, 10, 'center', '700', true);
  rrect(ctx, 44, 132, 162, 38, 7, animStep === 1 ? th.violet : th.panel, th.violet, 1.4);
  txt(ctx, '2. TPUSH (推入数据)', 125, 151, animStep === 1 ? '#fff' : th.violetText, 10, 'center', '700', true);

  drawMemBox(ctx, 258, 42, 244, 144, `TPipe 环形队列 (Depth=${depth})`, 'A3: GM FIFO+FFTS+ · A5: L2L+SC', th.amber, th.panel);
  const showS = Math.min(4, depth);
  const sw = showS === 2 ? 96 : 46;
  const gap = showS === 2 ? 16 : 8;
  const sx0 = 258 + (244 - (showS * sw + (showS - 1) * gap)) / 2;
  for (let i = 0; i < showS; i++) {
    const x = sx0 + i * (sw + gap);
    const filled = i <= (animStep % showS);
    rrect(ctx, x, 94, sw, 56, 7, filled ? th.amberFill : th.slotFill, filled ? th.amber : th.slotBorder, 1.5);
    txt(ctx, depth > 4 && i === 3 ? `S${depth - 1}` : `S${i}`, x + sw / 2, 114, filled ? th.amberText : th.muted, 11, 'center', '700', true);
    txt(ctx, filled ? 'Full' : 'Free', x + sw / 2, 134, th.muted, 9, 'center', '600', true);
  }
  drawArrow(ctx, 228, 114, 254, 114, th.violet, 2);
  drawArrow(ctx, 506, 114, 532, 114, th.blue, 2);
  drawPacket(ctx, { x: 228, y: 114 }, { x: 380, y: 50 }, { x: 534, y: 114 }, p, th.amber, 'Tile');

  rrect(ctx, 536, 42, 198, 144, 10, th.blueFill, th.blue, 1.6);
  txt(ctx, 'AIV (Consumer)', 635, 64, th.blueText, 12, 'center', '800');
  rrect(ctx, 554, 84, 162, 38, 7, animStep === 2 ? th.blue : th.panel, th.blue, 1.4);
  txt(ctx, '3. TPOP (取出计算)', 635, 103, animStep === 2 ? '#fff' : th.blueText, 10, 'center', '700', true);
  rrect(ctx, 554, 132, 162, 38, 7, animStep === 3 ? th.blue : th.panel, th.blue, 1.4);
  txt(ctx, '4. TFREE (归还槽位)', 635, 151, animStep === 3 ? '#fff' : th.blueText, 10, 'center', '700', true);

  drawStageNote(ctx, `TPipe (Depth=${depth}) 以 TALLOC → TPUSH → TPOP → TFREE 构成跨核闭环，自动适配 A3 L2G2L 与 A5 L2L`, th.greenText);
}

// =========================================================================
// 9. Multi-card Comm (P2P, Sig, Async, URMA Gather, Collective)
// =========================================================================
function vizAvComm(ctx, t, kind, op) {
  const th = T();
  const prm = getAvVizP(op);
  const p = (t % 3.6) / 3.6;
  const dir = (op.viz && op.viz.dir) || 'put';

  if (kind === 'urma_gather') {
    const segs = parseInt(prm.segs, 10) || 3;
    const segKB = Math.round(Number(prm.segKB) || 16);
    avHeader(ctx, `pto.${op.id}`, `多段 Gather (${segs} 段 × ${segKB} KB = ${segs * segKB} KB) → 远端连续块`, th.roseText);
    drawMemBox(ctx, 24, 38, 224, 150, `Local Rank GM (${segs} 分段)`, `URMA_SGE × ${segs}`, th.blue, th.panel);
    const rh = segs >= 4 ? 20 : 24, rg = segs >= 4 ? 5 : 8;
    for (let i = 0; i < segs; i++) {
      rrect(ctx, 42, 76 + i * (rh + rg), 188, rh, 5, th.blueFill, th.blue, 1.3);
      txt(ctx, `Seg ${i}: len=${segKB}KB`, 136, 76 + i * (rh + rg) + rh / 2, th.blueText, 9.8, 'center', '700', true);
    }
    rrect(ctx, 278, 74, 198, 78, 10, th.roseFill, th.rose, 1.6);
    txt(ctx, 'URMA / SDMA Async', 377, 98, th.roseText, 11, 'center', '800', true);
    txt(ctx, `聚合 ${segs} 段共 ${segs * segKB} KB`, 377, 118, th.ink2, 9.5, 'center', '600');
    txt(ctx, 'URMA_SGE + AsyncSession', 377, 136, th.roseText, 9.5, 'center', '700', true);
    drawArrow(ctx, 252, 114, 274, 114, th.rose, 2);
    drawArrow(ctx, 480, 114, 504, 114, th.rose, 2);
    drawPacket(ctx, { x: 252, y: 114 }, { x: 377, y: 46 }, { x: 506, y: 114 }, p, th.rose, `${segs * segKB}KB`);
    drawMemBox(ctx, 510, 38, 224, 150, 'Remote Rank GM (连续区)', `总计 ${segs * segKB} KB 紧凑写出`, th.green, th.panel);
    rrect(ctx, 534, 88, 176, 68, 7, th.greenFill, th.green, 1.5);
    txt(ctx, Array.from({ length: segs }, (_, i) => `S${i}`).join(' | '), 622, 114, th.greenText, 10.5, 'center', '700', true);
    txt(ctx, `${segs * segKB} KB Compact Dst`, 622, 136, th.muted, 9.5, 'center', '600');
    drawStageNote(ctx, `单次硬件描述符聚合 ${segs} 段非连续 GM (${segs * segKB} KB) 直写远端显存，免去 CPU 参与`, th.roseText);
  } else if (kind === 'comm_coll') {
    const root = Math.max(0, Math.min(3, Math.round(Number(prm.root) || 0)));
    const mode = prm.opMode || 'Broadcast';
    avHeader(ctx, `pto.${op.id}`, `多卡集合通信 · ${mode} (Root=Rank ${root})`, th.roseText);
    const ranks = [
      { x: 64, y: 46, r: 0 }, { x: 540, y: 46, r: 1 },
      { x: 64, y: 126, r: 2 }, { x: 540, y: 126, r: 3 }
    ];
    rrect(ctx, 294, 76, 172, 68, 12, th.roseFill, th.rose, 1.8);
    txt(ctx, mode, 380, 102, th.roseText, 11.2, 'center', '800', true);
    txt(ctx, 'HCCS / RoCE Ring', 380, 124, th.muted, 10, 'center', '600', true);
    ranks.forEach((rk, i) => {
      const isRoot = rk.r === root;
      rrect(ctx, rk.x, rk.y, 156, 52, 9, isRoot ? th.blueFill : th.greenFill, isRoot ? th.blue : th.green, isRoot ? 2 : 1.4);
      txt(ctx, `Rank ${rk.r}${isRoot ? ' (Root)' : ''}`, rk.x + 78, rk.y + 26, isRoot ? th.blueText : th.greenText, 11, 'center', '700', true);
      const cx = rk.x < 300 ? rk.x + 156 : rk.x;
      const cy = rk.y + 26;
      const tx = rk.x < 300 ? 294 : 466;
      drawPacket(ctx, { x: cx, y: cy }, { x: (cx + tx) / 2, y: 110 }, { x: tx, y: 110 }, (p + i * 0.2) % 1, th.rose);
    });
    drawStageNote(ctx, `核内直接发起 ${mode}（Root=Rank ${root}），免除 Host 侧集合通信启动开销`, th.roseText);
  } else {
    const isSig = kind === 'comm_sig';
    const isAsync = kind === 'comm_async';
    const isGet = dir === 'get';
    const sr = Math.max(0, Math.round(Number(prm.srcRank) || 0));
    const dr = Math.max(0, Math.round(Number(prm.dstRank) || 1));
    const pay = Math.max(1, Math.round(Number(prm.payload) || (isSig ? 1 : 64)));
    avHeader(ctx, `pto.${op.id}`, `Rank ${sr} ${isGet ? '←' : '→'} Rank ${dr} · ${isSig ? 'Signal +' + pay : pay + ' KB'}`, th.roseText);

    drawMemBox(ctx, 32, 42, 224, 144, `Local NPU (Rank ${sr})`, isSig ? `flag_val += ${pay}` : `${pay} KB Local Staging`, th.blue, th.panel);
    txt(ctx, isSig ? `emit sig +${pay}` : (isGet ? `← 接收 ${pay} KB` : `发送 ${pay} KB →`), 144, 118, th.blueText, 11.2, 'center', '700', true);

    rrect(ctx, 294, 78, 172, 72, 10, th.roseFill, th.rose, 1.6);
    txt(ctx, isAsync ? 'AsyncSession' : (isSig ? 'Signal Channel' : 'HCCS / RDMA'), 380, 102, th.roseText, 11.5, 'center', '800', true);
    txt(ctx, isAsync ? '非阻塞返回 Event 句柄' : (isSig ? `rmt_sig += ${pay}` : `${pay} KB 直达远端 GM`), 380, 126, th.muted, 9.5, 'center', '600');

    drawMemBox(ctx, 504, 42, 224, 144, `Remote NPU (Rank ${dr})`, isSig ? '远端信号内存地址' : 'Remote GM Window', th.green, th.panel);
    txt(ctx, isSig ? `wait_ge(${pay})` : (isGet ? '← 远端源数据' : '远端目标 GM →'), 616, 118, th.greenText, 11.2, 'center', '700', true);

    if (isGet) {
      drawArrow(ctx, 500, 114, 470, 114, th.rose, 2);
      drawArrow(ctx, 290, 114, 260, 114, th.rose, 2);
      drawPacket(ctx, { x: 500, y: 114 }, { x: 380, y: 50 }, { x: 260, y: 114 }, p, th.rose, `${pay}KB`);
    } else {
      drawArrow(ctx, 260, 114, 290, 114, th.rose, 2);
      drawArrow(ctx, 470, 114, 500, 114, th.rose, 2);
      drawPacket(ctx, { x: 260, y: 114 }, { x: 380, y: 50 }, { x: 500, y: 114 }, p, th.rose, isSig ? `+${pay}` : `${pay}KB`);
    }
    drawStageNote(ctx, isSig ? `Rank ${sr} 向 Rank ${dr} 远端信号地址原子加 ${pay}，确认跨卡数据已安全落地` : `Rank ${sr} 与 Rank ${dr} 间直接经高速互联传输 ${pay} KB${isAsync ? '（异步重叠计算）' : ''}`, th.roseText);
  }
}

// =========================================================================
// 10. VMI Layer Visualizations
// =========================================================================
function vizAvVmiLoadStore(ctx, t, isStore, isCompress, op) {
  const th = T();
  const prm = getAvVizP(op);
  const p = (t % 3.4) / 3.4;
  const col = isStore ? th.green : th.violet;
  const fill = isStore ? th.greenFill : th.violetFill;

  if (isCompress) {
    const mask = parseBitList(prm.mask, [1, 0, 1, 1, 0, 1, 1, 0], 8);
    const kept = [];
    mask.forEach((m, i) => { if (m) kept.push(i); });
    avHeader(ctx, `pto.${op.id}`, `VMI 掩码压缩写回 · 保留 ${kept.length}/8 个有效通道`, col);

    drawMemBox(ctx, 26, 38, 324, 150, 'src !pto.vmi.vreg<8xf32> + mask', '可自定义上方 8 位掩码', th.violet, th.panel);
    mask.forEach((m, i) => {
      const x = 40 + i * 37;
      rrect(ctx, x, 86, 33, 56, 6, m ? th.violetFill : th.slotFill, m ? th.violet : th.slotBorder, m ? 1.6 : 1);
      txt(ctx, `v${i}`, x + 16.5, 104, m ? th.violetText : th.muted, 10, 'center', '700', true);
      txt(ctx, `m=${m}`, x + 16.5, 126, m ? th.greenText : th.roseText, 9, 'center', '700', true);
    });
    drawArrow(ctx, 358, 114, 424, 114, th.green, 2);
    drawPacket(ctx, { x: 358, y: 114 }, { x: 391, y: 78 }, { x: 424, y: 114 }, p, th.green, `×${kept.length}`);
    drawMemBox(ctx, 434, 38, 298, 150, `UB 紧密输出 (仅 ${kept.length} 个元素)`, '跳过 0 掩码，不留空洞', th.green, th.panel);
    if (kept.length === 0) {
      txt(ctx, '(全 0 掩码 · 0 元素写出)', 583, 118, th.muted, 11, 'center', '600');
    } else {
      const bw = Math.min(46, Math.floor(266 / kept.length) - 4);
      const sx = 434 + (298 - (kept.length * (bw + 4) - 4)) / 2;
      kept.forEach((k, i) => {
        rrect(ctx, sx + i * (bw + 4), 96, bw, 42, 6, th.greenFill, th.green, 1.5);
        txt(ctx, `v${k}`, sx + i * (bw + 4) + bw / 2, 117, th.greenText, 10.5, 'center', '700', true);
      });
    }
    drawStageNote(ctx, `按掩码 [${mask.join('')}] 压缩保留 ${kept.length} 个元素 [${kept.map(k => 'v' + k).join(', ')}] 连续写回 UB`, th.greenText);
    return;
  }

  const elems = parseInt(prm.elems, 10) || 128;
  const dt = prm.dtype || 'f32';
  const elemB = dt === 'f32' ? 4 : 2;
  const nReg = Math.max(1, Math.ceil((elems * elemB) / 256));
  const lanesPerReg = Math.floor(256 / elemB);
  avHeader(ctx, `pto.${op.id}`, `${elems}×${dt} (${elems * elemB}B) → 拆分为 ${nReg} 条 256B ${isStore ? 'vsts' : 'vlds'}`, col);

  const showR = Math.min(3, nReg);
  const rh = showR >= 3 ? 26 : 34, rg = showR >= 3 ? 6 : 10;
  drawMemBox(ctx, 28, 38, 250, 150, isStore ? `!pto.vmi.vreg<${elems}x${dt}>` : `UB (!pto.ptr<${dt}, vec>)`, `${nReg} × 256B 逻辑切块`, isStore ? th.violet : th.blue, th.panel);
  for (let i = 0; i < showR; i++) {
    const idx = (nReg > 3 && i === 2) ? nReg - 1 : i;
    const y = 78 + i * (rh + rg);
    rrect(ctx, 48, y, 210, rh, 6, isStore ? th.violetFill : th.blueFill, isStore ? th.violet : th.blue, 1.4);
    txt(ctx, `Chunk ${idx}: [${idx * lanesPerReg}..${(idx + 1) * lanesPerReg - 1}]`, 153, y + rh / 2, isStore ? th.violetText : th.blueText, 9.8, 'center', '700', true);
  }
  drawArrow(ctx, 286, 114, 412, 114, col, 2);
  txt(ctx, `${nReg}× pto.${isStore ? 'vsts' : 'vlds'}`, 349, 94, col, 10.5, 'center', '700', true);
  drawPacket(ctx, { x: 286, y: 114 }, { x: 349, y: 74 }, { x: 412, y: 114 }, p, col);

  drawMemBox(ctx, 420, 38, 312, 150, isStore ? `UB (!pto.ptr<${dt}, vec>)` : `物理 256B VReg × ${nReg}`, 'VMIPAT 自动切分 256B 硬件指令', isStore ? th.blue : th.violet, th.panel);
  for (let i = 0; i < showR; i++) {
    const idx = (nReg > 3 && i === 2) ? nReg - 1 : i;
    const y = 78 + i * (rh + rg);
    rrect(ctx, 442, y, 268, rh, 6, fill, col, 1.5);
    txt(ctx, isStore ? `UB[ptr + ${idx * 256}B] ← V${idx}` : `V${idx} : !pto.vreg<${lanesPerReg}x${dt}> (256B)`, 576, y + rh / 2, col, 10, 'center', '700', true);
  }
  drawStageNote(ctx, `逻辑向量 ${elems}×${dt} 共 ${elems * elemB}B，VMIPAT 自动拆成 ${nReg} 条 256B 物理 ${isStore ? 'vsts' : 'vlds'} 指令`, col);
}

function vizAvVmiLayout(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const isDeint = prm.srcLay === 'deintlv2';
  const p = (t % 3.6) / 3.6;
  const packed = p > 0.4;
  avHeader(ctx, `pto.${op.id}`, `VMIPAT 布局转换：${isDeint ? 'deinterleaved=2' : 'lane_stride=2'} → contiguous (${prm.hwOp})`, th.violetText);

  drawMemBox(ctx, 26, 38, 326, 150, isDeint ? '转换前：deinterleaved = 2 (偶/奇双 VReg)' : '转换前：lane_stride = 2 (隔槽有效)', isDeint ? 'f16→f32 extf 自然输出' : 'f32→bf16 vcvt 自然输出', th.amber, th.panel);
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 6; c++) {
      const x = 42 + c * 49, y = 84 + r * 44;
      if (isDeint) {
        const valid = c < 3;
        const lbl = r === 0 ? `e${c * 2}` : `e${c * 2 + 1}`;
        rrect(ctx, x, y, 44, 34, 5, valid ? (r === 0 ? th.blueFill : th.amberFill) : th.slotFill, valid ? (r === 0 ? th.blue : th.amber) : th.slotBorder, valid ? 1.5 : 1);
        txt(ctx, valid ? lbl : '—', x + 22, y + 17, valid ? (r === 0 ? th.blueText : th.amberText) : th.muted, 10, 'center', '700', true);
      } else {
        const valid = c % 2 === 0;
        rrect(ctx, x, y, 44, 34, 5, valid ? th.amberFill : th.slotFill, valid ? th.amber : th.slotBorder, valid ? 1.5 : 1);
        txt(ctx, valid ? `e${r * 3 + c / 2}` : '—', x + 22, y + 17, valid ? th.amberText : th.muted, 10, 'center', '700', true);
      }
    }
  }

  drawArrow(ctx, 358, 114, 424, 114, th.violet, 2);
  txt(ctx, prm.hwOp, 391, 96, th.violetText, 10.5, 'center', '700', true);
  drawPacket(ctx, { x: 358, y: 114 }, { x: 391, y: 76 }, { x: 424, y: 114 }, p, th.violet);

  drawMemBox(ctx, 434, 38, 298, 150, '转换后：#pto.vmi.layout<contiguous>', '紧密顺序排列，准备存回 UB', th.green, th.panel);
  for (let i = 0; i < 6; i++) {
    const x = 452 + i * 44;
    rrect(ctx, x, 96, 39, 44, 6, packed ? th.greenFill : th.slotFill, packed ? th.green : th.slotBorder, packed ? 1.6 : 1);
    txt(ctx, packed ? `e${i}` : '·', x + 19.5, 118, packed ? th.greenText : th.muted, 10.5, 'center', '700', true);
  }
  drawStageNote(ctx, `VMIPAT 仅在必要边界插入 ${prm.hwOp}，将 ${isDeint ? 'deinterleaved=2' : 'lane_stride=2'} 规整为 contiguous`, th.violetText);
}

function vizAvVmiMask(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const bits = parseBitList(prm.mask, [1, 1, 0, 1, 0, 0, 1, 1], 8);
  const p = (t % 3.2) / 3.2;
  const activeP = prm.preg === 'auto' ? (Math.floor(p * 7) % 7) : (parseInt(prm.preg, 10) || 0);
  const ones = bits.reduce((a, b) => a + b, 0);
  avHeader(ctx, `pto.${op.id}`, `VMI 掩码 (${ones}/8 激活) → A5 物理 P${activeP}`, th.amberText);

  drawMemBox(ctx, 32, 40, 260, 146, `逻辑掩码 0b${bits.join('')}`, `激活通道数: ${ones} / 8`, th.amber, th.panel);
  bits.forEach((b, i) => {
    const x = 46 + i * 29;
    rrect(ctx, x, 96, 25, 42, 5, b ? th.greenFill : th.roseFill, b ? th.green : th.rose, 1.3);
    txt(ctx, String(b), x + 12.5, 117, b ? th.greenText : th.roseText, 11, 'center', '800', true);
  });

  drawArrow(ctx, 300, 114, 386, 114, th.amber, 2);
  drawPacket(ctx, { x: 300, y: 114 }, { x: 343, y: 78 }, { x: 386, y: 114 }, p, th.amber, `P${activeP}`);

  drawMemBox(ctx, 396, 40, 334, 146, 'A5 物理 Predicate 寄存器 (P0..P6)', 'VPTOScheduler 控制掩码压力 ≤ 7', th.blue, th.panel);
  for (let i = 0; i < 7; i++) {
    const x = 414 + i * 43;
    const on = i === activeP;
    rrect(ctx, x, 92, 37, 50, 6, on ? th.blueFill : th.panel2, on ? th.blue : th.slotBorder, on ? 1.8 : 1);
    txt(ctx, `P${i}`, x + 18.5, 110, on ? th.blueText : th.ink2, 11, 'center', '700', true);
    txt(ctx, on ? 'use' : 'idle', x + 18.5, 130, th.muted, 8.5, 'center', '600', true);
  }
  drawStageNote(ctx, `当前掩码 [${bits.join('')}]（${ones} 个有效通道）分配至物理寄存器 P${activeP}（A5 上限 7 个）`, th.amberText);
}

function vizAvVmiBitcast(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const fval = Number.isFinite(Number(prm.fval)) ? Number(prm.fval) : 1.0;
  const buf = new ArrayBuffer(4);
  const dv = new DataView(buf);
  dv.setFloat32(0, fval, false);
  const u32 = dv.getUint32(0, false);
  const i32 = dv.getInt32(0, false);
  const hex = '0x' + u32.toString(16).toUpperCase().padStart(8, '0');
  const sign = (u32 >>> 31) & 1;
  const exp = (u32 >>> 23) & 0xFF;
  const mant = u32 & 0x7FFFFF;
  const p = (t % 3.0) / 3.0;

  avHeader(ctx, 'pto.vmi.bitcast', `IEEE-754 实时按位重解释 · ${fval}f ⇄ ${hex}`, th.tealText);

  rrect(ctx, 34, 48, 250, 132, 10, th.blueFill, th.blue, 1.5);
  txt(ctx, '!pto.vmi.vreg<64xf32>', 159, 74, th.blueText, 12, 'center', '700', true);
  txt(ctx, `${fval}f`, 159, 108, th.ink, 14, 'center', '800', true);
  txt(ctx, `S=${sign}  E=${exp} (2^${exp - 127})  M=0x${mant.toString(16).toUpperCase()}`, 159, 144, th.muted, 9.2, 'center', '600', true);

  drawArrow(ctx, 294, 114, 464, 114, th.teal, 2, true);
  txt(ctx, '0-cost bitcast (无指令)', 379, 94, th.tealText, 10.5, 'center', '700');
  drawPacket(ctx, { x: 294, y: 114 }, { x: 379, y: 114 }, { x: 464, y: 114 }, p, th.teal);

  rrect(ctx, 474, 48, 250, 132, 10, th.tealFill, th.teal, 1.5);
  txt(ctx, '!pto.vmi.vreg<64xi32>', 599, 74, th.tealText, 12, 'center', '700', true);
  txt(ctx, hex, 599, 106, th.ink, 13, 'center', '800', true);
  txt(ctx, `signed i32 = ${i32}`, 599, 142, th.tealText, 10.2, 'center', '700', true);
  drawStageNote(ctx, `零开销重解释：修改上方 f32 数值实时观测 IEEE-754 位模式 ${hex}（常用于 SoftOps 快速 exp/log）`, th.tealText);
}

function vizAvVmiWidenNarrow(ctx, t, isNarrow, op) {
  const th = T();
  const prm = getAvVizP(op);
  const pair = prm.pair || (isNarrow ? 'f32 → bf16' : 'f16 → f32');
  const p = (t % 3.6) / 3.6;
  const col = isNarrow ? th.amber : th.blue;
  avHeader(ctx, `pto.${op.id}`, `${isNarrow ? '窄化转换' : '宽化转换'} (${pair}${isNarrow ? ' · ' + prm.rm : ''})`, col);

  if (!isNarrow) {
    const srcT = pair.split(' ')[0];
    drawMemBox(ctx, 30, 56, 224, 116, `1 × 256B VReg (128×${srcT})`, `紧凑 ${srcT} 输入`, th.teal, th.panel);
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
    drawStageNote(ctx, `${pair} 硬件自然产出 deinterleaved=2 双 VReg；后续对称运算可保持此布局免重排`, th.blueText);
  } else {
    const dstT = pair.split(' ').pop();
    rrect(ctx, 30, 38, 250, 68, 9, th.blueFill, th.blue, 1.5);
    txt(ctx, 'VReg 0 (64×f32): [0..63]', 155, 72, th.blueText, 11, 'center', '700', true);
    rrect(ctx, 30, 120, 250, 68, 9, th.violetFill, th.violet, 1.5);
    txt(ctx, 'VReg 1 (64×f32): [64..127]', 155, 154, th.violetText, 11, 'center', '700', true);
    drawArrow(ctx, 286, 78, 396, 108, th.amber, 2);
    drawArrow(ctx, 286, 150, 396, 120, th.amber, 2);
    drawPacket(ctx, { x: 286, y: 78 }, { x: 340, y: 76 }, { x: 396, y: 108 }, p, th.amber, prm.rm);

    drawMemBox(ctx, 404, 42, 326, 144, `lane_stride=2 (${dstT}) → vpack → 1 VReg`, `舍入模式: ${prm.rm}`, th.amber, th.panel);
    for (let i = 0; i < 6; i++) {
      const valid = i % 2 === 0;
      rrect(ctx, 424 + i * 48, 102, 42, 42, 6, valid ? th.amberFill : th.slotFill, valid ? th.amber : th.slotBorder, 1.4);
      txt(ctx, valid ? `q${i / 2}` : 'gap', 445 + i * 48, 123, valid ? th.amberText : th.muted, 10, 'center', '700', true);
    }
    drawStageNote(ctx, `${pair} (${prm.rm}) 产出 lane_stride=2 稀疏槽位，VMIPAT 自动插 vpack 压紧成 1 个 256B VReg`, th.amberText);
  }
}

function vizAvVmiGroupOp(ctx, t, isBcast, op) {
  const th = T();
  const prm = getAvVizP(op);
  const agg = prm.agg || 'sum';
  const base = Number.isFinite(Number(prm.base)) ? Number(prm.base) : 1;
  const p = (t % 3.6) / 3.6;
  const activeGrp = Math.floor(p * 4) % 4;
  const instr = isBcast ? 'vcgbcast' : (agg === 'max' ? 'vcgmax' : (agg === 'min' ? 'vcgmin' : 'vcgadd'));
  avHeader(ctx, `pto.${op.id}`, `${isBcast ? 'VMI 组内广播' : 'VMI 组内归约'} (${instr} · base=${base})`, th.greenText);

  const grpVals = g => [0, 1, 2, 3].map(k => base + g * 4 + k);
  const reduceGrp = g => {
    const arr = grpVals(g);
    if (agg === 'max') return Math.max(...arr);
    if (agg === 'min') return Math.min(...arr);
    return arr.reduce((a, b) => a + b, 0);
  };

  drawMemBox(ctx, 26, 38, 304, 150, isBcast ? '每组 1 个标量槽 (4 groups × 1)' : '每组 4 个元素槽 (4 groups × 4)', '对应 A5 32B VCG (Vector Core Group)', th.blue, th.panel);
  for (let g = 0; g < 4; g++) {
    const y = 78 + g * 26;
    const hi = g === activeGrp;
    if (isBcast) {
      rrect(ctx, 114, y, 128, 21, 5, hi ? th.blueFill : th.panel2, hi ? th.blue : th.slotBorder, hi ? 1.8 : 1);
      txt(ctx, `G${g}: [${base + g * 10}]`, 178, y + 10.5, hi ? th.blueText : th.ink2, 10, 'center', '700', true);
    } else {
      const arr = grpVals(g);
      for (let k = 0; k < 4; k++) {
        rrect(ctx, 44 + k * 68, y, 62, 21, 5, hi ? th.blueFill : th.panel2, hi ? th.blue : th.slotBorder, hi ? 1.6 : 1);
        txt(ctx, fmtNum(arr[k]), 75 + k * 68, y + 10.5, hi ? th.blueText : th.ink2, 9.8, 'center', '700', true);
      }
    }
  }

  drawArrow(ctx, 338, 114, 418, 114, th.green, 2);
  txt(ctx, instr, 378, 94, th.greenText, 10, 'center', '700', true);
  drawPacket(ctx, { x: 338, y: 114 }, { x: 378, y: 76 }, { x: 418, y: 114 }, (p * 4) % 1, th.green);

  drawMemBox(ctx, 426, 38, 304, 150, isBcast ? '组内填满 4 个槽 (4×4)' : `每组归约结果 (${agg})`, `硬件单条 ${instr} 指令完成`, th.green, th.panel);
  for (let g = 0; g < 4; g++) {
    const y = 78 + g * 26;
    const hi = g === activeGrp;
    if (!isBcast) {
      rrect(ctx, 502, y, 152, 21, 5, hi ? th.greenFill : th.panel2, hi ? th.green : th.slotBorder, hi ? 1.8 : 1);
      txt(ctx, `G${g} → ${fmtNum(reduceGrp(g))}`, 578, y + 10.5, hi ? th.greenText : th.ink2, 10.2, 'center', '700', true);
    } else {
      for (let k = 0; k < 4; k++) {
        rrect(ctx, 444 + k * 68, y, 62, 21, 5, hi ? th.greenFill : th.panel2, hi ? th.green : th.slotBorder, hi ? 1.6 : 1);
        txt(ctx, String(base + g * 10), 475 + k * 68, y + 10.5, hi ? th.greenText : th.ink2, 10, 'center', '700', true);
      }
    }
  }
  drawStageNote(ctx, isBcast ? `vcgbcast 将每组标量 [${[0, 1, 2, 3].map(g => base + g * 10).join(', ')}] 广播填满各自 32B VCG` : `${instr} 实时归约结果 = [${[0, 1, 2, 3].map(g => fmtNum(reduceGrp(g))).join(', ')}]`, th.greenText);
}

// =========================================================================
// 11. VPTO vecscope, bridge, vreg ldst, fixpipe, ub_vec, simt_shuffle
// =========================================================================
function vizAvVptoVecScope(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const mbOn = prm.membar !== 'off';
  const p = (t % 3.6) / 3.6;
  const stage = Math.floor(p * 3);
  avHeader(ctx, prm.mode || `pto.${op.id}`, `VecScopeMemBar: ${mbOn ? 'ON (自动保序)' : 'OFF (存在 UB 冒险!)'}`, mbOn ? th.violetText : th.roseText);

  rrect(ctx, 28, 40, 160, 146, 10, stage === 0 ? th.blueFill : th.panel, th.blue, stage === 0 ? 2 : 1.3);
  txt(ctx, 'MTE2 搬入 UB', 108, 96, th.blueText, 11.5, 'center', '700');
  txt(ctx, 'mte_gm_ub', 108, 122, th.muted, 10, 'center', '600', true);

  rrect(ctx, 214, 34, 330, 158, 12, stage === 1 ? th.violetFill : th.panel, th.violet, stage === 1 ? 2 : 1.5);
  txt(ctx, `${prm.mode || 'pto.vecscope'} { ... }`, 379, 56, th.violetText, 11.5, 'center', '800', true);
  rrect(ctx, 232, 74, 294, 26, 6, mbOn ? th.roseFill : th.amberFill, mbOn ? th.rose : th.amber, 1.3);
  txt(ctx, mbOn ? 'entry: vpto.membar (MTE2 → V) ✓' : '⚠ 无入口 membar：可能读到未写完 UB', 379, 87, mbOn ? th.roseText : th.amberText, 9.6, 'center', '700', true);
  rrect(ctx, 232, 108, 294, 38, 6, th.panel, th.violet, 1.3);
  txt(ctx, 'VReg 计算域：vlds → vadd/vcvt → vsts', 379, 127, th.ink, 10, 'center', '700', true);
  rrect(ctx, 232, 154, 294, 26, 6, mbOn ? th.roseFill : th.amberFill, mbOn ? th.rose : th.amber, 1.3);
  txt(ctx, mbOn ? 'exit: vpto.membar (V → MTE3) ✓' : '⚠ 无出口 membar：MTE3 可能提前写出旧值', 379, 167, mbOn ? th.roseText : th.amberText, 9.6, 'center', '700', true);

  rrect(ctx, 570, 40, 162, 146, 10, stage === 2 ? th.greenFill : th.panel, th.green, stage === 2 ? 2 : 1.3);
  txt(ctx, 'MTE3 写回 GM', 651, 96, th.greenText, 11.5, 'center', '700');
  txt(ctx, 'mte_ub_gm', 651, 122, th.muted, 10, 'center', '600', true);

  drawArrow(ctx, 192, 114, 210, 114, th.violet, 2);
  drawArrow(ctx, 548, 114, 566, 114, th.green, 2);
  drawStageNote(ctx, mbOn ? 'VecScopeMemBar 在作用域出入口自动插入硬件内存栅栏，内部交由 VPTOScheduler 自由交错调度' : '关闭自动栅栏后，MTE2/MTE3 与 VReg 访存可能乱序交叉引发数据冒险！', mbOn ? th.violetText : th.roseText);
}

function vizAvVptoBridge(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const p = (t % 3.4) / 3.4;
  const enabled = ['pipe', 'print', 'cube'].filter(k => prm[k] === 'ON');
  avHeader(ctx, 'pto.vpto.bridge.call', `--vpto-bridge-policy=${enabled.length ? enabled.join(',') : 'none'}`, th.amberText);

  drawMemBox(ctx, 28, 42, 224, 144, 'VPTO 原生 LLVM 路径', 'Vector / VMI 走原生代码生成', th.violet, th.panel);
  txt(ctx, 'vecscope { ... }', 140, 106, th.violetText, 11, 'center', '700', true);
  txt(ctx, `已启用桥接: ${enabled.length}/3`, 140, 134, th.ink2, 10, 'center', '700');

  drawArrow(ctx, 258, 102, 344, 102, th.amber, 2);
  drawArrow(ctx, 344, 130, 258, 130, th.green, 2);
  if (enabled.length) drawPacket(ctx, { x: 258, y: 102 }, { x: 301, y: 70 }, { x: 344, y: 102 }, p, th.amber, 'ABI Call');

  drawMemBox(ctx, 352, 42, 378, 144, 'Bridge Helper (.o ← pto-isa C++ 编译)', '点击上方下拉实时切换各桥接项', th.amber, th.panel);
  const items = [
    { k: 'pipe', t: `pipe (${prm.pipe})`, d: 'TPipe / TALLOC', on: prm.pipe === 'ON' },
    { k: 'print', t: `print (${prm.print})`, d: 'tprint 调试打印', on: prm.print === 'ON' },
    { k: 'cube', t: `cube (${prm.cube})`, d: 'Cube pto-isa 桥', on: prm.cube === 'ON' }
  ];
  items.forEach((it, i) => {
    const x = 368 + i * 118;
    rrect(ctx, x, 86, 110, 78, 8, it.on ? th.greenFill : th.panel2, it.on ? th.green : th.slotBorder, it.on ? 1.8 : 1.1);
    txt(ctx, it.t, x + 55, 110, it.on ? th.greenText : th.muted, 9.8, 'center', '800', true);
    txt(ctx, it.d, x + 55, 138, th.ink2, 9, 'center', '600');
  });
  drawStageNote(ctx, `当前编译参数：--vpto-bridge-policy=${enabled.length ? enabled.join(',') : 'none'}（编译期链接桥接 Helper .o）`, th.amberText);
}

function vizAvVregLdSt(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const isSt = (op.viz && op.viz.dir) === 'st';
  const nReg = parseInt(prm.width, 10) || 1;
  const base = parseHexAddr(prm.baseHex, 0x0000);
  const vIdx = parseInt(String(prm.vreg || 'V0').replace(/^V/i, ''), 10) || 0;
  const hex = n => '0x' + n.toString(16).toUpperCase().padStart(4, '0');
  const p = (t % 3.2) / 3.2;
  const col = isSt ? th.green : th.violet;
  const fill = isSt ? th.greenFill : th.violetFill;
  const instr = isSt ? (nReg === 2 ? 'vstsx2' : 'vsts') : (nReg === 2 ? 'vldsx2' : 'vlds');
  avHeader(ctx, `pto.vpto.${instr}`, `UB@${hex(base)} ${isSt ? '←' : '→'} V${vIdx}${nReg === 2 ? '+V' + (vIdx + 1) : ''} (${nReg * 256}B)`, col);

  drawMemBox(ctx, 28, 40, 260, 146, `UB 片上内存 (base=${hex(base)})`, nReg === 2 ? '512B 连续跨两个 256B 段' : '256B 连续对齐块', th.blue, th.panel);
  for (let i = 0; i < nReg; i++) {
    rrect(ctx, 48, 88 + i * 44, 220, 34, 6, th.blueFill, th.blue, 1.4);
    txt(ctx, `UB[${hex(base + i * 256)} .. ${hex(base + (i + 1) * 256 - 1)}]`, 158, 105 + i * 44, th.blueText, 9.8, 'center', '700', true);
  }

  if (isSt) {
    drawArrow(ctx, 434, 114, 296, 114, col, 2);
    drawPacket(ctx, { x: 434, y: 114 }, { x: 365, y: 74 }, { x: 296, y: 114 }, p, col, instr);
  } else {
    drawArrow(ctx, 296, 114, 434, 114, col, 2);
    drawPacket(ctx, { x: 296, y: 114 }, { x: 365, y: 74 }, { x: 434, y: 114 }, p, col, instr);
  }

  drawMemBox(ctx, 444, 40, 286, 146, 'A5 物理向量寄存器文件 (V0..V31)', '单 VReg = 256B = 64×f32 / 128×f16', th.violet, th.panel);
  for (let i = 0; i < nReg; i++) {
    rrect(ctx, 464, 88 + i * 44, 246, 34, 6, fill, col, 1.6);
    txt(ctx, `V${Math.min(31, vIdx + i)} : !pto.vreg<256B> (${nReg === 2 ? 'Pair ' + i : 'Single'})`, 587, 105 + i * 44, col, 10.2, 'center', '700', true);
  }
  drawStageNote(ctx, `${instr} 单条指令传输 ${nReg * 256}B（UB ${hex(base)} ${isSt ? '←' : '→'} V${vIdx}${nReg === 2 ? '/V' + Math.min(31, vIdx + 1) : ''}）`, col);
}

function vizAvFixPipe(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const p = (t % 3.6) / 3.6;
  const cvt = prm.cvt || 'f32→f16';
  const reluOn = prm.relu !== 'OFF';
  const nzOn = prm.nz2nd !== 'OFF';
  avHeader(ctx, 'pto.vpto.mte_l0c_gm', `FixPipe 随路融合 · ${cvt} · ReLU=${prm.relu} · NZ→ND=${prm.nz2nd}`, th.greenText);

  drawMemBox(ctx, 24, 44, 152, 138, 'L0C Acc', 'FP32 累加结果', th.violet, th.panel);
  txt(ctx, '32×32×f32', 100, 122, th.violetText, 11, 'center', '700', true);

  rrect(ctx, 206, 44, 344, 138, 11, th.greenFill, th.green, 1.6);
  txt(ctx, 'PIPE_FIX 融合硬件流水线（零 UB 往返）', 378, 66, th.greenText, 11, 'center', '800');
  const stgs = [
    { t: '1. Quant / Cvt', d: cvt, on: !cvt.includes('直通') },
    { t: '2. Pre-ReLU', d: reluOn ? 'max(0, x)' : 'Bypass', on: reluOn },
    { t: '3. Layout', d: nzOn ? 'NZ → ND' : '保持 NZ', on: nzOn }
  ];
  const hi = Math.floor(p * 3) % 3;
  stgs.forEach((s, i) => {
    const x = 222 + i * 108;
    const active = i === hi && s.on;
    rrect(ctx, x, 88, 98, 72, 8, active ? th.green : (s.on ? th.panel : th.slotFill), s.on ? th.green : th.slotBorder, 1.4);
    txt(ctx, s.t, x + 49, 112, active ? '#fff' : (s.on ? th.greenText : th.muted), 9.8, 'center', '700');
    txt(ctx, s.d, x + 49, 136, active ? '#ecfdf5' : th.muted, 9.5, 'center', '600', true);
  });

  drawArrow(ctx, 180, 114, 202, 114, th.green, 2);
  drawArrow(ctx, 554, 114, 578, 114, th.green, 2);
  drawMemBox(ctx, 584, 44, 150, 138, 'GM Output', `${nzOn ? 'ND' : 'NZ'} · ${cvt.split('→').pop()}`, th.amber, th.panel);
  txt(ctx, '直接落盘', 659, 122, th.amberText, 11.5, 'center', '700');
  drawStageNote(ctx, `FixPipe 已启用 [${[cvt, reluOn ? 'ReLU' : null, nzOn ? 'NZ→ND' : null].filter(Boolean).join(' + ')}]，无需搬进 UB`, th.greenText);
}

function vizAvUbVec(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const lbl = (op.viz && op.viz.op) || op.id;
  const rep = Math.max(1, Math.min(4, Math.round(Number(prm.repeat) || 4)));
  const base = parseHexAddr(prm.baseHex, 0x0000);
  const hex = n => '0x' + n.toString(16).toUpperCase().padStart(4, '0');
  const p = (t % 3.2) / 3.2;
  const blk = Math.floor(p * rep) % rep;
  avHeader(ctx, `pto.${op.id}`, `A2/A3 UB-to-UB · repeat=${rep}, mask=${prm.mask} (总 ${rep * 256}B)`, th.tealText);

  drawMemBox(ctx, 28, 40, 210, 146, 'UB Src Buffers', `起始偏移 ${hex(base)}`, th.blue, th.panel);
  for (let i = 0; i < 4; i++) {
    const used = i < rep;
    rrect(ctx, 48, 82 + i * 24, 170, 19, 4, !used ? th.slotFill : (i === blk ? th.blueFill : th.panel2), !used ? th.slotBorder : (i === blk ? th.blue : th.slotBorder), 1.2);
    txt(ctx, used ? `Rep ${i}: UB[${hex(base + i * 256)}]` : `(未使用)`, 133, 91.5 + i * 24, used ? th.blueText : th.muted, 9.5, 'center', '700', true);
  }

  rrect(ctx, 268, 72, 224, 82, 10, th.tealFill, th.teal, 1.6);
  txt(ctx, 'A2/A3 Vector ALU', 380, 94, th.tealText, 11.5, 'center', '800');
  txt(ctx, `${lbl} (rep=${rep}, m=${prm.mask.split(' ')[0]})`, 380, 118, th.ink, 10.2, 'center', '700', true);
  txt(ctx, `总吞吐 ${rep * 256}B (${rep} × 256B)`, 380, 138, th.muted, 9.5, 'center', '600', true);

  drawArrow(ctx, 244, 114, 264, 114, th.teal, 2);
  drawArrow(ctx, 496, 114, 520, 114, th.green, 2);

  drawMemBox(ctx, 526, 40, 206, 146, 'UB Dst Buffer', '直接写回 UB 目标偏移', th.green, th.panel);
  for (let i = 0; i < 4; i++) {
    const used = i < rep;
    const done = used && i <= blk;
    rrect(ctx, 546, 82 + i * 24, 166, 19, 4, done ? th.greenFill : th.slotFill, done ? th.green : th.slotBorder, 1.2);
    txt(ctx, !used ? '—' : (done ? `Out[${i}] Done` : 'pending'), 629, 91.5 + i * 24, done ? th.greenText : th.muted, 9.5, 'center', '700', true);
  }
  drawStageNote(ctx, `VPTOUbOps 生成 ${lbl}（repeat=${rep}, mask=${prm.mask}），每拍吞吐 256B 直接 UB-to-UB 执行`, th.tealText);
}

function vizAvSimtShuffle(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const p = (t % 3.6) / 3.6;
  const xorMask = prm.mask === 'auto' ? (p < 0.5 ? 1 : 2) : (parseInt(prm.mask, 10) || 1);
  const vals = parseNumList(prm.vals, [1, 2, 3, 4], 4);
  avHeader(ctx, 'pto.vpto.shuffle_bfly', `A5 SIMT Warp 蝶形交换 (partner = lane ^ ${xorMask})`, th.tealText);

  for (let i = 0; i < 4; i++) {
    const x = 96 + i * 150;
    rrect(ctx, x, 46, 116, 42, 8, th.blueFill, th.blue, 1.5);
    txt(ctx, `L${i}: val=${fmtNum(vals[i])}`, x + 58, 67, th.blueText, 11, 'center', '700', true);

    const partner = i ^ xorMask;
    const px = 96 + partner * 150;
    drawArrow(ctx, x + 58, 90, px + 58, 138, i < partner ? th.teal : th.violet, 1.8);
    if (i < partner) drawPacket(ctx, { x: x + 58, y: 90 }, { x: (x + px) / 2 + 58, y: 114 }, { x: px + 58, y: 138 }, (p * 2) % 1, th.teal);

    rrect(ctx, x, 142, 116, 42, 8, th.greenFill, th.green, 1.5);
    txt(ctx, `Got L${partner} (${fmtNum(vals[partner])})`, x + 58, 163, th.greenText, 10.5, 'center', '700', true);
  }
  drawStageNote(ctx, `XOR mask=${xorMask}：Lane 0..3 收到 [${[0, 1, 2, 3].map(i => fmtNum(vals[i ^ xorMask])).join(', ')}]，寄存器直连零 UB 访存`, th.tealText);
}

// =========================================================================
// A3 INCOMPATIBILITY / FALLBACK VISUALIZER (for 17 A5-only Ops in A3 view)
// =========================================================================
function vizAvA3Unsupported(ctx, t, op) {
  const th = T();
  const prm = getAvVizP(op);
  const p = (t % 3.6) / 3.6;
  const id = op.id || '';
  const fbMap = {
    'tquant.mx': { a5: 'tquant.mx → FP8/FP4 + E8M0', a3: ['trowmax(abs)', 'tquant → INT8', '常规 L1 搬运'] },
    'tmatmul.mx': { a5: 'ScaleL/R (4KB) + Cube MX', a3: ['AIV tdequant\n→ FP16', 'MTE2 / MTE1\n→ L0A / L0B', '常规 tmatmul\n(L0C 128KB)'] },
    tgemv: { a5: '专用硬件 tgemv (1×K×N)', a3: ['M 补齐至 16 行', '走常规 tmatmul', '或 AIV 点积归约'] },
    'tgemv.mx': { a5: 'MXFP4/8 免反量化 tgemv.mx', a3: ['AIV tdequant\n解包权重', 'M=16 tmatmul\n(FP16)', '或 AIV 向量\n点积归约'] },
    'section.simt': { a5: 'A5 SIMT Warp + DCache', a3: ['section.vector\n核域执行', 'tcmp 生成\nUB 位掩码', '无分支 tsel\n掩码屏蔽'] },
    get_buf: { a5: 'A5 32-Slot BufID get_buf', a3: ['循环外 Prime\nEventID', 'wait_flag\n(E0..E7)', '显式配对\nRAW / WAR'] },
    rls_buf: { a5: 'A5 32-Slot BufID rls_buf', a3: ['生产者写完\n当前槽位', 'set_flag\n(E0..E7)', '循环后 Drain\n排空边界'] },
    talloc: { a5: 'A5 TPipe 片上 L2L 申请', a3: ['GM RingFIFO\n环形槽位', 'wait_flag_dev\n(FFTS+)', '整核 SU 暂停\n等待释放'] },
    tpush: { a5: 'FixPipe L0C→UB 直通 + SC', a3: ['tstore 写回\nGM FIFO', 'ffts_cross_core\n广播唤醒', '2× GM 往返\n(L2G2L)'] },
    tpop: { a5: 'A5 TPipe 片上直通弹出', a3: ['wait_flag_dev\n等待信号', 'MTE2 tload\n← GM FIFO', '读入 192KB\nUB 计算'] },
    tfree: { a5: 'SC 信号量单流归还槽位', a3: ['2 AIV 各自\n完成计算', 'FFTS+ 归约\n唤醒 AIC', '释放 GM\nFIFO 槽位'] },
    'comm.tput_async_gather': { a5: 'URMA_SGE 多段聚合异步直写', a3: ['循环多次\ntput_async', '或先 UB/GM\n连续打包', '再单次发出\ntput_async'] },
    tinterleave: { a5: 'A5 硬件奇偶交织指令', a3: ['tci 生成\n交织下标', 'tgather\n查表重排', '写回 192KB\nUB 缓冲'] },
    tdeinterleave: { a5: 'A5 硬件 vdintlv 拆通道', a3: ['构造偶/奇\n两份下标', '两次 tgather\n分别抽取', '分离输出\ndst0 / dst1'] },
    thistogram: { a5: 'A5 硬件直方图分桶指令', a3: ['小桶: tcmps\n+ trowsum', '大桶: PIPE_S\n标量循环', '逐元素累加\nbins 计数'] },
    trowexpandexpdif: { a5: 'VReg 单步 exp(x - rowmax)', a3: ['trowexpandsub\n(写回 UB)', 'pipe_barrier\n(PIPE_V)', 'texp 读 UB\n求指数'] },
    trandom: { a5: 'A5 硬件伪随机数生成器', a3: ['Host 预生成\n随机掩码', 'tload 搬入\n192KB UB', '或 Philox\n软件 PRNG'] }
  };
  const info = fbMap[id] || { a5: `A5 原生 pto.${id}`, a3: ['A3 无原生指令', '使用等价组合', '切 A5 看动图'] };
  const focusFb = prm.fallbackView === 'fallback';

  avHeader(ctx, `[A3 不支持] pto.${id}`, 'Ascend A5 专属硬件能力 · 下方演示 A3 兼容替代路径', th.roseText);

  if (!focusFb) {
    rrect(ctx, 24, 40, 250, 148, 10, th.roseFill, th.rose, 1.5);
    txt(ctx, '✕ Ascend A3 无此硬件单元', 149, 66, th.roseText, 11, 'center', '800');
    rrect(ctx, 38, 86, 222, 42, 7, th.panel, th.rose, 1.2);
    txt(ctx, info.a5, 149, 107, th.ink, 10, 'center', '700', true);
    txt(ctx, '仅支持 --pto-arch=a5 (dav-c310)', 149, 148, th.roseText, 9.5, 'center', '700', true);
    txt(ctx, '点右上角 [A5] 切回原生动图', 149, 168, th.muted, 9.2, 'center', '600');

    drawArrow(ctx, 280, 114, 322, 114, th.amber, 2, true);
    txt(ctx, 'A3 替代', 301, 96, th.amberText, 9.2, 'center', '800');
  }

  const rx = focusFb ? 44 : 330;
  const rw = focusFb ? 672 : 406;
  drawMemBox(ctx, rx, 40, rw, 148, 'Ascend A2/A3 兼容替代执行流 (dav-c220)', '按序等价完成同一数学 / 同步语义', th.amber, th.panel);

  const stepIdx = Math.floor(p * 3) % 3;
  const bw = focusFb ? 190 : 114;
  const gap = focusFb ? 26 : 16;
  const sx0 = rx + (rw - (3 * bw + 2 * gap)) / 2;
  info.a3.forEach((lbl, i) => {
    const x = sx0 + i * (bw + gap);
    const active = i === stepIdx;
    const lines = String(lbl).split('\n');
    rrect(ctx, x, 100, bw, 72, 8, active ? th.amberFill : th.panel2, active ? th.amber : th.slotBorder, active ? 2 : 1.2);
    txt(ctx, `Step ${i + 1}`, x + bw / 2, 116, active ? th.amberText : th.muted, 9.2, 'center', '800', true);
    if (lines.length === 1) {
      txt(ctx, lines[0], x + bw / 2, 144, active ? th.ink : th.ink2, focusFb ? 10.5 : 9.4, 'center', '700', true);
    } else {
      txt(ctx, lines[0], x + bw / 2, 136, active ? th.ink : th.ink2, focusFb ? 10.2 : 9.2, 'center', '700', true);
      txt(ctx, lines[1], x + bw / 2, 154, active ? th.amberText : th.muted, focusFb ? 9.8 : 8.8, 'center', '700', true);
    }
    if (i < 2) {
      drawArrow(ctx, x + bw + 2, 136, x + bw + gap - 2, 136, th.amber, 1.8);
    }
  });
  drawPacket(ctx, { x: sx0 + bw / 2, y: 95 }, { x: sx0 + bw + gap + bw / 2, y: 78 }, { x: sx0 + 2 * (bw + gap) + bw / 2, y: 95 }, p, th.amber);
  drawStageNote(ctx, `Ascend A2/A3 不可直接编译 pto.${id}；上述为工程等价替代流（点击上方「A5」按钮即可切回原生硬件动图）`, th.roseText);
}

// =========================================================================
// MASTER DISPATCHER
// =========================================================================
function drawAscendVptoOpViz(ctx, t, op) {
  drawGridBg(ctx, OP_VIZ_W, OP_VIZ_H);
  if (op && op.archSupported === false) {
    return vizAvA3Unsupported(ctx, t, op);
  }
  const k = (op && op.viz && op.viz.kind) || '';

  switch (k) {
    case 'view': return vizAvView(ctx, t, op);
    case 'partition': return vizAvPartition(ctx, t, op);
    case 'alloc_tile': return vizAvAllocTile(ctx, t, op);
    case 'multi_tile': return vizAvMultiTile(ctx, t, op);
    case 'subview': return vizAvSubview(ctx, t, op);
    case 'ptr_ops': return vizAvPtrOps(ctx, t, op);
    case 'tload': return vizAvDma(ctx, t, 'load', op);
    case 'tstore': return vizAvDma(ctx, t, 'store', op);
    case 'tmov_ascend': return vizAvTmovAscend(ctx, t, op);
    case 'textract': return vizAvExtractInsert(ctx, t, false, op);
    case 'tinsert': return vizAvExtractInsert(ctx, t, true, op);
    case 'tfillpad': return vizAvFillPad(ctx, t, op);
    case 'timg2col': return vizAvImg2Col(ctx, t, op);
    case 'tprefetch': return vizAvPrefetch(ctx, t, op);
    case 'mgather': return vizAvMgatherScatter(ctx, t, false, op);
    case 'mscatter': return vizAvMgatherScatter(ctx, t, true, op);
    case 'elem_bin':
    case 'vmi_eltwise': return vizAvElemBin(ctx, t, op);
    case 'elem_scalar': return vizAvElemScalar(ctx, t, op);
    case 'elem_unary': return vizAvElemUnary(ctx, t, op);
    case 'tcmp': return vizAvCmpSel(ctx, t, false, op);
    case 'tsel': return vizAvCmpSel(ctx, t, true, op);
    case 'row_reduce': return vizAvRowColReduce(ctx, t, false, op);
    case 'col_reduce': return vizAvRowColReduce(ctx, t, true, op);
    case 'row_expand': return vizAvRowColExpand(ctx, t, false, op);
    case 'col_expand': return vizAvRowColExpand(ctx, t, true, op);
    case 'ttrans': return vizAvTranspose(ctx, t, op);
    case 'treshape': return vizAvReshapeConcat(ctx, t, false, op);
    case 'tconcat': return vizAvReshapeConcat(ctx, t, true, op);
    case 'tgather': return vizAvOnChipGatherScatter(ctx, t, false, op);
    case 'tscatter': return vizAvOnChipGatherScatter(ctx, t, true, op);
    case 'tsort32': return vizAvSort(ctx, t, false, op);
    case 'tmrgsort': return vizAvSort(ctx, t, true, op);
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
    case 'sync_flag': return vizAvSyncFlag(ctx, t, op);
    case 'barrier': return vizAvBarrier(ctx, t, op);
    case 'bufid': return vizAvBufId(ctx, t, op);
    case 'syncall': return vizAvSyncAll(ctx, t, op);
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
    case 'vmi_bitcast': return vizAvVmiBitcast(ctx, t, op);
    case 'vmi_extf': return vizAvVmiWidenNarrow(ctx, t, false, op);
    case 'vmi_truncf': return vizAvVmiWidenNarrow(ctx, t, true, op);
    case 'vmi_group_reduce': return vizAvVmiGroupOp(ctx, t, false, op);
    case 'vmi_group_bcast': return vizAvVmiGroupOp(ctx, t, true, op);
    case 'vpto_vecscope': return vizAvVptoVecScope(ctx, t, op);
    case 'vpto_bridge': return vizAvVptoBridge(ctx, t, op);
    case 'vpto_vreg_ldst': return vizAvVregLdSt(ctx, t, op);
    case 'fixpipe': return vizAvFixPipe(ctx, t, op);
    case 'ub_vec': return vizAvUbVec(ctx, t, op);
    case 'simt_shuffle': return vizAvSimtShuffle(ctx, t, op);
    default: return vizAvElemBin(ctx, t, op);
  }
}
