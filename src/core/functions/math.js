/**
 * 数学与三角函数。
 */

import { def } from './registry.js';
import { ERR, err, isArr, isErr, isMissing, isRef, roundTo } from '../values.js';
import { argInt, argNum, argTruncInt, collectNumbers, firstErr } from './helpers.js';
import { runCriteria } from './aggregate.js';

const sum = (ns) => ns.reduce((a, b) => a + b, 0);

def('SUM', { min: 1, max: 255 }, (args, ctx) => {
  const ns = collectNumbers(ctx, args);
  if (isErr(ns)) return ns;
  const total = sum(ns);
  ctx.step({
    text: `把 ${ns.length} 个数字相加 = ${total}`,
    refs: args.filter(isRef),
    value: total,
    visual: { type: 'tally', label: '合计', value: total, items: ns.map((n) => ({ text: String(n) })) },
  });
  return total;
});

def('SUMIF', { min: 2, max: 3 }, (args, ctx) => {
  const range = args[0];
  const valueRange = isMissing(args[2]) ? range : args[2];
  return runCriteria(ctx, {
    critRanges: [range], critArgs: [args[1]], valueRange, mode: 'sum', tallyLabel: '累计求和',
  });
});

def('SUMIFS', { min: 3, max: 255 }, (args, ctx) => {
  const valueRange = args[0];
  const critRanges = [];
  const critArgs = [];
  for (let i = 1; i < args.length; i += 2) {
    critRanges.push(args[i]);
    critArgs.push(args[i + 1]);
  }
  return runCriteria(ctx, { critRanges, critArgs, valueRange, mode: 'sum', tallyLabel: '累计求和' });
});

def('PRODUCT', { min: 1, max: 255 }, (args, ctx) => {
  const ns = collectNumbers(ctx, args);
  if (isErr(ns)) return ns;
  return ns.length ? ns.reduce((a, b) => a * b, 1) : 0;
});

def('SUMPRODUCT', { min: 1, max: 255 }, (args, ctx) => {
  const e = firstErr(...args);
  if (e) return e;
  const mats = args.map((a) => ctx.matrix(a));
  const rows = mats[0].length;
  const cols = mats[0][0].length;
  if (mats.some((m) => m.length !== rows || m[0].length !== cols)) {
    return err(ERR.VALUE, 'SUMPRODUCT 的各数组大小必须一致');
  }
  let total = 0;
  const items = [];
  for (let i = 0; i < rows; i += 1) {
    for (let j = 0; j < cols; j += 1) {
      let p = 1;
      const parts = [];
      for (const m of mats) {
        const v = m[i][j];
        if (isErr(v)) return v;
        const n = typeof v === 'number' ? v : 0;
        parts.push(String(n));
        p *= n;
      }
      total += p;
      items.push({ text: parts.join(' × '), value: p, state: p !== 0 ? 'hit' : 'miss' });
    }
  }
  ctx.step({
    text: `逐格相乘再相加，共 ${items.length} 项，合计 ${total}`,
    refs: args.filter(isRef),
    value: total,
    visual: { type: 'tally', label: '合计', value: total, items },
  });
  return total;
});

def('SUMSQ', { min: 1, max: 255 }, (args, ctx) => {
  const ns = collectNumbers(ctx, args);
  if (isErr(ns)) return ns;
  return sum(ns.map((n) => n * n));
});

const roundStep = (ctx, n, d, out, how) => {
  ctx.step({
    text: `${how}到 ${d} 位小数：${n} → ${out}`,
    value: out,
    visual: { type: 'note', label: how, from: String(n), to: String(out) },
  });
};

def('ROUND', { min: 2, max: 2 }, (args, ctx) => {
  const n = ctx.num(args[0]);
  if (isErr(n)) return n;
  const d = argTruncInt(ctx, args[1]);
  if (isErr(d)) return d;
  const out = roundTo(n, d);
  roundStep(ctx, n, d, out, '四舍五入');
  return out;
});

def('ROUNDUP', { min: 2, max: 2 }, (args, ctx) => {
  const n = ctx.num(args[0]);
  if (isErr(n)) return n;
  const d = argTruncInt(ctx, args[1]);
  if (isErr(d)) return d;
  const f = 10 ** d;
  const out = (n < 0 ? -1 : 1) * Math.ceil(Math.abs(n) * f - 1e-12) / f;
  roundStep(ctx, n, d, out, '向上舍入');
  return out;
});

def('ROUNDDOWN', { min: 2, max: 2 }, (args, ctx) => {
  const n = ctx.num(args[0]);
  if (isErr(n)) return n;
  const d = argTruncInt(ctx, args[1]);
  if (isErr(d)) return d;
  const f = 10 ** d;
  const out = (n < 0 ? -1 : 1) * Math.floor(Math.abs(n) * f + 1e-12) / f;
  roundStep(ctx, n, d, out, '向下舍入');
  return out;
});

