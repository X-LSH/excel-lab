/**
 * 查找函数：VLOOKUP / HLOOKUP / LOOKUP / XLOOKUP / MATCH / XMATCH。
 *
 * 这些函数都会逐行（或逐列）扫描，所以每个函数都会吐出「扫描 → 命中 → 取值」
 * 三段机制步骤，播放器据此画出指针移动。
 */

import { def } from './registry.js';
import {
  Arr, ERR, colToLetter, compare, describe, displayValue, err, isArr, isErr, isMissing, isRef,
} from '../values.js';
import { argBool, argInt, matchesLookupValue } from './helpers.js';

const MAX_SCAN = 40;

const addrOf = (ref, r, c, fallbackRow) => (ref
  ? `${colToLetter(ref.c1 + c)}${ref.r1 + r + 1}`
  : `#${fallbackRow + 1}`);

/** 近似匹配：单元格值是否 ≤ 查找值（要求同类型）。 */
function leq(cellValue, lookup) {
  if (isErr(cellValue) || cellValue === null || cellValue === undefined) return false;
  if (typeof lookup === 'number') return typeof cellValue === 'number' && cellValue <= lookup;
  if (typeof lookup === 'string') return typeof cellValue === 'string' && cellValue.toLowerCase() <= lookup.toLowerCase();
  if (typeof lookup === 'boolean') return typeof cellValue === 'boolean' && cellValue <= lookup;
  return false;
}

function geq(cellValue, lookup) {
  if (isErr(cellValue) || cellValue === null || cellValue === undefined) return false;
  if (typeof lookup === 'number') return typeof cellValue === 'number' && cellValue >= lookup;
  if (typeof lookup === 'string') return typeof cellValue === 'string' && cellValue.toLowerCase() >= lookup.toLowerCase();
  if (typeof lookup === 'boolean') return typeof cellValue === 'boolean' && cellValue >= lookup;
  return false;
}

function strictEqual(cellValue, lookup) {
  if (isErr(cellValue)) return false;
  if (cellValue === null || cellValue === undefined) return lookup === '' || lookup === 0;
  if (typeof lookup === 'number') return typeof cellValue === 'number' && cellValue === lookup;
  if (typeof lookup === 'boolean') return typeof cellValue === 'boolean' && cellValue === lookup;
  if (typeof lookup === 'string') {
    return typeof cellValue === 'string' && cellValue.toLowerCase() === lookup.toLowerCase();
  }
  return false;
}

function matchBy(cellValue, lookup, matchMode) {
  switch (matchMode) {
    case 0: return strictEqual(cellValue, lookup);
    case 2: return matchesLookupValue(cellValue, lookup);
    case -1: return strictEqual(cellValue, lookup) || leq(cellValue, lookup);
    case 1: return strictEqual(cellValue, lookup) || geq(cellValue, lookup);
    default: return err(ERR.VALUE, `不支持的匹配模式 ${matchMode}`);
  }
}

