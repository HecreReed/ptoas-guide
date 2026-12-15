#!/usr/bin/env node
// Run from any directory with Node 18+. No packages, build output or site credentials.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script, runInNewContext } from 'node:vm';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const read = file => readFileSync(file, 'utf8');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const json = file => {
  try { return JSON.parse(read(file)); }
  catch (err) { throw Error(`${file}: ${err.message}`); }
};
const line = (text, needle, start = 0) => {
  const index = text.indexOf(needle, start);
  return index < 0 ? undefined : text.slice(0, index).split('\n').length;
};

// Exercise the same order, family lookup and architecture resolution as the site.
async function catalog() {
  const files = new Map();
  async function loadGuideCatalogs(kind, groups) {
    return Object.fromEntries(groups.map(group => {
      const file = `content/${kind}/${group}.json`;
      const data = json(file);
      files.set(file, data);
      return [group, data];
    }));
  }
  const scripts = ['glossary-data', 'ops-ascend', 'ascend-arch-profiles'];
  const source = scripts.map(name => read(`js/${name}.js`)).join('\n');
  const {ops, terms, index, resolve} = await runInNewContext(source + `
    Promise.all([ascendReady, glossaryReady]).then(([ops]) => ({
      ops, terms: GLOSSARY_TERMS, index: ASCEND_INDEX, resolve: window.resolveAscendOpForArch
    }))`, { loadGuideCatalogs, window: {} });
  const docs = json('docs/manifest.json');
  return {ops, terms, index, resolve, files, docs};
}

function find(query, {ops, terms, docs}) {
  const viz = 'js/viz-ascend-vpto.js';
  const drawing = read(viz);
  const dispatch = drawing.indexOf('function drawAscendVptoOpViz');
  const sources = new Map();
  function entryLine(file, key) {
    if (!sources.has(file)) sources.set(file, read(file));
    return line(sources.get(file), `  "${key}": {`);
  }
  const entries = [
    ...ops.map(op => {
      const kind = op.viz.kind;
      return {
        id: 'pto.' + op.id, key: op.id, file: op.sourceFile,
        line: entryLine(op.sourceFile, op.id),
        archOverrides: ['a3', 'a5'].filter(arch => op[arch]),
        viz: { kind, file: viz, line: line(drawing, `case '${kind}':`, dispatch) },
        code: ['js/ops-ascend.js', 'js/ascend-arch-profiles.js', 'js/page-common.js'],
        url: 'ascend/#op-' + op.id
      };
    }),
    ...terms.map(term => {
      const file = `content/terms/${term.cat}.json`;
      return {
        id: term.term, key: term.slug, file, line: entryLine(file, term.slug),
        code: ['js/page-glossary-term.js', 'js/term-linker.js'], url: `glossary/${term.slug}/`
      };
    }),
    ...docs.docs.map(d => ({
      id: d.id, title: d.title, file: 'docs/' + d.path, code: ['js/page-docs.js'],
      url: 'docs/#doc=' + encodeURIComponent(d.id)
    }))
  ];
  const input = query.trim();
  const url = new URL(input, 'https://hecrereed.github.io/ptoas-guide/');
  const fragment = decodeURIComponent(url.hash.slice(1));
  const route = decodeURIComponent(url.pathname).replace(/^\/(ptoas-guide\/)?/, '').replace(/index\.html$/, '');
  const term = route.match(/^glossary\/([\w-]+)\/?$/);
  if (fragment.startsWith('op-')) {
    const op = entries.find(e => e.id === 'pto.' + fragment.slice(3));
    if (!op) return [];
    const arch = url.searchParams.get('arch') === 'a3' ? 'a3' : 'a5';
    return [{...op, arch, url: `ascend/?arch=${arch}#op-${op.key}`}];
  }
  if (fragment.startsWith('doc=')) return entries.filter(e => e.id === fragment.slice(4));
  if (term) return entries.filter(e => e.url === `glossary/${term[1]}/`);
  const file = join(route, 'index.html');
  if (/^(?:[a-z0-9-]+\/)*index\.html$/.test(file) && existsSync(file)) {
    const html = read(file);
    const scripts = [...html.matchAll(/src="(?:\.\.?\/)*(js\/[^"?]+\.js)/g)].map(m => m[1]);
    const shared = ['js/core.js', 'js/guide-edit.js', 'js/glossary-data.js', 'js/term-linker.js'];
    const code = scripts.filter(path => !shared.includes(path)).reverse();
    const row = fragment ? line(html, `id="${fragment}"`) : 1;
    return row ? [{id: fragment || route || '/', file, line: row, code}] : [];
  }
  const q = input.toLowerCase();
  const exact = entries.filter(e => [e.key, e.id, e.file].some(id => id?.toLowerCase() === q));
  return exact.length ? exact : entries.filter(e => [e.id, e.title, e.file].join(' ').toLowerCase().includes(q));
}

