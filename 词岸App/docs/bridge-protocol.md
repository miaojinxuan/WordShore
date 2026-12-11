# web-view 双向桥接协议（v1.1）

原生壳（uni-app x）与 H5 内核（web-view 内页面）之间的唯一消息通道。所有消息均表示为：

`{ type: string, payload?: string | object }`

H5 发往原生时，整个消息经 `JSON.stringify()` 后调用 `uni.webView.postMessage()`；原生发往 H5 时，通过 `WebViewContext.evalJS()` 调用 `window.__WORDSHORE__.onNativeMessage(message)`。

## H5 → 原生

| type | payload | 语义 |
|---|---|---|
| `ready` | 空字符串 | H5 内核加载完成，原生同步设置 |
| `backup.upload` | 完整备份 JSON 字符串 | 请求上传本机备份 |
| `backup.download` | 空字符串 | 请求读取当前安装对应的云备份 |
| `backup.result` | `{ ok, message }` | H5 已完成上传或恢复校验，向原生设置页报告真实结果 |
| `ai.ask` | `{ q, word, entry }` 的 JSON 字符串 | 请求云端 AI；原生网络层必须原样发送，不能再次包装成 `{ q: 字符串 }` |

## 原生 → H5

| type | payload | 语义 |
|---|---|---|
| `cloudConfig` | `{ enabled, baseUrl }` | 云开关与根地址；同步口令不下发到 H5 |
| `examDate` | `YYYY-MM-DD` | 考试日期同步 |
| `backup.request` | 空字符串 | 原生设置页请求 H5 导出并上传备份 |
| `restore.request` | 空字符串 | 原生设置页请求 H5 恢复云备份 |
| `backup.ok` / `backup.fail` | 说明文字 | 上传结果回执 |
| `backup.data` | 云端备份 JSON 字符串 | H5 校验结构与冲突后写入 localStorage，再报告 `backup.result` |
| `ai.answer` | 云端纯文本答案 | AI 请求成功 |
| `ai.local` | 失败原因 | H5 使用本地规则讲解，不阻塞学习 |

## 原生侧实现要点

```ts
let webviewContext: WebViewContext | null = null
webviewContext = uni.createWebViewContext('hybridWeb', this)
const message = { type: 'examDate', payload: '2027-06-19' }
webviewContext?.evalJS(
  'window.__WORDSHORE__&&window.__WORDSHORE__.onNativeMessage(' + JSON.stringify(message) + ');'
)
```

WebViewContext 不挂到 Vue 响应式 data 上。页面卸载时注销 `uni.$on` 监听并释放上下文。

## H5 侧实现要点

```js
window.__WORDSHORE__ = {
  onNativeMessage(msg) {
    if (typeof msg === 'string') msg = JSON.parse(msg)
    cloudBridge.dispatch(msg)
  }
}
uni.webView.postMessage(JSON.stringify({ type, payload }))
```

`cloud.js` 通过动态 `available` getter 在每次操作时重新检测 `uni.webView`，纯浏览器中云备份按钮停用，JSON 导入导出仍可用。`once()` 回调触发后立即注销；`dispatch()` 使用监听器快照遍历，避免自移除导致同事件的后续监听器被跳过。

## 超时与数据保护

- H5 云操作等待：备份 14 秒、AI 22 秒，均不低于原生壳（备份 12 秒、AI 20 秒），避免慢云端回答未到、H5 已先行降级；超时必降级，绝不阻塞 UI。
- 恢复前必须确认覆盖；云端日志更少或保存时间更晚不再单独判“旧”，仅以保存时间（savedAt）判定并提示。
- 云端存储键由 `HMAC-SHA256(服务端口令, x-wordshore-client)` 派生：仅知他人安装标识无法读到对方备份；鉴权仍用 `x-wordshore-token`，二者只存原生本地存储。
- AI 限流按口令哈希分桶计数，不信任客户端自报的安装标识头；同一口令下的安装共享限额。
- 桥接或云端失败不删除、不覆盖本机学习数据；AI 始终保留本地规则答案。
- 页面脚本错误与云端错误不应阻断刷词、听写、速查和统计。

> AI生成
