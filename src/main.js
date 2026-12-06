/**
 * 应用入口：路由分发、主题、页头搜索、提示条。
 */

import { onRoute, parseRoute } from './ui/router.js';
import { store, THEMES } from './ui/store.js';
import { clear, h } from './ui/dom.js';
import { FUNCTIONS, SCENARIOS } from './data/index.js';
import { buildIndex } from './ui/search.js';
import { renderHome } from './ui/views/home.js';
import { renderList } from './ui/views/list.js';
import { renderDetail } from './ui/views/detail.js';
import { renderScenarioDetail, renderScenarioList } from './ui/views/scenarios.js';
import { renderPlayground } from './ui/views/playground.js';
import { emptyState } from './ui/components/cards.js';

const main = document.getElementById('main');
const toastEl = document.getElementById('toast');
const themeButtons = [...document.querySelectorAll('.theme-opt')];
const headerForm = document.getElementById('header-search');
const headerInput = document.getElementById('header-search-input');

const index = buildIndex(FUNCTIONS);
let cleanup = null;
let toastTimer = null;

function toast(message) {
  if (!toastEl) return;
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1800);
}

function applyTheme(theme) {
  const next = THEMES.includes(theme) ? theme : 'dark';
  document.documentElement.dataset.theme = next;
  store.setTheme(next);
  themeButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.theme === next)));
}

function updateNav(route) {
  const first = route.segments[0] ?? '';
  const current = first === 'f' ? 'functions' : first === 's' ? 'scenarios' : first;
  document.querySelectorAll('.site-nav a[data-nav]').forEach((a) => {
    if (a.dataset.nav === current) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  const q = route.query.get('q') ?? '';
  if (headerInput && document.activeElement !== headerInput) headerInput.value = q;
}

function render(route) {
  if (cleanup) {
    cleanup();
    cleanup = null;
  }
  clear(main);

  let view;
  const [head, second] = route.segments;
  if (!head) view = renderHome();
  else if (head === 'functions') view = renderList({ route, index });
  else if (head === 'f' && second) view = renderDetail({ route, toast });
  else if (head === 'scenarios') view = renderScenarioList();
  else if (head === 's' && second) view = renderScenarioDetail({ route });
  else if (head === 'playground') view = renderPlayground({ route });
  else {
    view = {
      el: h('div', { class: 'container page' },
        emptyState('页面不存在'),
        h('div', { style: { marginTop: '1rem', textAlign: 'center' } },
          h('a', { class: 'btn', href: '#/' }, '回到首页'))),
    };
  }

  main.appendChild(view.el);
  if (view.cleanup) cleanup = view.cleanup;
  updateNav(route);
  window.scrollTo({ top: 0, behavior: 'instant' });
}

applyTheme(store.theme());

themeButtons.forEach((b) => b.addEventListener('click', () => applyTheme(b.dataset.theme)));

headerForm?.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const q = headerInput.value.trim();
  location.hash = q ? `#/functions?q=${encodeURIComponent(q)}` : '#/functions';
});

document.addEventListener('keydown', (ev) => {
  if (ev.key !== '/' || ev.metaKey || ev.ctrlKey || ev.altKey) return;
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) return;
  ev.preventDefault();
  headerInput?.focus();
  headerInput?.select();
});

onRoute(render);
render(parseRoute());
