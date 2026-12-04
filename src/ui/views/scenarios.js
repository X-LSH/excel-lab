/**
 * 需求场景：列表与详情。
 */

import { h } from '../dom.js';
import { SCENARIOS, SCENARIO_BY_ID, getFunction } from '../../data/index.js';
import { breadcrumb, emptyState, scenarioCard, sectionTitle } from '../components/cards.js';
import { createDemo } from '../components/demo.js';

export function renderScenarioList() {
  const el = h('div', { class: 'container page' },
    h('div', { class: 'page-head' },
      h('h1', {}, '按需求查'),
      h('p', {}, '不确定该用哪个函数？先找到你的需求，每个场景都给出推荐函数和可直接播放的示例。')),
    h('div', { class: 'grid-cards' }, SCENARIOS.map((s) => scenarioCard(s))));
  return { el };
}

export function renderScenarioDetail({ route }) {
  const id = decodeURIComponent(route.segments[1] ?? '');
  const scenario = SCENARIO_BY_ID.get(id);

  if (!scenario) {
    return {
      el: h('div', { class: 'container page' },
        breadcrumb([{ label: '首页', href: '#/' }, { label: '按需求查', href: '#/scenarios' }, { label: '未找到' }]),
        emptyState(`没有找到场景 ${id}`),
        h('div', { style: { marginTop: '1rem' } }, h('a', { class: 'btn', href: '#/scenarios' }, '查看全部场景'))),
    };
  }

  const fns = (scenario.functions ?? []).map(getFunction).filter(Boolean);
  const demo = scenario.example ? createDemo(scenario.example, { autoPlay: true, showText: false }) : null;
  const others = SCENARIOS.filter((s) => s.id !== scenario.id).slice(0, 6);

  const el = h('div', { class: 'container page' },
    breadcrumb([{ label: '首页', href: '#/' }, { label: '按需求查', href: '#/scenarios' }, { label: scenario.title }]),
    h('header', { class: 'fn-head' },
      h('div', { class: 'fn-title' }, h('h1', {}, scenario.title)),
      h('p', { class: 'fn-summary' }, scenario.desc ?? ''),
      h('div', { class: 'row' }, (scenario.keywords ?? []).map((k) => h('span', { class: 'chip' }, k)))),
    h('div', { class: 'detail-layout' },
      h('div', {},
        h('section', { class: 'panel' },
          h('div', { class: 'panel-title' }, '公式模板'),
          h('div', { class: 'syntax' }, scenario.recipe ?? '')),
        demo ? h('section', { class: 'panel' }, h('div', { class: 'panel-title' }, '动画演示'), demo.el) : null,
        h('section', { class: 'panel' },
          h('div', { class: 'panel-title' }, '推荐函数'),
          h('div', { class: 'grid-cards' }, fns.map((f) => h('a', { class: 'card', href: `#/f/${f.name}` },
            h('div', { class: 'card-title' },
              h('span', { class: 'card-name' }, f.name),
              h('span', { class: 'card-cn' }, f.cn ?? '')),
            h('p', { class: 'card-desc' }, f.summary ?? '')))))),
      h('aside', { class: 'detail-aside' },
        h('div', { class: 'panel' },
          h('div', { class: 'panel-title' }, '在沙盒里试'),
          h('a', {
            class: 'btn btn-sm',
            href: `#/playground?scenario=${encodeURIComponent(scenario.id)}`,
          }, '带数据进入沙盒')))),
    h('section', { class: 'section' },
      sectionTitle('其他场景', { href: '#/scenarios', linkText: '全部场景' }),
      h('div', { class: 'grid-cards' }, others.map((s) => scenarioCard(s)))));

  return {
    el,
    cleanup: () => demo?.player?.destroy(),
  };
}
