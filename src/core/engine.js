/**
 * 工作簿 / 工作表模型 + 公式求值器（带求值轨迹）。
 *
 * 轨迹（trace）是动画的唯一数据来源：每求值一个子表达式就追加一步，
 * 步骤里记录了「正在算哪段公式、引用了哪些单元格、得到什么中间值」。
 * 播放器只是把轨迹按顺序演出来，所以动画永远等于真实计算过程。
 */

import {
  Arr, Err, MISSING, Ref, ERR, compare, describe, displayValue, err, isArr, isBlank, isErr,
  isMissing, isRef, letterToCol, toBool, toNumber, toText,
} from './values.js';
import { ParseError, collectRefs, parseFormula } from './parser.js';
import { TokenizeError } from './tokenizer.js';
import { FUNCTIONS } from './functions/index.js';

export { TokenizeError };

export class Sheet {
  constructor(name, cells = {}) {
    this.name = name;
    /** key = "r,c" */
    this.raw = new Map();
    this.fmt = new Map();
    for (const [a1, v] of Object.entries(cells)) {
      this.set(a1, v);
    }
  }

  static key(r, c) {
    return `${r},${c}`;
  }

  static parseA1(a1) {
    const m = /^\$?([A-Za-z]{1,3})\$?(\d{1,7})$/.exec(a1);
    if (!m) throw new Error(`非法单元格地址 ${a1}`);
    return { r: Number(m[2]) - 1, c: letterToCol(m[1]) };
  }

  set(a1, v, fmt) {
    const { r, c } = Sheet.parseA1(a1);
    this.raw.set(Sheet.key(r, c), v);
    if (fmt) this.fmt.set(Sheet.key(r, c), fmt);
    return this;
  }

  getRaw(r, c) {
    return this.raw.get(Sheet.key(r, c));
  }

  getFmt(r, c) {
    return this.fmt.get(Sheet.key(r, c));
  }

  get maxRow() {
    let m = 0;
    for (const k of this.raw.keys()) m = Math.max(m, Number(k.split(',')[0]));
    return m + 1;
  }

  get maxCol() {
    let m = 0;
    for (const k of this.raw.keys()) m = Math.max(m, Number(k.split(',')[1]));
    return m + 1;
  }

  /** 二维数组形式写入，从 A1 开始。 */
  static fromGrid(name, grid, fmts = {}) {
    const sheet = new Sheet(name);
    grid.forEach((row, r) => row.forEach((v, c) => {
      if (v === null || v === undefined || v === '') return;
      sheet.raw.set(Sheet.key(r, c), v);
    }));
    for (const [a1, f] of Object.entries(fmts)) {
      const { r, c } = Sheet.parseA1(a1);
      sheet.fmt.set(Sheet.key(r, c), f);
    }
    return sheet;
  }
}

export class Workbook {
  constructor(sheets = []) {
    this.sheets = new Map();
    for (const s of sheets) this.add(s);
    this.names = new Map();
  }

  add(sheet) {
    this.sheets.set(sheet.name.toUpperCase(), sheet);
    return this;
  }

  get(name) {
    return this.sheets.get(String(name).toUpperCase()) ?? null;
  }

  defineName(name, ref) {
    this.names.set(name.toUpperCase(), ref);
    return this;
  }
}

export class Engine {
  constructor(workbook) {
    this.wb = workbook;
    this.cache = new Map();
    this.visiting = new Set();
  }

  /** 取单元格的值（公式会被递归求值）。 */
  cellValue(sheetName, r, c) {
    const sheet = this.wb.get(sheetName);
    if (!sheet) return err(ERR.REF, `没有名为 ${sheetName} 的工作表`);
    const key = `${sheet.name}!${r},${c}`;
    if (this.cache.has(key)) return this.cache.get(key);
    if (this.visiting.has(key)) return err(ERR.CYCLE, '循环引用');
    const raw = sheet.getRaw(r, c);
    let value;
    if (raw === undefined || raw === null) {
      value = null;
    } else if (typeof raw === 'string' && raw.startsWith('=')) {
      this.visiting.add(key);
      try {
        value = this.evaluate(raw, sheet.name, { trace: false }).value;
      } finally {
        this.visiting.delete(key);
      }
    } else {
      value = raw;
    }
    this.cache.set(key, value);
    return value;
  }

