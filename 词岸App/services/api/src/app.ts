/**
 * 词岸 · Hono 云函数 · 路由
 * 部署目标：天翼云函数计算（Node.js runtime）
 * 职责（克制边界）：
 *   /api/health          健康检查（设置页连通测试用）
 *   /api/backup  PUT     云备份上传（JSON body ≤ 2MB）
 *   /api/backup  GET     云备份下载（返回 JSON）
 *   /api/ai      POST    AI 讲解代理（转发到大模型 API，key 不落 App 端）
 */
import { Hono } from 'hono'
import { backupRoute } from './backup/store.js'
import { aiRoute } from './routes/ai.js'

const app = new Hono()

/* ---- CORS：未配置时不拦截；配置后仅放行显式来源。原生 uni.request 通常无 Origin，不受影响。 ---- */
const RAW_CORS_ORIGINS = (process.env.WORDSHORE_CORS_ORIGINS || '').trim()
const ALLOWED_ORIGINS = new Set(
  RAW_CORS_ORIGINS
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0)
)

app.use('*', async (c, next) => {
  const origin = c.req.header('origin') || ''
  if (RAW_CORS_ORIGINS && origin && !ALLOWED_ORIGINS.has(origin)) {
    return c.json({ ok: false, error: 'origin not allowed' }, 403)
  }
  if (origin) {
    c.header('Access-Control-Allow-Origin', origin)
    c.header('Vary', 'Origin')
  }
  c.header('Access-Control-Allow-Methods', 'GET,PUT,POST,OPTIONS')
  c.header('Access-Control-Allow-Headers', 'content-type,x-wordshore-token,x-wordshore-client')
  if (c.req.method === 'OPTIONS') return c.body(null, 204)
  await next()
})

/* ---- health 公开；备份与 AI 必须同时配置服务端口令和客户端口令。 ---- */
const TOKEN = process.env.WORDSHORE_TOKEN || ''
app.use('/api/*', async (c, next) => {
  if (c.req.path === '/api/health') {
    await next()
    return
  }
  if (!TOKEN) return c.json({ ok: false, error: 'server token not configured', degrade: 'local' }, 503)
  if (c.req.header('x-wordshore-token') !== TOKEN) {
    return c.json({ ok: false, error: 'unauthorized', degrade: 'local' }, 401)
  }
  c.header('Cache-Control', 'no-store')
  await next()
})

app.get('/api/health', (c) => c.json({ ok: true, service: 'wordshore-api', ts: Date.now() }))
app.route('/api/backup', backupRoute)
app.route('/api/ai', aiRoute)

app.notFound((c) => c.json({ ok: false, error: 'not found' }, 404))
app.onError((err, c) => {
  console.error('[wordshore-api] request failed:', err instanceof Error ? err.name : 'Error')
  return c.json({ ok: false, error: 'internal server error', degrade: 'local' }, 500)
})

export { app }
