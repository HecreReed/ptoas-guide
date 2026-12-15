// GitHub handles sign-in and permissions. These controls only link or copy.
'use strict';

const GUIDE_REPO = 'https://github.com/HecreReed/ptoas-guide';

function guideEditButton(container, target) {
  if (!container) return;
  const tools = document.createElement('span');
  tools.className = 'guide-edit no-term-link';
  tools.innerHTML = `
    <a target="_blank" rel="noopener noreferrer" title="在 GitHub 编辑">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16 12-12a2.83 2.83 0 0 1 4 4L8 20l-5 1zM14 6l4 4M13 21h8"/></svg>编辑
    </a>
    <button type="button" title="复制页面与源码位置" aria-label="复制页面与源码位置">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h1"/>
      </svg>
    </button><span role="status"></span>`;
  const link = tools.querySelector('a');
  const status = tools.querySelector('[role=status]');
  const button = tools.querySelector('button');
  const path = target.file.split('/').map(encodeURIComponent).join('/');
  link.href = GUIDE_REPO + '/edit/main/' + path;
  link.setAttribute('aria-label', '在 GitHub 编辑 ' + target.title);
  let timer;
  button.addEventListener('click', async () => {
    const url = new URL(target.url || '', location.origin + location.pathname);
    const text = [
      target.title, url.href,
      GUIDE_REPO + '/blob/main/' + path,
      target.key && '条目 ' + target.key,
      target.code.length && target.code.join(' · '),
      target.context?.()
    ].filter(Boolean).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = '已复制';
      clearTimeout(timer);
      timer = setTimeout(() => { status.textContent = ''; }, 1600);
    } catch {
      window.prompt('复制页面与源码位置', text);
    }
  });
  container.append(tools);
}

// Topic pages keep their narrative in HTML and their simulations in page-specific JS.
document.addEventListener('DOMContentLoaded', () => {
  if (document.body.dataset.termSlug) return;
  const root = new URL(document.body.dataset.root, location.href);
  const route = location.pathname.slice(root.pathname.length);
  const file = route.endsWith('index.html') ? route : route + 'index.html';
  const code = Array.from(document.scripts, s => s.src.match(/\/js\/(page-[\w-]+\.js)/)?.[1])
    .filter(name => name && name !== 'page-common.js').map(name => 'js/' + name);
  const hero = document.querySelector('.hero-inner');
  if (hero) {
    const actions = hero.querySelector('.hero-actions') || hero.appendChild(document.createElement('div'));
    actions.classList.add('hero-actions');
    guideEditButton(actions, { title: hero.querySelector('h1').textContent, file, code });
  }
  for (const head of document.querySelectorAll('section.chapter[id] > .chapter-head')) {
    const id = head.parentElement.id;
    if (id === 'sec-ops' || id === 'sec-ptoas-docs') continue;
    guideEditButton(head, {
      title: head.querySelector('h2').textContent, file, url: '#' + id,
      code: id === 'sec-lab' ? ['js/labs.js', ...code] : code
    });
  }
});
