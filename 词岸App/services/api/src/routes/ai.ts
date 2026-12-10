/**
 * AI 讲解代理 · /api/ai
 * 职责：把 App 端的提问（当前词 + 问题）转发到大模型 API；
 * API key 只在云端环境变量，绝不下发到 App 端。
 * env：LLM_BASE_URL（OpenAI 兼容端点）/ LLM_API_KEY / LLM_MODEL
 * 未配置时返回 ok:false —— App 端自动降级到本地规则引擎讲解。
 */
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'

export const aiRoute = new Hono()

const SYSTEM_PROMPT = `你是"词岸"的 CET-4 讲解助手。用户正在背单词，给出简洁、准确、有记忆点的中文讲解。
规则：1) 回答不超过 180 字；2) 优先讲词根拆解、高频搭配、近义辨析、真题例句理解；3) 不输出营销或无关内容；4) 只输出纯文本，不使用 HTML 或 Markdown。`

const RATE_WINDOW_MS = 60_000
const configuredRateLimit = Number(process.env.WORDSHORE_AI_RATE_LIMIT || 10)
const RATE_LIMIT = Number.isFinite(configuredRateLimit) ? Math.max(1, Math.floor(configuredRateLimit)) : 10
const rateBuckets = new Map<string, { startedAt: number; count: number }>()

type EntryPayload = Record<string, string>

type ChatCompletion = {
  choices?: Array<{ message?: { content?: unknown } }>
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function text(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function allowRequest(key: string): boolean {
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
  if (current.count >= RATE_LIMIT) return false
  current.count += 1
  return true
}

aiRoute.post('/', bodyLimit({
  maxSize: 64 * 1024,
  onError: (c) => c.json({ ok: false, error: 'request too large', degrade: 'local' }, 413)
}), async (c) => {
  const payload = record(await c.req.json().catch(() => null))
  if (!payload) return c.json({ ok: false, error: 'invalid JSON body', degrade: 'local' }, 400)

  const q = text(payload.q, 500)
  const word = text(payload.word, 80)
  if (!q) return c.json({ ok: false, error: 'missing q', degrade: 'local' }, 400)
  if (text(payload.q, 501).length > 500 || text(payload.word, 81).length > 80) {
    return c.json({ ok: false, error: 'q or word too long', degrade: 'local' }, 400)
  }

  const base = process.env.LLM_BASE_URL
  const key = process.env.LLM_API_KEY
  const model = process.env.LLM_MODEL || 'gpt-4o-mini'
  if (!base || !key) {
    return c.json({ ok: false, error: 'llm not configured', degrade: 'local' }, 503)
  }

  const client = text(c.req.header('x-wordshore-client'), 80)
    || text(c.req.header('x-forwarded-for'), 100)
    || 'anonymous'
  if (!allowRequest(client)) {
    c.header('Retry-After', '60')
    return c.json({ ok: false, error: 'rate limit exceeded', degrade: 'local' }, 429)
  }

  const rawEntry = record(payload.entry) || {}
  const entry: EntryPayload = {}
  const limits: Record<string, number> = { ipa: 100, zh: 300, ex: 600, exZh: 600, root: 300, coll: 300 }
  for (const [field, limit] of Object.entries(limits)) {
    const value = text(rawEntry[field], limit)
    if (value) entry[field] = value
  }
  const userMsg = word
    ? `当前词条：${word}\n词条资料：${JSON.stringify(entry)}\n用户问题：${q}`
    : q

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
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userMsg }
        ],
        max_tokens: 400,
        temperature: 0.6
      }),
      signal: AbortSignal.timeout(15_000)
    })
    if (!response.ok) {
      return c.json({ ok: false, error: 'llm upstream unavailable', degrade: 'local' }, 502)
    }
    const data = await response.json() as ChatCompletion
    const content = data.choices?.[0]?.message?.content
    const answer = typeof content === 'string' ? content.trim().slice(0, 1200) : ''
    if (!answer) return c.json({ ok: false, error: 'empty answer', degrade: 'local' }, 502)
    return c.json({ ok: true, answer })
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')
    return c.json({ ok: false, error: timedOut ? 'llm timeout' : 'llm unavailable', degrade: 'local' }, timedOut ? 504 : 502)
  }
})
