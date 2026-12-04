/**
 * Excel 语义回归测试。
 *
 * 这里的每一条都对应一个「JS 直觉会写错、Excel 行为不同」的点，
 * 多数是内容编写过程中由子代理实测上报后修掉的。改动引擎时不要把它们改回去。
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { Engine, Sheet, Workbook } from '../src/core/engine.js';
import { isArr, isErr } from '../src/core/values.js';

const ev = (src, cells = {}) => new Engine(new Workbook([new Sheet('Sheet1', cells)])).evaluate(src, 'Sheet1').value;
const norm = (v) => (isErr(v) ? v.code : isArr(v) ? v.rows : v);

const T = { A1: 'a', A2: 'b', A3: 'cc', A4: 'd', B1: 1, B2: 2, B3: 3, B4: 4 };

const CASES = [
  // —— 查找 ——
  ['VLOOKUP 文本近似匹配取「最后一个不大于」的值', '=VLOOKUP("cc",A1:B4,1,TRUE)', T, 'cc'],
  ['VLOOKUP 精确匹配支持通配符', '=VLOOKUP("李*",A2:C4,3,FALSE)', { A2: '张三', B2: 1, C2: 10, A3: '李四', B3: 2, C3: 20 }, 20],
  ['ROW 多行区域返回列数组', '=ROW(A2:A5)', T, [[2], [3], [4], [5]]],
  ['COLUMN 多列区域返回行数组', '=COLUMN(A1:C1)', T, [[1, 2, 3]]],

  // —— 动态数组 ——
  ['UNIQUE 对文本不区分大小写', '=UNIQUE(A1:A3)', { A1: 'Apple', A2: 'apple', A3: 'Banana' }, [['Apple'], ['Banana']]],
  ['SORT 空单元格永远排最后', '=SORT(A1:A4)', { A1: 3, A2: null, A3: 1, A4: 2 }, [[1], [2], [3], [null]]],
  ['TAKE 的 rows 可省略', '=TAKE(A1:B2,,1)', { A1: 1, B1: 2, A2: 3, B2: 4 }, [[1], [3]]],
  ['DROP 的 rows 可省略', '=DROP(A1:B2,,1)', { A1: 1, B1: 2, A2: 3, B2: 4 }, [[2], [4]]],

  // —— 逻辑与信息 ——
  ['IFERROR 能兜住引用里的错误', '=IFERROR(D3,"兜底")', { D3: '=1/0' }, '兜底'],
  ['IFS 的条件可以是引用', '=IFS(B2,"优秀",TRUE,"其他")', T, '优秀'],
  ['TYPE 对多格区域返回 64', '=TYPE(A1:A3)', T, 64],
  ['TRUE() 带括号可解析', '=TRUE()', {}, true],
  ['LET 支持中文名称', '=LET(单价,10,数量,3,单价*数量)', {}, 30],

  // —— 数组提升 ——
  ['SUMPRODUCT(1/COUNTIF()) 唯一值计数', '=SUMPRODUCT(1/COUNTIF(A2:A5,A2:A5))', { A2: 'x', A3: 'x', A4: 'y', A5: 'z' }, 3],
  ['MONTH 对区域逐项计算', '=SUMPRODUCT((MONTH(A2:A4)=2)*1)', { A2: 45292, A3: 45323, A4: 45352 }, 1],
  ['FIND 接受数组常量', '=FIND({0,1,2},"012")', {}, [[1, 2, 3]]],
  ['一元负号对区域逐项计算', '=SUMPRODUCT(--(A2:A4>="2024-02-01"))', { A2: '2024-01-15', A3: '2024-02-15', A4: '2024-03-15' }, 2],

  // —— 文本 ——
  ['TEXT 先把数字文本转成数字', '=TEXT("19900307","0000-00-00")', {}, '1990-03-07'],
  ['LEFT 的字符数截断小数', '=LEFT("abcdef",2.6)', {}, 'ab'],
  ['FIXED 负位数先按小数点左侧取整', '=FIXED(1234.5678,-2)', {}, '1,200'],
  ['CONCATENATE 拒绝多格区域', '=CONCATENATE(A1:A2)', T, '#VALUE!'],
  ['CONCATENATE 接受单格引用', '=CONCATENATE(A2," ",B2)', { A2: '张', B2: '三' }, '张 三'],
  ['TEXTSPLIT 的 match_mode 生效', '=TEXTSPLIT("aXbxc","x",,FALSE,1)', {}, [['a', 'b', 'c']]],

  // —— 数学 ——
  ['GCD 截断小数', '=GCD(5.9,2)', {}, 1],
  ['FACT 截断小数', '=FACT(5.5)', {}, 120],
  ['ROUND 的位数截断小数', '=ROUND(3.14159,1.5)', {}, 3.1],

  // —— 工程 ——
  ['DEC2BIN 负数忽略 places', '=DEC2BIN(-5,8)', {}, '1111111011'],

  // —— 日期 ——
  ['NETWORKDAYS.INTL 的 7 位文本掩码不会被当成数字', '=NETWORKDAYS.INTL(45383,45389,"0000011")', {}, 5],
  ['DATE(1900,2,29) 返回 Excel 承认的序列 60', '=DATE(1900,2,29)', {}, 60],
  ['DATEVALUE 丢弃时间部分', '=DATEVALUE("2024-03-15 18:30")', {}, 45366],
  ['NETWORKDAYS 的节假日区域不会被拆开', '=NETWORKDAYS(A2,B2,D2:D3)', { A2: '2024-03-01', B2: '2024-03-31', D2: '2024-03-08', D3: '2024-03-12' }, 19],
];

for (const [label, formula, cells, want] of CASES) {
  test(label, () => {
    assert.deepEqual(norm(ev(formula, cells)), want);
  });
}

test('XNPV 接受日期文本', () => {
  const v = ev('=XNPV(0.1,A1:A3,B1:B3)', {
    A1: -100, A2: 60, A3: 60,
    B1: '2024-01-01', B2: '2024-02-01', B3: '2024-03-01',
  });
  assert.ok(Math.abs(v - 18.5836) < 1e-3, `实际 ${v}`);
});
