# Excel 函数实验室

按需求查 Excel 函数的静态网站：220 个函数的详细说明、555 个可播放的示例、38 个「我想实现……」需求场景，以及一个可以直接改数据改公式的沙盒。

**动画不是预先录好的**——站内有一个自研的 Excel 公式求值引擎，每个示例都由它实时计算；动画播放的就是引擎吐出的求值轨迹（先算哪个子表达式、引用了哪些单元格、得到什么中间值）。所以改了数据或公式，动画会跟着重新算。

## 特性

| 能力 | 说明 |
|---|---|
| 函数库 | 220 个函数，覆盖数学、统计、文本、查找引用、逻辑、信息、日期时间、财务、工程、数据库、动态数组 11 个分类 |
| 详细说明 | 每个函数有语法、参数表、详细说明、易错点、使用技巧、相关函数、引入版本 |
| 动画演示 | 分步播放求值过程：表格高亮引用区域 / 命中行 / 结果单元格，公式栏高亮当前子表达式，并配机制可视化（逐行判断、查找扫描、字符标尺、排序、现金流柱状图等） |
| 按需求查 | 38 个场景，标题和关键词都按用户说法写（如「按地区汇总」「把两列合并」），命中场景会同时带出推荐函数 |
| 沙盒 | 点击单元格改数据、改公式，动画重新计算 |
| 皮肤 | 深色 / 浅色 / Excel 绿三套，页头下拉切换并记住选择 |
| 零依赖 | 原生 HTML + ES Modules，无构建、无运行时依赖，GitHub Pages 直接托管 |

## 本地运行

```bash
node tools/serve.mjs          # http://127.0.0.1:8080
```

必须走 http：`file://` 直接打开会被 ES Modules 的 CORS 拦住。

## 验证

```bash
npm test          # 79 项：引擎语义 + 内容完整性 + 搜索
npm run validate  # 全量内容校验：每个示例都真实求值并与 expect 比对
npm run smoke     # 真实浏览器冒烟（自动起服务器与无头 Chrome），33 项
```

三道闸门各管一件事：

- `npm test` 守引擎语义，尤其是那些「JS 直觉会写错、Excel 行为不同」的点（见 `tests/regression.test.mjs`）。
- `npm run validate` 守内容：文档里写错公式、算错结果、参数名对不上语法，都会被拦下。
- `npm run smoke` 守界面：编译通过和单测绿都不等于页面能用。

截图（可选）：

```bash
node tools/screenshot.mjs                 # 默认截首页 / VLOOKUP / 场景 / 沙盒
THEME=excel SHOTS='home,f/VLOOKUP' node tools/screenshot.mjs
```

在 Git Bash 里，路由请写成 `home,f/VLOOKUP` 这种不带 `#` 和前导斜杠的形式——MSYS 路径转换会把环境变量里以 `/` 开头的值改写成 Git 安装根目录。非要写 `#/f/VLOOKUP` 时，在命令前加 `MSYS_NO_PATHCONV=1`。

## 部署到 GitHub Pages

纯静态站点，无需构建：

1. 在 GitHub 新建仓库（建议名 `excel-lab`）。
2. 推送本目录：`git remote add origin <仓库地址> && git push -u origin main`
3. 仓库 Settings → Pages → Source 选择 `Deploy from a branch`，分支选 `main`、目录选 `/ (root)`。
4. 访问 `https://<用户名>.github.io/excel-lab/`。

站点用哈希路由、全部相对路径，所以放在任意子路径下都能直接工作。仓库里的 `.nojekyll` 不要删——`src/data/functions/_exemplar.js` 以下划线开头，没有它会被 Jekyll 忽略。

## 目录结构

```
index.html              页面骨架
styles/                 tokens / base / layout / components / player
src/core/               公式引擎
  values.js             值模型、类型转换、日期序列值
  tokenizer.js parser.js  词法与语法
  engine.js             求值器 + 求值轨迹
  format.js             数字格式（TEXT 与单元格显示共用）
  functions/            220 个函数实现，按分类分文件
src/data/               内容
  categories.js         分类定义
  functions/*.js        函数文档（一个分类一个文件）
  scenarios.js          需求场景索引
  validate.js           内容校验逻辑
src/ui/                 界面
  components/           表格、可视化、播放器、卡片
  views/                首页、函数库、详情、场景、沙盒
tests/                  单测
tools/                  本地服务器、CDP 冒烟、内容校验命令行
```

## 维护内容

在 `src/data/functions/<分类>.js` 里增改条目，字段规范见 `src/data/functions/_exemplar.js`。改完必须跑：

```bash
node tools/validate-data.mjs src/data/functions/<分类>.js
```

直到输出「全部通过」。`expect` 要写 Excel 的真实结果，**不要照抄引擎输出**——如果引擎算错了，应该修引擎（`src/core/functions/`）并给 `tests/regression.test.mjs` 加一条回归用例。

## 已知限制

- 引擎是 Excel 语义的子集：不支持多工作表数组公式的隐式交集 `@` 语义、隐藏行相关的 `SUBTOTAL(101…)`、数据透视与外部数据函数。
- `CODE` / `UNICODE` 按 UTF-16 码位返回，桌面版 Excel 中文环境返回的是 ANSI / GBK 码位。
- 示例结果以本引擎为准；与桌面版 Excel 有出入时以 Excel 为准。
