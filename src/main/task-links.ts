import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import type { TaskLink, TaskLinkInput } from '../shared/api'
import type { ErrorCode, Result } from './groups'

export interface TaskLinksService {
  list(input: { taskId: string }): Result<TaskLink[]>
  get(input: { id: string }): Result<TaskLink>
  create(input: TaskLinkInput): Result<TaskLink>
  update(input: { id: string; title: string; url: string; note: string }): Result<TaskLink>
  remove(input: { id: string }): Result<void>
}

type TaskLinkRow = {
  id: string
  task_id: string
  title: string
  url: string
  note: string
  created_at: string
  updated_at: string
}

function failure<T>(code: ErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } }
}

function toTaskLink(row: TaskLinkRow): TaskLink {
  return {
    id: row.id,
    taskId: row.task_id,
    title: row.title,
    url: row.url,
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function normalizeLink(input: {
  title: unknown
  url: unknown
  note?: unknown
}): { title: string; url: string; note: string } | undefined {
  if (typeof input?.title !== 'string' || typeof input.url !== 'string') return undefined
  const title = input.title.trim()
  const url = input.url.trim()
  if (!title || !url) return undefined

  try {
    const parsed = new URL(url)
    if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname) return undefined
  } catch {
    return undefined
  }

  if (input.note !== undefined && typeof input.note !== 'string') return undefined
  return { title, url, note: input.note?.trim() ?? '' }
}

export function createTaskLinksService(database: Database.Database): TaskLinksService {
  function getLink(id: string): TaskLink | undefined {
    const row = database
      .prepare(
        `SELECT id, task_id, title, url, note, created_at, updated_at
         FROM task_links WHERE id = ?`
      )
      .get(id) as TaskLinkRow | undefined
    return row ? toTaskLink(row) : undefined
  }

  return {
    list(input): Result<TaskLink[]> {
      if (typeof input?.taskId !== 'string' || !input.taskId.trim())
        return failure('VALIDATION', '请选择一个附件任务。')
      const rows = database
        .prepare(
          `SELECT id, task_id, title, url, note, created_at, updated_at
           FROM task_links WHERE task_id = ? ORDER BY created_at, id`
        )
        .all(input.taskId) as TaskLinkRow[]
      return { ok: true, data: rows.map(toTaskLink) }
    },

    get(input): Result<TaskLink> {
      if (typeof input?.id !== 'string' || !input.id.trim())
        return failure('VALIDATION', '请选择一个链接资料。')
      const link = getLink(input.id)
      return link ? { ok: true, data: link } : failure('NOT_FOUND', '找不到这个链接资料。')
    },

    create(input): Result<TaskLink> {
      const normalized = normalizeLink(input ?? {})
      if (!normalized) return failure('VALIDATION', '请输入标题和有效的 HTTP 或 HTTPS 网址。')
      if (typeof input?.taskId !== 'string' || !input.taskId.trim())
        return failure('VALIDATION', '请选择一个附件任务。')
      const task = database
        .prepare('SELECT id FROM attachment_tasks WHERE id = ?')
        .get(input.taskId)
      if (!task) return failure('NOT_FOUND', '找不到这个附件任务。')

      const timestamp = new Date().toISOString()
      const id = randomUUID()
      database
        .prepare(
          `INSERT INTO task_links (id, task_id, title, url, note, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          input.taskId,
          normalized.title,
          normalized.url,
          normalized.note,
          timestamp,
          timestamp
        )
      const link = getLink(id)
      return link ? { ok: true, data: link } : failure('INTERNAL', '链接资料保存后无法读取。')
    },

    update(input): Result<TaskLink> {
      if (typeof input?.id !== 'string' || !input.id.trim())
        return failure('VALIDATION', '请选择要编辑的链接资料。')
      if (!getLink(input.id)) return failure('NOT_FOUND', '找不到这个链接资料。')
      const normalized = normalizeLink(input)
      if (!normalized) return failure('VALIDATION', '请输入标题和有效的 HTTP 或 HTTPS 网址。')
      database
        .prepare('UPDATE task_links SET title = ?, url = ?, note = ?, updated_at = ? WHERE id = ?')
        .run(normalized.title, normalized.url, normalized.note, new Date().toISOString(), input.id)
      const link = getLink(input.id)
      return link ? { ok: true, data: link } : failure('INTERNAL', '链接资料更新后无法读取。')
    },

    remove(input): Result<void> {
      if (typeof input?.id !== 'string' || !input.id.trim())
        return failure('VALIDATION', '请选择要删除的链接资料。')
      if (!getLink(input.id)) return failure('NOT_FOUND', '找不到这个链接资料。')
      database.prepare('DELETE FROM task_links WHERE id = ?').run(input.id)
      return { ok: true, data: undefined }
    }
  }
}
