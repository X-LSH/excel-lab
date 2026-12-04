/**
 * 工作表网格渲染。
 *
 * 单元格只渲染一次，播放时只改 class，这样高亮切换能吃到 CSS 过渡。
 */

import { h } from '../dom.js';
import { colToLetter, displayValue, isArr, isBlank, isErr } from '../../core/values.js';
import { formatValue } from '../../core/format.js';

/** 计算要渲染的行列范围：数据区 + 公式单元格 + 溢出区域。 */
export function computeBounds(sheet, target, result, { minRows = 4, minCols = 4, maxRows = 30, maxCols = 12 } = {}) {
  let maxR = target.r;
  let maxC = target.c;
  for (const key of sheet.raw.keys()) {
    const [r, c] = key.split(',').map(Number);
    maxR = Math.max(maxR, r);
    maxC = Math.max(maxC, c);
  }
  if (isArr(result)) {
    maxR = Math.max(maxR, target.r + result.rowCount - 1);
    maxC = Math.max(maxC, target.c + result.colCount - 1);
  }
  return {
    rows: Math.min(Math.max(maxR + 1, minRows), maxRows),
    cols: Math.min(Math.max(maxC + 1, minCols), maxCols),
  };
}

function parseInput(text) {
  const t = String(text).trim();
  if (t === '') return null;
  if (t.startsWith('=')) return t;
  if (/^(true|false)$/i.test(t)) return t.toLowerCase() === 'true';
  const n = Number(t);
  if (!Number.isNaN(n)) return n;
  return String(text);
}

const ROLE_CLASS = {
  match: 'is-match',
  probe: 'is-probe',
  result: 'is-result',
  skip: 'is-skip',
  value: 'is-value',
};

