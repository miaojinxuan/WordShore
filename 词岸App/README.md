# 词岸App · uni-app x + Hono + Cloudflare Workers

「翼启 AI」大赛参赛作品 · CET-4 考证冲刺助手 · 技术栈改造版（路线 A：双形态）

## 工程结构

```
词岸App/
├── apps/shell/                # uni-app x 壳工程（HBuilderX 打开此目录）
│   ├── manifest.json          # App 配置（appid 占位，首次运行 HBuilderX 会生成真实 appid）
│   ├── pages.json  main.uts   # 页面路由与入口
│   ├── App.uvue               # 全局样式（手账风原生壳）
│   ├── pages/index/           # 主页：web-view 承载 H5 内核 + 桥接
│   ├── pages/settings/        # 设置页：云增强开关/端点/备份恢复/考试日期
│   ├── utssdk/app-android/    # UTS 网络层 CloudAPI
│   ├── tools/import-words.cjs # 词库导入脚本（开放词库 → words.js，含来源哈希校验，可复现）
│   └── static/hybrid/web/     # H5 唯一业务真相源：七视图 + 1000 词，浏览器直接打开即用
├── services/api/              # Hono 云函数（当前部署目标：Cloudflare Workers）
│   ├── src/worker.ts          # Cloudflare Workers 入口（Web Crypto + KV）
│   ├── src/index.ts           # 天翼云/Node standalone 备选入口
│   ├── src/app.ts             # Node 侧路由（health/backup/ai）
│   ├── src/backup/store.ts    # Node 侧按安装隔离的备份存储
│   ├── src/routes/ai.ts       # Node 侧 AI 讲解与长难句代理
│   ├── wrangler.jsonc          # Cloudflare Workers 配置
│   ├── public/cloud.js        # H5 侧云桥适配层副本
│   ├── tools/check-cloud-sync.cjs # 构建前校验两份 cloud.js 字节一致
│   ├── DEPLOY.md              # 部署手册（先看这个）
│   └── OOS-ADAPTER.md         # 对象存储适配说明
├── desktop/                   # Electron 桌面壳（可选形态：把 H5 内核打包成 Windows exe）
├── tools/check-front.ps1      # Edge 无头回归：cloud.js 一致性 + 内嵌自检 + 七视图
├── docs/AI落地方案.md         # 已执行方案归档与防回退清单
├── docs/bridge-protocol.md    # web-view 双向桥接协议
├── PLAN.md                    # 当前产品、实现、验收与后续优先级
├── NOTICE.md                  # 第三方素材、许可与数据边界说明
└── README.md                  # 本文件
```

## 三步跑起来（对应用户视角）

1. **网页本体（已内置）**：直接双击 `apps/shell/static/hybrid/web/index.html`，Edge 即可离线运行，无需复制其他目录或安装依赖。
2. **壳工程**：HBuilderX 打开 `apps/shell/` → 运行到 Android 基座 / 发行-云打包（Android APK）。
3. **云函数（可选）**：按 `services/api/DEPLOY.md` 部署到 Cloudflare Workers，在 App 设置页填写云端根地址和同步口令。

### 桌面 exe（可选）

`desktop/` 是不写业务逻辑的 Electron 外壳，加载的仍是同一份 H5 内核：

- 打包：`cd desktop` → `npm install` → `npm run package:win`（脚本先把 H5 复制到 `desktop/app/`，再随 asar 一起打入 exe）。
- 运行：双击 `desktop\release\wordshore-win32-x64\wordshore.exe`，断网可用，学习数据仍保存在本地。
- 大陆网络下 Electron 二进制下载易被重置，打包前先执行 `$env:ELECTRON_MIRROR='https://npmmirror.com/mirrors/electron/'`。

## 架构职责（为什么这么切）

| 层 | 职责 | 失败时 |
|---|---|---|
| uni-app x 壳 | 页面容器、原生设置页、UTS 网络层 | web-view 内核照常独立可用 |
| H5 内核（web-view） | 刷词/听写/速查/长难句/统计/打卡/数据管理 + localStorage 持久化 | 与纯浏览器版完全一致 |
| Hono 云函数 | 仅 3 件事：云备份 / AI 讲解代理 / 健康检查 | 503 + `degrade:local`，App 自动回本地 |
| 持久存储 | 每个安装独立保存备份 JSON | 未配置持久目录或 OOS/KV 适配时明确返回 503，不写临时目录 |

**核心不变式：任何云侧故障不进入用户核心路径**——断网、冷启动、云端未部署时，刷词、听写、速查、看板等本地功能不依赖云函数；纯浏览器版本体可独立双击运行。

## 网页本体与 App 壳的关系

- 网页本体唯一源码位置：`apps/shell/static/hybrid/web/`，浏览器双击 `index.html` 即用，是演示与提交的保底形态。
- `apps/shell/` 通过 web-view 直接承载这份内核，并增加原生设置页、云备份和 AI 代理能力。
- `services/api/public/cloud.js` 与内核根目录的 `cloud.js` 是同步副本，构建和前端回归都会自动校验一致性。
- 本地学习状态与词库只有一份源码，不再依赖已删除的旧版目录。

## 自检与交付前检查

在项目根执行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools\check-front.ps1
```

脚本自动定位 Edge，检查 `cloud.js` 双副本、58 项内嵌自检、七视图与手账关键元素；退出码 0 才通过。也可直接打开 `apps/shell/static/hybrid/web/index.html#selftest` 查看页面内自检。

云函数构建与 Cloudflare Workers 部署：

```powershell
cd services\api
npm run build
npm run typecheck
npm run dev:cf
npm run deploy:cf
```

`build` 会先比较两份 `cloud.js` 的 SHA-256，不一致即失败。完整实现口径、当前未完成事项与验收矩阵见 `PLAN.md`。

> AI生成
