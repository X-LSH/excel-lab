/**
 * Excel 值模型与类型转换。
 *
 * 值用原生类型表示，外加三个包装类：
 *   number / string / boolean  —— 原生
 *   null                       —— 空单元格（blank）
 *   Err                        —— 错误值，如 #N/A
 *   Ref                        —— 单元格区域引用（未求值）
 *   Arr                        —— 数组（动态数组 / 数组常量）
 *
 * 这里的所有转换都遵循 Excel 语义，而不是 JS 语义。
 */

export const ERR = {
  NA: '#N/A',
  VALUE: '#VALUE!',
  DIV0: '#DIV/0!',
  REF: '#REF!',
  NAME: '#NAME?',
  NUM: '#NUM!',
  NULL: '#NULL!',
  SPILL: '#SPILL!',
  CYCLE: '#CYCLE!',
  CALC: '#CALC!',
};

export class Err {
  constructor(code, detail = '') {
    this.code = code;
    this.detail = detail;
  }

  toString() {
    return this.code;
  }
}

export const err = (code, detail = '') => new Err(code, detail);
export const isErr = (v) => v instanceof Err;

export class Ref {
  constructor(r1, c1, r2, c2, sheet = null) {
    this.r1 = Math.min(r1, r2);
    this.c1 = Math.min(c1, c2);
    this.r2 = Math.max(r1, r2);
    this.c2 = Math.max(c1, c2);
    this.sheet = sheet;
  }

  get rows() {
    return this.r2 - this.r1 + 1;
  }

  get cols() {
    return this.c2 - this.c1 + 1;
  }

  get size() {
    return this.rows * this.cols;
  }

  get isSingle() {
    return this.r1 === this.r2 && this.c1 === this.c2;
  }

  get a1() {
    return this.isSingle
      ? `${colToLetter(this.c1)}${this.r1 + 1}`
      : `${colToLetter(this.c1)}${this.r1 + 1}:${colToLetter(this.c2)}${this.r2 + 1}`;
  }

  withSheet(sheet) {
    return new Ref(this.r1, this.c1, this.r2, this.c2, sheet);
  }

  contains(r, c) {
    return r >= this.r1 && r <= this.r2 && c >= this.c1 && c <= this.c2;
  }
}

export class Arr {
  constructor(rows) {
    this.rows = rows;
  }

  get rowCount() {
    return this.rows.length;
  }

  get colCount() {
    return this.rows[0] ? this.rows[0].length : 0;
  }

  at(r, c) {
    return this.rows[r]?.[c] ?? null;
  }
}

export const isRef = (v) => v instanceof Ref;
export const isArr = (v) => v instanceof Arr;
export const isBlank = (v) => v === null || v === undefined;
export const isNum = (v) => typeof v === 'number';
export const isStr = (v) => typeof v === 'string';
export const isBool = (v) => typeof v === 'boolean';

/** 参数被省略时传入的哨兵（例如 VLOOKUP(a,b,c,) 的第 4 个参数）。 */
export const MISSING = Symbol('missing');
/** 未传入的可选参数是 undefined，也算省略。 */
export const isMissing = (v) => v === MISSING || v === undefined;

export function colToLetter(col) {
  let n = col + 1;
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function letterToCol(letters) {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

/** Excel 的 General 显示：最多 12 位有效数字，去掉尾随 0。 */
export function generalFormat(n) {
  if (!Number.isFinite(n)) return n > 0 ? '#NUM!' : n < 0 ? '#NUM!' : '#NUM!';
  if (Number.isInteger(n) && Math.abs(n) < 1e21) return String(n);
  const s = String(Number(n.toPrecision(12)));
  return s;
}

/** 把文本解析成数字；不是数字返回 null。支持千分位、货币前缀、百分号、日期文本。 */
export function parseNumericText(text) {
  let t = String(text).trim();
  if (t === '') return null;
  t = t.replace(/^[¥$€£]\s*/, '');
  let scale = 1;
  if (/%$/.test(t)) {
    scale = 0.01;
    t = t.slice(0, -1).trim();
  }
  let plain = t;
  if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) plain = t.replace(/,/g, '');
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(plain)) {
    const n = Number(plain);
    return Number.isFinite(n) ? n * scale : null;
  }
  const serial = parseDateText(t);
  return serial === null ? null : serial * scale;
}

