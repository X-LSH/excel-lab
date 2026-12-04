/**
 * 公式词法分析。
 *
 * 需要特别小心的是「看起来像单元格引用的函数名」：LOG10(...) 里的 LOG10
 * 符合 A1 引用的形状，所以判定引用前必须先看后面是否紧跟左括号。
 */

import { letterToCol } from './values.js';

export class TokenizeError extends Error {
  constructor(message, pos) {
    super(message);
    this.name = 'TokenizeError';
    this.pos = pos;
  }
}

const ERROR_RE = /^#(N\/A|DIV\/0!|VALUE!|REF!|NAME\?|NUM!|NULL!|SPILL!|CYCLE!)/i;
const STRING_RE = /^"(?:[^"]|"")*"/;
const NUMBER_RE = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/;
const SHEET_RE = /^(?:'((?:[^']|'')+)'|([\p{L}_][\p{L}\p{N}_.]*))!/u;
const CELL_RE = /^\$?([A-Za-z]{1,3})\$?(\d{1,7})/;
const COLS_RE = /^(\$?[A-Za-z]{1,3})\s*:\s*(\$?[A-Za-z]{1,3})(?![A-Za-z0-9_.$])/;
const ROWS_RE = /^(\$?\d{1,7})\s*:\s*(\$?\d{1,7})(?![A-Za-z0-9_.$])/;
const IDENT_RE = /^[\p{L}_][\p{L}\p{N}_.]*/u;
const OPERATORS = ['<=', '>=', '<>', '=', '<', '>', '+', '-', '*', '/', '^', '&', '%', ':', ',', ';', '(', ')', '{', '}'];

const cellFrom = (m) => ({ col: letterToCol(m[1]), row: Number(m[2]) - 1 });

/** 尝试把 src[i..] 解析成引用；不是引用返回 null。 */
function tryRef(src, i) {
  let j = i;
  let sheet = null;
  const sm = SHEET_RE.exec(src.slice(i));
  if (sm) {
    sheet = sm[1] ? sm[1].replace(/''/g, "'") : sm[2];
    j += sm[0].length;
  }
  const rest = src.slice(j);

  const a = CELL_RE.exec(rest);
  if (a) {
    const afterA = rest.slice(a[0].length);
    // LOG10( 这种是函数名，不是引用
    if (!sheet && /^\s*\(/.test(afterA)) return null;
    let end = j + a[0].length;
    let b = null;
    const colon = /^\s*:\s*/.exec(afterA);
    if (colon) {
      const bMatch = CELL_RE.exec(afterA.slice(colon[0].length));
      if (bMatch) {
        b = bMatch;
        end += colon[0].length + bMatch[0].length;
      }
    }
    const tail = src[end];
    if (tail && /[A-Za-z0-9_.$]/.test(tail)) return null;
    const p1 = cellFrom(a);
    const p2 = b ? cellFrom(b) : p1;
    return {
      type: 'ref',
      sheet,
      kind: 'cells',
      r1: Math.min(p1.row, p2.row),
      c1: Math.min(p1.col, p2.col),
      r2: Math.max(p1.row, p2.row),
      c2: Math.max(p1.col, p2.col),
      start: i,
      end,
    };
  }

  const cols = COLS_RE.exec(rest);
  if (cols) {
    return {
      type: 'ref',
      sheet,
      kind: 'cols',
      colA: letterToCol(cols[1].replace('$', '')),
      colB: letterToCol(cols[2].replace('$', '')),
      start: i,
      end: j + cols[0].length,
    };
  }

  const rows = ROWS_RE.exec(rest);
  if (rows) {
    return {
      type: 'ref',
      sheet,
      kind: 'rows',
      rowA: Number(rows[1].replace('$', '')) - 1,
      rowB: Number(rows[2].replace('$', '')) - 1,
      start: i,
      end: j + rows[0].length,
    };
  }

  return null;
}

export function tokenize(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    const rest = src.slice(i);

    const em = ERROR_RE.exec(rest);
    if (em) {
      tokens.push({ type: 'err', value: em[0].toUpperCase(), start: i, end: i + em[0].length });
      i += em[0].length;
      continue;
    }

    if (ch === '"') {
      const sm = STRING_RE.exec(rest);
      if (!sm) throw new TokenizeError('文本缺少闭合的双引号', i);
      tokens.push({
        type: 'str',
        value: sm[0].slice(1, -1).replace(/""/g, '"'),
        start: i,
        end: i + sm[0].length,
      });
      i += sm[0].length;
      continue;
    }

    const ref = tryRef(src, i);
    if (ref) {
      tokens.push(ref);
      i = ref.end;
      continue;
    }

    const nm = NUMBER_RE.exec(rest);
    if (nm) {
      const tail = rest[nm[0].length];
      if (tail && /[A-Za-z0-9_.$]/.test(tail)) {
        throw new TokenizeError(`无法识别的内容 "${rest.slice(0, nm[0].length + 1)}"`, i);
      }
      tokens.push({ type: 'num', value: Number(nm[0]), start: i, end: i + nm[0].length });
      i += nm[0].length;
      continue;
    }

    const im = IDENT_RE.exec(rest);
    if (im) {
      tokens.push({ type: 'ident', value: im[0], start: i, end: i + im[0].length });
      i += im[0].length;
      continue;
    }

    const op = OPERATORS.find((o) => rest.startsWith(o));
    if (op) {
      tokens.push({ type: 'op', value: op, start: i, end: i + op.length });
      i += op.length;
      continue;
    }

    throw new TokenizeError(`无法识别的字符 "${ch}"`, i);
  }
  tokens.push({ type: 'eof', value: '', start: src.length, end: src.length });
  return tokens;
}
