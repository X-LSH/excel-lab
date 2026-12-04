/**
 * 搜索：同时检索函数与需求场景。
 *
 * 目标是「知道想做什么，但不知道该用哪个函数」时能一次查到。
 * 多关键词按「与」处理；每个关键词取它命中的最高分字段，再求和。
 */

import { CATEGORY_BY_ID } from '../data/categories.js';

const norm = (s) => String(s ?? '').toLowerCase();

function scoreToken(entry, token) {
  let best = 0;
  const hit = (value, exact, prefix, contains) => {
    if (value === undefined || value === null) return;
    const v = norm(value);
    if (!v) return;
    if (v === token) best = Math.max(best, exact);
    else if (v.startsWith(token)) best = Math.max(best, prefix);
    else if (v.includes(token)) best = Math.max(best, contains);
  };

  hit(entry.name, 100, 82, 62);
  hit(entry.cn, 92, 70, 55);
  for (const a of entry.aliases ?? []) hit(a, 72, 55, 45);
  for (const t of entry.tags ?? []) hit(t, 42, 34, 30);
  hit(entry.py, 80, 65, 50);
  hit(entry.categoryName, 30, 26, 24);
  hit(entry.summary, 26, 26, 24);
  for (const d of entry.description ?? []) hit(d, 16, 16, 14);
  for (const p of entry.params ?? []) {
    hit(p.name, 22, 20, 18);
    hit(p.desc, 12, 12, 10);
  }
  hit(entry.syntax, 18, 18, 15);
  return best;
}

function scoreScenario(scenario, token) {
  let best = 0;
  const hit = (value, exact, prefix, contains) => {
    if (value === undefined || value === null) return;
    const v = norm(value);
    if (!v) return;
    if (v === token) best = Math.max(best, exact);
    else if (v.startsWith(token)) best = Math.max(best, prefix);
    else if (v.includes(token)) best = Math.max(best, contains);
  };
  hit(scenario.title, 96, 78, 62);
  for (const k of scenario.keywords ?? []) hit(k, 74, 60, 46);
  hit(scenario.desc, 28, 28, 24);
  for (const f of scenario.functions ?? []) hit(f, 34, 30, 26);
  return best;
}

export function tokenizeQuery(query) {
  return String(query ?? '')
    .toLowerCase()
    .split(/[\s,，、；;]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

export function buildIndex(functions) {
  return functions.map((f) => ({
    ...f,
    categoryName: CATEGORY_BY_ID.get(f.category)?.name ?? '',
  }));
}

/**
 * @returns {{ functions: Array, scenarios: Array, tokens: string[] }}
 */
export function search(query, { functions, scenarios = [], limit = 1000 } = {}) {
  const tokens = tokenizeQuery(query);
  if (!tokens.length) {
    return { functions: functions.slice(0, limit), scenarios: scenarios.slice(0, limit), tokens };
  }

  const fnHits = [];
  for (const entry of functions) {
    let total = 0;
    let ok = true;
    for (const tk of tokens) {
      const s = scoreToken(entry, tk);
      if (s === 0) {
        ok = false;
        break;
      }
      total += s;
    }
    if (ok) fnHits.push({ entry, score: total });
  }

  const scHits = [];
  for (const scenario of scenarios) {
    let total = 0;
    let ok = true;
    for (const tk of tokens) {
      const s = scoreScenario(scenario, tk);
      if (s === 0) {
        ok = false;
        break;
      }
      total += s;
    }
    if (ok) scHits.push({ entry: scenario, score: total + 4 });
  }

  const byScore = (a, b) => b.score - a.score || String(a.entry.name ?? a.entry.title).localeCompare(String(b.entry.name ?? b.entry.title));
  scHits.sort(byScore);

  // 用户搜的是「需求」而不是函数名：命中场景时，把它推荐的函数也一并带出来
  const byName = new Map(functions.map((f) => [String(f.name).toUpperCase(), f]));
  const already = new Set(fnHits.map((h) => String(h.entry.name).toUpperCase()));
  for (const hit of scHits.slice(0, 3)) {
    for (const name of hit.entry.functions ?? []) {
      const key = String(name).toUpperCase();
      const fn = byName.get(key);
      if (!fn || already.has(key)) continue;
      already.add(key);
      fnHits.push({ entry: fn, score: Math.round(hit.score * 0.5) });
    }
  }

  return {
    functions: fnHits.sort(byScore).slice(0, limit).map((x) => x.entry),
    scenarios: scHits.slice(0, limit).map((x) => x.entry),
    tokens,
  };
}
