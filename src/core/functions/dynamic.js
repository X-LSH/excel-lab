/**
 * 动态数组函数（Microsoft 365 / Excel 2021 起）。
 */

import { def } from './registry.js';
import { Arr, ERR, displayValue, err, isArr, isBlank, isErr, isMissing, isRef } from '../values.js';
import { argBool, argInt, argNum, compareSort } from './helpers.js';

const transpose = (mat) => {
  const rows = mat.length;
  const cols = mat[0]?.length ?? 0;
  const out = [];
  for (let c = 0; c < cols; c += 1) {
    const row = [];
    for (let r = 0; r < rows; r += 1) row.push(mat[r][c]);
    out.push(row);
  }
  return out;
};

// Excel 的 UNIQUE 对文本不区分大小写
const cellKey = (v) => (isErr(v) ? `e:${v.code}` : isBlank(v) ? 'b:' : typeof v === 'string' ? `s:${v.toLowerCase()}` : `${typeof v}:${v}`);

const sortVisual = (mat, keyIndex, note) => ({
  type: 'sort',
  note,
  items: mat.map((row) => ({
    label: displayValue(row[0]),
    value: displayValue(row[keyIndex] ?? row[0]),
    state: 'idle',
  })),
});

def('SORT', { min: 1, max: 4 }, (args, ctx) => {
  const mat = ctx.matrix(args[0]);
  const sortIndex = argInt(ctx, args[1], 1);
  if (isErr(sortIndex)) return sortIndex;
  const sortOrder = argInt(ctx, args[2], 1);
  if (isErr(sortOrder)) return sortOrder;
  const byCol = argBool(ctx, args[3], false);
  if (isErr(byCol)) return byCol;

  const work = byCol ? transpose(mat) : mat;
  const limit = byCol ? work.length : (work[0]?.length ?? 0);
  if (sortIndex < 1 || sortIndex > limit) return err(ERR.VALUE, `sort_index 超出范围 1~${limit}`);
  const keyIdx = sortIndex - 1;
  const desc = sortOrder < 0;

  ctx.step({
    text: `排序前的顺序（按第 ${sortIndex} ${byCol ? '行' : '列'}）`,
    refs: [args[0]].filter(isRef),
    value: new Arr(work),
    visual: sortVisual(work, keyIdx, '排序前'),
  });

  const indexed = work.map((row, i) => ({ row, i }));
  indexed.sort((a, b) => {
    const c = compareSort(a.row[keyIdx], b.row[keyIdx], desc);
    return c !== 0 ? c : a.i - b.i;
  });
  const sorted = indexed.map((x) => x.row);
  const out = byCol ? transpose(sorted) : sorted;

  ctx.step({
    text: `按第 ${sortIndex} ${byCol ? '行' : '列'}${desc ? '降序' : '升序'}排列完成`,
    refs: [args[0]].filter(isRef),
    value: new Arr(out),
    visual: sortVisual(sorted, keyIdx, desc ? '降序结果' : '升序结果'),
  });
  return new Arr(out);
});

def('SORTBY', { min: 2, max: 255 }, (args, ctx) => {
  const mat = ctx.matrix(args[0]);
  const keys = [];
  for (let i = 1; i < args.length; i += 2) {
    const cells = ctx.each(args[i]);
    const order = i + 1 < args.length && !isMissing(args[i + 1]) ? argInt(ctx, args[i + 1], 1) : 1;
    if (isErr(order)) return order;
    keys.push({ cells, desc: order < 0 });
  }
  if (keys.some((k) => k.cells.length !== mat.length)) {
    return err(ERR.VALUE, 'SORTBY 的依据数组长度必须与行数一致');
  }
  const indexed = mat.map((row, i) => ({ row, i }));
  indexed.sort((a, b) => {
    for (const k of keys) {
      const c = compareSort(k.cells[a.i].v, k.cells[b.i].v, k.desc);
      if (c !== 0) return c;
    }
    return a.i - b.i;
  });
  const out = indexed.map((x) => x.row);
  ctx.step({
    text: `按 ${keys.length} 个依据排序完成`,
    refs: args.filter(isRef),
    value: new Arr(out),
    visual: sortVisual(out, 0, '排序结果'),
  });
  return new Arr(out);
});

