/**
 * 云备份存储 · 存储适配层
 * 优先级：天翼云对象存储(OOS/ZOS) → 环境变量内嵌（小数据兜底） → 本地磁盘（仅 standalone 调试）
 * 统一接口：getBackup() / putBackup(json)
 */
import { Hono } from 'hono'

/* ===== 存储适配器（部署时按需启用一种，其余自动跳过） ===== */

/** 1) 天翼云对象存储 SDK —— 部署后解开注释并配置环境变量
    依赖：npm i cos-nodejs-sdk-v5 或天翼云官方 SDK（按控制台提供的 SDK 为准）
    env： OOS_BUCKET / OOS_REGION / OOS_AK / OOS_SK
*/
async function oosPut(key, content) {
  throw new Error('OOS 未配置：请在函数环境变量中配置 OOS_* 并启用 SDK 适配段')
}
async function oosGet(key) {
  throw new Error('OOS 未配置')
}

/** 2) KV 兜底：直接用函数计算的临时可写目录（仅单实例调试，不保证持久） */
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const TMP = path.join(os.tmpdir(), 'wordshore')

async function filePut(key, content) {
  await fs.mkdir(TMP, { recursive: true })
  await fs.writeFile(path.join(TMP, key), content, 'utf8')
}
async function fileGet(key) {
  try { return await fs.readFile(path.join(TMP, key), 'utf8') } catch (e) { return null }
}

/* ===== 统一存取（OOS 优先，失败回退文件） ===== */
const BACKUP_KEY = 'backup-latest.json'
async function putBackup(json) {
  try { await oosPut(BACKUP_KEY, json) } catch (e) { await filePut(BACKUP_KEY, json) }
}
async function getBackup() {
  try { const r = await oosGet(BACKUP_KEY); if (r) return r } catch (e) { /* fallthrough */ }
  return fileGet(BACKUP_KEY)
}

/* ===== 路由 ===== */
export const backupRoute = new Hono()

backupRoute
  .put('/', async (c) => {
    const body = await c.req.text()
    if (!body || body.length > 2 * 1024 * 1024) {
      return c.json({ ok: false, error: 'invalid body (max 2MB)' }, 400)
    }
    // 简单校验：必须是含 words/log 的词岸备份结构
    try {
      const o = JSON.parse(body)
      if (!('words' in o) || !('log' in o)) throw 0
    } catch (e) {
      return c.json({ ok: false, error: 'not a wordshore backup' }, 400)
    }
    await putBackup(body)
    return c.json({ ok: true, savedAt: Date.now(), bytes: body.length })
  })
  .get('/', async (c) => {
    const data = await getBackup()
    if (!data) return c.json({ ok: false, error: 'no backup yet' }, 404)
    return c.text(data, 200, { 'content-type': 'application/json; charset=utf-8' })
  })
