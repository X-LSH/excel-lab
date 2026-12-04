/**
 * 卡片与列表项。
 */

import { h, highlight } from '../dom.js';
import { icon } from '../icons.js';
import { CATEGORY_BY_ID } from '../../data/categories.js';

export function functionCard(entry, { tokens = [] } = {}) {
  const cat = CATEGORY_BY_ID.get(entry.category);
  return h('a', { class: 'card', href: `#/f/${entry.name}` },
    h('div', { class: 'card-title' },
      h('span', { class: 'card-name' }, highlight(entry.name, tokens)),
      h('span', { class: 'card-cn' }, highlight(entry.cn ?? '', tokens))),
    h('p', { class: 'card-desc' }, highlight(entry.summary ?? '', tokens)),
    h('div', { class: 'card-foot' },
      cat ? h('span', { class: 'chip' }, cat.name) : null,
      entry.since ? h('span', { class: 'badge' }, entry.since) : null,
      (entry.tags ?? []).slice(0, 2).map((t) => h('span', { class: 'chip' }, highlight(t, tokens)))));
}

export function scenarioCard(scenario, { tokens = [] } = {}) {
  return h('a', { class: 'card scenario-card', href: `#/s/${scenario.id}` },
    h('div', { class: 'card-title' }, h('span', {}, highlight(scenario.title, tokens))),
    h('p', { class: 'card-desc' }, highlight(scenario.desc ?? '', tokens)),
    h('div', { class: 'scenario-recipe' }, scenario.recipe ?? ''),
    h('div', { class: 'card-foot' },
      (scenario.functions ?? []).slice(0, 4).map((f) => h('span', { class: 'chip chip-accent' }, f))));
}

export function categoryCard(cat, count) {
  return h('a', { class: 'card', href: `#/functions?cat=${cat.id}` },
    h('div', { class: 'card-title' },
      h('span', {}, cat.name),
      h('span', { class: 'card-cn' }, cat.en)),
    h('p', { class: 'card-desc' }, cat.desc),
    h('div', { class: 'card-foot' }, h('span', { class: 'chip' }, `${count} 个函数`)));
}

export function emptyState(text, extra) {
  return h('div', { class: 'empty' },
    h('p', {}, text),
    extra ? h('p', { class: 'faint', style: { marginTop: '0.4rem' } }, extra) : null);
}

export function breadcrumb(items) {
  return h('nav', { class: 'breadcrumb', 'aria-label': '面包屑' },
    items.flatMap((item, i) => [
      i > 0 ? h('span', { 'aria-hidden': 'true' }, '/') : null,
      item.href ? h('a', { href: item.href }, item.label) : h('span', {}, item.label),
    ]));
}

export function sectionTitle(title, { href, linkText } = {}) {
  return h('div', { class: 'section-head' },
    h('h2', {}, title),
    href ? h('a', { href }, linkText ?? '查看全部') : null);
}

export function favoriteButton(name, isFav, onToggle) {
  const btn = h('button', {
    class: 'btn btn-sm',
    type: 'button',
    'aria-pressed': String(isFav),
    onclick: onToggle,
  }, icon('star'), h('span', {}, isFav ? '已收藏' : '收藏'));
  return btn;
}
