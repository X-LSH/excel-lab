/**
 * 极简 DOM 构建器。
 *
 *   h('div', { class: 'card', onclick: fn }, '文本', child)
 *
 * 规则：class / dataset / style / on* 事件 / 其余按 attribute 处理；
 * 子节点为 null / undefined / false 时忽略，数组会被展开。
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

export function h(tag, props = {}, ...children) {
  const isSvg = tag === 'svg' || props?.__svg;
  const el = isSvg ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
  const { __svg, ...rest } = props ?? {};

  for (const [key, value] of Object.entries(rest)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') {
      el.setAttribute('class', Array.isArray(value) ? value.filter(Boolean).join(' ') : value);
    } else if (key === 'dataset') {
      for (const [k, v] of Object.entries(value)) el.dataset[k] = v;
    } else if (key === 'style' && typeof value === 'object') {
      Object.assign(el.style, value);
    } else if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'html') {
      el.innerHTML = value;
    } else if (value === true) {
      el.setAttribute(key, '');
    } else {
      el.setAttribute(key, String(value));
    }
  }

  append(el, children);
  return el;
}

export function append(el, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) append(el, child);
    else if (child instanceof Node) el.appendChild(child);
    else el.appendChild(document.createTextNode(String(child)));
  }
  return el;
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

/** 把匹配到的片段用 <mark> 包起来（按大小写不敏感匹配）。 */
export function highlight(text, tokens) {
  const str = String(text ?? '');
  if (!tokens || !tokens.length) return str;
  const escaped = tokens
    .filter(Boolean)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!escaped.length) return str;
  const re = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = str.split(re);
  return parts.map((part, i) => (i % 2 === 1 ? h('mark', { class: 'hl' }, part) : part));
}

export function debounce(fn, wait = 180) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}
