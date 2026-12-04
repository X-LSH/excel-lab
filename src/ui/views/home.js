/**
 * 首页：搜索入口 + 分类 + 常用函数 + 需求场景。
 */

import { h } from '../dom.js';
import { icon } from '../icons.js';
import { CATEGORIES, FUNCTIONS, POPULAR, SCENARIOS, countByCategory, getFunction } from '../../data/index.js';
import { categoryCard, functionCard, scenarioCard, sectionTitle } from '../components/cards.js';
import { store } from '../store.js';

const QUICK = ['按地区汇总', '两列合并', '去重', '查不到时提示', '计算工作日', '提取身份证生日'];

export function renderHome() {
  const counts = countByCategory();
  const input = h('input', {
    type: 'search',
    id: 'hero-search-input',
    autocomplete: 'off',
    spellcheck: 'false',
    placeholder: '搜函数名，或直接说需求：「按地区汇总」「把两列合并」',
    'aria-label': '搜索函数或需求',
  });

  const form = h('form', {
    class: 'hero-search',
    role: 'search',
    onsubmit: (ev) => {
      ev.preventDefault();
      const q = input.value.trim();
      location.hash = q ? `#/functions?q=${encodeURIComponent(q)}` : '#/functions';
    },
  }, icon('search'), input, h('button', { class: 'btn btn-primary btn-sm', type: 'submit' }, '搜索'));

  const recent = store.recent().map(getFunction).filter(Boolean).slice(0, 6);
  const favs = store.favorites().map(getFunction).filter(Boolean).slice(0, 6);

  const el = h('div', { class: 'container page' },
    h('section', { class: 'hero' },
      h('h1', {}, '知道想做什么，却不知道该用哪个函数？'),
      h('p', {}, '这里收录了 200 多个 Excel 函数的详细说明，每个示例都由自研求值引擎实时计算，并配成分步动画——你能看到公式一步步是怎么算出结果的。'),
      form,
      h('div', { class: 'hero-hints' },
        h('span', {}, '试试：'),
        QUICK.map((q) => h('a', { class: 'chip', href: `#/functions?q=${encodeURIComponent(q)}` }, q)))),

    h('section', { class: 'section' },
      sectionTitle('按需求查', { href: '#/scenarios', linkText: '全部场景' }),
      h('div', { class: 'grid-cards' }, SCENARIOS.slice(0, 8).map((s) => scenarioCard(s)))),

    h('section', { class: 'section' },
      sectionTitle('常用函数', { href: '#/functions', linkText: '全部函数' }),
      h('div', { class: 'grid-cards' }, POPULAR.map((name) => functionCard(getFunction(name))))),

    h('section', { class: 'section' },
      sectionTitle('按分类浏览'),
      h('div', { class: 'grid-cards' }, CATEGORIES.map((c) => categoryCard(c, counts.get(c.id) ?? 0)))),

    recent.length
      ? h('section', { class: 'section' },
        sectionTitle('最近查看'),
        h('div', { class: 'grid-cards' }, recent.map((f) => functionCard(f))))
      : null,

    favs.length
      ? h('section', { class: 'section' },
        sectionTitle('我的收藏'),
        h('div', { class: 'grid-cards' }, favs.map((f) => functionCard(f))))
      : null,

    h('section', { class: 'section' },
      h('div', { class: 'callout' },
        icon('flask'),
        h('div', {},
          h('strong', {}, '想自己动手试？'),
          h('p', {}, '打开沙盒，改数据、改公式，动画会跟着重新计算。'),
          h('a', { class: 'btn btn-sm', href: '#/playground', style: { marginTop: '0.5rem' } }, '进入沙盒')))));

  setTimeout(() => input.focus({ preventScroll: true }), 60);
  return { el };
}

export { FUNCTIONS };
