/**
 * 天翼云函数计算 · 入口适配层
 *
 * 说明：不同函数平台的 HTTP 触发器事件结构不同（API 网关代理格式、
 * 自定义 runtime 等）。本文件把平台差异收敛到一个 handler 对象，
 * 部署时按控制台文档选择对应导出；其余代码零改动。
 *   - ctyunGatewayHandler：API 网关 / HTTP 触发器（请求-响应代理模式）
 *   - tencentCompatible：  兼容 Serverless 类通用事件结构（备用）
 */
import { app } from './app.js'

/* ---- 通用：把平台事件转成 Web 标准Request ---- */
function toWebRequest(ev) {
  const method = (ev.httpMethod || ev.method || 'GET').toUpperCase()
  const path = ev.path || ev.requestContext && ev.requestContext.path || '/'
  const qs = ev.queryStringParameters ? Object.entries(ev.queryStringParameters)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&') : ''
  const headers = ev.headers || {}
  const body = ev.body ? (ev.isBase64Encoded ? Buffer.from(ev.body, 'base64').toString() : ev.body) : undefined
  const url = 'https://internal' + path + (qs ? '?' + qs : '')
  return new Request(url, { method, headers, body })
}

/* ---- 通用：把 Response 转回平台格式 ---- */
async function toPlatformResult(res) {
  const body = await res.text()
  const headers = {}
  res.headers.forEach((v, k) => { headers[k] = v })
  return {
    isBase64Encoded: false,
    statusCode: res.status,
    headers,
    body
  }
}

/* ---- 天翼云函数计算 HTTP 触发器 ---- */
export async function handler(ev) {
  const res = await app.fetch(toWebRequest(ev))
  return toPlatformResult(res)
}

/* ---- 兼容 Express 风格（自定义 runtime / 本地 Node 起服务调试用） ---- */
import http from 'node:http'
if (process.env.WORDSHORE_STANDALONE === '1') {
  const server = http.createServer(async (req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', async () => {
      const body = Buffer.concat(chunks).toString()
      const url = 'https://internal' + req.url
      const fetchRes = await app.fetch(new Request(url, { method: req.method, headers: req.headers, body: body || undefined }))
      const out = await fetchRes.text()
      res.writeHead(fetchRes.status, { 'content-type': 'application/json; charset=utf-8' })
      res.end(out)
    })
  })
  server.listen(Number(process.env.PORT || 3000), () =>
    console.log('[wordshore-api] standalone mode on :' + (process.env.PORT || 3000)))
}

export { app }
