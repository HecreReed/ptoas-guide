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

const GLOSSARY_TERMS = [];
const GLOSSARY_BY_SLUG = new Map();
const termGroups = GLOSSARY_CATEGORIES.slice(1).map(category => category.id);
const glossaryReady = loadGuideCatalogs('terms', termGroups).then(catalogs => {
  for (const cat of termGroups) {
    for (const [slug, fields] of Object.entries(catalogs[cat] || {})) {
      const term = { ...fields, slug, cat };
      GLOSSARY_TERMS.push(term);
      GLOSSARY_BY_SLUG.set(slug, term);
    }
  }
});