def('MROUND', { min: 2, max: 2 }, (args, ctx) => {
  const n = ctx.num(args[0]);
  if (isErr(n)) return n;
  const m = ctx.num(args[1]);
  if (isErr(m)) return m;
  if (m === 0) return 0;
  if (n !== 0 && Math.sign(n) !== Math.sign(m)) return err(ERR.NUM, '数字与倍数的符号必须相同');
  return Math.sign(n) * roundTo(Math.abs(n) / Math.abs(m), 0) * Math.abs(m);
});

def('INT', { min: 1, max: 1 }, (args, ctx) => {
  const n = ctx.num(args[0]);
  return isErr(n) ? n : Math.floor(n);
});

def('TRUNC', { min: 1, max: 2 }, (args, ctx) => {
  const n = ctx.num(args[0]);
  if (isErr(n)) return n;
  const d = argTruncInt(ctx, args[1], 0);
  if (isErr(d)) return d;
  const f = 10 ** d;
  return Math.trunc(n * f) / f;
});

def('MOD', { min: 2, max: 2 }, (args, ctx) => {
  const n = ctx.num(args[0]);
  if (isErr(n)) return n;
  const d = ctx.num(args[1]);
  if (isErr(d)) return d;
  if (d === 0) return err(ERR.DIV0, '除数为 0');
  const out = n - d * Math.floor(n / d);
  ctx.step({
    text: `${n} 除以 ${d} 的余数 = ${out}（符号跟随除数）`,
    value: out,
    visual: { type: 'note', label: '余数', from: `${n} ÷ ${d}`, to: String(out) },
  });
  return out;
});

def('QUOTIENT', { min: 2, max: 2 }, (args, ctx) => {
  const n = ctx.num(args[0]);
  if (isErr(n)) return n;
  const d = ctx.num(args[1]);
  if (isErr(d)) return d;
  if (d === 0) return err(ERR.DIV0, '除数为 0');
  return Math.trunc(n / d);
});

def('ABS', { min: 1, max: 1 }, (args, ctx) => {
  const n = ctx.num(args[0]);
  return isErr(n) ? n : Math.abs(n);
});

def('SIGN', { min: 1, max: 1 }, (args, ctx) => {
  const n = ctx.num(args[0]);
  return isErr(n) ? n : Math.sign(n);
});

def('CEILING', { min: 2, max: 2 }, (args, ctx) => {
  const n = ctx.num(args[0]);
  if (isErr(n)) return n;
  const s = ctx.num(args[1]);
  if (isErr(s)) return s;
  if (s === 0) return 0;
  if (n !== 0 && Math.sign(n) !== Math.sign(s)) return err(ERR.NUM, '数字与基数的符号必须相同');
  return Math.sign(n) * Math.abs(s) * Math.ceil(Math.abs(n) / Math.abs(s) - 1e-12);
});

def('FLOOR', { min: 2, max: 2 }, (args, ctx) => {
  const n = ctx.num(args[0]);
  if (isErr(n)) return n;
  const s = ctx.num(args[1]);
  if (isErr(s)) return s;
  if (s === 0) return err(ERR.DIV0, '基数不能为 0');
  if (n !== 0 && Math.sign(n) !== Math.sign(s)) return err(ERR.NUM, '数字与基数的符号必须相同');
  return Math.sign(n) * Math.abs(s) * Math.floor(Math.abs(n) / Math.abs(s) + 1e-12);
});

def('CEILING.MATH', { min: 1, max: 3 }, (args, ctx) => {
  const n = ctx.num(args[0]);
  if (isErr(n)) return n;
  const s = Math.abs(argNum(ctx, args[1], 1));
  if (isErr(s)) return s;
  const mode = argNum(ctx, args[2], 0);
  if (isErr(mode)) return mode;
  if (s === 0) return 0;
  if (n >= 0 || mode === 0) return s * Math.ceil(n / s - 1e-12);
  return -s * Math.ceil(Math.abs(n) / s - 1e-12);
});

def('FLOOR.MATH', { min: 1, max: 3 }, (args, ctx) => {
  const n = ctx.num(args[0]);
  if (isErr(n)) return n;
  const s = Math.abs(argNum(ctx, args[1], 1));
  if (isErr(s)) return s;
  const mode = argNum(ctx, args[2], 0);
  if (isErr(mode)) return mode;
  if (s === 0) return 0;
  if (n >= 0 || mode === 0) return s * Math.floor(n / s + 1e-12);
  return -s * Math.floor(Math.abs(n) / s + 1e-12);
});

def('EVEN', { min: 1, max: 1 }, (args, ctx) => {
  const n = ctx.num(args[0]);
  if (isErr(n)) return n;
  const sign = n < 0 ? -1 : 1;
  return sign * Math.ceil(Math.abs(n) / 2 - 1e-12) * 2;
});

