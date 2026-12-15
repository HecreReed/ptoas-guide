// Shared multi-page engine for Overview, Ascend (A3/A5/VPTO), WSE (pyCircuit), and Agentic Chip Design pages
'use strict';

// External private WSE guide URLs (Cloudflare Pages + GitHub OAuth gate)
const LINX_PRIVATE_SITE_URL = 'https://linx-ptoas-guide.pages.dev/';
const PYCIRCUIT_PRIVATE_SITE_URL = 'https://linx-ptoas-guide.pages.dev/pycircuit/';

function bindSimControls(canvasId, cfg) {
  const c = canvases[canvasId];
  if (!c) return;
  if (cfg.pauseId) {
    const btn = document.getElementById(cfg.pauseId);
    if (btn) {
      btn.addEventListener('click', () => {
        c.paused = !c.paused;
        btn.textContent = c.paused ? '▶ 继续' : '⏸ 暂停';
        btn.classList.toggle('active', c.paused);
      });
    }
  }
  if (cfg.speedGroup) {
    document.querySelectorAll(`[data-speed-target="${canvasId}"]`).forEach(btn => {
      btn.addEventListener('click', () => {
        c.speed = parseFloat(btn.dataset.speed || '1');
        document.querySelectorAll(`[data-speed-target="${canvasId}"]`).forEach(b => b.classList.toggle('active', b === btn));
      });
    });
  }
  if (cfg.modeAttr && cfg.onMode) {
    document.querySelectorAll(`[${cfg.modeAttr}]`).forEach(btn => {
      btn.addEventListener('click', () => {
        const val = btn.getAttribute(cfg.modeAttr);
        document.querySelectorAll(`[${cfg.modeAttr}]`).forEach(b => b.classList.toggle('active', b === btn));
        cfg.onMode(val);
        c.t = 0;
        redrawAllCanvases();
      });
    });
  }
}

function attachCanvasHitTest(canvasId, w, h, getBoxes, onHit) {
  const el = document.getElementById(canvasId);
  if (!el) return;
  el.classList.add('clickable');
  el.addEventListener('click', ev => {
    const rect = el.getBoundingClientRect();
    const x = (ev.clientX - rect.left) * (w / rect.width);
    const y = (ev.clientY - rect.top) * (h / rect.height);
    for (const b of getBoxes()) {
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        onHit(b);
        redrawAllCanvases();
        break;
      }
    }
  });
}

