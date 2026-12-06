#!/usr/bin/env node
/**
 * 截图工具：对指定路由截图，用于视觉确认。
 *
 *   node tools/screenshot.mjs [输出目录]
 *   APP_URL=https://x-lsh.github.io/excel-lab node tools/screenshot.mjs
 *   SHOTS='/,/f/VLOOKUP' node tools/screenshot.mjs      # 路由可省略 #
 *   THEME=excel node tools/screenshot.mjs               # 指定皮肤
 */

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CDP, sleep } from './cdp-lib.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, process.argv[2] ?? 'screenshots');
const base = (process.env.APP_URL ?? 'http://127.0.0.1:8080').replace(/\/$/, '');
// 路由可以不带 #（推荐）：Git Bash 的 MSYS 路径转换会把环境变量里的 "#/" 改写成 Git 安装根目录
// 路由写成 home / f/VLOOKUP / scenarios（不带 # 和前导斜杠）最稳：
// Git Bash 的 MSYS 路径转换会把环境变量里以 / 开头的值改写成 Git 安装根目录，
// 例如 '/,/#/f/X' 会被改成 'H:/software/.../PortableGit/,#/f/X'。
// 实在想写 '#/f/VLOOKUP' 时，请在命令前加 MSYS_NO_PATHCONV=1。
const shots = (process.env.SHOTS ?? 'home,f/VLOOKUP,scenarios,playground')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)
  .map((s) => {
    const raw = s.replace(/^#/, '');
    if (raw === '' || raw === '/' || raw.toLowerCase() === 'home') return '#/';
    return `#${raw.startsWith('/') ? raw : `/${raw}`}`;
  });
const DEBUG_PORT = Number(process.env.SMOKE_CDP_PORT ?? 9345);
const WIDTH = Number(process.env.SHOT_WIDTH ?? 1440);
const HEIGHT = Number(process.env.SHOT_HEIGHT ?? 1000);

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error('找不到 Chrome，请用 CHROME_PATH 指定路径');
  return found;
}

async function waitFor(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch { /* 还没起来 */ }
    await sleep(150);
  }
  throw new Error(`等待 ${url} 超时`);
}

mkdirSync(outDir, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'excel-lab-shot-'));
const chrome = spawn(findChrome(), [
  '--headless=new',
  `--remote-debugging-port=${DEBUG_PORT}`,
  `--user-data-dir=${profile}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-gpu',
  '--hide-scrollbars',
  `--window-size=${WIDTH},${HEIGHT}`,
  'about:blank',
], { stdio: 'ignore' });

let cdp = null;
try {
  await waitFor(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
  cdp = await CDP.connectPage(DEBUG_PORT);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.setViewport(WIDTH, HEIGHT);
  // 先确认目标可达，否则会静默截下浏览器的错误页
  await waitFor(`${base}/index.html`);
  await cdp.navigate(`${base}/index.html`);

  // 需要指定皮肤时，先写入偏好再继续（全新浏览器配置默认跟随系统）
  const theme = process.env.THEME;
  if (theme) {
    // 点真实的按钮而不是直接改 dataset：这样选中态（aria-pressed）也会跟着同步
    await cdp.eval(`(() => {
      localStorage.setItem('excel-lab:theme', JSON.stringify(${JSON.stringify(theme)}));
      const btn = document.querySelector('.theme-opt[data-theme="${theme}"]');
      if (btn) btn.click();
      else document.documentElement.dataset.theme = ${JSON.stringify(theme)};
    })()`);
    await sleep(200);
  }

  for (const hash of shots) {
    await cdp.gotoHash(hash);
    await sleep(Number(process.env.SHOT_WAIT ?? 1300)); // 等动画自动播到中段，高亮才有内容
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
    const safe = hash.replace(/[#/?=&:\\*"<>|]/g, '').replace(/\s+/g, '-') || 'home';
    const name = `${safe}.png`;
    const file = join(outDir, name);
    writeFileSync(file, Buffer.from(data, 'base64'));
    console.log(`已保存 ${file}`);
  }
} finally {
  try { cdp?.ws?.close(); } catch { /* ignore */ }
  chrome.kill();
  await sleep(300);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
}
