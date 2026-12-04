/**
 * 函数库入口：导入即完成注册。
 */

import './math.js';
import './stat.js';
import './text.js';
import './logic.js';
import './info.js';
import './lookup.js';
import './reference.js';
import './dynamic.js';
import './datetime.js';
import './financial.js';
import './engineering.js';
import './database.js';

import { FUNCTIONS } from './registry.js';

/**
 * 数组提升（array lifting）：参数是数组时，Excel 会把函数逐元素调用一遍并返回数组。
 * 这是 SUMPRODUCT(1/COUNTIF(A2:A5,A2:A5))、SUMPRODUCT((MONTH(A2:A4)=2)*1) 这类经典写法的基础。
 *
 * 只有「按标量语义定义」的函数才参与；本身就要吃区域的函数（SUM / COUNT / CONCAT / SORT …）
 * 不能提升，否则会把区域拆散。
 */
const LIFT_ALL = [
  // 数学
  'ROUND', 'ROUNDUP', 'ROUNDDOWN', 'MROUND', 'INT', 'TRUNC', 'MOD', 'QUOTIENT', 'ABS', 'SIGN',
  'CEILING', 'CEILING.MATH', 'FLOOR', 'FLOOR.MATH', 'EVEN', 'ODD', 'POWER', 'SQRT', 'EXP',
  'LN', 'LOG', 'LOG10', 'FACT', 'COMBIN', 'PERMUT',
  // 文本
  'LEFT', 'RIGHT', 'MID', 'LEN', 'TRIM', 'CLEAN', 'FIND', 'SEARCH', 'SUBSTITUTE', 'REPLACE',
  'UPPER', 'LOWER', 'PROPER', 'TEXT', 'VALUE', 'NUMBERVALUE', 'REPT', 'EXACT', 'CHAR', 'CODE',
  'UNICHAR', 'UNICODE', 'FIXED', 'TEXTBEFORE', 'TEXTAFTER',
  // 日期
  'DATE', 'TIME', 'YEAR', 'MONTH', 'DAY', 'HOUR', 'MINUTE', 'SECOND', 'EDATE', 'EOMONTH',
  'DATEDIF', 'DAYS', 'DAYS360', 'YEARFRAC', 'WEEKDAY', 'WEEKNUM', 'ISOWEEKNUM', 'NETWORKDAYS',
  'NETWORKDAYS.INTL', 'WORKDAY', 'WORKDAY.INTL', 'DATEVALUE', 'TIMEVALUE',
  // 信息
  'ISBLANK', 'ISNUMBER', 'ISTEXT', 'ISLOGICAL', 'ISERROR', 'ISNA', 'ISERR', 'ISEVEN', 'ISODD',
  'N', 'T', 'ERROR.TYPE',
  // 财务
  'PMT', 'IPMT', 'PPMT', 'FV', 'PV', 'NPER', 'RATE', 'SLN', 'SYD', 'DB', 'DDB', 'EFFECT',
  'NOMINAL', 'RRI', 'PDURATION', 'CUMIPMT', 'CUMPRINC',
  // 工程
  'BIN2DEC', 'DEC2BIN', 'OCT2DEC', 'DEC2OCT', 'HEX2DEC', 'DEC2HEX', 'DELTA', 'GESTEP',
  // 逻辑
  'NOT',
];

/** 只允许指定下标的参数参与提升：查找值、条件的下标会随数组展开，区域本身不能拆。 */
const LIFT_ARGS = {
  VLOOKUP: [0],
  HLOOKUP: [0],
  MATCH: [0],
  XLOOKUP: [0],
  XMATCH: [0],
  LOOKUP: [0],
  COUNTIF: [1],
  SUMIF: [1],
  // 起止日期可以提升，但节假日区域本身就是「要吃区域」的参数，不能拆
  NETWORKDAYS: [0, 1],
  'NETWORKDAYS.INTL': [0, 1],
  WORKDAY: [0, 1],
  'WORKDAY.INTL': [0, 1],
  COUNTIFS: Array.from({ length: 127 }, (_, i) => i * 2 + 1),
  SUMIFS: Array.from({ length: 127 }, (_, i) => i * 2 + 2),
  AVERAGEIFS: Array.from({ length: 127 }, (_, i) => i * 2 + 2),
  MAXIFS: Array.from({ length: 127 }, (_, i) => i * 2 + 2),
  MINIFS: Array.from({ length: 127 }, (_, i) => i * 2 + 2),
};

for (const name of LIFT_ALL) {
  const fn = FUNCTIONS.get(name);
  if (fn) fn.lift = true;
}
for (const [name, args] of Object.entries(LIFT_ARGS)) {
  const fn = FUNCTIONS.get(name);
  if (fn) {
    fn.lift = true;
    fn.liftArgs = args;
  }
}

export { FUNCTIONS, hasFunction } from './registry.js';
