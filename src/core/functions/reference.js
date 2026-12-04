/**
 * 引用类函数：INDEX / OFFSET / INDIRECT / CHOOSE / ROW / COLUMN / ROWS / COLUMNS / TRANSPOSE / ADDRESS。
 */

import { def } from './registry.js';
import {
  Arr, ERR, Ref, colToLetter, displayValue, err, isArr, isErr, isMissing, isRef,
} from '../values.js';
import { argBool, argInt, argNum } from './helpers.js';
import { tokenize } from '../tokenizer.js';

def('INDEX', { min: 2, max: 3 }, (args, ctx) => {
  const src = args[0];
  if (isMissing(src)) return err(ERR.VALUE, 'INDEX 需要区域');
  const ref = isRef(src) ? src : null;
  const mat = ctx.matrix(src);
  const rows = mat.length;
  const cols = mat[0].length;

  let rowNum = argInt(ctx, args[1]);
  if (isErr(rowNum)) return rowNum;
  let colNum = isMissing(args[2]) ? null : argInt(ctx, args[2]);
  if (isErr(colNum)) return colNum;

  if (colNum === null) {
    if (rows === 1) {
      colNum = rowNum;
      rowNum = 1;
    } else if (cols === 1) {
      colNum = 1;
    } else {
      colNum = 0;
    }
  }
  if (rowNum < 0 || colNum < 0) return err(ERR.VALUE, 'INDEX 的行列号不能为负');
  if (rowNum > rows || colNum > cols) {
    return err(ERR.REF, `区域只有 ${rows} 行 ${cols} 列，取不到第 ${rowNum} 行第 ${colNum} 列`);
  }

  const cellOf = (r, c) => (ref
    ? new Ref(ref.r1 + r, ref.c1 + c, ref.r1 + r, ref.c1 + c, ref.sheet)
    : mat[r][c]);

  let out;
  let text;
  const cells = [];
  if (rowNum === 0 && colNum === 0) {
    out = src;
    text = '返回整个区域';
  } else if (rowNum === 0) {
    out = ref
      ? new Ref(ref.r1, ref.c1 + colNum - 1, ref.r2, ref.c1 + colNum - 1, ref.sheet)
      : new Arr(mat.map((row) => [row[colNum - 1]]));
    text = `返回第 ${colNum} 列整列`;
    for (let r = 0; r < rows; r += 1) cells.push({ r: ref ? ref.r1 + r : r, c: ref ? ref.c1 + colNum - 1 : colNum - 1, role: 'result' });
  } else if (colNum === 0) {
    out = ref
      ? new Ref(ref.r1 + rowNum - 1, ref.c1, ref.r1 + rowNum - 1, ref.c2, ref.sheet)
      : new Arr([mat[rowNum - 1]]);
    text = `返回第 ${rowNum} 行整行`;
    for (let c = 0; c < cols; c += 1) cells.push({ r: ref ? ref.r1 + rowNum - 1 : rowNum - 1, c: ref ? ref.c1 + c : c, role: 'result' });
  } else {
    out = cellOf(rowNum - 1, colNum - 1);
    const value = mat[rowNum - 1][colNum - 1];
    text = `取第 ${rowNum} 行与第 ${colNum} 列的交叉处 = ${displayValue(value)}`;
    cells.push({ r: ref ? ref.r1 + rowNum - 1 : rowNum - 1, c: ref ? ref.c1 + colNum - 1 : colNum - 1, role: 'result' });
  }

  ctx.step({
    text,
    refs: ref ? [ref] : [],
    cells,
    value: isRef(out) ? mat[rowNum ? rowNum - 1 : 0]?.[colNum ? colNum - 1 : 0] ?? null : out,
    visual: { type: 'note', label: 'INDEX 定位', to: text },
  });
  return out;
});

def('OFFSET', { min: 3, max: 5 }, (args, ctx) => {
  const base = isRef(args[0]) ? args[0] : null;
  if (!base) return err(ERR.VALUE, 'OFFSET 的第一个参数必须是引用');
  const dRow = argInt(ctx, args[1]);
  if (isErr(dRow)) return dRow;
  const dCol = argInt(ctx, args[2]);
  if (isErr(dCol)) return dCol;
  const height = isMissing(args[3]) ? base.rows : argInt(ctx, args[3]);
  if (isErr(height)) return height;
  const width = isMissing(args[4]) ? base.cols : argInt(ctx, args[4]);
  if (isErr(width)) return width;
  if (height < 1 || width < 1) return err(ERR.REF, '高度和宽度必须 ≥ 1');

  const r1 = base.r1 + dRow;
  const c1 = base.c1 + dCol;
  if (r1 < 0 || c1 < 0) return err(ERR.REF, '偏移出了工作表');
  const out = new Ref(r1, c1, r1 + height - 1, c1 + width - 1, base.sheet);
  ctx.step({
    text: `从 ${base.a1} 向下偏移 ${dRow} 行、向右偏移 ${dCol} 列，得到 ${out.a1}`,
    refs: [base],
    cells: [{ r: r1, c: c1, role: 'result' }],
    value: out,
    visual: { type: 'note', label: 'OFFSET 偏移', from: base.a1, to: out.a1 },
  });
  return out;
});

