# 云函数部署手册（Hono）

> 当前推荐部署目标：**Cloudflare Workers**。天翼云函数计算保留为备选路径，但触发器配置成本较高，校赛阶段不再优先推荐。
> 目标：把 `services/api` 部署为公网 HTTP 后端，对外提供 `/api/health`、`/api/backup`、`/api/ai`。
> 云功能是可选增强；云端未部署时，网页本体的本地学习功能不受影响。

## 0. 前置

- [ ] 已注册 Cloudflare 账号，并准备免费 Workers 额度
- [ ] 本机 Node.js ≥ 20：`node -v`
- [ ] 已准备高强度同步口令；生产环境不要使用文档示例值
- [ ] 已明确持久存储方案：推荐绑定 Workers KV；未绑定时备份接口明确返回 503

## 1. 本地构建与连调

在 Windows PowerShell 执行：

```powershell
cd D:\天翼云\词岸App\services\api
npm install
npm run typecheck
npm run build
```

本地 Cloudflare Workers 开发服务：

```powershell
npm run dev:cf
```

默认地址：`http://127.0.0.1:8787`

本地需要以下环境变量（可写入项目根的 `.dev.vars`，该文件已加入 `.gitignore`，不要提交）：

```text
WORDSHORE_TOKEN=本地测试口令
WORDSHORE_KV=本地KV绑定名
LLM_BASE_URL=本地大模型端点
LLM_API_KEY=本地大模型密钥
LLM_MODEL=本地模型名
```

## 2. 部署到 Cloudflare Workers

```powershell
cd D:\天翼云\词岸App\services\api
npm run deploy:cf
```

`wrangler.jsonc` 已指向 `src/worker.ts`，该入口：

- 不依赖 Node.js 内置模块；
- 使用 Web Crypto 计算 HMAC 与哈希；
- 备份改用 Workers KV，未绑定 `WORDSHORE_KV` 时返回 503；
- AI 走 `fetch` + `AbortController`，超时自动降级。

> 免费层额度以 Cloudflare 官方为准；`*.workers.dev` 域名在中国大陆访问可能不稳定，校赛演示可用，正式对外建议绑自定义域名或仅作为备选后端。

需要在 Cloudflare Dashboard 中创建并绑定：

| 绑定 / 变量 | 用途 | 要求 |
|---|---|---|
| `WORDSHORE_KV` | 备份持久存储 | 建议绑定；不绑定时备份不可用 |
| `WORDSHORE_TOKEN` | 备份与 AI 的同步口令 | 必填；未配置时受保护接口返回 503 |
| `LLM_BASE_URL` | OpenAI 兼容端点 | AI 功能需要 |
| `LLM_API_KEY` | 模型密钥，仅存云端 | AI 功能需要 |
| `LLM_MODEL` | 模型名 | 可选 |
| `WORDSHORE_CORS_ORIGINS` | 允许浏览器直连的来源，逗号分隔 | 可选；未配置时不限制 Origin，配置后只放行显式来源，不要填 `*` |
| `WORDSHORE_AI_RATE_LIMIT` | 每口令每分钟 AI 请求上限 | 可选，默认 10 |

部署成功后，访问 Workers 生成的 URL：

```text
https://<worker-name>.<account>.workers.dev/api/health
```

预期返回 `200` 和 `"service":"wordshore-api"`。

## 3. 天翼云函数计算（备选）

如仍要部署到天翼云函数计算，保持 `src/index.ts` 与 `npm run build` 流程不变；根目录的 `index.js` 仅作为该平台的最外层入口转发文件，Cloudflare Workers 路径不使用它。

## 4. App 配置

在「设置 → 云增强」填写：

- 云端地址：填 Workers 域名根路径，例如 `https://<worker-name>.<account>.workers.dev`，不要重复添加 `/api`；客户端会自动规范末尾 `/api`。
- 同步口令：与 `WORDSHORE_TOKEN` 完全一致。
- 每个 App 安装会自动生成不含个人信息的 `x-wordshore-client`，云端据此隔离备份。

口令只保存在本机原生存储，并随备份/AI 请求发送到所配置的云端；不要写入网址、源码或截图。

## 5. 部署后验收

- [ ] `GET /api/health` 无口令也返回 200。
- [ ] 无 `x-wordshore-token` 调用备份/AI 返回 401；服务端未配置口令时返回 503。
- [ ] 缺少或非法 `x-wordshore-client` 返回 400。
- [ ] 使用安装 A 上传后，安装 B 查询应为 404，不能读到 A 的备份。
- [ ] A、B 分别上传后，各自只能读到自己的备份。
- [ ] 携带自己口令 + 他人 clientId 无法读到他人备份（存储键由口令派生，文件名不含 clientId）。
- [ ] AI 限流尽力而为：同一 Worker 实例内按口令计数，超过可返回 429；跨实例不保证严格限流。
- [ ] 配置 `WORDSHORE_CORS_ORIGINS` 后，非白名单 Origin 返回 403；未配置时不限制 Origin；响应不使用 `Access-Control-Allow-Origin: *`。
- [ ] 未配置 LLM 时，`POST /api/ai` 返回 503 和 `degrade:"local"`，App 使用本地讲解。
- [ ] 云端备份恢复前出现覆盖确认；旧备份冲突会再次提示。
- [ ] App 设置页显示 H5 校验后的最终备份/恢复结果，而不是仅显示网络下载成功。

本地回归应覆盖健康检查、鉴权、安装隔离、CORS、AI 降级与函数入口；测试脚本和测试备份不属于提交产物。

## 6. 常见问题

| 症状 | 原因 | 处理 |
|---|---|---|
| health 200，backup 503 | 未配置服务端口令或持久存储 | 分别检查 `WORDSHORE_TOKEN` 与 Workers KV / OOS / 持久卷配置 |
| backup 401 | App 口令与服务端不一致 | 核对同步口令，不要放进 URL |
| backup 400 | 缺少安装标识或备份结构错误 | 使用最新 App 壳；确认备份含对象 `words` 和数组 `log` |
| health 通但 backup 404 | 该安装尚无备份，或网关未放行 PUT/GET | 先上传；再核对触发器方法 |
| 浏览器跨域 403 | 已配置 CORS 白名单，但 Origin 不在其中 | 配置完整来源，包括协议和端口；未配置白名单时不限制 Origin |
| AI 503 / 429 / 504 | 未配置模型、触发限流或上游超时 | 均为可预期降级，本地学习不受影响 |
| 上传超过 2MB 返回 413 | 备份体积上限 | 精简历史日志后再上传 |

## 7. 风险兜底

若云链路未能在演示前打通，提交仍以 `apps/shell/static/hybrid/web/index.html` 为本体：双击即用、断网可学、JSON 可迁移。云函数代码可保留为可选增强，但不要宣称未部署或未验证的能力已经上线。

> AI生成