  /** 把引用节点解析成 Ref（整列/整行按表实际尺寸收敛）。 */
  resolveRef(node, sheetName) {
    const name = node.sheet ?? sheetName;
    if (node.kind === 'cells') {
      return new Ref(node.r1, node.c1, node.r2, node.c2, name);
    }
    const sheet = this.wb.get(name);
    if (!sheet) return err(ERR.REF, `没有名为 ${name} 的工作表`);
    if (node.kind === 'cols') {
      return new Ref(0, Math.min(node.colA, node.colB), Math.max(sheet.maxRow - 1, 0), Math.max(node.colA, node.colB), name);
    }
    return new Ref(Math.min(node.rowA, node.rowB), 0, Math.max(node.rowA, node.rowB), Math.max(sheet.maxCol - 1, 0), name);
  }

  /** 区域 → 二维值数组。 */
  refValues(ref) {
    const out = [];
    for (let r = ref.r1; r <= ref.r2; r += 1) {
      const row = [];
      for (let c = ref.c1; c <= ref.c2; c += 1) row.push(this.cellValue(ref.sheet, r, c));
      out.push(row);
    }
    return out;
  }

  /**
   * 求值一条公式。
   * @returns {{ value: any, steps: any[], ast: any, error: null | { message: string, pos: number } }}
   */
  evaluate(src, sheetName, { trace = true, cell = null } = {}) {
    let ast;
    try {
      ast = parseFormula(src);
    } catch (e) {
      if (e instanceof ParseError || e instanceof TokenizeError) {
        return { value: err(ERR.VALUE, e.message), steps: [], ast: null, error: { message: e.message, pos: e.pos } };
      }
      throw e;
    }
    const steps = [];
    const ctx = new EvalContext(this, sheetName, steps, trace, src, cell);
    const raw = ctx.evalNode(ast);
    const value = ctx.finalize(raw, ast);
    if (trace) {
      steps.push({
        kind: 'result',
        depth: 0,
        expr: src,
        start: 0,
        end: src.length,
        value,
        display: describe(value),
        refs: [],
        text: `最终结果：${describe(value)}`,
      });
    }
    return { value, steps, ast, error: null };
  }
}

class EvalContext {
  constructor(engine, sheetName, steps, trace, sourceText, self = null) {
    this.engine = engine;
    this.sheetName = sheetName;
    this.steps = steps;
    this.trace = trace;
    this.sourceText = sourceText;
    /** 公式所在的单元格（ROW() / COLUMN() 无参时用）。 */
    this.self = self;
    this.nodeStack = [];
    /** LET 等函数定义的局部名称。 */
    this.locals = new Map();
  }

  describe(v) {
    return describe(v);
  }

  get currentNode() {
    return this.nodeStack[this.nodeStack.length - 1] ?? null;
  }

  /** 供函数实现主动追加「机制步骤」（例如 VLOOKUP 逐行扫描）。 */
  step(partial) {
    if (!this.trace) return;
    const node = this.currentNode;
    const step = {
      kind: 'mech',
      depth: this.nodeStack.length,
      expr: node ? this.srcOf(node) : '',
      start: node?.start ?? 0,
      end: node?.end ?? 0,
      refs: [],
      ...partial,
    };
    step.value = partial.value ?? null;
    step.display = partial.value === undefined ? '' : describe(partial.value);
    this.steps.push(step);
  }

  srcOf(node) {
    return this.sourceText ? this.sourceText.slice(node.start, node.end) : '';
  }

  evalNode(node) {
    if (node === null || node === undefined) return MISSING;
    this.nodeStack.push(node);
    let value;
    try {
      value = this.compute(node);
    } finally {
      this.nodeStack.pop();
    }
    if (this.trace) this.emit(node, value);
    return value;
  }

  compute(node) {
    switch (node.t) {
      case 'num':
      case 'str':
      case 'bool':
        return node.v;
      case 'err':
        return err(node.v);
      case 'paren':
        return this.evalNode(node.arg);
      case 'ref':
        return this.engine.resolveRef(node, this.sheetName);
      case 'name': {
        if (this.locals.has(node.name)) return this.locals.get(node.name);
        const def = this.engine.wb.names.get(node.name);
        if (!def) return err(ERR.NAME, `未定义的名称 ${node.name}`);
        return def;
      }
      case 'arr':
        return new Arr(node.rows.map((row) => row.map((c) => this.scalar(this.evalNode(c)))));
      case 'un': {
        const raw = this.evalNode(node.arg);
        if (this.isMulti(raw)) {
          return new Arr(this.matrix(raw).map((row) => row.map((cell) => {
            const n = toNumber(cell);
            return isErr(n) ? n : node.op === '-' ? -n : n;
          })));
        }
        const n = toNumber(this.scalar(raw));
        if (isErr(n)) return n;
        return node.op === '-' ? -n : n;
      }
      case 'pct': {
        const raw = this.evalNode(node.arg);
        if (this.isMulti(raw)) {
          return new Arr(this.matrix(raw).map((row) => row.map((cell) => {
            const n = toNumber(cell);
            return isErr(n) ? n : n / 100;
          })));
        }
        const n = toNumber(this.scalar(raw));
        return isErr(n) ? n : n / 100;
      }
      case 'bin':
        return this.binary(node);
      case 'call':
        return this.call(node);
      default:
        return err(ERR.VALUE, `未知节点 ${node.t}`);
    }
  }