/** 在一维序列里按模式查找，返回 { index, items, steps }。 */
function scanVector(ctx, {
  cells, lookup, matchMode, searchMode, note, refs, labelOf,
}) {
  const n = cells.length;
  const order = [];
  if (searchMode === -1 || searchMode === -2) for (let i = n - 1; i >= 0; i -= 1) order.push(i);
  else for (let i = 0; i < n; i += 1) order.push(i);

  const stride = Math.max(1, Math.ceil(n / MAX_SCAN));
  const items = [];
  let found = -1;
  let best = -1;

  for (let k = 0; k < order.length; k += 1) {
    const i = order[k];
    const cell = cells[i];
    const hit = matchBy(cell.v, lookup, matchMode);
    if (isErr(hit)) return { error: hit };
    const exact = matchMode === 0 || matchMode === 2
      ? hit
      : strictEqual(cell.v, lookup);

    if (hit) {
      if (exact) {
        found = i;
      } else if (best === -1) {
        best = i;
      } else {
        // matchMode -1：要「不大于查找值」里最大的那个；matchMode 1：要「不小于查找值」里最小的那个。
        // 之前只比较数字，文本恒取第一个，这就是 VLOOKUP("cc",...) 返回 "a" 的原因。
        const c = compare(cell.v, cells[best].v);
        if (!isErr(c) && (matchMode === -1 ? c > 0 : c < 0)) best = i;
      }
    }

    items.push({
      addr: labelOf(cell, i),
      text: displayValue(cell.v),
      state: hit ? 'hit' : 'miss',
    });

    if (k % stride === 0 || hit || k === order.length - 1) {
      ctx.step({
        text: `${note}：看 ${labelOf(cell, i)} = ${displayValue(cell.v)}，与 ${describe(lookup)} 比较 → ${hit ? '符合' : '不符合'}`,
        refs,
        cells: [{ r: cell.r, c: cell.c, role: hit ? 'match' : 'probe' }],
        value: hit ? cell.v : null,
        visual: {
          type: 'lookup',
          needle: describe(lookup),
          items: items.map((it) => ({ ...it })),
          current: k,
          found: hit,
          note,
        },
      });
    }

    if (found !== -1) break;
  }

  const index = found !== -1 ? found : (matchMode === -1 || matchMode === 1 ? best : -1);
  return { index, items, exact: found !== -1 };
}

def('VLOOKUP', { min: 3, max: 4 }, (args, ctx) => {
  const lookup = ctx.scalar(args[0]);
  if (isErr(lookup)) return lookup;
  const table = args[1];
  if (!isRef(table) && !isArr(table)) return err(ERR.VALUE, 'table_array 需要是区域');
  const colIndex = argInt(ctx, args[2]);
  if (isErr(colIndex)) return colIndex;
  if (colIndex < 1) return err(ERR.VALUE, 'col_index_num 必须 ≥ 1');
  const approx = argBool(ctx, args[3], true);
  if (isErr(approx)) return approx;

  const mat = ctx.matrix(table);
  const rows = mat.length;
  const cols = mat[0].length;
  if (colIndex > cols) return err(ERR.REF, `区域只有 ${cols} 列，取不到第 ${colIndex} 列`);
  const ref = isRef(table) ? table : null;

  const firstCol = [];
  for (let r = 0; r < rows; r += 1) {
    firstCol.push({ v: mat[r][0], r: ref ? ref.r1 + r : r, c: ref ? ref.c1 : 0 });
  }

  const scan = scanVector(ctx, {
    cells: firstCol,
    lookup,
    matchMode: approx ? -1 : 2,
    searchMode: 1,
    note: approx ? '近似匹配（找最后一个不大于查找值的行）' : '精确匹配（支持通配符）',
    refs: ref ? [ref] : [],
    labelOf: (cell, i) => addrOf(ref, i, 0, i),
  });
  if (scan.error) return scan.error;

  if (scan.index === -1) {
    ctx.step({
      text: `首列里没有 ${describe(lookup)} → #N/A`,
      refs: ref ? [ref] : [],
      value: err(ERR.NA),
      visual: { type: 'lookup', needle: describe(lookup), items: scan.items, current: scan.items.length - 1, found: false, note: '未找到' },
    });
    return err(ERR.NA, 'VLOOKUP 找不到匹配值');
  }

  const row = scan.index;
  const result = mat[row][colIndex - 1];
  const resultCell = {
    r: ref ? ref.r1 + row : row,
    c: ref ? ref.c1 + colIndex - 1 : colIndex - 1,
  };
  ctx.step({
    text: `在第 ${row + 1} 行命中，向右移到第 ${colIndex} 列，取出 ${displayValue(result)}`,
    refs: ref ? [ref] : [],
    cells: [
      { r: firstCol[row].r, c: firstCol[row].c, role: 'match' },
      { r: resultCell.r, c: resultCell.c, role: 'result' },
    ],
    value: result,
    visual: {
      type: 'lookup',
      needle: describe(lookup),
      items: scan.items,
      current: row,
      found: true,
      colIndex,
      resultAddr: addrOf(ref, row, colIndex - 1, row),
      resultText: displayValue(result),
      note: `命中第 ${row + 1} 行 → 取第 ${colIndex} 列`,
    },
  });
  return result;
});