export function createGrid({ engine, sheet, rows, cols, target, result, editable = false, onEdit = null }) {
  const cells = new Map();
  const spillCells = [];
  const spillSet = new Set();

  if (isArr(result)) {
    for (let r = 0; r < result.rowCount; r += 1) {
      for (let c = 0; c < result.colCount; c += 1) {
        if (r === 0 && c === 0) continue;
        spillCells.push({ r: target.r + r, c: target.c + c, v: result.at(r, c) });
        spillSet.add(`${target.r + r},${target.c + c}`);
      }
    }
  }

  const cellText = (value, fmt) => {
    if (isErr(value)) return value.code;
    if (fmt) return formatValue(value, fmt);
    return displayValue(value);
  };

  const classOf = (value) => {
    if (isErr(value)) return 'is-error';
    if (isBlank(value)) return 'is-empty';
    if (typeof value === 'number') return 'is-num';
    return 'is-text';
  };

  const thead = h('thead', {},
    h('tr', {}, h('th', { scope: 'col' }, ''),
      Array.from({ length: cols }, (_, c) => h('th', { scope: 'col' }, colToLetter(c)))));

  const tbody = h('tbody', {});
  for (let r = 0; r < rows; r += 1) {
    const tr = h('tr', {}, h('th', { scope: 'row' }, String(r + 1)));
    for (let c = 0; c < cols; c += 1) {
      const isTarget = r === target.r && c === target.c;
      const isSpill = spillSet.has(`${r},${c}`);
      const raw = sheet.getRaw(r, c);
      const value = engine.cellValue(sheet.name, r, c);
      const fmt = sheet.getFmt(r, c);
      const td = h('td', {
        dataset: { r: String(r), c: String(c) },
        class: [classOf(value), isTarget ? 'is-formula' : '', isSpill ? 'is-spill' : '', editable ? 'is-editable' : ''],
        title: typeof raw === 'string' && raw.startsWith('=') ? raw : undefined,
      }, cellText(value, fmt));

      if (isTarget) {
        td.textContent = '';
        td.classList.add('is-pending');
        td.dataset.pending = '1';
      } else if (isSpill) {
        td.textContent = '';
        td.classList.add('is-empty');
      }

      cells.set(`${r},${c}`, { td, value, fmt, isTarget, isSpill });
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }

  const root = h('div', { class: 'sheet-wrap' },
    h('table', { class: 'sheet' }, thead, tbody));

  let highlighted = [];

  function clearHighlights() {
    for (const td of highlighted) {
      td.classList.remove('is-ref', 'is-probe', 'is-match', 'is-result', 'is-skip', 'is-value');
    }
    highlighted = [];
  }

  return {
    el: root,

    /** refs: Ref[]；cells: { r, c, role }[] */
    setHighlights({ refs = [], cells: marked = [] } = {}) {
      clearHighlights();
      for (const ref of refs) {
        if (ref.sheet && ref.sheet.toUpperCase() !== sheet.name.toUpperCase()) continue;
        for (let r = ref.r1; r <= ref.r2; r += 1) {
          for (let c = ref.c1; c <= ref.c2; c += 1) {
            const cell = cells.get(`${r},${c}`);
            if (!cell) continue;
            cell.td.classList.add('is-ref');
            highlighted.push(cell.td);
          }
        }
      }
      for (const m of marked) {
        const cell = cells.get(`${m.r},${m.c}`);
        if (!cell) continue;
        cell.td.classList.remove('is-ref', 'is-probe', 'is-match', 'is-result', 'is-skip', 'is-value');
        cell.td.classList.add(ROLE_CLASS[m.role] ?? 'is-ref');
        if (!highlighted.includes(cell.td)) highlighted.push(cell.td);
      }
    },

    /** 显示公式单元格的最终结果（数组则溢出到相邻单元格）。 */
    reveal() {
      const targetCell = cells.get(`${target.r},${target.c}`);
      if (targetCell) {
        targetCell.td.classList.remove('is-pending');
        delete targetCell.td.dataset.pending;
        targetCell.td.textContent = cellText(result, targetCell.fmt);
        targetCell.td.classList.add(classOf(result));
      }
      for (const s of spillCells) {
        const cell = cells.get(`${s.r},${s.c}`);
        if (!cell) continue;
        cell.td.textContent = cellText(s.v, cell.fmt);
        cell.td.classList.remove('is-empty');
        cell.td.classList.add(classOf(s.v));
      }
    },

    hideResult() {
      const targetCell = cells.get(`${target.r},${target.c}`);
      if (targetCell) {
        targetCell.td.textContent = '';
        targetCell.td.classList.add('is-pending');
        targetCell.td.dataset.pending = '1';
      }
      for (const s of spillCells) {
        const cell = cells.get(`${s.r},${s.c}`);
        if (!cell) continue;
        cell.td.textContent = '';
        cell.td.classList.add('is-empty');
      }
    },

    markResult() {
      const targetCell = cells.get(`${target.r},${target.c}`);
      if (targetCell) {
        targetCell.td.classList.add('is-result');
        highlighted.push(targetCell.td);
      }
      for (const s of spillCells) {
        const cell = cells.get(`${s.r},${s.c}`);
        if (cell && !cell.td.classList.contains('is-result')) {
          cell.td.classList.add('is-result');
          highlighted.push(cell.td);
        }
      }
    },

    /** 可编辑模式：点击单元格改成输入框。 */
    enableEditing() {
      root.addEventListener('click', (ev) => {
        const td = ev.target.closest('td');
        if (!td || td.querySelector('input')) return;
        const r = Number(td.dataset.r);
        const c = Number(td.dataset.c);
        const raw = sheet.getRaw(r, c);
        const input = h('input', {
          type: 'text',
          value: raw === undefined || raw === null ? '' : String(raw),
          'aria-label': `${colToLetter(c)}${r + 1} 的内容`,
        });
        const finish = (commit) => {
          input.removeEventListener('blur', onBlur);
          if (commit && onEdit) onEdit(r, c, parseInput(input.value));
        };
        const onBlur = () => finish(true);
        input.addEventListener('blur', onBlur);
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            finish(true);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            finish(false);
          }
        });
        td.textContent = '';
        td.appendChild(input);
        input.focus();
        input.select();
      });
    },
  };
}
