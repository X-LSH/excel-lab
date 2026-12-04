/**
 * 机制可视化：把函数实现吐出的 visual 负载画出来。
 * 未知类型返回 null，播放器会退回纯文字说明。
 */

import { h } from '../dom.js';
import { isErr, serialToParts } from '../../core/values.js';

const pad2 = (n) => String(n).padStart(2, '0');

function head(title, right) {
  return h('div', { class: 'viz-head' },
    h('span', { class: 'viz-title' }, title),
    right ? h('span', { class: 'viz-tally' }, right) : null);
}

function itemChip(item, isCurrent) {
  return h('span', {
    class: ['viz-item', item.state === 'hit' ? 'is-hit' : item.state === 'miss' ? 'is-miss' : '', isCurrent ? 'is-current' : ''],
  },
  item.addr ? h('span', { class: 'addr' }, item.addr) : null,
  h('span', { class: 'val' }, item.text === '' || item.text === undefined ? '（空）' : item.text),
  item.value !== undefined && item.value !== '' ? h('span', { class: 'addr' }, `→ ${item.value}`) : null);
}

function criteria(v) {
  const items = v.items ?? [];
  return h('div', { class: 'viz' },
    head('逐行判断条件', v.tally ? `${v.tally.label}：${v.tally.value}` : null),
    h('div', { class: 'viz-items' }, items.map((it, i) => itemChip(it, i === v.current))));
}

function lookup(v) {
  const items = v.items ?? [];
  return h('div', { class: 'viz' },
    head(v.note ?? '查找过程', `查找值 ${v.needle ?? ''}`),
    h('div', { class: 'viz-items' }, items.map((it, i) => itemChip(it, i === v.current))),
    v.resultText !== undefined
      ? h('div', { class: 'viz-result' },
        h('span', {}, v.resultAddr ? `取出 ${v.resultAddr}` : '取出'),
        h('span', { class: 'arrow' }, '→'),
        h('span', { class: 'out' }, v.resultText === '' ? '（空）' : v.resultText))
      : null);
}

function chars(v) {
  const text = String(v.text ?? '');
  const marks = v.marks ?? [];
  const roleOf = (i) => marks.find((m) => i >= m.from && i < m.to)?.role;
  const nodes = [...text].map((ch, i) => {
    const role = roleOf(i);
    return h('span', {
      class: ['viz-char', ch === ' ' ? 'is-space' : '', role ? `is-${role}` : ''],
    }, ch === ' ' ? '␣' : ch);
  });
  return h('div', { class: 'viz' },
    head('字符标尺'),
    h('div', { class: 'viz-chars' }, nodes.length ? nodes : h('span', { class: 'faint' }, '（空文本）')),
    v.result !== undefined
      ? h('div', { class: 'viz-result' },
        h('span', {}, '结果'),
        h('span', { class: 'arrow' }, '→'),
        h('span', { class: 'out' }, v.result === '' ? '（空）' : v.result))
      : null);
}

function sortViz(v) {
  const items = v.items ?? [];
  return h('div', { class: 'viz' },
    head(v.note ?? '排序'),
    h('div', { class: 'viz-items' }, items.map((it, i) => h('span', {
      class: ['viz-item', it.state === 'hit' ? 'is-hit' : ''],
    },
    h('span', { class: 'addr' }, `#${i + 1}`),
    h('span', { class: 'val' }, it.label ?? ''),
    it.value !== undefined && it.value !== '' ? h('span', { class: 'addr' }, `｜${it.value}`) : null))));
}

function bars(v) {
  const items = v.items ?? [];
  const max = Math.max(...items.map((it) => Math.abs(Number(it.value) || 0)), 1);
  return h('div', { class: 'viz' },
    head(v.label ?? '数值对比'),
    h('div', { class: 'viz-bars' }, items.map((it) => {
      const val = Number(it.value) || 0;
      const pct = Math.max(Math.round((Math.abs(val) / max) * 100), 4);
      return h('div', { class: ['viz-bar', it.state === 'hit' ? 'is-hit' : it.state === 'miss' ? 'is-miss' : ''] },
        h('div', { class: 'bar', style: { height: `${pct}%` } }),
        h('span', { class: 'cap' }, it.label ?? ''));
    })),
    h('div', { class: 'viz-items' }, items.map((it) => h('span', { class: 'viz-item' },
      h('span', { class: 'addr' }, it.label ?? ''),
      h('span', { class: 'val' }, String(it.value ?? ''))))));
}

function branch(v) {
  const tests = v.tests ?? [];
  return h('div', { class: 'viz' },
    head('条件判断'),
    h('div', { class: 'viz-tests' }, tests.map((t) => h('div', {
      class: ['viz-test', t.pass ? 'is-pass' : 'is-fail'],
    },
    h('span', { class: 'dot' }),
    h('span', {}, t.expr ?? ''),
    h('span', { class: 'val' }, `= ${t.value ?? ''}`)))),
    v.chosen ? h('div', { class: 'viz-chosen' }, `→ ${v.chosen}`) : null);
}

function note(v) {
  return h('div', { class: 'viz' },
    head(v.label ?? '过程'),
    h('div', { class: 'viz-result' },
      v.from !== undefined ? h('span', {}, String(v.from)) : null,
      v.from !== undefined ? h('span', { class: 'arrow' }, '→') : null,
      h('span', { class: 'out' }, String(v.to ?? ''))));
}

function dateViz(v) {
  const p = v.parts ?? serialToParts(v.serial ?? 0);
  return h('div', { class: 'viz' },
    head(v.label ?? '日期'),
    h('div', { class: 'viz-date' },
      h('span', { class: 'serial' }, `序列值 ${Math.floor(v.serial ?? 0)}`),
      h('span', { class: 'human' }, `${p.y}-${pad2(p.m)}-${pad2(p.d)}`)));
}

function tally(v) {
  const items = v.items ?? [];
  return h('div', { class: 'viz' },
    head(v.label ?? '累计', String(v.value ?? '')),
    h('div', { class: 'viz-items' }, items.map((it) => h('span', {
      class: ['viz-item', it.state === 'hit' ? 'is-hit' : it.state === 'miss' ? 'is-miss' : ''],
    },
    h('span', { class: 'val' }, it.text ?? ''),
    it.value !== undefined ? h('span', { class: 'addr' }, `= ${it.value}`) : null))));
}

const RENDERERS = {
  criteria,
  lookup,
  chars,
  sort: sortViz,
  bars,
  branch,
  note,
  date: dateViz,
  tally,
};

export function renderViz(visual) {
  if (!visual || typeof visual !== 'object') return null;
  const fn = RENDERERS[visual.type];
  if (!fn) return null;
  try {
    return fn(visual);
  } catch {
    return null;
  }
}

export { isErr };