def('HLOOKUP', { min: 3, max: 4 }, (args, ctx) => {
  const lookup = ctx.scalar(args[0]);
  if (isErr(lookup)) return lookup;
  const table = args[1];
  if (!isRef(table) && !isArr(table)) return err(ERR.VALUE, 'table_array 需要是区域');
  const rowIndex = argInt(ctx, args[2]);
  if (isErr(rowIndex)) return rowIndex;
  if (rowIndex < 1) return err(ERR.VALUE, 'row_index_num 必须 ≥ 1');
  const approx = argBool(ctx, args[3], true);
  if (isErr(approx)) return approx;

  const mat = ctx.matrix(table);
  const rows = mat.length;
  const cols = mat[0].length;
  if (rowIndex > rows) return err(ERR.REF, `区域只有 ${rows} 行，取不到第 ${rowIndex} 行`);
  const ref = isRef(table) ? table : null;

  const firstRow = [];
  for (let c = 0; c < cols; c += 1) {
    firstRow.push({ v: mat[0][c], r: ref ? ref.r1 : 0, c: ref ? ref.c1 + c : c });
  }

  const scan = scanVector(ctx, {
    cells: firstRow,
    lookup,
    matchMode: approx ? -1 : 2,
    searchMode: 1,
    note: approx ? '近似匹配（找最后一个不大于查找值的列）' : '精确匹配（支持通配符）',
    refs: ref ? [ref] : [],
    labelOf: (cell, i) => addrOf(ref, 0, i, i),
  });
  if (scan.error) return scan.error;
  if (scan.index === -1) {
    ctx.step({ text: `首行里没有 ${describe(lookup)} → #N/A`, refs: ref ? [ref] : [], value: err(ERR.NA), visual: { type: 'lookup', needle: describe(lookup), items: scan.items, found: false, note: '未找到' } });
    return err(ERR.NA, 'HLOOKUP 找不到匹配值');
  }

  const col = scan.index;
  const result = mat[rowIndex - 1][col];
  ctx.step({
    text: `在第 ${col + 1} 列命中，向下移到第 ${rowIndex} 行，取出 ${displayValue(result)}`,
    refs: ref ? [ref] : [],
    cells: [
      { r: firstRow[col].r, c: firstRow[col].c, role: 'match' },
      { r: ref ? ref.r1 + rowIndex - 1 : rowIndex - 1, c: ref ? ref.c1 + col : col, role: 'result' },
    ],
    value: result,
    visual: {
      type: 'lookup',
      needle: describe(lookup),
      items: scan.items,
      current: col,
      found: true,
      colIndex: rowIndex,
      resultAddr: addrOf(ref, rowIndex - 1, col, col),
      resultText: displayValue(result),
      note: `命中第 ${col + 1} 列 → 取第 ${rowIndex} 行`,
    },
  });
  return result;
});

def('MATCH', { min: 2, max: 3 }, (args, ctx) => {
  const lookup = ctx.scalar(args[0]);
  if (isErr(lookup)) return lookup;
  const arr = args[1];
  const type = argInt(ctx, args[2], 1);
  if (isErr(type)) return type;
  if (type !== 0 && type !== 1 && type !== -1) return err(ERR.VALUE, 'match_type 只能是 1、0 或 -1');

  const ref = isRef(arr) ? arr : null;
  const cells = ctx.each(arr);
  const matchMode = type === 0 ? 2 : type === 1 ? -1 : 1;
  const scan = scanVector(ctx, {
    cells,
    lookup,
    matchMode,
    searchMode: 1,
    note: type === 0 ? '精确匹配（支持通配符）' : type === 1 ? '小于等于查找值的最大位置' : '大于等于查找值的最小位置',
    refs: ref ? [ref] : [],
    labelOf: (cell, i) => addrOf(ref, cell.r - (ref?.r1 ?? 0), cell.c - (ref?.c1 ?? 0), i),
  });
  if (scan.error) return scan.error;
  if (scan.index === -1) return err(ERR.NA, 'MATCH 找不到匹配值');
  const out = scan.index + 1;
  ctx.step({
    text: `找到位置 ${out}`,
    refs: ref ? [ref] : [],
    cells: [{ r: cells[scan.index].r, c: cells[scan.index].c, role: 'result' }],
    value: out,
    visual: { type: 'lookup', needle: describe(lookup), items: scan.items, current: scan.index, found: true, note: `位置 ${out}` },
  });
  return out;
});

