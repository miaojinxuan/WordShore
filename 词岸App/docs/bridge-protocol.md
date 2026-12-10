# web-view 双向桥接协议（v1）

原生壳（uni-app x）与 H5 内核（web-view 内页面）之间的唯一通道。所有消息都是 JSON：
`{ type: string, payload?: string | object }`

## H5 → 原生（经 web-view 的 postMessage 事件）

| type | payload | 语义 |
|---|---|---|
| `ready` | — | H5 内核加载完成（原生侧清除"加载中"态） |
| `backup.upload` | 完整备份 JSON 字符串 | 请求上传云备份（导出自 localStorage） |
| `backup.download` | — | 请求从云端拉备份（拿到后写回 localStorage） |
| `ai.ask` | `{ q, word, entry }` | 请求云端 AI 讲解 |

## 原生 → H5（经 `window.__WORDSHORE__.onNativeMessage(msg)`）

| type | payload | 语义 |
|---|---|---|
| `cloudConfig` | `{ enabled, baseUrl }` | 云开关与端点同步给 H5 |
| `backup.ok` / `backup.fail` | 说明文字 | 上传结果回执 |
| `backup.data` | 云端备份 JSON 字符串 | 恢复数据回填（H5 校验后写 localStorage 并刷新） |
| `ai.answer` | 讲解 HTML/文本 | 云端讲解成功 |
| `ai.local` | 失败原因 | 云端不可用，H5 立即降级本地规则引擎 |

## H5 侧桥实现要点

```js
window.__WORDSHORE__ = {
  onNativeMessage(msg) { /* 按 msg.type 分发到各回调 */ }
}
// H5 → 原生：
uni.webView ? uni.webView.postMessage(JSON.stringify({ type, payload }))
            : (window.__wordshoreNativeQueue ||= []).push({ type, payload })
// 在真实 uni-app x web-view 环境里，页面需引官方 web-view 扩展 JS（uni.webview.js / uni.webview.1.5.2.js），
// postMessage 才会进入 @message 事件；H5 桥检测不到 uni.webView 时静默禁用云功能（本地功能不受影响）。
```

## 降级总原则

任何桥接异常（`uni.webView` 不存在、原生回调超时 8s、云端 4xx/5xx），H5 一律静默回退本地实现；云功能是纯增量，不参与任何核心路径。

> AI生成
