/**
 * 图标（Lucide 风格线性图标，24 网格）。
 */

import { h } from './dom.js';

const PATHS = {
  play: 'M8 5v14l11-7z',
  pause: 'M9 5v14M15 5v14',
  prev: 'M15 18l-6-6 6-6',
  next: 'M9 18l6-6-6-6',
  restart: 'M4 4v6h6M4 10a8 8 0 1 1 2.5 6.5',
  star: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 17l-5.2 2.6 1-5.8L3.5 9.7l5.9-.9z',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-3.5-3.5',
  arrowRight: 'M5 12h14M13 6l6 6-6 6',
  grid: 'M4 4h16v16H4zM4 10h16M4 15h16M10 4v16',
  book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
  flask: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3',
  sparkles: 'M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
  layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5M3 17l9 5 9-5',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  check: 'M5 13l4 4L19 7',
  x: 'M6 6l12 12M18 6L6 18',
  copy: 'M9 9h10v10H9zM5 15V5h10',
};

export function icon(name, { size = '1.1em', label } = {}) {
  const d = PATHS[name] ?? PATHS.grid;
  return h('svg', {
    class: 'icon',
    viewBox: '0 0 24 24',
    width: size,
    height: size,
    'aria-hidden': label ? undefined : 'true',
    role: label ? 'img' : undefined,
    'aria-label': label,
    __svg: true,
  }, h('path', { d, __svg: true }));
}
