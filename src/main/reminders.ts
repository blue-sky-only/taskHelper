import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import type { ReminderNotification } from '../shared/api'
import type { Result } from './groups'

type ReminderTargetType = 'temporaryItem' | 'attachmentTask' | 'subtask'

export interface ReminderService {
  listNotifications(): Result<ReminderNotification[]>
  getUnreadCount(): Result<number>
  markNotificationRead(input: { id: string }): Result<void>
  dismissNotification(input: { id: string }): Result<void>
}

export interface ReminderScheduler {
  start(): void
  refresh(): void
  stop(): void
}

type NoticeRow = {
  id: string
  target_type: ReminderTargetType
  target_id: string
  triggered_at: string
  group_id: string
  group_name: string
  item_title: string
  parent_task_id: string | null
  read_at: string | null
}

type DueRow = {
  target_type: ReminderTargetType
  target_id: string
  item_title: string
  group_id: string
  group_name: string
  reminder_at: string
  parent_task_id: string | null
}

const reminderTargetsSql = `
  SELECT 'temporaryItem' AS target_type, i.id AS target_id, i.title AS item_title,
    i.group_id, g.name AS group_name, i.reminder_at, NULL AS parent_task_id
  FROM temporary_items i JOIN groups g ON g.id = i.group_id
  WHERE i.completed_at IS NULL AND i.reminder_at IS NOT NULL
  UNION ALL
  SELECT 'attachmentTask' AS target_type, t.id AS target_id, t.title AS item_title,
    t.group_id, g.name AS group_name, t.reminder_at, NULL AS parent_task_id
  FROM attachment_tasks t JOIN groups g ON g.id = t.group_id
  WHERE t.completed_at IS NULL AND t.archived_at IS NULL AND t.reminder_at IS NOT NULL
  UNION ALL
  SELECT 'subtask' AS target_type, s.id AS target_id, s.title AS item_title,
    t.group_id, g.name AS group_name, s.reminder_at, t.id AS parent_task_id
  FROM attachment_subtasks s
  JOIN attachment_tasks t ON t.id = s.task_id
  JOIN groups g ON g.id = t.group_id
  WHERE s.completed_at IS NULL AND t.archived_at IS NULL AND s.reminder_at IS NOT NULL
`

function toNotification(row: NoticeRow): ReminderNotification {
  return {
    id: row.id,
    itemId: row.target_id,
    targetType: row.target_type,
    parentTaskId: row.parent_task_id,
    triggeredAt: row.triggered_at,
    groupId: row.group_id,
    groupName: row.group_name,
    itemTitle: row.item_title,
    isRead: row.read_at !== null
  }
}

export function createReminderService(
  database: Database.Database,
  onNotificationsChanged: () => void = () => undefined
): ReminderService {
  function failure(code: 'VALIDATION' | 'NOT_FOUND', message: string): Result<never> {
    return { ok: false, error: { code, message } }
  }

  function getVisibleNotification(id: string): { read_at: string | null } | undefined {
    return database
      .prepare(
        `SELECT n.read_at
         FROM reminder_notifications n
         JOIN (${reminderTargetsSql}) targets
           ON targets.target_type = n.target_type AND targets.target_id = n.target_id
         WHERE n.id = ? AND n.dismissed_at IS NULL`
      )
      .get(id) as { read_at: string | null } | undefined
  }

  return {
    listNotifications(): Result<ReminderNotification[]> {
      const rows = database
        .prepare(
          `
          SELECT n.id, n.target_type, n.target_id, n.triggered_at, n.read_at,
            targets.group_id, targets.group_name, targets.item_title, targets.parent_task_id
          FROM reminder_notifications n
          JOIN (${reminderTargetsSql}) targets
            ON targets.target_type = n.target_type AND targets.target_id = n.target_id
          WHERE n.dismissed_at IS NULL
          ORDER BY n.triggered_at DESC, n.id
        `
        )
        .all() as NoticeRow[]
      return { ok: true, data: rows.map(toNotification) }
    },

    getUnreadCount(): Result<number> {
      const row = database
        .prepare(
          `SELECT COUNT(*) AS count
           FROM reminder_notifications n
           JOIN (${reminderTargetsSql}) targets
             ON targets.target_type = n.target_type AND targets.target_id = n.target_id
           WHERE n.read_at IS NULL AND n.dismissed_at IS NULL`
        )
        .get() as { count: number }
      return { ok: true, data: row.count }
    },

    markNotificationRead(input): Result<void> {
      if (typeof input?.id !== 'string' || !input.id.trim())
        return failure('VALIDATION', '请选择要标为已读的通知。')
      const notification = getVisibleNotification(input.id)
      if (!notification) return failure('NOT_FOUND', '找不到这条通知。')
      if (notification.read_at) return { ok: true, data: undefined }
      database
        .prepare('UPDATE reminder_notifications SET read_at = ? WHERE id = ? AND read_at IS NULL')
        .run(new Date().toISOString(), input.id)
      onNotificationsChanged()
      return { ok: true, data: undefined }
    },

    dismissNotification(input): Result<void> {
      if (typeof input?.id !== 'string' || !input.id.trim())
        return failure('VALIDATION', '请选择要清除的通知。')
      if (!getVisibleNotification(input.id)) return failure('NOT_FOUND', '找不到这条通知。')
      database
        .prepare(
          'UPDATE reminder_notifications SET dismissed_at = ? WHERE id = ? AND dismissed_at IS NULL'
        )
        .run(new Date().toISOString(), input.id)
      onNotificationsChanged()
      return { ok: true, data: undefined }
    }
  }
}

