/**
 * 财务函数。现金流符号约定与 Excel 一致：现值/存款为正，贷款/支出为负。
 */

import { def } from './registry.js';
import { ERR, err, isArr, isErr, isMissing, isRef, toNumber } from '../values.js';
import { argInt, argNum } from './helpers.js';

const pmtOf = (rate, nper, pv, fv, type) => {
  if (rate === 0) return -(pv + fv) / nper;
  const f = (1 + rate) ** nper;
  return (-(pv * f + fv) * rate) / ((f - 1) * (1 + rate * type));
};

const fvOf = (rate, nper, pmt, pv, type) => {
  if (rate === 0) return -(pv + pmt * nper);
  const f = (1 + rate) ** nper;
  return -(pv * f + (pmt * (1 + rate * type) * (f - 1)) / rate);
};

const pvOf = (rate, nper, pmt, fv, type) => {
  if (rate === 0) return -(fv + pmt * nper);
  const f = (1 + rate) ** nper;
  return -(fv + (pmt * (1 + rate * type) * (f - 1)) / rate) / f;
};

const ipmtOf = (rate, per, nper, pv, fv, type) => {
  const p = pmtOf(rate, nper, pv, fv, type);
  if (type === 1 && per === 1) return 0;
  let interest = fvOf(rate, per - 1, p, pv, type) * rate;
  if (type === 1) interest /= 1 + rate;
  return interest;
};

const ppmtOf = (rate, per, nper, pv, fv, type) => pmtOf(rate, nper, pv, fv, type) - ipmtOf(rate, per, nper, pv, fv, type);

function args5(ctx, args, defaults = {}) {
  const rate = argNum(ctx, args[0]);
  if (isErr(rate)) return { error: rate };
  const nper = argNum(ctx, args[1]);
  if (isErr(nper)) return { error: nper };
  const pv = argNum(ctx, args[2], defaults.pv ?? 0);
  if (isErr(pv)) return { error: pv };
  const fv = argNum(ctx, args[3], 0);
  if (isErr(fv)) return { error: fv };
  const type = argInt(ctx, args[4], 0);
  if (isErr(type)) return { error: type };
  return { rate, nper, pv, fv, type };
}

def('PMT', { min: 3, max: 5 }, (args, ctx) => {
  const a = args5(ctx, args);
  if (a.error) return a.error;
  if (a.nper === 0) return err(ERR.NUM, '期数不能为 0');
  const out = pmtOf(a.rate, a.nper, a.pv, a.fv, a.type);
  ctx.step({
    text: `每期还款 ${out}（利率 ${a.rate}，${a.nper} 期，现值 ${a.pv}，${a.type === 1 ? '期初' : '期末'}付款）`,
    value: out,
    visual: { type: 'bars', label: `每期 ${out}`, items: [{ label: '每期', value: Math.abs(out), state: 'hit' }] },
  });
  return out;
});

def('IPMT', { min: 4, max: 6 }, (args, ctx) => {
  const rate = argNum(ctx, args[0]);
  if (isErr(rate)) return rate;
  const per = argInt(ctx, args[1]);
  if (isErr(per)) return per;
  const nper = argNum(ctx, args[2]);
  if (isErr(nper)) return nper;
  const pv = argNum(ctx, args[3]);
  if (isErr(pv)) return pv;
  const fv = argNum(ctx, args[4], 0);
  if (isErr(fv)) return fv;
  const type = argInt(ctx, args[5], 0);
  if (isErr(type)) return type;
  if (per < 1 || per > nper) return err(ERR.NUM, '期次必须在 1~期数 之间');
  const out = ipmtOf(rate, per, nper, pv, fv, type);
  ctx.step({
    text: `第 ${per} 期的利息部分 = ${out}`,
    value: out,
    visual: { type: 'bars', label: `第 ${per} 期利息`, items: [{ label: '利息', value: Math.abs(out), state: 'hit' }] },
  });
  return out;
});

