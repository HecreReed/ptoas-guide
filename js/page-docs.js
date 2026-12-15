// PTOAS Non-WSE Docs Library & Self-Contained Markdown Reader
'use strict';

let docsManifest = null;
let docById = {};
let docTextCache = {};
let currentDoc = null;
let rawMode = false;
let activeCat = 'all';
let activeLang = 'all';
let searchQuery = '';

function normalizePosix(pathStr) {
  const parts = pathStr.split('/');
  const out = [];
  for (const p of parts) {
    if (!p || p === '.') continue;
    if (p === '..') { if (out.length) out.pop(); }
    else out.push(p);
  }
  return out.join('/');
}

function resolveDocRelativePath(baseDocId, relTarget) {
  if (!relTarget) return '';
  if (/^(https?:|mailto:|#)/i.test(relTarget)) return relTarget;
  const baseDir = baseDocId.includes('/') ? baseDocId.slice(0, baseDocId.lastIndexOf('/')) : '';
  const [cleanPath] = relTarget.split('#');
  return normalizePosix(baseDir ? `${baseDir}/${cleanPath}` : cleanPath);
}

function highlightCodeBlock(lang, rawCode) {
  const l = (lang || '').toLowerCase().trim();
  const lines = rawCode.split('\n');
  let fn = null;
  if (['mlir', 'pto', 'vpto', 'vmi', 'tile', 'ssa'].includes(l)) fn = highlightPto;
  else if (['cpp', 'c++', 'c', 'cc', 'cxx', 'hpp', 'h', 'cuda'].includes(l)) fn = highlightCpp;
  else if (['py', 'python', 'ptodsl'].includes(l)) fn = highlightPython;
  else if (['sh', 'bash', 'shell', 'zsh', 'console'].includes(l)) fn = highlightBash;
  if (!fn) return escHtml(rawCode);
  return lines.map(fn).join('\n');
}

function renderInlineMd(raw, baseDocId) {
  // Stash inline code spans first so markdown chars inside code stay intact
  const codeTokens = [];
  let s = raw.replace(/`([^`\n]+)`/g, (_, code) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code>${escHtml(code)}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });

  // Stash images: ![alt](url)
  const mediaTokens = [];
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (_, alt, url) => {
    const idx = mediaTokens.length;
    let src = url;
    if (!/^https?:/i.test(url) && !url.startsWith('data:')) {
      const resolved = resolveDocRelativePath(baseDocId, url);
      src = `./content/${resolved}`;
    }
    mediaTokens.push(`<img src="${escHtml(src)}" alt="${escHtml(alt)}" loading="lazy" />`);
    return `\u0000MED${idx}\u0000`;
  });

  // Stash links: [label](url)
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (_, label, url) => {
    const idx = mediaTokens.length;
    const cleanLabel = escHtml(label);
    if (/^https?:/i.test(url)) {
      mediaTokens.push(`<a href="${escHtml(url)}" target="_blank" rel="noopener noreferrer">${cleanLabel} ↗</a>`);
    } else if (url.startsWith('#')) {
      mediaTokens.push(`<a href="${escHtml(url)}">${cleanLabel}</a>`);
    } else {
      const [filePart, hashPart] = url.split('#');
      const resolved = resolveDocRelativePath(baseDocId, filePart);
      if (docById[resolved]) {
        const anchorAttr = hashPart ? ` data-doc-anchor="${escHtml(hashPart)}"` : '';
        mediaTokens.push(`<a href="#doc=${encodeURIComponent(resolved)}" class="md-internal-link" data-open-doc="${escHtml(resolved)}"${anchorAttr}>${cleanLabel}</a>`);
      } else {
        mediaTokens.push(`<span>${cleanLabel}</span> <code style="font-size:11px;opacity:.75;">(${escHtml(url)})</code>`);
      }
    }
    return `\u0000MED${idx}\u0000`;
  });

  s = escHtml(s);
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  s = s.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>');
  s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');

  // Restore media/links & inline code (links may contain inline code tokens)
  s = s.replace(/\u0000MED(\d+)\u0000/g, (_, i) => mediaTokens[Number(i)] || '');
  s = s.replace(/\u0000CODE(\d+)\u0000/g, (_, i) => codeTokens[Number(i)] || '');
  return s;
}

function makeHeadingId(text, usedIds) {
  const base = text
    .toLowerCase()
    .replace(/[`*_~[\]()]/g, '')
    .replace(/[^\w\u4e00-\u9fff-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'section';
  let id = `md-${base}`;
  let n = 2;
  while (usedIds.has(id)) { id = `md-${base}-${n++}`; }
  usedIds.add(id);
  return id;
}

function splitTableRow(line) {
  let t = line.trim();
  if (t.startsWith('|')) t = t.slice(1);
  if (t.endsWith('|')) t = t.slice(0, -1);
  return t.split(/(?<!\\)\|/).map(cell => cell.replace(/\\\|/g, '|').trim());
}

function isTableSepLine(line) {
  const t = line.trim();
  return /^\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?$/.test(t);
}

function renderMarkdown(mdText, doc) {
  const baseDocId = doc.id;
  const codeStore = [];
  const toc = [];
  const usedIds = new Set();

  // Pure .pto source files
  if (doc.ext === 'pto') {
    const codeIdx = codeStore.length;
    codeStore.push(mdText);
    const html = `
      <h1>${escHtml(doc.title)}</h1>
      <div class="md-code-box">
        <div class="md-code-bar"><span>PTO IR</span><button type="button" class="code-act-btn" data-md-copy="${codeIdx}">复制代码</button></div>
        <pre class="md-code-pre">${highlightCodeBlock('pto', mdText)}</pre>
      </div>`;
    return { html, toc, codeStore };
  }

  const lines = mdText.replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Blank line
    if (!trimmed) { i++; continue; }

    // HTML comment line(s)
    if (trimmed.startsWith('<!--')) {
      while (i < lines.length && !lines[i].includes('-->')) i++;
      i++;
      continue;
    }

    // Fenced code block
    const fenceMatch = line.match(/^\s*(```+|~~~+)\s*([^\s`]*)/);
    if (fenceMatch) {
      const fenceChar = fenceMatch[1][0];
      const fenceLen = fenceMatch[1].length;
      const lang = fenceMatch[2] || '';
      const closeRe = new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`);
      const buf = [];
      i++;
      while (i < lines.length && !closeRe.test(lines[i])) {
        buf.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      const rawCode = buf.join('\n');
      const codeIdx = codeStore.length;
      codeStore.push(rawCode);
      const label = lang ? lang.toUpperCase() : 'CODE';
      out.push(
        `<div class="md-code-box">` +
        `<div class="md-code-bar"><span>${escHtml(label)}</span><button type="button" class="code-act-btn" data-md-copy="${codeIdx}">复制代码</button></div>` +
        `<pre class="md-code-pre">${highlightCodeBlock(lang, rawCode)}</pre>` +
        `</div>`
      );
      continue;
    }

    // Heading
    const hMatch = line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const rawTitle = hMatch[2].trim();
      const hid = makeHeadingId(rawTitle, usedIds);
      if (level === 2 || level === 3) {
        const plainTitle = rawTitle.replace(/`([^`]+)`/g, '$1').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*_]/g, '');
        toc.push({ level, id: hid, text: plainTitle });
      }
      out.push(`<h${level} id="${hid}">${renderInlineMd(rawTitle, baseDocId)}</h${level}>`);
      i++;
      continue;
    }

    // Horizontal rule
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out.push('<hr />');
      i++;
      continue;
    }

    // GFM Table
    if (line.includes('|') && i + 1 < lines.length && isTableSepLine(lines[i + 1])) {
      const headers = splitTableRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      const thead = `<thead><tr>${headers.map(h => `<th>${renderInlineMd(h, baseDocId)}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${rows.map(r => `<tr>${headers.map((_, ci) => `<td>${renderInlineMd(r[ci] || '', baseDocId)}</td>`).join('')}</tr>`).join('')}</tbody>`;
      out.push(`<div class="tbl-wrap"><table>${thead}${tbody}</table></div>`);
      continue;
    }

    // Blockquote
    if (/^\s*>/.test(line)) {
      const qLines = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        qLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      const inner = qLines.join('\n').split(/\n\s*\n/).map(p => `<p>${renderInlineMd(p.replace(/\n/g, ' '), baseDocId)}</p>`).join('');
      out.push(`<blockquote>${inner}</blockquote>`);
      continue;
    }

    // Unordered or Ordered List
    const ulMatch = line.match(/^(\s*)[-*+]\s+(.*)$/);
    const olMatch = line.match(/^(\s*)\d+[.)]\s+(.*)$/);
    if (ulMatch || olMatch) {
      const isOl = Boolean(olMatch);
      const tag = isOl ? 'ol' : 'ul';
      const items = [];
      while (i < lines.length) {
        const cur = lines[i];
        const m = isOl ? cur.match(/^(\s*)\d+[.)]\s+(.*)$/) : cur.match(/^(\s*)[-*+]\s+(.*)$/);
        if (m) {
          items.push({ indent: m[1].length, text: m[2] });
          i++;
        } else if (cur.trim() && /^\s{2,}/.test(cur) && items.length && !cur.trim().startsWith('```')) {
          // Continuation line of list item
          items[items.length - 1].text += ' ' + cur.trim();
          i++;
        } else {
          break;
        }
      }
      const baseIndent = Math.min(...items.map(it => it.indent));
      const liHtml = items.map(it => {
        const extraPad = it.indent > baseIndent ? ` style="margin-left:${Math.min(36, (it.indent - baseIndent) * 8)}px;"` : '';
        return `<li${extraPad}>${renderInlineMd(it.text, baseDocId)}</li>`;
      }).join('');
      out.push(`<${tag}>${liHtml}</${tag}>`);
      continue;
    }

    // Paragraph (consume until blank line or block starter)
    const pLines = [];
    while (i < lines.length) {
      const cur = lines[i];
      if (!cur.trim()) break;
      if (/^\s*(```|~~~|#{1,6}\s|>|[-*+]\s|\d+[.)]\s)/.test(cur)) break;
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(cur)) break;
      if (cur.includes('|') && i + 1 < lines.length && isTableSepLine(lines[i + 1])) break;
      pLines.push(cur.trim());
      i++;
    }
    if (pLines.length) {
      out.push(`<p>${renderInlineMd(pLines.join(' '), baseDocId)}</p>`);
    } else {
      i++;
    }
  }

  return { html: out.join('\n'), toc, codeStore };
}

function getFilteredDocs() {
  if (!docsManifest) return [];
  const q = searchQuery.trim().toLowerCase();
  return docsManifest.docs.filter(d => {
    if (activeCat !== 'all' && d.cat !== activeCat) return false;
    if (activeLang !== 'all' && d.lang !== activeLang) return false;
    if (!q) return true;
    return (
      d.title.toLowerCase().includes(q) ||
      d.id.toLowerCase().includes(q) ||
      d.summary.toLowerCase().includes(q)
    );
  });
}

function renderDocList() {
  const listEl = document.getElementById('docsLibList');
  const countEl = document.getElementById('docsMatchCount');
  const totalEl = document.getElementById('docsTotalCount');
  if (!listEl || !docsManifest) return;

  const filtered = getFilteredDocs();
  if (totalEl) totalEl.textContent = String(docsManifest.totalDocs);
  if (countEl) countEl.textContent = String(filtered.length);

  if (filtered.length === 0) {
    listEl.innerHTML = `<div style="padding:24px 12px;text-align:center;color:var(--muted);font-size:13px;">没有匹配的文档，请尝试其他关键词或切换分类。</div>`;
    return;
  }

  const catLabels = {};
  docsManifest.categories.forEach(c => { catLabels[c.id] = c.label; });

  const grouped = [];
  const seen = new Map();
  for (const d of filtered) {
    if (!seen.has(d.cat)) {
      const grp = { cat: d.cat, label: catLabels[d.cat] || d.cat, items: [] };
      seen.set(d.cat, grp);
      grouped.push(grp);
    }
    seen.get(d.cat).items.push(d);
  }

  listEl.innerHTML = grouped.map(g => {
    const rows = g.items.map(d => {
      const isCur = currentDoc && currentDoc.id === d.id;
      const shortPath = d.id.replace(/^docs\//, '').replace(/^ptodsl\/docs\//, 'ptodsl/');
      const badge = d.lang === 'zh' ? 'ZH' : `${d.sizeKb}K`;
      return `<button type="button" class="doc-choice" data-doc-id="${escHtml(d.id)}"${isCur ? ' aria-current="true"' : ''}>
        <div class="doc-choice-top">
          <span class="doc-choice-title">${escHtml(d.title)}</span>
          <span class="doc-choice-tag">${badge}</span>
        </div>
        <div class="doc-choice-path">${escHtml(shortPath)}</div>
      </button>`;
    }).join('');
    return `<div class="op-group-hd">${escHtml(g.label)}<span>${g.items.length}</span></div>${rows}`;
  }).join('');

  listEl.querySelectorAll('.doc-choice').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-doc-id');
      if (id) openDoc(id, { updateHash: true, scrollReaderTop: true });
    });
  });
}

function renderCurrentDocBody(rawText) {
  const bodyEl = document.getElementById('docReaderBody');
  const tocWrap = document.getElementById('docReaderToc');
  const toggleBtn = document.getElementById('docRawToggle');
  if (!bodyEl || !currentDoc) return;

  if (toggleBtn) toggleBtn.textContent = rawMode ? '渲染视图' : '查看源码';

  if (rawMode) {
    if (tocWrap) tocWrap.style.display = 'none';
    bodyEl.innerHTML = `<pre class="md-raw-pre">${escHtml(rawText)}</pre>`;
    return;
  }

  const { html, toc, codeStore } = renderMarkdown(rawText, currentDoc);
  if (tocWrap) {
    if (toc.length >= 2) {
      tocWrap.style.display = '';
      tocWrap.innerHTML = `<details class="docs-toc" open>
        <summary>本篇目录（${toc.length} 节）</summary>
        <ul class="docs-toc-list">${toc.map(t => `<li class="toc-h${t.level}"><a href="#${t.id}">${escHtml(t.text)}</a></li>`).join('')}</ul>
      </details>`;
    } else {
      tocWrap.style.display = 'none';
      tocWrap.innerHTML = '';
    }
  }

  bodyEl.innerHTML = `<div class="md-body">${html}</div>`;

  // Wire code-block copy buttons
  bodyEl.querySelectorAll('[data-md-copy]').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-md-copy'));
      copyText(codeStore[idx] || '', btn);
    });
  });

  // Wire relative internal .md doc links
  bodyEl.querySelectorAll('a[data-open-doc]').forEach(a => {
    a.addEventListener('click', e => {
      e.preventDefault();
      const targetId = a.getAttribute('data-open-doc');
      if (targetId && docById[targetId]) {
        openDoc(targetId, { updateHash: true, scrollReaderTop: true });
      }
    });
  });

  // Auto-link glossary terms in rendered Markdown prose
  if (typeof window.linkGlossaryTerms === 'function') {
    const mdRoot = bodyEl.querySelector('.md-body');
    if (mdRoot) window.linkGlossaryTerms(mdRoot);
  }
}

async function openDoc(docId, opts = {}) {
  const doc = docById[docId];
  if (!doc) return;
  currentDoc = doc;
  const actions = document.querySelector('.docs-reader-actions');
  actions?.querySelector('.guide-edit')?.remove();
  guideEditButton(actions, {
    title: doc.title, file: 'docs/' + doc.path,
    url: '#doc=' + encodeURIComponent(doc.id), code: ['js/page-docs.js']
  });

  // Update active state in list without full re-render if possible
  const listEl = document.getElementById('docsLibList');
  if (listEl) {
    listEl.querySelectorAll('.doc-choice').forEach(btn => {
      const active = btn.getAttribute('data-doc-id') === doc.id;
      if (active) btn.setAttribute('aria-current', 'true');
      else btn.removeAttribute('aria-current');
    });
  }

  // Update reader header metadata
  const catObj = docsManifest.categories.find(c => c.id === doc.cat);
  const catPill = document.getElementById('docReaderCat');
  const sizePill = document.getElementById('docReaderSize');
  const pathEl = document.getElementById('docReaderPath');
  if (catPill) catPill.textContent = catObj ? catObj.label : doc.cat;
  if (sizePill) sizePill.textContent = `${doc.sizeKb} KB · ${doc.ext.toUpperCase()}`;
  if (pathEl) pathEl.textContent = doc.id;

  if (opts.updateHash) {
    const newHash = `#doc=${encodeURIComponent(doc.id)}`;
    if (window.location.hash !== newHash) {
      history.replaceState(null, '', newHash);
    }
  }

  const bodyEl = document.getElementById('docReaderBody');
  if (!docTextCache[doc.id]) {
    if (bodyEl) bodyEl.innerHTML = `<div style="padding:36px 0;text-align:center;color:var(--muted);font-size:13.5px;">正在加载文档 <code>${escHtml(doc.id)}</code>…</div>`;
    try {
      const resp = await fetch(`./${doc.path}`, { cache: 'no-cache' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      docTextCache[doc.id] = await resp.text();
    } catch (err) {
      if (bodyEl) bodyEl.innerHTML = `<div class="callout warn"><div class="callout-title">文档加载失败</div><p>无法读取 <code>${escHtml(doc.path)}</code>（${escHtml(String(err.message || err))}）。</p></div>`;
      return;
    }
  }

  // Only render if this is still the latest selected doc
  if (currentDoc && currentDoc.id === doc.id) {
    renderCurrentDocBody(docTextCache[doc.id]);
    if (opts.scrollReaderTop) {
      const card = document.getElementById('sec-ptoas-docs');
      if (card && card.getBoundingClientRect().top < -20) {
        card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }
}

function initDocsSplitter() {
  const wb = document.getElementById('docsWorkbench');
  const handle = document.getElementById('docsSplitter');
  if (!wb || !handle) return;

  const storageKey = 'ptoas-docs-lib-left-px';
  const defaultPx = 320;
  const clampPx = px => {
    const maxW = Math.min(540, Math.max(300, wb.getBoundingClientRect().width * 0.46));
    return Math.max(220, Math.min(maxW, px));
  };
  let curPx = defaultPx;
  const applyPx = (px, persist) => {
    curPx = clampPx(px);
    wb.style.setProperty('--docs-left', `${Math.round(curPx)}px`);
    if (persist) { try { localStorage.setItem(storageKey, String(Math.round(curPx))); } catch (_) {} }
  };
  try {
    const saved = parseFloat(localStorage.getItem(storageKey));
    if (!Number.isNaN(saved) && saved >= 200) applyPx(saved, false);
  } catch (_) {}

  let dragging = false;
  let pid = null;
  handle.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    dragging = true;
    pid = e.pointerId;
    wb.classList.add('is-dragging');
    document.body.classList.add('sim-resizing');
    try { handle.setPointerCapture(pid); } catch (_) {}
  });
  handle.addEventListener('pointermove', e => {
    if (!dragging || (pid !== null && e.pointerId !== pid)) return;
    const rect = wb.getBoundingClientRect();
    applyPx(e.clientX - rect.left, false);
  });
  const stop = e => {
    if (!dragging) return;
    if (pid !== null && e && e.pointerId !== undefined && e.pointerId !== pid) return;
    dragging = false;
    wb.classList.remove('is-dragging');
    document.body.classList.remove('sim-resizing');
    try { if (pid !== null && handle.hasPointerCapture(pid)) handle.releasePointerCapture(pid); } catch (_) {}
    pid = null;
    applyPx(curPx, true);
  };
  handle.addEventListener('pointerup', stop);
  handle.addEventListener('pointercancel', stop);
  handle.addEventListener('dblclick', () => applyPx(defaultPx, true));
}

function getHashDocId() {
  const h = window.location.hash || '';
  const m = h.match(/^#doc=(.+)$/);
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch (_) { return m[1]; }
}

document.addEventListener('DOMContentLoaded', async () => {
  initDocsSplitter();

  // Wire Reader action buttons
  document.getElementById('docRawToggle')?.addEventListener('click', () => {
    if (!currentDoc || !docTextCache[currentDoc.id]) return;
    rawMode = !rawMode;
    renderCurrentDocBody(docTextCache[currentDoc.id]);
  });
  document.getElementById('docCopyRaw')?.addEventListener('click', function () {
    if (!currentDoc || !docTextCache[currentDoc.id]) return;
    copyText(docTextCache[currentDoc.id], this);
  });
  document.getElementById('docCopyLink')?.addEventListener('click', function () {
    if (!currentDoc) return;
    const url = `${window.location.origin}${window.location.pathname}#doc=${encodeURIComponent(currentDoc.id)}`;
    copyText(url, this);
  });

  // Search & Language filters
  const searchInput = document.getElementById('docsSearchInput');
  searchInput?.addEventListener('input', () => {
    searchQuery = searchInput.value;
    renderDocList();
  });
  document.querySelectorAll('[data-doc-lang]').forEach(btn => {
    btn.addEventListener('click', () => {
      activeLang = btn.getAttribute('data-doc-lang') || 'all';
      document.querySelectorAll('[data-doc-lang]').forEach(b => b.classList.toggle('active', b === btn));
      renderDocList();
    });
  });

  // Load manifest
  try {
    const resp = await fetch('./manifest.json?v=20261207i');
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    docsManifest = await resp.json();
  } catch (err) {
    const bodyEl = document.getElementById('docReaderBody');
    if (bodyEl) bodyEl.innerHTML = `<div class="callout warn"><div class="callout-title">文档目录索引加载失败</div><p>${escHtml(String(err.message || err))}</p></div>`;
    return;
  }

  docById = {};
  docsManifest.docs.forEach(d => { docById[d.id] = d; });

  // Update Hero KPIs & sidebar badge
  const kpiDocs = document.getElementById('kpiDocsCount');
  const kpiCats = document.getElementById('kpiCatsCount');
  const navBadge = document.getElementById('navDocsBadge');
  if (kpiDocs) kpiDocs.textContent = `${docsManifest.totalDocs} 篇`;
  if (kpiCats) kpiCats.textContent = `${docsManifest.categories.length} 大分类`;
  if (navBadge) navBadge.textContent = String(docsManifest.totalDocs);

  // Build Category Pills
  const catsEl = document.getElementById('docsCats');
  if (catsEl) {
    const pills = [
      { id: 'all', label: '全部文档', count: docsManifest.totalDocs },
      ...docsManifest.categories
    ];
    catsEl.innerHTML = pills.map(c =>
      `<button type="button" class="glossary-cat-btn${c.id === 'all' ? ' active' : ''}" data-dcat="${c.id}">${escHtml(c.label)} (${c.count})</button>`
    ).join('');
    catsEl.querySelectorAll('.glossary-cat-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        activeCat = btn.getAttribute('data-dcat') || 'all';
        catsEl.querySelectorAll('.glossary-cat-btn').forEach(b => b.classList.toggle('active', b === btn));
        renderDocList();
      });
    });
  }

  // Initial document selection
  const hashId = getHashDocId();
  const defaultId = (hashId && docById[hashId])
    ? hashId
    : (docById['docs/zh/tileop/overview/what_is_ptoas.md']
        ? 'docs/zh/tileop/overview/what_is_ptoas.md'
        : docsManifest.docs[0]?.id);

  renderDocList();
  if (defaultId) openDoc(defaultId, { updateHash: false, scrollReaderTop: false });

  window.addEventListener('hashchange', () => {
    const id = getHashDocId();
    if (id && docById[id] && (!currentDoc || currentDoc.id !== id)) {
      openDoc(id, { updateHash: false, scrollReaderTop: false });
    }
  });

  // Register Cmd+K chrome including top-level chapters + all 186 docs searchable via crossPages? Keep Cmd+K crisp with chapters + cross-pages!
  initPageChrome({
    chapters: [
      { type: 'ch', title: '01 · PTOAS 文档库（186 篇 · 非 WSE）', sub: '中文指南 · PTODSL · Tile Op / Micro / VMI ISA · 架构设计文档在线阅读', href: '#sec-ptoas-docs' },
      { type: 'ch', title: '02 · 官方标准与开源工具链参考', sub: 'MLIR · LLVM 19 · OCP MX v1.0 · FlashAttention 论文', href: '#sec-refs' },
      { type: 'ch', title: '03 · 站内专题与速查入口', sub: '昇腾指南与术语大全快捷直达', href: '#sec-internal' }
    ],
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
      { type: 'page', title: '术语大全（58 条核心词条）', sub: '硬件存储 · 计算微架构 · 同步流水线 · 编译器 IR · 微缩放量化', href: '../glossary/', pillCls: 'pill-green', pillText: '术语大全' }
    ]
  });
});
