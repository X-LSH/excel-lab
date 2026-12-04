/**
 * 内容校验：数据文件的硬闸门。
 *
 * 每个示例都会被真实求值一次，并和声明的 expect 比对。
 * 文档里写错公式、算错结果、参数名对不上语法，都会在这一步暴露。
 */

import { Engine, Sheet, Workbook } from '../core/engine.js';
import { FUNCTIONS } from '../core/functions/index.js';
import { isArr, isErr } from '../core/values.js';
import { CATEGORY_BY_ID } from './categories.js';

const A1_RE = /^\$?[A-Za-z]{1,3}\$?\d{1,7}$/;

/** 跑一个示例，返回 { value, steps, error }。 */
export function runExample(ex) {
  const sheets = ex.sheets
    ? ex.sheets.map((s) => new Sheet(s.name, s.cells ?? {}))
    : [new Sheet(ex.sheetName ?? 'Sheet1', ex.sheet ?? {})];
  const wb = new Workbook(sheets);
  const target = ex.cell ?? 'E1';
  const { r, c } = Sheet.parseA1(target);
  const engine = new Engine(wb);
  const hostSheet = ex.sheetName ?? sheets[0].name;
  const res = engine.evaluate(ex.formula, hostSheet, { trace: true, cell: { r, c } });
  return { ...res, target };
}

/** 实际值是否等于 expect。expect 可以是标量、二维数组、{ error: '#N/A' } 或 { volatile: true }。 */
export function matchesExpect(actual, expect) {
  if (expect && typeof expect === 'object' && !Array.isArray(expect)) {
    if ('volatile' in expect) return true; // TODAY / NOW / RAND 这类易变函数不比对结果
    if ('error' in expect) return isErr(actual) && actual.code === expect.error;
  }
  if (isErr(actual)) return false;
  if (expect === null) return actual === null;
  if (typeof expect === 'number') {
    return typeof actual === 'number'
      && Math.abs(actual - expect) <= 1e-9 * Math.max(1, Math.abs(expect));
  }
  if (typeof expect === 'boolean' || typeof expect === 'string') return actual === expect;
  if (Array.isArray(expect)) {
    if (!isArr(actual)) return false;
    if (actual.rowCount !== expect.length) return false;
    return expect.every((row, r) => Array.isArray(row)
      && row.length === actual.rows[r].length
      && row.every((v, c) => matchesExpect(actual.rows[r][c], v)));
  }
  return false;
}

const isNonEmptyString = (v) => typeof v === 'string' && v.trim().length > 0;

/** 校验单个函数条目，返回错误数组（空数组表示通过）。 */
export function validateEntry(entry, { file = '' } = {}) {
  const errors = [];
  const push = (msg) => errors.push(`${file}${entry?.name ? ` [${entry.name}]` : ''} ${msg}`.trim());
  const where = (i) => `${file} [${entry?.name ?? '?'}] 示例 #${i + 1}`;

  if (!entry || typeof entry !== 'object') {
    push('条目不是对象');
    return errors;
  }
  for (const field of ['name', 'cn', 'category', 'summary', 'syntax']) {
    if (!isNonEmptyString(entry[field])) push(`缺少字段 ${field}`);
  }
  if (!Array.isArray(entry.description) || entry.description.length === 0) push('description 必须是非空数组');
  if (!Array.isArray(entry.params)) push('params 必须是数组（零参数函数写空数组 []）');
  if (!Array.isArray(entry.examples) || entry.examples.length === 0) push('examples 必须是非空数组');

  if (isNonEmptyString(entry.name)) {
    if (!FUNCTIONS.has(entry.name.toUpperCase())) push(`引擎里没有实现 ${entry.name}`);
    if (!isNonEmptyString(entry.syntax) || !entry.syntax.toUpperCase().startsWith(`${entry.name.toUpperCase()}(`)) {
      push('syntax 必须以 函数名( 开头');
    }
    if (Array.isArray(entry.params) && entry.params.length === 0) {
      const bare = new RegExp(`^${entry.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\(\\s*\\)$`, 'i');
      if (!bare.test(entry.syntax ?? '')) push('零参数函数的 syntax 必须写成 函数名()，params 写 []');
    }
  }
  if (isNonEmptyString(entry.category) && !CATEGORY_BY_ID.has(entry.category)) {
    push(`未知分类 ${entry.category}`);
  }

  if (Array.isArray(entry.params)) {
    entry.params.forEach((p, i) => {
      if (!isNonEmptyString(p?.name)) push(`params[${i}] 缺少 name`);
      if (typeof p?.required !== 'boolean') push(`params[${i}] 缺少 required（true/false）`);
      if (!isNonEmptyString(p?.desc)) push(`params[${i}] 缺少 desc`);
      if (isNonEmptyString(p?.name) && isNonEmptyString(entry.syntax)
        && !entry.syntax.toLowerCase().includes(p.name.toLowerCase())) {
        push(`参数 ${p.name} 没有出现在 syntax 里`);
      }
    });
  }

  if (Array.isArray(entry.related)) {
    entry.related.forEach((r) => {
      if (!isNonEmptyString(r)) push('related 里出现了非字符串');
      else if (!FUNCTIONS.has(r.toUpperCase())) push(`related 里的 ${r} 在引擎中不存在`);
    });
  }

  if (Array.isArray(entry.examples)) {
    entry.examples.forEach((ex, i) => {
      if (!isNonEmptyString(ex?.title)) errors.push(`${where(i)} 缺少 title`);
      if (!isNonEmptyString(ex?.formula) || !ex.formula.startsWith('=')) {
        errors.push(`${where(i)} formula 必须以 = 开头`);
        return;
      }
      if (!ex.sheet && !ex.sheets) {
        errors.push(`${where(i)} 缺少 sheet 或 sheets`);
        return;
      }
      if (ex.cell !== undefined && !A1_RE.test(ex.cell)) {
        errors.push(`${where(i)} cell 不是合法地址：${ex.cell}`);
      }
      if (ex.sheet && ex.cell && Object.keys(ex.sheet).some((k) => k.toUpperCase() === ex.cell.toUpperCase())) {
        errors.push(`${where(i)} 公式单元格 ${ex.cell} 与数据区重叠，请换一个空单元格`);
      }
      if (!('expect' in ex)) {
        errors.push(`${where(i)} 缺少 expect`);
        return;
      }
      let res;
      try {
        res = runExample(ex);
      } catch (e) {
        errors.push(`${where(i)} 求值时抛出异常：${e.message}`);
        return;
      }
      if (res.error) {
        errors.push(`${where(i)} 公式无法解析：${res.error.message}`);
        return;
      }
      if (!matchesExpect(res.value, ex.expect)) {
        const got = isErr(res.value) ? res.value.code : isArr(res.value)
          ? JSON.stringify(res.value.rows)
          : JSON.stringify(res.value);
        const want = ex.expect && typeof ex.expect === 'object' && 'volatile' in ex.expect
          ? '（易变函数，不比对）'
          : JSON.stringify(ex.expect);
        errors.push(`${where(i)} 结果与 expect 不符：期望 ${want}，实际 ${got}`);
      }
      const steps = res.steps ?? [];
      if (steps.length < 2) errors.push(`${where(i)} 没有产生可播放的求值步骤`);
    });
  }

  return errors;
}