  binary(node) {
    const l = this.evalNode(node.l);
    const r = this.evalNode(node.r);
    // 只有「多格」引用/数组才走广播；单格引用按标量处理
    const multi = (v) => (isRef(v) && !v.isSingle) || (isArr(v) && (v.rowCount > 1 || v.colCount > 1));
    if (!multi(l) && !multi(r)) return this.applyBinary(node.op, this.scalar(l), this.scalar(r));

    const lm = this.matrix(l);
    const rm = this.matrix(r);
    const rows = Math.max(lm.length, rm.length);
    const cols = Math.max(lm[0].length, rm[0].length);
    const out = [];
    for (let i = 0; i < rows; i += 1) {
      const row = [];
      for (let j = 0; j < cols; j += 1) {
        const a = lm[Math.min(i, lm.length - 1)][Math.min(j, lm[0].length - 1)];
        const b = rm[Math.min(i, rm.length - 1)][Math.min(j, rm[0].length - 1)];
        row.push(this.applyBinary(node.op, a, b));
      }
      out.push(row);
    }
    return new Arr(out);
  }

  applyBinary(op, a, b) {
    if (isErr(a)) return a;
    if (isErr(b)) return b;
    if (op === '&') {
      const ta = toText(a);
      if (isErr(ta)) return ta;
      const tb = toText(b);
      if (isErr(tb)) return tb;
      return ta + tb;
    }
    if (COMPARISON_OPS.has(op)) {
      const c = compare(a, b);
      if (isErr(c)) return c;
      switch (op) {
        case '=': return c === 0;
        case '<>': return c !== 0;
        case '<': return c < 0;
        case '<=': return c <= 0;
        case '>': return c > 0;
        default: return c >= 0;
      }
    }
    const x = toNumber(a);
    if (isErr(x)) return x;
    const y = toNumber(b);
    if (isErr(y)) return y;
    let out;
    switch (op) {
      case '+': out = x + y; break;
      case '-': out = x - y; break;
      case '*': out = x * y; break;
      case '/':
        if (y === 0) return err(ERR.DIV0, '除数为 0');
        out = x / y;
        break;
      case '^': out = x ** y; break;
      default: return err(ERR.VALUE, `未知运算符 ${op}`);
    }
    return Number.isFinite(out) ? out : err(ERR.NUM, '数值溢出或无效');
  }

  call(node) {
    const fn = FUNCTIONS.get(node.name);
    if (!fn) return err(ERR.NAME, `未知函数 ${node.name}`);
    const args = node.args;
    if (args.length < fn.min || args.length > fn.max) {
      return err(ERR.VALUE, `${node.name} 需要 ${fn.min}${fn.max === fn.min ? '' : `~${fn.max}`} 个参数，实际 ${args.length} 个`);
    }
    if (fn.lazy) return fn.impl(args, this, node);
    const values = args.map((a) => this.evalNode(a));
    if (fn.lift) {
      const eligible = (i) => !fn.liftArgs || fn.liftArgs.includes(i);
      const multiIdx = [];
      values.forEach((v, i) => {
        if (eligible(i) && this.isMulti(v)) multiIdx.push(i);
      });
      if (multiIdx.length) return this.liftCall(fn, values, multiIdx, node);
    }
    return fn.impl(values, this, node);
  }

  /** 数组提升：把可提升的参数按元素展开，逐个调用函数（SUMPRODUCT(1/COUNTIF(...)) 这类写法的基石）。 */
  liftCall(fn, values, multiIdx, node) {
    const mats = multiIdx.map((i) => this.matrix(values[i]));
    const rows = Math.max(...mats.map((m) => m.length));
    const cols = Math.max(...mats.map((m) => m[0].length));
    const out = [];
    for (let r = 0; r < rows; r += 1) {
      const row = [];
      for (let c = 0; c < cols; c += 1) {
        const cellArgs = values.slice();
        multiIdx.forEach((idx, k) => {
          const m = mats[k];
          cellArgs[idx] = m[Math.min(r, m.length - 1)][Math.min(c, m[0].length - 1)];
        });
        row.push(fn.impl(cellArgs, this, node));
      }
      out.push(row);
    }
    this.step({
      text: `参数里有数组，按 ${rows}×${cols} 逐项调用 ${fn.name}`,
      value: new Arr(out),
      visual: { type: 'note', label: '数组逐项计算', to: `${rows}×${cols}` },
    });
    return new Arr(out);
  }