function check({ops, terms, index, docs, files, resolve}) {
  for (const name of readdirSync('js').filter(name => name.endsWith('.js'))) {
    new Script(read('js/' + name), {filename: name});
  }
  const keys = new Set();
  for (const [file, data] of files) {
    // The canonical form also catches duplicate JSON keys silently discarded by JSON.parse.
    assert(read(file).replace(/\r\n/g, '\n') === JSON.stringify(data, null, 2) + '\n', `${file}: 请检查重复键或两空格 JSON 格式`);
    for (const key of Object.keys(data)) {
      const id = dirname(file) + '/' + key;
      assert(/^[\w.-]+$/.test(key) && !keys.has(id), `条目重复或无效 ${id}`);
      keys.add(id);
    }
  }
  assert.equal(keys.size, index.length + terms.length, '内容与索引数量不一致');
  assert.equal(new Set(ops.map(o => o.id)).size, index.length, 'Op 缺失、重复或分组有误');
  const strings = (record, fields, label) => {
    for (const field of fields) {
      const value = record[field];
      assert(typeof value === 'string' && value.trim(), `${label}.${field} 应为非空文本`);
    }
  };
  const list = (values, label) => {
    assert(Array.isArray(values) && values.length && values.every(v => typeof v === 'string' && v.trim()),
      `${label} 应为文本列表`);
  };
  const viz = read('js/viz-ascend-vpto.js').split('function drawAscendVptoOpViz').at(-1);
  const fields = ['api', 'purpose', 'operands', 'semantics', 'tip', 'stmt', 'module', 'cpp', 'vpto'];
  for (const op of ops) {
    const raw = files.get(op.sourceFile)[op.id];
    strings(raw, fields, op.id);
    list(raw.rules, op.id + '.rules');
    assert(viz.includes(`case '${op.viz.kind}':`), `${op.id} 没有动图分支 ${op.viz.kind}`);
    const allowed = [...fields, 'rules', 'diffSummary', 'a3', 'a5'];
    for (const key of Object.keys(raw)) assert(allowed.includes(key), `${op.id} 未知字段 ${key}`);
    for (const arch of ['a3', 'a5']) {
      const id = op.id + '.' + arch;
      if (arch in raw) {
        const over = raw[arch];
        assert(over && typeof over === 'object' && !Array.isArray(over), id);
        for (const key of Object.keys(over)) {
          if (key === 'rules') list(over.rules, id + '.rules');
          else if (key === 'supported') assert(typeof over.supported === 'boolean', id + '.supported');
          else {
            assert(['purpose','operands','semantics','tip','module','cpp','vpto','compatBadge','diffNote'].includes(key),
              `${id} 未知字段 ${key}`);
            strings(over, [key], id);
          }
        }
      }
      const view = resolve(op, arch);
      strings(view, ['purpose', 'operands', 'semantics', 'tip', 'module', 'cpp', 'archDiffSummary'], id);
      list(view.rules, id + '.rules');
    }
  }
  const slugs = new Set(terms.map(t => t.slug));
  for (const slug of readdirSync('glossary')) {
    if (existsSync(`glossary/${slug}/index.html`)) assert(slugs.has(slug), `缺少词条 ${slug}`);
  }
  for (const t of terms) {
    const page = `glossary/${t.slug}/index.html`;
    assert(read(page).includes(`data-term-slug="${t.slug}"`), page);
    assert(/^[a-z0-9-]+$/.test(t.slug), t.slug);
    strings(t, ['term', 'full', 'desc', 'scope'], t.slug);
    if (t.href) {
      const [path, anchor] = t.href.split('#');
      assert(/^[a-z0-9/-]+\/$/.test(path), t.href);
      const target = read(path + 'index.html');
      if (anchor) assert(target.includes(`id="${anchor}"`), t.href);
    }
    for (const key of ['aliases', 'pitfalls', 'related']) list(t[key], t.slug + '.' + key);
    for (const slug of t.related) assert(slugs.has(slug), `${t.slug} 引用了未知词条 ${slug}`);
    for (const spec of t.specs) strings(spec, ['k', 'v'], t.slug);
    for (const card of t.mechanics) strings(card, ['title', 'body'], t.slug);
    if (t.example) strings(t.example, ['lang', 'code'], t.slug);
  }
  assert.equal(docs.docs.length, docs.totalDocs, '文档索引数量有误');
  assert.equal(new Set(docs.docs.map(d => d.id)).size, docs.totalDocs, '文档索引重复');
  for (const doc of docs.docs) {
    assert(doc.path === 'content/' + doc.id && existsSync('docs/' + doc.path), doc.id);
  }
  console.log(`通过 · ${ops.length} 个 Op × A3/A5 · ${terms.length} 条术语 · ${docs.docs.length} 篇文档 · JS 语法`);
}

function publish(dryRun) {
  const remote = git('remote', 'get-url', '--push', '--all', 'origin');
  assert(/^(https:\/\/github\.com\/|git@github\.com:)HecreReed\/ptoas-guide(?:\.git)?$/i.test(remote),
    'origin 必须指向 HecreReed/ptoas-guide');
  assert(!git('status', '--porcelain'), '请先仅提交本次修改，保持工作区干净');
  const head = git('rev-parse', 'HEAD');
  git('fetch', 'origin', 'main');
  const base = git('rev-parse', 'FETCH_HEAD');
  if (base === head) return console.log('main 已是当前版本');
  assert(git('merge-base', base, head) === base, 'main 已更新，请先整合远端修改并重新验证');
  console.log(git('log', '--oneline', `${base}..${head}`));
  console.log(git('diff', '--shortstat', base, head));
  git('diff', '--check', base, head);
  execFileSync('git', ['push', ...(dryRun ? ['--dry-run'] : []), 'origin', head + ':refs/heads/main'], {stdio: 'inherit'});
}

const [command, ...args] = process.argv.slice(2);
try {
  if (command === 'find' && args.length) {
    const results = find(args.join(' '), await catalog());
    console.log(JSON.stringify(results, null, 2));
    if (!results.length) process.exitCode = 1;
  } else if (command === 'check' && !args.length) {
    check(await catalog());
  } else if (command === 'publish' && (!args.length || (args.length === 1 && args[0] === '--dry-run'))) {
    check(await catalog());
    publish(args.includes('--dry-run'));
  } else {
    console.log('node tools/guide.mjs find <URL、Op、术语或文档名> | check | publish [--dry-run]');
    if (command && command !== '--help') process.exitCode = 1;
  }
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
