#!/usr/bin/env node
/**
 * 浏览器冒烟验收：真的打开页面，走一遍主要交互。
 *
 *   node tools/smoke.mjs
 *
 * 会自己起静态服务器和无头 Chrome，逐项断言后输出结果。
 */

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CDP, sleep } from './cdp-lib.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.SMOKE_PORT ?? 8123);
const DEBUG_PORT = Number(process.env.SMOKE_CDP_PORT ?? 9333);
const BASE = process.env.APP_URL ?? `http://127.0.0.1:${PORT}`;

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error(`找不到 Chrome，请用 CHROME_PATH 指定路径`);
  return found;
}

async function waitFor(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* 还没起来 */
    }
    await sleep(150);
  }
  throw new Error(`等待 ${url} 超时`);
}

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? '  ok ' : '  ✗  '} ${name}${detail ? ` —— ${detail}` : ''}`);
}

const server = spawn(process.execPath, ['tools/serve.mjs', root], {
  cwd: root,
  env: { ...process.env, PORT: String(PORT) },
  stdio: 'ignore',
});

const profile = mkdtempSync(join(tmpdir(), 'excel-lab-smoke-'));
const chrome = spawn(findChrome(), [
  '--headless=new',
  `--remote-debugging-port=${DEBUG_PORT}`,
  `--user-data-dir=${profile}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-gpu',
  '--hide-scrollbars',
  '--window-size=1440,900',
  'about:blank',
], { stdio: 'ignore' });

let cdp = null;
let failed = false;

