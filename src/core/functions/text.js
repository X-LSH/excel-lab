/**
 * 文本函数。带 chars 视觉负载的步骤会在播放器里画成「字符标尺」，
 * 让人一眼看出函数从原文里取走了哪几个字符。
 */

import { def } from './registry.js';
import {
  Arr, ERR, err, isArr, isBlank, isErr, isMissing, isRef, parseNumericText, roundTo, toText,
} from '../values.js';
import { argBool, argInt, argNum, argTruncInt, firstErr, wildcardToRegExp } from './helpers.js';
import { formatValue } from '../format.js';

const MAX_TEXT = 32767;

const chars = (text, marks, result) => ({ type: 'chars', text, marks, result });

const textArg = (ctx, v, name = '文本') => {
  const t = ctx.text(v);
  return t;
};

const guardLen = (s) => (s.length > MAX_TEXT ? err(ERR.VALUE, '结果超过 32767 个字符') : s);

def('LEFT', { min: 1, max: 2 }, (args, ctx) => {
  const s = textArg(ctx, args[0]);
  if (isErr(s)) return s;
  const n = argTruncInt(ctx, args[1], 1);
  if (isErr(n)) return n;
  if (n < 0) return err(ERR.VALUE, '字符数不能为负');
  const out = s.slice(0, n);
  ctx.step({
    text: `从左边取 ${n} 个字符：${s.length ? `"${s}"` : '（空）'} → "${out}"`,
    refs: [args[0]].filter(isRef),
    value: out,
    visual: chars(s, s.length ? [{ from: 0, to: Math.min(n, s.length), role: 'take' }] : [], out),
  });
  return out;
});

def('RIGHT', { min: 1, max: 2 }, (args, ctx) => {
  const s = textArg(ctx, args[0]);
  if (isErr(s)) return s;
  const n = argTruncInt(ctx, args[1], 1);
  if (isErr(n)) return n;
  if (n < 0) return err(ERR.VALUE, '字符数不能为负');
  const from = Math.max(s.length - n, 0);
  const out = s.slice(from);
  ctx.step({
    text: `从右边取 ${n} 个字符："${s}" → "${out}"`,
    refs: [args[0]].filter(isRef),
    value: out,
    visual: chars(s, s.length ? [{ from, to: s.length, role: 'take' }] : [], out),
  });
  return out;
});

def('MID', { min: 3, max: 3 }, (args, ctx) => {
  const s = textArg(ctx, args[0]);
  if (isErr(s)) return s;
  const start = argTruncInt(ctx, args[1]);
  if (isErr(start)) return start;
  const len = argTruncInt(ctx, args[2]);
  if (isErr(len)) return len;
  if (start < 1) return err(ERR.VALUE, '起始位置必须从 1 开始');
  if (len < 0) return err(ERR.VALUE, '字符数不能为负');
  const from = start - 1;
  const to = Math.min(from + len, s.length);
  const out = s.slice(from, to);
  ctx.step({
    text: `从第 ${start} 个字符开始取 ${len} 个："${s}" → "${out}"`,
    refs: [args[0]].filter(isRef),
    value: out,
    visual: chars(s, from < s.length ? [{ from, to, role: 'take' }] : [], out),
  });
  return out;
});

def('LEN', { min: 1, max: 1 }, (args, ctx) => {
  const s = textArg(ctx, args[0]);
  if (isErr(s)) return s;
  ctx.step({
    text: `"${s}" 一共 ${s.length} 个字符`,
    refs: [args[0]].filter(isRef),
    value: s.length,
    visual: chars(s, [], String(s.length)),
  });
  return s.length;
});

def('TRIM', { min: 1, max: 1 }, (args, ctx) => {
  const s = textArg(ctx, args[0]);
  if (isErr(s)) return s;
  const out = s.replace(/^ +| +$/g, '').replace(/ {2,}/g, ' ');
  const marks = [];
  let i = 0;
  while (i < s.length) {
    if (s[i] === ' ' && (i === 0 || i === s.length - 1 || s[i - 1] === ' ' || s[i + 1] === ' ')) {
      const from = i;
      while (i < s.length && s[i] === ' ') i += 1;
      marks.push({ from, to: i, role: 'remove' });
    } else i += 1;
  }
  ctx.step({
    text: `去掉首尾空格、把连续空格压成一个："${s}" → "${out}"`,
    refs: [args[0]].filter(isRef),
    value: out,
    visual: chars(s, marks, out),
  });
  return out;
});

