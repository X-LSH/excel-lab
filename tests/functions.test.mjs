/**
 * 函数语义测试。期望值按 Excel 的实际行为写，不是按 JS 直觉写。
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { Engine, Sheet, Workbook } from '../src/core/engine.js';
import { ERR, isErr, isArr, partsToSerial } from '../src/core/values.js';

function ev(src, cells = {}, opts = {}) {
  const engine = new Engine(new Workbook([new Sheet('Sheet1', cells)]));
  return engine.evaluate(src, 'Sheet1', opts).value;
}

function stepsOf(src, cells = {}) {
  const engine = new Engine(new Workbook([new Sheet('Sheet1', cells)]));
  return engine.evaluate(src, 'Sheet1').steps;
}

const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

const SALES = {
  A1: '地区', B1: '产品', C1: '销量',
  A2: '华北', B2: '苹果', C2: 120,
  A3: '华南', B3: '香蕉', C3: 80,
  A4: '华北', B4: '香蕉', C4: 200,
  A5: '华东', B5: '苹果', C5: 60,
};

test('SUM 家族', () => {
  assert.equal(ev('=SUM(1,2,3)'), 6);
  assert.equal(ev('=SUM(A1:A3)', { A1: 1, A2: 2, A3: 3 }), 6);
  assert.equal(ev('=SUM(A1:A3)', { A1: 1, A2: 'x', A3: 3 }), 4, '区域里的文本被忽略');
  assert.equal(ev('=SUM(A1:A3)', { A1: 1, A2: true, A3: 3 }), 4, '区域里的逻辑值被忽略');
  assert.equal(ev('=SUM("5",TRUE)', {}), 6, '直接参数会强制转换');
  assert.equal(ev('=SUMIF(A2:A5,"华北",C2:C5)', SALES), 320);
  assert.equal(ev('=SUMIF(C2:C5,">100")', SALES), 320, '省略 sum_range 时对条件区域求和');
  assert.equal(ev('=SUMIFS(C2:C5,A2:A5,"华北",B2:B5,"香蕉")', SALES), 200);
  assert.equal(ev('=SUMPRODUCT(A1:A3,B1:B3)', { A1: 1, A2: 2, A3: 3, B1: 4, B2: 5, B3: 6 }), 32);
});

test('COUNT 家族与条件', () => {
  const cells = { A1: 10, A2: 'x', A3: true, A4: null, A5: 20 };
  assert.equal(ev('=COUNT(A1:A5)', cells), 2);
  assert.equal(ev('=COUNTA(A1:A5)', cells), 4);
  assert.equal(ev('=COUNTBLANK(A1:A5)', cells), 1);
  assert.equal(ev('=COUNTIF(C2:C5,">100")', SALES), 2);
  assert.equal(ev('=COUNTIF(A2:A5,"华北")', SALES), 2);
  assert.equal(ev('=COUNTIF(A2:A5,"*北")', SALES), 2, '通配符');
  assert.equal(ev('=COUNTIF(A2:A5,"<>华北")', SALES), 2);
  assert.equal(ev('=COUNTIFS(A2:A5,"华北",C2:C5,">150")', SALES), 1);
  assert.equal(ev('=AVERAGEIF(C2:C5,">100")', SALES), 160);
  assert.equal(ev('=MAXIFS(C2:C5,A2:A5,"华北")', SALES), 200);
  assert.equal(ev('=MINIFS(C2:C5,A2:A5,"华北")', SALES), 120);
});

test('统计函数', () => {
  const cells = { A1: 5, A2: 3, A3: 9, A4: 3 };
  assert.equal(ev('=AVERAGE(A1:A4)', cells), 5);
  assert.equal(ev('=MEDIAN(A1:A4)', cells), 4);
  assert.equal(ev('=MEDIAN(A1:A3)', cells), 5);
  assert.equal(ev('=MODE(A1:A4)', cells), 3);
  assert.equal(ev('=LARGE(A1:A4,2)', cells), 5);
  assert.equal(ev('=SMALL(A1:A4,1)', cells), 3);
  assert.equal(ev('=RANK(9,A1:A4)', cells), 1);
  assert.equal(ev('=RANK(3,A1:A4)', cells), 3, '并列都排第 3');
  assert.equal(ev('=RANK(3,A1:A4,1)', cells), 1, '升序排名');
  assert.equal(ev('=RANK.AVG(3,A1:A4)', cells), 3.5, '并列取平均位次 (3+4)/2');
  assert.ok(near(ev('=STDEV.S(A1:A4)', cells), 2.8284271247461903));
  assert.ok(near(ev('=STDEV.P(A1:A4)', cells), 2.449489742783178));
  assert.ok(near(ev('=VAR.S(A1:A4)', cells), 8));
  assert.equal(ev('=PERCENTILE.INC(A1:A4,0.5)', cells), 4);
  assert.equal(ev('=QUARTILE.INC(A1:A4,1)', cells), 3);
  assert.equal(ev('=SUBTOTAL(9,A1:A4)', cells), 20);
  assert.equal(ev('=SUBTOTAL(1,A1:A4)', cells), 5);
  assert.ok(near(ev('=CORREL(A1:A4,B1:B4)', { A1: 1, A2: 2, A3: 3, A4: 4, B1: 2, B2: 4, B3: 6, B4: 8 }), 1), '完全正相关');
  assert.ok(near(ev('=CORREL(A1:A4,B1:B4)', { ...cells, B1: 1, B2: 2, B3: 3, B4: 4 }), 0), '无相关');
});

test('数学函数', () => {
  assert.equal(ev('=ROUND(2.5,0)'), 3);
  assert.equal(ev('=ROUND(-2.5,0)'), -3, '远离零舍入');
  assert.equal(ev('=ROUND(1.005,2)'), 1.01);
  assert.equal(ev('=ROUNDUP(1.001,2)'), 1.01);
  assert.equal(ev('=ROUNDDOWN(1.009,2)'), 1);
  assert.equal(ev('=INT(-1.5)'), -2);
  assert.equal(ev('=TRUNC(-1.5)'), -1);
  assert.equal(ev('=MOD(-3,2)'), 1, '符号跟随除数');
  assert.equal(ev('=MOD(3,-2)'), -1);
  assert.equal(ev('=QUOTIENT(7,2)'), 3);
  assert.equal(ev('=CEILING(4.2,1)'), 5);
  assert.equal(ev('=FLOOR(4.8,1)'), 4);
  assert.equal(ev('=CEILING(-4.2,-1)'), -5);
  assert.equal(ev('=FLOOR(-4.2,-1)'), -4);
  assert.equal(ev('=CEILING.MATH(-4.2)'), -4);
  assert.equal(ev('=CEILING.MATH(-4.2,1,1)'), -5);
  assert.equal(ev('=FLOOR.MATH(-4.2)'), -5);
  assert.equal(ev('=EVEN(3)'), 4);
  assert.equal(ev('=ODD(2)'), 3);
  assert.equal(ev('=GCD(24,36)'), 12);
  assert.equal(ev('=LCM(4,6)'), 12);
  assert.equal(ev('=FACT(5)'), 120);
  assert.equal(ev('=COMBIN(5,2)'), 10);
  assert.equal(ev('=POWER(2,10)'), 1024);
  assert.equal(ev('=SQRT(16)'), 4);
  assert.equal(ev('=SQRT(-1)').code, ERR.NUM);
  assert.equal(ev('=LOG(8,2)'), 3);
  assert.equal(ev('=LOG10(1000)'), 3);
  assert.equal(ev('=MROUND(10,3)'), 9);
  assert.equal(ev('=SUMPRODUCT(A1:A3)', { A1: 1, A2: 2, A3: 3 }), 6);
});

test('文本函数', () => {
  assert.equal(ev('=LEFT("Hello",2)'), 'He');
  assert.equal(ev('=RIGHT("Hello",2)'), 'lo');
  assert.equal(ev('=MID("Hello",2,3)'), 'ell');
  assert.equal(ev('=LEN("你好")'), 2);
  assert.equal(ev('=TRIM("  a   b  ")'), 'a b');
  assert.equal(ev('=FIND("l","Hello")'), 3);
  assert.equal(ev('=FIND("L","Hello")').code, ERR.VALUE, 'FIND 区分大小写');
  assert.equal(ev('=SEARCH("L","Hello")'), 3, 'SEARCH 不区分大小写');
  assert.equal(ev('=SUBSTITUTE("a-b-c","-","+")'), 'a+b+c');
  assert.equal(ev('=SUBSTITUTE("a-b-c","-","+",2)'), 'a-b+c');
  assert.equal(ev('=REPLACE("abcdef",2,3,"XY")'), 'aXYef');
  assert.equal(ev('=UPPER("abc")'), 'ABC');
  assert.equal(ev('=PROPER("hello world")'), 'Hello World');
  assert.equal(ev('=EXACT("a","A")'), false);
  assert.equal(ev('=REPT("ab",3)'), 'ababab');
  assert.equal(ev('=TEXT(1234.5,"#,##0.00")'), '1,234.50');
  assert.equal(ev('=VALUE("12.5")'), 12.5);
  assert.equal(ev('=CONCAT("a","b","c")'), 'abc');
  assert.equal(ev('=CONCAT(A1:A3)', { A1: 'x', A2: 'y', A3: 'z' }), 'xyz');
  assert.equal(ev('=TEXTJOIN("-",TRUE,A1:A4)', { A1: 'a', A2: '', A3: 'c', A4: 'd' }), 'a-c-d');
  assert.equal(ev('=TEXTJOIN("-",FALSE,A1:A4)', { A1: 'a', A2: '', A3: 'c', A4: 'd' }), 'a--c-d');
  assert.equal(ev('=TEXTBEFORE("a-b-c","-")'), 'a');
  assert.equal(ev('=TEXTAFTER("a-b-c","-",2)'), 'c');
  assert.equal(ev('=CHAR(65)'), 'A');
  assert.equal(ev('=CODE("A")'), 65);
  const split = ev('=TEXTSPLIT("a,b,c",",")');
  assert.ok(isArr(split));
  assert.deepEqual(split.rows, [['a', 'b', 'c']]);
});

test('逻辑与信息函数', () => {
  assert.equal(ev('=IF(1>0,"是","否")'), '是');
  assert.equal(ev('=IF(FALSE,1,2)'), 2);
  assert.equal(ev('=IF(TRUE,)'), 0, '省略分支返回 0');
  assert.equal(ev('=IFS(FALSE,1,TRUE,2)'), 2);
  assert.equal(ev('=IFS(FALSE,1)').code, ERR.NA);
  assert.equal(ev('=AND(TRUE,TRUE)'), true);
  assert.equal(ev('=AND(TRUE,FALSE)'), false);
  assert.equal(ev('=OR(FALSE,TRUE)'), true);
  assert.equal(ev('=NOT(TRUE)'), false);
  assert.equal(ev('=XOR(TRUE,TRUE)'), false);
  assert.equal(ev('=IFERROR(1/0,"x")'), 'x');
  assert.equal(ev('=IFNA(NA(),"x")'), 'x');
  assert.equal(ev('=IFNA(1/0,"x")').code, ERR.DIV0, 'IFNA 只拦 #N/A');
  assert.equal(ev('=SWITCH(2,1,"一",2,"二","其他")'), '二');
  assert.equal(ev('=SWITCH(9,1,"一",2,"二","其他")'), '其他');
  assert.equal(ev('=ISNUMBER(1)'), true);
  assert.equal(ev('=ISTEXT("a")'), true);
  assert.equal(ev('=ISBLANK(Z1)'), true);
  assert.equal(ev('=TYPE("a")'), 2);
  assert.equal(ev('=ERROR.TYPE(1/0)'), 2);
  assert.equal(ev('=N(TRUE)'), 1);
  assert.equal(ev('=T(123)'), '');
});

test('LET 与惰性求值', () => {
  assert.equal(ev('=LET(x,5,y,3,x*y)'), 15);
  assert.equal(ev('=LET(x,5,x+1)'), 6);
  assert.equal(ev('=LET(x,1,x,2,x)'), 2, '同名后者覆盖');
  assert.equal(ev('=IF(TRUE,1,1/0)'), 1, '未选中分支不求值');
  assert.equal(ev('=IFERROR(1/0,LEN("abc"))'), 3);
  assert.equal(ev('=LET(r,A1:A3,SUM(r)*2)', { A1: 1, A2: 2, A3: 3 }), 12);
});

test('查找函数', () => {
  const table = {
    A1: '姓名', B1: '部门', C1: '工资',
    A2: '张三', B2: '销售', C2: 8500,
    A3: '李四', B3: '技术', C3: 12000,
    A4: '王五', B4: '销售', C4: 6800,
  };
  assert.equal(ev('=VLOOKUP("李四",A2:C4,3,FALSE)', table), 12000);
  assert.equal(ev('=VLOOKUP("李四",A2:C4,2,FALSE)', table), '技术');
  assert.equal(ev('=VLOOKUP("赵六",A2:C4,2,FALSE)', table).code, ERR.NA);
  assert.equal(ev('=VLOOKUP("李四",A2:C4,5,FALSE)', table).code, ERR.REF);
  assert.equal(ev('=VLOOKUP("李*",A2:C4,3,FALSE)', table), 12000, '精确匹配支持通配符');
  assert.equal(ev('=HLOOKUP("部门",A1:C4,3,FALSE)', table), '技术');
  assert.equal(ev('=MATCH("王五",A2:A4,0)', table), 3);
  assert.equal(ev('=MATCH("赵六",A2:A4,0)', table).code, ERR.NA);
  assert.equal(ev('=INDEX(A2:C4,2,3)', table), 12000);
  assert.equal(ev('=INDEX(A2:A4,3)', table), '王五');
  assert.equal(ev('=INDEX(C2:C4,MATCH("王五",A2:A4,0))', table), 6800);
  assert.equal(ev('=XLOOKUP("李四",A2:A4,C2:C4)', table), 12000);
  assert.equal(ev('=XLOOKUP("赵六",A2:A4,C2:C4,"没有")', table), '没有');
  assert.equal(ev('=XLOOKUP("李四",A2:A4,B2:C4)', table).rows[0].length, 2, '返回整行');
  assert.equal(ev('=XMATCH("王五",A2:A4)', table), 3);
  assert.equal(ev('=CHOOSE(2,"a","b","c")'), 'b');
  assert.equal(ev('=OFFSET(A1,1,2)', table), 8500);
  assert.equal(ev('=INDIRECT("C3")', table), 12000);
  assert.equal(ev('=ROWS(A2:C4)', table), 3);
  assert.equal(ev('=COLUMNS(A2:C4)', table), 3);
  assert.equal(ev('=ROW(C5)'), 5);
  assert.equal(ev('=COLUMN(C5)'), 3);
  assert.equal(ev('=ADDRESS(2,3)'), '$C$2');
  assert.equal(ev('=ADDRESS(2,3,4)'), 'C2');
  const t = ev('=TRANSPOSE(A1:B2)', { A1: 1, A2: 2, B1: 3, B2: 4 });
  assert.deepEqual(t.rows, [[1, 2], [3, 4]]);
});

test('VLOOKUP 近似匹配', () => {
  const cells = { A1: 0, B1: '零', A2: 10, B2: '十', A3: 20, B3: '二十', A4: 30, B4: '三十' };
  assert.equal(ev('=VLOOKUP(25,A1:B4,2,TRUE)', cells), '二十');
  assert.equal(ev('=VLOOKUP(30,A1:B4,2,TRUE)', cells), '三十');
  assert.equal(ev('=VLOOKUP(5,A1:B4,2,TRUE)', cells), '零');
  assert.equal(ev('=VLOOKUP(-1,A1:B4,2,TRUE)', cells).code, ERR.NA);
  assert.equal(ev('=LOOKUP(25,A1:A4,B1:B4)', cells), '二十');
});

test('动态数组函数', () => {
  const cells = { A1: 3, A2: 1, A3: 3, A4: 2 };
  const sorted = ev('=SORT(A1:A4)', cells);
  assert.deepEqual(sorted.rows.flat(), [1, 2, 3, 3]);
  const desc = ev('=SORT(A1:A4,1,-1)', cells);
  assert.deepEqual(desc.rows.flat(), [3, 3, 2, 1]);
  const uniq = ev('=UNIQUE(A1:A4)', cells);
  assert.deepEqual(uniq.rows.flat(), [3, 1, 2]);
  const once = ev('=UNIQUE(A1:A4,FALSE,TRUE)', cells);
  assert.deepEqual(once.rows.flat(), [1, 2]);
  const filtered = ev('=FILTER(A1:A4,A1:A4>2)', cells);
  assert.deepEqual(filtered.rows.flat(), [3, 3]);
  assert.equal(ev('=FILTER(A1:A4,A1:A4>9,"无")', cells), '无');
  const seq = ev('=SEQUENCE(2,3,10,5)');
  assert.deepEqual(seq.rows, [[10, 15, 20], [25, 30, 35]]);
  assert.deepEqual(ev('=TAKE(A1:A4,2)', cells).rows.flat(), [3, 1]);
  assert.deepEqual(ev('=DROP(A1:A4,-2)', cells).rows.flat(), [3, 1]);
  assert.deepEqual(ev('=VSTACK(A1:A2,A3:A4)', cells).rows.flat(), [3, 1, 3, 2]);
  assert.deepEqual(ev('=HSTACK(A1:A2,A3:A4)', cells).rows, [[3, 3], [1, 2]]);
  assert.deepEqual(ev('=TOCOL(A1:A4)', cells).rows.flat(), [3, 1, 3, 2]);
  assert.deepEqual(ev('=CHOOSEROWS(A1:A4,2,4)', cells).rows.flat(), [1, 2]);
});

test('日期函数', () => {
  const d = partsToSerial(2024, 1, 15);
  assert.equal(ev('=YEAR(A1)', { A1: d }), 2024);
  assert.equal(ev('=MONTH(A1)', { A1: d }), 1);
  assert.equal(ev('=DAY(A1)', { A1: d }), 15);
  assert.equal(ev('=DATE(2024,1,15)'), d);
  assert.equal(ev('=DATE(2024,13,1)'), partsToSerial(2025, 1, 1));
  assert.equal(ev('=EDATE(A1,2)', { A1: d }), partsToSerial(2024, 3, 15));
  assert.equal(ev('=EOMONTH(A1,0)', { A1: d }), partsToSerial(2024, 1, 31));
  assert.equal(ev('=EOMONTH(A1,1)', { A1: d }), partsToSerial(2024, 2, 29), '2024 是闰年');
  assert.equal(ev('=DATEDIF(A1,A2,"Y")', { A1: partsToSerial(2020, 1, 1), A2: partsToSerial(2024, 1, 1) }), 4);
  assert.equal(ev('=DATEDIF(A1,A2,"M")', { A1: partsToSerial(2024, 1, 1), A2: partsToSerial(2024, 3, 15) }), 2);
  assert.equal(ev('=DATEDIF(A1,A2,"D")', { A1: partsToSerial(2024, 1, 1), A2: partsToSerial(2024, 1, 15) }), 14);
  assert.equal(ev('=DATEDIF(A1,A2,"MD")', { A1: partsToSerial(2024, 1, 20), A2: partsToSerial(2024, 3, 5) }), 14);
  assert.equal(ev('=DATEDIF(A1,A2,"MD")', { A1: partsToSerial(2024, 1, 31), A2: partsToSerial(2024, 3, 1) }), 1, 'Excel 不会给出负数');
  assert.equal(ev('=DATEDIF(A1,A2,"YM")', { A1: partsToSerial(2023, 6, 1), A2: partsToSerial(2024, 3, 5) }), 9);
  assert.equal(ev('=DATEDIF(A1,A2,"YD")', { A1: partsToSerial(2024, 1, 20), A2: partsToSerial(2024, 3, 5) }), 45);
  assert.equal(ev('=WEEKDAY(A1)', { A1: partsToSerial(2024, 1, 1) }), 2, '2024-01-01 是周一');
  assert.equal(ev('=WEEKDAY(A1,2)', { A1: partsToSerial(2024, 1, 1) }), 1);
  assert.equal(ev('=ISOWEEKNUM(A1)', { A1: partsToSerial(2024, 1, 1) }), 1);
  assert.equal(ev('=NETWORKDAYS(A1,A2)', { A1: partsToSerial(2024, 1, 1), A2: partsToSerial(2024, 1, 7) }), 5);
  assert.equal(ev('=WORKDAY(A1,5)', { A1: partsToSerial(2024, 1, 1) }), partsToSerial(2024, 1, 8));
  assert.equal(ev('=DAYS(A2,A1)', { A1: partsToSerial(2024, 1, 1), A2: partsToSerial(2024, 1, 11) }), 10);
  assert.equal(ev('=DATEVALUE("2024-01-15")'), d);
  assert.equal(ev('=TIMEVALUE("12:00")'), 0.5);
  assert.equal(ev('=DAYS360(A1,A2)', { A1: partsToSerial(2024, 1, 1), A2: partsToSerial(2024, 3, 1) }), 60);
  assert.ok(near(ev('=YEARFRAC(A1,A2,3)', { A1: partsToSerial(2024, 1, 1), A2: partsToSerial(2025, 1, 1) }), 366 / 365, 1e-9), 'actual/365：2024 是闰年');
  assert.ok(near(ev('=YEARFRAC(A1,A2,1)', { A1: partsToSerial(2024, 1, 1), A2: partsToSerial(2025, 1, 1) }), 1, 1e-9), 'actual/actual');
});

test('财务函数', () => {
  const rate = '0.05/12';
  assert.ok(near(ev(`=PMT(${rate},360,100000)`), -536.821623, 1e-5), '10 万 5% 30 年 = 每月 536.82');
  assert.ok(near(ev(`=IPMT(${rate},1,360,100000)`), -416.666667, 1e-5));
  assert.ok(near(ev(`=PPMT(${rate},1,360,100000)`), -120.154956, 1e-5));
  assert.ok(near(ev(`=IPMT(${rate},1,360,100000)+PPMT(${rate},1,360,100000)`), ev(`=PMT(${rate},360,100000)`), 1e-9), '利息 + 本金 = 月供');
  assert.ok(near(ev('=FV(0.05/12,120,-500,0)'), 77641.1397, 1e-3));
  assert.ok(near(ev('=PV(0.05/12,120,-500)'), 47140.6752, 1e-3));
  assert.ok(near(ev('=NPER(0.05/12,-500,50000)'), 129.6282, 1e-3));
  assert.ok(near(ev('=NPV(0.1,A1:A3)', { A1: -100, A2: 60, A3: 60 }), 3.756574, 1e-5));
  assert.ok(near(ev('=IRR(A1:A4)', { A1: -100, A2: 30, A3: 40, A4: 50 }), 0.088963, 1e-5));
  assert.ok(near(ev('=SLN(10000,1000,5)'), 1800));
  assert.ok(near(ev('=SYD(10000,1000,5,1)'), 3000));
  assert.ok(near(ev('=DDB(10000,1000,5,1)'), 4000));
  assert.ok(near(ev('=EFFECT(0.12,12)'), 0.126825, 1e-5));
  assert.ok(near(ev('=NOMINAL(0.126825,12)'), 0.12, 1e-5));
  assert.ok(near(ev('=RRI(10,1000,2000)'), 0.071773, 1e-5));
  assert.ok(near(ev('=RATE(360,-536.821623,100000)'), 0.05 / 12, 1e-7));
});

test('工程与数据库函数', () => {
  assert.equal(ev('=BIN2DEC("1010")'), 10);
  assert.equal(ev('=DEC2BIN(10)'), '1010');
  assert.equal(ev('=DEC2BIN(10,8)'), '00001010');
  assert.equal(ev('=HEX2DEC("FF")'), 255);
  assert.equal(ev('=DEC2HEX(255)'), 'FF');
  assert.equal(ev('=BIN2DEC("1111111111")'), -1, '10 位二进制按补码');
  assert.equal(ev('=DELTA(1,1)'), 1);
  assert.equal(ev('=GESTEP(5,3)'), 1);

  const db = {
    A1: '姓名', B1: '部门', C1: '销量',
    A2: '张三', B2: '销售', C2: 120,
    A3: '李四', B3: '技术', C3: 80,
    A4: '王五', B4: '销售', C4: 200,
    E1: '部门', E2: '销售',
  };
  assert.equal(ev('=DSUM(A1:C4,"销量",E1:E2)', db), 320);
  assert.equal(ev('=DCOUNT(A1:C4,"销量",E1:E2)', db), 2);
  assert.equal(ev('=DAVERAGE(A1:C4,"销量",E1:E2)', db), 160);
  assert.equal(ev('=DMAX(A1:C4,"销量",E1:E2)', db), 200);
  assert.equal(ev('=DGET(A1:C4,"姓名",E1:E2)', db).code, ERR.NUM, '多条匹配时 DGET 报错');
});

test('关键函数必须产出可播放的机制步骤', () => {
  const cases = [
    ['=VLOOKUP("李四",A2:C4,3,FALSE)', { A2: '张三', B2: 1, C2: 10, A3: '李四', B3: 2, C3: 20, A4: '王五', B4: 3, C4: 30 }],
    ['=SUMIF(A2:A5,"华北",C2:C5)', SALES],
    ['=COUNTIF(A2:A5,"华北")', SALES],
    ['=MATCH("李四",A2:A4,0)', { A2: '张三', A3: '李四', A4: '王五' }],
    ['=LEFT("Hello",2)', {}],
    ['=SORT(A1:A3)', { A1: 3, A2: 1, A3: 2 }],
    ['=IF(A1>60,"及格","不及格")', { A1: 80 }],
  ];
  for (const [src, cells] of cases) {
    const steps = stepsOf(src, cells);
    const mech = steps.filter((s) => s.kind === 'mech');
    assert.ok(mech.length > 0, `${src} 应当有机制步骤`);
    assert.ok(mech.every((s) => typeof s.text === 'string' && s.text.length > 0), `${src} 的每步都要有说明文字`);
    assert.ok(steps.at(-1).kind === 'result', `${src} 最后一步应是结果`);
  }
});

test('VLOOKUP 动画要带扫描与取值两步', () => {
  const steps = stepsOf('=VLOOKUP("李四",A2:C4,3,FALSE)', {
    A2: '张三', B2: 1, C2: 10, A3: '李四', B3: 2, C3: 20, A4: '王五', B4: 3, C4: 30,
  });
  const mech = steps.filter((s) => s.kind === 'mech');
  assert.ok(mech.some((s) => s.visual?.type === 'lookup'), '要有 lookup 视觉');
  assert.ok(mech.some((s) => s.text.includes('命中')), '要有命中步骤');
  assert.ok(mech.some((s) => s.cells?.some((c) => c.role === 'result')), '要标出取值单元格');
});
