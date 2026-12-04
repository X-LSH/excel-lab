/**
 * 动画播放器：把求值轨迹一步步演出来。
 *
 * 轨迹来自引擎（createPlayer 之前由调用方用 buildModel 生成），
 * 播放器只负责「当前第几步」这件事：表格高亮、公式栏高亮、步骤列表、可视化面板。
 */

import { h, clear } from '../dom.js';
import { icon } from '../icons.js';
import { Engine, Sheet, Workbook } from '../../core/engine.js';
import { isArr, isErr } from '../../core/values.js';
import { computeBounds, createGrid } from './grid.js';
import { renderViz } from './viz.js';

const SPEEDS = [0.5, 1, 1.5, 2];
const BASE_MS = 1150;

/** 由示例构建可播放的模型。 */
export function buildModel({ sheet, sheets, sheetName, formula, cell }) {
  const list = sheets
    ? sheets.map((s) => new Sheet(s.name, s.cells ?? {}))
    : [new Sheet(sheetName ?? 'Sheet1', sheet ?? {})];
  const wb = new Workbook(list);
  const hostName = sheetName ?? list[0].name;
  const host = wb.get(hostName);
  const target = Sheet.parseA1(cell ?? 'E1');
  const engine = new Engine(wb);
  const res = engine.evaluate(formula, hostName, { trace: true, cell: { r: target.r, c: target.c } });
  const bounds = computeBounds(host, target, res.value);
  return {
    engine,
    wb,
    host,
    hostName,
    target,
    formula,
    result: res.value,
    steps: res.steps ?? [],
    parseError: res.error ?? null,
    bounds,
  };
}

