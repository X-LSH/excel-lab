/**
 * 示例演示容器：把一个示例渲染成「标题 + 说明 + 播放器」。
 */

import { h, clear } from '../dom.js';
import { buildModel, createParseError, createPlayer } from './player.js';

export function createDemo(example, { autoPlay = true, showText = true } = {}) {
  const model = buildModel(example);
  if (model.parseError) {
    return { el: createParseError(model), player: null, model };
  }
  const player = createPlayer(model, { autoPlay, note: example.note ?? '' });
  const el = h('div', { class: 'demo' },
    showText && example.title ? h('h3', {}, example.title) : null,
    showText && example.desc ? h('p', { class: 'dim', style: { marginBottom: '0.6rem' } }, example.desc) : null,
    player.el);
  return { el, player, model };
}

/** 多示例切换：标签页 + 播放器。 */
export function createExampleTabs(examples, { autoPlay = true } = {}) {
  const demoHost = h('div', { class: 'demo-host' });
  const tabs = h('div', { class: 'example-tabs', role: 'tablist', 'aria-label': '示例' });
  let current = null;
  let activeIndex = 0;

  const buttons = examples.map((ex, i) => h('button', {
    class: 'chip',
    type: 'button',
    role: 'tab',
    id: `example-tab-${i}`,
    'aria-selected': String(i === 0),
    'aria-pressed': String(i === 0),
    onclick: () => show(i),
  }, `${i + 1}. ${ex.title ?? `示例 ${i + 1}`}`));

  tabs.append(...buttons);

  function show(i) {
    activeIndex = i;
    buttons.forEach((b, k) => {
      b.setAttribute('aria-selected', String(k === i));
      b.setAttribute('aria-pressed', String(k === i));
    });
    if (current?.player) current.player.destroy();
    clear(demoHost);
    current = createDemo(examples[i], { autoPlay: autoPlay && i === 0 });
    demoHost.appendChild(current.el);
  }

  if (examples.length > 1) show(0);
  else if (examples.length === 1) {
    current = createDemo(examples[0], { autoPlay });
    demoHost.appendChild(current.el);
  }

  return {
    el: h('div', {}, examples.length > 1 ? tabs : null, demoHost),
    get player() {
      return current?.player ?? null;
    },
    get activeIndex() {
      return activeIndex;
    },
    destroy() {
      current?.player?.destroy();
    },
  };
}