def('PPMT', { min: 4, max: 6 }, (args, ctx) => {
  const rate = argNum(ctx, args[0]);
  if (isErr(rate)) return rate;
  const per = argInt(ctx, args[1]);
  if (isErr(per)) return per;
  const nper = argNum(ctx, args[2]);
  if (isErr(nper)) return nper;
  const pv = argNum(ctx, args[3]);
  if (isErr(pv)) return pv;
  const fv = argNum(ctx, args[4], 0);
  if (isErr(fv)) return fv;
  const type = argInt(ctx, args[5], 0);
  if (isErr(type)) return type;
  if (per < 1 || per > nper) return err(ERR.NUM, '期次必须在 1~期数 之间');
  const out = ppmtOf(rate, per, nper, pv, fv, type);
  ctx.step({ text: `第 ${per} 期的本金部分 = ${out}`, value: out, visual: { type: 'bars', label: `第 ${per} 期本金`, items: [{ label: '本金', value: Math.abs(out), state: 'hit' }] } });
  return out;
});

def('FV', { min: 3, max: 5 }, (args, ctx) => {
  const rate = argNum(ctx, args[0]);
  if (isErr(rate)) return rate;
  const nper = argNum(ctx, args[1]);
  if (isErr(nper)) return nper;
  const pmt = argNum(ctx, args[2]);
  if (isErr(pmt)) return pmt;
  const pv = argNum(ctx, args[3], 0);
  if (isErr(pv)) return pv;
  const type = argInt(ctx, args[4], 0);
  if (isErr(type)) return type;
  return fvOf(rate, nper, pmt, pv, type);
});

def('PV', { min: 3, max: 5 }, (args, ctx) => {
  const rate = argNum(ctx, args[0]);
  if (isErr(rate)) return rate;
  const nper = argNum(ctx, args[1]);
  if (isErr(nper)) return nper;
  const pmt = argNum(ctx, args[2]);
  if (isErr(pmt)) return pmt;
  const fv = argNum(ctx, args[3], 0);
  if (isErr(fv)) return fv;
  const type = argInt(ctx, args[4], 0);
  if (isErr(type)) return type;
  return pvOf(rate, nper, pmt, fv, type);
});

def('NPER', { min: 3, max: 5 }, (args, ctx) => {
  const rate = argNum(ctx, args[0]);
  if (isErr(rate)) return rate;
  const pmt = argNum(ctx, args[1]);
  if (isErr(pmt)) return pmt;
  const pv = argNum(ctx, args[2]);
  if (isErr(pv)) return pv;
  const fv = argNum(ctx, args[3], 0);
  if (isErr(fv)) return fv;
  const type = argInt(ctx, args[4], 0);
  if (isErr(type)) return type;
  if (rate === 0) return pmt === 0 ? err(ERR.NUM, '利率与每期金额不能同时为 0') : -(pv + fv) / pmt;
  const z = pmt * (1 + rate * type);
  const num = -fv * rate + z;
  const den = pv * rate + z;
  if (num / den <= 0) return err(ERR.NUM, '参数组合无解');
  return Math.log(num / den) / Math.log(1 + rate);
});

def('RATE', { min: 3, max: 6 }, (args, ctx) => {
  const nper = argNum(ctx, args[0]);
  if (isErr(nper)) return nper;
  const pmt = argNum(ctx, args[1]);
  if (isErr(pmt)) return pmt;
  const pv = argNum(ctx, args[2]);
  if (isErr(pv)) return pv;
  const fv = argNum(ctx, args[3], 0);
  if (isErr(fv)) return fv;
  const type = argInt(ctx, args[4], 0);
  if (isErr(type)) return type;
  let r = argNum(ctx, args[5], 0.1);
  if (isErr(r)) return r;
  if (r <= -1) r = -0.9;

  const f = (x) => fvOf(x, nper, pmt, pv, type) - fv;
  for (let i = 0; i < 200; i += 1) {
    const y = f(r);
    if (!Number.isFinite(y)) return err(ERR.NUM, 'RATE 无法收敛');
    if (Math.abs(y) < 1e-9) return r;
    const d = (f(r + 1e-7) - y) / 1e-7;
    if (!Number.isFinite(d) || d === 0) break;
    const next = r - y / d;
    if (!Number.isFinite(next) || next <= -1) break;
    if (Math.abs(next - r) < 1e-12) return next;
    r = next;
  }
  // 牛顿法失败时退回二分
  let lo = -0.9999;
  let hi = 10;
  let flo = f(lo);
  let fhi = f(hi);
  if (flo * fhi > 0) return err(ERR.NUM, 'RATE 无法收敛');
  for (let i = 0; i < 300; i += 1) {
    const mid = (lo + hi) / 2;
    const fm = f(mid);
    if (Math.abs(fm) < 1e-10) return mid;
    if (flo * fm <= 0) {
      hi = mid;
      fhi = fm;
    } else {
      lo = mid;
      flo = fm;
    }
  }
  return (lo + hi) / 2;
});

