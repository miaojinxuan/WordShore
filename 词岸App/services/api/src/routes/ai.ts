/**
 * AI 讲解代理 · /api/ai
 * 职责：把 App 端的提问（当前词 + 问题）转发到大模型 API；
 * API key 只在云端环境变量，绝不下发到 App 端。
 * env：LLM_BASE_URL（OpenAI 兼容端点）/ LLM_API_KEY / LLM_MODEL
 * 未配置时返回 ok:false —— App 端自动降级到本地规则引擎讲解。
 */
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { createHash } from 'node:crypto'
import { SENT_PREFIX, SENT_SYSTEM_PROMPT, SENT_USER_TEMPLATE, SYSTEM_PROMPT } from '../prompts.js'

export const aiRoute = new Hono()

/** 长难句成分分析模式：q 以【长难句】开头时启用。
 *  schema 设计借鉴 MIT 项目 water0523/kaoyan-sentence-analyzer 的两层正交模型。 */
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

/** 限流桶键：以已鉴权口令的哈希为准。
 *  不再信任客户端自报的 x-wordshore-client —— 否则换随机 client 头即可绕过限额；
 *  同一口令下的所有安装共享一个桶，攻击者没有口令就无法通过前置鉴权。 */
function bucketKeyForToken(token: string): string {
  return 'tok:' + createHash('sha256').update(token).update('wordshore-ai').digest('hex').slice(0, 32)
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

  const rawQ = typeof payload.q === 'string' ? payload.q.trim() : ''
  const rawWord = typeof payload.word === 'string' ? payload.word.trim() : ''
  if (!rawQ) return c.json({ ok: false, error: 'missing q', degrade: 'local' }, 400)
  const isSentence = rawQ.startsWith(SENT_PREFIX)
  const qMax = isSentence ? 1200 : 500
  if (rawQ.length > qMax || rawWord.length > 80) {
    return c.json({ ok: false, error: 'q or word too long', degrade: 'local' }, 400)
  }
  const q = rawQ.slice(0, qMax)
  const word = rawWord.slice(0, 80)

  const base = process.env.LLM_BASE_URL
  const key = process.env.LLM_API_KEY
  const model = process.env.LLM_MODEL || 'gpt-4o-mini'
  if (!base || !key) {
    return c.json({ ok: false, error: 'llm not configured', degrade: 'local' }, 503)
  }

  if (!allowRequest(bucketKeyForToken(c.req.header('x-wordshore-token') || ''))) {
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
  const userMsg = isSentence
    ? SENT_USER_TEMPLATE.replace('{sentence}', q.slice(SENT_PREFIX.length).trim())
    : (word ? `当前词条：${word}\n词条资料：${JSON.stringify(entry)}\n用户问题：${q}` : q)
  const systemMsg = isSentence ? SENT_SYSTEM_PROMPT : SYSTEM_PROMPT
  const answerMax = isSentence ? 4000 : 1200
  const maxTokens = isSentence ? 2200 : 400
  const temperature = isSentence ? 0.2 : 0.6
  const timeoutMs = isSentence ? 25_000 : 15_000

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
      signal: AbortSignal.timeout(timeoutMs)
    })
    if (!response.ok) {
      return c.json({ ok: false, error: 'llm upstream unavailable', degrade: 'local' }, 502)
    }
    const data = await response.json() as ChatCompletion
    const content = data.choices?.[0]?.message?.content
    const answer = typeof content === 'string' ? content.trim().slice(0, answerMax) : ''
    if (!answer) return c.json({ ok: false, error: 'empty answer', degrade: 'local' }, 502)
    return c.json({ ok: true, answer })
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')
    return c.json({ ok: false, error: timedOut ? 'llm timeout' : 'llm unavailable', degrade: 'local' }, timedOut ? 504 : 502)
  }
})