def('INDIRECT', { min: 1, max: 2 }, (args, ctx) => {
  const text = ctx.text(args[0]);
  if (isErr(text)) return text;
  const named = ctx.engine.wb.names.get(String(text).trim().toUpperCase());
  if (named) return named;
  try {
    const tokens = tokenize(String(text).trim().replace(/^=/, ''));
    if (tokens.length !== 2 || tokens[0].type !== 'ref') {
      return err(ERR.REF, `"${text}" 不是有效的引用`);
    }
    const ref = ctx.engine.resolveRef(tokens[0], ctx.sheetName);
    ctx.step({
      text: `把文本 "${text}" 解释成引用 ${isRef(ref) ? ref.a1 : '?'}`,
      value: ref,
      visual: { type: 'note', label: 'INDIRECT', from: String(text), to: isRef(ref) ? ref.a1 : '?' },
    });
    return ref;
  } catch {
    return err(ERR.REF, `"${text}" 不是有效的引用`);
  }
});

def('CHOOSE', { min: 2, max: 255, lazy: true }, (args, ctx) => {
  const idx = argInt(ctx, ctx.evalLazy(args[0]));
  if (isErr(idx)) return idx;
  const count = args.length - 1;
  if (idx < 1 || idx > count) return err(ERR.VALUE, `CHOOSE 的序号必须在 1~${count} 之间`);
  const node = args[idx];
  const out = ctx.evalLazy(node);
  ctx.step({
    text: `选第 ${idx} 项：${ctx.srcOf(node)}`,
    value: out,
    visual: {
      type: 'branch',
      tests: args.slice(1).map((n, i) => ({ expr: ctx.srcOf(n), value: `第 ${i + 1} 项`, pass: i + 1 === idx })),
      chosen: `第 ${idx} 项`,
    },
  });
  return out;
});

def('ROW', { min: 0, max: 1 }, (args, ctx) => {
  if (isMissing(args[0])) return ctx.self ? ctx.self.r + 1 : 1;
  const ref = isRef(args[0]) ? args[0] : null;
  if (!ref) return err(ERR.VALUE, 'ROW 需要引用');
  // 多行区域返回一个列数组（Excel 会溢出），单行区域返回标量
  if (ref.rows === 1) return ref.r1 + 1;
  return new Arr(Array.from({ length: ref.rows }, (_, i) => [ref.r1 + i + 1]));
});

def('COLUMN', { min: 0, max: 1 }, (args, ctx) => {
  if (isMissing(args[0])) return ctx.self ? ctx.self.c + 1 : 1;
  const ref = isRef(args[0]) ? args[0] : null;
  if (!ref) return err(ERR.VALUE, 'COLUMN 需要引用');
  if (ref.cols === 1) return ref.c1 + 1;
  return new Arr([Array.from({ length: ref.cols }, (_, i) => ref.c1 + i + 1)]);
});

def('ROWS', { min: 1, max: 1 }, (args, ctx) => {
  const mat = ctx.matrix(args[0]);
  return mat.length;
});

def('COLUMNS', { min: 1, max: 1 }, (args, ctx) => {
  const mat = ctx.matrix(args[0]);
  return mat[0]?.length ?? 0;
});

def('TRANSPOSE', { min: 1, max: 1 }, (args, ctx) => {
  const mat = ctx.matrix(args[0]);
  const rows = mat.length;
  const cols = mat[0]?.length ?? 0;
  const out = [];
  for (let c = 0; c < cols; c += 1) {
    const row = [];
    for (let r = 0; r < rows; r += 1) row.push(mat[r][c]);
    out.push(row);
  }
  ctx.step({
    text: `把 ${rows} 行 × ${cols} 列转置成 ${cols} 行 × ${rows} 列`,
    refs: [args[0]].filter(isRef),
    value: new Arr(out),
    visual: { type: 'note', label: 'TRANSPOSE', from: `${rows}×${cols}`, to: `${cols}×${rows}` },
  });
  return new Arr(out);
});

def('ADDRESS', { min: 2, max: 5 }, (args, ctx) => {
  const row = argInt(ctx, args[0]);
  if (isErr(row)) return row;
  const col = argInt(ctx, args[1]);
  if (isErr(col)) return col;
  const abs = argInt(ctx, args[2], 1);
  if (isErr(abs)) return abs;
  const a1 = argBool(ctx, args[3], true);
  if (isErr(a1)) return a1;
  const sheetText = isMissing(args[4]) ? '' : ctx.text(args[4]);
  if (isErr(sheetText)) return sheetText;
  if (row < 1 || col < 1) return err(ERR.VALUE, '行号列号必须 ≥ 1');
  if (abs < 1 || abs > 4) return err(ERR.VALUE, 'abs_num 必须在 1~4 之间');

  const colAbs = abs === 1 || abs === 3;
  const rowAbs = abs === 1 || abs === 2;
  const colText = colToLetter(col - 1);
  let out;
  if (a1) {
    out = `${colAbs ? '$' : ''}${colText}${rowAbs ? '$' : ''}${row}`;
  } else {
    out = `R${rowAbs ? '' : '['}${row}${rowAbs ? '' : ']'}C${colAbs ? '' : '['}${col}${colAbs ? '' : ']'}`;
  }
  if (sheetText) out = `${sheetText}!${out}`;
  return out;
});

export { argNum };
