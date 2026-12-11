# 天翼云函数计算 · 部署手册（Hono）

> 目标：把 `services/api` 部署为云函数，对外提供 `/api/health`、`/api/backup`、`/api/ai`。
> 云功能是可选增强；云端未部署时，网页本体的本地学习功能不受影响。

## 0. 前置

- [ ] 天翼云账号已注册并实名，已开通函数计算
- [ ] 本机 Node.js ≥ 20：`node -v`
- [ ] 已准备高强度同步口令；生产环境不要使用文档示例值
- [ ] 已明确持久存储方案：正式 OOS/KV 适配，或自定义 runtime 的持久挂载目录

## 1. 构建与本地连调

在 Windows PowerShell 执行：

```powershell
cd D:\天翼云\词岸App\services\api
npm install
npm run build
npm run typecheck
```

启动本地服务：

```powershell
$env:WORDSHORE_TOKEN='local-test-token'  # 仅本地测试；生产请更换
npm run dev
```

另开终端检查：

```powershell
Invoke-RestMethod http://localhost:3000/api/health
```

standalone 默认把备份写到 `services/api/.wordshore-data/`，该目录已被 `.gitignore` 排除。可通过 `WORDSHORE_BACKUP_DIR` 改成其他本地测试目录。不要使用系统临时目录冒充持久备份。

## 2. 部署到天翼云函数计算

1. 创建 Node.js 函数，上传包含 `dist/`、`node_modules/`、`package.json`、`package-lock.json` 的 ZIP。
2. 入口/Handler 按控制台要求选择 `index.handler`。`src/index.ts` 负责把 HTTP 触发器事件归一为 Web Standard `Request`；若实际网关事件字段不同，只需调整 `toWebRequest()`。
3. 绑定 HTTP 触发器/API 网关，放行 GET、PUT、POST、OPTIONS。
4. 配置环境变量：

| 变量 | 用途 | 要求 |
|---|---|---|
| `WORDSHORE_TOKEN` | 备份与 AI 的同步口令 | 受保护接口必填；未配置时这些接口安全地返回 503 |
| `WORDSHORE_CORS_ORIGINS` | 允许浏览器直连的来源，逗号分隔 | 仅需要跨域时配置；不要填 `*` |
| `WORDSHORE_BACKUP_DIR` | 自定义 runtime 的持久挂载目录 | 仅确认为持久卷时使用；普通函数临时目录不算持久备份 |
| `LLM_BASE_URL` | OpenAI 兼容端点，如 `https://.../v1` | AI 功能需要 |
| `LLM_API_KEY` | 模型密钥，仅存云端 | AI 功能需要 |
| `LLM_MODEL` | 模型名 | 可选 |
| `WORDSHORE_AI_RATE_LIMIT` | 每口令每分钟 AI 请求上限（限流按口令哈希分桶，不信客户端自报的安装标识） | 可选，默认 10 |

**普通函数环境要实现真实云备份，仍需按 `OOS-ADAPTER.md` 接入官方对象存储或 KV SDK。** 当前代码在没有持久存储配置时返回 503，不会隐式写临时文件，也不会伪报上传成功。

**存储键绑定**：备份落盘文件名 = `HMAC-SHA256(WORDSHORE_TOKEN, x-wordshore-client)` 前 24 位十六进制；仅知他人 clientId 无法读/写对方备份，只有同时学握口令与安装标识才可访问对应桶。

## 3. App 配置

在「设置 → 云增强」填写：

- 云端地址：填域名根路径，例如 `https://xxxx.ctyun.cn`，不要重复添加 `/api`；客户端会自动规范末尾 `/api`。
- 同步口令：与 `WORDSHORE_TOKEN` 完全一致。
- 每个 App 安装会自动生成不含个人信息的 `x-wordshore-client`，云端据此隔离备份。

口令只保存在本机原生存储，并随备份/AI 请求发送到所配置的云端；不要写入网址、源码或截图。

## 4. 部署后验收

- [ ] `GET /api/health` 无口令也返回 200。
- [ ] 无 `x-wordshore-token` 调用备份/AI 返回 401；服务端未配置口令时返回 503。
- [ ] 缺少或非法 `x-wordshore-client` 返回 400。
- [ ] 使用安装 A 上传后，安装 B 查询应为 404，不能读到 A 的备份。
- [ ] A、B 分别上传后，各自只能读到自己的备份。
- [ ] 携带自己口令 + 他人 clientId 无法读到他人备份（存储键由口令派生，文件名不含 clientId）。
- [ ] AI 限流按口令计数：同口令换不同 client 头仍共用同一限额，超过返回 429。
- [ ] 非白名单 Origin 返回 403；响应不使用 `Access-Control-Allow-Origin: *`。
- [ ] 未配置 LLM 时，`POST /api/ai` 返回 503 和 `degrade:"local"`，App 使用本地讲解。
- [ ] 云端备份恢复前出现覆盖确认；旧备份冲突会再次提示。
- [ ] App 设置页显示 H5 校验后的最终备份/恢复结果，而不是仅显示网络下载成功。

本地回归应覆盖健康检查、鉴权、安装隔离、CORS、AI 降级与函数入口；测试脚本和测试备份不属于提交产物。

## 5. 常见问题

| 症状 | 原因 | 处理 |
|---|---|---|
| health 200，backup 503 | 未配置服务端口令或持久存储 | 分别检查 `WORDSHORE_TOKEN` 与 OOS/KV/持久卷配置 |
| backup 401 | App 口令与服务端不一致 | 核对同步口令，不要放进 URL |
| backup 400 | 缺少安装标识或备份结构错误 | 使用最新 App 壳；确认备份含对象 `words` 和数组 `log` |
| health 通但 backup 404 | 该安装尚无备份，或网关未放行 PUT/GET | 先上传；再核对触发器方法 |
| 浏览器跨域 403 | Origin 未加入白名单 | 配置完整来源，包括协议和端口 |
| AI 503 / 429 / 504 | 未配置模型、触发限流或上游超时 | 均为可预期降级，本地学习不受影响 |
| 上传超过 2MB 返回 413 | 备份体积上限 | 精简历史日志后再上传 |

## 6. 风险兜底

若云链路未能在演示前打通，提交仍以 `apps/shell/static/hybrid/web/index.html` 为本体：双击即用、断网可学、JSON 可迁移。云函数代码可保留为可选增强，但不要宣称未部署或未验证的能力已经上线。

> AI生成
