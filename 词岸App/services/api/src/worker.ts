/**
 * Cloudflare Workers 入口（免费层可部署）
 * - 复用 Hono 与既有业务口径，运行时只依赖 Web API；
 * - 备份改用 Workers KV（未绑定时明确 503，不伪报成功）；
 * - 不再使用 Node:fs / node:crypto，避免 Workers 兼容坑。
 */
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'

type KVNamespace = {
  get(key: string): Promise<string | null>
  put(key: string, value: string): Promise<void>
  delete(key: string): Promise<void>
}

type Bindings = {
  WORDSHORE_TOKEN: string
  WORDSHORE_CORS_ORIGINS?: string
  WORDSHORE_AI_RATE_LIMIT?: string
  LLM_BASE_URL?: string
  LLM_API_KEY?: string
  LLM_MODEL?: string
  WORDSHORE_KV?: KVNamespace
}

const app = new Hono<{ Bindings: Bindings }>()

/* ---------------- 工具：Web Crypto ---------------- */
const encoder = new TextEncoder()

function hex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer)).map(byte => byte.toString(16).padStart(2, '0')).join('')
}

async function hmac(key: string, message: string): Promise<string> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const signature = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(message))
  return hex(signature)
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value))
  return hex(digest)
}

function withTimeout(ms: number): { signal: AbortSignal; cancel: () => void } {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  return { signal: controller.signal, cancel: () => clearTimeout(timer) }
}

/* ---------------- CORS ---------------- */
app.use('*', async (c, next) => {
  const origin = c.req.header('origin') || ''
  const allowed = (c.env.WORDSHORE_CORS_ORIGINS || '')
    .split(',')
    .map(item => item.trim())
    .filter(item => item.length > 0)
  if (origin && !allowed.includes(origin)) return c.json({ ok: false, error: 'origin not allowed' }, 403)
  if (origin) {
    c.header('Access-Control-Allow-Origin', origin)
    c.header('Vary', 'Origin')
  }
  c.header('Access-Control-Allow-Methods', 'GET,PUT,POST,OPTIONS')
  c.header('Access-Control-Allow-Headers', 'content-type,x-wordshore-token,x-wordshore-client')
  if (c.req.method === 'OPTIONS') return c.body(null, 204)
  await next()
})

/* ---------------- Token 鉴权 ---------------- */
app.use('/api/*', async (c, next) => {
  if (c.req.path === '/api/health') {
    await next()
    return
  }
  const token = c.env.WORDSHORE_TOKEN || ''
  if (!token) return c.json({ ok: false, error: 'server token not configured', degrade: 'local' }, 503)
  if (c.req.header('x-wordshore-token') !== token) {
    return c.json({ ok: false, error: 'unauthorized', degrade: 'local' }, 401)
  }
  c.header('Cache-Control', 'no-store')
  await next()
})

/* ---------------- health ---------------- */
app.get('/api/health', c => c.json({ ok: true, service: 'wordshore-api', ts: Date.now() }))

/* ---------------- backup ---------------- */
const backupRoute = new Hono<{ Bindings: Bindings }>()
const BACKUP_LIMIT = 2 * 1024 * 1024

function isWordshoreBackup(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const candidate = value as Record<string, unknown>
  return !!candidate.words
    && typeof candidate.words === 'object'
    && !Array.isArray(candidate.words)
    && Array.isArray(candidate.log)
}

async function backupKey(clientId: string, token: string): Promise<string | null> {
  if (!/^[A-Za-z0-9._-]{8,80}$/.test(clientId) || !token) return null
  const digest = await hmac(token, clientId)
  return `backup-${digest.slice(0, 24)}.json`
}