try {
  if (!process.env.APP_URL) await waitFor(`${BASE}/index.html`);
  await waitFor(`http://127.0.0.1:${DEBUG_PORT}/json/version`);

  cdp = await CDP.connectPage(DEBUG_PORT);
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Network.enable');
  await cdp.setViewport(1440, 900);

  console.log(`\n目标：${BASE}\n`);

  // 1. 首页
  await cdp.navigate(`${BASE}/index.html`);
  const home = await cdp.eval(`JSON.stringify({
    title: document.title,
    h1: document.querySelector('.hero h1')?.textContent ?? '',
    cats: document.querySelectorAll('.grid-cards .card[href*="cat="]').length,
    cards: document.querySelectorAll('.grid-cards .card').length,
    theme: document.documentElement.dataset.theme
  })`);
  const h = JSON.parse(home);
  check('首页标题', h.title.includes('Excel 函数实验室'), h.title);
  check('首页有主标题', h.h1.length > 0, h.h1);
  check('首页分类卡片 ≥ 8', h.cats >= 8, `${h.cats} 个`);
  check('首页卡片总数 > 20', h.cards > 20, `${h.cards} 个`);

  // 2. 函数库
  await cdp.gotoHash('#/functions');
  const list = await cdp.eval(`JSON.stringify({
    cards: document.querySelectorAll('.results .card').length,
    count: document.querySelector('.result-count')?.textContent ?? '',
    sidebar: document.querySelectorAll('.side-list a').length
  })`);
  const l = JSON.parse(list);
  check('函数库卡片 > 100', l.cards > 100, `${l.cards} 个`);
  check('函数库有结果计数', l.count.includes('个函数'), l.count);
  check('侧栏分类 ≥ 8', l.sidebar >= 8, `${l.sidebar} 个`);

  // 3. 搜索：中文需求
  await cdp.setInput('#list-search-input', '按条件求和');
  await sleep(400);
  const s1 = await cdp.eval(`JSON.stringify({
    cards: document.querySelectorAll('.results .card').length,
    first: document.querySelector('.results .card .card-name')?.textContent ?? '',
    scenarios: document.querySelectorAll('.scenario-card').length
  })`);
  const r1 = JSON.parse(s1);
  check('搜「按条件求和」有函数结果', r1.cards > 0, `${r1.cards} 个，首个 ${r1.first}`);
  check('搜「按条件求和」出现需求场景', r1.scenarios > 0, `${r1.scenarios} 个`);

  // 4. 搜索：英文函数名
  await cdp.setInput('#list-search-input', 'vlookup');
  await sleep(400);
  const s2 = await cdp.eval(`document.querySelector('.results .card .card-name')?.textContent ?? ''`);
  check('搜 vlookup 首个是 VLOOKUP', s2.toUpperCase() === 'VLOOKUP', s2);

  // 5. 详情页 + 动画
  await cdp.gotoHash('#/f/VLOOKUP');
  const detail = await cdp.eval(`JSON.stringify({
    h1: document.querySelector('.fn-title h1')?.textContent ?? '',
    syntax: document.querySelector('.syntax')?.textContent ?? '',
    paramRows: document.querySelectorAll('table.data tbody tr').length,
    steps: document.querySelectorAll('.player .step-item').length,
    counter: document.querySelector('.player-counter')?.textContent ?? '',
    hasFormulaMark: !!document.querySelector('.formula-text mark.cur'),
    cells: document.querySelectorAll('table.sheet td').length
  })`);
  const d = JSON.parse(detail);
  check('详情页标题是 VLOOKUP', d.h1 === 'VLOOKUP', d.h1);
  check('详情页有语法', d.syntax.toUpperCase().startsWith('VLOOKUP('), d.syntax.slice(0, 40));
  check('详情页有参数表', d.paramRows >= 3, `${d.paramRows} 行`);
  check('动画有求值步骤', d.steps >= 4, `${d.steps} 步`);
  check('公式栏有高亮片段', d.hasFormulaMark);
  check('表格已渲染', d.cells > 8, `${d.cells} 个单元格`);

  // 播放
  const before = d.counter;
  await cdp.click('.player-toolbar .btn-primary');
  await sleep(1600);
  const after = await cdp.eval(`document.querySelector('.player-counter')?.textContent ?? ''`);
  check('点击播放后步骤前进', after !== before, `${before} → ${after}`);

  // 跳到最后一步，结果应当出现
  await cdp.eval(`document.querySelectorAll('.player .step-item')[document.querySelectorAll('.player .step-item').length - 1].click()`);
  await sleep(250);
  const last = await cdp.eval(`JSON.stringify({
    counter: document.querySelector('.player-counter')?.textContent ?? '',
    resultCells: document.querySelectorAll('table.sheet td.is-result').length,
    pending: document.querySelectorAll('table.sheet td.is-pending').length,
    note: document.querySelector('.player-note')?.textContent ?? '',
    viz: !!document.querySelector('.viz')
  })`);
  const e = JSON.parse(last);
  check('跳到末步后计数到位', e.counter.includes(`第 ${d.steps} / ${d.steps} 步`), e.counter);
  check('末步显示结果单元格', e.resultCells >= 1, `${e.resultCells} 个`);
  check('末步不再有占位符', e.pending === 0);
  check('末步有说明文字', e.note.includes('最终结果'), e.note);

  // 6. 需求场景
  await cdp.gotoHash('#/scenarios');
  const sc = await cdp.eval(`JSON.stringify({
    cards: document.querySelectorAll('.scenario-card').length,
    firstHref: document.querySelector('.scenario-card')?.getAttribute('href') ?? ''
  })`);
  const scv = JSON.parse(sc);
  check('场景列表 ≥ 20', scv.cards >= 20, `${scv.cards} 个`);
  if (scv.firstHref) {
    await cdp.gotoHash(scv.firstHref.replace('#', ''));
    const sd = await cdp.eval(`JSON.stringify({
      title: document.querySelector('.fn-title h1')?.textContent ?? '',
      steps: document.querySelectorAll('.player .step-item').length,
      fnCards: document.querySelectorAll('.detail-layout .card').length
    })`);
    const sdv = JSON.parse(sd);
    check('场景详情有标题', sdv.title.length > 0, sdv.title);
    check('场景详情有动画', sdv.steps >= 2, `${sdv.steps} 步`);
    check('场景详情推荐了函数', sdv.fnCards >= 1, `${sdv.fnCards} 个`);
  }

  // 7. 沙盒：改公式后重新计算
  await cdp.gotoHash('#/playground');
  const pg1 = await cdp.eval(`JSON.stringify({
    steps: document.querySelectorAll('.player .step-item').length,
    formula: document.querySelector('#sandbox-formula')?.value ?? ''
  })`);
  const p1 = JSON.parse(pg1);
  check('沙盒默认公式已载入', p1.formula.startsWith('='), p1.formula);
  check('沙盒有动画', p1.steps >= 2, `${p1.steps} 步`);

  await cdp.setInput('#sandbox-formula', '=SUM(C2:C5)');
  await sleep(600);
  await cdp.eval(`document.querySelectorAll('.player .step-item')[document.querySelectorAll('.player .step-item').length - 1].click()`);
  await sleep(250);
  const pg2 = await cdp.eval(`JSON.stringify({
    note: document.querySelector('.player-note')?.textContent ?? '',
    result: document.querySelector('table.sheet td.is-result')?.textContent ?? '',
    error: !!document.querySelector('.callout-error')
  })`);
  const p2 = JSON.parse(pg2);
  check('改公式后重新求值', p2.note.includes('460'), p2.note);
  check('结果单元格显示 460', p2.result.trim() === '460', p2.result);
  check('无解析错误', !p2.error);

  // 8. 皮肤：三个选项一次点击直达、选中态同步、样式真的生效、刷新后仍然保留
  const themeOptions = await cdp.eval(`JSON.stringify([...document.querySelectorAll('.theme-opt')].map((b) => b.dataset.theme))`);
  const themeList = JSON.parse(themeOptions);
  check('主题切换器有三个选项', themeList.length === 3 && themeList.includes('excel'), themeList.join(' / '));

  // 这次修的缺陷：原生 <select> 的箭头与文字脱节、控件不像控件。写成断言防止回归。
  const layout = JSON.parse(await cdp.eval(`JSON.stringify({
    overflow: document.querySelector('.header-inner').scrollWidth > window.innerWidth,
    optTops: [...document.querySelectorAll('.theme-opt')].map((b) => Math.round(b.getBoundingClientRect().top)),
    optHeights: [...document.querySelectorAll('.theme-opt')].map((b) => Math.round(b.getBoundingClientRect().height)),
    nativeSelects: document.querySelectorAll('.theme-switch select').length
  })`));
  check('页头无横向溢出', !layout.overflow);
  check('三个选项同一行等高对齐', new Set(layout.optTops).size === 1 && new Set(layout.optHeights).size === 1,
    `top ${layout.optTops.join('/')} · height ${layout.optHeights.join('/')}`);
  check('主题控件里没有原生下拉', layout.nativeSelects === 0);

  const bgOf = 'getComputedStyle(document.body).backgroundColor';
  const bgBefore = await cdp.eval(bgOf);
  await cdp.click('.theme-opt[data-theme="excel"]');
  await sleep(200);
  const themeState = JSON.parse(await cdp.eval(`JSON.stringify({
    theme: document.documentElement.dataset.theme,
    bg: ${bgOf},
    pressed: [...document.querySelectorAll('.theme-opt')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.theme)
  })`));
  check('点一下切到 Excel 绿', themeState.theme === 'excel', themeState.theme);
  check('选中态唯一且同步', themeState.pressed.length === 1 && themeState.pressed[0] === 'excel', themeState.pressed.join(','));
  check('切换后背景色真的变了', themeState.bg !== bgBefore, `${bgBefore} → ${themeState.bg}`);

  await cdp.navigate(`${BASE}/index.html`);
  const themeKept = JSON.parse(await cdp.eval(`JSON.stringify({
    theme: document.documentElement.dataset.theme,
    pressed: [...document.querySelectorAll('.theme-opt')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.theme)
  })`));
  check('刷新后皮肤仍保留', themeKept.theme === 'excel', themeKept.theme);
  check('刷新后选中态仍同步', themeKept.pressed.join(',') === 'excel', themeKept.pressed.join(','));

  // 9. 窄屏：页头不溢出，主题控件收成色块
  await cdp.setViewport(390, 800);
  await cdp.navigate(`${BASE}/index.html`);
  const mobile = JSON.parse(await cdp.eval(`JSON.stringify({
    overflow: document.documentElement.scrollWidth > window.innerWidth,
    labelsHidden: [...document.querySelectorAll('.theme-label')].every((el) => getComputedStyle(el).display === 'none'),
    inView: (() => {
      const r = document.querySelector('.theme-switch').getBoundingClientRect();
      return r.left >= 0 && r.right <= window.innerWidth;
    })()
  })`));
  check('窄屏页头不溢出', !mobile.overflow);
  check('窄屏主题文字收起成色块', mobile.labelsHidden);
  check('窄屏主题控件完整可见', mobile.inView);
  await cdp.setViewport(1440, 900);

  // 10. 控制台干净
  check('无脚本异常', cdp.exceptions.length === 0, cdp.exceptions.slice(0, 3).join(' | '));
  check('无控制台错误', cdp.consoleErrors.length === 0, cdp.consoleErrors.slice(0, 3).join(' | '));
} catch (error) {
  failed = true;
  console.error(`\n冒烟中断：${error.message}`);
  if (cdp) {
    console.error(`异常：${cdp.exceptions.slice(0, 5).join(' | ')}`);
    console.error(`控制台：${cdp.consoleErrors.slice(0, 5).join(' | ')}`);
  }
} finally {
  try { cdp?.ws?.close(); } catch { /* ignore */ }
  chrome.kill();
  server.kill();
  await sleep(300);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
}

const bad = results.filter((r) => !r.ok);
console.log(`\n共 ${results.length} 项，通过 ${results.length - bad.length} 项，失败 ${bad.length} 项`);
if (bad.length || failed) {
  bad.forEach((r) => console.error(`  ✗ ${r.name} ${r.detail}`));
  process.exit(1);
}
