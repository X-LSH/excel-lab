/**
 * 函数分类。
 */

export const CATEGORIES = [
  { id: 'math', name: '数学与三角', en: 'Math & Trig', desc: '求和、取整、幂运算、随机数等数值计算' },
  { id: 'stat', name: '统计', en: 'Statistical', desc: '计数、平均、排名、极值、离散程度' },
  { id: 'text', name: '文本', en: 'Text', desc: '截取、拼接、查找替换、大小写、格式转换' },
  { id: 'lookup', name: '查找与引用', en: 'Lookup & Reference', desc: '按值查表、行列定位、动态引用' },
  { id: 'logic', name: '逻辑', en: 'Logical', desc: '条件判断、多分支、错误兜底' },
  { id: 'info', name: '信息', en: 'Information', desc: '判断单元格类型与内容' },
  { id: 'datetime', name: '日期与时间', en: 'Date & Time', desc: '日期计算、工作日、周期、差值' },
  { id: 'financial', name: '财务', en: 'Financial', desc: '贷款、现金流、折旧、利率' },
  { id: 'engineering', name: '工程', en: 'Engineering', desc: '进制转换与数值比较' },
  { id: 'database', name: '数据库', en: 'Database', desc: '按条件区域对数据表做统计' },
  { id: 'dynamic', name: '动态数组', en: 'Dynamic Array', desc: 'Microsoft 365 / Excel 2021 起的新函数，结果自动溢出' },
];

export const CATEGORY_BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]));
