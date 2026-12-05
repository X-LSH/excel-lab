/**
 * 本地偏好：收藏、最近查看、主题。全部存 localStorage，读取失败时静默降级。
 */

const KEY = {
  favs: 'excel-lab:favs',
  recent: 'excel-lab:recent',
  theme: 'excel-lab:theme',
};

/** 可选主题，与 styles/tokens.css 里的 :root[data-theme="…"] 一一对应。 */
export const THEMES = ['dark', 'light', 'excel'];

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 隐私模式下写入会失败，忽略即可 */
  }
}

export const store = {
  favorites() {
    const list = read(KEY.favs, []);
    return Array.isArray(list) ? list : [];
  },

  isFavorite(name) {
    return this.favorites().includes(String(name).toUpperCase());
  },

  toggleFavorite(name) {
    const key = String(name).toUpperCase();
    const list = this.favorites();
    const i = list.indexOf(key);
    if (i === -1) list.push(key);
    else list.splice(i, 1);
    write(KEY.favs, list);
    return i === -1;
  },

  recent() {
    const list = read(KEY.recent, []);
    return Array.isArray(list) ? list : [];
  },

  pushRecent(name) {
    const key = String(name).toUpperCase();
    const list = this.recent().filter((n) => n !== key);
    list.unshift(key);
    write(KEY.recent, list.slice(0, 12));
  },

  theme() {
    const saved = read(KEY.theme, null);
    if (THEMES.includes(saved)) return saved;
    return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  },

  setTheme(theme) {
    write(KEY.theme, theme);
  },
};
