/**
 * 引擎基础测试：词法、语法、运算符优先级、引用、错误传播。
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { Engine, Sheet, Workbook } from '../src/core/engine.js';
import { parseFormula } from '../src/core/parser.js';
import { ERR, isErr, isRef, describe, partsToSerial, serialToParts } from '../src/core/values.js';
import { formatValue } from '../src/core/format.js';

function wb(cells = {}) {
  return new Workbook([new Sheet('Sheet1', cells)]);
}

function ev(src, cells = {}, opts = {}) {
  const engine = new Engine(wb(cells));
  return engine.evaluate(src, 'Sheet1', opts).value;
}

test('四则运算与优先级', () => {
  assert.equal(ev('=1+2*3'), 7);
  assert.equal(ev('=(1+2)*3'), 9);
  assert.equal(ev('=2^3^2'), 64, '^ 是左结合');
  assert.equal(ev('=-2^2'), 4, '一元负号优先于 ^');
  assert.equal(ev('=2^-2'), 0.25);
  assert.equal(ev('=50%'), 0.5);
  assert.equal(ev('=-50%'), -0.5);
  assert.equal(ev('=10/4'), 2.5);
});

test('文本连接与比较', () => {
  assert.equal(ev('="a"&"b"'), 'ab');
  assert.equal(ev('=1&2'), '12');
  assert.equal(ev('="a"&1'), 'a1');
  assert.equal(ev('=1=1'), true);
  assert.equal(ev('="A"="a"'), true, '文本比较不区分大小写');
  assert.equal(ev('=1<"a"'), true, '数字小于文本');
  assert.equal(ev('=TRUE>1'), true, '逻辑值大于数字');
  assert.equal(ev('=1<>2'), true);
});

test('引用与区域', () => {
  const cells = { A1: 10, A2: 20, A3: 30, B1: 'x' };
  assert.equal(ev('=A1', cells), 10);
  assert.equal(ev('=SUM(A1:A3)', cells), 60);
  assert.equal(ev('=SUM(A1:A3)/3', cells), 20);
  assert.equal(ev('=$A$1+A2', cells), 30);
  assert.equal(ev('=B1&"!"', cells), 'x!');
  assert.equal(ev('=A1:A3', cells).rowCount, 3);
});

test('空单元格参与运算', () => {
  assert.equal(ev('=Z9+1', {}), 1, '空单元格当 0');
  assert.equal(ev('=Z9&""', {}), '');
  assert.equal(ev('=ISBLANK(Z9)', {}), true);
});

test('错误传播', () => {
  const v = ev('=1/0');
  assert.ok(isErr(v));
  assert.equal(v.code, ERR.DIV0);
  assert.ok(isErr(ev('=1/0+1')));
  assert.ok(isErr(ev('=SUM(A1:A2)', { A1: 1, A2: '=1/0' })));
  assert.equal(ev('=IFERROR(1/0,"坏了")'), '坏了');
  assert.equal(ev('=ISERROR(1/0)'), true);
  assert.equal(ev('=ISNA(NA())'), true);
});

test('解析错误给出位置', () => {
  const engine = new Engine(wb());
  const r = engine.evaluate('=1+', 'Sheet1');
  assert.ok(r.error, '应当报告解析错误');
  assert.equal(typeof r.error.pos, 'number');
  const r2 = engine.evaluate('=SUM(', 'Sheet1');
  assert.ok(r2.error);
  const r3 = engine.evaluate('="abc', 'Sheet1');
  assert.ok(r3.error, '未闭合字符串');
});

test('未知函数与名称', () => {
  assert.equal(ev('=NOSUCHFN(1)').code, ERR.NAME);
  assert.equal(ev('=UNDEFINEDNAME').code, ERR.NAME);
});

test('循环引用', () => {
  const engine = new Engine(new Workbook([new Sheet('Sheet1', { A1: '=B1+1', B1: '=A1+1' })]));
  const v = engine.cellValue('Sheet1', 0, 0);
  assert.ok(isErr(v));
  assert.equal(v.code, ERR.CYCLE);
});

test('跨表引用', () => {
  const engine = new Engine(new Workbook([
    new Sheet('数据', { A1: 5, A2: 7 }),
    new Sheet('汇总', { A1: '=SUM(数据!A1:A2)' }),
  ]));
  assert.equal(engine.cellValue('汇总', 0, 0), 12);
});

test('数组常量与广播', () => {
  const v = ev('={1,2;3,4}');
  assert.equal(v.rowCount, 2);
  assert.equal(v.at(1, 1), 4);
  const r = ev('=SUM({1,2,3}*2)');
  assert.equal(r, 12);
  const b = ev('=A1:A2*B1:B2', { A1: 2, A2: 3, B1: 4, B2: 5 });
  assert.equal(b.at(0, 0), 8);
  assert.equal(b.at(1, 0), 15);
});

test('函数名不会被误判成引用', () => {
  assert.equal(ev('=LOG10(100)'), 2);
  assert.equal(ev('=DEC2BIN(5)'), '101');
  assert.equal(ev('=SUM(A1:A2)', { A1: 1, A2: 2 }), 3);
});

test('整列整行引用', () => {
  const cells = { A1: 1, A2: 2, A3: 3, B1: 10 };
  assert.equal(ev('=SUM(A:A)', cells), 6);
  assert.equal(ev('=SUM(1:1)', cells), 11);
});

test('日期序列值', () => {
  assert.equal(partsToSerial(1900, 1, 1), 1);
  assert.equal(partsToSerial(1900, 2, 28), 59);
  assert.equal(partsToSerial(1900, 3, 1), 61, '1900-02-29 占用序列 60');
  assert.equal(partsToSerial(2024, 1, 1), 45292);
  const p = serialToParts(45292);
  assert.deepEqual([p.y, p.m, p.d], [2024, 1, 1]);
  assert.deepEqual([serialToParts(60).y, serialToParts(60).m, serialToParts(60).d], [1900, 2, 29]);
  assert.equal(partsToSerial(2024, 13, 1), partsToSerial(2025, 1, 1), '月份溢出进位');
});

test('数字格式', () => {
  assert.equal(formatValue(1234.5, '#,##0.00'), '1,234.50');
  assert.equal(formatValue(0.256, '0%'), '26%');
  assert.equal(formatValue(0.256, '0.0%'), '25.6%');
  assert.equal(formatValue(-5, '0.00'), '-5.00');
  assert.equal(formatValue(-5, '0.00;[Red]-0.00'), '-5.00');
  assert.equal(formatValue(45292, 'yyyy-mm-dd'), '2024-01-01');
  assert.equal(formatValue(45292, 'yyyy"年"m"月"d"日"'), '2024年1月1日');
  assert.equal(formatValue(1.005, '0.00'), '1.01', '四舍五入远离零');
  assert.equal(formatValue(1234.5678, '#,##0'), '1,235');
  assert.equal(formatValue(0, '0.00'), '0.00');
  assert.equal(formatValue('abc', '@'), 'abc');
  assert.equal(formatValue(45292, 'dddd'), '星期一');
});

test('求值轨迹可用于动画', () => {
  const engine = new Engine(wb({ A1: 10, A2: 20 }));
  const r = engine.evaluate('=SUM(A1:A2)*2', 'Sheet1');
  assert.ok(r.steps.length >= 3);
  assert.equal(r.steps.at(-1).kind, 'result');
  assert.equal(r.steps.at(-1).value, 60);
  const refStep = r.steps.find((s) => s.kind === 'ref');
  assert.ok(refStep, '应当有引用步骤');
  assert.ok(refStep.refs.length > 0, '引用步骤要带单元格信息');
  assert.ok(refStep.start < refStep.end, '步骤要带公式高亮区间');
  const mech = r.steps.find((s) => s.kind === 'mech');
  assert.ok(mech, 'SUM 应当产出机制步骤');
  assert.ok(mech.visual, '机制步骤要带视觉负载');
});

test('trace 关闭时不产生步骤', () => {
  const engine = new Engine(wb({ A1: 1 }));
  const r = engine.evaluate('=SUM(A1:A1)', 'Sheet1', { trace: false });
  assert.equal(r.steps.length, 0);
  assert.equal(r.value, 1);
});

test('describe 输出可读', () => {
  assert.equal(describe(1), '1');
  assert.equal(describe('a'), '"a"');
  assert.equal(describe(true), 'TRUE');
  assert.equal(describe(null), '（空）');
  assert.equal(parseFormula('=A1:B2').t, 'ref');
});