def('XMATCH', { min: 2, max: 4 }, (args, ctx) => {
  const lookup = ctx.scalar(args[0]);
  if (isErr(lookup)) return lookup;
  const arr = args[1];
  const matchMode = argInt(ctx, args[2], 0);
  if (isErr(matchMode)) return matchMode;
  const searchMode = argInt(ctx, args[3], 1);
  if (isErr(searchMode)) return searchMode;

  const ref = isRef(arr) ? arr : null;
  const cells = ctx.each(arr);
  const scan = scanVector(ctx, {
    cells,
    lookup,
    matchMode,
    searchMode,
    note: matchMode === 0 ? '精确匹配' : matchMode === 2 ? '通配符匹配' : matchMode === -1 ? '精确或下一个较小值' : '精确或下一个较大值',
    refs: ref ? [ref] : [],
    labelOf: (cell, i) => addrOf(ref, cell.r - (ref?.r1 ?? 0), cell.c - (ref?.c1 ?? 0), i),
  });
  if (scan.error) return scan.error;
  if (scan.index === -1) return err(ERR.NA, 'XMATCH 找不到匹配值');
  return scan.index + 1;
});

def('XLOOKUP', { min: 3, max: 6 }, (args, ctx) => {
  const lookup = ctx.scalar(args[0]);
  if (isErr(lookup)) return lookup;
  const lookupArr = args[1];
  const returnArr = args[2];
  if (!isRef(lookupArr) && !isArr(lookupArr)) return err(ERR.VALUE, 'lookup_array 需要是区域');
  if (!isRef(returnArr) && !isArr(returnArr)) return err(ERR.VALUE, 'return_array 需要是区域');
  const matchMode = argInt(ctx, args[4], 0);
  if (isErr(matchMode)) return matchMode;
  const searchMode = argInt(ctx, args[5], 1);
  if (isErr(searchMode)) return searchMode;

  const lref = isRef(lookupArr) ? lookupArr : null;
  const cells = ctx.each(lookupArr);
  const retMat = ctx.matrix(returnArr);
  const rref = isRef(returnArr) ? returnArr : null;

  const isColumn = lref ? lref.cols === 1 && lref.rows > 1 : retMat.length === cells.length && (retMat[0]?.length ?? 0) === 1;
  const isRow = lref ? lref.rows === 1 && lref.cols > 1 : false;

  const scan = scanVector(ctx, {
    cells,
    lookup,
    matchMode,
    searchMode,
    note: matchMode === 0 ? '精确匹配' : matchMode === 2 ? '通配符匹配' : matchMode === -1 ? '精确或下一个较小值' : '精确或下一个较大值',
    refs: [lref, rref].filter(Boolean),
    labelOf: (cell, i) => addrOf(lref, cell.r - (lref?.r1 ?? 0), cell.c - (lref?.c1 ?? 0), i),
  });
  if (scan.error) return scan.error;

  if (scan.index === -1) {
    if (!isMissing(args[3])) {
      const fallback = ctx.scalar(args[3]);
      ctx.step({ text: `找不到 ${describe(lookup)}，使用 if_not_found`, value: fallback, visual: { type: 'lookup', needle: describe(lookup), items: scan.items, found: false, note: '使用 if_not_found' } });
      return fallback;
    }
    ctx.step({ text: `找不到 ${describe(lookup)} → #N/A`, value: err(ERR.NA), visual: { type: 'lookup', needle: describe(lookup), items: scan.items, found: false, note: '未找到' } });
    return err(ERR.NA, 'XLOOKUP 找不到匹配值');
  }

  const i = scan.index;
  let result;
  let resultCells = [];
  if (isColumn) {
    const row = retMat[i] ?? [];
    result = row.length === 1 ? row[0] : new Arr([row]);
    if (rref) resultCells = [{ r: rref.r1 + i, c: rref.c1, role: 'result' }];
  } else if (isRow) {
    const col = retMat.map((row) => row[i]);
    result = col.length === 1 ? col[0] : new Arr(col.map((v) => [v]));
    if (rref) resultCells = [{ r: rref.r1, c: rref.c1 + i, role: 'result' }];
  } else {
    const flat = retMat.flat();
    result = flat[i] ?? null;
    if (rref) {
      const rr = Math.floor(i / rref.cols);
      const cc = i % rref.cols;
      resultCells = [{ r: rref.r1 + rr, c: rref.c1 + cc, role: 'result' }];
    }
  }

  ctx.step({
    text: `在第 ${i + 1} 个位置命中，返回对应位置的 ${displayValue(result)}`,
    refs: [lref, rref].filter(Boolean),
    cells: [
      { r: cells[i].r, c: cells[i].c, role: 'match' },
      ...resultCells,
    ],
    value: result,
    visual: {
      type: 'lookup',
      needle: describe(lookup),
      items: scan.items,
      current: i,
      found: true,
      resultText: displayValue(result),
      note: `命中第 ${i + 1} 个位置`,
    },
  });
  return result;
});

