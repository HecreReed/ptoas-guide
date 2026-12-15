// AI Chip & Compiler Architecture Glossary Directory Controller
// Uses shared GLOSSARY_CATEGORIES, CAT_PILL, GLOSSARY_TERMS from glossary-data.js
'use strict';

function renderGlossary(activeCat, query) {
  const grid = document.getElementById('glossaryGrid');
  const countEl = document.getElementById('glossaryCount');
  const totalEl = document.getElementById('glossaryTotal');
  if (!grid) return;

  const q = (query || '').trim().toLowerCase();
  const filtered = GLOSSARY_TERMS.filter(item => {
    if (activeCat !== 'all' && item.cat !== activeCat) return false;
    if (!q) return true;
    const aliasText = (item.aliases || []).join(' ').toLowerCase();
    return (
      item.term.toLowerCase().includes(q) ||
      item.full.toLowerCase().includes(q) ||
      item.desc.toLowerCase().includes(q) ||
      (item.scope || '').toLowerCase().includes(q) ||
      aliasText.includes(q)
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
    const detailUrl = `./${item.slug}/`;
    const chapterLink = item.href
      ? `<a class="glossary-sub-link" href="../${escHtml(item.href)}">${escHtml(item.linkLabel || '相关章节')} ↗</a>`
      : '';
    return `
      <article class="glossary-card" id="term-${escHtml(item.slug)}">
        <div class="glossary-card-head">
          <div>
            <div class="glossary-term"><a class="glossary-term-link" href="${detailUrl}">${escHtml(item.term)}</a></div>
            <div class="glossary-sub">${escHtml(item.full)}</div>
          </div>
          <span class="pill ${catInfo.cls}">${catInfo.label}</span>
        </div>
        <p class="glossary-desc">${escHtml(item.desc)}</p>
        <div class="glossary-foot">
          <div class="glossary-foot-left">
            <span class="pill pill-slate">${escHtml(item.scope || '通用')}</span>
            ${chapterLink}
          </div>
          <a class="glossary-link" href="${detailUrl}">查看详解 →</a>
        </div>
      </article>
    `;
  }).join('');
}

document.addEventListener('DOMContentLoaded', async () => {
  await glossaryReady;
  const totalCount = GLOSSARY_TERMS.length;
  const kpiTotal = document.getElementById('kpiTotalTerms');
  const navBadge = document.getElementById('navGlossaryBadge');
  if (kpiTotal) kpiTotal.textContent = `${totalCount} 条`;
  if (navBadge) navBadge.textContent = String(totalCount);

  let activeCat = 'all';
  const catsEl = document.getElementById('glossaryCats');
  const inputEl = document.getElementById('glossaryInput');

  // Support ?cat=<id> query param from term breadcrumbs
  try {
    const urlCat = new URLSearchParams(window.location.search).get('cat');
    if (urlCat && GLOSSARY_CATEGORIES.some(c => c.id === urlCat)) {
      activeCat = urlCat;
    }
  } catch (_) {}

  if (catsEl) {
    catsEl.innerHTML = GLOSSARY_CATEGORIES.map(c => {
      const n = c.id === 'all' ? totalCount : GLOSSARY_TERMS.filter(t => t.cat === c.id).length;
      const isAct = c.id === activeCat;
      return `<button type="button" class="glossary-cat-btn${isAct ? ' active' : ''}" data-gcat="${c.id}" role="tab" aria-selected="${isAct}">${c.label} (${n})</button>`;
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

  renderGlossary(activeCat, '');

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
      { type: 'page', title: '昇腾 · Ascend VPTO 原生后端（待更新）', sub: 'VPTO 专题内容待更新，敬请期待', href: '../vpto/', pillCls: 'pill-vpto', pillText: '待更新' },
      { type: 'page', title: '昇腾 · 分形布局（NZ / ZZ）与步长精解（A3 / A5）', sub: '5D 折叠动图 · NZ vs ZZ · C0 / Channel Split · 多核切分 stride[1]', href: '../ascend/fractal-nz/', pillCls: 'pill-ub', pillText: 'A3 / A5 共有' },
      { type: 'page', title: '昇腾 · 多卡通信与卸载引擎精解（A3 / A5）', sub: 'AIV / SDMA / URMA / RDMA / CCU · SMMU 寻址 · A5 灵衢与片上 MS 融合', href: '../ascend/comm/', pillCls: 'pill-ascend', pillText: 'A3 / A5 共有' },
      { type: 'page', title: '昇腾 A5 · MX 微缩放分组量化精解', sub: 'Group-of-32 · axis1 / axis0 · E8M0 & scaling · 8 组（16B）读窗', href: '../ascend/a5/mx-quant/', pillCls: 'pill-vpto', pillText: 'A5 独有' },
      { type: 'page', external: true, title: 'WSE · Linx Backend 🔒', sub: '独立私有托管站 · GitHub OAuth 权限校验', href: LINX_PRIVATE_SITE_URL, pillCls: 'pill-linx', pillText: 'WSE 私有站' },
      { type: 'page', external: true, title: 'WSE · pyCircuit 🔒', sub: '独立私有托管站 · GitHub OAuth 权限校验（与 Linx 同门禁）', href: PYCIRCUIT_PRIVATE_SITE_URL, pillCls: 'pill-pycircuit', pillText: 'WSE 私有站' },
      { type: 'page', title: 'Agentic Chip Design（暂时入口）', sub: 'AI Agent 驱动芯片设计专题 · 内容待补充', href: '../agentic-chip-design/', pillCls: 'pill-agentic', pillText: 'Agentic' },
      { type: 'page', title: '其他文档与资料索引', sub: '官方标准规范、延伸阅读与扩展笔记预留区', href: '../docs/', pillCls: 'pill-slate', pillText: '其他文档' }
    ]
  });
});
