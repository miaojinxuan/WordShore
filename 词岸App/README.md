# 词岸App · uni-app x + Hono + 天翼云函数计算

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
│   └── static/hybrid/web/     # ← H5 内核产物放置处（见下）
├── services/api/              # Hono 云函数（部署到天翼云函数计算）
│   ├── src/app.ts             # 路由（health/backup/ai）+ token 鉴权中间件
│   ├── src/index.ts           # 平台入口适配层（天翼云 HTTP 事件 → Request 归一）
│   ├── src/backup/store.ts    # 备份存储适配（OOS → 文件兜底）
│   ├── src/routes/ai.ts       # AI 讲解代理（key 只存云端，失败 503 → App 降级本地）
│   ├── public/cloud.js        # H5 侧云桥适配层（8 秒超时必降级）
│   ├── DEPLOY.md              # 部署手册（先看这个）
│   └── OOS-ADAPTER.md         # 对象存储适配说明
├── docs/bridge-protocol.md    # web-view 双向桥接协议
└── README.md                  # 本文件
```

## 三步跑起来（对应用户视角）

1. **放 H5 内核**：把 `D:\天翼云\词岸CET4\`（index.html + css/ + js/ + data/）整目录拷进
   `apps/shell/static/hybrid/web/`，并给内核 `index.html` 增加两行：
   ```html
   <script src="cloud.js"></script>   <!-- 桥接层：从 services/api/public/ 拷入 -->
   <script src="https://unpkg.com/@dcloudio/uni-webview-js@1.5.2/uni.webview.1.5.2.js"></script>
   ```
   （uni.webview 官方桥 JS：web-view 内页面引它之后 postMessage 才进 @message 事件；CDN 慢可下载放本地）
2. **壳工程**：HBuilderX 打开 `apps/shell/` → 运行到 Android 基座 / 发行-云打包（Android APK）。
3. **云函数**：按 `services/api/DEPLOY.md` 部署，地址填进 App 设置页。

## 架构职责（为什么这么切）

| 层 | 职责 | 失败时 |
|---|---|---|
| uni-app x 壳 | 页面容器、原生设置页、UTS 网络层 | web-view 内核照常独立可用 |
| H5 内核（web-view） | 刷词/听写/速查/看板全部业务 + localStorage 持久化 | 与纯浏览器版完全一致 |
| Hono 云函数 | 仅 3 件事：云备份 / AI 讲解代理 / 健康检查 | 503 + `degrade:local`，App 自动回本地 |
| 对象存储 | 备份 JSON 一份 | 未配置时落函数临时目录（演示可，生产配 OOS） |

**核心不变式：任何云侧故障不进入用户核心路径**——断网、冷启动、未部署三种情况
下，App 的刷词/听写/速查/看板功能 100% 可用，这也是赛题「打开即用」的兜底实现。

## 与纯 H5 版（已交付的 词岸CET4/）的关系

- `词岸CET4/` = 单页纯前端版（浏览器双击即用，**演示与提交的保底形态**）
- `词岸App/` = 本次技术栈改造版（App 形态 + 云增强，**决赛差异化形态**）
- 两版共用同一 H5 内核源码与词库，内容零分叉

> AI生成