export function createReminderScheduler(
  database: Database.Database,
  onNotificationsChanged: () => void
): ReminderScheduler {
  let timer: ReturnType<typeof setTimeout> | undefined
  let started = false

  function pendingDueRows(now: string): DueRow[] {
    return database
      .prepare(
        `
        SELECT targets.target_type, targets.target_id, targets.item_title,
          targets.group_id, targets.group_name, targets.reminder_at, targets.parent_task_id
        FROM (${reminderTargetsSql}) targets
        WHERE targets.reminder_at <= ?
          AND NOT EXISTS (
            SELECT 1 FROM reminder_notifications n
            WHERE n.target_type = targets.target_type AND n.target_id = targets.target_id
          )
        ORDER BY targets.reminder_at, targets.target_type, targets.target_id
      `
      )
      .all(now) as DueRow[]
  }

  function notifyDueItems(): boolean {
    const now = new Date().toISOString()
    const due = pendingDueRows(now)
    const insert = database.prepare(
      'INSERT INTO reminder_notifications (id, target_type, target_id, triggered_at) VALUES (?, ?, ?, ?)'
    )
    const notices = due.map((row) => ({
      id: randomUUID(),
      itemId: row.target_id,
      targetType: row.target_type,
      parentTaskId: row.parent_task_id,
      triggeredAt: now,
      groupId: row.group_id,
      groupName: row.group_name,
      itemTitle: row.item_title
    }))
    database.transaction(() => {
      for (const notice of notices)
        insert.run(notice.id, notice.targetType, notice.itemId, notice.triggeredAt)
    })()
    if (notices.length === 0) return false
    try {
      onNotificationsChanged()
    } catch {
      // 提醒已持久化，界面下次读取时仍可查看。
    }
    return true
  }

  function scheduleNext(): void {
    if (timer) clearTimeout(timer)
    timer = undefined
    if (!started) return
    const next = database
      .prepare(
        `
        SELECT MIN(targets.reminder_at) AS reminder_at
        FROM (${reminderTargetsSql}) targets
        WHERE NOT EXISTS (
          SELECT 1 FROM reminder_notifications n
          WHERE n.target_type = targets.target_type AND n.target_id = targets.target_id
        )
      `
      )
      .get() as { reminder_at: string | null }
    if (!next.reminder_at) return
    const delay = Math.max(0, Math.min(Date.parse(next.reminder_at) - Date.now(), 2_147_000_000))
    timer = setTimeout(() => {
      notifyDueItems()
      scheduleNext()
    }, delay)
  }

  return {
    start(): void {
      if (started) return
      started = true
      notifyDueItems()
      scheduleNext()
    },
    refresh(): void {
      if (!started) return
      if (!notifyDueItems()) {
        try {
          onNotificationsChanged()
        } catch {
          // 任务状态变更已持久化，界面下次读取时仍可查看。
        }
      }
      scheduleNext()
    },
    stop(): void {
      started = false
      if (timer) clearTimeout(timer)
      timer = undefined
    }
  }
}
