/**
 * 皮肤完整性测试。
 *
 * 皮肤靠 CSS 变量实现：每套皮肤是一个 `:root[data-theme="…"]` 变量块。
 * 漏定义一个变量不会报错，而是静默回退到 `:root`（深色）的值，
 * 结果就是「半深半浅」的怪界面——所以这里把变量集合对齐做成硬约束。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const stylesDir = join(root, 'styles');
const tokens = readFileSync(join(stylesDir, 'tokens.css'), 'utf8');

/** 取某个选择器块里定义的自定义属性名集合。 */
function blockProps(selector) {
  const at = tokens.indexOf(selector);
  assert.ok(at !== -1, `tokens.css 里找不到 ${selector}`);
  const open = tokens.indexOf('{', at);
  const close = tokens.indexOf('}', open);
  const body = tokens.slice(open + 1, close);
  return new Map([...body.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)].map((m) => [m[1], m[2].trim()]));
}

const base = blockProps(':root {');
const light = blockProps(':root[data-theme="light"]');
const excel = blockProps(':root[data-theme="excel"]');

const themeBlocks = [['light', light], ['excel', excel]];

test('每套皮肤都定义了与浅色完全相同的变量集合', () => {
  for (const [name, block] of themeBlocks) {
    const missing = [...light.keys()].filter((k) => !block.has(k));
    const extra = [...block.keys()].filter((k) => !light.has(k));
    assert.deepEqual(missing, [], `${name} 漏定义：${missing.join(' ')}`);
    assert.deepEqual(extra, [], `${name} 多定义：${extra.join(' ')}`);
  }
});

test('皮肤用到的变量都在基础块里有兜底值', () => {
  const allCss = readdirSync(stylesDir)
    .filter((f) => f.endsWith('.css'))
    .map((f) => readFileSync(join(stylesDir, f), 'utf8'))
    .join('\n');
  const used = new Set([...allCss.matchAll(/var\(\s*(--[a-z0-9-]+)/gi)].map((m) => m[1]));
  const undefinedVars = [...used].filter((v) => !base.has(v));
  assert.deepEqual(undefinedVars, [], `未定义就使用：${undefinedVars.join(' ')}`);
});

test('每套皮肤都声明了 color-scheme（表单控件与滚动条要跟随）', () => {
  for (const [name, block] of themeBlocks) {
    const body = tokens.slice(tokens.indexOf(`[data-theme="${name}"]`));
    assert.ok(/color-scheme:\s*(light|dark)/.test(body.slice(0, body.indexOf('}'))), `${name} 缺少 color-scheme`);
  }
});

test('三套皮肤的主色互不相同（否则新皮肤和旧的撞色）', () => {
  const accents = [base.get('--accent'), light.get('--accent'), excel.get('--accent')];
  assert.equal(new Set(accents).size, 3, `主色重复：${accents.join(' / ')}`);
});

test('Excel 绿的「命中」与「结果」必须不同色', () => {
  // 主色变成绿色后，命中色若仍是绿色就会和结果色混在一起
  assert.notEqual(excel.get('--match'), excel.get('--result'));
});

test('皮肤文字对比度达标（正文 / 次要 / 弱化文字 ≥ 4.5:1）', () => {
  const lum = (hex) => {
    const m = /^#([0-9a-f]{6})$/i.exec(hex);
    assert.ok(m, `不是 6 位十六进制颜色：${hex}`);
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };

  // 基础块（深色）也要一起检查，不能只查新皮肤
  for (const [name, block] of [['dark', base], ...themeBlocks]) {
    const bg = block.get('--bg');
    for (const key of ['--text', '--text-dim', '--text-faint']) {
      const r = ratio(block.get(key), bg);
      assert.ok(r >= 4.5, `${name} ${key} 对背景对比度只有 ${r.toFixed(2)}:1`);
    }
  }
});