// Enhanced hover + click canvas interaction (prioritizes top-most / later boxes)
function attachCanvasInteractive(canvasId, w, h, getBoxes, handlers = {}) {
  const el = document.getElementById(canvasId);
  if (!el) return;
  let lastHoverId = null;

  const findHit = ev => {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = (ev.clientX - rect.left) * (w / rect.width);
    const y = (ev.clientY - rect.top) * (h / rect.height);
    const boxes = getBoxes() || [];
    for (let i = boxes.length - 1; i >= 0; i--) {
      const b = boxes[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
    }
    return null;
  };

  el.addEventListener('mousemove', ev => {
    const hit = findHit(ev);
    const nextId = hit ? hit.id : null;
    el.style.cursor = hit ? 'pointer' : 'default';
    if (nextId !== lastHoverId) {
      lastHoverId = nextId;
      if (handlers.onHover) handlers.onHover(hit);
      redrawAllCanvases();
    }
  });

  el.addEventListener('mouseleave', () => {
    el.style.cursor = 'default';
    if (lastHoverId !== null) {
      lastHoverId = null;
      if (handlers.onHover) handlers.onHover(null);
      redrawAllCanvases();
    }
  });

  el.addEventListener('click', ev => {
    const hit = findHit(ev);
    if (handlers.onClick) handlers.onClick(hit);
    redrawAllCanvases();
  });
}

// Interactive hover/selection halo for clickable hardware boxes inside Canvas
function drawInteractiveBoxHalo(ctx, b, color, isSelected, isHovered) {
  if (!b || (!isSelected && !isHovered)) return;
  ctx.save();
  const pad = isSelected ? 2.5 : 2;
  ctx.strokeStyle = color;
  ctx.lineWidth = isSelected ? 2.4 : 1.7;
  if (!isSelected) ctx.setLineDash([4, 3]);
  ctx.globalAlpha = isSelected ? 0.95 : 0.72;
  const r = (b.r || 8) + 2;
  rrect(ctx, b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2, r, null, color, isSelected ? 2.4 : 1.6);
  ctx.setLineDash([]);
  if (isSelected) {
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(b.x + b.w - 7, b.y + 7, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.restore();
}

// Reusable Canvas Step Bar (matches SIM A1/A2 bottom interactive stepper)
function getCanvasStepRects(steps, y, canvasW, opts = {}) {
  const padX = opts.padX !== undefined ? opts.padX : 20;
  const gap = opts.gap !== undefined ? opts.gap : 8;
  const h = opts.h !== undefined ? opts.h : 38;
  const totalW = canvasW - padX * 2;
  const w = (totalW - gap * (steps.length - 1)) / steps.length;
  return steps.map((s, i) => ({
    id: `step_${i}`,
    stepIdx: i,
    x: padX + i * (w + gap),
    y,
    w,
    h,
    r: 7,
    title: s.title,
    sub: s.sub || s.sync || '',
    desc: s.desc || ''
  }));
}

function drawCanvasStepBar(ctx, y, canvasW, steps, activeIdx, localU, accentCol, accentFill, accentText, opts = {}) {
  const th = T();
  const rects = getCanvasStepRects(steps, y, canvasW, opts);
  const hoverId = opts.hoverId || null;
  const lockedStep = opts.lockedStep;
  rects.forEach((r, i) => {
    const isAct = i === activeIdx;
    const isDone = i < activeIdx;
    const isHov = hoverId === r.id;
    const isLocked = lockedStep === i;
    const bg = isAct ? accentFill : (isHov ? th.panel2 : (isDone ? th.panel2 : th.panel));
    const bd = isAct ? accentCol : (isHov ? accentCol : th.panelBorder);
    rrect(ctx, r.x, r.y, r.w, r.h, 7, bg, bd, isAct ? 1.9 : (isHov ? 1.5 : 1.1));
    const label = isLocked ? `🔒 ${r.title}` : r.title;
    txt(ctx, label, r.x + r.w / 2, r.y + 13, isAct ? accentText : (isHov ? th.ink : (isDone ? th.ink2 : th.muted)), 9.4, 'center', isAct ? '800' : '700');
    if (r.sub) {
      txt(ctx, r.sub, r.x + r.w / 2, r.y + 27.5, isAct ? accentCol : th.muted, 8.2, 'center', '700', true);
    }
    if (isAct) {
      const pw = Math.max(8, (r.w - 10) * Math.max(0, Math.min(1, localU)));
      rrect(ctx, r.x + 5, r.y + r.h - 4.5, pw, 2.5, 1.2, accentCol, null, 0);
    }
  });
  return rects;
}

// Reusable Draggable Split-Pane Resizer (same UX as SIM A1 / SIM A2)
function initDraggableSimSplit(splitId, storageKey, defaultPct = 62) {
  const split = document.getElementById(splitId);
  if (!split) return;
  const handle = split.querySelector('.sim-splitter');
  const badge = split.querySelector('.sim-splitter-badge');
  if (!handle) return;

  const clampPct = pct => {
    const rect = split.getBoundingClientRect();
    let minPct = 34;
    let maxPct = 78;
    if (rect.width > 640) {
      minPct = Math.max(32, (340 / rect.width) * 100);
      maxPct = Math.min(80, ((rect.width - 250) / rect.width) * 100);
      if (minPct > maxPct) { minPct = 50; maxPct = 50; }
    }
    return Math.max(minPct, Math.min(maxPct, pct));
  };

  let currentPct = defaultPct;
  const applyPct = (pct, persist = false) => {
    currentPct = clampPct(pct);
    split.style.setProperty('--sim-left', `${currentPct.toFixed(2)}%`);
    const leftInt = Math.round(currentPct);
    const rightInt = 100 - leftInt;
    if (badge) badge.textContent = `${leftInt}% / ${rightInt}%`;
    handle.setAttribute('aria-valuenow', String(leftInt));
    handle.setAttribute('aria-valuemin', '32');
    handle.setAttribute('aria-valuemax', '80');
    if (persist) {
      try { localStorage.setItem(storageKey, currentPct.toFixed(2)); } catch (_) {}
    }
  };

  try {
    const saved = parseFloat(localStorage.getItem(storageKey));
    if (!Number.isNaN(saved) && saved >= 28 && saved <= 84) applyPct(saved, false);
    else applyPct(defaultPct, false);
  } catch (_) {
    applyPct(defaultPct, false);
  }

  let dragging = false;
  let activePointerId = null;

  const onPointerMove = e => {
    if (!dragging || (activePointerId !== null && e.pointerId !== activePointerId)) return;
    const rect = split.getBoundingClientRect();
    if (rect.width <= 0) return;
    applyPct(((e.clientX - rect.left) / rect.width) * 100, false);
  };

  const stopDrag = e => {
    if (!dragging) return;
    if (activePointerId !== null && e && e.pointerId !== undefined && e.pointerId !== activePointerId) return;
    dragging = false;
    split.classList.remove('is-dragging');
    document.body.classList.remove('sim-resizing');
    try {
      if (activePointerId !== null && handle.hasPointerCapture(activePointerId)) {
        handle.releasePointerCapture(activePointerId);
      }
    } catch (_) {}
    activePointerId = null;
    applyPct(currentPct, true);
  };

  handle.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    dragging = true;
    activePointerId = e.pointerId;
    split.classList.add('is-dragging');
    document.body.classList.add('sim-resizing');
    try { handle.setPointerCapture(e.pointerId); } catch (_) {}
  });
  handle.addEventListener('pointermove', onPointerMove);
  handle.addEventListener('pointerup', stopDrag);
  handle.addEventListener('pointercancel', stopDrag);
  window.addEventListener('blur', () => stopDrag());
  handle.addEventListener('dblclick', () => applyPct(defaultPct, true));
  handle.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); applyPct(currentPct - 2.5, true); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); applyPct(currentPct + 2.5, true); }
    else if (e.key === 'Home' || e.key === 'Enter' || e.key === '0') { e.preventDefault(); applyPct(defaultPct, true); }
  });
}

// Reusable Synchronized Side-by-Side Code Panel (supports C++ / PTO IR highlighting + click-to-jump)
function createSyncCodePanel(cfg) {
  const glyphs = cfg.glyphs || ['①', '②', '③', '④', '⑤', '⑥'];
  let rawText = '';
  let lastStep = -999;

  const highlightLine = (code, lang) => {
    if (lang === 'cpp') return highlightCpp(code);
    if (lang === 'bash') return highlightBash(code);
    if (lang === 'py') return highlightPython(code);
    return highlightPto(code);
  };

  const render = def => {
    const body = document.getElementById(cfg.bodyId);
    const titleEl = cfg.titleId ? document.getElementById(cfg.titleId) : null;
    if (!body || !def) return;
    if (titleEl && def.title) titleEl.textContent = def.title;
    const lang = def.lang || cfg.lang || 'cpp';
    rawText = def.lines.map(r => r[0]).join('\n');
    lastStep = -999;

    body.innerHTML = def.lines.map(([code, st, customGlyph]) => {
      const isStatic = st < 0;
      const g = customGlyph || (isStatic ? '·' : (glyphs[st] || '•'));
      return `<button type="button" class="sim-ir-line${isStatic ? ' is-static' : ''}" data-ir-step="${st}"><span class="sim-ir-step">${g}</span><span class="sim-ir-code">${highlightLine(code, lang)}</span></button>`;
    }).join('');

    body.querySelectorAll('.sim-ir-line:not(.is-static)').forEach(btn => {
      btn.addEventListener('click', () => {
        const st = parseInt(btn.getAttribute('data-ir-step'), 10);
        if (cfg.onSelectStep) cfg.onSelectStep(st);
        redrawAllCanvases();
      });
    });
  };

  const syncStep = stepIdx => {
    if (lastStep === stepIdx) return;
    lastStep = stepIdx;
    const body = document.getElementById(cfg.bodyId);
    if (!body) return;
    let firstActive = null;
    let lastActive = null;
    body.querySelectorAll('.sim-ir-line').forEach(el => {
      const st = parseInt(el.getAttribute('data-ir-step'), 10);
      const active = st === stepIdx;
      el.classList.toggle('is-active', active);
      if (active) {
        if (!firstActive) firstActive = el;
        lastActive = el;
      }
    });
    if (firstActive && lastActive && body.scrollHeight > body.clientHeight + 2) {
      const top = firstActive.offsetTop;
      const bottom = lastActive.offsetTop + lastActive.offsetHeight;
      if (top < body.scrollTop + 8) {
        body.scrollTop = Math.max(0, top - 10);
      } else if (bottom > body.scrollTop + body.clientHeight - 8) {
        body.scrollTop = Math.min(body.scrollHeight - body.clientHeight, bottom - body.clientHeight + 10);
      }
    }
  };

  if (cfg.copyId) {
    document.getElementById(cfg.copyId)?.addEventListener('click', function () {
      copyText(rawText, this);
    });
  }

  return { render, syncStep, getRaw: () => rawText };
}