def('LOOKUP', { min: 2, max: 3 }, (args, ctx) => {
  const lookup = ctx.scalar(args[0]);
  if (isErr(lookup)) return lookup;
  const vector = args[1];
  if (!isRef(vector) && !isArr(vector)) return err(ERR.VALUE, 'LOOKUP 需要区域');
  const mat = ctx.matrix(vector);
  const rows = mat.length;
  const cols = mat[0].length;

  // 向量形式：lookup_vector + result_vector
  if (!isMissing(args[2])) {
    const lref = isRef(vector) ? vector : null;
    const cells = ctx.each(vector);
    const scan = scanVector(ctx, {
      cells,
      lookup,
      matchMode: -1,
      searchMode: 1,
      note: '找最后一个不大于查找值的位置',
      refs: [lref, isRef(args[2]) ? args[2] : null].filter(Boolean),
      labelOf: (cell, i) => addrOf(lref, cell.r - (lref?.r1 ?? 0), cell.c - (lref?.c1 ?? 0), i),
    });
    if (scan.error) return scan.error;
    if (scan.index === -1) return err(ERR.NA, 'LOOKUP 找不到匹配值');
    const resultCells = ctx.each(args[2]);
    return resultCells[scan.index]?.v ?? err(ERR.NA);
  }

  // 数组形式：行数 ≥ 列数时查首列返回末列，否则查首行返回末行
  const byColumn = rows >= cols;
  const source = byColumn ? mat.map((row) => row[0]) : mat[0];
  const ref = isRef(vector) ? vector : null;
  const cells = source.map((v, i) => ({
    v,
    r: ref ? (byColumn ? ref.r1 + i : ref.r1) : i,
    c: ref ? (byColumn ? ref.c1 : ref.c1 + i) : 0,
  }));
  const scan = scanVector(ctx, {
    cells,
    lookup,
    matchMode: -1,
    searchMode: 1,
    note: byColumn ? '查首列，返回同行末列' : '查首行，返回同列末行',
    refs: ref ? [ref] : [],
    labelOf: (cell, i) => addrOf(ref, cell.r - (ref?.r1 ?? 0), cell.c - (ref?.c1 ?? 0), i),
  });
  if (scan.error) return scan.error;
  if (scan.index === -1) return err(ERR.NA, 'LOOKUP 找不到匹配值');
  return byColumn ? mat[scan.index][cols - 1] : mat[rows - 1][scan.index];
});

export { isArr };
