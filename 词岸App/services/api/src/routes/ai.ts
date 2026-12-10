/**
 * AI 讲解代理 · /api/ai
 * 职责：把 App 端的提问（当前词 + 问题）转发到大模型 API；
 * API key 只在云端环境变量，绝不下发到 App 端。
 * env：LLM_BASE_URL（OpenAI 兼容端点）/ LLM_API_KEY / LLM_MODEL
 * 未配置时返回 ok:false —— App 端自动降级到本地规则引擎讲解。
 */
import { Hono } from 'hono'

export const aiRoute = new Hono()

const SYSTEM_PROMPT = `你是"词岸"的 CET-4 讲解助手。用户正在背单词，给出简洁、准确、有记忆点的中文讲解。
规则：1) 回答不超过 180 字；2) 优先讲词根拆解、高频搭配、近义辨析、真题例句理解；3) 不输出营销或无关内容；4) 用 HTML 少量标签（<b>）强调即可。`

aiRoute.post('/', async (c) => {
  const { q, word, entry } = await c.req.json().catch(() => ({ q: '', word: '', entry: {} }))
  if (!q) return c.json({ ok: false, error: 'missing q' }, 400)

  const base = process.env.LLM_BASE_URL
  const key = process.env.LLM_API_KEY
  const model = process.env.LLM_MODEL || 'gpt-4o-mini'
  if (!base || !key) {
    return c.json({ ok: false, error: 'llm not configured', degrade: 'local' }, 503)
  }

  const userMsg = word
    ? `当前词条：${word} ${entry && entry.ipa || ''} ${entry && entry.zh || ''}\n例句：${entry && entry.ex || ''}\n用户问题：${q}`
    : q

  try {
    const r = await fetch(base.replace(/\/$/, '') + '/chat/completions', {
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
      })
    })
    if (!r.ok) return c.json({ ok: false, error: 'llm upstream ' + r.status, degrade: 'local' }, 502)
    const data = await r.json()
    const answer = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content
      ? data.choices[0].message.content : ''
    if (!answer) return c.json({ ok: false, error: 'empty answer', degrade: 'local' }, 502)
    return c.json({ ok: true, answer })
  } catch (e) {
    return c.json({ ok: false, error: String(e && e.message || e), degrade: 'local' }, 502)
  }
})
