/**
 * 条件聚合的统一实现。
 *
 * SUMIF / SUMIFS / COUNTIF / COUNTIFS / AVERAGEIF / AVERAGEIFS / MAXIFS / MINIFS
 * 全部走这里，于是它们共享同一套语义和同一套动画（逐行判断 → 累加）。
 */

import {
  Arr, ERR, Ref, colToLetter, displayValue, err, isArr, isBlank, isErr, isMissing, isRef,
} from '../values.js';
import { parseCriteria } from './helpers.js';

export function cellAddr(cell, index) {
  if (cell.ref) return `${colToLetter(cell.c)}${cell.r + 1}`;
  return `#${index + 1}`;
}

export function critLabel(crit) {
  const v = crit.value;
  const text = isErr(v) ? v.code : typeof v === 'string' ? `"${v}"` : displayValue(v);
  return crit.op === '=' ? text : `${crit.op} ${text}`;
}

function sizeOf(ctx, v) {
  if (isRef(v)) return { rows: v.rows, cols: v.cols };
  if (isArr(v)) return { rows: v.rowCount, cols: v.colCount };
  return { rows: 1, cols: 1 };
}

/**
 * 逐行判断条件并累加。
 * @param {object} o
 * @param {any[]} o.critRanges   条件区域
 * @param {any[]} o.critArgs     条件参数（原始值）
 * @param {any}   o.valueRange   取值区域（计数时可省略）
 * @param {'sum'|'count'|'avg'|'max'|'min'} o.mode
 * @param {string} o.tallyLabel
 */
export function runCriteria(ctx, { critRanges, critArgs, valueRange, mode, tallyLabel }) {
  if (critRanges.some((r) => isMissing(r) || isBlank(r))) return err(ERR.VALUE, '缺少条件区域');

  const crits = critArgs.map((a) => {
    const c = ctx.scalar(a);
    const parsed = parseCriteria(c);
    parsed.error = isErr(c) ? c : null;
    return parsed;
  });
  const badCrit = crits.find((c) => c.error);
  if (badCrit) return badCrit.error;

  const sizes = critRanges.map((r) => sizeOf(ctx, r));
  const base = sizes[0];
  if (sizes.some((s) => s.rows !== base.rows || s.cols !== base.cols)) {
    return err(ERR.VALUE, '条件区域的大小必须一致');
  }
  if (valueRange && !isMissing(valueRange)) {
    const vs = sizeOf(ctx, valueRange);
    if (vs.rows !== base.rows || vs.cols !== base.cols) {
      return err(ERR.VALUE, '取值区域的大小必须与条件区域一致');
    }
  }

  const cols = critRanges.map((r) => ctx.each(r));
  const valueCells = valueRange && !isMissing(valueRange) ? ctx.each(valueRange) : null;
  const n = cols[0].length;

  const refs = [...critRanges, ...(valueRange && !isMissing(valueRange) ? [valueRange] : [])].filter(isRef);
  const items = [];
  let acc = mode === 'count' ? 0 : mode === 'sum' ? 0 : null;
  let counted = 0;

  for (let i = 0; i < n; i += 1) {
    const cells = cols.map((c) => c[i]);
    const pass = cells.every((cell, k) => crits[k].test(cell.v));
    const valueCell = valueCells ? valueCells[i] : null;
    let contribution = 0;

    if (pass) {
      if (mode === 'count') {
        contribution = 1;
      } else if (valueCell) {
        if (isErr(valueCell.v)) return valueCell.v;
        if (typeof valueCell.v === 'number') contribution = valueCell.v;
      }
      if (mode === 'count') {
        acc += 1;
        counted += 1;
      } else if (mode === 'sum' || mode === 'avg') {
        acc += contribution;
        counted += typeof valueCell?.v === 'number' ? 1 : 0;
      } else if (typeof valueCell?.v === 'number') {
        acc = acc === null ? contribution : mode === 'max' ? Math.max(acc, contribution) : Math.min(acc, contribution);
        counted += 1;
      }
    }

    const state = pass ? 'hit' : 'miss';
    items.push({
      addr: cellAddr(cells[0], i),
      text: cells.map((cell) => displayValue(cell.v)).join(' | '),
      state,
      value: valueCell ? displayValue(valueCell.v) : '',
    });

    const condText = cells.map((cell, k) => `${cellAddr(cell, i)} = ${displayValue(cell.v)}（条件 ${critLabel(crits[k])}）`).join('，');
    const valueText = valueCell && mode !== 'count' ? `，取值 ${cellAddr(valueCell, i)} = ${displayValue(valueCell.v)}` : '';
    const tally = mode === 'count' ? `计数 ${acc}` : mode === 'sum' || mode === 'avg' ? `累计 ${acc}` : `${mode === 'max' ? '当前最大' : '当前最小'} ${acc ?? '—'}`;

    ctx.step({
      text: `第 ${i + 1} 行：${condText}${valueText} → ${pass ? '满足' : '不满足'}，${tally}`,
      refs,
      cells: [
        ...cells.map((cell) => ({ r: cell.r, c: cell.c, role: pass ? 'match' : 'skip' })),
        ...(valueCell ? [{ r: valueCell.r, c: valueCell.c, role: pass ? 'value' : 'skip' }] : []),
      ],
      value: acc,
      visual: {
        type: 'criteria',
        items: items.map((it) => ({ ...it })),
        current: i,
        pass,
        tally: { label: tallyLabel, value: acc },
      },
    });
  }

  if (mode === 'avg') {
    if (counted === 0) return err(ERR.DIV0, '没有满足条件的数字');
    return acc / counted;
  }
  if ((mode === 'max' || mode === 'min') && acc === null) return 0;
  return acc;
}

/** 构造一个只含一个单元格的引用（用于函数返回引用）。 */
export function singleRef(ref, r, c) {
  return new Ref(r, c, r, c, ref.sheet);
}

/** 数组 → 引用（若原值是引用则保留坐标信息）。 */
export function asArray(v) {
  return v instanceof Arr ? v : null;
}