backupRoute
  .put('/', bodyLimit({
    maxSize: BACKUP_LIMIT,
    onError: c => c.json({ ok: false, error: 'backup too large (max 2MB)' }, 413)
  }), async c => {
    const kv = c.env.WORDSHORE_KV
    if (!kv) return c.json({ ok: false, error: 'backup storage not configured' }, 503)
    const key = await backupKey(c.req.header('x-wordshore-client') || '', c.env.WORDSHORE_TOKEN || '')
    if (!key) return c.json({ ok: false, error: 'missing or invalid x-wordshore-client' }, 400)

    const body = await c.req.text()
    if (!body) return c.json({ ok: false, error: 'empty backup' }, 400)
    try {
      if (!isWordshoreBackup(JSON.parse(body))) throw new Error('invalid')
    } catch {
      return c.json({ ok: false, error: 'not a wordshore backup' }, 400)
    }

    await kv.put(key, body)
    return c.json({ ok: true, savedAt: Date.now(), bytes: encoder.encode(body).length })
  })
  .get('/', async c => {
    const kv = c.env.WORDSHORE_KV
    if (!kv) return c.json({ ok: false, error: 'backup storage not configured' }, 503)
    const key = await backupKey(c.req.header('x-wordshore-client') || '', c.env.WORDSHORE_TOKEN || '')
    if (!key) return c.json({ ok: false, error: 'missing or invalid x-wordshore-client' }, 400)
    const data = await kv.get(key)
    if (!data) return c.json({ ok: false, error: 'no backup yet' }, 404)
    return c.text(data, 200, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store'
    })
  })

app.route('/api/backup', backupRoute)

/* ---------------- AI ---------------- */
const aiRoute = new Hono<{ Bindings: Bindings }>()
const SENT_PREFIX = '【长难句】'
const SYSTEM_PROMPT = `你是"词岸"的 CET-4 讲解助手。用户正在背单词，给出简洁、准确、有记忆点的中文讲解。
规则：1) 回答不超过 180 字；2) 优先讲词根拆解、高频搭配、近义辨析、真题例句理解；3) 不输出营销或无关内容；4) 只输出纯文本，不使用 HTML 或 Markdown。`
const SENT_SYSTEM_PROMPT = `你是 CET-4 长难句语法分析专家，擅长把句子拆成"成分 + 从句"两层。你只输出符合要求的 JSON，不输出任何其他内容。`
const SENT_USER_TEMPLATE = `请分析下面这个英语长难句，只输出一个 JSON 对象（不要 markdown 围栏）：

{"segments":[{"text":"原句连续片段","type":"成分类型","note":"中文判断依据(15~40字)"}],"clauses":[{"text":"原句中从句完整片段","type":"从句类型","note":"判断依据"}],"gloss":[{"w":"原句词或连续词组","t":"简洁中文释义","pos":"词性缩写"}],"trans":"整句通顺中文翻译"}

规则：
1. segments 把整句切分为连续语法成分段（从句内部也要照样切开）；所有段 text 按顺序拼接后必须与原句逐字符完全一致（含空格标点）。type 只能取：subject(主语)/predicate(谓语)/object(宾语)/predicative(表语)/attributive(定语)/adverbial(状语)/complement(补足语)/appositive(同位语)/parenthesis(插入语)/other(连词标点等)。从句类型不要写进 segments。
2. clauses 列出句中所有从句（主句不列）。type 只能取：subj_clause(主语从句)/obj_clause(宾语从句)/pred_clause(表语从句)/attr_clause(定语从句)/adv_clause(状语从句)/appos_clause(同位语从句)。从句允许嵌套但不允许部分重叠；text 必须是原句连续片段；无从句返回 []。
3. gloss 只收 CET-4 难度的词与连续词组，基础词不收。
4. trans 为整句翻译，符合中文表达习惯。

原句：{sentence}`

const RATE_WINDOW_MS = 60_000
const rateBuckets = new Map<string, { startedAt: number; count: number }>()

function configuredRateLimit(env: Bindings): number {
  const parsed = Number(env.WORDSHORE_AI_RATE_LIMIT || 10)
  return Number.isFinite(parsed) ? Math.max(1, Math.floor(parsed)) : 10
}

function allowRequest(key: string, limit: number): boolean {
  const now = Date.now()
  for (const [bucketKey, bucket] of rateBuckets) {
    if (now - bucket.startedAt >= RATE_WINDOW_MS) rateBuckets.delete(bucketKey)
  }
  const current = rateBuckets.get(key)
  if (!current || now - current.startedAt >= RATE_WINDOW_MS) {
    if (rateBuckets.size >= 5000) rateBuckets.clear()
    rateBuckets.set(key, { startedAt: now, count: 1 })
    return true
  }
  if (current.count >= limit) return false
  current.count += 1
  return true
}

