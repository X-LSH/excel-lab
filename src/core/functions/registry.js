/**
 * 函数注册表。
 *
 * meta 字段：
 *   min / max   参数个数范围
 *   lazy        true 表示函数自己控制求值（IF / IFERROR / LET 等需要按分支求值）
 *   volatile    true 表示结果会变（RAND / NOW / TODAY），演示时避免放进示例
 */

export const FUNCTIONS = new Map();

export function def(name, meta, impl) {
  const key = String(name).toUpperCase();
  FUNCTIONS.set(key, {
    name: key,
    min: meta.min ?? 0,
    max: meta.max ?? meta.min ?? Infinity,
    lazy: Boolean(meta.lazy),
    volatile: Boolean(meta.volatile),
    /** 数组逐项计算：参数是数组时按元素逐个调用（Excel 的数组提升） */
    lift: Boolean(meta.lift),
    /** 只允许这些下标的参数参与提升；null 表示全部参数 */
    liftArgs: meta.liftArgs ?? null,
    impl,
  });
}

export function defMany(names, meta, impl) {
  for (const n of names) def(n, meta, impl);
}

export function hasFunction(name) {
  return FUNCTIONS.has(String(name).toUpperCase());
}
