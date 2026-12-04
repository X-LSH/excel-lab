/**
 * 逻辑函数。IF / IFS / IFERROR / IFNA / SWITCH / LET 需要按分支求值，
 * 所以注册为 lazy：函数自己决定要不要对某个参数求值。
 */

import { def } from './registry.js';
import { ERR, compare, err, isArr, isErr, isMissing, isRef, toBool } from '../values.js';

const branchVisual = (tests, chosen) => ({ type: 'branch', tests, chosen });

function logicalScan(ctx, args) {
  const tests = [];
  let seen = 0;
  for (const a of args) {
    if (isMissing(a)) continue;
    if (isRef(a) || isArr(a)) {
      for (const cell of ctx.each(a)) {
        if (isErr(cell.v)) return { error: cell.v };
        if (typeof cell.v === 'boolean' || typeof cell.v === 'number') {
          const pass = typeof cell.v === 'boolean' ? cell.v : cell.v !== 0;
          seen += 1;
          tests.push({ expr: `第 ${tests.length + 1} 项`, value: String(cell.v), pass });
        }
      }
    } else {
      const b = toBool(a);
      if (isErr(b)) return { error: b };
      seen += 1;
      tests.push({ expr: `第 ${tests.length + 1} 项`, value: String(b), pass: b });
    }
  }
  return { tests, seen };
}

def('AND', { min: 1, max: 255 }, (args, ctx) => {
  const { tests, seen, error } = logicalScan(ctx, args);
  if (error) return error;
  if (!seen) return err(ERR.VALUE, 'AND 需要至少一个逻辑值');
  const out = tests.every((t) => t.pass);
  ctx.step({
    text: `全部 ${seen} 个条件${out ? '都成立' : '有任何一个不成立'} → ${out}`,
    refs: args.filter(isRef),
    value: out,
    visual: branchVisual(tests, out ? 'TRUE' : 'FALSE'),
  });
  return out;
});

def('OR', { min: 1, max: 255 }, (args, ctx) => {
  const { tests, seen, error } = logicalScan(ctx, args);
  if (error) return error;
  if (!seen) return err(ERR.VALUE, 'OR 需要至少一个逻辑值');
  const out = tests.some((t) => t.pass);
  ctx.step({
    text: `${seen} 个条件里${out ? '至少有一个成立' : '全都不成立'} → ${out}`,
    refs: args.filter(isRef),
    value: out,
    visual: branchVisual(tests, out ? 'TRUE' : 'FALSE'),
  });
  return out;
});

def('XOR', { min: 1, max: 255 }, (args, ctx) => {
  const { tests, seen, error } = logicalScan(ctx, args);
  if (error) return error;
  if (!seen) return err(ERR.VALUE, 'XOR 需要至少一个逻辑值');
  return tests.filter((t) => t.pass).length % 2 === 1;
});

def('NOT', { min: 1, max: 1 }, (args, ctx) => {
  const b = ctx.bool(args[0]);
  if (isErr(b)) return b;
  return !b;
});

def('TRUE', { min: 0, max: 0 }, () => true);
def('FALSE', { min: 0, max: 0 }, () => false);

def('IF', { min: 1, max: 3, lazy: true }, (args, ctx) => {
  const cond = ctx.evalLazy(args[0]);
  const b = isRef(cond) || isArr(cond) ? ctx.bool(cond) : toBool(cond);
  if (isErr(b)) return b;
  const taken = b ? (args[1] ?? null) : (args[2] ?? null);
  const out = taken === null ? 0 : ctx.evalLazy(taken);
  ctx.step({
    text: `条件 ${ctx.srcOf(args[0])} = ${b}，走${b ? '真' : '假'}分支${taken ? ` ${ctx.srcOf(taken)}` : '（省略，返回 0）'} → ${ctx.describe(out)}`,
    value: out,
    visual: branchVisual([{ expr: ctx.srcOf(args[0]), value: String(b), pass: b }], b ? '真分支' : '假分支'),
  });
  return out;
});

