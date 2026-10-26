import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import type { ReminderNotification } from '../shared/api'
import type { Result } from './groups'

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
  item_id: string
  triggered_at: string
  group_id: string
  group_name: string
  item_title: string
}

type DueRow = {
  item_id: string
  item_title: string
  group_id: string
  group_name: string
  reminder_at: string
}

function toNotification(row: NoticeRow): ReminderNotification {
  return {
    id: row.id,
    itemId: row.item_id,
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
        SELECT n.id, n.item_id, n.triggered_at, i.group_id, g.name AS group_name, i.title AS item_title
        FROM reminder_notifications n
        JOIN temporary_items i ON i.id = n.item_id
        JOIN groups g ON g.id = i.group_id
        WHERE i.completed_at IS NULL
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
  send: (notice: ReminderNotification) => void
): ReminderScheduler {
  let timer: ReturnType<typeof setTimeout> | undefined
  let started = false

  function pendingDueRows(now: string): DueRow[] {
    return database
      .prepare(
        `
      SELECT i.id AS item_id, i.title AS item_title, i.group_id, g.name AS group_name, i.reminder_at
      FROM temporary_items i
      JOIN groups g ON g.id = i.group_id
      WHERE i.completed_at IS NULL
        AND i.reminder_at IS NOT NULL
        AND i.reminder_at <= ?
        AND NOT EXISTS (SELECT 1 FROM reminder_notifications n WHERE n.item_id = i.id)
      ORDER BY i.reminder_at, i.id
    `
      )
      .all(now) as DueRow[]
  }

  function notifyDueItems(): void {
    const now = new Date().toISOString()
    const due = pendingDueRows(now)
    const insert = database.prepare(
      'INSERT INTO reminder_notifications (id, item_id, triggered_at) VALUES (?, ?, ?)'
    )
    const notices = due.map((row) => ({
      id: randomUUID(),
      itemId: row.item_id,
      triggeredAt: now,
      groupId: row.group_id,
      groupName: row.group_name,
      itemTitle: row.item_title
    }))
    database.transaction(() => {
      for (const notice of notices) insert.run(notice.id, notice.itemId, notice.triggeredAt)
    })()
    notices.forEach((notice) => {
      try {
        send(notice)
      } catch {
        // 系统通知不可用时，已持久化的应用内通知仍然可见。
      }
    })
  }

  function scheduleNext(): void {
    if (timer) clearTimeout(timer)
    timer = undefined
    if (!started) return
    const next = database
      .prepare(
        `
      SELECT MIN(i.reminder_at) AS reminder_at
      FROM temporary_items i
      WHERE i.completed_at IS NULL
        AND i.reminder_at IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM reminder_notifications n WHERE n.item_id = i.id)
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
