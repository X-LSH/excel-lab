/**
 * 编写规范样例（不参与站点数据，仅作参考）。
 *
 * 内容文件放在 src/data/functions/<分类>.js，default export 是一个数组。
 * 每个条目必须通过 `node tools/validate-data.mjs <文件>`。
 *
 * 字段说明：
 *   name        函数英文名（必须引擎已实现）
 *   cn          中文名
 *   category    分类 id（见 src/data/categories.js）
 *   since       引入版本，如 'Excel 97' / 'Excel 2019' / 'Microsoft 365'
 *   aliases     搜索别名
 *   tags        标签，用于筛选与搜索
 *   summary     一句话说明
 *   description 详细介绍，数组，每项一段
 *   syntax      语法，参数名必须与 params 一致；可选参数用方括号
 *   params      [{ name, cn, required, type, desc }]
 *   returns     { type, desc }
 *   notes       易错点 / 注意事项
 *   tips        使用技巧（可省略）
 *   related     相关函数
 *   examples    [{ title, desc, sheet, formula, cell, expect, note }]
 *               sheet 是 { A1: 值 } 形式；formula 所在单元格必须不在 sheet 里；
 *               expect 必须与引擎实跑结果一致（数字 / 文本 / 布尔 / 二维数组 / { error: '#N/A' }）
 */