def('IFS', { min: 2, max: 255, lazy: true }, (args, ctx) => {
  const tests = [];
  for (let i = 0; i + 1 < args.length; i += 2) {
    const raw = ctx.deref(ctx.evalLazy(args[i]));
    const cond = isRef(raw) || isArr(raw) ? ctx.bool(raw) : toBool(raw);
    if (isErr(cond)) return cond;
    tests.push({ expr: ctx.srcOf(args[i]), value: String(cond), pass: cond });
    if (cond) {
      const out = ctx.evalLazy(args[i + 1]);
      ctx.step({
        text: `第 ${tests.length} 个条件成立，返回 ${ctx.srcOf(args[i + 1])}`,
        value: out,
        visual: branchVisual(tests, `第 ${tests.length} 个分支`),
      });
      return out;
    }
  }
  ctx.step({ text: '所有条件都不成立 → #N/A', value: err(ERR.NA), visual: branchVisual(tests, '无匹配') });
  return err(ERR.NA, 'IFS 没有条件成立');
});

def('IFERROR', { min: 2, max: 2, lazy: true }, (args, ctx) => {
  const v = ctx.deref(ctx.evalLazy(args[0]));
  if (!isErr(v)) return v;
  const out = ctx.evalLazy(args[1]);
  ctx.step({
    text: `${ctx.srcOf(args[0])} 出错 ${v.code}，改用 ${ctx.srcOf(args[1])}`,
    value: out,
    visual: branchVisual([{ expr: ctx.srcOf(args[0]), value: v.code, pass: false }], '备用值'),
  });
  return out;
});

def('IFNA', { min: 2, max: 2, lazy: true }, (args, ctx) => {
  const v = ctx.deref(ctx.evalLazy(args[0]));
  if (!(isErr(v) && v.code === ERR.NA)) return v;
  const out = ctx.evalLazy(args[1]);
  ctx.step({
    text: `${ctx.srcOf(args[0])} 返回 #N/A，改用 ${ctx.srcOf(args[1])}`,
    value: out,
    visual: branchVisual([{ expr: ctx.srcOf(args[0]), value: '#N/A', pass: false }], '备用值'),
  });
  return out;
});

def('SWITCH', { min: 3, max: 254, lazy: true }, (args, ctx) => {
  const target = ctx.scalar(ctx.evalLazy(args[0]));
  if (isErr(target)) return target;
  const pairs = [];
  let i = 1;
  for (; i + 1 < args.length; i += 2) {
    const candidate = ctx.scalar(ctx.evalLazy(args[i]));
    const c = compare(target, candidate);
    const hit = !isErr(c) && c === 0;
    pairs.push({ expr: ctx.srcOf(args[i]), value: ctx.describe(candidate), pass: hit });
    if (hit) {
      const out = ctx.evalLazy(args[i + 1]);
      ctx.step({ text: `匹配到 ${ctx.srcOf(args[i])}，返回 ${ctx.srcOf(args[i + 1])}`, value: out, visual: branchVisual(pairs, '匹配分支') });
      return out;
    }
  }
  const fallback = args[i] ?? null;
  if (fallback === null) return err(ERR.NA, 'SWITCH 没有匹配项');
  const out = ctx.evalLazy(fallback);
  ctx.step({ text: `没有匹配项，使用默认值 ${ctx.srcOf(fallback)}`, value: out, visual: branchVisual(pairs, '默认值') });
  return out;
});

/**
 * LET(name1, value1, [name2, value2, ...], calculation)
 * 名称只在本次 LET 内有效，退出时恢复外层同名绑定。
 */
def('LET', { min: 3, max: 255, lazy: true }, (args, ctx) => {
  const saved = new Map();
  const names = [];
  let i = 0;
  for (; i + 1 < args.length; i += 2) {
    const nameNode = args[i];
    if (!nameNode || nameNode.t !== 'name') return err(ERR.VALUE, 'LET 的名称必须是标识符');
    const key = nameNode.name;
    saved.set(key, ctx.locals.has(key) ? ctx.locals.get(key) : undefined);
    const value = ctx.evalLazy(args[i + 1]);
    ctx.locals.set(key, value);
    names.push(`${key} = ${isErr(value) ? value.code : ctx.describe(value)}`);
  }
  if (args.length % 2 === 0) {
    for (const [k, v] of saved) {
      if (v === undefined) ctx.locals.delete(k);
      else ctx.locals.set(k, v);
    }
    return err(ERR.VALUE, 'LET 的参数个数必须是奇数');
  }
  ctx.step({ text: `先赋值：${names.join('，')}`, visual: { type: 'note', label: 'LET 赋值', to: names.join('；') } });
  const out = ctx.evalLazy(args[args.length - 1]);
  for (const [k, v] of saved) {
    if (v === undefined) ctx.locals.delete(k);
    else ctx.locals.set(k, v);
  }
  return out;
});
