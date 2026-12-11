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

export const aiRoute = new Hono()

const SYSTEM_PROMPT = `你是"词岸"的 CET-4 讲解助手。用户正在背单词，给出简洁、准确、有记忆点的中文讲解。
规则：1) 回答不超过 180 字；2) 优先讲词根拆解、高频搭配、近义辨析、真题例句理解；3) 不输出营销或无关内容；4) 只输出纯文本，不使用 HTML 或 Markdown。`

/** 长难句成分分析模式：q 以【长难句】开头时启用。
 *  schema 设计借鉴 MIT 项目 water0523/kaoyan-sentence-analyzer 的两层正交模型。 */
const SENT_PREFIX = '【长难句】'
const SENT_SYSTEM_PROMPT = `你是 CET-4 长难句语法分析专家，擅长把句子拆成"成分 + 从句"两层。你只输出符合要求的 JSON，不输出任何其他内容。`
const SENT_USER_TEMPLATE = `请分析下面这个英语长难句，只输出一个 JSON 对象（不要 markdown 围栏）：

{\"segments\": [{\"text\":\"原句连续片段\",\"type\":\"成分类型\",\"note\":\"中文判断依据(15~40字)\"}],\"clauses\":[{\"text\":\"原句中从句完整片段\",\"type\":\"从句类型\",\"note\":\"判断依据\"}],\"gloss\":[{\"w\":\"原句词或连续词组\",\"t\":\"简洁中文释义\",\"pos\":\"词性缩写\"}],\"trans\":\"整句通顺中文翻译\"}

规则：
1. segments 把整句切分为连续语法成分段（从句内部也要照样切开）；所有段 text 按顺序拼接后必须与原句逐字符完全一致（含空格标点）。type 只能取：subject(主语)/predicate(谓语)/object(宾语)/predicative(表语)/attributive(定语)/adverbial(状语)/complement(补足语)/appositive(同位语)/parenthesis(插入语)/other(连词标点等)。从句类型不要写进 segments。
2. clauses 列出句中所有从句（主句不列）。type 只能取：subj_clause(主语从句)/obj_clause(宾语从句)/pred_clause(表语从句)/attr_clause(定语从句)/adv_clause(状语从句)/appos_clause(同位语从句)。从句允许嵌套但不允许部分重叠；text 必须是原句连续片段；无从句返回 []。
3. gloss 只收 CET-4 难度的词与连续词组，基础词不收。
4. trans 为整句翻译，符合中文表达习惯。

原句：{sentence}`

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
