/**
 * 统计函数。
 */

import { def } from './registry.js';
import { ERR, err, isArr, isErr, isMissing, isRef } from '../values.js';
import { argInt, argNum, argTruncInt, collectNumbers, firstErr } from './helpers.js';
import { runCriteria } from './aggregate.js';

const sum = (ns) => ns.reduce((a, b) => a + b, 0);
const mean = (ns) => sum(ns) / ns.length;

function barsVisual(ns, hitIndex = -1, label = '') {
  return {
    type: 'bars',
    label,
    items: ns.map((n, i) => ({ label: `#${i + 1}`, value: n, state: i === hitIndex ? 'hit' : 'idle' })),
  };
}

def('AVERAGE', { min: 1, max: 255 }, (args, ctx) => {
  const ns = collectNumbers(ctx, args);
  if (isErr(ns)) return ns;
  if (!ns.length) return err(ERR.DIV0, '没有可求平均的数字');
  const out = mean(ns);
  ctx.step({
    text: `合计 ${sum(ns)} ÷ ${ns.length} 个数字 = ${out}`,
    refs: args.filter(isRef),
    value: out,
    visual: barsVisual(ns, -1, `平均 ${out}`),
  });
  return out;
});

def('AVERAGEIF', { min: 2, max: 3 }, (args, ctx) => {
  const range = args[0];
  const valueRange = isMissing(args[2]) ? range : args[2];
  return runCriteria(ctx, { critRanges: [range], critArgs: [args[1]], valueRange, mode: 'avg', tallyLabel: '累计' });
});

def('AVERAGEIFS', { min: 3, max: 255 }, (args, ctx) => {
  const valueRange = args[0];
  const critRanges = [];
  const critArgs = [];
  for (let i = 1; i < args.length; i += 2) {
    critRanges.push(args[i]);
    critArgs.push(args[i + 1]);
  }
  return runCriteria(ctx, { critRanges, critArgs, valueRange, mode: 'avg', tallyLabel: '累计' });
});

def('COUNT', { min: 1, max: 255 }, (args, ctx) => {
  let n = 0;
  for (const a of args) {
    if (isMissing(a)) continue;
    if (isRef(a) || isArr(a)) {
      for (const cell of ctx.each(a)) if (typeof cell.v === 'number') n += 1;
    } else if (typeof a === 'number') n += 1;
    else if (typeof a === 'string' && a.trim() !== '' && !isErr(ctx.num(a))) n += 1;
    else if (typeof a === 'boolean') n += 1;
  }
  ctx.step({ text: `数一数：共有 ${n} 个数字`, refs: args.filter(isRef), value: n, visual: { type: 'note', label: '数字个数', to: String(n) } });
  return n;
});

def('COUNTA', { min: 1, max: 255 }, (args, ctx) => {
  let n = 0;
  for (const a of args) {
    if (isMissing(a)) continue;
    for (const cell of ctx.each(a)) if (cell.v !== null && cell.v !== undefined) n += 1;
  }
  ctx.step({ text: `数一数：共有 ${n} 个非空单元格`, refs: args.filter(isRef), value: n, visual: { type: 'note', label: '非空个数', to: String(n) } });
  return n;
});

def('COUNTBLANK', { min: 1, max: 255 }, (args, ctx) => {
  let n = 0;
  for (const a of args) {
    if (isMissing(a)) continue;
    for (const cell of ctx.each(a)) if (cell.v === null || cell.v === undefined || cell.v === '') n += 1;
  }
  return n;
});

def('COUNTIF', { min: 2, max: 2 }, (args, ctx) => runCriteria(ctx, {
  critRanges: [args[0]], critArgs: [args[1]], valueRange: null, mode: 'count', tallyLabel: '计数',
}));

def('COUNTIFS', { min: 2, max: 255 }, (args, ctx) => {
  const critRanges = [];
  const critArgs = [];
  for (let i = 0; i < args.length; i += 2) {
    critRanges.push(args[i]);
    critArgs.push(args[i + 1]);
  }
  return runCriteria(ctx, { critRanges, critArgs, valueRange: null, mode: 'count', tallyLabel: '计数' });
});

def('MAX', { min: 1, max: 255 }, (args, ctx) => {
  const ns = collectNumbers(ctx, args);
  if (isErr(ns)) return ns;
  if (!ns.length) return 0;
  const out = Math.max(...ns);
  ctx.step({
    text: `${ns.length} 个数字里最大的是 ${out}`,
    refs: args.filter(isRef),
    value: out,
    visual: barsVisual(ns, ns.indexOf(out), `最大 ${out}`),
  });
  return out;
});