def('CLEAN', { min: 1, max: 1 }, (args, ctx) => {
  const s = textArg(ctx, args[0]);
  if (isErr(s)) return s;
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\u0000-\u001F]/g, '');
});

const findImpl = (caseSensitive, allowWildcard) => (args, ctx) => {
  const needle = textArg(ctx, args[0]);
  if (isErr(needle)) return needle;
  const hay = textArg(ctx, args[1]);
  if (isErr(hay)) return hay;
  const start = argTruncInt(ctx, args[2], 1);
  if (isErr(start)) return start;
  if (start < 1 || start > hay.length + 1) return err(ERR.VALUE, '起始位置超出范围');
  if (needle === '') return start;
  const scope = hay.slice(start - 1);
  let idx = -1;
  if (allowWildcard && /[*?]/.test(needle)) {
    const re = wildcardToRegExp(needle);
    for (let i = 0; i < scope.length; i += 1) {
      for (let len = 1; i + len <= scope.length; len += 1) {
        if (re.test(scope.slice(i, i + len))) {
          idx = i;
          break;
        }
      }
      if (idx !== -1) break;
    }
  } else {
    idx = caseSensitive ? scope.indexOf(needle) : scope.toLowerCase().indexOf(needle.toLowerCase());
  }
  if (idx === -1) {
    ctx.step({
      text: `在 "${hay}" 里找不到 "${needle}"`,
      refs: [args[1]].filter(isRef),
      value: err(ERR.VALUE),
      visual: chars(hay, [], '#VALUE!'),
    });
    return err(ERR.VALUE, `"${needle}" 找不到`);
  }
  const pos = start + idx;
  ctx.step({
    text: `在第 ${pos} 个字符处找到 "${needle}"`,
    refs: [args[1]].filter(isRef),
    value: pos,
    visual: chars(hay, [{ from: pos - 1, to: pos - 1 + needle.length, role: 'found' }], String(pos)),
  });
  return pos;
};

def('FIND', { min: 2, max: 3 }, findImpl(true, false));
def('SEARCH', { min: 2, max: 3 }, findImpl(false, true));

def('SUBSTITUTE', { min: 3, max: 4 }, (args, ctx) => {
  const s = textArg(ctx, args[0]);
  if (isErr(s)) return s;
  const oldText = textArg(ctx, args[1]);
  if (isErr(oldText)) return oldText;
  const newText = textArg(ctx, args[2]);
  if (isErr(newText)) return newText;
  const instance = isMissing(args[3]) ? null : argTruncInt(ctx, args[3]);
  if (isErr(instance)) return instance;
  if (oldText === '') return s;

  const hits = [];
  let i = s.indexOf(oldText);
  while (i !== -1) {
    hits.push(i);
    i = s.indexOf(oldText, i + oldText.length);
  }
  if (instance !== null) {
    if (instance < 1 || instance > hits.length) return err(ERR.VALUE, `第 ${instance} 处 "${oldText}" 不存在`);
    const at = hits[instance - 1];
    const out = s.slice(0, at) + newText + s.slice(at + oldText.length);
    ctx.step({
      text: `把第 ${instance} 处 "${oldText}" 换成 "${newText}"`,
      refs: [args[0]].filter(isRef),
      value: out,
      visual: chars(s, [{ from: at, to: at + oldText.length, role: 'remove' }], out),
    });
    return out;
  }
  if (!hits.length) return s;
  const out = s.split(oldText).join(newText);
  ctx.step({
    text: `把 ${hits.length} 处 "${oldText}" 全部换成 "${newText}"`,
    refs: [args[0]].filter(isRef),
    value: out,
    visual: chars(s, hits.map((h) => ({ from: h, to: h + oldText.length, role: 'remove' })), out),
  });
  return out;
});

