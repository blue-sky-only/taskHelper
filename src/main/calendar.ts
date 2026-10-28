import type Database from 'better-sqlite3'
import type { ErrorCode, Result } from './groups'

export interface CalendarEntry {
  id: string
  groupId: string
  groupName: string
  title: string
  kind: 'temporaryItem' | 'attachmentTask' | 'subtask'
  dueAt: string
  completedAt: string | null
  archivedAt: string | null
  parentTaskId?: string
  parentTaskTitle?: string
}

export interface CalendarService {
  list(input: { startAt: string; endAt: string }): Result<CalendarEntry[]>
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

export function createCalendarService(database: Database.Database): CalendarService {
  return {
    list(input): Result<CalendarEntry[]> {
      if (
        !isIsoDateTime(input?.startAt) ||
        !isIsoDateTime(input?.endAt) ||
        Date.parse(input.startAt) >= Date.parse(input.endAt)
      ) return failure('VALIDATION', '请选择有效的日历日期范围。')

      const temporaryItems = database
        .prepare(`
          SELECT item.id, item.group_id, groups.name AS group_name, item.title, item.due_at,
            item.completed_at, NULL AS archived_at
          FROM temporary_items AS item
          INNER JOIN groups ON groups.id = item.group_id
          WHERE julianday(item.due_at) >= julianday(?) AND julianday(item.due_at) < julianday(?)
        `)
        .all(input.startAt, input.endAt) as CalendarRow[]
      const attachmentTasks = database
        .prepare(`
          SELECT task.id, task.group_id, groups.name AS group_name, task.title, task.due_at,
            task.completed_at, task.archived_at
          FROM attachment_tasks AS task
          INNER JOIN groups ON groups.id = task.group_id
          WHERE julianday(task.due_at) >= julianday(?) AND julianday(task.due_at) < julianday(?)
        `)
        .all(input.startAt, input.endAt) as CalendarRow[]
      const subtasks = database
        .prepare(`
          SELECT subtask.id, task.group_id, groups.name AS group_name, subtask.title,
            subtask.due_at, subtask.completed_at, task.archived_at,
            task.id AS parent_task_id, task.title AS parent_task_title
          FROM attachment_subtasks AS subtask
          INNER JOIN attachment_tasks AS task ON task.id = subtask.task_id
          INNER JOIN groups ON groups.id = task.group_id
          WHERE julianday(subtask.due_at) >= julianday(?) AND julianday(subtask.due_at) < julianday(?)
        `)
        .all(input.startAt, input.endAt) as CalendarRow[]

      const entries = [
        ...temporaryItems.map((row) => toEntry(row, 'temporaryItem')),
        ...attachmentTasks.map((row) => toEntry(row, 'attachmentTask')),
        ...subtasks.map((row) => toEntry(row, 'subtask'))
      ].sort((left, right) =>
        Date.parse(left.dueAt) - Date.parse(right.dueAt) ||
        left.groupName.localeCompare(right.groupName) ||
        left.title.localeCompare(right.title) ||
        left.id.localeCompare(right.id)
      )
      return { ok: true, data: entries }
    }
  }
}

interface CalendarRow {
  id: string
  group_id: string
  group_name: string
  title: string
  due_at: string
  completed_at: string | null
  archived_at: string | null
  parent_task_id?: string
  parent_task_title?: string
}

function toEntry(row: CalendarRow, kind: CalendarEntry['kind']): CalendarEntry {
  return {
    id: row.id,
    groupId: row.group_id,
    groupName: row.group_name,
    title: row.title,
    kind,
    dueAt: row.due_at,
    completedAt: row.completed_at,
    archivedAt: row.archived_at,
    ...(kind === 'subtask'
      ? { parentTaskId: row.parent_task_id, parentTaskTitle: row.parent_task_title }
      : {})
  }
}