def('MIN', { min: 1, max: 255 }, (args, ctx) => {
  const ns = collectNumbers(ctx, args);
  if (isErr(ns)) return ns;
  if (!ns.length) return 0;
  const out = Math.min(...ns);
  ctx.step({
    text: `${ns.length} 个数字里最小的是 ${out}`,
    refs: args.filter(isRef),
    value: out,
    visual: barsVisual(ns, ns.indexOf(out), `最小 ${out}`),
  });
  return out;
});

def('MAXIFS', { min: 3, max: 255 }, (args, ctx) => {
  const critRanges = [];
  const critArgs = [];
  for (let i = 1; i < args.length; i += 2) {
    critRanges.push(args[i]);
    critArgs.push(args[i + 1]);
  }
  return runCriteria(ctx, { critRanges, critArgs, valueRange: args[0], mode: 'max', tallyLabel: '当前最大' });
});

def('MINIFS', { min: 3, max: 255 }, (args, ctx) => {
  const critRanges = [];
  const critArgs = [];
  for (let i = 1; i < args.length; i += 2) {
    critRanges.push(args[i]);
    critArgs.push(args[i + 1]);
  }
  return runCriteria(ctx, { critRanges, critArgs, valueRange: args[0], mode: 'min', tallyLabel: '当前最小' });
});

function sortDesc(ns) {
  return [...ns].sort((a, b) => b - a);
}

def('LARGE', { min: 2, max: 2 }, (args, ctx) => {
  const ns = collectNumbers(ctx, [args[0]]);
  if (isErr(ns)) return ns;
  const k = argTruncInt(ctx, args[1]);
  if (isErr(k)) return k;
  if (k < 1 || k > ns.length) return err(ERR.NUM, `第 ${k} 大不存在（共 ${ns.length} 个数字）`);
  const sorted = sortDesc(ns);
  ctx.step({
    text: `从大到小排序后取第 ${k} 个：${sorted[k - 1]}`,
    refs: [args[0]].filter(isRef),
    value: sorted[k - 1],
    visual: { type: 'sort', note: `从大到小`, items: sorted.map((v, i) => ({ label: `#${i + 1}`, value: v, state: i === k - 1 ? 'hit' : 'idle' })) },
  });
  return sorted[k - 1];
});

def('SMALL', { min: 2, max: 2 }, (args, ctx) => {
  const ns = collectNumbers(ctx, [args[0]]);
  if (isErr(ns)) return ns;
  const k = argTruncInt(ctx, args[1]);
  if (isErr(k)) return k;
  if (k < 1 || k > ns.length) return err(ERR.NUM, `第 ${k} 小不存在（共 ${ns.length} 个数字）`);
  const sorted = [...ns].sort((a, b) => a - b);
  ctx.step({
    text: `从小到大排序后取第 ${k} 个：${sorted[k - 1]}`,
    refs: [args[0]].filter(isRef),
    value: sorted[k - 1],
    visual: { type: 'sort', note: '从小到大', items: sorted.map((v, i) => ({ label: `#${i + 1}`, value: v, state: i === k - 1 ? 'hit' : 'idle' })) },
  });
  return sorted[k - 1];
});

def('MEDIAN', { min: 1, max: 255 }, (args, ctx) => {
  const ns = collectNumbers(ctx, args);
  if (isErr(ns)) return ns;
  if (!ns.length) return err(ERR.NUM, '没有数字');
  const sorted = [...ns].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const out = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  ctx.step({
    text: sorted.length % 2
      ? `排序后取正中间第 ${mid + 1} 个：${out}`
      : `排序后取中间两个 ${sorted[mid - 1]} 和 ${sorted[mid]} 的平均：${out}`,
    refs: args.filter(isRef),
    value: out,
    visual: {
      type: 'sort',
      note: '从小到大',
      items: sorted.map((v, i) => ({
        label: `#${i + 1}`,
        value: v,
        state: sorted.length % 2 ? i === mid : i === mid - 1 || i === mid ? 'hit' : 'idle',
      })),
    },
  });
  return out;
});

const modeImpl = (args, ctx) => {
  const ns = collectNumbers(ctx, args);
  if (isErr(ns)) return ns;
  const freq = new Map();
  for (const n of ns) freq.set(n, (freq.get(n) ?? 0) + 1);
  let best = null;
  let bestCount = 1;
  // Map 保持插入顺序：只在出现次数严格更多时替换，于是并列众数取最先出现的那个
  for (const [n, c] of freq) {
    if (c > bestCount) {
      best = n;
      bestCount = c;
    }
  }
  if (best === null) return err(ERR.NA, '没有重复出现的数字');
  ctx.step({
    text: `出现次数最多的是 ${best}（出现 ${bestCount} 次）`,
    refs: args.filter(isRef),
    value: best,
    visual: barsVisual(ns, ns.indexOf(best), `众数 ${best} ×${bestCount}`),
  });
  return best;
};

