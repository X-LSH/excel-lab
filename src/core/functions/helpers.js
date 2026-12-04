/**
 * 函数实现的共享助手：参数取用、条件匹配、通配符、统计收集。
 */

import {
  ERR, err, isArr, isBlank, isErr, isMissing, isRef, parseDateText, parseNumericText, toNumber,
} from '../values.js';

/** 参数里第一个错误值；没有则返回 null。 */
export function firstErr(...vals) {
  for (const v of vals) {
    if (isErr(v)) return v;
    if (Array.isArray(v)) {
      for (const inner of v) if (isErr(inner)) return inner;
    }
  }
  return null;
}

/** 取数值参数：省略时返回 fallback。 */
export function argNum(ctx, v, fallback = 0) {
  if (isMissing(v)) return fallback;
  return ctx.num(v);
}

export function argText(ctx, v, fallback = '') {
  if (isMissing(v)) return fallback;
  return ctx.text(v);
}

export function argBool(ctx, v, fallback = false) {
  if (isMissing(v)) return fallback;
  return ctx.bool(v);
}

/** 取整数参数（用于 col_index / match_type 等），非整数报 #VALUE!。 */
export function argInt(ctx, v, fallback = 0) {
  const n = argNum(ctx, v, fallback);
  if (isErr(n)) return n;
  if (!Number.isInteger(n)) return err(ERR.VALUE, '需要整数参数');
  return n;
}

/**
 * 取整数参数，小数直接截断。
 * Excel 对「位置 / 个数 / 位数」这类参数是截断而不是报错：
 * LEFT("abc",2.6) → "ab"、ROUND(3.14159,1.5) → 3.1、FACT(5.5) → 120。
 */
export function argTruncInt(ctx, v, fallback = 0) {
  const n = argNum(ctx, v, fallback);
  return isErr(n) ? n : Math.trunc(n);
}

/**
 * 收集数值。
 * 区域里只统计数字（文本、逻辑值、空单元格都被忽略），直接参数则按 Excel 规则强制转换。
 */
export function collectNumbers(ctx, args) {
  const out = [];
  for (const a of args) {
    if (isMissing(a)) continue;
    if (isRef(a) || isArr(a)) {
      for (const cell of ctx.each(a)) {
        if (isErr(cell.v)) return cell.v;
        if (typeof cell.v === 'number') out.push(cell.v);
      }
    } else {
      if (isErr(a)) return a;
      const n = toNumber(a);
      if (isErr(n)) return n;
      out.push(n);
    }
  }
  return out;
}

/** 区域里所有单元格（扁平）。 */
export function flatten(ctx, v) {
  return ctx.each(v).map((cell) => cell.v);
}

