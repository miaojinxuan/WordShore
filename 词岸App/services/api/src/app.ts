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

/* ---- CORS：允许 H5 内核浏览器直连演示模式跨域访问（App 端走原生桥不受影响） ---- */
app.use('*', async (c, next) => {
  c.header('Access-Control-Allow-Origin', '*')
  c.header('Access-Control-Allow-Methods', 'GET,PUT,POST,OPTIONS')
  c.header('Access-Control-Allow-Headers', 'content-type,x-wordshore-token')
  if (c.req.method === 'OPTIONS') return c.text('', 204)
  await next()
})

/* ---- 极简鉴权：App 端设置页配置的同步口令（防接口被滥用刷量） ---- */
const TOKEN = process.env.WORDSHORE_TOKEN || ''
app.use('/api/*', async (c, next) => {
  if (TOKEN && c.req.header('x-wordshore-token') !== TOKEN) {
    return c.json({ ok: false, error: 'unauthorized' }, 401)
  }
  await next()
})

app.get('/api/health', (c) => c.json({ ok: true, service: 'wordshore-api', ts: Date.now() }))
app.route('/api/backup', backupRoute)
app.route('/api/ai', aiRoute)

app.notFound((c) => c.json({ ok: false, error: 'not found' }, 404))
app.onError((err, c) => c.json({ ok: false, error: String(err && err.message || err) }, 500))

export { app }