export default [
  {
    name: 'VLOOKUP',
    cn: '垂直查找',
    category: 'lookup',
    since: 'Excel 97',
    aliases: ['竖向查找', '按列查找'],
    tags: ['查找', '精确匹配', '近似匹配', '通配符'],
    summary: '在区域的第一列里查找指定值，命中后返回同一行中第 N 列的值。',
    description: [
      'VLOOKUP 是最常用的查表函数：把「查找值」和区域第一列逐行比对，命中之后沿着这一行向右取出第 col_index_num 列的值。',
      '第 4 个参数决定匹配方式。FALSE（或 0）是精确匹配，找不到就返回 #N/A；TRUE（或省略）是近似匹配，要求第一列已按升序排列，返回「不大于查找值的最大值」所在的那一行。',
      '精确匹配时查找值支持通配符：* 匹配任意多个字符，? 匹配单个字符，~ 用来转义这两个符号本身。',
    ],
    syntax: 'VLOOKUP(lookup_value, table_array, col_index_num, [range_lookup])',
    params: [
      { name: 'lookup_value', cn: '查找值', required: true, type: '值', desc: '要在第一列里找的值，可以是数字、文本、逻辑值或单元格引用。' },
      { name: 'table_array', cn: '查找区域', required: true, type: '区域', desc: '要查找的区域。查找值只和它的第一列比对，返回值也来自这个区域。' },
      { name: 'col_index_num', cn: '第几列', required: true, type: '数字', desc: '返回值在查找区域中排第几列，从 1 开始数。超出区域列数会返回 #REF!。' },
      { name: 'range_lookup', cn: '匹配方式', required: false, type: '逻辑值', desc: 'FALSE = 精确匹配；TRUE 或省略 = 近似匹配（要求第一列升序）。' },
    ],
    returns: { type: '值', desc: '命中行中第 col_index_num 列的值；找不到时返回 #N/A。' },
    notes: [
      '省略第 4 个参数时是近似匹配，这是最常见的坑：结果看起来「差不多」却是错的。要精确匹配请显式写 FALSE。',
      '查找值必须位于区域的第一列。要从第 3 列查起，请改用 XLOOKUP 或 INDEX+MATCH。',
      'col_index_num 数的是「区域内第几列」，不是工作表列号。在区域中间插入列后它不会自动调整，容易错位。',
      '近似匹配要求第一列升序排列，否则结果不可预测。',
    ],
    tips: [
      '配合 IFNA 把 #N/A 换成友好提示：=IFNA(VLOOKUP(...),"查无此人")。',
      '要一次返回多列，可以把 col_index_num 写成数组常量，例如 =VLOOKUP(A2,表,{2,3},FALSE)。',
    ],
    related: ['XLOOKUP', 'HLOOKUP', 'INDEX', 'MATCH', 'IFNA'],
    examples: [
      {
        title: '按姓名精确查工资',
        desc: '在员工表里找「李四」，返回第 3 列的工资。',
        sheet: {
          A1: '姓名', B1: '部门', C1: '工资',
          A2: '张三', B2: '销售', C2: 8500,
          A3: '李四', B3: '技术', C3: 12000,
          A4: '王五', B4: '销售', C4: 6800,
        },
        formula: '=VLOOKUP("李四",A2:C4,3,FALSE)',
        cell: 'E2',
        expect: 12000,
        note: 'FALSE 表示精确匹配；把 FALSE 去掉就变成近似匹配了。',
      },
      {
        title: '按分数段查等级（近似匹配）',
        desc: '第一列是分数下限且已升序，用近似匹配返回等级。',
        sheet: {
          A1: '下限', B1: '等级',
          A2: 0, B2: '不及格',
          A3: 60, B3: '及格',
          A4: 80, B4: '良好',
          A5: 90, B5: '优秀',
        },
        formula: '=VLOOKUP(85,A2:B5,2,TRUE)',
        cell: 'D2',
        expect: '良好',
        note: '85 落在 80 与 90 之间，取「不大于 85 的最大值」即 80 所在行。',
      },
      {
        title: '找不到时给出提示',
        desc: '用 IFNA 把 #N/A 换成文字。',
        sheet: { A1: '姓名', B1: '工资', A2: '张三', B2: 8500 },
        formula: '=IFNA(VLOOKUP("赵六",A2:B2,2,FALSE),"查无此人")',
        cell: 'D2',
        expect: '查无此人',
        note: 'IFNA 只拦 #N/A，其他错误会原样透出。',
      },
    ],
  },
  {
    name: 'SUMIF',
    cn: '条件求和',
    category: 'math',
    since: 'Excel 97',
    aliases: ['按条件求和', '单条件求和'],
    tags: ['求和', '条件', '统计'],
    summary: '对满足条件的单元格求和。',
    description: [
      'SUMIF 逐行检查条件区域，只把满足条件的那些行对应的数值加起来。条件可以是文本、数字，也可以写成比较表达式，例如 ">100"、">=60"、"<>已完成"。',
      '第 3 个参数省略时，求和的就是条件区域本身（此时条件区域必须包含数字）。',
      '条件里的文本不区分大小写，并且支持通配符 * 与 ?。',
    ],
    syntax: 'SUMIF(range, criteria, [sum_range])',
    params: [
      { name: 'range', cn: '条件区域', required: true, type: '区域', desc: '要按条件检查的单元格区域。' },
      { name: 'criteria', cn: '条件', required: true, type: '值', desc: '可以是数字、文本，或 ">=60"、""<>北京" 这类比较表达式。' },
      { name: 'sum_range', cn: '求和区域', required: false, type: '区域', desc: '真正参与求和的数值区域，大小应与条件区域一致。省略时对条件区域自身求和。' },
    ],
    returns: { type: '数字', desc: '满足条件的数值之和；没有满足条件的行时返回 0。' },
    notes: [
      '条件写成 ">100" 时必须加引号，否则 Excel 会当成文本比较而出错。',
      '求和区域与条件区域大小不一致时，Excel 会按左上角对齐后截取，结果容易少算。',
      '需要多个条件时请改用 SUMIFS（注意它的求和区域写在最前面）。',
    ],
    tips: [
      '条件引用单元格时要写成 ">"&A1 这种拼接形式，直接写 ">A1" 会被当成文本。',
    ],
    related: ['SUMIFS', 'COUNTIF', 'AVERAGEIF', 'SUMPRODUCT'],
    examples: [
      {
        title: '按地区汇总销量',
        desc: '只把「华北」地区的销量加起来。',
        sheet: {
          A1: '地区', B1: '产品', C1: '销量',
          A2: '华北', B2: '苹果', C2: 120,
          A3: '华南', B3: '香蕉', C3: 80,
          A4: '华北', B4: '香蕉', C4: 200,
          A5: '华东', B5: '苹果', C5: 60,
        },
        formula: '=SUMIF(A2:A5,"华北",C2:C5)',
        cell: 'E2',
        expect: 320,
        note: '条件区域是 A 列，求和区域是 C 列，两者行数必须一致。',
      },
      {
        title: '大于 100 的销量之和',
        desc: '省略第 3 个参数，直接对条件区域求和。',
        sheet: { A1: '销量', A2: 120, A3: 80, A4: 200, A5: 60 },
        formula: '=SUMIF(A2:A5,">100")',
        cell: 'C2',
        expect: 320,
        note: '比较条件必须写成带引号的文本。',
      },
    ],
  },
  {
    name: 'LEFT',
    cn: '从左取字符',
    category: 'text',
    since: 'Excel 97',
    aliases: ['左截取', '取左边'],
    tags: ['文本', '截取'],
    summary: '从文本最左边开始取指定个数的字符。',
    description: [
      'LEFT 从文本的第一个字符开始，向右取 num_chars 个字符。num_chars 省略时默认取 1 个。',
      '它按字符计数，不按字节：中文、英文、数字都各算 1 个字符。',
    ],
    syntax: 'LEFT(text, [num_chars])',
    params: [
      { name: 'text', cn: '文本', required: true, type: '文本', desc: '要截取的文本，也可以是单元格引用。' },
      { name: 'num_chars', cn: '字符数', required: false, type: '数字', desc: '要取的字符个数，必须 ≥ 0，省略时为 1。' },
    ],
    returns: { type: '文本', desc: '截取出来的文本；num_chars 超过文本长度时返回全部文本。' },
    notes: [
      'num_chars 写成负数会返回 #VALUE!。',
      '要按字节数截取请用 LEFTB（中文环境下 1 个汉字 = 2 字节）。',
    ],
    related: ['RIGHT', 'MID', 'LEN', 'FIND'],
    examples: [
      {
        title: '取姓名里的姓',
        desc: '从「张三」里取左边 1 个字符。',
        sheet: { A1: '姓名', A2: '张三', A3: '欧阳修' },
        formula: '=LEFT(A2,1)',
        cell: 'C2',
        expect: '张',
        note: '省略第 2 个参数时默认取 1 个字符。',
      },
      {
        title: '截取城市编码',
        desc: '从「010-北京」里取前 3 个字符。',
        sheet: { A1: '地址', A2: '010-北京' },
        formula: '=LEFT(A2,3)',
        cell: 'C2',
        expect: '010',
        note: '数字与符号同样各算 1 个字符。',
      },
    ],
  },
];