/** 通配符 → 正则。* 任意多个字符，? 单个字符，~ 转义。 */
export function wildcardToRegExp(pattern) {
  let out = '';
  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i];
    if (ch === '~') {
      const next = pattern[i + 1];
      if (next !== undefined) {
        out += next.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        i += 1;
      }
      continue;
    }
    if (ch === '*') out += '[\\s\\S]*';
    else if (ch === '?') out += '[\\s\\S]';
    else out += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${out}$`, 'i');
}

export const hasWildcard = (s) => /(^|[^~])[*?]/.test(s);

const OP_RE = /^(<=|>=|<>|=|<|>)(.*)$/s;

/**
 * 解析 COUNTIF / SUMIF 一类的条件。
 * 返回 { op, value, wildcard, isBlank }，test(v) 判断单元格是否满足。
 */
export function parseCriteria(crit) {
  if (isErr(crit)) {
    return { op: '=', value: crit, wildcard: false, isBlank: false, test: (v) => isErr(v) && v.code === crit.code };
  }
  if (typeof crit === 'number' || typeof crit === 'boolean') {
    return { op: '=', value: crit, wildcard: false, isBlank: false, test: (v) => looseEquals(v, crit) };
  }
  if (isBlank(crit)) {
    return { op: '=', value: 0, wildcard: false, isBlank: false, test: (v) => looseEquals(v, 0) };
  }

  const text = String(crit);
  const m = OP_RE.exec(text);
  const op = m ? m[1] : '=';
  const rest = m ? m[2] : text;

  if (rest === '') {
    // "" 匹配空单元格与空文本；"<>" 匹配非空
    if (op === '=') return { op, value: '', wildcard: false, isBlank: true, test: (v) => isBlank(v) || v === '' };
    if (op === '<>') return { op, value: '', wildcard: false, isBlank: true, test: (v) => !(isBlank(v) || v === '') };
  }

  const num = parseNumericText(rest);
  if (num !== null) {
    return { op, value: num, wildcard: false, isBlank: false, test: (v) => testOp(op, v, num) };
  }
  const upper = rest.trim().toUpperCase();
  if (upper === 'TRUE' || upper === 'FALSE') {
    const b = upper === 'TRUE';
    return { op, value: b, wildcard: false, isBlank: false, test: (v) => testOp(op, v, b) };
  }
  if (hasWildcard(rest) && (op === '=' || op === '<>')) {
    const re = wildcardToRegExp(rest);
    return {
      op,
      value: rest,
      wildcard: true,
      isBlank: false,
      test: (v) => {
        if (isErr(v)) return false;
        const hit = re.test(isBlank(v) ? '' : String(v));
        return op === '=' ? hit : !hit;
      },
    };
  }
  return { op, value: rest, wildcard: false, isBlank: false, test: (v) => testOp(op, v, rest) };
}

function looseEquals(v, target) {
  if (isErr(v)) return false;
  if (isBlank(v)) return target === 0 || target === '' || target === false;
  if (typeof target === 'number') return typeof v === 'number' && v === target;
  if (typeof target === 'boolean') return typeof v === 'boolean' && v === target;
  return String(v).toLowerCase() === String(target).toLowerCase();
}

function testOp(op, v, target) {
  if (isErr(v)) return false;
  let value = v;
  if (isBlank(value)) value = typeof target === 'number' ? 0 : typeof target === 'string' ? '' : false;
  let c;
  if (typeof target === 'number') {
    if (typeof value !== 'number') return op === '<>';
    c = value === target ? 0 : value < target ? -1 : 1;
  } else if (typeof target === 'boolean') {
    if (typeof value !== 'boolean') return op === '<>';
    c = value === target ? 0 : value ? 1 : -1;
  } else {
    if (typeof value !== 'string') return op === '<>';
    const a = value.toLowerCase();
    const b = target.toLowerCase();
    c = a === b ? 0 : a < b ? -1 : 1;
  }
  switch (op) {
    case '=': return c === 0;
    case '<>': return c !== 0;
    case '<': return c < 0;
    case '<=': return c <= 0;
    case '>': return c > 0;
    default: return c >= 0;
  }
}

/** 文本形式的查找值是否含通配符（VLOOKUP / MATCH / XLOOKUP 精确匹配时生效）。 */
export function matchesLookupValue(cellValue, lookup) {
  if (isErr(cellValue)) return false;
  if (typeof lookup === 'string' && hasWildcard(lookup)) {
    if (isBlank(cellValue)) return false;
    return wildcardToRegExp(lookup).test(String(cellValue));
  }
  if (isBlank(cellValue) && isBlank(lookup)) return true;
  if (isBlank(cellValue)) return lookup === '' || lookup === 0;
  if (typeof lookup === 'number') return typeof cellValue === 'number' && cellValue === lookup;
  if (typeof lookup === 'boolean') return typeof cellValue === 'boolean' && cellValue === lookup;
  if (typeof lookup === 'string') {
    if (typeof cellValue === 'string') return cellValue.toLowerCase() === lookup.toLowerCase();
    return false;
  }
  return false;
}

/** 用于排序/比较的键：数字 < 文本 < 逻辑值，文本按小写比较。 */
export function sortKey(v) {
  if (isBlank(v)) return { rank: 0, key: 0 };
  if (typeof v === 'number') return { rank: 1, key: v };
  if (typeof v === 'string') return { rank: 2, key: v.toLowerCase() };
  if (typeof v === 'boolean') return { rank: 3, key: v ? 1 : 0 };
  return { rank: 4, key: 0 };
}

export function compareSort(a, b, descending = false) {
  // Excel 排序时空单元格永远排在最后，升序降序都一样
  const blankA = isBlank(a);
  const blankB = isBlank(b);
  if (blankA && blankB) return 0;
  if (blankA) return 1;
  if (blankB) return -1;
  const ka = sortKey(a);
  const kb = sortKey(b);
  let c = ka.rank === kb.rank ? 0 : ka.rank < kb.rank ? -1 : 1;
  if (c === 0) c = ka.key < kb.key ? -1 : ka.key > kb.key ? 1 : 0;
  return descending ? -c : c;
}

export function dateTextToSerial(text) {
  return parseDateText(text);
}
