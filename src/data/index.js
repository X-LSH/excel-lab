/**
 * 数据入口：聚合所有分类的函数文档与需求场景。
 */

import math from './functions/math.js';
import stat from './functions/stat.js';
import text from './functions/text.js';
import lookup from './functions/lookup.js';
import logic from './functions/logic.js';
import info from './functions/info.js';
import datetime from './functions/datetime.js';
import financial from './functions/financial.js';
import engineering from './functions/engineering.js';
import database from './functions/database.js';
import dynamic from './functions/dynamic.js';
import scenarios from './scenarios.js';
import { CATEGORIES, CATEGORY_BY_ID } from './categories.js';

export const FUNCTIONS = [
  ...math, ...stat, ...text, ...lookup, ...logic, ...info,
  ...datetime, ...financial, ...engineering, ...database, ...dynamic,
];

export const SCENARIOS = scenarios;
export { CATEGORIES, CATEGORY_BY_ID };

export const FUNCTION_BY_NAME = new Map(FUNCTIONS.map((f) => [String(f.name).toUpperCase(), f]));

export const SCENARIO_BY_ID = new Map(SCENARIOS.map((s) => [s.id, s]));

export function getFunction(name) {
  return FUNCTION_BY_NAME.get(String(name).toUpperCase()) ?? null;
}

export function functionsByCategory(categoryId) {
  return FUNCTIONS.filter((f) => f.category === categoryId);
}

export function countByCategory() {
  const counts = new Map();
  for (const f of FUNCTIONS) counts.set(f.category, (counts.get(f.category) ?? 0) + 1);
  return counts;
}

export function allTags() {
  const counts = new Map();
  for (const f of FUNCTIONS) {
    for (const tag of f.tags ?? []) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'));
}

/** 首页「常用函数」清单。 */
export const POPULAR = [
  'VLOOKUP', 'XLOOKUP', 'SUMIF', 'SUMIFS', 'COUNTIF', 'COUNTIFS', 'IF', 'IFS',
  'INDEX', 'MATCH', 'TEXTJOIN', 'CONCAT', 'LEFT', 'MID', 'TEXT', 'ROUND',
  'SUMPRODUCT', 'UNIQUE', 'FILTER', 'SORT', 'DATEDIF', 'EDATE', 'PMT', 'IFERROR',
].filter((n) => FUNCTION_BY_NAME.has(n));