function getOpBadge(op) {
  if (op.group === 'vmi') return { cls: 'pill-vmi', text: 'VMI' };
  if (op.group === 'vpto') return { cls: 'pill-vpto', text: 'VPTO' };
  if (op.group === 'ub') return { cls: 'pill-ub', text: 'A3 UB' };
  if (op.id.startsWith('comm.')) return { cls: 'pill-comm', text: 'Comm' };
  return { cls: 'pill-ascend', text: 'Ascend' };
}

// =========================================================================
// REUSABLE OP WORKBENCH ENGINE
// =========================================================================
function createOpWorkbench(rawOps, opts = {}) {
  const ops = rawOps.map(o => Object.assign({}, o, {
    uid: o.id,
    displayName: 'pto.' + o.id
  }));
  const opMap = new Map(ops.map(o => [o.uid, o]));
  let activeFilter = 'all';
  let activeArchFilter = 'all';
  const requestedArch = new URLSearchParams(location.search).get('arch');
  let activeArch = opts.enableArchSwitch && ['a3', 'a5'].includes(requestedArch)
    ? requestedArch : (opts.defaultArch || 'a5');
  let activeFamily = 'all';
  let activeQuery = '';
  let currentOp = null;
  let currentCodeTab = 'pto';
  let opCodeWrapped = false;
  let opVizEntry = null;

  const filterFn = opts.filterFn || ((op, key) => key === 'all' || op.group === key);
  const archFilterMatch = (op, archKey) => {
    const isA5Only = String(op.arch || '').trim() === 'A5';
    if (archKey === 'a3') return !isA5Only;
    if (archKey === 'a5_only') return isA5Only;
    return true;
  };

  function getFiltered() {
    const q = activeQuery.trim().toLowerCase();
    return ops.filter(op => {
      if (!filterFn(op, activeFilter)) return false;
      if (opts.enableArchSwitch && !archFilterMatch(op, activeArchFilter)) return false;
      if (activeFamily !== 'all' && op.family !== activeFamily) return false;
      if (!q) return true;
      const hay = `${op.uid} ${op.displayName} ${op.api} ${op.family} ${op.backend} ${op.arch} ${op.pipe} ${op.purpose}`.toLowerCase();
      return hay.includes(q);
    });
  }

  function populateFamilies() {
    const sel = document.getElementById('opFamily');
    if (!sel) return;
    const fams = [];
    const seen = new Set();
    for (const op of ops) {
      if (!filterFn(op, activeFilter)) continue;
      if (opts.enableArchSwitch && !archFilterMatch(op, activeArchFilter)) continue;
      if (!seen.has(op.family)) { seen.add(op.family); fams.push(op.family); }
    }
    const prev = activeFamily;
    sel.innerHTML = `<option value="all">全部分类 (${fams.length} 组)</option>` +
      fams.map(f => `<option value="${escHtml(f)}">${escHtml(f)}</option>`).join('');
    if (prev !== 'all' && seen.has(prev)) sel.value = prev;
    else { activeFamily = 'all'; sel.value = 'all'; }
  }

  function renderList() {
    const grid = document.getElementById('opGrid');
    const countEl = document.getElementById('opCount');
    if (!grid) return;
    const list = getFiltered();
    if (countEl) countEl.innerHTML = `显示 <strong>${list.length}</strong> / ${ops.length} Ops`;
    if (!list.length) {
      grid.innerHTML = `<div class="cmd-empty">未找到匹配的 Op，请调整筛选或清空关键词。</div>`;
      return;
    }

    const groups = [];
    const gMap = new Map();
    for (const op of list) {
      if (!gMap.has(op.family)) { const a = []; gMap.set(op.family, a); groups.push([op.family, a]); }
      gMap.get(op.family).push(op);
    }

    grid.innerHTML = groups.map(([fam, arr]) => {
      const rows = arr.map(op => {
        const isCur = currentOp && currentOp.uid === op.uid;
        const badge = getOpBadge(op);
        return `<a href="#op-${encodeURIComponent(op.uid)}" class="op-choice" data-op-uid="${escHtml(op.uid)}" aria-current="${isCur ? 'true' : 'false'}">
          <div class="op-choice-top">
            <span class="op-choice-name">${escHtml(op.uid)}</span>
            <span class="op-choice-pr">${escHtml(badge.text)}</span>
          </div>
          <div class="op-choice-api">${escHtml(op.api || op.pipe)}</div>
        </a>`;
      }).join('');
      return `<div class="op-group-hd">${escHtml(fam)}<span>${arr.length}</span></div>${rows}`;
    }).join('');

    grid.querySelectorAll('.op-choice').forEach(a => {
      a.addEventListener('click', ev => {
        ev.preventDefault();
        selectOp(a.getAttribute('data-op-uid'), true);
      });
    });
  }

  function findHlLine(code, op) {
    if (!code || !op) return -1;
    const lines = code.split('\n');
    const needle = 'pto.' + op.id;
    for (let i = 0; i < lines.length; i++) if (lines[i].includes(needle)) return i;
    return -1;
  }

  function renderCodePanel(op) {
    const wrap = document.getElementById('opCodeWrap');
    if (!wrap) return;
    const hasVpto = Boolean(op.vpto && op.vpto.trim());
    if (currentCodeTab === 'vpto' && !hasVpto) currentCodeTab = 'pto';

    let activeCode = op.module || op.stmt || '';
    let activeLang = 'pto';
    const archTag = op.activeArch ? ` · ${op.activeArch.toUpperCase()}` : '';
    let barLabel = `COMPLETE PTO IR (.pto${archTag})`;
    let hlIdx = findHlLine(activeCode, op);

    if (currentCodeTab === 'cpp') {
      activeCode = op.cpp || '// 该 Op 直接走 VPTO / LLVM 路径，无 EmitC C++ 模板';
      activeLang = (activeCode.includes('pto.') && !activeCode.includes(';')) ? 'pto' : 'cpp';
      barLabel = (opts.cppTabBar || 'GENERATED TARGET CODE') + archTag;
      hlIdx = -1;
    } else if (currentCodeTab === 'vpto') {
      activeCode = op.vpto;
      activeLang = 'pto';
      barLabel = 'VPTO / LOWERED IR VIEW' + archTag;
      hlIdx = -1;
    }

    wrap.innerHTML = `
      <div class="op-ex-header">
        <h4>典型 IR 与降级代码对照</h4>
        <span class="pill pill-slate">${escHtml(op.api || op.displayName)}</span>
      </div>
      <div class="src-tabs">
        <div class="seg-group">
          <button type="button" class="seg-btn${currentCodeTab === 'pto' ? ' active' : ''}" data-op-tab="pto">完整 .pto 模块</button>
          <button type="button" class="seg-btn${currentCodeTab === 'cpp' ? ' active' : ''}" data-op-tab="cpp">${escHtml(opts.cppTabTitle || '目标降级代码')}</button>
          ${hasVpto ? `<button type="button" class="seg-btn${currentCodeTab === 'vpto' ? ' active' : ''}" data-op-tab="vpto">${escHtml(opts.vptoTabTitle || 'VPTO / 底层展开')}</button>` : ''}
        </div>
      </div>
      <div class="code-panel">
        <div class="code-bar">
          <div class="code-bar-left"><span class="code-dot"></span><span>${barLabel}</span></div>
          <div class="code-bar-actions">
            <button type="button" class="code-act-btn${opCodeWrapped ? ' active' : ''}" id="opWrapBtn">自动换行</button>
            <button type="button" class="code-act-btn" id="opCopyCodeBtn">复制代码</button>
          </div>
        </div>
        <div class="code-body${opCodeWrapped ? ' is-wrapped' : ''}" id="opCodeBody">${renderCodeLines(activeCode, activeLang, hlIdx)}</div>
      </div>
    `;

    wrap.querySelectorAll('[data-op-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        currentCodeTab = btn.getAttribute('data-op-tab');
        renderCodePanel(op);
      });
    });
    const wrapBtn = document.getElementById('opWrapBtn');
    if (wrapBtn) {
      wrapBtn.addEventListener('click', () => {
        opCodeWrapped = !opCodeWrapped;
        wrapBtn.classList.toggle('active', opCodeWrapped);
        document.getElementById('opCodeBody')?.classList.toggle('is-wrapped', opCodeWrapped);
      });
    }
    const copyBtn = document.getElementById('opCopyCodeBtn');
    if (copyBtn) copyBtn.addEventListener('click', () => copyText(activeCode, copyBtn));
  }

  function selectOp(uid, pushHash = false, keepCodeTab = false) {
    const rawOp = opMap.get(uid) || ops[0];
    if (!rawOp) return;
    const sameOp = currentOp && currentOp.uid === rawOp.uid;
    currentOp = rawOp;
    if (!keepCodeTab && !sameOp) currentCodeTab = 'pto';

    const op = (opts.enableArchSwitch && typeof window.resolveAscendOpForArch === 'function')
      ? window.resolveAscendOpForArch(rawOp, activeArch)
      : rawOp;

    if (pushHash || (op.sourceFile && (sameOp || location.hash.startsWith('#op-')))) {
      const url = new URL(location.href);
      if (op.sourceFile) url.searchParams.set('arch', activeArch);
      url.hash = 'op-' + op.uid;
      if (url.href !== location.href) history.replaceState(null, '', url);
    }

    document.querySelectorAll('#opGrid .op-choice').forEach(el => {
      const hit = el.getAttribute('data-op-uid') === op.uid;
      el.setAttribute('aria-current', hit ? 'true' : 'false');
      if (hit && pushHash) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });

    const doc = document.getElementById('opDoc');
    if (!doc) return;
    const badge = getOpBadge(op);
    const rulesHtml = (op.rules && op.rules.length)
      ? `<ul>${op.rules.map(r => `<li>${renderInlineMd(r)}</li>`).join('')}</ul>`
      : '<p>遵循对应方言的标准 MLIR 静态类型与形状校验规则。</p>';

    const archSwitchHtml = opts.enableArchSwitch ? `
      <div class="seg-group op-arch-seg" role="tablist" aria-label="切换动图与说明的目标架构">
        <button type="button" class="seg-btn${activeArch === 'a3' ? ' active' : ''}" data-opviz-arch="a3" title="切换为 Ascend A2/A3 (dav-c220) 视角">A3</button>
        <button type="button" class="seg-btn${activeArch === 'a5' ? ' active' : ''}" data-opviz-arch="a5" title="切换为 Ascend A5 (dav-c310) 视角">A5</button>
      </div>` : '';

    const archBannerHtml = opts.enableArchSwitch ? `
      <div class="op-arch-banner ${op.archSupported === false ? 'is-unsupported' : (activeArch === 'a3' ? 'is-a3' : 'is-a5')}">
        <span class="op-arch-tag">${escHtml(op.archBadge || (activeArch === 'a3' ? 'Ascend A3' : 'Ascend A5'))}</span>
        <span class="op-arch-diff">${renderInlineMd(op.archDiffSummary || '')}</span>
      </div>` : '';

    const activeArchPill = opts.enableArchSwitch
      ? `<span class="pill ${op.archSupported === false ? 'pill-rose' : (activeArch === 'a3' ? 'pill-amber' : 'pill-violet')}">${escHtml(op.archSupported === false ? 'A3 不支持 (仅 A5)' : (activeArch === 'a3' ? '当前视图: A3' : '当前视图: A5'))}</span>`
      : '';

    doc.innerHTML = `
      <div class="op-doc-header">
        <div class="op-meta-row">
          <span class="pill ${badge.cls}">${escHtml(op.backend)}</span>
          <span class="pill pill-slate">支持: ${escHtml(op.arch)}</span>
          ${activeArchPill}
          <span class="pill pill-slate">${escHtml(op.pipe)}</span>
          <span class="pill pill-slate">${escHtml(op.family)}</span>
          <button type="button" class="btn btn-sm op-permalink-btn" id="opPermalinkBtn">复制直达链接</button>
        </div>
        <h3>${escHtml(op.displayName)}</h3>
        <p class="op-purpose">${renderInlineMd(op.purpose)}</p>
      </div>

      <div class="op-viz-box">
        <div class="op-viz-bar">
          <div class="op-viz-title"><span class="op-viz-dot"></span><span>实时执行与数据流图解 — ${escHtml(op.displayName)}</span></div>
          <div class="hud-right">
            ${archSwitchHtml}
            <div class="seg-group">
              <button type="button" class="seg-btn" data-opviz-spd="0.5">0.5×</button>
              <button type="button" class="seg-btn active" data-opviz-spd="1">1×</button>
              <button type="button" class="seg-btn" data-opviz-spd="2">2×</button>
            </div>
            <button type="button" class="btn btn-sm" id="opVizReplayBtn">↻ 重播</button>
            <button type="button" class="btn btn-sm" id="opVizPauseBtn">⏸ 暂停</button>
          </div>
        </div>
        <div class="op-viz-params" id="opVizParams"></div>
        <div class="op-viz-stage">
          <canvas id="opVizCanvas" class="sim" width="${OP_VIZ_W}" height="${OP_VIZ_H}"></canvas>
        </div>
      </div>

      ${archBannerHtml}

      <div class="op-spec-grid">
        <div class="op-spec-sec"><h4>操作数与签名要点${opts.enableArchSwitch ? ` (${activeArch.toUpperCase()})` : ''}</h4><p>${renderInlineMd(op.operands || '')}</p></div>
        <div class="op-spec-sec"><h4>硬件语义与行为${opts.enableArchSwitch ? ` (${activeArch.toUpperCase()})` : ''}</h4><p>${renderInlineMd(op.semantics || op.purpose)}</p></div>
        <div class="op-spec-sec"><h4>合法性约束与检查规则${opts.enableArchSwitch ? ` (${activeArch.toUpperCase()})` : ''}</h4>${rulesHtml}</div>
      </div>

      ${op.tip ? `<div class="op-tip"><div class="op-tip-lbl">工程实践与使用要点${opts.enableArchSwitch ? ` (${activeArch.toUpperCase()})` : ''}</div><p>${renderInlineMd(op.tip)}</p></div>` : ''}
      <div id="opCodeWrap"></div>
    `;

    const opUrl = `?arch=${activeArch}#op-${op.uid}`;
    if (op.sourceFile) {
      guideEditButton(doc.querySelector('.op-meta-row'), {
        title: `${op.displayName} · ${activeArch.toUpperCase()}`, url: opUrl,
        file: op.sourceFile, key: op.uid,
        code: ['js/viz-ascend-vpto.js', 'js/ops-ascend.js', 'js/page-common.js', 'js/ascend-arch-profiles.js'],
        context: () => `viz.kind = ${op.viz.kind}，动图参数 ${JSON.stringify(getAvVizP(op))}`
      });
    }
    const plBtn = document.getElementById('opPermalinkBtn');
    if (plBtn) {
      plBtn.addEventListener('click', () => {
        copyText(window.location.origin + window.location.pathname + (op.sourceFile ? opUrl : '#op-' + op.uid), plBtn, '✓ 已复制链接');
      });
    }

    opVizEntry = initCanvas('opVizCanvas', OP_VIZ_W, OP_VIZ_H, (ctx, t) => drawAscendVptoOpViz(ctx, t, op));
    if (opVizEntry) {
      visObs.observe(opVizEntry.el);
      opVizEntry.drawFn(opVizEntry.ctx, 0, opVizEntry);
    }

    // Mount interactive parameter controls (if available in viz-ascend-vpto.js)
    const paramBar = document.getElementById('opVizParams');
    if (paramBar && typeof renderAvVizParamBar === 'function') {
      const mountParams = () => {
        paramBar.innerHTML = renderAvVizParamBar(op);
      };
      const triggerRedraw = () => {
        if (opVizEntry) opVizEntry.drawFn(opVizEntry.ctx, opVizEntry.t, opVizEntry);
      };
      mountParams();
      paramBar.addEventListener('input', ev => {
        const el = ev.target;
        if (!el || !el.dataset || !el.dataset.avParam) return;
        const k = el.dataset.avParam;
        const val = el.type === 'number' ? parseFloat(el.value) : el.value;
        if (el.type === 'number' && Number.isNaN(val)) return;
        setAvVizP(op, k, val);
        triggerRedraw();
      });
      paramBar.addEventListener('change', ev => {
        const el = ev.target;
        if (!el || !el.dataset || !el.dataset.avParam) return;
        const k = el.dataset.avParam;
        const val = el.type === 'number' ? parseFloat(el.value) : el.value;
        if (el.type === 'number' && Number.isNaN(val)) return;
        setAvVizP(op, k, val);
        if (el.dataset.avRebuild === '1') mountParams();
        triggerRedraw();
      });
      paramBar.addEventListener('click', ev => {
        const resetBtn = ev.target.closest && ev.target.closest('[data-av-reset]');
        if (resetBtn) {
          resetAvVizP(op);
          mountParams();
          triggerRedraw();
          return;
        }
        const segBtn = ev.target.closest && ev.target.closest('[data-av-seg]');
        if (segBtn) {
          const k = segBtn.dataset.avSeg;
          const v = segBtn.dataset.avVal;
          setAvVizP(op, k, v);
          if (segBtn.dataset.avRebuild === '1') mountParams();
          else {
            paramBar.querySelectorAll(`[data-av-seg="${k}"]`).forEach(b => b.classList.toggle('active', b === segBtn));
          }
          triggerRedraw();
        }
      });
    }

    if (typeof window.linkGlossaryTerms === 'function') {
      window.linkGlossaryTerms(doc);
    }

    const pauseBtn = document.getElementById('opVizPauseBtn');
    if (pauseBtn && opVizEntry) {
      pauseBtn.addEventListener('click', () => {
        opVizEntry.paused = !opVizEntry.paused;
        pauseBtn.textContent = opVizEntry.paused ? '▶ 继续' : '⏸ 暂停';
        pauseBtn.classList.toggle('active', opVizEntry.paused);
      });
    }
    const replayBtn = document.getElementById('opVizReplayBtn');
    if (replayBtn && opVizEntry) {
      replayBtn.addEventListener('click', () => {
        opVizEntry.t = 0;
        opVizEntry.paused = false;
        if (pauseBtn) { pauseBtn.textContent = '⏸ 暂停'; pauseBtn.classList.remove('active'); }
      });
    }
    document.querySelectorAll('[data-opviz-spd]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!opVizEntry) return;
        opVizEntry.speed = parseFloat(btn.getAttribute('data-opviz-spd') || '1');
        document.querySelectorAll('[data-opviz-spd]').forEach(b => b.classList.toggle('active', b === btn));
      });
    });

    if (opts.enableArchSwitch) {
      doc.querySelectorAll('[data-opviz-arch]').forEach(btn => {
        btn.addEventListener('click', () => {
          const nextArch = btn.getAttribute('data-opviz-arch');
          if (!nextArch || nextArch === activeArch) return;
          activeArch = nextArch;
          // Sync top arch filter pills cleanly without losing current Op
          const topBtns = document.querySelectorAll('[data-op-arch-filter]');
          if (topBtns.length) {
            if (activeArchFilter === 'a3' && nextArch === 'a5') activeArchFilter = 'a5';
            else if ((activeArchFilter === 'a5' || activeArchFilter === 'a5_only') && nextArch === 'a3') {
              activeArchFilter = op.isA5Only ? 'all' : 'a3';
            }
            topBtns.forEach(b => b.classList.toggle('active', b.getAttribute('data-op-arch-filter') === activeArchFilter));
            populateFamilies();
            renderList();
          }
          selectOp(op.uid, false, true);
        });
      });
    }

    renderCodePanel(op);
  }

  function jumpToOp(uid) {
    const op = opMap.get(uid);
    if (!op) return;
    if (activeFilter !== 'all') {
      activeFilter = 'all';
      document.querySelectorAll('[data-op-group]').forEach(b => b.classList.toggle('active', b.getAttribute('data-op-group') === 'all'));
      populateFamilies();
    }
    if (opts.enableArchSwitch && !archFilterMatch(op, activeArchFilter)) {
      activeArchFilter = 'all';
      document.querySelectorAll('[data-op-arch-filter]').forEach(b => b.classList.toggle('active', b.getAttribute('data-op-arch-filter') === 'all'));
      if (String(op.arch || '').trim() === 'A5') activeArch = 'a5';
      populateFamilies();
    }
    if (activeFamily !== 'all') {
      activeFamily = 'all';
      const sel = document.getElementById('opFamily');
      if (sel) sel.value = 'all';
    }
    if (activeQuery) {
      activeQuery = '';
      const inp = document.getElementById('opSearch');
      if (inp) inp.value = '';
      document.getElementById('opSearchClear')?.classList.remove('show');
    }
    renderList();
    selectOp(op.uid, true);
    document.getElementById('sec-ops')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  populateFamilies();
  renderList();

  document.querySelectorAll('[data-op-group]').forEach(btn => {
    btn.addEventListener('click', () => {
      activeFilter = btn.getAttribute('data-op-group');
      document.querySelectorAll('[data-op-group]').forEach(b => b.classList.toggle('active', b === btn));
      populateFamilies();
      renderList();
      const filtered = getFiltered();
      if (filtered.length && (!currentOp || !filtered.some(o => o.uid === currentOp.uid))) {
        selectOp(filtered[0].uid, false);
      }
    });
  });

  if (opts.enableArchSwitch) {
    document.querySelectorAll('[data-op-arch-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        activeArchFilter = btn.getAttribute('data-op-arch-filter') || 'all';
        if (activeArchFilter === 'a3') activeArch = 'a3';
        else if (activeArchFilter === 'a5' || activeArchFilter === 'a5_only') activeArch = 'a5';
        document.querySelectorAll('[data-op-arch-filter]').forEach(b => b.classList.toggle('active', b === btn));
        populateFamilies();
        renderList();
        const filtered = getFiltered();
        if (filtered.length) {
          const keepCur = currentOp && filtered.some(o => o.uid === currentOp.uid);
          selectOp(keepCur ? currentOp.uid : filtered[0].uid, false, keepCur);
        }
      });
    });
  }

  const famSel = document.getElementById('opFamily');
  if (famSel) {
    famSel.addEventListener('change', () => {
      activeFamily = famSel.value;
      renderList();
      const filtered = getFiltered();
      if (filtered.length && (!currentOp || !filtered.some(o => o.uid === currentOp.uid))) {
        selectOp(filtered[0].uid, false);
      }
    });
  }

  const searchInput = document.getElementById('opSearch');
  const clearBtn = document.getElementById('opSearchClear');
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      activeQuery = searchInput.value;
      if (clearBtn) clearBtn.classList.toggle('show', activeQuery.length > 0);
      renderList();
    });
  }
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      activeQuery = '';
      if (searchInput) searchInput.value = '';
      clearBtn.classList.remove('show');
      renderList();
    });
  }

  function handleHash(scroll = true) {
    const hash = decodeURIComponent(window.location.hash || '');
    if (hash.startsWith('#op-')) {
      const uid = hash.slice(4);
      if (opMap.has(uid)) {
        if (scroll) jumpToOp(uid);
        else selectOp(uid, false);
        return true;
      }
    }
    return false;
  }

  if (!handleHash(true)) {
    const def = opts.defaultOp && opMap.has(opts.defaultOp) ? opts.defaultOp : (ops[0] && ops[0].uid);
    selectOp(def, false);
  }
  window.addEventListener('hashchange', () => handleHash(true));

  return { ops, opMap, selectOp, jumpToOp };
}

