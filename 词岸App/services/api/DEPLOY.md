# 天翼云函数计算 · 部署手册（Hono）

> 目标：把 `services/api` 部署为云函数，对外暴露 `/api/health /api/backup /api/ai`。
> 你的操作时间预计 30–60 分钟（含账号实名等待）。

## 0. 前置（今晚 12.10）

- [ ] 天翼云账号已注册并实名
- [ ] 本机 Node ≥ 20：`node -v`
- [ ] 控制台开通「函数计算」产品（按引导首次开通）

## 1. 构建产物（本机执行，2 分钟）

```powershell
cd D:\天翼云\词岸App\services\api
npm install            # 安装 hono 与 tsx/typescript
npm run build          # 产出 dist/
```

本地连调（不依赖云端，验证接口逻辑）：

```powershell
npm run dev            # standalone 模式，监听 :3000
# 另开一个终端：
curl.exe http://localhost:3000/api/health
# 期望 {"ok":true,...}
```

## 2. 部署方式二选一

### 方式 A：控制台「函数 + HTTP 触发器」（推荐首次部署）

1. 控制台 → 函数计算 → 创建函数：
   - 运行时：Node.js（选最新稳定版）
   - 上传方式：**上传 ZIP**。把 `dist/`、`node_modules/`、`package.json` 打成 zip
     （PowerShell：`Compress-Archive -Path dist,node_modules,package.json -DestinationPath wordshore-api.zip`）
   - 入口/Handler：以控制台文档为准，填导出名 `handler`（我们的 `index.ts` 已按
     「HTTP 事件 → 标准 Request」做了归一层，网关代理类事件结构可直接工作；
     若控制台文档给出的是别的结构，把差异改在 `index.ts` 的 `toWebRequest` 一处即可）
2. 创建 HTTP 触发器 / API 网关绑定，得到形如 `https://xxxx.ctyun.cn/api` 的调用地址
   （自定义域名需备案；演示期直接用平台默认地址）
3. 环境变量（函数配置页）：

   | 变量 | 值 | 必填 |
   |---|---|---|
   | `WORDSHORE_TOKEN` | 自定义口令（防刷量） | 建议 |
   | `LLM_BASE_URL` | OpenAI 兼容端点 | AI 功能需要 |
   | `LLM_API_KEY` | 模型密钥（只存云端） | AI 功能需要 |
   | `LLM_MODEL` | 如 `gpt-4o-mini` | 可选 |

4. 验证：浏览器打开 `<部署地址>/api/health`，返回 `{"ok":true,...}` 即通。
   然后在 App 设置页填入该地址（带 token 时在请求头 `x-wordshore-token`，
   桥接层已带上——若你用方式 A 且设置了 token，把 token 也填进 App 设置页的云端地址后面的
   `?token=` 或在设置页新增口令栏，见 `settings.uvue.uts` 的 TODO 注释）。

### 方式 B：函数计算 CLI / Serverless 工具

若你熟悉 serverless 框架或天翼云 CLI，可用模板创建 node 函数后同样上传 ZIP，
入口 `handler`。CLI 命令以官方文档为准（我无法替你执行账号侧操作）。

## 3. 部署后的验收清单（M1 里程碑）

- [ ] `GET /api/health` → `{"ok":true}`
- [ ] `PUT /api/backup`（body 为词岸导出 JSON）→ `{"ok":true,"savedAt":...}`
- [ ] `GET /api/backup` → 返回刚上传的 JSON
- [ ] `POST /api/ai` `{"q":"怎么记inevitable"}` → 未配 LLM 时应返回
      `{"ok":false,"degrade":"local"}`（503）——**这是设计行为**，App 会自动降级
- [ ] App 设置页填地址 → 保存并测试连通 → 显示「连通正常 ✓」

## 4. 常见问题对照

| 症状 | 原因 | 处理 |
|---|---|---|
| 部署地址打开 404 | 触发器路径没带路由前缀 / 入口 handler 名不符 | 核对触发器配置与 handler 导出名；`index.ts` 的 `toWebRequest` 是唯一需要改的地方 |
| health 通但 backup 404 | 网关只代理了部分方法 | 触发器需放行 GET/PUT/POST |
| 冷启动 > 2s | 函数首次调用 | 正常；演示前预热一次（先访问 health） |
| 上传超 2MB 被拒 | 撕边限制 | 设计上限 2MB，超出请导出后手动精简 |
| 认证 401 | token 不匹配 | App 请求头 `x-wordshore-token` 与环境变量 `WORDSHORE_TOKEN` 一致 |

## 5. 风险兜底（与计划表一致）

12.12 晚若云链路仍未打通：切路线 C 保底——提交主体改为纯壳本地版（web-view 内核无云依赖照常可用），云函数代码与文档保留在 ZIP 内作为「可选云增强」，README 同步标注。赛题「打不开按档下限计分」，保底优先。

> AI生成
