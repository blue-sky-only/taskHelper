import type Database from 'better-sqlite3'
import type { ErrorCode, Result } from './groups'
import { createTemporaryItemService, type TemporaryItem } from './temporary-items'

export interface ArchiveService {
  listTemporary(input?: { groupId?: string }): Result<TemporaryItem[]>
  restoreTemporary(input: { id: string }): Result<TemporaryItem>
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

function failure<T>(code: ErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } }
}

export function createArchiveService(database: Database.Database): ArchiveService {
  const items = createTemporaryItemService(database)
  return {
    listTemporary(input): Result<TemporaryItem[]> {
      if (
        input?.groupId &&
        !database.prepare('SELECT 1 FROM groups WHERE id = ?').get(input.groupId)
      ) {
        return failure('NOT_FOUND', '找不到这个分组。')
      }
      const rows = input?.groupId
        ? (database
            .prepare(
              `
          SELECT id, group_id, title, due_at, reminder_at, completed_at, created_at, updated_at
          FROM temporary_items WHERE completed_at IS NOT NULL AND group_id = ? ORDER BY completed_at DESC, id
        `
            )
            .all(input.groupId) as ItemRow[])
        : (database
            .prepare(
              `
          SELECT id, group_id, title, due_at, reminder_at, completed_at, created_at, updated_at
          FROM temporary_items WHERE completed_at IS NOT NULL ORDER BY completed_at DESC, id
        `
            )
            .all() as ItemRow[])
      return { ok: true, data: rows.map(toItem) }
    },

    restoreTemporary(input): Result<TemporaryItem> {
      const item = items.setCompleted({ id: input?.id, completed: false })
      return item
    }
  }
}