def('MODE', { min: 1, max: 255 }, modeImpl);
def('MODE.SNGL', { min: 1, max: 255 }, modeImpl);

function rankImpl(avgTies) {
  return (args, ctx) => {
    const target = ctx.num(args[0]);
    if (isErr(target)) return target;
    const ns = collectNumbers(ctx, [args[1]]);
    if (isErr(ns)) return ns;
    const order = argNum(ctx, args[2], 0);
    if (isErr(order)) return order;
    if (!ns.includes(target)) return err(ERR.NA, `${target} 不在区域内`);
    const desc = order === 0;
    const sorted = [...ns].sort((a, b) => (desc ? b - a : a - b));
    const first = sorted.indexOf(target);
    let last = first;
    while (last + 1 < sorted.length && sorted[last + 1] === target) last += 1;
    const out = avgTies ? (first + last) / 2 + 1 : first + 1;
    ctx.step({
      text: `按${desc ? '从大到小' : '从小到大'}排名：${target} 排在第 ${out} 位`,
      refs: [args[1]].filter(isRef),
      value: out,
      visual: {
        type: 'sort',
        note: desc ? '从大到小' : '从小到大',
        items: sorted.map((v, i) => ({ label: `#${i + 1}`, value: v, state: v === target ? 'hit' : 'idle' })),
      },
    });
    return out;
  };
}

def('RANK', { min: 2, max: 3 }, rankImpl(false));
def('RANK.EQ', { min: 2, max: 3 }, rankImpl(false));
def('RANK.AVG', { min: 2, max: 3 }, rankImpl(true));

