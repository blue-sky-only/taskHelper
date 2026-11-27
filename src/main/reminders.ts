import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import type { ReminderNotification } from '../shared/api'
import type { Result } from './groups'

type ReminderTargetType = 'temporaryItem' | 'attachmentTask' | 'subtask'

export interface ReminderService {
  listNotifications(): Result<ReminderNotification[]>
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
  WHERE s.completed_at IS NULL AND t.completed_at IS NULL
    AND t.archived_at IS NULL AND s.reminder_at IS NOT NULL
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
    itemTitle: row.item_title
  }
}

export function createReminderService(database: Database.Database): ReminderService {
  return {
    listNotifications(): Result<ReminderNotification[]> {
      const rows = database
        .prepare(
          `
          SELECT n.id, n.target_type, n.target_id, n.triggered_at,
            targets.group_id, targets.group_name, targets.item_title, targets.parent_task_id
          FROM reminder_notifications n
          JOIN (${reminderTargetsSql}) targets
            ON targets.target_type = n.target_type AND targets.target_id = n.target_id
          ORDER BY n.triggered_at DESC, n.id
        `
        )
        .all() as NoticeRow[]
      return { ok: true, data: rows.map(toNotification) }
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

  function notifyDueItems(): void {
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
    if (notices.length === 0) return
    try {
      onNotificationsChanged()
    } catch {
      // 提醒已持久化，界面下次读取时仍可查看。
    }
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
      notifyDueItems()
      scheduleNext()
    },
    stop(): void {
      started = false
      if (timer) clearTimeout(timer)
      timer = undefined
    }
  }
}
