/**
 * 数字格式引擎：给 TEXT() 和单元格显示共用。
 *
 * 支持的格式代码（子集，覆盖日常 95% 场景）：
 *   数字   0  #  ?  .  ,  %  E+  E-
 *   日期   yyyy yy mmmm mmm mm m dddd ddd dd d hh h ss s AM/PM
 *   文本   @
 *   分段   正数;负数;零;文本
 *   字面量 "..."  \x  _x  *x
 *   标记   [Red] 等颜色标记会被忽略
 */

import { displayValue, isBlank, isErr, roundTo, serialToParts } from './values.js';

const MONTH_NAMES = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];
const MONTH_SHORT = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];
const DAY_NAMES = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
const DAY_SHORT = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function splitSections(code) {
  const out = [];
  let cur = '';
  let inQuote = false;
  let inBracket = false;
  for (let i = 0; i < code.length; i += 1) {
    const ch = code[i];
    if (ch === '\\') {
      cur += ch + (code[i + 1] ?? '');
      i += 1;
      continue;
    }
    if (ch === '"') inQuote = !inQuote;
    if (ch === '[') inBracket = true;
    if (ch === ']') inBracket = false;
    if (ch === ';' && !inQuote && !inBracket) {
      out.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out;
}

function stripLiterals(sec) {
  let out = '';
  let inQuote = false;
  for (let i = 0; i < sec.length; i += 1) {
    const ch = sec[i];
    if (ch === '\\') {
      i += 1;
      continue;
    }
    if (ch === '"') {
      inQuote = !inQuote;
      continue;
    }
    if (inQuote) continue;
    if (ch === '[') {
      const end = sec.indexOf(']', i);
      i = end === -1 ? sec.length : end;
      continue;
    }
    if (ch === '_' || ch === '*') {
      i += 1;
      continue;
    }
    out += ch;
  }
  return out;
}

const isDateSection = (sec) => /[ymdhs]/i.test(stripLiterals(sec)) && !/[0#?]/.test(stripLiterals(sec));

/** 解析数字段：返回前缀/后缀字面量、数字占位模式、百分号个数、指数、缩放。 */
function parseNumericSection(sec) {
  const info = {
    prefix: '',
    intPat: '',
    decPat: '',
    suffix: '',
    percent: 0,
    thousand: false,
    scale: 0,
    exp: null,
    intTokens: [],
  };
  let seenDigit = false;
  let seenDot = false;
  let inExp = false;
  const pushLit = (s) => {
    if (seenDigit) info.suffix += s;
    else info.prefix += s;
    if (!seenDot && !inExp) info.intTokens.push({ k: 'l', text: s });
  };

  for (let i = 0; i < sec.length; i += 1) {
    const ch = sec[i];
    if (ch === '"') {
      const end = sec.indexOf('"', i + 1);
      pushLit(sec.slice(i + 1, end === -1 ? sec.length : end));
      i = end === -1 ? sec.length : end;
      continue;
    }
    if (ch === '\\') {
      pushLit(sec[i + 1] ?? '');
      i += 1;
      continue;
    }
    if (ch === '_') {
      pushLit(' ');
      i += 1;
      continue;
    }
    if (ch === '*') {
      i += 1;
      continue;
    }
    if (ch === '[') {
      const end = sec.indexOf(']', i);
      i = end === -1 ? sec.length : end;
      continue;
    }
    if (ch === '0' || ch === '#' || ch === '?') {
      seenDigit = true;
      if (inExp) {
        info.exp.digits += ch === '0' ? 1 : 0;
        info.exp.pattern += ch;
      } else if (seenDot) info.decPat += ch;
      else {
        info.intPat += ch;
        info.intTokens.push({ k: 'd', ch });
      }
      continue;
    }
    if (ch === '.') {
      if (!seenDot) seenDot = true;
      continue;
    }
    if (ch === ',') {
      if (seenDigit) {
        // 后面还跟着数字占位符 → 千分位；否则是「除以 1000」的缩放
        const rest = stripLiterals(sec.slice(i + 1));
        if (/^[0#?]/.test(rest)) info.thousand = true;
        else info.scale += 1;
      } else {
        pushLit(',');
      }
      continue;
    }
    if (ch === '%') {
      info.percent += 1;
      pushLit('%');
      continue;
    }
    if ((ch === 'E' || ch === 'e') && (sec[i + 1] === '+' || sec[i + 1] === '-')) {
      inExp = true;
      info.exp = { sign: sec[i + 1], digits: 0, pattern: '' };
      i += 1;
      continue;
    }
    if (ch === '@') {
      pushLit('');
      continue;
    }
    pushLit(ch);
  }
  return info;
}

function renderNumeric(n, sec, negative) {
  const info = parseNumericSection(sec);
  let value = n * 100 ** info.percent;
  if (info.scale) value /= 1000 ** info.scale;

  if (info.exp) {
    const decDigits = info.decPat.length || Math.max(info.intPat.length - 1, 0);
    const expDigits = Math.max(info.exp.digits, 1);
    const [mant, expStr] = Math.abs(value).toExponential(decDigits).split('e');
    const exp = Number(expStr);
    const expText = String(Math.abs(exp)).padStart(expDigits, '0');
    const sign = exp < 0 || (info.exp.sign === '+' && exp >= 0) ? (exp < 0 ? '-' : '+') : '';
    const body = `${mant}E${sign}${expText}`;
    return `${info.prefix}${negative && !info.prefix.includes('-') ? '-' : ''}${body}${info.suffix}`;
  }

  const decDigits = info.decPat.length;
  const rounded = roundTo(Math.abs(value), decDigits);
  const fixed = rounded.toFixed(decDigits);
  let [intPart, decPart = ''] = fixed.split('.');

  // 字面量夹在数字占位符之间（如 "0000-00-00"、"000-0000-0000"）：按位置插入
  const tokens = info.intTokens;
  const firstD = tokens.findIndex((t) => t.k === 'd');
  const lastD = tokens.map((t) => t.k === 'd').lastIndexOf(true);
  const core = firstD === -1 ? [] : tokens.slice(firstD, lastD + 1);
  const interleaved = core.some((t) => t.k === 'l');
  if (interleaved && decDigits === 0 && info.percent === 0 && !info.exp && !info.thousand && info.scale === 0) {
    const tail = tokens.slice(lastD + 1).map((t) => t.text ?? '').join('');
    const filled = new Array(core.length).fill('');
    let di = intPart.length - 1;
    for (let i = core.length - 1; i >= 0; i -= 1) {
      if (core[i].k !== 'd') continue;
      if (di >= 0) filled[i] = intPart[di--];
      else filled[i] = core[i].ch === '0' ? '0' : '';
    }
    const leftover = di >= 0 ? intPart.slice(0, di + 1) : '';
    let body = info.prefix + leftover;
    core.forEach((t, i) => {
      body += t.k === 'l' ? t.text : filled[i];
    });
    body += tail;
    return `${negative ? '-' : ''}${body}`;
  }

  const minInt = (info.intPat.match(/0/g) || []).length;
  if (intPart.length < minInt) intPart = intPart.padStart(minInt, '0');
  if (info.intPat.length === 0 && intPart === '0' && info.decPat.length > 0) intPart = '';
  if (info.thousand) intPart = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  if (decDigits > 0) {
    let chars = decPart.split('');
    for (let i = decDigits - 1; i >= 0; i -= 1) {
      if (info.decPat[i] === '#' && chars[i] === '0') chars[i] = '';
    }
    decPart = chars.join('');
  }

  const body = decPart ? `${intPart}.${decPart}` : intPart;
  const sign = negative ? '-' : '';
  return `${info.prefix}${sign}${body}${info.suffix}`;
}

function renderDate(serial, sec) {
  const p = serialToParts(serial);
  const dow = dayOfWeek(serial);
  let out = '';
  let lastWasHour = false;
  const pad2 = (v) => String(v).padStart(2, '0');

  for (let i = 0; i < sec.length; i += 1) {
    const ch = sec[i];
    if (ch === '"') {
      const end = sec.indexOf('"', i + 1);
      out += sec.slice(i + 1, end === -1 ? sec.length : end);
      i = end === -1 ? sec.length : end;
      continue;
    }
    if (ch === '\\') {
      out += sec[i + 1] ?? '';
      i += 1;
      continue;
    }
    if (ch === '_' || ch === '*') {
      if (ch === '_') out += ' ';
      i += 1;
      continue;
    }
    if (ch === '[') {
      const end = sec.indexOf(']', i);
      const tag = sec.slice(i + 1, end === -1 ? sec.length : end).toLowerCase();
      if (tag === 'h') out += String(Math.floor(serial * 24));
      else if (tag === 'm') out += String(Math.floor(serial * 1440));
      else if (tag === 's') out += String(Math.floor(serial * 86400));
      i = end === -1 ? sec.length : end;
      continue;
    }
    const lower = ch.toLowerCase();
    if ('ymdhs'.includes(lower)) {
      let run = 1;
      while (sec[i + run]?.toLowerCase() === lower) run += 1;
      const token = lower.repeat(run);
      if (lower === 'y') out += run <= 2 ? String(p.y).slice(-2) : String(p.y);
      else if (lower === 'm') {
        if (lastWasHour) out += run >= 2 ? pad2(p.mi) : String(p.mi);
        else if (run >= 4) out += MONTH_NAMES[p.m - 1];
        else if (run === 3) out += MONTH_SHORT[p.m - 1];
        else out += run === 2 ? pad2(p.m) : String(p.m);
      } else if (lower === 'd') {
        if (run >= 4) out += DAY_NAMES[dow];
        else if (run === 3) out += DAY_SHORT[dow];
        else out += run === 2 ? pad2(p.d) : String(p.d);
      } else if (lower === 'h') out += run >= 2 ? pad2(p.h) : String(p.h);
      else out += run >= 2 ? pad2(p.s) : String(p.s);
      lastWasHour = lower === 'h';
      i += run - 1;
      continue;
    }
    if (/[ap]/i.test(ch) && /^am\/pm/i.test(sec.slice(i, i + 5))) {
      out += p.h < 12 ? 'AM' : 'PM';
      i += 4;
      lastWasHour = false;
      continue;
    }
    if (/[ap]/i.test(ch) && /^a\/p/i.test(sec.slice(i, i + 3))) {
      out += p.h < 12 ? 'A' : 'P';
      i += 2;
      lastWasHour = false;
      continue;
    }
    out += ch;
  }
  return out;
}

function dayOfWeek(serial) {
  const day = Math.floor(serial);
  const p = serialToParts(day);
  return new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay(); // 0 = 周日
}

/** 按格式代码格式化一个值。 */
export function formatValue(value, code) {
  if (isErr(value)) return value.code;
  const text = code === undefined || code === null ? '' : String(code);
  if (text.trim() === '' || /^general$/i.test(text.trim())) return displayValue(value);
  if (isBlank(value)) return '';

  const sections = splitSections(text);
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';

  if (typeof value === 'string') {
    const tpl = sections.length >= 4 ? sections[3] : null;
    if (!tpl) return value;
    return tpl.includes('@') ? tpl.replace(/@/g, value) : value;
  }

  const sec = value > 0 ? sections[0] : value < 0 ? (sections[1] ?? sections[0]) : (sections[2] ?? sections[0]);
  if (stripLiterals(sec).trim() === '') return '';
  if (isDateSection(sec)) return renderDate(value, sec);
  const negative = value < 0 && sections.length < 2;
  return renderNumeric(value, sec, negative);
}

export { dayOfWeek };
