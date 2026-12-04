/**
 * 工程函数（进制转换与比较）。
 */

import { def } from './registry.js';
import { ERR, err, isErr } from '../values.js';
import { argInt, argNum } from './helpers.js';

const RADIX = { bin: 2, oct: 8, hex: 16 };

function toDec(text, radix, maxLen) {
  const s = String(text).trim().toUpperCase();
  if (s === '') return err(ERR.NUM, '空文本');
  if (s.length > maxLen) return err(ERR.NUM, `文本长度不能超过 ${maxLen} 位`);
  const digits = '0123456789ABCDEF';
  for (const ch of s) {
    const v = digits.indexOf(ch);
    if (v < 0 || v >= radix) return err(ERR.NUM, `"${ch}" 不是 ${radix} 进制数字`);
  }
  let value = parseInt(s, radix);
  // 最高位为 1 时按补码解释为负数
  const limit = radix ** maxLen;
  if (value >= limit / 2) value -= limit;
  return value;
}

function fromDec(number, radix, maxLen, places) {
  if (number < -(radix ** (maxLen - 1)) || number > radix ** (maxLen - 1) - 1) {
    return err(ERR.NUM, '数值超出可表示范围');
  }
  const n = Math.trunc(number);
  let out = (n < 0 ? radix ** maxLen + n : n).toString(radix).toUpperCase();
  // Excel：负数时 places 被忽略，一律返回完整位数的补码
  if (places !== null && n >= 0) {
    if (places < out.length || places > maxLen) return err(ERR.NUM, '位数不足或超出范围');
    out = out.padStart(places, '0');
  }
  return out;
}

def('BIN2DEC', { min: 1, max: 1 }, (args, ctx) => {
  const t = ctx.text(args[0]);
  return isErr(t) ? t : toDec(t, RADIX.bin, 10);
});

def('OCT2DEC', { min: 1, max: 1 }, (args, ctx) => {
  const t = ctx.text(args[0]);
  return isErr(t) ? t : toDec(t, RADIX.oct, 10);
});

def('HEX2DEC', { min: 1, max: 1 }, (args, ctx) => {
  const t = ctx.text(args[0]);
  return isErr(t) ? t : toDec(t, RADIX.hex, 10);
});

const decTo = (radix, maxLen) => (args, ctx) => {
  const n = argNum(ctx, args[0]);
  if (isErr(n)) return n;
  const places = isMissingPlaces(args[1]) ? null : argInt(ctx, args[1]);
  if (isErr(places)) return places;
  return fromDec(n, radix, maxLen, places);
};

const isMissingPlaces = (v) => v === undefined || v === null || (typeof v === 'symbol');

def('DEC2BIN', { min: 1, max: 2 }, decTo(RADIX.bin, 10));
def('DEC2OCT', { min: 1, max: 2 }, decTo(RADIX.oct, 10));
def('DEC2HEX', { min: 1, max: 2 }, decTo(RADIX.hex, 10));

def('DELTA', { min: 1, max: 2 }, (args, ctx) => {
  const a = argNum(ctx, args[0]);
  if (isErr(a)) return a;
  const b = argNum(ctx, args[1], 0);
  if (isErr(b)) return b;
  return a === b ? 1 : 0;
});

def('GESTEP', { min: 1, max: 2 }, (args, ctx) => {
  const n = argNum(ctx, args[0]);
  if (isErr(n)) return n;
  const step = argNum(ctx, args[1], 0);
  if (isErr(step)) return step;
  return n >= step ? 1 : 0;
});