  /** 惰性求值（供 IF / IFERROR / LET 等需要按分支求值的函数使用）。 */
  evalLazy(node) {
    return node === null || node === undefined ? MISSING : this.evalNode(node);
  }

  /** 引用/数组 → 二维值数组；标量 → 1x1。 */
  matrix(v) {
    if (isRef(v)) return this.engine.refValues(v);
    if (isArr(v)) return v.rows;
    return [[v]];
  }

  /** 是否是多格引用 / 多元素数组。 */
  isMulti(v) {
    return (isRef(v) && !v.isSingle) || (isArr(v) && (v.rowCount > 1 || v.colCount > 1));
  }

  /** 解引用：单格引用与 1x1 数组取其值，其余原样返回（不报错）。 */
  deref(v) {
    if (isRef(v)) return v.isSingle ? this.engine.cellValue(v.sheet, v.r1, v.c1) : v;
    if (isArr(v) && v.rowCount === 1 && v.colCount === 1) return v.rows[0][0];
    return v;
  }

  /** 引用/数组 → 标量（单格引用取其值，多格取左上角）。 */
  scalar(v) {
    if (isRef(v)) {
      if (!v.isSingle) return err(ERR.VALUE, '此处需要单个值，不能用区域');
      return this.engine.cellValue(v.sheet, v.r1, v.c1);
    }
    if (isArr(v)) return v.rows[0]?.[0] ?? null;
    return v;
  }

  /** 遍历区域/数组的每个单元格，产出 { v, r, c }（标量视为 r=0,c=0）。 */
  each(v) {
    if (isRef(v)) {
      const out = [];
      for (let r = v.r1; r <= v.r2; r += 1) {
        for (let c = v.c1; c <= v.c2; c += 1) {
          out.push({ v: this.engine.cellValue(v.sheet, r, c), r, c, ref: v });
        }
      }
      return out;
    }
    if (isArr(v)) {
      const out = [];
      v.rows.forEach((row, r) => row.forEach((cell, c) => out.push({ v: cell, r, c, ref: null })));
      return out;
    }
    return [{ v, r: 0, c: 0, ref: null }];
  }

  /** 数值化（严格），错误原样返回。 */
  num(v) {
    return toNumber(this.scalar(v));
  }

  text(v) {
    return toText(this.scalar(v));
  }

  bool(v) {
    return toBool(this.scalar(v));
  }

  /** 引用 → Ref；不是引用返回 null。 */
  asRef(v) {
    return isRef(v) ? v : null;
  }

  finalize(v, ast) {
    if (isRef(v)) {
      if (v.isSingle) return this.engine.cellValue(v.sheet, v.r1, v.c1);
      return new Arr(this.engine.refValues(v));
    }
    if (isArr(v) && v.rowCount === 1 && v.colCount === 1) return v.rows[0][0];
    return v;
  }

  emit(node, value) {
    const refs = collectRefs(node).map((n) => this.engine.resolveRef(n, this.sheetName)).filter(isRef);
    this.steps.push({
      kind: node.t,
      depth: this.nodeStack.length,
      expr: this.srcOf(node),
      start: node.start,
      end: node.end,
      value,
      display: describe(value),
      refs,
      text: this.describeStep(node, value),
    });
  }

  describeStep(node, value) {
    const d = describe(value);
    switch (node.t) {
      case 'num': return `常量 ${d}`;
      case 'str': return `文本 ${d}`;
      case 'bool': return `逻辑值 ${d}`;
      case 'err': return `错误值 ${d}`;
      case 'ref': return `取区域 ${describe(value)} 的值`;
      case 'paren': return `括号内得到 ${d}`;
      case 'un': return `${node.op === '-' ? '取相反数' : '取正'}，得到 ${d}`;
      case 'pct': return `百分号 = 除以 100，得到 ${d}`;
      case 'bin': return `${OP_NAMES[node.op] ?? node.op}，得到 ${d}`;
      case 'arr': return `数组常量 ${d}`;
      case 'call': return `${node.name} 返回 ${d}`;
      default: return d;
    }
  }
}

const COMPARISON_OPS = new Set(['=', '<>', '<', '<=', '>', '>=']);
const OP_NAMES = {
  '+': '相加', '-': '相减', '*': '相乘', '/': '相除', '^': '乘方',
  '&': '文本连接', '=': '判断相等', '<>': '判断不等', '<': '判断小于',
  '<=': '判断不大于', '>': '判断大于', '>=': '判断不小于',
};

export { displayValue, isBlank, isErr, isMissing };
