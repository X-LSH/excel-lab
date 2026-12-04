/**
 * 公式沙盒：改数据、改公式，动画跟着重新计算。
 */

import { h, clear, debounce } from '../dom.js';
import { getFunction, SCENARIO_BY_ID } from '../../data/index.js';
import { buildModel, createParseError, createPlayer } from '../components/player.js';
import { colToLetter } from '../../core/values.js';

const DEFAULT_CELLS = {
  A1: '地区', B1: '产品', C1: '销量',
  A2: '华北', B2: '苹果', C2: 120,
  A3: '华南', B3: '香蕉', C3: 80,
  A4: '华北', B4: '香蕉', C4: 200,
  A5: '华东', B5: '苹果', C5: 60,
};
const DEFAULT_FORMULA = '=SUMIF(A2:A5,"华北",C2:C5)';
const DEFAULT_CELL = 'E2';

function initialState(route) {
  const fnName = route.query.get('fn');
  if (fnName) {
    const entry = getFunction(fnName);
    const ex = entry?.examples?.[Number(route.query.get('ex') ?? 0)] ?? entry?.examples?.[0];
    if (ex?.sheet) {
      return { cells: { ...ex.sheet }, formula: ex.formula, cell: ex.cell ?? DEFAULT_CELL, title: `${entry.name} · ${ex.title ?? ''}` };
    }
  }
  const scenarioId = route.query.get('scenario');
  if (scenarioId) {
    const ex = SCENARIO_BY_ID.get(scenarioId)?.example;
    if (ex?.sheet) {
      return { cells: { ...ex.sheet }, formula: ex.formula, cell: ex.cell ?? DEFAULT_CELL, title: SCENARIO_BY_ID.get(scenarioId).title };
    }
  }
  return { cells: { ...DEFAULT_CELLS }, formula: DEFAULT_FORMULA, cell: DEFAULT_CELL, title: '' };
}

export function renderPlayground({ route }) {
  const init = initialState(route);
  const cells = { ...init.cells };
  let formula = init.formula;
  let player = null;

  const host = h('div', { class: 'sandbox-host' });
  const errorBox = h('div', {});

  const input = h('input', {
    type: 'text',
    id: 'sandbox-formula',
    value: formula,
    spellcheck: 'false',
    autocomplete: 'off',
    'aria-label': '公式',
  });

  function rebuild() {
    if (player) {
      player.destroy();
      player = null;
    }
    clear(host);
    clear(errorBox);
    const model = buildModel({ sheet: cells, formula, cell: init.cell });
    if (model.parseError) {
      errorBox.appendChild(createParseError(model));
      return;
    }
    player = createPlayer(model, {
      autoPlay: false,
      editable: true,
      onEdit: (r, c, value) => {
        const key = `${colToLetter(c)}${r + 1}`;
        if (value === null) delete cells[key];
        else cells[key] = value;
        rebuild();
      },
    });
    host.appendChild(player.el);
  }

  const applyFormula = debounce(() => {
    const next = input.value.trim();
    if (next === formula) return;
    formula = next;
    rebuild();
  }, 240);

  input.addEventListener('input', applyFormula);
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      formula = input.value.trim();
      rebuild();
    }
  });

  const el = h('div', { class: 'container page' },
    h('div', { class: 'page-head' },
      h('h1', {}, '公式沙盒'),
      h('p', {}, '直接点表格里的单元格改数据，或改下面的公式——动画会按新的数据重新计算。' + (init.title ? ` 当前载入：${init.title}。` : ''))),
    h('div', { class: 'panel' },
      h('div', { class: 'panel-title' }, '公式'),
      h('div', { class: 'sandbox-formula' },
        h('span', { class: 'fx' }, 'fx'),
        input,
        h('button', {
          class: 'btn btn-sm',
          type: 'button',
          onclick: () => {
            Object.keys(cells).forEach((k) => delete cells[k]);
            Object.assign(cells, DEFAULT_CELLS);
            formula = DEFAULT_FORMULA;
            input.value = formula;
            rebuild();
          },
        }, '重置')),
      h('p', { class: 'faint', style: { marginTop: '0.6rem', fontSize: '0.86rem' } },
        `公式结果写在 ${init.cell}。单元格内容以 = 开头会被当作公式；输入 true / false 会被当作逻辑值。`)),
    errorBox,
    host);

  rebuild();

  return {
    el,
    cleanup: () => player?.destroy(),
  };
}
