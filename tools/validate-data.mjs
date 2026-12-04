#!/usr/bin/env node
/**
 * 内容校验命令行。
 *
 *   node tools/validate-data.mjs                      校验全部数据文件
 *   node tools/validate-data.mjs src/data/functions/text.js   只校验指定文件
 *
 * 每个示例都会被真实求值并与 expect 比对，所以「文档写错公式」会被立刻拦下。
 */

import { readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { validateDataset } from '../src/data/validate.js';
import { FUNCTIONS } from '../src/core/functions/index.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fnDir = resolve(root, 'src/data/functions');
const fileArgs = process.argv.slice(2).filter((a) => !a.startsWith('--'));

const targets = fileArgs.length
  ? fileArgs.map((f) => resolve(process.cwd(), f)).filter((f) => !f.endsWith('scenarios.js'))
  : readdirSync(fnDir)
    .filter((f) => f.endsWith('.js') && !f.startsWith('_'))
    .map((f) => resolve(fnDir, f));

const entries = [];
const loadErrors = [];

for (const file of targets) {
  const short = file.split(/[\\/]/).pop();
  try {
    const mod = await import(pathToFileURL(file).href);
    const list = mod.default ?? mod.FUNCTIONS_DATA;
    if (!Array.isArray(list)) {
      loadErrors.push(`${short}: default export 必须是数组`);
      continue;
    }
    list.forEach((e) => entries.push({ ...e, __file: short }));
  } catch (e) {
    loadErrors.push(`${short}: 导入失败 —— ${e.message}`);
  }
}

let scenarios = [];
const wantsScenarios = !fileArgs.length || fileArgs.some((f) => f.endsWith('scenarios.js'));
if (wantsScenarios) {
  try {
    const mod = await import(pathToFileURL(resolve(root, 'src/data/scenarios.js')).href);
    scenarios = mod.default ?? mod.SCENARIOS ?? [];
  } catch (e) {
    loadErrors.push(`scenarios.js: 导入失败 —— ${e.message}`);
  }
}

const { errors, warnings, stats } = validateDataset({ functions: entries, scenarios });
const allErrors = [...loadErrors, ...errors];

const documented = new Set(entries.map((e) => String(e.name).toUpperCase()));
const missing = [...FUNCTIONS.keys()].filter((n) => !documented.has(n));

console.log(`已校验 ${stats.functions} 个函数、${stats.examples} 个示例、${stats.scenarios} 个场景`);
if (!fileArgs.length) console.log(`引擎共 ${FUNCTIONS.size} 个函数名，尚无文档的：${missing.length} 个`);

if (warnings.length) {
  console.log(`\n提示 ${warnings.length} 条：`);
  warnings.slice(0, 40).forEach((w) => console.log(`  · ${w}`));
  if (warnings.length > 40) console.log(`  … 其余 ${warnings.length - 40} 条省略`);
}

if (allErrors.length) {
  console.error(`\n错误 ${allErrors.length} 条：`);
  allErrors.forEach((e) => console.error(`  ✗ ${e}`));
  process.exit(1);
}

console.log('\n全部通过');
