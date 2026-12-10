/**
 * 天翼云函数计算 · 入口适配层
 *
 * 说明：不同函数平台的 HTTP 触发器事件结构不同（API 网关代理格式、
 * 自定义 runtime 等）。本文件把平台差异收敛到 `handler`，
 * 部署时按控制台文档配置该导出；其余代码零改动。
 *   - handler：天翼云 API 网关 / HTTP 触发器事件适配
 *   - standalone：本地或自定义 Node runtime 的 HTTP 服务
 */
import { app } from './app.js'

type HeaderValues = Record<string, string | string[] | undefined>

type PlatformEvent = {
  httpMethod?: string
  method?: string
  path?: string
  requestContext?: { path?: string }
  queryStringParameters?: Record<string, unknown>
  headers?: HeaderValues
  body?: string | null
  isBase64Encoded?: boolean
}

function toHeaders(values: HeaderValues): Headers {
  const headers = new Headers()
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(',') : value)
  }
  return headers
}

/* ---- 通用：把平台事件转成 Web 标准 Request ---- */
function toWebRequest(ev: PlatformEvent): Request {
  const method = (ev.httpMethod || ev.method || 'GET').toUpperCase()
  const path = ev.path || ev.requestContext?.path || '/'
  const qs = ev.queryStringParameters
    ? Object.entries(ev.queryStringParameters).map(([key, value]) => {
        const normalized = Array.isArray(value) ? value.join(',') : String(value)
        return `${encodeURIComponent(key)}=${encodeURIComponent(normalized)}`
      }).join('&')
    : ''
  const body = ev.body && method !== 'GET' && method !== 'HEAD'
    ? (ev.isBase64Encoded ? Buffer.from(ev.body, 'base64').toString('utf8') : ev.body)
    : undefined
  const url = 'https://internal' + path + (qs ? '?' + qs : '')
  return new Request(url, { method, headers: toHeaders(ev.headers || {}), body })
}

/* ---- 通用：把 Response 转回平台格式 ---- */
async function toPlatformResult(res: Response) {
  const body = await res.text()
  const headers: Record<string, string> = {}
  res.headers.forEach((v, k) => { headers[k] = v })
  return {
    isBase64Encoded: false,
    statusCode: res.status,
    headers,
    body
  }
}

/* ---- 天翼云函数计算 HTTP 触发器 ---- */
export async function handler(ev: PlatformEvent) {
  const res = await app.fetch(toWebRequest(ev))
  return toPlatformResult(res)
}

/* ---- 本地/自定义 runtime：只在 standalone 模式动态加载 node:http。 ---- */
async function startStandalone(): Promise<void> {
  const { createServer } = await import('node:http')
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = []
    let received = 0
    const maxBufferedBytes = 3 * 1024 * 1024
    req.on('data', (chunk: Buffer) => {
      received += chunk.length
      if (received <= maxBufferedBytes) chunks.push(chunk)
    })
    req.on('end', async () => {
      if (received > maxBufferedBytes) {
        res.writeHead(413, { 'content-type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ ok: false, error: 'request too large' }))
        return
      }
      try {
        const body = Buffer.concat(chunks).toString('utf8')
        const method = req.method || 'GET'
        const request = new Request('https://internal' + (req.url || '/'), {
          method,
          headers: toHeaders(req.headers),
          body: body && method !== 'GET' && method !== 'HEAD' ? body : undefined
        })
        const fetchRes = await app.fetch(request)
        const out = await fetchRes.text()
        const headers: Record<string, string> = {}
        fetchRes.headers.forEach((value, key) => {
          if (key !== 'transfer-encoding') headers[key] = value
        })
        res.writeHead(fetchRes.status, headers)
        res.end(out)
      } catch {
        res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' })
        res.end(JSON.stringify({ ok: false, error: 'standalone server error' }))
      }
    })
  })
  server.listen(Number(process.env.PORT || 3000), () => {
    console.log('[wordshore-api] standalone mode on :' + (process.env.PORT || 3000))
  })
}

if (process.env.WORDSHORE_STANDALONE === '1') {
  startStandalone().catch(() => {
    console.error('[wordshore-api] failed to start standalone server')
    process.exitCode = 1
  })
}

export { app }