function percentile(sorted, k) {
  const n = sorted.length;
  const pos = k * (n - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (pos - lo) * (sorted[hi] - sorted[lo]);
}

const percentileInc = (args, ctx) => {
  const ns = collectNumbers(ctx, [args[0]]);
  if (isErr(ns)) return ns;
  const k = ctx.num(args[1]);
  if (isErr(k)) return k;
  if (!ns.length) return err(ERR.NUM, '没有数字');
  if (k < 0 || k > 1) return err(ERR.NUM, 'k 必须在 0~1 之间');
  const sorted = [...ns].sort((a, b) => a - b);
  return percentile(sorted, k);
};

def('PERCENTILE', { min: 2, max: 2 }, percentileInc);
def('PERCENTILE.INC', { min: 2, max: 2 }, percentileInc);

def('PERCENTILE.EXC', { min: 2, max: 2 }, (args, ctx) => {
  const ns = collectNumbers(ctx, [args[0]]);
  if (isErr(ns)) return ns;
  const k = ctx.num(args[1]);
  if (isErr(k)) return k;
  const n = ns.length;
  if (!n) return err(ERR.NUM, '没有数字');
  if (k <= 0 || k >= 1 || k < 1 / (n + 1) || k > n / (n + 1)) return err(ERR.NUM, 'k 超出允许范围');
  const sorted = [...ns].sort((a, b) => a - b);
  const pos = k * (n + 1) - 1;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (pos - lo) * (sorted[hi] - sorted[lo]);
});

const quartileInc = (args, ctx) => {
  const ns = collectNumbers(ctx, [args[0]]);
  if (isErr(ns)) return ns;
  const q = argTruncInt(ctx, args[1]);
  if (isErr(q)) return q;
  if (q < 0 || q > 4) return err(ERR.NUM, 'quart 必须在 0~4 之间');
  if (!ns.length) return err(ERR.NUM, '没有数字');
  const sorted = [...ns].sort((a, b) => a - b);
  return percentile(sorted, q / 4);
};

def('QUARTILE', { min: 2, max: 2 }, quartileInc);
def('QUARTILE.INC', { min: 2, max: 2 }, quartileInc);

const variance = (ns, sample) => {
  const m = mean(ns);
  const ss = sum(ns.map((n) => (n - m) ** 2));
  return ss / (sample ? ns.length - 1 : ns.length);
};

const stdevImpl = (sample) => (args, ctx) => {
  const ns = collectNumbers(ctx, args);
  if (isErr(ns)) return ns;
  if (sample && ns.length < 2) return err(ERR.DIV0, '样本至少需要 2 个数字');
  if (!ns.length) return err(ERR.DIV0, '没有数字');
  return Math.sqrt(variance(ns, sample));
};

const varImpl = (sample) => (args, ctx) => {
  const ns = collectNumbers(ctx, args);
  if (isErr(ns)) return ns;
  if (sample && ns.length < 2) return err(ERR.DIV0, '样本至少需要 2 个数字');
  if (!ns.length) return err(ERR.DIV0, '没有数字');
  return variance(ns, sample);
};

def('STDEV', { min: 1, max: 255 }, stdevImpl(true));
def('STDEV.S', { min: 1, max: 255 }, stdevImpl(true));
def('STDEV.P', { min: 1, max: 255 }, stdevImpl(false));
def('VAR', { min: 1, max: 255 }, varImpl(true));
def('VAR.S', { min: 1, max: 255 }, varImpl(true));
def('VAR.P', { min: 1, max: 255 }, varImpl(false));

def('CORREL', { min: 2, max: 2 }, (args, ctx) => {
  const a = ctx.each(args[0]);
  const b = ctx.each(args[1]);
  if (a.length !== b.length) return err(ERR.NA, '两个区域的大小必须一致');
  const pairs = [];
  for (let i = 0; i < a.length; i += 1) {
    if (typeof a[i].v === 'number' && typeof b[i].v === 'number') pairs.push([a[i].v, b[i].v]);
  }
  if (pairs.length < 2) return err(ERR.DIV0, '有效数据对不足');
  const ma = mean(pairs.map((p) => p[0]));
  const mb = mean(pairs.map((p) => p[1]));
  let sab = 0;
  let saa = 0;
  let sbb = 0;
  for (const [x, y] of pairs) {
    sab += (x - ma) * (y - mb);
    saa += (x - ma) ** 2;
    sbb += (y - mb) ** 2;
  }
  if (saa === 0 || sbb === 0) return err(ERR.DIV0, '数据没有波动');
  return sab / Math.sqrt(saa * sbb);
});

def('GEOMEAN', { min: 1, max: 255 }, (args, ctx) => {
  const ns = collectNumbers(ctx, args);
  if (isErr(ns)) return ns;
  if (!ns.length || ns.some((n) => n <= 0)) return err(ERR.NUM, 'GEOMEAN 要求所有数字为正');
  return Math.exp(mean(ns.map((n) => Math.log(n))));
});

def('HARMEAN', { min: 1, max: 255 }, (args, ctx) => {
  const ns = collectNumbers(ctx, args);
  if (isErr(ns)) return ns;
  if (!ns.length || ns.some((n) => n <= 0)) return err(ERR.NUM, 'HARMEAN 要求所有数字为正');
  return ns.length / sum(ns.map((n) => 1 / n));
});

def('AVEDEV', { min: 1, max: 255 }, (args, ctx) => {
  const ns = collectNumbers(ctx, args);
  if (isErr(ns)) return ns;
  if (!ns.length) return err(ERR.NUM, '没有数字');
  const m = mean(ns);
  return mean(ns.map((n) => Math.abs(n - m)));
});

/** SUBTOTAL：按功能码分派，忽略区域里嵌套的 SUBTOTAL（此处无嵌套需求，直接分派）。 */
def('SUBTOTAL', { min: 2, max: 255 }, (args, ctx) => {
  const codeRaw = ctx.num(args[0]);
  if (isErr(codeRaw)) return codeRaw;
  const code = Math.round(codeRaw) % 100;
  const rest = args.slice(1);
  const e = firstErr(...rest);
  if (e) return e;
  const ns = collectNumbers(ctx, rest);
  if (isErr(ns)) return ns;
  switch (code) {
    case 1: return ns.length ? mean(ns) : err(ERR.DIV0);
    case 2: return ns.length;
    case 3: {
      let n = 0;
      for (const a of rest) for (const cell of ctx.each(a)) if (cell.v !== null && cell.v !== undefined) n += 1;
      return n;
    }
    case 4: return ns.length ? Math.max(...ns) : 0;
    case 5: return ns.length ? Math.min(...ns) : 0;
    case 6: return ns.length ? ns.reduce((a, b) => a * b, 1) : 0;
    case 7: return stdevImpl(true)(rest, ctx);
    case 8: return stdevImpl(false)(rest, ctx);
    case 9: return sum(ns);
    case 10: return varImpl(true)(rest, ctx);
    case 11: return varImpl(false)(rest, ctx);
    default: return err(ERR.VALUE, `SUBTOTAL 不支持功能码 ${code}`);
  }
});
