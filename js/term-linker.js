// Cross-site Glossary Term Auto-Linker & Floating Preview Tooltip
// Highlights glossary terms in blue (<a class="term-ref">) across prose and jumps to /glossary/<slug>/
'use strict';

(function () {
  if (typeof GLOSSARY_TERMS === 'undefined' || !Array.isArray(GLOSSARY_TERMS)) return;

  function detectRootPrefix() {
    const attr = document.body && document.body.getAttribute('data-root');
    if (attr) return attr.endsWith('/') ? attr : attr + '/';
    const cssLink = document.querySelector('link[rel="stylesheet"][href*="styles.css"]');
    if (cssLink) {
      const href = cssLink.getAttribute('href') || '';
      const idx = href.indexOf('styles.css');
      if (idx >= 0) return href.slice(0, idx) || './';
    }
    return './';
  }

  function escapeRegex(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // Build sorted alias lookup (longest first)
  const aliasEntries = [];
  const exactAliasMap = new Map();
  for (const term of GLOSSARY_TERMS) {
    const list = Array.isArray(term.aliases) && term.aliases.length ? term.aliases : [term.term];
    for (const raw of list) {
      const alias = String(raw || '').trim();
      if (!alias) continue;
      if (!exactAliasMap.has(alias)) {
        exactAliasMap.set(alias, term);
        aliasEntries.push({ alias, term });
      }
    }
  }
  aliasEntries.sort((a, b) => b.alias.length - a.alias.length);

  const combinedRe = aliasEntries.length
    ? new RegExp(aliasEntries.map(e => escapeRegex(e.alias)).join('|'), 'g')
    : null;

  const isWordChar = ch => Boolean(ch && /[A-Za-z0-9_]/.test(ch));
  const isIdentPrefixChar = ch => Boolean(ch && /[A-Za-z0-9_.%$@#-]/.test(ch));

  const SKIP_TAGS = new Set([
    'A', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'SCRIPT', 'STYLE',
    'NOSCRIPT', 'PRE', 'CANVAS', 'SVG', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
    'KBD', 'OPTION', 'LABEL', 'CODE', 'IFRAME', 'VIDEO', 'AUDIO'
  ]);

  const SKIP_SELECTOR = [
    '.code-panel', '.code-body', '.md-code-box', '.md-code-pre', '.md-raw-pre',
    '.sim-ir', '.sim-code', '.lab-line', '.op-choice', '.op-viz-params',
    '.op-viz-bar', '.sidebar', '.cmd-overlay', '.hero-eyebrow', '.kpi-val',
    '.glossary-card', '.glossary-toolbar', '.term-breadcrumb', '.term-aliases',
    '.term-rel-grid', '.term-pager', '.term-tooltip', '.no-term-link', '.pill',
    '.op-group-hd', '.op-meta-row', '.term-hero-pills', '.doc-choice', '.nav-tree-wrap'
  ].join(',');

  function shouldSkipElement(el) {
    if (!el || el.nodeType !== 1) return true;
    if (SKIP_TAGS.has(el.tagName)) return true;
    if (el.closest && el.closest(SKIP_SELECTOR)) return true;
    return false;
  }

  function makeTermAnchor(text, term, rootPrefix, extraCls) {
    const a = document.createElement('a');
    a.className = extraCls ? `term-ref ${extraCls}` : 'term-ref';
    a.href = `${rootPrefix}glossary/${term.slug}/`;
    a.setAttribute('data-term-slug', term.slug);
    a.textContent = text;
    return a;
  }

  function linkTextNode(textNode, rootPrefix, excludeSlug) {
    if (!combinedRe) return;
    const text = textNode.nodeValue;
    if (!text || text.trim().length < 2) return;

    combinedRe.lastIndex = 0;
    let match;
    let lastIndex = 0;
    let frag = null;

    while ((match = combinedRe.exec(text)) !== null) {
      const matchedStr = match[0];
      const start = match.index;
      const end = start + matchedStr.length;
      const term = exactAliasMap.get(matchedStr);
      if (!term || (excludeSlug && term.slug === excludeSlug)) continue;

      const firstCh = matchedStr[0];
      const lastCh = matchedStr[matchedStr.length - 1];
      const prevCh = start > 0 ? text[start - 1] : '';
      const nextCh = end < text.length ? text[end] : '';

      // Enforce clean ASCII word boundaries so UB never matches SUB/CUBE/ub_x
      if (isWordChar(firstCh) && isIdentPrefixChar(prevCh)) continue;
      if (isWordChar(lastCh) && isWordChar(nextCh)) continue;
      // Avoid matching inside hyphenated English words like sub-core unless alias itself has hyphen
      if (isWordChar(lastCh) && nextCh === '-' && !matchedStr.includes('-')) continue;

      if (!frag) frag = document.createDocumentFragment();
      if (start > lastIndex) {
        frag.appendChild(document.createTextNode(text.slice(lastIndex, start)));
      }
      frag.appendChild(makeTermAnchor(matchedStr, term, rootPrefix, ''));
      lastIndex = end;
    }

    if (frag) {
      if (lastIndex < text.length) {
        frag.appendChild(document.createTextNode(text.slice(lastIndex)));
      }
      textNode.parentNode.replaceChild(frag, textNode);
    }
  }

  let isLinking = false;

  function linkGlossaryTerms(rootEl, opts = {}) {
    if (!rootEl || isLinking || !combinedRe) return;
    isLinking = true;
    try {
      const rootPrefix = opts.rootPrefix || detectRootPrefix();
      const excludeSlug = opts.excludeSlug || '';

      // 1. Exact inline <code> matches inside prose
      const codeEls = rootEl.querySelectorAll('code');
      for (const codeEl of codeEls) {
        if (codeEl.closest('a, pre, h1, h2, h3, h4, h5, h6, button') || codeEl.closest(SKIP_SELECTOR)) continue;
        if (codeEl.children.length > 0) continue;
        const txt = (codeEl.textContent || '').trim();
        if (!txt) continue;
        const term = exactAliasMap.get(txt);
        if (!term || (excludeSlug && term.slug === excludeSlug)) continue;

        const a = document.createElement('a');
        a.className = 'term-ref term-ref-code';
        a.href = `${rootPrefix}glossary/${term.slug}/`;
        a.setAttribute('data-term-slug', term.slug);
        codeEl.parentNode.insertBefore(a, codeEl);
        a.appendChild(codeEl);
      }

      // 2. Collect eligible prose text nodes first (avoid mutating during traversal)
      const textNodes = [];
      const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          const p = node.parentElement;
          if (!p || shouldSkipElement(p)) return NodeFilter.FILTER_REJECT;
          if (p.closest && p.closest('a, button, h1, h2, h3, h4, h5, h6, pre, code')) {
            return NodeFilter.FILTER_REJECT;
          }
          if (!node.nodeValue || node.nodeValue.trim().length < 2) return NodeFilter.FILTER_SKIP;
          return NodeFilter.FILTER_ACCEPT;
        }
      });

      let cur;
      while ((cur = walker.nextNode())) textNodes.push(cur);
      for (const tn of textNodes) {
        if (tn.parentNode) linkTextNode(tn, rootPrefix, excludeSlug);
      }
    } finally {
      isLinking = false;
    }
  }

  // Observe dynamic simulator info panels (.sim-info) so mode switches keep blue term links
  function observeDynamicProse() {
    if (typeof MutationObserver === 'undefined') return;
    const targets = document.querySelectorAll('.sim-info');
    if (!targets.length) return;
    const obs = new MutationObserver(mutations => {
      if (isLinking) return;
      for (const m of mutations) {
        if (m.target && m.target.nodeType === 1) {
          linkGlossaryTerms(m.target);
        }
      }
    });
    targets.forEach(el => obs.observe(el, { childList: true, subtree: false }));
  }

  // Singleton hover preview tooltip for .term-ref links
  let tipEl = null;
  let hideTimer = null;

  function ensureTooltip() {
    if (tipEl) return tipEl;
    tipEl = document.createElement('div');
    tipEl.id = 'termHoverTooltip';
    tipEl.className = 'term-tooltip';
    tipEl.setAttribute('role', 'tooltip');
    tipEl.setAttribute('aria-hidden', 'true');
    document.body.appendChild(tipEl);
    return tipEl;
  }

  function showTooltip(anchor) {
    const slug = anchor.getAttribute('data-term-slug');
    const term = slug && typeof GLOSSARY_BY_SLUG !== 'undefined' ? GLOSSARY_BY_SLUG.get(slug) : null;
    if (!term) return;
    clearTimeout(hideTimer);

    const tip = ensureTooltip();
    const catInfo = (typeof CAT_PILL !== 'undefined' && CAT_PILL[term.cat]) || { cls: 'pill-slate', label: '术语' };
    const esc = typeof escHtml === 'function'
      ? escHtml
      : s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    tip.innerHTML = `
      <div class="term-tooltip-hd">
        <span class="term-tooltip-name">${esc(term.term)}</span>
        <span class="pill ${catInfo.cls}">${esc(catInfo.label)}</span>
      </div>
      <div class="term-tooltip-full">${esc(term.full)}</div>
      <div class="term-tooltip-desc">${esc(term.desc)}</div>
      <div class="term-tooltip-foot">点击跳转术语独立详情页 →</div>
    `;
    tip.classList.add('is-visible');
    tip.setAttribute('aria-hidden', 'false');

    const rect = anchor.getBoundingClientRect();
    const tw = Math.min(340, window.innerWidth - 20);
    tip.style.width = `${tw}px`;
    const th = tip.offsetHeight || 140;

    let left = rect.left + rect.width / 2 - tw / 2;
    left = Math.max(10, Math.min(window.innerWidth - tw - 10, left));
    let top = rect.top - th - 10;
    if (top < 10) top = rect.bottom + 10;
    if (top + th > window.innerHeight - 10) top = Math.max(10, window.innerHeight - th - 10);

    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  }

  function scheduleHideTooltip() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (tipEl) {
        tipEl.classList.remove('is-visible');
        tipEl.setAttribute('aria-hidden', 'true');
      }
    }, 90);
  }

  document.addEventListener('mouseover', ev => {
    const a = ev.target && ev.target.closest ? ev.target.closest('a.term-ref[data-term-slug]') : null;
    if (a) showTooltip(a);
  });
  document.addEventListener('mouseout', ev => {
    const a = ev.target && ev.target.closest ? ev.target.closest('a.term-ref[data-term-slug]') : null;
    if (a) scheduleHideTooltip();
  });
  document.addEventListener('focusin', ev => {
    const a = ev.target && ev.target.closest ? ev.target.closest('a.term-ref[data-term-slug]') : null;
    if (a) showTooltip(a);
  });
  document.addEventListener('focusout', ev => {
    const a = ev.target && ev.target.closest ? ev.target.closest('a.term-ref[data-term-slug]') : null;
    if (a) scheduleHideTooltip();
  });
  window.addEventListener('scroll', () => {
    if (tipEl && tipEl.classList.contains('is-visible')) {
      tipEl.classList.remove('is-visible');
      tipEl.setAttribute('aria-hidden', 'true');
    }
  }, { passive: true });

  window.linkGlossaryTerms = linkGlossaryTerms;
  window.observeGlossaryDynamicProse = observeDynamicProse;
  window.detectGlossaryRootPrefix = detectRootPrefix;
})();