def('REPLACE', { min: 4, max: 4 }, (args, ctx) => {
  const s = textArg(ctx, args[0]);
  if (isErr(s)) return s;
  const start = argTruncInt(ctx, args[1]);
  if (isErr(start)) return start;
  const len = argTruncInt(ctx, args[2]);
  if (isErr(len)) return len;
  const newText = textArg(ctx, args[3]);
  if (isErr(newText)) return newText;
  if (start < 1 || len < 0) return err(ERR.VALUE, '位置或长度无效');
  const from = Math.min(start - 1, s.length);
  const to = Math.min(from + len, s.length);
  const out = s.slice(0, from) + newText + s.slice(to);
  ctx.step({
    text: `从第 ${start} 个字符起删掉 ${len} 个，换成 "${newText}"`,
    refs: [args[0]].filter(isRef),
    value: out,
    visual: chars(s, from < s.length ? [{ from, to, role: 'remove' }] : [], out),
  });
  return out;
});

def('UPPER', { min: 1, max: 1 }, (args, ctx) => {
  const s = textArg(ctx, args[0]);
  return isErr(s) ? s : s.toUpperCase();
});

def('LOWER', { min: 1, max: 1 }, (args, ctx) => {
  const s = textArg(ctx, args[0]);
  return isErr(s) ? s : s.toLowerCase();
});

def('PROPER', { min: 1, max: 1 }, (args, ctx) => {
  const s = textArg(ctx, args[0]);
  if (isErr(s)) return s;
  const out = s.replace(/(^|[^A-Za-z])([A-Za-z])/g, (_, pre, ch) => pre + ch.toUpperCase())
    .replace(/([A-Za-z])([A-Za-z]*)/g, (m) => m[0] + m.slice(1).toLowerCase());
  return out;
});

def('TEXT', { min: 2, max: 2 }, (args, ctx) => {
  let v = ctx.scalar(args[0]);
  if (isErr(v)) return v;
  // Excel 会先把「看起来是数字的文本」转成数字再套格式：TEXT("19900307","0000-00-00") → 1990-03-07
  if (typeof v === 'string') {
    const n = parseNumericText(v);
    if (n !== null) v = n;
  }
  const code = textArg(ctx, args[1]);
  if (isErr(code)) return code;
  const out = formatValue(v, code);
  ctx.step({
    text: `按格式 "${code}" 显示：${isBlank(v) ? '（空）' : toText(v)} → ${out}`,
    refs: [args[0]].filter(isRef),
    value: out,
    visual: { type: 'note', label: `格式 ${code}`, from: isBlank(v) ? '' : String(toText(v)), to: out },
  });
  return out;
});

def('VALUE', { min: 1, max: 1 }, (args, ctx) => {
  const s = textArg(ctx, args[0]);
  if (isErr(s)) return s;
  const n = parseNumericText(s);
  return n === null ? err(ERR.VALUE, `"${s}" 无法转成数字`) : n;
});

def('NUMBERVALUE', { min: 1, max: 3 }, (args, ctx) => {
  const s = textArg(ctx, args[0]);
  if (isErr(s)) return s;
  const dec = isMissing(args[1]) ? '.' : textArg(ctx, args[1]);
  if (isErr(dec)) return dec;
  const grp = isMissing(args[2]) ? ',' : textArg(ctx, args[2]);
  if (isErr(grp)) return grp;
  if (dec === grp) return err(ERR.VALUE, '小数分隔符与千分位分隔符不能相同');
  let t = s.trim();
  let pct = 1;
  if (/%$/.test(t)) {
    pct = 0.01;
    t = t.slice(0, -1);
  }
  if (grp) t = t.split(grp).join('');
  if (dec !== '.') t = t.split(dec).join('.');
  if (t === '') return 0;
  const n = Number(t);
  return Number.isFinite(n) ? n * pct : err(ERR.VALUE, `"${s}" 无法转成数字`);
});

def('REPT', { min: 2, max: 2 }, (args, ctx) => {
  const s = textArg(ctx, args[0]);
  if (isErr(s)) return s;
  const n = argTruncInt(ctx, args[1]);
  if (isErr(n)) return n;
  if (n < 0) return err(ERR.VALUE, '重复次数不能为负');
  return guardLen(s.repeat(n));
});

def('EXACT', { min: 2, max: 2 }, (args, ctx) => {
  const a = textArg(ctx, args[0]);
  if (isErr(a)) return a;
  const b = textArg(ctx, args[1]);
  if (isErr(b)) return b;
  return a === b;
});