/** 解析日期/时间文本为序列值；无法解析返回 null。 */
export function parseDateText(text) {
  const t = String(text).trim();
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/.exec(t);
  if (iso) {
    return partsToSerial(+iso[1], +iso[2], +iso[3], timeFraction(+iso[4] || 0, +iso[5] || 0, +iso[6] || 0));
  }
  const cn = /^(\d{4})年(\d{1,2})月(\d{1,2})日?(?:\s*(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/.exec(t);
  if (cn) {
    return partsToSerial(+cn[1], +cn[2], +cn[3], timeFraction(+cn[4] || 0, +cn[5] || 0, +cn[6] || 0));
  }
  const time = /^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/.exec(t);
  if (time) return timeFraction(+time[1], +time[2], +time[3] || 0);
  return null;
}

const MS_DAY = 86400000;
const EPOCH = Date.UTC(1899, 11, 30);

function utcOf(y, m, d) {
  // setUTCFullYear(year, month, day) 会正确处理月份/日期溢出（DATE(2024,13,1) → 2025-01-01）
  const dt = new Date(Date.UTC(2000, 0, 1));
  dt.setUTCFullYear(y, m - 1, d);
  return dt.getTime();
}

export function timeFraction(h, m, s) {
  return (h * 3600 + m * 60 + s) / 86400;
}

/** 年月日 → Excel 序列值。月、日允许溢出（DATE(2024,13,1) = 2025-01-01）。 */
export function partsToSerial(y, m, d, frac = 0) {
  let year = y;
  if (year >= 0 && year < 100) year += year < 30 ? 2000 : 1900;
  // Excel 承认不存在的 1900-02-29（序列 60），JS 的 Date 会把它进位到 3 月 1 日
  if (year === 1900 && m === 2 && d === 29) return 60 + frac;
  const days = Math.round((utcOf(year, m, d) - EPOCH) / MS_DAY);
  // 1900 闰年缺陷：1900-03-01 之前序列值少 1（序列 60 是不存在的 1900-02-29）
  const serial = days <= 60 ? days - 1 : days;
  return serial + frac;
}

/** 序列值 → { y, m, d, h, mi, s, frac }。序列 60 返回不存在的 1900-02-29。 */
export function serialToParts(serial) {
  const day = Math.floor(serial);
  const frac = serial - day;
  if (day === 60) return { y: 1900, m: 2, d: 29, h: 0, mi: 0, s: 0, frac };
  const ms = day < 60 ? EPOCH + (day + 1) * MS_DAY : EPOCH + day * MS_DAY;
  const dt = new Date(ms);
  const total = Math.round(frac * 86400);
  return {
    y: dt.getUTCFullYear(),
    m: dt.getUTCMonth() + 1,
    d: dt.getUTCDate(),
    h: Math.floor(total / 3600) % 24,
    mi: Math.floor(total / 60) % 60,
    s: total % 60,
    frac,
  };
}

/** 序列值 → JS Date（UTC）。仅用于展示与星期计算。 */
export function serialToDate(serial) {
  const p = serialToParts(serial);
  return new Date(Date.UTC(p.y, p.m - 1, p.d));
}

export function dateToSerial(date) {
  return partsToSerial(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(),
    timeFraction(date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds()));
}

/** 严格数值转换：失败返回 Err。 */
export function toNumber(v) {
  if (isErr(v)) return v;
  if (typeof v === 'number') return v;
  if (isBlank(v) || isMissing(v)) return 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') {
    if (v.trim() === '') return err(ERR.VALUE, '空文本不能当数字');
    const n = parseNumericText(v);
    return n === null ? err(ERR.VALUE, `"${v}" 不是数字`) : n;
  }
  return err(ERR.VALUE);
}

/** 宽松数值转换：失败返回 null（用于统计类函数跳过非数字）。 */
export function tryNumber(v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return null;
  if (isBlank(v)) return null;
  if (typeof v === 'string') return parseNumericText(v);
  return null;
}

export function toText(v) {
  if (isErr(v)) return v;
  if (typeof v === 'string') return v;
  if (isBlank(v) || isMissing(v)) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') return generalFormat(v);
  return String(v);
}

export function toBool(v) {
  if (isErr(v)) return v;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (isBlank(v) || isMissing(v)) return false;
  if (typeof v === 'string') {
    const t = v.trim().toUpperCase();
    if (t === 'TRUE') return true;
    if (t === 'FALSE') return false;
    return err(ERR.VALUE, `"${v}" 不是逻辑值`);
  }
  return err(ERR.VALUE);
}

const rankOf = (v) => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2);
const blankAs = (other) => (typeof other === 'number' ? 0 : typeof other === 'string' ? '' : false);

