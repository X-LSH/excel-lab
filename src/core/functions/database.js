/**
 * 数据库函数：DSUM / DCOUNT / DCOUNTA / DAVERAGE / DMAX / DMIN / DGET。
 *
 * 三个参数：database（首行是字段名）、field（字段名或第几列）、criteria（首行是字段名）。
 * criteria 的每一行是一组「且」条件，多行之间是「或」关系；空条件表示不限制。
 */

import { def } from './registry.js';
import { ERR, err, isBlank, isErr, isMissing, isRef } from '../values.js';
import { parseCriteria } from './helpers.js';

function dbSelect(ctx, args) {
  const db = args[0];
  const crit = args[2];
  if (!isRef(db) && !Array.isArray(db?.rows)) return err(ERR.VALUE, 'database 需要是区域');
  const dbMat = ctx.matrix(db);
  const critMat = ctx.matrix(crit);
  if (dbMat.length < 1 || critMat.length < 1) return err(ERR.VALUE, '区域至少要有表头行');

  const headers = dbMat[0].map((v) => String(isBlank(v) ? '' : v).trim().toLowerCase());
  const fieldArg = ctx.scalar(args[1]);
  if (isErr(fieldArg)) return fieldArg;
  let fieldIdx;
  if (typeof fieldArg === 'number') {
    fieldIdx = Math.trunc(fieldArg) - 1;
  } else {
    fieldIdx = headers.indexOf(String(fieldArg).trim().toLowerCase());
  }
  if (fieldIdx < 0 || fieldIdx >= headers.length) return err(ERR.VALUE, `字段 "${fieldArg}" 不存在`);

  const critHeaders = critMat[0].map((v) => String(isBlank(v) ? '' : v).trim().toLowerCase());
  const condRows = critMat.slice(1);
  const rows = [];

  for (let r = 1; r < dbMat.length; r += 1) {
    const row = dbMat[r];
    const pass = condRows.length === 0
      ? true
      : condRows.some((crow) => crow.every((c, i) => {
        const col = headers.indexOf(critHeaders[i]);
        if (col < 0) return false;
        if (isBlank(c) || c === '') return true;
        return parseCriteria(c).test(row[col]);
      }));
    if (pass) rows.push(row);
  }
  return { rows, fieldIdx, headers };
}

const fieldValues = (sel) => sel.rows.map((row) => row[sel.fieldIdx]);

def('DSUM', { min: 3, max: 3 }, (args, ctx) => {
  const sel = dbSelect(ctx, args);
  if (isErr(sel)) return sel;
  return fieldValues(sel).reduce((a, v) => a + (typeof v === 'number' ? v : 0), 0);
});

def('DCOUNT', { min: 3, max: 3 }, (args, ctx) => {
  const sel = dbSelect(ctx, args);
  if (isErr(sel)) return sel;
  return fieldValues(sel).filter((v) => typeof v === 'number').length;
});

def('DCOUNTA', { min: 3, max: 3 }, (args, ctx) => {
  const sel = dbSelect(ctx, args);
  if (isErr(sel)) return sel;
  return fieldValues(sel).filter((v) => !isBlank(v) && v !== '').length;
});

def('DAVERAGE', { min: 3, max: 3 }, (args, ctx) => {
  const sel = dbSelect(ctx, args);
  if (isErr(sel)) return sel;
  const ns = fieldValues(sel).filter((v) => typeof v === 'number');
  if (!ns.length) return err(ERR.DIV0, '没有符合条件的数字');
  return ns.reduce((a, b) => a + b, 0) / ns.length;
});

def('DMAX', { min: 3, max: 3 }, (args, ctx) => {
  const sel = dbSelect(ctx, args);
  if (isErr(sel)) return sel;
  const ns = fieldValues(sel).filter((v) => typeof v === 'number');
  return ns.length ? Math.max(...ns) : 0;
});

def('DMIN', { min: 3, max: 3 }, (args, ctx) => {
  const sel = dbSelect(ctx, args);
  if (isErr(sel)) return sel;
  const ns = fieldValues(sel).filter((v) => typeof v === 'number');
  return ns.length ? Math.min(...ns) : 0;
});

def('DGET', { min: 3, max: 3 }, (args, ctx) => {
  const sel = dbSelect(ctx, args);
  if (isErr(sel)) return sel;
  if (sel.rows.length === 0) return err(ERR.VALUE, '没有符合条件的记录');
  if (sel.rows.length > 1) return err(ERR.NUM, '符合条件的记录不止一条');
  return sel.rows[0][sel.fieldIdx];
});

export { isMissing };
