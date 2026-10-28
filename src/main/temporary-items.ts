import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import type { ErrorCode, Result } from './groups'

export interface TemporaryItemInput {
  groupId: string
  title: string
  dueAt: string
  reminderAt: string | null
}

export interface TemporaryItem extends TemporaryItemInput {
  id: string
  completedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface TemporaryItemService {
  list(input: { groupId: string }): Result<TemporaryItem[]>
  reorder(input: { groupId: string; orderedIds: string[] }): Result<void>
  create(input: TemporaryItemInput): Result<TemporaryItem>
  update(input: {
    id: string
    title: string
    dueAt: string
    reminderAt: string | null
  }): Result<TemporaryItem>
  setCompleted(input: { id: string; completed: boolean }): Result<TemporaryItem>
  delete(input: { id: string }): Result<void>
}

type ItemRow = {
  id: string
  group_id: string
  title: string
  due_at: string
  reminder_at: string | null
  completed_at: string | null
  created_at: string
  updated_at: string
}

function toItem(row: ItemRow): TemporaryItem {
  return {
    id: row.id,
    groupId: row.group_id,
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

export function createTemporaryItemService(database: Database.Database): TemporaryItemService {
  function getItem(id: string): TemporaryItem | undefined {
    const row = database
      .prepare(
        `
      SELECT id, group_id, title, due_at, reminder_at, completed_at, created_at, updated_at
      FROM temporary_items WHERE id = ?
    `
      )
      .get(id) as ItemRow | undefined
    return row ? toItem(row) : undefined
  }

  function validate(input: {
    title: string
    dueAt: string
    reminderAt: string | null
  }): { title: string; dueAt: string; reminderAt: string | null } | undefined {
    if (typeof input?.title !== 'string' || !input.title.trim() || !isIsoDateTime(input.dueAt))
      return undefined
    if (input.reminderAt !== null && !isIsoDateTime(input.reminderAt)) return undefined
    return { title: input.title.trim(), dueAt: input.dueAt, reminderAt: input.reminderAt }
  }

  return {
    list(input): Result<TemporaryItem[]> {
      if (!database.prepare('SELECT 1 FROM groups WHERE id = ?').get(input?.groupId)) {
        return failure('NOT_FOUND', '找不到这个分组。')
      }
      const rows = database
        .prepare(
          `
        SELECT id, group_id, title, due_at, reminder_at, completed_at, created_at, updated_at
        FROM temporary_items WHERE group_id = ? ORDER BY sort_order, due_at, created_at, id
      `
        )
        .all(input.groupId) as ItemRow[]
      return { ok: true, data: rows.map(toItem) }
    },

    reorder(input): Result<void> {
      if (
        typeof input?.groupId !== 'string' ||
        !Array.isArray(input.orderedIds) ||
        input.orderedIds.some((id) => typeof id !== 'string')
      ) return failure('VALIDATION', '事项顺序无效。')
      if (!database.prepare('SELECT 1 FROM groups WHERE id = ?').get(input.groupId))
        return failure('NOT_FOUND', '找不到这个分组。')
      const current = database
        .prepare('SELECT id FROM temporary_items WHERE group_id = ?')
        .all(input.groupId) as Array<{ id: string }>
      const ids = input.orderedIds
      if (
        new Set(ids).size !== ids.length ||
        ids.length !== current.length ||
        current.some(({ id }) => !ids.includes(id))
      ) return failure('VALIDATION', '事项顺序已变化，请刷新后重试。')
      database.transaction(() => {
        const update = database.prepare('UPDATE temporary_items SET sort_order = ? WHERE id = ? AND group_id = ?')
        ids.forEach((id, index) => update.run(index, id, input.groupId))
      })()
      return { ok: true, data: undefined }
    },

    create(input): Result<TemporaryItem> {
      const values = validate(input)
      if (!values || typeof input?.groupId !== 'string' || !input.groupId.trim()) {
        return failure('VALIDATION', '请填写事项标题和有效的截止时间。')
      }
      if (!database.prepare('SELECT 1 FROM groups WHERE id = ?').get(input.groupId)) {
        return failure('NOT_FOUND', '找不到这个分组。')
      }
      const timestamp = new Date().toISOString()
      const item: TemporaryItem = {
        id: randomUUID(),
        groupId: input.groupId,
        ...values,
        completedAt: null,
        createdAt: timestamp,
        updatedAt: timestamp
      }
      database
        .prepare(
          `
          INSERT INTO temporary_items (id, group_id, title, due_at, reminder_at, completed_at, created_at, updated_at, sort_order)
        VALUES (?, ?, ?, ?, ?, NULL, ?, ?, COALESCE((SELECT MAX(sort_order) + 1 FROM temporary_items WHERE group_id = ?), 0))
      `
        )
        .run(item.id, item.groupId, item.title, item.dueAt, item.reminderAt, timestamp, timestamp, item.groupId)
      return { ok: true, data: item }
    },

    update(input): Result<TemporaryItem> {
      const values = validate(input)
      if (!values || typeof input?.id !== 'string' || !input.id.trim()) {
        return failure('VALIDATION', '请填写事项标题和有效的截止时间。')
      }
      if (!getItem(input.id)) return failure('NOT_FOUND', '找不到这个事项。')
      database
        .prepare(
          `
        UPDATE temporary_items SET title = ?, due_at = ?, reminder_at = ?, updated_at = ? WHERE id = ?
      `
        )
        .run(values.title, values.dueAt, values.reminderAt, new Date().toISOString(), input.id)
      const item = getItem(input.id)
      return item ? { ok: true, data: item } : failure('INTERNAL', '事项更新后无法读取。')
    },

    setCompleted(input): Result<TemporaryItem> {
      if (typeof input?.id !== 'string' || typeof input.completed !== 'boolean') {
        return failure('VALIDATION', '无法更新事项状态。')
      }
      if (!getItem(input.id)) return failure('NOT_FOUND', '找不到这个事项。')
      const timestamp = new Date().toISOString()
      const transaction = database.transaction(() => {
        database
          .prepare('UPDATE temporary_items SET completed_at = ?, updated_at = ? WHERE id = ?')
          .run(input.completed ? timestamp : null, timestamp, input.id)
        if (input.completed)
          database
            .prepare(
              "DELETE FROM reminder_notifications WHERE target_type = 'temporaryItem' AND target_id = ?"
            )
            .run(input.id)
      })
      transaction()
      const item = getItem(input.id)
      return item ? { ok: true, data: item } : failure('INTERNAL', '事项更新后无法读取。')
    },

    delete(input): Result<void> {
      if (typeof input?.id !== 'string' || !input.id.trim())
        return failure('VALIDATION', '无法删除这个事项。')
      if (!getItem(input.id)) return failure('NOT_FOUND', '找不到这个事项。')
      database.transaction(() => {
        database
          .prepare(
            "DELETE FROM reminder_notifications WHERE target_type = 'temporaryItem' AND target_id = ?"
          )
          .run(input.id)
        database.prepare('DELETE FROM temporary_items WHERE id = ?').run(input.id)
      })()
      return { ok: true, data: undefined }
    }
  }
}
