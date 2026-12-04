/**
 * 哈希路由。GitHub Pages 是静态托管，没有服务端重写，
 * 所以所有路由都走 #/xxx，同时天然支持任意子路径部署。
 */

const listeners = new Set();

export function parseRoute(hash = location.hash) {
  const raw = hash.replace(/^#/, '') || '/';
  const [pathPart, queryPart = ''] = raw.split('?');
  const path = pathPart.startsWith('/') ? pathPart : `/${pathPart}`;
  const segments = path.split('/').filter(Boolean);
  const query = new URLSearchParams(queryPart);
  return { path, segments, query, raw };
}

export function navigate(to, { replace = false } = {}) {
  const target = to.startsWith('#') ? to : `#${to}`;
  if (replace) history.replaceState(null, '', target);
  else location.hash = target;
  if (replace) emit();
}

function emit() {
  const route = parseRoute();
  for (const fn of listeners) fn(route);
}

export function onRoute(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

window.addEventListener('hashchange', emit);

export function currentRoute() {
  return parseRoute();
}
