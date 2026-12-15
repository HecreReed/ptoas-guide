// Dedicated Single-Term Glossary Detail Page Controller
// Mounted by /glossary/<slug>/index.html with <body data-root="../../" data-term-slug="<slug>">
'use strict';

function highlightTermCode(lang, raw) {
  const l = (lang || '').toLowerCase();
  const lines = String(raw || '').split('\n');
  let fn = escHtml;
  if (l === 'pto' || l === 'mlir') fn = highlightPto;
  else if (l === 'cpp' || l === 'c++') fn = highlightCpp;
  else if (l === 'python' || l === 'py') fn = highlightPython;
  else if (l === 'bash' || l === 'sh') fn = highlightBash;
  return lines.map((line, i) =>
    `<div class="code-line"><span class="ln">${i + 1}</span><span class="lc">${fn(line)}</span></div>`
  ).join('');
}

document.addEventListener('DOMContentLoaded', async () => {
  await glossaryReady;
  const slug = document.body.getAttribute('data-term-slug') || '';
  const idx = GLOSSARY_TERMS.findIndex(t => t.slug === slug);
  const term = GLOSSARY_TERMS[idx];
  if (!term) {
    document.getElementById('termDetailRoot').textContent = '未能加载当前术语，请刷新后重试。';
    initPageChrome({});
    return;
  }

  const catObj = GLOSSARY_CATEGORIES.find(c => c.id === term.cat) || { id: term.cat, label: '核心术语' };
  const catPill = CAT_PILL[term.cat] || { cls: 'pill-slate', label: '术语' };
  const prevTerm = idx > 0 ? GLOSSARY_TERMS[idx - 1] : null;
  const nextTerm = idx >= 0 && idx < GLOSSARY_TERMS.length - 1 ? GLOSSARY_TERMS[idx + 1] : null;

  // Sidebar sibling terms in the same category
  const sibWrap = document.getElementById('termSiblingsNav');
  if (sibWrap) {
    const siblings = GLOSSARY_TERMS.filter(t => t.cat === term.cat);
    sibWrap.innerHTML = siblings.map(s => `
      <a class="nav-link${s.slug === term.slug ? ' active' : ''}" href="../${s.slug}/">
        <span class="nav-num">${String(GLOSSARY_TERMS.indexOf(s) + 1).padStart(2, '0')}</span>
        <span>${escHtml(s.term)}</span>
      </a>
    `).join('');
  }

  const root = document.getElementById('termDetailRoot');
  if (root) {
    const specsRows = (term.specs || []).map(sp => `
      <tr>
        <th scope="row">${escHtml(sp.k)}</th>
        <td>${escHtml(sp.v)}</td>
      </tr>
    `).join('');

    const mechCards = (term.mechanics || []).map((m, i) => `
      <div class="term-mech-card">
        <div class="term-mech-hd">
          <span class="term-mech-idx">0${i + 1}</span>
          <h3>${escHtml(m.title)}</h3>
        </div>
        <p>${escHtml(m.body)}</p>
      </div>
    `).join('');

    const aliasesBadges = (term.aliases || []).length
      ? `<div class="term-aliases">
          <span class="term-aliases-lbl">站内识别别名：</span>
          ${term.aliases.map(a => `<code class="term-alias-chip">${escHtml(a)}</code>`).join('')}
        </div>`
      : '';

    const exampleHtml = term.example
      ? `
      <section class="chapter" id="sec-example">
        <div class="chapter-head">
          <span class="chapter-idx">03</span>
          <h2>${escHtml(term.example.title || 'IR / 代码示例')}</h2>
        </div>
        <div class="code-panel">
          <div class="code-bar">
            <div class="code-bar-left"><span class="code-dot"></span><span>${escHtml((term.example.lang || 'CODE').toUpperCase())}</span></div>
            <div class="code-bar-actions">
              <button type="button" class="code-act-btn" id="termExampleCopy">复制代码</button>
            </div>
          </div>
          <div class="code-body" id="termExampleBody">${highlightTermCode(term.example.lang, term.example.code)}</div>
        </div>
        ${term.example.caption ? `<p class="term-code-caption">${escHtml(term.example.caption)}</p>` : ''}
      </section>`
      : '';

    const pitfallsHtml = (term.pitfalls && term.pitfalls.length)
      ? `
      <section class="chapter" id="sec-pitfalls">
        <div class="chapter-head">
          <span class="chapter-idx">04</span>
          <h2>常见误区与调优要点</h2>
        </div>
        <div class="callout warn term-pitfalls-box">
          <div class="callout-title">关键注意事项</div>
          <ul class="term-pitfall-list">
            ${term.pitfalls.map(p => `<li>${escHtml(p)}</li>`).join('')}
          </ul>
        </div>
      </section>`
      : '';

    const relatedTerms = (term.related || []).map(r => GLOSSARY_BY_SLUG.get(r)).filter(Boolean);
    const relatedHtml = relatedTerms.length
      ? `
      <section class="chapter" id="sec-related">
        <div class="chapter-head">
          <span class="chapter-idx">05</span>
          <h2>关联核心术语</h2>
        </div>
        <p class="term-rel-lead">点击下方卡片直接跳转对应术语的独立详细介绍页。</p>
        <div class="term-rel-grid">
          ${relatedTerms.map(rt => {
            const rp = CAT_PILL[rt.cat] || { cls: 'pill-slate', label: '术语' };
            return `
              <a class="term-rel-card" href="../${rt.slug}/">
                <div class="term-rel-top">
                  <span class="term-rel-name">${escHtml(rt.term)}</span>
                  <span class="pill ${rp.cls}">${rp.label}</span>
                </div>
                <div class="term-rel-full">${escHtml(rt.full)}</div>
                <p class="term-rel-desc">${escHtml(rt.desc)}</p>
              </a>
            `;
          }).join('')}
        </div>
      </section>`
      : '';

    const chapterCta = term.href
      ? `<a class="cta-primary" href="../../${escHtml(term.href)}">${escHtml(term.linkLabel || '前往关联章节')} ↗</a>`
      : '';

    const pagerHtml = `
      <nav class="term-pager" aria-label="相邻术语导航">
        ${prevTerm
          ? `<a class="term-pager-btn" href="../${prevTerm.slug}/">
               <span class="term-pager-dir">← 上一个术语</span>
               <span class="term-pager-title">${escHtml(prevTerm.term)}</span>
             </a>`
          : `<div class="term-pager-btn is-disabled"><span class="term-pager-dir">已到首个词条</span><span class="term-pager-title">—</span></div>`}
        <a class="term-pager-btn is-center" href="../">
          <span class="term-pager-dir">返回总目录</span>
          <span class="term-pager-title">全部 ${GLOSSARY_TERMS.length} 条术语</span>
        </a>
        ${nextTerm
          ? `<a class="term-pager-btn is-next" href="../${nextTerm.slug}/">
               <span class="term-pager-dir">下一个术语 →</span>
               <span class="term-pager-title">${escHtml(nextTerm.term)}</span>
             </a>`
          : `<div class="term-pager-btn is-next is-disabled"><span class="term-pager-dir">已到末尾词条</span><span class="term-pager-title">—</span></div>`}
      </nav>
    `;

    root.innerHTML = `
      <nav class="term-breadcrumb" aria-label="面包屑导航">
        <a href="../../">总览</a>
        <span class="term-bc-sep">/</span>
        <a href="../">术语大全</a>
        <span class="term-bc-sep">/</span>
        <a href="../?cat=${encodeURIComponent(term.cat)}">${escHtml(catObj.label)}</a>
        <span class="term-bc-sep">/</span>
        <span class="term-bc-cur">${escHtml(term.term)}</span>
      </nav>

      <header class="hero term-hero" id="sec-overview">
        <div class="hero-inner">
          <div class="term-hero-pills">
            <span class="pill ${catPill.cls}">${catPill.label}</span>
            <span class="pill pill-slate">${escHtml(term.scope || '通用架构')}</span>
            <span class="pill pill-slate">词条 #${String(idx + 1).padStart(2, '0')} / ${GLOSSARY_TERMS.length}</span>
          </div>
          <h1>${escHtml(term.term)}</h1>
          <p class="term-hero-full">${escHtml(term.full)}</p>
          <p class="lead">${escHtml(term.desc)}</p>
          ${aliasesBadges}
          <div class="hero-actions" style="margin-bottom:0;margin-top:18px;">
            ${chapterCta}
            <a class="btn" href="../">← 返回术语大全</a>
            <button type="button" class="btn" id="termCopyLinkBtn">复制本词条链接</button>
          </div>
        </div>
      </header>

      <section class="chapter" id="sec-specs">
        <div class="chapter-head">
          <span class="chapter-idx">01</span>
          <h2>技术规格与关键属性</h2>
        </div>
        <div class="tbl-wrap term-spec-tbl">
          <table>
            <tbody>${specsRows}</tbody>
          </table>
        </div>
      </section>

      <section class="chapter" id="sec-mechanics">
        <div class="chapter-head">
          <span class="chapter-idx">02</span>
          <h2>核心机制与架构演进</h2>
        </div>
        <div class="term-mech-grid">${mechCards}</div>
      </section>

      ${exampleHtml}
      ${pitfallsHtml}
      ${relatedHtml}
      ${pagerHtml}
    `;

    guideEditButton(root.querySelector('.hero-actions'), {
      title: term.term, file: `content/terms/${term.cat}.json`, key: term.slug,
      code: ['js/page-glossary-term.js', 'js/term-linker.js']
    });
    document.getElementById('termCopyLinkBtn')?.addEventListener('click', function () {
      copyText(window.location.href, this, '✓ 已复制词条链接');
    });
    if (term.example) {
      document.getElementById('termExampleCopy')?.addEventListener('click', function () {
        copyText(term.example.code, this);
      });
    }
  }

  // Link all OTHER glossary terms inside this detail page (excluding self)
  if (typeof window.linkGlossaryTerms === 'function' && root) {
    window.linkGlossaryTerms(root, { excludeSlug: term.slug });
  }

  initPageChrome({
    skipAutoTermLink: true, // already ran with excludeSlug above
    chapters: [
      { type: 'ch', title: '01 · 技术规格与关键属性', sub: `${term.term} 的硬件/编译器核心参数表`, href: '#sec-specs' },
      { type: 'ch', title: '02 · 核心机制与架构演进', sub: '原理解析与代际对比', href: '#sec-mechanics' },
      ...(term.example ? [{ type: 'ch', title: '03 · IR / 代码示例', sub: term.example.title, href: '#sec-example' }] : []),
      ...(term.pitfalls && term.pitfalls.length ? [{ type: 'ch', title: '04 · 常见误区与调优要点', sub: '实战避坑清单', href: '#sec-pitfalls' }] : []),
      { type: 'ch', title: '05 · 关联术语', sub: '跳转相关概念知识卡片', href: '#sec-related' }
    ],
    crossPages: [
      { type: 'page', title: '返回：术语大全（全部 58 条）', sub: '检索与按分类浏览全部 AI 芯片与编译器术语', href: '../', pillCls: 'pill-green', pillText: '术语大全' },
      { type: 'page', title: '返回：总览页', sub: '昇腾 (A3/A5/VPTO) · WSE (Linx/pyCircuit) · Agentic Chip Design', href: '../../', pillCls: 'pill-slate', pillText: '总览' },
      { type: 'page', title: '昇腾 · Ascend A3 / A5 EmitC 指南', sub: 'A2/A3/A5 架构动图 · PlanMemory · InsertSync · 118 Ops', href: '../../ascend/', pillCls: 'pill-ascend', pillText: '昇腾 A3/A5' },
      { type: 'page', title: '昇腾 · Ascend VPTO 原生后端（待更新）', sub: 'VPTO 专题内容待更新，敬请期待', href: '../../vpto/', pillCls: 'pill-vpto', pillText: '待更新' },
      { type: 'page', title: '昇腾 · 分形布局（NZ / ZZ）与步长精解（A3 / A5）', sub: '5D 折叠动图 · NZ vs ZZ · C0 / Channel Split · 多核切分 stride[1]', href: '../../ascend/fractal-nz/', pillCls: 'pill-ub', pillText: 'A3 / A5 共有' },
      { type: 'page', title: '昇腾 · 多卡通信与卸载引擎精解（A3 / A5）', sub: 'AIV / SDMA / URMA / RDMA / CCU · SMMU 寻址 · A5 灵衢与片上 MS 融合', href: '../../ascend/comm/', pillCls: 'pill-ascend', pillText: 'A3 / A5 共有' },
      { type: 'page', title: '昇腾 A5 · MX 微缩放分组量化精解', sub: 'Group-of-32 · axis1 / axis0 · E8M0 & scaling · 8 组（16B）读窗', href: '../../ascend/a5/mx-quant/', pillCls: 'pill-vpto', pillText: 'A5 独有' },
      { type: 'page', external: true, title: 'WSE · Linx Backend 🔒', sub: '独立私有托管站 · GitHub OAuth 权限校验', href: LINX_PRIVATE_SITE_URL, pillCls: 'pill-linx', pillText: 'WSE 私有站' },
      { type: 'page', external: true, title: 'WSE · pyCircuit 🔒', sub: '独立私有托管站 · GitHub OAuth 权限校验（与 Linx 同门禁）', href: PYCIRCUIT_PRIVATE_SITE_URL, pillCls: 'pill-pycircuit', pillText: 'WSE 私有站' },
      { type: 'page', title: 'Agentic Chip Design（暂时入口）', sub: 'AI Agent 驱动芯片设计专题 · 内容待补充', href: '../../agentic-chip-design/', pillCls: 'pill-agentic', pillText: 'Agentic' },
      { type: 'page', title: '其他文档与资料索引', sub: 'PTOAS 186 篇原生文档在线阅读库', href: '../../docs/', pillCls: 'pill-slate', pillText: '其他文档' }
    ]
  });
});
