/**
 * 搜索测试：验证「知道想做什么，但不知道函数名」时能查到。
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { buildIndex, search, tokenizeQuery } from '../src/ui/search.js';
import { FUNCTIONS, SCENARIOS } from '../src/data/index.js';

const index = buildIndex(FUNCTIONS);

test('分词：按空白与中英文标点切分', () => {
  assert.deepEqual(tokenizeQuery('  求和  VLOOKUP '), ['求和', 'vlookup']);
  assert.deepEqual(tokenizeQuery('按地区，汇总'), ['按地区', '汇总']);
  assert.deepEqual(tokenizeQuery(''), []);
});

test('英文函数名精确匹配排第一', () => {
  const r = search('vlookup', { functions: index, scenarios: SCENARIOS });
  assert.ok(r.functions.length > 0);
  assert.equal(r.functions[0].name, 'VLOOKUP');
});

test('中文名能查到', () => {
  const r = search('条件求和', { functions: index, scenarios: SCENARIOS });
  const names = r.functions.map((f) => f.name);
  assert.ok(names.includes('SUMIF'), `结果里没有 SUMIF：${names.slice(0, 8).join(',')}`);
});

test('直接描述需求能查到场景', () => {
  const r = search('按地区汇总', { functions: index, scenarios: SCENARIOS });
  assert.ok(r.scenarios.length > 0, '应当命中需求场景');
  assert.ok(r.functions.length > 0, '也应当给出候选函数');
});

test('多关键词是与关系', () => {
  // 其中一个词不存在时，不应该有任何结果
  const none = search('文本 zzzz不存在', { functions: index, scenarios: SCENARIOS });
  assert.equal(none.functions.length, 0);
  assert.equal(none.scenarios.length, 0);

  const r = search('文本 截取', { functions: index, scenarios: SCENARIOS });
  assert.ok(r.functions.length > 0);
  const names = r.functions.map((f) => f.name);
  assert.ok(
    names.some((n) => ['LEFT', 'RIGHT', 'MID', 'TEXTSPLIT', 'TEXTBEFORE', 'TEXTAFTER'].includes(n)),
    `应当命中截取类函数：${names.slice(0, 8).join(',')}`,
  );
});

test('命中场景时把推荐函数一并带出', () => {
  const r = search('按地区汇总', { functions: index, scenarios: SCENARIOS });
  assert.ok(r.scenarios.length > 0, '应当命中需求场景');
  const names = r.functions.map((f) => f.name);
  assert.ok(names.includes('SUMIF') || names.includes('SUMIFS'), `应当带出 SUMIF/SUMIFS：${names.slice(0, 8).join(',')}`);
});

test('空查询返回全部', () => {
  const r = search('', { functions: index, scenarios: SCENARIOS });
  assert.equal(r.functions.length, index.length);
});

test('搜不到时返回空而不是报错', () => {
  const r = search('zzzz不存在的词', { functions: index, scenarios: SCENARIOS });
  assert.equal(r.functions.length, 0);
  assert.equal(r.scenarios.length, 0);
});

test('按参数名也能查到', () => {
  const r = search('lookup_value', { functions: index, scenarios: SCENARIOS });
  assert.ok(r.functions.some((f) => f.name === 'VLOOKUP'), '应当通过参数名命中 VLOOKUP');
});