function cashflows(ctx, args, { coerce = false } = {}) {
  const out = [];
  for (const a of args) {
    if (isMissing(a)) continue;
    if (isRef(a) || isArr(a)) {
      for (const cell of ctx.each(a)) {
        if (isErr(cell.v)) return { error: cell.v };
        if (typeof cell.v === 'number') out.push(cell.v);
        else if (coerce && typeof cell.v === 'string') {
          const n = toNumber(cell.v);
          if (!isErr(n)) out.push(n);
        }
      }
    } else {
      if (isErr(a)) return { error: a };
      const n = argNum(ctx, a);
      if (isErr(n)) return { error: n };
      out.push(n);
    }
  }
  return { values: out };
}

def('NPV', { min: 2, max: 255 }, (args, ctx) => {
  const rate = argNum(ctx, args[0]);
  if (isErr(rate)) return rate;
  const { values, error } = cashflows(ctx, args.slice(1));
  if (error) return error;
  if (rate <= -1) return err(ERR.NUM, '利率必须大于 -100%');
  let total = 0;
  values.forEach((v, i) => {
    total += v / (1 + rate) ** (i + 1);
  });
  ctx.step({
    text: `${values.length} 笔现金流按 ${rate} 折现，净现值 = ${total}`,
    refs: args.slice(1).filter(isRef),
    value: total,
    visual: { type: 'bars', label: '净现值', items: values.map((v, i) => ({ label: `第${i + 1}期`, value: v, state: v >= 0 ? 'hit' : 'miss' })) },
  });
  return total;
});

def('IRR', { min: 1, max: 2 }, (args, ctx) => {
  const { values, error } = cashflows(ctx, [args[0]]);
  if (error) return error;
  if (values.length < 2) return err(ERR.NUM, 'IRR 至少需要 2 笔现金流');
  if (!values.some((v) => v < 0) || !values.some((v) => v > 0)) return err(ERR.NUM, '现金流必须正负都有');
  const guess = argNum(ctx, args[1], 0.1);
  if (isErr(guess)) return guess;

  const npv = (r) => values.reduce((acc, v, i) => acc + v / (1 + r) ** i, 0);
  let lo = -0.9999;
  let hi = 10;
  let flo = npv(lo);
  let fhi = npv(hi);
  if (flo * fhi > 0) return err(ERR.NUM, 'IRR 无法收敛');
  for (let i = 0; i < 300; i += 1) {
    const mid = (lo + hi) / 2;
    const fm = npv(mid);
    if (Math.abs(fm) < 1e-10) return mid;
    if (flo * fm <= 0) {
      hi = mid;
      fhi = fm;
    } else {
      lo = mid;
      flo = fm;
    }
  }
  const out = (lo + hi) / 2;
  ctx.step({
    text: `让净现值为 0 的折现率 = ${out}`,
    refs: [args[0]].filter(isRef),
    value: out,
    visual: { type: 'bars', label: `IRR ${out}`, items: values.map((v, i) => ({ label: `第${i}期`, value: v, state: v >= 0 ? 'hit' : 'miss' })) },
  });
  return out;
});

function xnpvOf(rate, values, dates) {
  const d0 = dates[0];
  return values.reduce((acc, v, i) => acc + v / (1 + rate) ** ((dates[i] - d0) / 365), 0);
}

def('XNPV', { min: 3, max: 3 }, (args, ctx) => {
  const rate = argNum(ctx, args[0]);
  if (isErr(rate)) return rate;
  const v = cashflows(ctx, [args[1]]);
  if (v.error) return v.error;
  const d = cashflows(ctx, [args[2]], { coerce: true });
  if (d.error) return d.error;
  if (v.values.length !== d.values.length) return err(ERR.NUM, '金额与日期的数量必须一致');
  if (rate <= -1) return err(ERR.NUM, '利率必须大于 -100%');
  return xnpvOf(rate, v.values, d.values);
});