aiRoute.post('/', bodyLimit({
  maxSize: 64 * 1024,
  onError: c => c.json({ ok: false, error: 'request too large', degrade: 'local' }, 413)
}), async c => {
  const payload = await c.req.json().catch(() => null)
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return c.json({ ok: false, error: 'invalid JSON body', degrade: 'local' }, 400)
  }

  const rawQ = typeof (payload as Record<string, unknown>).q === 'string' ? String((payload as Record<string, unknown>).q).trim() : ''
  const rawWord = typeof (payload as Record<string, unknown>).word === 'string' ? String((payload as Record<string, unknown>).word).trim() : ''
  if (!rawQ) return c.json({ ok: false, error: 'missing q', degrade: 'local' }, 400)

  const isSentence = rawQ.startsWith(SENT_PREFIX)
  const qMax = isSentence ? 1200 : 500
  if (rawQ.length > qMax || rawWord.length > 80) {
    return c.json({ ok: false, error: 'q or word too long', degrade: 'local' }, 400)
  }
  const q = rawQ.slice(0, qMax)
  const word = rawWord.slice(0, 80)

  const base = c.env.LLM_BASE_URL || ''
  const key = c.env.LLM_API_KEY || ''
  const model = c.env.LLM_MODEL || 'gpt-4o-mini'
  if (!base || !key) return c.json({ ok: false, error: 'llm not configured', degrade: 'local' }, 503)

  const tokenHash = (await sha256(`${c.req.header('x-wordshore-token') || ''}wordshore-ai`)).slice(0, 32)
  if (!allowRequest(`tok:${tokenHash}`, configuredRateLimit(c.env))) {
    c.header('Retry-After', '60')
    return c.json({ ok: false, error: 'rate limit exceeded', degrade: 'local' }, 429)
  }

  const rawEntry = (payload as Record<string, unknown>).entry
  const entry = rawEntry && typeof rawEntry === 'object' && !Array.isArray(rawEntry) ? rawEntry as Record<string, unknown> : {}
  const limits: Record<string, number> = { ipa: 100, zh: 300, ex: 600, exZh: 600, root: 300, coll: 300 }
  const filteredEntry: Record<string, string> = {}
  for (const [field, limit] of Object.entries(limits)) {
    const value = entry[field]
    if (typeof value === 'string' && value.trim()) filteredEntry[field] = value.trim().slice(0, limit)
  }

  const userMsg = isSentence
    ? SENT_USER_TEMPLATE.replace('{sentence}', q.slice(SENT_PREFIX.length).trim())
    : (word ? `当前词条：${word}\n词条资料：${JSON.stringify(filteredEntry)}\n用户问题：${q}` : q)
  const systemMsg = isSentence ? SENT_SYSTEM_PROMPT : SYSTEM_PROMPT
  const maxTokens = isSentence ? 2200 : 400
  const answerMax = isSentence ? 4000 : 1200
  const temperature = isSentence ? 0.2 : 0.6
  const timeout = withTimeout(isSentence ? 25_000 : 15_000)

  try {
    const endpoint = new URL(base)
    if (endpoint.protocol !== 'https:' && endpoint.protocol !== 'http:') throw new Error('unsupported protocol')
    const url = base.replace(/\/$/, '') + '/chat/completions'
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemMsg },
          { role: 'user', content: userMsg }
        ],
        max_tokens: maxTokens,
        temperature
      }),
      signal: timeout.signal
    })
    if (!response.ok) return c.json({ ok: false, error: 'llm upstream unavailable', degrade: 'local' }, 502)
    const data = await response.json() as { choices?: Array<{ message?: { content?: unknown } }> }
    const content = data.choices?.[0]?.message?.content
    const answer = typeof content === 'string' ? content.trim().slice(0, answerMax) : ''
    if (!answer) return c.json({ ok: false, error: 'empty answer', degrade: 'local' }, 502)
    return c.json({ ok: true, answer })
  } catch {
    return c.json({ ok: false, error: 'llm unavailable', degrade: 'local' }, 502)
  } finally {
    timeout.cancel()
  }
})

app.route('/api/ai', aiRoute)

app.notFound(c => c.json({ ok: false, error: 'not found' }, 404))
app.onError((_, c) => c.json({ ok: false, error: 'internal server error', degrade: 'local' }, 500))

export default app