def('CHAR', { min: 1, max: 1 }, (args, ctx) => {
  const n = argTruncInt(ctx, args[0]);
  if (isErr(n)) return n;
  if (n < 1 || n > 255) return err(ERR.VALUE, 'CHAR 的参数必须在 1~255 之间');
  return String.fromCharCode(n);
});

def('CODE', { min: 1, max: 1 }, (args, ctx) => {
  const s = textArg(ctx, args[0]);
  if (isErr(s)) return s;
  if (s === '') return err(ERR.VALUE, '空文本没有编码');
  return s.charCodeAt(0);
});

def('UNICHAR', { min: 1, max: 1 }, (args, ctx) => {
  const n = argTruncInt(ctx, args[0]);
  if (isErr(n)) return n;
  if (n < 1 || n > 0x10ffff) return err(ERR.VALUE, 'UNICHAR 的参数超出范围');
  return String.fromCodePoint(n);
});

def('UNICODE', { min: 1, max: 1 }, (args, ctx) => {
  const s = textArg(ctx, args[0]);
  if (isErr(s)) return s;
  if (s === '') return err(ERR.VALUE, '空文本没有编码');
  return s.codePointAt(0);
});

def('FIXED', { min: 1, max: 3 }, (args, ctx) => {
  const n = ctx.num(args[0]);
  if (isErr(n)) return n;
  const d = argTruncInt(ctx, args[1], 2);
  if (isErr(d)) return d;
  const noCommas = argBool(ctx, args[2], false);
  if (isErr(noCommas)) return noCommas;
  const value = d < 0 ? roundTo(n, d) : n;
  const code = `${noCommas ? '0' : '#,##0'}${d > 0 ? `.${'0'.repeat(d)}` : ''}`;
  return formatValue(value, code);
});

function joinValues(ctx, args, { delimiter = '', ignoreEmpty = false } = {}) {
  const parts = [];
  for (const a of args) {
    if (isMissing(a)) continue;
    if (isRef(a) || isArr(a)) {
      for (const cell of ctx.each(a)) {
        if (isErr(cell.v)) return cell.v;
        const t = toText(cell.v);
        if (isErr(t)) return t;
        parts.push(t);
      }
    } else {
      if (isErr(a)) return a;
      const t = toText(a);
      if (isErr(t)) return t;
      parts.push(t);
    }
  }
  const kept = ignoreEmpty ? parts.filter((p) => p !== '') : parts;
  return guardLen(kept.join(delimiter));
}

def('CONCAT', { min: 1, max: 255 }, (args, ctx) => {
  const out = joinValues(ctx, args);
  if (isErr(out)) return out;
  ctx.step({
    text: `把所有内容首尾相连：${out === '' ? '（空）' : `"${out}"`}`,
    refs: args.filter(isRef),
    value: out,
    visual: { type: 'note', label: '连接结果', to: out },
  });
  return out;
});

def('CONCATENATE', { min: 1, max: 255 }, (args, ctx) => {
  for (const a of args) {
    // Excel 的 CONCATENATE 只接受单个值：多格区域 / 数组会返回 #VALUE!，要连区域请用 CONCAT
    if (ctx.isMulti(a)) return err(ERR.VALUE, 'CONCATENATE 不接受区域，请改用 CONCAT');
  }
  return joinValues(ctx, args);
});

def('TEXTJOIN', { min: 3, max: 255 }, (args, ctx) => {
  const delim = textArg(ctx, args[0]);
  if (isErr(delim)) return delim;
  const ignoreEmpty = ctx.bool(args[1]);
  if (isErr(ignoreEmpty)) return ignoreEmpty;
  const out = joinValues(ctx, args.slice(2), { delimiter: delim, ignoreEmpty });
  if (isErr(out)) return out;
  ctx.step({
    text: `用 "${delim}" 连接${ignoreEmpty ? '（跳过空值）' : ''}：${out === '' ? '（空）' : `"${out}"`}`,
    refs: args.slice(2).filter(isRef),
    value: out,
    visual: { type: 'note', label: '连接结果', to: out },
  });
  return out;
});

