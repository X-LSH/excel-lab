/**
 * 日期与时间函数。日期在 Excel 里就是「序列值」：1900-01-01 = 1，
 * 1900-02-29 = 60（Excel 承认这个不存在的日期，1900 年不是闰年）。
 */

import { def } from './registry.js';
import {
  ERR, err, isArr, isErr, isMissing, isRef, parseDateText, partsToSerial, serialToParts,
  timeFraction, toNumber,
} from '../values.js';
import { argBool, argInt, argNum } from './helpers.js';
import { dayOfWeek } from '../format.js';

const MS_DAY = 86400000;

const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

const daysInMonth = (y, m) => [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];

/** 日期参数：数字直接用，文本按日期解析。 */
function dateArg(ctx, v, name = '日期') {
  if (isMissing(v)) return err(ERR.VALUE, `缺少${name}`);
  const s = ctx.scalar(v);
  if (isErr(s)) return s;
  if (typeof s === 'number') return s;
  if (typeof s === 'string') {
    const p = parseDateText(s);
    return p === null ? err(ERR.VALUE, `"${s}" 不是日期`) : p;
  }
  const n = toNumber(s);
  return isErr(n) ? n : n;
}

const dateStep = (ctx, label, serial, extra = '') => {
  const p = serialToParts(serial);
  const text = `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
  ctx.step({
    text: `${label}：序列值 ${Math.floor(serial)} = ${text}${extra}`,
    value: serial,
    visual: { type: 'date', serial, parts: p, label },
  });
};

def('DATE', { min: 3, max: 3 }, (args, ctx) => {
  const y = argInt(ctx, args[0]);
  if (isErr(y)) return y;
  const m = argInt(ctx, args[1]);
  if (isErr(m)) return m;
  const d = argInt(ctx, args[2]);
  if (isErr(d)) return d;
  const out = partsToSerial(y, m, d);
  dateStep(ctx, `${y} 年 ${m} 月 ${d} 日`, out);
  return out;
});

def('TIME', { min: 3, max: 3 }, (args, ctx) => {
  const h = argInt(ctx, args[0]);
  if (isErr(h)) return h;
  const mi = argInt(ctx, args[1]);
  if (isErr(mi)) return mi;
  const s = argInt(ctx, args[2]);
  if (isErr(s)) return s;
  const total = ((h * 3600 + mi * 60 + s) % 86400 + 86400) % 86400;
  return total / 86400;
});

def('TODAY', { min: 0, max: 0, volatile: true }, () => {
  const now = new Date();
  return partsToSerial(now.getFullYear(), now.getMonth() + 1, now.getDate());
});

def('NOW', { min: 0, max: 0, volatile: true }, () => {
  const now = new Date();
  return partsToSerial(
    now.getFullYear(), now.getMonth() + 1, now.getDate(),
    timeFraction(now.getHours(), now.getMinutes(), now.getSeconds()),
  );
});

const partOf = (key) => (args, ctx) => {
  const s = dateArg(ctx, args[0]);
  if (isErr(s)) return s;
  const p = serialToParts(s);
  const out = p[key];
  dateStep(ctx, `取${key === 'y' ? '年' : key === 'm' ? '月' : key === 'd' ? '日' : key === 'h' ? '小时' : key === 'mi' ? '分钟' : '秒'}`, s, ` → ${out}`);
  return out;
};

def('YEAR', { min: 1, max: 1 }, partOf('y'));
def('MONTH', { min: 1, max: 1 }, partOf('m'));
def('DAY', { min: 1, max: 1 }, partOf('d'));
def('HOUR', { min: 1, max: 1 }, partOf('h'));
def('MINUTE', { min: 1, max: 1 }, partOf('mi'));
def('SECOND', { min: 1, max: 1 }, partOf('s'));

function shiftMonths(start, months, endOfMonth) {
  const p = serialToParts(start);
  const total = p.y * 12 + (p.m - 1) + months;
  const y = Math.floor(total / 12);
  const m = (((total % 12) + 12) % 12) + 1;
  const d = endOfMonth ? daysInMonth(y, m) : Math.min(p.d, daysInMonth(y, m));
  return partsToSerial(y, m, d, endOfMonth ? 0 : p.frac);
}

function shiftYears(start, years) {
  const p = serialToParts(start);
  const y = p.y + years;
  const d = Math.min(p.d, daysInMonth(y, p.m));
  return partsToSerial(y, p.m, d, p.frac);
}

def('EDATE', { min: 2, max: 2 }, (args, ctx) => {
  const start = dateArg(ctx, args[0]);
  if (isErr(start)) return start;
  const months = argInt(ctx, args[1]);
  if (isErr(months)) return months;
  const out = shiftMonths(start, months, false);
  dateStep(ctx, `偏移 ${months} 个月`, out);
  return out;
});

def('EOMONTH', { min: 2, max: 2 }, (args, ctx) => {
  const start = dateArg(ctx, args[0]);
  if (isErr(start)) return start;
  const months = argInt(ctx, args[1]);
  if (isErr(months)) return months;
  const out = shiftMonths(start, months, true);
  dateStep(ctx, `偏移 ${months} 个月后的月末`, out);
  return out;
});

def('DATEDIF', { min: 3, max: 3 }, (args, ctx) => {
  const start = dateArg(ctx, args[0]);
  if (isErr(start)) return start;
  const end = dateArg(ctx, args[1]);
  if (isErr(end)) return end;
  const unit = ctx.text(args[2]);
  if (isErr(unit)) return unit;
  if (end < start) return err(ERR.NUM, '结束日期不能早于开始日期');

  const s = serialToParts(start);
  const e = serialToParts(end);
  const u = unit.toUpperCase();
  const fullMonths = (e.y - s.y) * 12 + (e.m - s.m) - (e.d < s.d ? 1 : 0);
  const fullYears = e.y - s.y - (e.m < s.m || (e.m === s.m && e.d < s.d) ? 1 : 0);
  let out;
  switch (u) {
    case 'Y':
      out = fullYears;
      break;
    case 'M':
      out = fullMonths;
      break;
    case 'D':
      out = Math.floor(end) - Math.floor(start);
      break;
    case 'MD':
      // 先把开始日期推进整月（不超过结束日期），再数剩余天数；这样不会像「借位法」那样出现负数
      out = Math.floor(end) - Math.floor(shiftMonths(start, fullMonths, false));
      break;
    case 'YM':
      out = fullMonths % 12;
      break;
    case 'YD':
      out = Math.floor(end) - Math.floor(shiftYears(start, fullYears));
      break;
    default:
      return err(ERR.NUM, `DATEDIF 不支持单位 "${unit}"`);
  }
  ctx.step({
    text: `从 ${s.y}-${s.m}-${s.d} 到 ${e.y}-${e.m}-${e.d}，按 "${u}" 计算 = ${out}`,
    value: out,
    visual: { type: 'date', serial: end, parts: e, label: `DATEDIF ${u}` },
  });
  return out;
});

def('DAYS', { min: 2, max: 2 }, (args, ctx) => {
  const end = dateArg(ctx, args[0]);
  if (isErr(end)) return end;
  const start = dateArg(ctx, args[1]);
  if (isErr(start)) return start;
  return Math.floor(end) - Math.floor(start);
});

def('DAYS360', { min: 2, max: 3 }, (args, ctx) => {
  const start = dateArg(ctx, args[0]);
  if (isErr(start)) return start;
  const end = dateArg(ctx, args[1]);
  if (isErr(end)) return end;
  const european = argBool(ctx, args[2], false);
  if (isErr(european)) return european;
  const s = serialToParts(start);
  const e = serialToParts(end);
  let d1 = s.d;
  let d2 = e.d;
  if (european) {
    if (d1 === 31) d1 = 30;
    if (d2 === 31) d2 = 30;
  } else {
    if (d1 === 31) d1 = 30;
    if (d2 === 31 && d1 === 30) d2 = 30;
  }
  return (e.y - s.y) * 360 + (e.m - s.m) * 30 + (d2 - d1);
});

def('YEARFRAC', { min: 2, max: 3 }, (args, ctx) => {
  const start = dateArg(ctx, args[0]);
  if (isErr(start)) return start;
  const end = dateArg(ctx, args[1]);
  if (isErr(end)) return end;
  const basis = argInt(ctx, args[2], 0);
  if (isErr(basis)) return basis;
  const days = Math.floor(end) - Math.floor(start);
  const s = serialToParts(start);
  const e = serialToParts(end);
  switch (basis) {
    case 0: return (days360(start, end, false)) / 360;
    case 1: {
      // actual/actual：按自然年切段，每段除以该年的天数（Excel 的实际算法）
      if (days === 0) return 0;
      const lo = Math.min(Math.floor(start), Math.floor(end));
      const hi = Math.max(Math.floor(start), Math.floor(end));
      let total = 0;
      for (let y = s.y; y <= e.y; y += 1) {
        const yStart = partsToSerial(y, 1, 1);
        const yEnd = partsToSerial(y + 1, 1, 1);
        const a = Math.max(lo, yStart);
        const b = Math.min(hi, yEnd);
        if (b > a) total += (b - a) / (yEnd - yStart);
      }
      return end >= start ? total : -total;
    }
    case 2: return days / 360;
    case 3: return days / 365;
    case 4: return days360(start, end, true) / 360;
    default: return err(ERR.NUM, `YEARFRAC 不支持 basis ${basis}`);
  }
});

function days360(start, end, european) {
  const s = serialToParts(start);
  const e = serialToParts(end);
  let d1 = s.d;
  let d2 = e.d;
  if (european) {
    if (d1 === 31) d1 = 30;
    if (d2 === 31) d2 = 30;
  } else {
    if (d1 === 31) d1 = 30;
    if (d2 === 31 && d1 === 30) d2 = 30;
  }
  return (e.y - s.y) * 360 + (e.m - s.m) * 30 + (d2 - d1);
}

def('WEEKDAY', { min: 1, max: 2 }, (args, ctx) => {
  const s = dateArg(ctx, args[0]);
  if (isErr(s)) return s;
  const type = argInt(ctx, args[1], 1);
  if (isErr(type)) return type;
  const dow = dayOfWeek(s);
  switch (type) {
    case 1: return dow + 1;
    case 2:
    case 11: return ((dow + 6) % 7) + 1;
    case 3: return (dow + 6) % 7;
    case 12:
    case 13:
    case 14:
    case 15:
    case 16:
    case 17: {
      const start = (type - 10) % 7;
      return ((dow - start + 7) % 7) + 1;
    }
    default: return err(ERR.NUM, `WEEKDAY 不支持返回类型 ${type}`);
  }
});

def('WEEKNUM', { min: 1, max: 2 }, (args, ctx) => {
  const s = dateArg(ctx, args[0]);
  if (isErr(s)) return s;
  const type = argInt(ctx, args[1], 1);
  if (isErr(type)) return type;
  if (type === 21) return isoWeek(s);
  const p = serialToParts(s);
  const jan1 = partsToSerial(p.y, 1, 1);
  const dowJan1 = dayOfWeek(jan1);
  const offset = type === 2 ? (dowJan1 === 0 ? 6 : dowJan1 - 1) : dowJan1;
  const dayOfYear = Math.floor(s) - jan1;
  return Math.floor((dayOfYear + offset) / 7) + 1;
});

function isoWeek(serial) {
  const dow = dayOfWeek(serial);
  const isoDow = dow === 0 ? 7 : dow;
  const thursday = Math.floor(serial) + (4 - isoDow);
  const tp = serialToParts(thursday);
  const jan1 = partsToSerial(tp.y, 1, 1);
  return Math.floor((thursday - jan1) / 7) + 1;
}

def('ISOWEEKNUM', { min: 1, max: 1 }, (args, ctx) => {
  const s = dateArg(ctx, args[0]);
  return isErr(s) ? s : isoWeek(s);
});

/** weekend 掩码：返回 7 个布尔值，index 0 = 周一。 */
function weekendMask(ctx, v) {
  if (v === undefined || v === null || isMissing(v)) return [0, 0, 0, 0, 0, 1, 1];
  // 7 位文本掩码必须先判，否则 "0000011" 会被当成数字 11
  const raw = ctx.scalar(v);
  if (isErr(raw)) return raw;
  if (typeof raw === 'string' && /^[01]{7}$/.test(raw)) {
    return [...raw].map((ch) => ch === '1');
  }
  const type = argInt(ctx, v, 1);
  if (isErr(type)) return type;
  const tables = {
    1: [0, 0, 0, 0, 0, 1, 1],
    2: [1, 0, 0, 0, 0, 0, 1],
    3: [1, 1, 0, 0, 0, 0, 0],
    4: [0, 1, 1, 0, 0, 0, 0],
    5: [0, 0, 1, 1, 0, 0, 0],
    6: [0, 0, 0, 1, 1, 0, 0],
    7: [0, 0, 0, 0, 1, 1, 0],
    11: [0, 0, 0, 0, 0, 0, 1],
    12: [1, 0, 0, 0, 0, 0, 0],
    13: [0, 1, 0, 0, 0, 0, 0],
    14: [0, 0, 1, 0, 0, 0, 0],
    15: [0, 0, 0, 1, 0, 0, 0],
    16: [0, 0, 0, 0, 1, 0, 0],
    17: [0, 0, 0, 0, 0, 1, 0],
  };
  if (tables[type]) return tables[type];
  return err(ERR.NUM, `无效的周末代码 ${type}`);
}

const maskIndex = (serial) => (dayOfWeek(serial) + 6) % 7; // 0 = 周一

function holidaySet(ctx, v) {
  if (isMissing(v)) return new Set();
  const set = new Set();
  for (const cell of ctx.each(v)) {
    if (typeof cell.v === 'number') set.add(Math.floor(cell.v));
    else if (typeof cell.v === 'string') {
      const p = parseDateText(cell.v);
      if (p !== null) set.add(Math.floor(p));
    }
  }
  return set;
}

def('NETWORKDAYS', { min: 2, max: 3 }, (args, ctx) => {
  const start = dateArg(ctx, args[0]);
  if (isErr(start)) return start;
  const end = dateArg(ctx, args[1]);
  if (isErr(end)) return end;
  const mask = weekendMask(ctx, undefined);
  const holidays = holidaySet(ctx, args[2]);
  return countWorkdays(start, end, mask, holidays);
});

def('NETWORKDAYS.INTL', { min: 2, max: 4 }, (args, ctx) => {
  const start = dateArg(ctx, args[0]);
  if (isErr(start)) return start;
  const end = dateArg(ctx, args[1]);
  if (isErr(end)) return end;
  const mask = weekendMask(ctx, args[2]);
  if (isErr(mask)) return mask;
  const holidays = holidaySet(ctx, args[3]);
  return countWorkdays(start, end, mask, holidays);
});

function countWorkdays(start, end, mask, holidays) {
  const a = Math.floor(start);
  const b = Math.floor(end);
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  if (hi - lo > 200000) return err(ERR.NUM, '日期范围过大');
  let count = 0;
  for (let d = lo; d <= hi; d += 1) {
    if (mask[maskIndex(d)]) continue;
    if (holidays.has(d)) continue;
    count += 1;
  }
  return a <= b ? count : -count;
}

def('WORKDAY', { min: 2, max: 3 }, (args, ctx) => {
  const start = dateArg(ctx, args[0]);
  if (isErr(start)) return start;
  const days = argInt(ctx, args[1]);
  if (isErr(days)) return days;
  const mask = weekendMask(ctx, undefined);
  const holidays = holidaySet(ctx, args[2]);
  return addWorkdays(start, days, mask, holidays, ctx);
});

def('WORKDAY.INTL', { min: 2, max: 4 }, (args, ctx) => {
  const start = dateArg(ctx, args[0]);
  if (isErr(start)) return start;
  const days = argInt(ctx, args[1]);
  if (isErr(days)) return days;
  const mask = weekendMask(ctx, args[2]);
  if (isErr(mask)) return mask;
  const holidays = holidaySet(ctx, args[3]);
  return addWorkdays(start, days, mask, holidays, ctx);
});

function addWorkdays(start, days, mask, holidays, ctx) {
  let d = Math.floor(start);
  let remaining = Math.abs(days);
  const dir = days >= 0 ? 1 : -1;
  let guard = 0;
  while (remaining > 0) {
    d += dir;
    guard += 1;
    if (guard > 200000) return err(ERR.NUM, '日期范围过大');
    if (mask[maskIndex(d)]) continue;
    if (holidays.has(d)) continue;
    remaining -= 1;
  }
  dateStep(ctx, `从起始日${days >= 0 ? '往后' : '往前'}推 ${Math.abs(days)} 个工作日`, d);
  return d;
}

def('DATEVALUE', { min: 1, max: 1 }, (args, ctx) => {
  const s = ctx.text(args[0]);
  if (isErr(s)) return s;
  const p = parseDateText(s);
  // Excel 的 DATEVALUE 只取日期部分，时间会被丢弃
  return p === null ? err(ERR.VALUE, `"${s}" 不是日期`) : Math.floor(p);
});

def('TIMEVALUE', { min: 1, max: 1 }, (args, ctx) => {
  const s = ctx.text(args[0]);
  if (isErr(s)) return s;
  const p = parseDateText(s);
  if (p === null) return err(ERR.VALUE, `"${s}" 不是时间`);
  return p - Math.floor(p);
});

export { MS_DAY, argNum, isArr, isRef };