def('UNIQUE', { min: 1, max: 3 }, (args, ctx) => {
  const mat = ctx.matrix(args[0]);
  const byCol = argBool(ctx, args[1], false);
  if (isErr(byCol)) return byCol;
  const exactlyOnce = argBool(ctx, args[2], false);
  if (isErr(exactlyOnce)) return exactlyOnce;

  const work = byCol ? transpose(mat) : mat;
  const seen = new Map();
  const order = [];
  for (const row of work) {
    const key = row.map(cellKey).join('\u0001');
    if (!seen.has(key)) {
      seen.set(key, { row, count: 1 });
      order.push(key);
    } else {
      seen.get(key).count += 1;
    }
  }
  const kept = order.map((k) => seen.get(k)).filter((e) => !exactlyOnce || e.count === 1).map((e) => e.row);
  if (!kept.length) return err(ERR.CALC, '没有符合条件的行');
  const out = byCol ? transpose(kept) : kept;

  ctx.step({
    text: `去重：${work.length} 行 → ${kept.length} 行${exactlyOnce ? '（只保留只出现一次的）' : ''}`,
    refs: [args[0]].filter(isRef),
    value: new Arr(out),
    visual: sortVisual(kept, 0, '去重结果'),
  });
  return new Arr(out);
});

def('FILTER', { min: 2, max: 3 }, (args, ctx) => {
  const mat = ctx.matrix(args[0]);
  const incMat = ctx.matrix(args[1]);
  const rows = mat.length;
  const cols = mat[0]?.length ?? 0;
  const incRows = incMat.length;
  const incCols = incMat[0]?.length ?? 0;

  const truthy = (v) => {
    if (isErr(v)) return v;
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return v !== 0;
    return false;
  };

  let out;
  let kept = 0;
  if (incCols === 1 && incRows === rows) {
    const picked = [];
    for (let r = 0; r < rows; r += 1) {
      const t = truthy(incMat[r][0]);
      if (isErr(t)) return t;
      if (t) picked.push(mat[r]);
    }
    kept = picked.length;
    out = picked;
  } else if (incRows === 1 && incCols === cols) {
    const keepCols = [];
    for (let c = 0; c < cols; c += 1) {
      const t = truthy(incMat[0][c]);
      if (isErr(t)) return t;
      if (t) keepCols.push(c);
    }
    kept = keepCols.length;
    out = mat.map((row) => keepCols.map((c) => row[c]));
  } else if (incRows === rows && incCols === cols) {
    const flat = [];
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const t = truthy(incMat[r][c]);
        if (isErr(t)) return t;
        if (t) flat.push([mat[r][c]]);
      }
    }
    kept = flat.length;
    out = flat;
  } else {
    return err(ERR.VALUE, 'FILTER 的条件数组尺寸与数据区域不匹配');
  }

  ctx.step({
    text: `按条件筛选，保留 ${kept} 项`,
    refs: args.filter(isRef),
    value: kept ? new Arr(out) : null,
    visual: kept ? sortVisual(out, 0, '筛选结果') : { type: 'note', label: '筛选结果', to: '空' },
  });

  if (!kept) {
    if (!isMissing(args[2])) return ctx.scalar(args[2]);
    return err(ERR.CALC, 'FILTER 没有符合条件的行');
  }
  return new Arr(out);
});

def('SEQUENCE', { min: 1, max: 4 }, (args, ctx) => {
  const rows = argInt(ctx, args[0]);
  if (isErr(rows)) return rows;
  const cols = argInt(ctx, args[1], 1);
  if (isErr(cols)) return cols;
  const start = argNum(ctx, args[2], 1);
  if (isErr(start)) return start;
  const step = argNum(ctx, args[3], 1);
  if (isErr(step)) return step;
  if (rows < 1 || cols < 1) return err(ERR.VALUE, 'SEQUENCE 的行列数必须 ≥ 1');
  if (rows * cols > 10000) return err(ERR.NUM, 'SEQUENCE 的结果过大');

  const out = [];
  let n = start;
  for (let r = 0; r < rows; r += 1) {
    const row = [];
    for (let c = 0; c < cols; c += 1) {
      row.push(n);
      n += step;
    }
    out.push(row);
  }
  ctx.step({
    text: `生成 ${rows} 行 × ${cols} 列的序列，从 ${start} 开始，步长 ${step}`,
    value: new Arr(out),
    visual: { type: 'note', label: 'SEQUENCE', to: `${rows}×${cols}` },
  });
  return new Arr(out);
});