/** 校验整份数据。 */
export function validateDataset({ functions, scenarios = [] }) {
  const errors = [];
  const warnings = [];
  const seen = new Map();

  functions.forEach((entry, i) => {
    const file = entry?.__file ? `${entry.__file} ` : '';
    if (isNonEmptyString(entry?.name)) {
      const key = entry.name.toUpperCase();
      if (seen.has(key)) errors.push(`${file}[${entry.name}] 与 ${seen.get(key)} 重复`);
      else seen.set(key, file || `#${i + 1}`);
    }
    errors.push(...validateEntry(entry, { file }));
  });

  const names = new Set(functions.map((f) => String(f.name).toUpperCase()));
  functions.forEach((entry) => {
    (entry.related ?? []).forEach((r) => {
      if (!names.has(String(r).toUpperCase())) {
        warnings.push(`[${entry.name}] related 里的 ${r} 还没有文档条目`);
      }
    });
  });

  const scenarioIds = new Set();
  scenarios.forEach((s, i) => {
    const tag = `场景 #${i + 1}`;
    if (!isNonEmptyString(s?.id)) errors.push(`${tag} 缺少 id`);
    else if (scenarioIds.has(s.id)) errors.push(`${tag} id 重复：${s.id}`);
    else scenarioIds.add(s.id);
    for (const field of ['title', 'desc', 'recipe']) {
      if (!isNonEmptyString(s?.[field])) errors.push(`${tag} 缺少 ${field}`);
    }
    if (!Array.isArray(s?.keywords) || s.keywords.length === 0) errors.push(`${tag} 缺少 keywords`);
    if (!Array.isArray(s?.functions) || s.functions.length === 0) errors.push(`${tag} 缺少 functions`);
    else {
      s.functions.forEach((f) => {
        if (!FUNCTIONS.has(String(f).toUpperCase())) errors.push(`${tag} 引用了引擎里不存在的函数 ${f}`);
        else if (!names.has(String(f).toUpperCase())) warnings.push(`${tag} 引用的 ${f} 还没有文档条目`);
      });
    }
    if (s?.example) {
      const res = (() => {
        try {
          return runExample(s.example);
        } catch (e) {
          return { error: { message: e.message } };
        }
      })();
      if (res.error) errors.push(`${tag} 示例公式无法解析：${res.error.message}`);
      else if ('expect' in s.example && !matchesExpect(res.value, s.example.expect)) {
        errors.push(`${tag} 示例结果与 expect 不符`);
      }
    }
  });

  return {
    errors,
    warnings,
    stats: { functions: functions.length, examples: functions.reduce((a, f) => a + (f.examples?.length ?? 0), 0), scenarios: scenarios.length },
  };
}
