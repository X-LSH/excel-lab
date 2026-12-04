/**
 * 函数详情：语法、参数、说明、动画示例、易错点、相关函数。
 */

import { h } from '../dom.js';
import { icon } from '../icons.js';
import { CATEGORY_BY_ID, FUNCTIONS, getFunction } from '../../data/index.js';
import { breadcrumb, emptyState, favoriteButton } from '../components/cards.js';
import { createExampleTabs } from '../components/demo.js';
import { store } from '../store.js';
import { navigate } from '../router.js';

function syntaxNode(syntax, entry) {
  const params = new Set((entry.params ?? []).map((p) => String(p.name).toLowerCase()));
  const fnName = String(entry.name).toUpperCase();
  const frag = document.createDocumentFragment();
  const re = /[A-Za-z_][A-Za-z0-9_.]*/g;
  let last = 0;
  let m = re.exec(syntax);
  while (m) {
    if (m.index > last) frag.append(syntax.slice(last, m.index));
    const token = m[0];
    if (token.toUpperCase() === fnName) frag.append(h('span', { class: 'fn' }, token));
    else if (params.has(token.toLowerCase())) frag.append(h('span', { class: 'arg' }, token));
    else frag.append(token);
    last = m.index + token.length;
    m = re.exec(syntax);
  }
  frag.append(syntax.slice(last));
  return frag;
}

export function renderDetail({ route, toast }) {
  const name = decodeURIComponent(route.segments[1] ?? '');
  const entry = getFunction(name);

  if (!entry) {
    return {
      el: h('div', { class: 'container page' },
        breadcrumb([{ label: '首页', href: '#/' }, { label: '函数库', href: '#/functions' }, { label: '未找到' }]),
        emptyState(`没有找到函数 ${name}`, '可能拼写有误，或这个函数还没有收录'),
        h('div', { style: { marginTop: '1rem' } },
          h('a', { class: 'btn', href: '#/functions' }, '浏览全部函数'))),
    };
  }

  store.pushRecent(entry.name);
  const cat = CATEGORY_BY_ID.get(entry.category);
  let isFav = store.isFavorite(entry.name);
  const favBtn = favoriteButton(entry.name, isFav, () => {
    isFav = store.toggleFavorite(entry.name);
    favBtn.setAttribute('aria-pressed', String(isFav));
    favBtn.querySelector('span').textContent = isFav ? '已收藏' : '收藏';
    toast?.(isFav ? `已收藏 ${entry.name}` : `已取消收藏 ${entry.name}`);
  });

  const examples = createExampleTabs(entry.examples ?? [], { autoPlay: true });
  const related = (entry.related ?? []).map(getFunction).filter(Boolean);

  const main = h('div', {},
    h('section', { class: 'panel' },
      h('div', { class: 'panel-title' }, '语法'),
      h('div', { class: 'syntax' }, syntaxNode(entry.syntax ?? `${entry.name}(...)`, entry)),
      entry.returns
        ? h('p', { class: 'dim', style: { marginTop: '0.7rem' } },
          h('strong', {}, '返回：'), `${entry.returns.type ?? ''} —— ${entry.returns.desc ?? ''}`)
        : null),

    h('section', { class: 'panel' },
      h('div', { class: 'panel-title' }, '参数'),
      (entry.params ?? []).length
        ? h('div', { class: 'table-wrap' },
          h('table', { class: 'data' },
            h('thead', {}, h('tr', {},
              h('th', { scope: 'col' }, '参数'),
              h('th', { scope: 'col' }, '含义'),
              h('th', { scope: 'col' }, '必填'),
              h('th', { scope: 'col' }, '说明'))),
            h('tbody', {}, (entry.params ?? []).map((p) => h('tr', {},
              h('td', {}, h('code', {}, p.name)),
              h('td', {}, p.cn ?? ''),
              h('td', {}, p.required ? h('span', { class: 'req' }, '必填') : h('span', { class: 'faint' }, '可选')),
              h('td', {}, p.desc ?? ''))))))
        : h('p', { class: 'dim' }, '这个函数不需要参数，直接写函数名加一对括号即可。')),

    h('section', { class: 'panel' },
      h('div', { class: 'panel-title' }, '详细说明'),
      h('div', { class: 'prose' }, (entry.description ?? []).map((d) => h('p', {}, d)))),

    h('section', { class: 'panel' },
      h('div', { class: 'panel-title' }, `动画演示（${(entry.examples ?? []).length} 个示例）`),
      examples.el),

    entry.notes?.length
      ? h('section', { class: 'panel' },
        h('div', { class: 'panel-title' }, '易错点'),
        h('ul', { class: 'note-list warn' }, entry.notes.map((n) => h('li', {}, n))))
      : null,

    entry.tips?.length
      ? h('section', { class: 'panel' },
        h('div', { class: 'panel-title' }, '使用技巧'),
        h('ul', { class: 'note-list' }, entry.tips.map((t) => h('li', {}, t))))
      : null);

  const aside = h('aside', { class: 'detail-aside' },
    h('div', { class: 'panel' },
      h('div', { class: 'row' },
        favBtn,
        h('a', { class: 'btn btn-sm', href: `#/playground?fn=${encodeURIComponent(entry.name)}` },
          icon('flask'), h('span', {}, '在沙盒中打开')))),
    related.length
      ? h('div', { class: 'panel' },
        h('div', { class: 'panel-title' }, '相关函数'),
        h('div', { class: 'side-list' }, related.map((r) => h('a', { href: `#/f/${r.name}` },
          h('span', {}, r.name), h('span', { class: 'count' }, r.cn ?? '')))))
      : null,
    cat
      ? h('div', { class: 'panel' },
        h('div', { class: 'panel-title' }, '所属分类'),
        h('a', { class: 'btn btn-sm', href: `#/functions?cat=${cat.id}` }, cat.name),
        h('p', { class: 'dim', style: { marginTop: '0.6rem', fontSize: '0.88rem' } }, cat.desc))
      : null,
    (entry.tags ?? []).length
      ? h('div', { class: 'panel' },
        h('div', { class: 'panel-title' }, '标签'),
        h('div', { class: 'row' }, entry.tags.map((t) => h('a', {
          class: 'chip',
          href: `#/functions?tag=${encodeURIComponent(t)}`,
        }, t))))
      : null);

  const el = h('div', { class: 'container page' },
    breadcrumb([
      { label: '首页', href: '#/' },
      { label: '函数库', href: '#/functions' },
      cat ? { label: cat.name, href: `#/functions?cat=${cat.id}` } : null,
      { label: entry.name },
    ].filter(Boolean)),
    h('header', { class: 'fn-head' },
      h('div', { class: 'fn-title' },
        h('h1', {}, entry.name),
        h('span', { class: 'fn-cn' }, entry.cn ?? '')),
      h('p', { class: 'fn-summary' }, entry.summary ?? ''),
      h('div', { class: 'fn-meta' },
        entry.since ? h('span', { class: 'badge' }, entry.since) : null,
        /365|2021/.test(entry.since ?? '') ? h('span', { class: 'badge badge-new' }, '新函数') : null)),
    h('div', { class: 'detail-layout' }, main, aside));

  return {
    el,
    cleanup: () => examples.destroy(),
  };
}

export { FUNCTIONS, navigate };
