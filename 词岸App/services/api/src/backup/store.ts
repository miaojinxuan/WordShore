/**
 * 云备份存储与路由。
 * standalone 默认写入项目内 .wordshore-data；也可显式配置 WORDSHORE_BACKUP_DIR。
 * 函数生产环境未配置持久目录或正式 OOS/KV 适配时返回 503，绝不隐式写临时目录。
 */
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { createHmac } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'

const MAX_BACKUP_BYTES = 2 * 1024 * 1024
const LOCAL_DIR = process.env.WORDSHORE_BACKUP_DIR
  ? path.resolve(process.env.WORDSHORE_BACKUP_DIR)
  : process.env.WORDSHORE_STANDALONE === '1'
    ? path.resolve(process.cwd(), '.wordshore-data')
    : ''

function storageConfigured(): boolean {
  return LOCAL_DIR.length > 0
}

/** 存储键 = HMAC(服务端口令, clientId)。
 *  clientId 仍先做安全字符校验；但最终落盘文件名由口令派生：
 *  只有同时学握口令与对方安装标识才能读到对方备份，仅知 clientId 无法越权。 */
function backupKey(clientId: string, token: string): string | null {
  if (!/^[A-Za-z0-9._-]{8,80}$/.test(clientId) || !token) return null
  const digest = createHmac('sha256', token).update(clientId).digest('hex').slice(0, 24)
  return `backup-${digest}.json`
}

async function putBackup(key: string, content: string): Promise<void> {
  if (!LOCAL_DIR) throw new Error('backup storage not configured')
  await fs.mkdir(LOCAL_DIR, { recursive: true })
  const target = path.join(LOCAL_DIR, key)
  const temporary = `${target}.${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.tmp`
  try {
    await fs.writeFile(temporary, content, 'utf8')
    await fs.rename(temporary, target)
  } finally {
    await fs.unlink(temporary).catch(() => undefined)
  }
}

async function getBackup(key: string): Promise<string | null> {
  if (!LOCAL_DIR) throw new Error('backup storage not configured')
  try {
    return await fs.readFile(path.join(LOCAL_DIR, key), 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

/* ===== 路由 ===== */
export const backupRoute = new Hono()

backupRoute
  .put('/', bodyLimit({
    maxSize: MAX_BACKUP_BYTES,
    onError: (c) => c.json({ ok: false, error: 'backup too large (max 2MB)' }, 413)
  }), async (c) => {
    if (!storageConfigured()) return c.json({ ok: false, error: 'backup storage not configured' }, 503)
    const key = backupKey(c.req.header('x-wordshore-client') || '', c.req.header('x-wordshore-token') || '')
    if (!key) return c.json({ ok: false, error: 'missing or invalid x-wordshore-client' }, 400)

    const body = await c.req.text()
    if (!body) return c.json({ ok: false, error: 'empty backup' }, 400)
    try {
      const value: unknown = JSON.parse(body)
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid')
      const candidate = value as Record<string, unknown>
      if (!candidate.words || typeof candidate.words !== 'object' || Array.isArray(candidate.words) || !Array.isArray(candidate.log)) {
        throw new Error('invalid')
      }
    } catch {
      return c.json({ ok: false, error: 'not a wordshore backup' }, 400)
    }

    await putBackup(key, body)
    return c.json({ ok: true, savedAt: Date.now(), bytes: Buffer.byteLength(body, 'utf8') })
  })
  .get('/', async (c) => {
    if (!storageConfigured()) return c.json({ ok: false, error: 'backup storage not configured' }, 503)
    const key = backupKey(c.req.header('x-wordshore-client') || '', c.req.header('x-wordshore-token') || '')
    if (!key) return c.json({ ok: false, error: 'missing or invalid x-wordshore-client' }, 400)
    const data = await getBackup(key)
    if (!data) return c.json({ ok: false, error: 'no backup yet' }, 404)
    return c.text(data, 200, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store'
    })
  })