// =========================================================================
// REUSABLE BIDIRECTIONAL CODE LAB
// =========================================================================
function initBidirectionalLab(labsObj, defaultKey) {
  let activeKey = defaultKey;
  let activeGroup = -1;
  let wrapped = true;

  function render(key) {
    const lab = labsObj[key];
    if (!lab) return;
    activeKey = key;
    activeGroup = -1;
    const lt = document.getElementById('labLeftTitle');
    const rt = document.getElementById('labRightTitle');
    const lb = document.getElementById('labLeftBody');
    const rb = document.getElementById('labRightBody');
    const note = document.getElementById('labNote');
    if (lt) lt.textContent = lab.leftTitle;
    if (rt) rt.textContent = lab.rightTitle;
    if (note) {
      note.innerHTML = `<strong>联动说明：</strong>${renderInlineMd(lab.note)}（悬停或点击左侧/右侧任意行，即可高亮对应的双向映射关系）`;
      if (typeof window.linkGlossaryTerms === 'function') window.linkGlossaryTerms(note);
    }

    const mk = (arr, lang) => {
      const hl = lang === 'cpp' ? highlightCpp : (lang === 'bash' ? highlightBash : highlightPto);
      return arr.map(([line, g]) => `<button type="button" class="lab-line" data-lab-g="${g}"><span class="lab-g-badge lab-g-${g % 4}">${g}</span><span class="lab-txt">${hl(line)}</span></button>`).join('');
    };
    if (lb) { lb.classList.toggle('no-wrap', !wrapped); lb.innerHTML = mk(lab.ir, 'pto'); }
    if (rb) { rb.classList.toggle('no-wrap', !wrapped); rb.innerHTML = mk(lab.cpp, lab.rightLang || 'cpp'); }

    const setHl = g => document.querySelectorAll('.lab-line').forEach(b => b.classList.toggle('hl', parseInt(b.getAttribute('data-lab-g'), 10) === g));
    document.querySelectorAll('.lab-line').forEach(btn => {
      const g = parseInt(btn.getAttribute('data-lab-g'), 10);
      btn.addEventListener('mouseenter', () => setHl(g));
      btn.addEventListener('click', () => { activeGroup = (activeGroup === g ? -1 : g); setHl(activeGroup); });
    });
  }

  document.querySelectorAll('[data-lab]').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-lab]').forEach(b => b.classList.toggle('active', b === btn));
      render(btn.getAttribute('data-lab'));
    });
  });

  document.getElementById('labCopyLeft')?.addEventListener('click', function () {
    const lab = labsObj[activeKey];
    if (lab) copyText(lab.ir.map(r => r[0]).join('\n'), this);
  });
  document.getElementById('labCopyRight')?.addEventListener('click', function () {
    const lab = labsObj[activeKey];
    if (lab) copyText(lab.cpp.map(r => r[0]).join('\n'), this);
  });
  const wrapBtn = document.getElementById('labWrapBtn');
  if (wrapBtn) {
    wrapBtn.addEventListener('click', () => {
      wrapped = !wrapped;
      wrapBtn.classList.toggle('active', wrapped);
      document.getElementById('labLeftBody')?.classList.toggle('no-wrap', !wrapped);
      document.getElementById('labRightBody')?.classList.toggle('no-wrap', !wrapped);
    });
  }
  render(defaultKey);
}