/** Excel 比较规则：数字 < 文本 < 逻辑值；文本不区分大小写；空单元格按对方类型补 0 / "" / FALSE。 */
export function compare(a, b) {
  if (isErr(a)) return a;
  if (isErr(b)) return b;
  if (isRef(a) || isArr(a) || isRef(b) || isArr(b)) return err(ERR.VALUE, '比较运算不能直接用区域');
  let x = a;
  let y = b;
  if (isBlank(x) && isBlank(y)) return 0;
  if (isBlank(x)) x = blankAs(y);
  if (isBlank(y)) y = blankAs(x);
  const rx = rankOf(x);
  const ry = rankOf(y);
  if (rx !== ry) return rx < ry ? -1 : 1;
  if (rx === 0) return x === y ? 0 : x < y ? -1 : 1;
  if (rx === 1) {
    const s = x.toLowerCase();
    const t = y.toLowerCase();
    return s === t ? 0 : s < t ? -1 : 1;
  }
  return x === y ? 0 : x ? 1 : -1;
}

/**
 * 四舍五入（远离零方向）。
 *
 * 不能用 `Math.round(n * 10**d) / 10**d`：二进制误差会让 1.005 → 100.49999999999999 → 1.00，
 * 而 Excel 给出 1.01。这里先取 15 位有效数字的十进制表示（Excel 的精度上限），
 * 再在十进制位串上做舍入。
 */
export function roundTo(n, digits) {
  if (!Number.isFinite(n)) return n;
  if (n === 0) return 0;
  const sign = n < 0 ? -1 : 1;
  const [mant, expStr] = Math.abs(n).toExponential(14).split('e');
  const exp = Number(expStr);
  const ds = mant.replace('.', '');
  const pointPos = exp + 1;
  const keep = pointPos + digits;

  let kept;
  let roundUp = false;
  if (keep <= 0) {
    kept = '';
    roundUp = Number(ds[0]) >= 5;
  } else if (keep >= ds.length) {
    kept = ds + '0'.repeat(keep - ds.length);
  } else {
    kept = ds.slice(0, keep);
    roundUp = Number(ds[keep]) >= 5;
  }

  let intVal = kept === '' ? 0 : Number(kept);
  if (roundUp) intVal += 1;
  return sign * (intVal / 10 ** digits);
}

/** 单元格显示文本（不含格式）。 */
export function displayValue(v) {
  if (isErr(v)) return v.code;
  if (isBlank(v)) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') return generalFormat(v);
  return String(v);
}

/** 轨迹步骤里的中间值描述。 */
export function describe(v) {
  if (isErr(v)) return v.code;
  if (isMissing(v)) return '（省略）';
  if (isRef(v)) return v.a1;
  if (isArr(v)) {
    const body = v.rows.map((row) => row.map((x) => displayValue(x)).join(', ')).join('; ');
    return `{${body}}`;
  }
  if (typeof v === 'string') return `"${v}"`;
  if (isBlank(v)) return '（空）';
  return displayValue(v);
}