def('XIRR', { min: 2, max: 3 }, (args, ctx) => {
  const v = cashflows(ctx, [args[0]]);
  if (v.error) return v.error;
  const d = cashflows(ctx, [args[1]], { coerce: true });
  if (d.error) return d.error;
  if (v.values.length !== d.values.length) return err(ERR.NUM, '金额与日期的数量必须一致');
  if (v.values.length < 2) return err(ERR.NUM, 'XIRR 至少需要 2 笔现金流');
  let lo = -0.9999;
  let hi = 10;
  let flo = xnpvOf(lo, v.values, d.values);
  const fhi = xnpvOf(hi, v.values, d.values);
  if (flo * fhi > 0) return err(ERR.NUM, 'XIRR 无法收敛');
  for (let i = 0; i < 300; i += 1) {
    const mid = (lo + hi) / 2;
    const fm = xnpvOf(mid, v.values, d.values);
    if (Math.abs(fm) < 1e-10) return mid;
    if (flo * fm <= 0) hi = mid;
    else {
      lo = mid;
      flo = fm;
    }
  }
  return (lo + hi) / 2;
});

def('MIRR', { min: 3, max: 3 }, (args, ctx) => {
  const { values, error } = cashflows(ctx, [args[0]]);
  if (error) return error;
  const financeRate = argNum(ctx, args[1]);
  if (isErr(financeRate)) return financeRate;
  const reinvestRate = argNum(ctx, args[2]);
  if (isErr(reinvestRate)) return reinvestRate;
  const n = values.length;
  if (n < 2) return err(ERR.NUM, 'MIRR 至少需要 2 笔现金流');
  let pvNeg = 0;
  let fvPos = 0;
  values.forEach((v, i) => {
    if (v < 0) pvNeg += v / (1 + financeRate) ** i;
    else fvPos += v * (1 + reinvestRate) ** (n - 1 - i);
  });
  if (pvNeg === 0) return err(ERR.DIV0, '没有负现金流');
  return (fvPos / -pvNeg) ** (1 / (n - 1)) - 1;
});

def('SLN', { min: 3, max: 3 }, (args, ctx) => {
  const cost = argNum(ctx, args[0]);
  if (isErr(cost)) return cost;
  const salvage = argNum(ctx, args[1]);
  if (isErr(salvage)) return salvage;
  const life = argNum(ctx, args[2]);
  if (isErr(life)) return life;
  if (life === 0) return err(ERR.DIV0, '使用年限不能为 0');
  return (cost - salvage) / life;
});

def('SYD', { min: 4, max: 4 }, (args, ctx) => {
  const cost = argNum(ctx, args[0]);
  if (isErr(cost)) return cost;
  const salvage = argNum(ctx, args[1]);
  if (isErr(salvage)) return salvage;
  const life = argNum(ctx, args[2]);
  if (isErr(life)) return life;
  const per = argInt(ctx, args[3]);
  if (isErr(per)) return per;
  if (life <= 0 || per < 1 || per > life) return err(ERR.NUM, 'SYD 的参数无效');
  return ((cost - salvage) * (life - per + 1) * 2) / (life * (life + 1));
});

def('DB', { min: 4, max: 5 }, (args, ctx) => {
  const cost = argNum(ctx, args[0]);
  if (isErr(cost)) return cost;
  const salvage = argNum(ctx, args[1]);
  if (isErr(salvage)) return salvage;
  const life = argNum(ctx, args[2]);
  if (isErr(life)) return life;
  const period = argInt(ctx, args[3]);
  if (isErr(period)) return period;
  const month = argInt(ctx, args[4], 12);
  if (isErr(month)) return month;
  if (cost <= 0 || life <= 0 || period < 1) return err(ERR.NUM, 'DB 的参数无效');
  const rate = Math.round((1 - (salvage / cost) ** (1 / life)) * 1000) / 1000;
  let total = 0;
  let dep = 0;
  for (let p = 1; p <= period; p += 1) {
    if (p === 1) dep = (cost * rate * month) / 12;
    else if (p === life + 1) dep = ((cost - total - salvage) * rate * (12 - month)) / 12;
    else dep = (cost - total) * rate;
    total += dep;
  }
  return dep;
});

