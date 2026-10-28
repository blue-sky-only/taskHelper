import { randomUUID } from 'node:crypto'
import { isAbsolute } from 'node:path'
import type Database from 'better-sqlite3'
import type { AttachmentTask } from '../shared/api'
import type { ErrorCode, Result } from './groups'

export interface AttachmentTaskInput {
  groupId: string
  title: string
  introduction: string
  content: string
  dueAt: string
  reminderAt: string | null
  folderPath: string
}

export interface AttachmentTaskService {
  list(input: { groupId: string; includeArchived?: boolean }): Result<AttachmentTask[]>
  reorder(input: { groupId: string; orderedIds: string[] }): Result<void>
  get(input: { id: string }): Result<AttachmentTask>
  create(input: AttachmentTaskInput & { id?: string }): Result<AttachmentTask>
  update(
    input: Omit<AttachmentTaskInput, 'groupId' | 'folderPath'> & { id: string }
  ): Result<AttachmentTask>
  setCompleted(input: { id: string; completed: boolean }): Result<AttachmentTask>
  archive(input: { id: string }): Result<AttachmentTask>
  restore(input: { id: string }): Result<AttachmentTask>
}

type TaskRow = {
  id: string
  group_id: string
  title: string
  introduction: string
  content: string
  due_at: string
  reminder_at: string | null
  completed_at: string | null
  archived_at: string | null
  folder_path: string
  created_at: string
  updated_at: string
}

function toTask(row: TaskRow): AttachmentTask {
  return {
    id: row.id,
    groupId: row.group_id,
    title: row.title,
    introduction: row.introduction,
    content: row.content,
    dueAt: row.due_at,
    reminderAt: row.reminder_at,
    completedAt: row.completed_at,
    archivedAt: row.archived_at,
    folderPath: row.folder_path,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function isIsoDateTime(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    Number.isFinite(Date.parse(value))
  )
}

function failure<T>(code: ErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } }
}

const selectTask = `
  SELECT id, group_id, title, introduction, content, due_at, reminder_at,
    completed_at, archived_at, folder_path, created_at, updated_at
  FROM attachment_tasks
`

