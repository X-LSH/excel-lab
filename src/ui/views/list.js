/**
 * 函数库列表：分类 + 标签 + 实时搜索。
 */

import { h, clear, debounce, highlight } from '../dom.js';
import { icon } from '../icons.js';
import { CATEGORIES, FUNCTIONS, SCENARIOS, allTags, countByCategory } from '../../data/index.js';
import { emptyState, functionCard, scenarioCard } from '../components/cards.js';
import { search, tokenizeQuery } from '../search.js';
import { navigate } from '../router.js';

export function renderList({ route, index }) {
  const state = {
    q: route.query.get('q') ?? '',
    cat: route.query.get('cat') ?? '',
    tag: route.query.get('tag') ?? '',
  };

  const counts = countByCategory();
  const tags = allTags().slice(0, 26);

  const input = h('input', {
    type: 'search',
    id: 'list-search-input',
    autocomplete: 'off',
    spellcheck: 'false',
    value: state.q,
    placeholder: '函数名 / 中文名 / 需求描述',
    'aria-label': '搜索函数',
  });

  const resultBox = h('div', { class: 'results' });
  const countBox = h('div', { class: 'result-count', role: 'status', 'aria-live': 'polite' });
  const scenarioBox = h('div', {});

  const catLinks = CATEGORIES.map((c) => h('a', {
    href: `#/functions?cat=${c.id}`,
    'aria-current': String(state.cat === c.id),
    onclick: (ev) => {
      ev.preventDefault();
      state.cat = state.cat === c.id ? '' : c.id;
      sync();
    },
  }, h('span', {}, c.name), h('span', { class: 'count' }, String(counts.get(c.id) ?? 0))));

  const tagChips = tags.map(([tag, n]) => h('button', {
    class: 'chip',
    type: 'button',
    'aria-pressed': String(state.tag === tag),
    onclick: () => {
      state.tag = state.tag === tag ? '' : tag;
      sync();
    },
  }, `${tag} ${n}`));

  function syncUrl() {
    const params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.cat) params.set('cat', state.cat);
    if (state.tag) params.set('tag', state.tag);
    const qs = params.toString();
    history.replaceState(null, '', qs ? `#/functions?${qs}` : '#/functions');
  }

  function render() {
    const tokens = tokenizeQuery(state.q);
    let list = state.q ? search(state.q, { functions: index, scenarios: SCENARIOS }).functions : index;
    if (state.cat) list = list.filter((f) => f.category === state.cat);
    if (state.tag) list = list.filter((f) => (f.tags ?? []).includes(state.tag));

    catLinks.forEach((a, i) => a.setAttribute('aria-current', String(state.cat === CATEGORIES[i].id)));
    tagChips.forEach((b, i) => b.setAttribute('aria-pressed', String(state.tag === tags[i][0])));

    countBox.textContent = state.q || state.cat || state.tag
      ? `匹配到 ${list.length} 个函数`
      : `共 ${list.length} 个函数`;

    clear(resultBox);
    if (!list.length) {
      resultBox.appendChild(emptyState('没有找到匹配的函数', '换个说法试试，或直接描述你的需求'));
    } else {
      resultBox.appendChild(h('div', { class: 'grid-cards' }, list.map((f) => functionCard(f, { tokens }))));
    }

    clear(scenarioBox);
    if (state.q) {
      const hits = search(state.q, { functions: [], scenarios: SCENARIOS }).scenarios;
      if (hits.length) {
        scenarioBox.append(
          h('h2', { style: { margin: '1.75rem 0 0.8rem' } }, '相关的需求场景'),
          h('div', { class: 'grid-cards' }, hits.slice(0, 6).map((s) => scenarioCard(s, { tokens }))));
      }
    }
  }

  function sync() {
    syncUrl();
    render();
  }

  input.addEventListener('input', debounce(() => {
    state.q = input.value.trim();
    sync();
  }, 140));

  const el = h('div', { class: 'container page' },
    h('div', { class: 'page-head' },
      h('h1', {}, '函数库'),
      h('p', {}, '每个函数都有语法、参数说明、易错点和可播放的示例。点击函数名查看详情。')),
    h('div', { class: 'split' },
      h('aside', { class: 'sidebar', 'aria-label': '筛选' },
        h('div', { class: 'sidebar-group' },
          h('div', { class: 'sidebar-title' }, '分类'),
          h('div', { class: 'side-list' }, catLinks)),
        h('div', { class: 'sidebar-group' },
          h('div', { class: 'sidebar-title' }, '标签'),
          h('div', { class: 'row' }, tagChips))),
      h('div', {},
        h('div', { class: 'hero-search', style: { width: '100%', marginBottom: '0.9rem' } },
          icon('search'), input,
          h('button', {
            class: 'btn btn-sm btn-ghost',
            type: 'button',
            onclick: () => {
              state.q = '';
              state.cat = '';
              state.tag = '';
              input.value = '';
              sync();
            },
          }, '清除')),
        countBox,
        resultBox,
        scenarioBox)));

  render();
  return { el, focus: () => input.focus() };
}

export { navigate, highlight, FUNCTIONS };
