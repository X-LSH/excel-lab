/**
 * 信息函数。
 */

import { def } from './registry.js';
import {
  Arr, ERR, colToLetter, err, isArr, isBlank, isErr, isRef, toNumber, toText,
} from '../values.js';

const deref = (ctx, v) => {
  if (isRef(v) && v.isSingle) return ctx.engine.cellValue(v.sheet, v.r1, v.c1);
  if (isArr(v)) return v.rows[0]?.[0] ?? null;
  return v;
};

def('ISBLANK', { min: 1, max: 1 }, (args, ctx) => isBlank(deref(ctx, args[0])));

def('ISNUMBER', { min: 1, max: 1 }, (args, ctx) => typeof deref(ctx, args[0]) === 'number');

def('ISTEXT', { min: 1, max: 1 }, (args, ctx) => typeof deref(ctx, args[0]) === 'string');

def('ISLOGICAL', { min: 1, max: 1 }, (args, ctx) => typeof deref(ctx, args[0]) === 'boolean');

def('ISERROR', { min: 1, max: 1 }, (args, ctx) => isErr(deref(ctx, args[0])));

def('ISNA', { min: 1, max: 1 }, (args, ctx) => {
  const v = deref(ctx, args[0]);
  return isErr(v) && v.code === ERR.NA;
});

def('ISERR', { min: 1, max: 1 }, (args, ctx) => {
  const v = deref(ctx, args[0]);
  return isErr(v) && v.code !== ERR.NA;
});

def('ISEVEN', { min: 1, max: 1 }, (args, ctx) => {
  const n = toNumber(deref(ctx, args[0]));
  if (isErr(n)) return n;
  return Math.trunc(n) % 2 === 0;
});

def('ISODD', { min: 1, max: 1 }, (args, ctx) => {
  const n = toNumber(deref(ctx, args[0]));
  if (isErr(n)) return n;
  return Math.abs(Math.trunc(n) % 2) === 1;
});

def('ISFORMULA', { min: 1, max: 1 }, (args, ctx) => {
  const ref = isRef(args[0]) ? args[0] : null;
  if (!ref || !ref.isSingle) return err(ERR.VALUE, 'ISFORMULA 需要单个单元格引用');
  const sheet = ctx.engine.wb.get(ref.sheet);
  if (!sheet) return err(ERR.REF);
  const raw = sheet.getRaw(ref.r1, ref.c1);
  return typeof raw === 'string' && raw.startsWith('=');
});

def('N', { min: 1, max: 1 }, (args, ctx) => {
  const v = deref(ctx, args[0]);
  if (isErr(v)) return v;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return 0;
});

def('T', { min: 1, max: 1 }, (args, ctx) => {
  const v = deref(ctx, args[0]);
  if (isErr(v)) return v;
  return typeof v === 'string' ? v : '';
});

def('NA', { min: 0, max: 0 }, () => err(ERR.NA));

def('TYPE', { min: 1, max: 1 }, (args, ctx) => {
  const v = args[0];
  if ((isRef(v) && !v.isSingle) || (isArr(v) && (v.rowCount > 1 || v.colCount > 1))) return 64;
  if (isRef(v) || isArr(v)) {
    const first = deref(ctx, v);
    if (isErr(first)) return 16;
    return typeof first === 'number' ? 1 : typeof first === 'string' ? 2 : typeof first === 'boolean' ? 4 : 1;
  }
  if (isErr(v)) return 16;
  if (typeof v === 'number') return 1;
  if (typeof v === 'string') return 2;
  if (typeof v === 'boolean') return 4;
  return 1;
});

def('ERROR.TYPE', { min: 1, max: 1 }, (args, ctx) => {
  const v = deref(ctx, args[0]);
  if (!isErr(v)) return err(ERR.NA, '不是错误值');
  const map = {
    [ERR.NULL]: 1, [ERR.DIV0]: 2, [ERR.VALUE]: 3, [ERR.REF]: 4,
    [ERR.NAME]: 5, [ERR.NUM]: 6, [ERR.NA]: 7,
  };
  return map[v.code] ?? err(ERR.NA);
});

def('CELL', { min: 1, max: 2 }, (args, ctx) => {
  const info = toText(ctx.scalar(args[0]));
  if (isErr(info)) return info;
  const ref = isRef(args[1]) ? args[1] : (isRef(args[0]) ? args[0] : null);
  if (!ref) return err(ERR.VALUE, 'CELL 需要单元格引用');
  const sheet = ctx.engine.wb.get(ref.sheet);
  if (!sheet) return err(ERR.REF);
  const value = ctx.engine.cellValue(ref.sheet, ref.r1, ref.c1);
  switch (info.toLowerCase()) {
    case 'address':
      return `$${colToLetter(ref.c1)}$${ref.r1 + 1}`;
    case 'row':
      return ref.r1 + 1;
    case 'col':
      return ref.c1 + 1;
    case 'contents':
      return value;
    case 'type':
      if (isBlank(value)) return 'b';
      return typeof value === 'string' ? 'l' : 'v';
    case 'width':
      return 8;
    case 'filename':
      return '';
    default:
      return err(ERR.VALUE, `CELL 不支持信息类型 "${info}"`);
  }
});