function takeDrop(which) {
  return (args, ctx) => {
    const mat = ctx.matrix(args[0]);
    const rows = mat.length;
    const cols = mat[0]?.length ?? 0;
    // rows / columns 都是可选参数，省略表示「全部保留」
    const nRows = isMissing(args[1]) ? null : argInt(ctx, args[1], 0);
    if (isErr(nRows)) return nRows;
    const nCols = isMissing(args[2]) ? null : argInt(ctx, args[2], 0);
    if (isErr(nCols)) return nCols;

    // TAKE：正数从头取、负数从尾取；DROP：正数从头丢、负数从尾丢
    const slice = (count, len) => {
      if (count === null) return [0, len];
      if (count === 0) return [0, 0];
      if (which === 'take') {
        return count > 0 ? [0, Math.min(count, len)] : [Math.max(len + count, 0), len];
      }
      return count > 0 ? [Math.min(count, len), len] : [0, Math.max(len + count, 0)];
    };

    const [r0, r1] = slice(nRows, rows);
    const [c0, c1] = slice(nCols, cols);
    if (r1 <= r0 || c1 <= c0) return err(ERR.CALC, `${which === 'take' ? 'TAKE' : 'DROP'} 的结果为空`);
    const out = mat.slice(r0, r1).map((row) => row.slice(c0, c1));
    ctx.step({
      text: `${which === 'take' ? '取' : '去掉'} ${Math.abs(nRows)} 行${nCols === null ? '' : `、${Math.abs(nCols)} 列`}，剩 ${out.length} 行 × ${out[0].length} 列`,
      refs: [args[0]].filter(isRef),
      value: new Arr(out),
      visual: { type: 'note', label: which === 'take' ? 'TAKE' : 'DROP', to: `${out.length}×${out[0].length}` },
    });
    return new Arr(out);
  };
}

def('TAKE', { min: 1, max: 3 }, takeDrop('take'));
def('DROP', { min: 1, max: 3 }, takeDrop('drop'));

def('VSTACK', { min: 1, max: 255 }, (args, ctx) => {
  const mats = args.filter((a) => !isMissing(a)).map((a) => ctx.matrix(a));
  const width = Math.max(...mats.map((m) => m[0]?.length ?? 0), 0);
  const out = [];
  for (const m of mats) {
    for (const row of m) {
      const padded = [...row];
      while (padded.length < width) padded.push(err(ERR.NA));
      out.push(padded);
    }
  }
  return new Arr(out);
});

def('HSTACK', { min: 1, max: 255 }, (args, ctx) => {
  const mats = args.filter((a) => !isMissing(a)).map((a) => ctx.matrix(a));
  const height = Math.max(...mats.map((m) => m.length), 0);
  const out = [];
  for (let r = 0; r < height; r += 1) {
    const row = [];
    for (const m of mats) {
      const src = m[r];
      const width = m[0]?.length ?? 0;
      for (let c = 0; c < width; c += 1) row.push(src ? src[c] : err(ERR.NA));
    }
    out.push(row);
  }
  return new Arr(out);
});

function flattenFor(ctx, args, toRow) {
  const mat = ctx.matrix(args[0]);
  const ignore = argInt(ctx, args[1], 0);
  if (isErr(ignore)) return ignore;
  const byColumn = argBool(ctx, args[2], false);
  if (isErr(byColumn)) return byColumn;
  const order = byColumn ? transpose(mat) : mat;
  const flat = order.flat().filter((v) => {
    if (ignore === 1 || ignore === 3) {
      if (isBlank(v) || v === '') return false;
    }
    if (ignore === 2 || ignore === 3) {
      if (isErr(v)) return false;
    }
    return true;
  });
  if (!flat.length) return err(ERR.CALC, '结果为空');
  return new Arr(toRow ? [flat] : flat.map((v) => [v]));
}

def('TOCOL', { min: 1, max: 3 }, (args, ctx) => flattenFor(ctx, args, false));
def('TOROW', { min: 1, max: 3 }, (args, ctx) => flattenFor(ctx, args, true));

function chooseDim(which) {
  return (args, ctx) => {
    const mat = ctx.matrix(args[0]);
    const total = which === 'rows' ? mat.length : (mat[0]?.length ?? 0);
    const picks = [];
    for (let i = 1; i < args.length; i += 1) {
      const n = argInt(ctx, args[i]);
      if (isErr(n)) return n;
      if (n === 0) return err(ERR.VALUE, '序号不能为 0');
      const idx = n > 0 ? n - 1 : total + n;
      if (idx < 0 || idx >= total) return err(ERR.VALUE, `序号 ${n} 超出范围`);
      picks.push(idx);
    }
    if (!picks.length) return err(ERR.VALUE, '至少需要一个序号');
    const out = which === 'rows'
      ? picks.map((i) => mat[i])
      : mat.map((row) => picks.map((i) => row[i]));
    ctx.step({
      text: `挑选 ${picks.length} ${which === 'rows' ? '行' : '列'}`,
      refs: [args[0]].filter(isRef),
      value: new Arr(out),
      visual: sortVisual(out, 0, '挑选结果'),
    });
    return new Arr(out);
  };
}

def('CHOOSEROWS', { min: 2, max: 255 }, chooseDim('rows'));
def('CHOOSECOLS', { min: 2, max: 255 }, chooseDim('cols'));

export { isArr };