export function createAttachmentTaskService(database: Database.Database): AttachmentTaskService {
  function getTask(id: string): AttachmentTask | undefined {
    const row = database.prepare(`${selectTask} WHERE id = ?`).get(id) as TaskRow | undefined
    return row ? toTask(row) : undefined
  }

  function validate(input: {
    title: unknown
    introduction: unknown
    content: unknown
    dueAt: unknown
    reminderAt: unknown
  }):
    | {
        title: string
        introduction: string
        content: string
        dueAt: string
        reminderAt: string | null
      }
    | undefined {
    if (typeof input?.title !== 'string' || !input.title.trim()) return undefined
    if (typeof input.introduction !== 'string' || typeof input.content !== 'string')
      return undefined
    if (!isIsoDateTime(input.dueAt)) return undefined
    if (input.reminderAt !== null && !isIsoDateTime(input.reminderAt)) return undefined
    return {
      title: input.title.trim(),
      introduction: input.introduction,
      content: input.content,
      dueAt: input.dueAt,
      reminderAt: input.reminderAt
    }
  }

  return {
    list(input): Result<AttachmentTask[]> {
      if (typeof input?.groupId !== 'string' || !input.groupId.trim())
        return failure('VALIDATION', '请选择一个分组。')
      if (!database.prepare('SELECT 1 FROM groups WHERE id = ?').get(input.groupId))
        return failure('NOT_FOUND', '找不到这个分组。')
      const rows = database
        .prepare(
          `${selectTask} WHERE group_id = ? ${input.includeArchived ? '' : 'AND archived_at IS NULL'} ORDER BY sort_order, due_at, created_at, id`
        )
        .all(input.groupId) as TaskRow[]
      return { ok: true, data: rows.map(toTask) }
    },

    reorder(input): Result<void> {
      if (
        typeof input?.groupId !== 'string' ||
        !Array.isArray(input.orderedIds) ||
        input.orderedIds.some((id) => typeof id !== 'string')
      ) return failure('VALIDATION', '附件任务顺序无效。')
      if (!database.prepare('SELECT 1 FROM groups WHERE id = ?').get(input.groupId))
        return failure('NOT_FOUND', '找不到这个分组。')
      const current = database
        .prepare('SELECT id FROM attachment_tasks WHERE group_id = ? AND archived_at IS NULL')
        .all(input.groupId) as Array<{ id: string }>
      const ids = input.orderedIds
      if (
        new Set(ids).size !== ids.length ||
        ids.length !== current.length ||
        current.some(({ id }) => !ids.includes(id))
      ) return failure('VALIDATION', '附件任务顺序已变化，请刷新后重试。')
      database.transaction(() => {
        const update = database.prepare(
          'UPDATE attachment_tasks SET sort_order = ? WHERE id = ? AND group_id = ? AND archived_at IS NULL'
        )
        ids.forEach((id, index) => update.run(index, id, input.groupId))
      })()
      return { ok: true, data: undefined }
    },

    get(input): Result<AttachmentTask> {
      if (typeof input?.id !== 'string' || !input.id.trim())
        return failure('VALIDATION', '请选择一个附件任务。')
      const task = getTask(input.id)
      return task ? { ok: true, data: task } : failure('NOT_FOUND', '找不到这个附件任务。')
    },

    create(input): Result<AttachmentTask> {
      const values = validate(input)
      if (!values || typeof input?.groupId !== 'string' || !input.groupId.trim())
        return failure('VALIDATION', '请填写任务名称、有效截止时间和任务文件夹。')
      if (
        input.id !== undefined &&
        (typeof input.id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(input.id))
      )
        return failure('VALIDATION', '附件任务编号无效。')
      if (typeof input.folderPath !== 'string' || !isAbsolute(input.folderPath))
        return failure('VALIDATION', '任务文件夹路径无效。')
      if (!database.prepare('SELECT 1 FROM groups WHERE id = ?').get(input.groupId))
        return failure('NOT_FOUND', '找不到这个分组。')
      const timestamp = new Date().toISOString()
      const task: AttachmentTask = {
        id: input.id ?? randomUUID(),
        groupId: input.groupId,
        ...values,
        completedAt: null,
        archivedAt: null,
        folderPath: input.folderPath,
        createdAt: timestamp,
        updatedAt: timestamp
      }
      try {
        database
          .prepare(
            `INSERT INTO attachment_tasks
              (id, group_id, title, introduction, content, due_at, reminder_at, completed_at,
                archived_at, folder_path, created_at, updated_at, sort_order)
              VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?,
                COALESCE((SELECT MAX(sort_order) + 1 FROM attachment_tasks WHERE group_id = ? AND archived_at IS NULL), 0))`
          )
          .run(
            task.id,
            task.groupId,
            task.title,
            task.introduction,
            task.content,
            task.dueAt,
            task.reminderAt,
            task.folderPath,
            timestamp,
            timestamp,
            task.groupId
          )
      } catch {
        return failure('CONFLICT', '任务文件夹已被其他附件任务使用。')
      }
      return { ok: true, data: task }
    },

    update(input): Result<AttachmentTask> {
      const values = validate(input)
      if (!values || typeof input?.id !== 'string' || !input.id.trim())
        return failure('VALIDATION', '请填写任务名称和有效截止时间。')
      if (!getTask(input.id)) return failure('NOT_FOUND', '找不到这个附件任务。')
      database
        .prepare(
          `UPDATE attachment_tasks SET title = ?, introduction = ?, content = ?, due_at = ?,
            reminder_at = ?, updated_at = ? WHERE id = ?`
        )
        .run(
          values.title,
          values.introduction,
          values.content,
          values.dueAt,
          values.reminderAt,
          new Date().toISOString(),
          input.id
        )
      const task = getTask(input.id)
      return task ? { ok: true, data: task } : failure('INTERNAL', '附件任务更新后无法读取。')
    },

    setCompleted(input): Result<AttachmentTask> {
      if (typeof input?.id !== 'string' || typeof input.completed !== 'boolean')
        return failure('VALIDATION', '无法更新附件任务状态。')
      if (!getTask(input.id)) return failure('NOT_FOUND', '找不到这个附件任务。')
      const timestamp = new Date().toISOString()
      database.transaction(() => {
        database
          .prepare('UPDATE attachment_tasks SET completed_at = ?, updated_at = ? WHERE id = ?')
          .run(input.completed ? timestamp : null, timestamp, input.id)
        if (input.completed) {
          database
            .prepare(
              "DELETE FROM reminder_notifications WHERE target_type = 'attachmentTask' AND target_id = ?"
            )
            .run(input.id)
        }
      })()
      const task = getTask(input.id)
      return task ? { ok: true, data: task } : failure('INTERNAL', '附件任务状态更新后无法读取。')
    },

    archive(input): Result<AttachmentTask> {
      if (typeof input?.id !== 'string' || !input.id.trim())
        return failure('VALIDATION', '请选择要归档的附件任务。')
      const task = getTask(input.id)
      if (!task) return failure('NOT_FOUND', '找不到这个附件任务。')
      const incomplete = database
        .prepare(
          'SELECT COUNT(*) AS count FROM attachment_subtasks WHERE task_id = ? AND completed_at IS NULL'
        )
        .get(input.id) as { count: number }
      if (!task.completedAt || incomplete.count > 0)
        return failure(
          'NOT_READY',
          `还有 ${incomplete.count + Number(!task.completedAt)} 项任务未完成。`
        )
      const timestamp = new Date().toISOString()
      database.transaction(() => {
        database
          .prepare('UPDATE attachment_tasks SET archived_at = ?, updated_at = ? WHERE id = ?')
          .run(timestamp, timestamp, input.id)
        database
          .prepare(
            `DELETE FROM reminder_notifications
             WHERE (target_type = 'attachmentTask' AND target_id = ?)
               OR (target_type = 'subtask' AND target_id IN
                 (SELECT id FROM attachment_subtasks WHERE task_id = ?))`
          )
          .run(input.id, input.id)
      })()
      const archived = getTask(input.id)
      return archived
        ? { ok: true, data: archived }
        : failure('INTERNAL', '附件任务归档后无法读取。')
    },

    restore(input): Result<AttachmentTask> {
      if (typeof input?.id !== 'string' || !input.id.trim())
        return failure('VALIDATION', '请选择要恢复的附件任务。')
      if (!getTask(input.id)) return failure('NOT_FOUND', '找不到这个附件任务。')
      const timestamp = new Date().toISOString()
      database
        .prepare(
          `UPDATE attachment_tasks SET archived_at = NULL, completed_at = NULL, updated_at = ?,
            sort_order = COALESCE((SELECT MAX(sort_order) + 1 FROM attachment_tasks
              WHERE group_id = attachment_tasks.group_id AND archived_at IS NULL), 0)
            WHERE id = ?`
        )
        .run(timestamp, input.id)
      const restored = getTask(input.id)
      return restored
        ? { ok: true, data: restored }
        : failure('INTERNAL', '附件任务恢复后无法读取。')
    }
  }
}
