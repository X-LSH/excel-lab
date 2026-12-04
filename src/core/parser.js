/**
 * 公式语法分析（递归下降）。
 *
 * 优先级从低到高：比较 < & < + - < * / < ^ < 一元正负 < % < 括号/函数/引用
 *
 * 注意 Excel 的两个反直觉之处：
 *   1. 一元负号优先级高于 ^，所以 =-2^2 的结果是 4 而不是 -4
 *   2. ^ 是左结合，=2^3^2 的结果是 64 而不是 512
 *
 * 每个节点都带 start / end，用于在公式栏里高亮「当前正在求值的子表达式」。
 */

import { tokenize } from './tokenizer.js';

export class ParseError extends Error {
  constructor(message, pos) {
    super(message);
    this.name = 'ParseError';
    this.pos = pos;
  }
}

const COMPARISONS = ['=', '<>', '<', '<=', '>', '>='];

export function parseFormula(src) {
  const tokens = tokenize(src);
  let p = 0;

  const peek = () => tokens[p];
  const next = () => tokens[p++];
  const isOp = (v) => peek().type === 'op' && peek().value === v;

  function expectOp(v) {
    if (!isOp(v)) throw new ParseError(`此处应为 "${v}"`, peek().start);
    return next();
  }

  function parseExpr() {
    return parseComparison();
  }

  function parseComparison() {
    let left = parseConcat();
    while (peek().type === 'op' && COMPARISONS.includes(peek().value)) {
      const op = next().value;
      const right = parseConcat();
      left = { t: 'bin', op, l: left, r: right, start: left.start, end: right.end };
    }
    return left;
  }

  function parseConcat() {
    let left = parseAdditive();
    while (isOp('&')) {
      next();
      const right = parseAdditive();
      left = { t: 'bin', op: '&', l: left, r: right, start: left.start, end: right.end };
    }
    return left;
  }

  function parseAdditive() {
    let left = parseMultiplicative();
    while (isOp('+') || isOp('-')) {
      const op = next().value;
      const right = parseMultiplicative();
      left = { t: 'bin', op, l: left, r: right, start: left.start, end: right.end };
    }
    return left;
  }

  function parseMultiplicative() {
    let left = parsePower();
    while (isOp('*') || isOp('/')) {
      const op = next().value;
      const right = parsePower();
      left = { t: 'bin', op, l: left, r: right, start: left.start, end: right.end };
    }
    return left;
  }

  function parsePower() {
    let left = parseUnary();
    while (isOp('^')) {
      next();
      const right = parseUnary();
      left = { t: 'bin', op: '^', l: left, r: right, start: left.start, end: right.end };
    }
    return left;
  }

  function parseUnary() {
    if (isOp('-') || isOp('+')) {
      const tk = next();
      const arg = parseUnary();
      return { t: 'un', op: tk.value, arg, start: tk.start, end: arg.end };
    }
    return parsePostfix();
  }

  function parsePostfix() {
    let node = parsePrimary();
    while (isOp('%')) {
      const tk = next();
      node = { t: 'pct', arg: node, start: node.start, end: tk.end };
    }
    return node;
  }

  function parsePrimary() {
    const tk = next();
    switch (tk.type) {
      case 'num':
        return { t: 'num', v: tk.value, start: tk.start, end: tk.end };
      case 'str':
        return { t: 'str', v: tk.value, start: tk.start, end: tk.end };
      case 'err':
        return { t: 'err', v: tk.value, start: tk.start, end: tk.end };
      case 'ref':
        return { t: 'ref', sheet: tk.sheet, kind: tk.kind, r1: tk.r1, c1: tk.c1, r2: tk.r2, c2: tk.c2, colA: tk.colA, colB: tk.colB, rowA: tk.rowA, rowB: tk.rowB, start: tk.start, end: tk.end };
      case 'ident': {
        const upper = tk.value.toUpperCase();
        if ((upper === 'TRUE' || upper === 'FALSE') && !isOp('(')) {
          return { t: 'bool', v: upper === 'TRUE', start: tk.start, end: tk.end };
        }
        if (isOp('(')) {
          next();
          const args = [];
          if (!isOp(')')) {
            for (;;) {
              if (isOp(',') || isOp(')')) args.push(null);
              else args.push(parseExpr());
              if (isOp(',')) {
                next();
                continue;
              }
              break;
            }
          }
          const close = expectOp(')');
          return { t: 'call', name: upper, args, start: tk.start, end: close.end };
        }
        return { t: 'name', name: upper, start: tk.start, end: tk.end };
      }
      case 'op': {
        if (tk.value === '(') {
          const inner = parseExpr();
          const close = expectOp(')');
          return { t: 'paren', arg: inner, start: tk.start, end: close.end };
        }
        if (tk.value === '{') {
          const rows = [];
          let row = [];
          for (;;) {
            if (isOp('}')) {
              next();
              break;
            }
            if (isOp(';')) {
              next();
              rows.push(row);
              row = [];
              continue;
            }
            if (isOp(',')) {
              next();
              continue;
            }
            row.push(parseExpr());
          }
          rows.push(row);
          return { t: 'arr', rows, start: tk.start, end: tokens[p - 1].end };
        }
        throw new ParseError(`意外的符号 "${tk.value}"`, tk.start);
      }
      default:
        throw new ParseError('公式不完整', tk.start);
    }
  }

  // 前导等号
  if (isOp('=')) next();
  if (peek().type === 'eof') throw new ParseError('公式为空', 0);

  const ast = parseExpr();
  if (peek().type !== 'eof') {
    throw new ParseError(`多余的内容 "${peek().value}"`, peek().start);
  }
  return ast;
}

/** 收集节点子树里的所有引用节点（用于高亮「这一步用到了哪些单元格」）。 */
export function collectRefs(node, out = []) {
  if (!node) return out;
  if (node.t === 'ref') out.push(node);
  else if (node.t === 'bin') {
    collectRefs(node.l, out);
    collectRefs(node.r, out);
  } else if (node.t === 'un' || node.t === 'pct' || node.t === 'paren') collectRefs(node.arg, out);
  else if (node.t === 'call') node.args.forEach((a) => collectRefs(a, out));
  else if (node.t === 'arr') node.rows.forEach((row) => row.forEach((c) => collectRefs(c, out)));
  return out;
}

/** 公式里出现的所有函数名（去重）。 */
export function collectFunctions(node, out = new Set()) {
  if (!node) return out;
  if (node.t === 'call') {
    out.add(node.name);
    node.args.forEach((a) => collectFunctions(a, out));
  } else if (node.t === 'bin') {
    collectFunctions(node.l, out);
    collectFunctions(node.r, out);
  } else if (node.t === 'un' || node.t === 'pct' || node.t === 'paren') collectFunctions(node.arg, out);
  else if (node.t === 'arr') node.rows.forEach((row) => row.forEach((c) => collectFunctions(c, out)));
  return out;
}