export function createPlayer(model, { autoPlay = true, editable = false, onEdit = null, note = '' } = {}) {
  const { steps, formula, target, result, bounds, host, engine } = model;
  const root = h('div', {
    class: 'player',
    tabindex: '0',
    role: 'group',
    'aria-label': '公式求值动画播放器',
  });

  let index = 0;
  let timer = null;
  let speed = 1;
  let playing = false;
  let destroyed = false;

  const grid = createGrid({
    engine,
    sheet: host,
    rows: bounds.rows,
    cols: bounds.cols,
    target,
    result,
    editable,
    onEdit,
  });
  if (editable) grid.enableEditing();

  const formulaText = h('span', { class: 'formula-text' });
  const vizBox = h('div', { class: 'viz-host' });
  const noteBox = h('div', { class: 'player-note', role: 'status', 'aria-live': 'polite' });
  const stepsBox = h('div', { class: 'player-steps', role: 'list', 'aria-label': '求值步骤' });
  const counter = h('span', { class: 'player-counter' });
  const progressBar = h('div', { class: 'player-progress-bar' });

  const btnRestart = h('button', { class: 'btn btn-sm', type: 'button', title: '从头播放', 'aria-label': '从头播放' }, icon('restart'));
  const btnPrev = h('button', { class: 'btn btn-sm', type: 'button', title: '上一步', 'aria-label': '上一步' }, icon('prev'));
  const btnPlay = h('button', { class: 'btn btn-sm btn-primary', type: 'button', title: '播放 / 暂停', 'aria-label': '播放' });
  const btnNext = h('button', { class: 'btn btn-sm', type: 'button', title: '下一步', 'aria-label': '下一步' }, icon('next'));
  const speedSelect = h('select', {
    class: 'speed-select',
    'aria-label': '播放速度',
  }, SPEEDS.map((s) => h('option', { value: String(s), selected: s === 1 }, `${s}×`)));

  const toolbar = h('div', { class: 'player-toolbar' },
    btnRestart, btnPrev, btnPlay, btnNext,
    h('span', { class: 'spacer' }),
    counter,
    speedSelect);

  const body = h('div', { class: 'player-body' },
    h('div', { class: 'player-stage' },
      h('div', { class: 'formula-bar' }, h('span', { class: 'fx' }, 'fx'), formulaText),
      grid.el,
      vizBox),
    stepsBox);

  const legend = h('div', { class: 'legend' },
    h('span', {}, h('i', { class: 'lg-ref' }), '引用区域'),
    h('span', {}, h('i', { class: 'lg-probe' }), '正在检查'),
    h('span', {}, h('i', { class: 'lg-match' }), '命中'),
    h('span', {}, h('i', { class: 'lg-result' }), '结果'));

  const foot = h('div', { class: 'player-foot' },
    legend,
    h('span', {}, '空格 播放/暂停 · ← → 逐步 · Home/End 首尾'),
    note ? h('span', {}, note) : null);

  root.append(toolbar, h('div', { class: 'player-progress' }, progressBar), body, noteBox, foot);

  const stepButtons = steps.map((step, i) => {
    const btn = h('button', {
      class: 'step-item',
      type: 'button',
      role: 'listitem',
      onclick: () => {
        pause();
        go(i);
      },
    },
    h('span', { class: 'idx' }, String(i + 1)),
    h('span', { class: 'txt' }, step.text ?? step.expr ?? '',
      step.display && step.kind !== 'result' ? h('span', { class: 'val' }, step.display) : null));
    stepsBox.appendChild(btn);
    return btn;
  });

  function renderFormula(start, end) {
    clear(formulaText);
    if (!formula) return;
    const s = Math.max(0, Math.min(start ?? 0, formula.length));
    const e = Math.max(s, Math.min(end ?? formula.length, formula.length));
    formulaText.append(
      document.createTextNode(formula.slice(0, s)),
      h('mark', { class: 'cur' }, formula.slice(s, e) || formula),
      document.createTextNode(formula.slice(e)),
    );
  }

  function render() {
    const step = steps[index];
    if (!step) return;

    renderFormula(step.start, step.end);
    grid.setHighlights({ refs: step.refs ?? [], cells: step.cells ?? [] });
    if (step.kind === 'result') {
      grid.reveal();
      grid.markResult();
    } else {
      grid.hideResult();
    }

    clear(vizBox);
    const viz = renderViz(step.visual);
    if (viz) vizBox.appendChild(viz);

    noteBox.textContent = step.text ?? '';

    stepButtons.forEach((btn, i) => {
      btn.classList.toggle('is-current', i === index);
      btn.classList.toggle('is-done', i < index);
    });
    // 只滚动步骤列表自身：scrollIntoView 会连带滚动整个页面，自动播放时会把用户正在看的位置拽走
    const cur = stepButtons[index];
    if (cur) {
      const top = cur.offsetTop - stepsBox.offsetTop;
      const bottom = top + cur.offsetHeight;
      if (top < stepsBox.scrollTop || bottom > stepsBox.scrollTop + stepsBox.clientHeight) {
        stepsBox.scrollTop = Math.max(0, top - stepsBox.clientHeight / 2 + cur.offsetHeight / 2);
      }
    }

    counter.textContent = `第 ${index + 1} / ${steps.length} 步`;
    progressBar.style.width = `${((index + 1) / steps.length) * 100}%`;
    btnPlay.replaceChildren(icon(playing ? 'pause' : 'play'), document.createTextNode(playing ? '暂停' : index >= steps.length - 1 ? '重播' : '播放'));
    btnPlay.setAttribute('aria-label', playing ? '暂停' : '播放');
  }

  function go(i) {
    index = Math.max(0, Math.min(i, steps.length - 1));
    render();
  }

  function tick() {
    if (index >= steps.length - 1) {
      pause();
      return;
    }
    go(index + 1);
  }

  function play() {
    if (destroyed || steps.length < 2) return;
    if (index >= steps.length - 1) index = 0;
    playing = true;
    clearInterval(timer);
    timer = setInterval(tick, BASE_MS / speed);
    render();
  }

  function pause() {
    playing = false;
    clearInterval(timer);
    timer = null;
    if (!destroyed) render();
  }

  btnPlay.addEventListener('click', () => (playing ? pause() : play()));
  btnPrev.addEventListener('click', () => {
    pause();
    go(index - 1);
  });
  btnNext.addEventListener('click', () => {
    pause();
    go(index + 1);
  });
  btnRestart.addEventListener('click', () => {
    pause();
    go(0);
    play();
  });
  speedSelect.addEventListener('change', () => {
    speed = Number(speedSelect.value) || 1;
    if (playing) play();
  });

  root.addEventListener('keydown', (ev) => {
    if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLSelectElement) return;
    if (ev.key === ' ') {
      ev.preventDefault();
      playing ? pause() : play();
    } else if (ev.key === 'ArrowRight') {
      ev.preventDefault();
      pause();
      go(index + 1);
    } else if (ev.key === 'ArrowLeft') {
      ev.preventDefault();
      pause();
      go(index - 1);
    } else if (ev.key === 'Home') {
      ev.preventDefault();
      pause();
      go(0);
    } else if (ev.key === 'End') {
      ev.preventDefault();
      pause();
      go(steps.length - 1);
    }
  });

  render();

  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (autoPlay && !reduced && steps.length > 1) {
    setTimeout(() => {
      if (!destroyed && !playing) play();
    }, 450);
  }

  return {
    el: root,
    steps,
    get index() {
      return index;
    },
    play,
    pause,
    go,
    destroy() {
      destroyed = true;
      clearInterval(timer);
      root.remove();
    },
  };
}

/** 解析失败时展示的错误块。 */
export function createParseError(model) {
  return h('div', { class: 'callout callout-error' },
    h('span', {}, `公式无法解析：${model.parseError.message}`));
}

export { isArr, isErr };