// =========================================================================
// REUSABLE PAGE CHROME + COMMAND PALETTE (Cmd+K)
// =========================================================================
function initPageChrome(cfg) {
  // Sync external private WSE links from single URL constants
  document.querySelectorAll('[data-linx-external]').forEach(a => {
    a.setAttribute('href', LINX_PRIVATE_SITE_URL);
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
  });
  document.querySelectorAll('[data-pycircuit-external]').forEach(a => {
    a.setAttribute('href', PYCIRCUIT_PRIVATE_SITE_URL);
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
  });

  // Theme button
  document.getElementById('themeBtn')?.addEventListener('click', () => applyTheme(isDark ? 'light' : 'dark'));

  // Global pause button
  const gpBtn = document.getElementById('globalPauseBtn');
  if (gpBtn) {
    gpBtn.addEventListener('click', () => {
      globalPaused = !globalPaused;
      gpBtn.classList.toggle('is-active', globalPaused);
      const lbl = document.getElementById('globalPauseLbl');
      if (lbl) lbl.textContent = globalPaused ? '继续动图' : '暂停动图';
    });
  }

  // Mobile drawer
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebarBackdrop');
  const closeDrawer = () => { sidebar?.classList.remove('open'); backdrop?.classList.remove('open'); };
  document.getElementById('mobileToggle')?.addEventListener('click', () => {
    sidebar?.classList.toggle('open');
    backdrop?.classList.toggle('open');
  });
  backdrop?.addEventListener('click', closeDrawer);
  document.querySelectorAll('.nav-link').forEach(l => l.addEventListener('click', closeDrawer));

  // Scroll progress + single-active Markdown TOC highlight
  const bar = document.getElementById('topProgressBar');
  const tocLinks = Array.from(document.querySelectorAll('.nav-toc .nav-link[href^="#"], .nav-sublist .nav-link[href^="#"]'));
  const navLinks = tocLinks.length ? tocLinks : Array.from(document.querySelectorAll('.nav-link[href^="#"]'));
  const tocTargets = navLinks
    .map(a => {
      const id = (a.getAttribute('href') || '').slice(1);
      const el = id ? document.getElementById(id) : null;
      return el ? { a, id, el } : null;
    })
    .filter(Boolean);

  let clickLockUntil = 0;
  const setSingleActive = targetId => {
    let matched = false;
    navLinks.forEach(a => {
      const hit = !matched && a.getAttribute('href') === '#' + targetId;
      if (hit) matched = true;
      a.classList.toggle('active', hit);
    });
  };

  navLinks.forEach(a => {
    a.addEventListener('click', () => {
      const id = (a.getAttribute('href') || '').slice(1);
      if (id) {
        setSingleActive(id);
        clickLockUntil = Date.now() + 1200;
      }
    });
  });

  const releaseClickLock = () => { clickLockUntil = 0; };
  window.addEventListener('wheel', releaseClickLock, { passive: true });
  window.addEventListener('touchstart', releaseClickLock, { passive: true });

  const onScroll = () => {
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    if (bar) bar.style.width = Math.min(100, (window.scrollY / maxScroll) * 100) + '%';
    if (!tocTargets.length || Date.now() < clickLockUntil) return;

    let curId = tocTargets[0].id;
    for (const item of tocTargets) {
      if (item.el.getBoundingClientRect().top <= 140) curId = item.id;
    }
    if (window.scrollY > 40 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 16) {
      curId = tocTargets[tocTargets.length - 1].id;
    }
    setSingleActive(curId);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('hashchange', () => {
    const h = (window.location.hash || '').slice(1);
    if (h && tocTargets.some(t => t.id === h)) {
      setSingleActive(h);
      clickLockUntil = Date.now() + 1200;
    } else {
      onScroll();
    }
  });
  onScroll();

  // Static code blocks
  if (cfg.codeBlocks) {
    for (const [id, blk] of Object.entries(cfg.codeBlocks)) {
      const el = document.getElementById(id);
      if (el) el.innerHTML = renderCodeLines(blk.text, blk.lang, -1);
      const btn = document.querySelector(`[data-copy-block="${id}"]`);
      if (btn) btn.addEventListener('click', () => copyText(blk.text, btn));
    }
  }

  // Command Palette
  const ov = document.getElementById('cmdOverlay');
  const inp = document.getElementById('cmdInput');
  const resEl = document.getElementById('cmdResults');
  if (ov && inp && resEl) {
    let matches = [];
    let sel = 0;

    const renderRes = query => {
      const q = query.trim().toLowerCase();
      const out = [];
      for (const ch of (cfg.chapters || [])) {
        if (!q || (ch.title + ' ' + ch.sub).toLowerCase().includes(q)) out.push(ch);
      }
      for (const pg of (cfg.crossPages || [])) {
        if (!q || (pg.title + ' ' + pg.sub).toLowerCase().includes(q)) out.push(pg);
      }
      if (cfg.workbench) {
        for (const op of cfg.workbench.ops) {
          const hay = `${op.uid} ${op.displayName} ${op.api} ${op.family} ${op.purpose}`.toLowerCase();
          if (!q || hay.includes(q)) {
            out.push({ type: 'op', uid: op.uid, title: op.displayName, sub: `[${op.family}] ${op.purpose}`, badge: getOpBadge(op) });
          }
          if (out.length >= 30) break;
        }
      }
      if (typeof GLOSSARY_TERMS !== 'undefined' && Array.isArray(GLOSSARY_TERMS)) {
        const rootP = typeof window.detectGlossaryRootPrefix === 'function' ? window.detectGlossaryRootPrefix() : './';
        for (const t of GLOSSARY_TERMS) {
          const hay = `${t.term} ${t.full} ${t.desc} ${(t.aliases || []).join(' ')}`.toLowerCase();
          if (q && hay.includes(q)) {
            const cp = (typeof CAT_PILL !== 'undefined' && CAT_PILL[t.cat]) || { cls: 'pill-green', label: '术语' };
            out.push({ type: 'page', title: `术语 · ${t.term}`, sub: `${t.full} — ${t.desc}`, href: `${rootP}glossary/${t.slug}/`, pillCls: cp.cls, pillText: cp.label });
          }
          if (out.length >= 44) break;
        }
      }
      matches = out;
      sel = 0;
      if (!out.length) {
        resEl.innerHTML = `<div class="cmd-empty">未找到匹配内容，请尝试其他关键字。</div>`;
        return;
      }
      resEl.innerHTML = out.map((it, i) => {
        const b = it.type === 'op'
          ? `<span class="pill ${it.badge.cls}">${escHtml(it.badge.text)}</span>`
          : `<span class="pill ${it.pillCls || 'pill-slate'}">${escHtml(it.pillText || '章节')}</span>`;
        return `<button type="button" class="cmd-item${i === 0 ? ' selected' : ''}" data-ci="${i}">
          <div class="cmd-item-main"><div class="cmd-item-title">${escHtml(it.title)}</div><div class="cmd-item-sub">${escHtml(it.sub)}</div></div>${b}
        </button>`;
      }).join('');
      resEl.querySelectorAll('.cmd-item').forEach(btn => {
        btn.addEventListener('click', () => runItem(matches[parseInt(btn.getAttribute('data-ci'), 10)]));
      });
    };

    const runItem = it => {
      if (!it) return;
      ov.classList.remove('open');
      if (it.type === 'page') {
        if (it.external) window.open(it.href, '_blank', 'noopener,noreferrer');
        else window.location.href = it.href;
      }
      else if (it.type === 'ch') { document.querySelector(it.href)?.scrollIntoView({ behavior: 'smooth' }); }
      else if (it.type === 'op' && cfg.workbench) { cfg.workbench.jumpToOp(it.uid); }
    };

    const open = () => { ov.classList.add('open'); inp.value = ''; inp.focus(); renderRes(''); };
    document.getElementById('cmdTrigger')?.addEventListener('click', open);
    document.getElementById('heroSearchBtn')?.addEventListener('click', open);
    ov.addEventListener('click', ev => { if (ev.target === ov) ov.classList.remove('open'); });
    inp.addEventListener('input', () => renderRes(inp.value));
    window.addEventListener('keydown', ev => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') {
        ev.preventDefault();
        if (ov.classList.contains('open')) ov.classList.remove('open');
        else open();
        return;
      }
      if (!ov.classList.contains('open')) return;
      if (ev.key === 'Escape') { ov.classList.remove('open'); return; }
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        if (!matches.length) return;
        sel = (sel + (ev.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
        resEl.querySelectorAll('.cmd-item').forEach((el, i) => {
          el.classList.toggle('selected', i === sel);
          if (i === sel) el.scrollIntoView({ block: 'nearest' });
        });
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        runItem(matches[sel]);
      }
    });
  }

  // Cross-site blue glossary term auto-linking
  glossaryReady.then(() => {
    if (!cfg.skipAutoTermLink) window.linkGlossaryTerms?.(document.querySelector('main.main') || document.body);
    window.observeGlossaryDynamicProse?.();
  });

  applyTheme(getInitialTheme());
  requestAnimationFrame(masterLoop);
}
