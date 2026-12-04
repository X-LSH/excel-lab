/**
 * 内容完整性测试：每个示例都由引擎实跑并与 expect 比对。
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { CATEGORIES, FUNCTIONS, SCENARIOS, FUNCTION_BY_NAME } from '../src/data/index.js';
import { validateDataset } from '../src/data/validate.js';
import { FUNCTIONS as ENGINE_FUNCTIONS } from '../src/core/functions/index.js';

test('全部函数文档与场景通过校验', () => {
  const { errors, stats } = validateDataset({ functions: FUNCTIONS, scenarios: SCENARIOS });
  assert.deepEqual(errors, [], errors.join('\n'));
  assert.ok(stats.functions >= 200, `只有 ${stats.functions} 个函数`);
  assert.ok(stats.examples >= 400, `只有 ${stats.examples} 个示例`);
  assert.ok(stats.scenarios >= 30, `只有 ${stats.scenarios} 个场景`);
});

test('引擎实现的每个函数都有文档', () => {
  const documented = new Set(FUNCTIONS.map((f) => String(f.name).toUpperCase()));
  const missing = [...ENGINE_FUNCTIONS.keys()].filter((n) => !documented.has(n));
  assert.deepEqual(missing, [], `缺少文档：${missing.join(' ')}`);
});

test('分类 id 唯一且被函数正确引用', () => {
  const ids = CATEGORIES.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const f of FUNCTIONS) {
    assert.ok(ids.includes(f.category), `${f.name} 的分类 ${f.category} 不存在`);
  }
});

test('每个分类都至少有一个函数', () => {
  for (const c of CATEGORIES) {
    const n = FUNCTIONS.filter((f) => f.category === c.id).length;
    assert.ok(n > 0, `分类 ${c.name} 是空的`);
  }
});

test('场景引用的函数都在文档里', () => {
  for (const s of SCENARIOS) {
    for (const name of s.functions) {
      assert.ok(FUNCTION_BY_NAME.has(String(name).toUpperCase()), `场景 ${s.id} 引用了未收录的 ${name}`);
    }
  }
});

test('函数条目字段完整', () => {
  for (const f of FUNCTIONS) {
    assert.ok(f.name && f.cn && f.summary && f.syntax, `${f.name} 基础字段缺失`);
    assert.ok(Array.isArray(f.description) && f.description.length > 0, `${f.name} 缺少详细说明`);
    assert.ok(Array.isArray(f.params), `${f.name} params 必须是数组`);
    assert.ok(Array.isArray(f.examples) && f.examples.length > 0, `${f.name} 缺少示例`);
  }
});