def('ODD', { min: 1, max: 1 }, (args, ctx) => {
  const n = ctx.num(args[0]);
  if (isErr(n)) return n;
  const sign = n < 0 ? -1 : 1;
  const a = Math.abs(n);
  const k = Math.ceil((a + 1) / 2 - 1e-12);
  return sign * (2 * k - 1);
});

def('POWER', { min: 2, max: 2 }, (args, ctx) => {
  const b = ctx.num(args[0]);
  if (isErr(b)) return b;
  const e = ctx.num(args[1]);
  if (isErr(e)) return e;
  const out = b ** e;
  return Number.isFinite(out) ? out : err(ERR.NUM, '结果不是有效数字');
});

def('SQRT', { min: 1, max: 1 }, (args, ctx) => {
  const n = ctx.num(args[0]);
  if (isErr(n)) return n;
  if (n < 0) return err(ERR.NUM, '负数不能开平方');
  return Math.sqrt(n);
});

def('EXP', { min: 1, max: 1 }, (args, ctx) => {
  const n = ctx.num(args[0]);
  return isErr(n) ? n : Math.exp(n);
});

def('LN', { min: 1, max: 1 }, (args, ctx) => {
  const n = ctx.num(args[0]);
  if (isErr(n)) return n;
  return n <= 0 ? err(ERR.NUM, 'LN 的参数必须大于 0') : Math.log(n);
});

def('LOG', { min: 1, max: 2 }, (args, ctx) => {
  const n = ctx.num(args[0]);
  if (isErr(n)) return n;
  const base = argNum(ctx, args[1], 10);
  if (isErr(base)) return base;
  if (n <= 0 || base <= 0 || base === 1) return err(ERR.NUM, 'LOG 的参数无效');
  return Math.log(n) / Math.log(base);
});

def('LOG10', { min: 1, max: 1 }, (args, ctx) => {
  const n = ctx.num(args[0]);
  if (isErr(n)) return n;
  return n <= 0 ? err(ERR.NUM, 'LOG10 的参数必须大于 0') : Math.log10(n);
});

def('PI', { min: 0, max: 0 }, () => Math.PI);

def('RAND', { min: 0, max: 0, volatile: true }, () => Math.random());

def('RANDBETWEEN', { min: 2, max: 2, volatile: true }, (args, ctx) => {
  const lo = ctx.num(args[0]);
  if (isErr(lo)) return lo;
  const hi = ctx.num(args[1]);
  if (isErr(hi)) return hi;
  return Math.floor(Math.random() * (Math.floor(hi) - Math.ceil(lo) + 1)) + Math.ceil(lo);
});

def('GCD', { min: 1, max: 255 }, (args, ctx) => {
  const ns = collectNumbers(ctx, args);
  if (isErr(ns)) return ns;
  if (ns.some((n) => n < 0)) return err(ERR.NUM, 'GCD 不接受负数');
  const gcd2 = (a, b) => (b === 0 ? a : gcd2(b, a % b));
  return ns.reduce((a, b) => gcd2(Math.trunc(a), Math.trunc(b)), 0);
});

def('LCM', { min: 1, max: 255 }, (args, ctx) => {
  const ns = collectNumbers(ctx, args);
  if (isErr(ns)) return ns;
  if (ns.some((n) => n < 0)) return err(ERR.NUM, 'LCM 不接受负数');
  const gcd2 = (a, b) => (b === 0 ? a : gcd2(b, a % b));
  return ns.reduce((a, b) => (a === 0 || b === 0 ? 0 : Math.abs(a * b) / gcd2(Math.trunc(a), Math.trunc(b))), 1);
});

def('FACT', { min: 1, max: 1 }, (args, ctx) => {
  const n = argTruncInt(ctx, args[0]);
  if (isErr(n)) return n;
  if (n < 0 || n > 170) return err(ERR.NUM, 'FACT 的参数必须在 0~170 之间');
  let out = 1;
  for (let i = 2; i <= n; i += 1) out *= i;
  return out;
});

def('COMBIN', { min: 2, max: 2 }, (args, ctx) => {
  const n = argTruncInt(ctx, args[0]);
  if (isErr(n)) return n;
  const k = argTruncInt(ctx, args[1]);
  if (isErr(k)) return k;
  if (n < 0 || k < 0 || k > n) return err(ERR.NUM, 'COMBIN 的参数无效');
  let out = 1;
  for (let i = 1; i <= k; i += 1) out = (out * (n - k + i)) / i;
  return Math.round(out);
});

def('PERMUT', { min: 2, max: 2 }, (args, ctx) => {
  const n = argTruncInt(ctx, args[0]);
  if (isErr(n)) return n;
  const k = argTruncInt(ctx, args[1]);
  if (isErr(k)) return k;
  if (n < 0 || k < 0 || k > n) return err(ERR.NUM, 'PERMUT 的参数无效');
  let out = 1;
  for (let i = 0; i < k; i += 1) out *= n - i;
  return out;
});

export { isArr };