def('DDB', { min: 4, max: 5 }, (args, ctx) => {
  const cost = argNum(ctx, args[0]);
  if (isErr(cost)) return cost;
  const salvage = argNum(ctx, args[1]);
  if (isErr(salvage)) return salvage;
  const life = argNum(ctx, args[2]);
  if (isErr(life)) return life;
  const period = argInt(ctx, args[3]);
  if (isErr(period)) return period;
  const factor = argNum(ctx, args[4], 2);
  if (isErr(factor)) return factor;
  if (life <= 0 || period < 1 || factor <= 0) return err(ERR.NUM, 'DDB 的参数无效');
  let total = 0;
  let dep = 0;
  for (let p = 1; p <= period; p += 1) {
    dep = Math.min(((cost - total) * factor) / life, cost - salvage - total);
    total += dep;
  }
  return dep;
});

def('CUMIPMT', { min: 6, max: 6 }, (args, ctx) => {
  const rate = argNum(ctx, args[0]);
  if (isErr(rate)) return rate;
  const nper = argNum(ctx, args[1]);
  if (isErr(nper)) return nper;
  const pv = argNum(ctx, args[2]);
  if (isErr(pv)) return pv;
  const start = argInt(ctx, args[3]);
  if (isErr(start)) return start;
  const end = argInt(ctx, args[4]);
  if (isErr(end)) return end;
  const type = argInt(ctx, args[5], 0);
  if (isErr(type)) return type;
  if (rate <= 0 || nper <= 0 || pv <= 0) return err(ERR.NUM, 'CUMIPMT 的参数必须为正');
  if (start < 1 || end < start || end > nper) return err(ERR.NUM, '起止期次无效');
  let total = 0;
  for (let p = start; p <= end; p += 1) total += ipmtOf(rate, p, nper, pv, 0, type);
  return total;
});

def('CUMPRINC', { min: 6, max: 6 }, (args, ctx) => {
  const rate = argNum(ctx, args[0]);
  if (isErr(rate)) return rate;
  const nper = argNum(ctx, args[1]);
  if (isErr(nper)) return nper;
  const pv = argNum(ctx, args[2]);
  if (isErr(pv)) return pv;
  const start = argInt(ctx, args[3]);
  if (isErr(start)) return start;
  const end = argInt(ctx, args[4]);
  if (isErr(end)) return end;
  const type = argInt(ctx, args[5], 0);
  if (isErr(type)) return type;
  if (rate <= 0 || nper <= 0 || pv <= 0) return err(ERR.NUM, 'CUMPRINC 的参数必须为正');
  if (start < 1 || end < start || end > nper) return err(ERR.NUM, '起止期次无效');
  let total = 0;
  for (let p = start; p <= end; p += 1) total += ppmtOf(rate, p, nper, pv, 0, type);
  return total;
});

def('EFFECT', { min: 2, max: 2 }, (args, ctx) => {
  const nominal = argNum(ctx, args[0]);
  if (isErr(nominal)) return nominal;
  const npery = argInt(ctx, args[1]);
  if (isErr(npery)) return npery;
  if (nominal <= 0 || npery < 1) return err(ERR.NUM, 'EFFECT 的参数无效');
  return (1 + nominal / npery) ** npery - 1;
});

def('NOMINAL', { min: 2, max: 2 }, (args, ctx) => {
  const effect = argNum(ctx, args[0]);
  if (isErr(effect)) return effect;
  const npery = argInt(ctx, args[1]);
  if (isErr(npery)) return npery;
  if (effect <= 0 || npery < 1) return err(ERR.NUM, 'NOMINAL 的参数无效');
  return ((1 + effect) ** (1 / npery) - 1) * npery;
});

def('RRI', { min: 3, max: 3 }, (args, ctx) => {
  const nper = argNum(ctx, args[0]);
  if (isErr(nper)) return nper;
  const pv = argNum(ctx, args[1]);
  if (isErr(pv)) return pv;
  const fv = argNum(ctx, args[2]);
  if (isErr(fv)) return fv;
  if (nper <= 0 || pv === 0) return err(ERR.NUM, 'RRI 的参数无效');
  return (fv / pv) ** (1 / nper) - 1;
});

def('PDURATION', { min: 3, max: 3 }, (args, ctx) => {
  const rate = argNum(ctx, args[0]);
  if (isErr(rate)) return rate;
  const pv = argNum(ctx, args[1]);
  if (isErr(pv)) return pv;
  const fv = argNum(ctx, args[2]);
  if (isErr(fv)) return fv;
  if (rate <= 0 || pv <= 0 || fv <= 0) return err(ERR.NUM, 'PDURATION 的参数必须为正');
  return (Math.log(fv) - Math.log(pv)) / Math.log(1 + rate);
});

export { isArr };