def('TEXTSPLIT', { min: 2, max: 6 }, (args, ctx) => {
  const s = textArg(ctx, args[0]);
  if (isErr(s)) return s;
  const colDelim = textArg(ctx, args[1]);
  if (isErr(colDelim)) return colDelim;
  const rowDelim = isMissing(args[2]) ? null : textArg(ctx, args[2]);
  if (isErr(rowDelim)) return rowDelim;
  const ignoreEmpty = argBool(ctx, args[3], false);
  if (isErr(ignoreEmpty)) return ignoreEmpty;
  const matchMode = argTruncInt(ctx, args[4], 0);
  if (isErr(matchMode)) return matchMode;
  const pad = isMissing(args[5]) ? err(ERR.NA) : ctx.scalar(args[5]);

  const splitBy = (text, delim) => {
    if (delim === '' || delim === null) return [text];
    if (matchMode === 1) {
      const escaped = delim.replace(/[.*+?^${}()|[\]\\]/g, (ch) => `\\${ch}`);
      return text.split(new RegExp(escaped, 'i'));
    }
    return text.split(delim);
  };
  const rowParts = rowDelim ? splitBy(s, rowDelim) : [s];
  let rows = rowParts.map((r) => (colDelim ? splitBy(r, colDelim) : [r]));
  if (ignoreEmpty) rows = rows.map((r) => r.filter((x) => x !== '')).filter((r) => r.length);
  const width = Math.max(...rows.map((r) => r.length), 0);
  const out = rows.map((r) => {
    const padded = [...r];
    while (padded.length < width) padded.push(pad);
    return padded;
  });
  ctx.step({
    text: `按${colDelim ? `列分隔符 "${colDelim}"` : ''}${rowDelim ? `、行分隔符 "${rowDelim}"` : ''}拆成 ${out.length} 行 × ${width} 列`,
    refs: [args[0]].filter(isRef),
    value: new Arr(out),
    visual: chars(s, [], `${out.length}×${width}`),
  });
  return new Arr(out);
});

function beforeAfter(which) {
  return (args, ctx) => {
    const s = textArg(ctx, args[0]);
    if (isErr(s)) return s;
    const delim = textArg(ctx, args[1]);
    if (isErr(delim)) return delim;
    const instance = argTruncInt(ctx, args[2], 1);
    if (isErr(instance)) return instance;
    const matchMode = argTruncInt(ctx, args[3], 0);
    if (isErr(matchMode)) return matchMode;
    const ifNotFound = isMissing(args[5]) ? null : ctx.scalar(args[5]);

    const hay = matchMode === 1 ? s.toLowerCase() : s;
    const needle = matchMode === 1 ? delim.toLowerCase() : delim;
    if (needle === '') return which === 'before' ? '' : s;
    const hits = [];
    let i = hay.indexOf(needle);
    while (i !== -1) {
      hits.push(i);
      i = hay.indexOf(needle, i + needle.length);
    }
    if (!hits.length) {
      if (ifNotFound !== null) return ifNotFound;
      return err(ERR.NA, `"${delim}" 找不到`);
    }
    let at;
    if (instance > 0) {
      if (instance > hits.length) return ifNotFound !== null ? ifNotFound : err(ERR.NA, `第 ${instance} 处不存在`);
      at = hits[instance - 1];
    } else {
      const idx = hits.length + instance;
      if (idx < 0) return ifNotFound !== null ? ifNotFound : err(ERR.NA, `倒数第 ${-instance} 处不存在`);
      at = hits[idx];
    }
    const out = which === 'before' ? s.slice(0, at) : s.slice(at + delim.length);
    const marks = [{ from: at, to: at + delim.length, role: 'found' }];
    ctx.step({
      text: `取分隔符 "${delim}" ${instance > 0 ? `第 ${instance} 处` : `倒数第 ${-instance} 处`}${which === 'before' ? '之前' : '之后'}的文本`,
      refs: [args[0]].filter(isRef),
      value: out,
      visual: chars(s, marks, out),
    });
    return out;
  };
}

def('TEXTBEFORE', { min: 2, max: 6 }, beforeAfter('before'));
def('TEXTAFTER', { min: 2, max: 6 }, beforeAfter('after'));

export { firstErr, argNum };
