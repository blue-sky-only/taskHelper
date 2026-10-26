import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import type { AttachmentSubtask } from '../shared/api'
import type { ErrorCode, Result } from './groups'

export interface AttachmentSubtaskService {
  list(input: { taskId: string }): Result<AttachmentSubtask[]>
  create(input: {
    taskId: string
    title: string
    dueAt: string
    reminderAt: string | null
  }): Result<AttachmentSubtask>
  update(input: {
    id: string
    title: string
    dueAt: string
    reminderAt: string | null
  }): Result<AttachmentSubtask>
  setCompleted(input: { id: string; completed: boolean }): Result<AttachmentSubtask>
  delete(input: { id: string }): Result<void>
}

type SubtaskRow = {
  id: string
  task_id: string
  title: string
  due_at: string
  reminder_at: string | null
  completed_at: string | null
  created_at: string
  updated_at: string
}

function toSubtask(row: SubtaskRow): AttachmentSubtask {
  return {
    id: row.id,
    taskId: row.task_id,
    title: row.title,
    dueAt: row.due_at,
    reminderAt: row.reminder_at,
    completedAt: row.completed_at,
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

export function createAttachmentSubtaskService(
  database: Database.Database
): AttachmentSubtaskService {
  function getSubtask(id: string): AttachmentSubtask | undefined {
    const row = database
      .prepare(
        `SELECT id, task_id, title, due_at, reminder_at, completed_at, created_at, updated_at
         FROM attachment_subtasks WHERE id = ?`
      )
      .get(id) as SubtaskRow | undefined
    return row ? toSubtask(row) : undefined
  }

  function editableTask(taskId: string): boolean {
    return Boolean(
      database
        .prepare('SELECT 1 FROM attachment_tasks WHERE id = ? AND archived_at IS NULL')
        .get(taskId)
    )
  }

  function validate(input: {
    title: unknown
    dueAt: unknown
    reminderAt: unknown
  }): { title: string; dueAt: string; reminderAt: string | null } | undefined {
    if (typeof input?.title !== 'string' || !input.title.trim() || !isIsoDateTime(input.dueAt))
      return undefined
    if (input.reminderAt !== null && !isIsoDateTime(input.reminderAt)) return undefined
    return { title: input.title.trim(), dueAt: input.dueAt, reminderAt: input.reminderAt }
  }

  return {
    list(input): Result<AttachmentSubtask[]> {
      if (typeof input?.taskId !== 'string' || !input.taskId.trim())
        return failure('VALIDATION', '请选择一个附件任务。')
      if (!database.prepare('SELECT 1 FROM attachment_tasks WHERE id = ?').get(input.taskId))
        return failure('NOT_FOUND', '找不到这个附件任务。')
      const rows = database
        .prepare(
          `SELECT id, task_id, title, due_at, reminder_at, completed_at, created_at, updated_at
           FROM attachment_subtasks WHERE task_id = ? ORDER BY due_at, created_at, id`
        )
        .all(input.taskId) as SubtaskRow[]
      return { ok: true, data: rows.map(toSubtask) }
    },

    create(input): Result<AttachmentSubtask> {
      const values = validate(input)
      if (!values || typeof input?.taskId !== 'string' || !input.taskId.trim())
        return failure('VALIDATION', '请填写子任务名称和有效截止时间。')
      if (!editableTask(input.taskId))
        return database.prepare('SELECT 1 FROM attachment_tasks WHERE id = ?').get(input.taskId)
          ? failure('NOT_READY', '请先恢复已归档的附件任务。')
          : failure('NOT_FOUND', '找不到这个附件任务。')
      const timestamp = new Date().toISOString()
      const subtask: AttachmentSubtask = {
        id: randomUUID(),
        taskId: input.taskId,
        ...values,
        completedAt: null,
        createdAt: timestamp,
        updatedAt: timestamp
      }
      database
        .prepare(
          `INSERT INTO attachment_subtasks
            (id, task_id, title, due_at, reminder_at, completed_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`
        )
        .run(
          subtask.id,
          subtask.taskId,
          subtask.title,
          subtask.dueAt,
          subtask.reminderAt,
          timestamp,
          timestamp
        )
      return { ok: true, data: subtask }
    },

    update(input): Result<AttachmentSubtask> {
      const values = validate(input)
      if (!values || typeof input?.id !== 'string' || !input.id.trim())
        return failure('VALIDATION', '请填写子任务名称和有效截止时间。')
      const subtask = getSubtask(input.id)
      if (!subtask) return failure('NOT_FOUND', '找不到这个子任务。')
      if (!editableTask(subtask.taskId)) return failure('NOT_READY', '请先恢复已归档的附件任务。')
      database
        .prepare(
          'UPDATE attachment_subtasks SET title = ?, due_at = ?, reminder_at = ?, updated_at = ? WHERE id = ?'
        )
        .run(values.title, values.dueAt, values.reminderAt, new Date().toISOString(), input.id)
      const updated = getSubtask(input.id)
      return updated ? { ok: true, data: updated } : failure('INTERNAL', '子任务更新后无法读取。')
    },

    setCompleted(input): Result<AttachmentSubtask> {
      if (typeof input?.id !== 'string' || typeof input.completed !== 'boolean')
        return failure('VALIDATION', '无法更新子任务状态。')
      const subtask = getSubtask(input.id)
      if (!subtask) return failure('NOT_FOUND', '找不到这个子任务。')
      if (!editableTask(subtask.taskId)) return failure('NOT_READY', '请先恢复已归档的附件任务。')
      database.transaction(() => {
        database
          .prepare('UPDATE attachment_subtasks SET completed_at = ?, updated_at = ? WHERE id = ?')
          .run(
            input.completed ? new Date().toISOString() : null,
            new Date().toISOString(),
            input.id
          )
        if (input.completed) {
          database
            .prepare(
              "DELETE FROM reminder_notifications WHERE target_type = 'subtask' AND target_id = ?"
            )
            .run(input.id)
        }
      })()
      const updated = getSubtask(input.id)
      return updated
        ? { ok: true, data: updated }
        : failure('INTERNAL', '子任务状态更新后无法读取。')
    },

    delete(input): Result<void> {
      if (typeof input?.id !== 'string' || !input.id.trim())
        return failure('VALIDATION', '请选择要删除的子任务。')
      const subtask = getSubtask(input.id)
      if (!subtask) return failure('NOT_FOUND', '找不到这个子任务。')
      if (!editableTask(subtask.taskId)) return failure('NOT_READY', '请先恢复已归档的附件任务。')
      database.transaction(() => {
        database
          .prepare(
            "DELETE FROM reminder_notifications WHERE target_type = 'subtask' AND target_id = ?"
          )
          .run(input.id)
        database.prepare('DELETE FROM attachment_subtasks WHERE id = ?').run(input.id)
      })()
      return { ok: true, data: undefined }
    }
  }
}
