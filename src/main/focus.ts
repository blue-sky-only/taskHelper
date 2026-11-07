import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import type { TaskTargetType } from '../shared/api'
import type { Result } from './groups'

export interface FocusTarget {
  type: TaskTargetType
  id: string
  title: string
  groupName: string
  parentTaskTitle?: string
}

export interface FocusSession {
  id: string
  startedAt: string
  endedAt: string
  durationSeconds: number
  completed: boolean
  target: FocusTarget | null
}

export interface FocusSettings {
  focusMinutes: number
  breakMinutes: number
}

export interface FocusActive {
  id: string
  phase: 'focus' | 'break'
  status: 'running' | 'paused'
  startedAt: string
  durationMs: number
  elapsedMs: number
  remainingMs: number
  target: FocusTarget | null
}

export interface FocusSnapshot {
  settings: FocusSettings
  active: FocusActive | null
}

export interface FocusStats {
  todayPomodoros: number
  todayMinutes: number
  totalPomodoros: number
  totalMinutes: number
}

interface ActiveRow {
  id: number
  session_id: string
  phase: 'focus' | 'break'
  status: 'running' | 'paused'
  duration_ms: number
  elapsed_ms: number
  started_at: string
  resumed_at: string | null
  deadline_at: string | null
  target_type: TaskTargetType | null
  target_id: string | null
  target_title: string | null
  target_group_name: string | null
  parent_task_title: string | null
}

interface SessionRow {
  id: string
  started_at: string
  ended_at: string
  duration_seconds: number
  completed: number
  target_type: TaskTargetType | null
  target_id: string | null
  target_title: string | null
  target_group_name: string | null
  parent_task_title: string | null
}

export interface FocusServiceOptions {
  now?: () => Date
  schedule?: (callback: () => void, delayMs: number) => unknown
  cancel?: (handle: unknown) => void
}

export interface FocusService {
  getState(): Result<FocusSnapshot>
  getTargets(): Result<FocusTarget[]>
  start(input: { target?: { type: TaskTargetType; id: string } | null }): Result<FocusSnapshot>
  startBreak(): Result<FocusSnapshot>
  pause(): Result<FocusSnapshot>
  resume(): Result<FocusSnapshot>
  finish(): Result<{ state: FocusSnapshot; session: FocusSession | null }>
  setDurations(input: FocusSettings): Result<FocusSettings>
  listSessions(input: { startDate?: string; endDate?: string }): Result<FocusSession[]>
  getStats(input: { asOfDate: string }): Result<FocusStats>
  dispose(): void
}

type ErrorKind = 'VALIDATION' | 'NOT_FOUND' | 'CONFLICT'

function failure<T>(code: ErrorKind, message: string): Result<T> {
  return { ok: false, error: { code, message } }
}

function toTarget(row: {
  target_type: TaskTargetType | null
  target_id: string | null
  target_title: string | null
  target_group_name: string | null
  parent_task_title: string | null
}): FocusTarget | null {
  if (!row.target_type || !row.target_id || !row.target_title) return null
  return {
    type: row.target_type,
    id: row.target_id,
    title: row.target_title,
    groupName: row.target_group_name ?? '',
    ...(row.parent_task_title ? { parentTaskTitle: row.parent_task_title } : {})
  }
}

function toSession(row: SessionRow): FocusSession {
  return {
    id: row.id,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    durationSeconds: row.duration_seconds,
    completed: row.completed === 1,
    target: toTarget(row)
  }
}

function validDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const parsed = new Date(year, month - 1, day)
  return parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day
}

function localDayBoundary(value: string, dayOffset = 0): string {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day + dayOffset).toISOString()
}

export function createFocusService(
  database: Database.Database,
  options: FocusServiceOptions = {}
): FocusService {
  const now = options.now ?? (() => new Date())
  const schedule = options.schedule ?? ((callback, delayMs) => setTimeout(callback, delayMs))
  const cancel = options.cancel ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>))
  let timer: unknown

  function settings(): FocusSettings {
    const row = database.prepare('SELECT focus_minutes, break_minutes FROM focus_settings WHERE id = 1').get() as {
      focus_minutes: number
      break_minutes: number
    }
    return { focusMinutes: row.focus_minutes, breakMinutes: row.break_minutes }
  }

  function getRawActive(): ActiveRow | undefined {
    return database.prepare('SELECT * FROM focus_active WHERE id = 1').get() as ActiveRow | undefined
  }

  function elapsed(active: ActiveRow, at: Date): number {
    if (active.status === 'paused' || !active.resumed_at) return active.elapsed_ms
    return Math.min(active.duration_ms, active.elapsed_ms + Math.max(0, at.getTime() - Date.parse(active.resumed_at)))
  }

  function clearScheduled(): void {
    if (timer !== undefined) cancel(timer)
    timer = undefined
  }

  function finishNaturally(active: ActiveRow): void {
    database.transaction(() => {
      if (active.phase === 'focus') {
        database.prepare(`INSERT OR IGNORE INTO focus_sessions
          (id, started_at, ended_at, duration_seconds, completed, target_type, target_id,
           target_title, target_group_name, parent_task_title)
          VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`)
          .run(
            active.session_id,
            active.started_at,
            active.deadline_at ?? now().toISOString(),
            Math.round(active.duration_ms / 1000),
            active.target_type,
            active.target_id,
            active.target_title,
            active.target_group_name,
            active.parent_task_title
          )
      }
      database.prepare('DELETE FROM focus_active WHERE id = 1').run()
    })()
  }

  function settleExpired(): void {
    const active = getRawActive()
    if (active?.status === 'running' && active.deadline_at && now().getTime() >= Date.parse(active.deadline_at)) {
      finishNaturally(active)
      clearScheduled()
    }
  }

  function scheduleExpiration(): void {
    clearScheduled()
    const active = getRawActive()
    if (!active || active.status !== 'running' || !active.deadline_at) return
    const delay = Math.max(1, Date.parse(active.deadline_at) - now().getTime())
    timer = schedule(() => {
      timer = undefined
      settleExpired()
      scheduleExpiration()
    }, delay)
  }

  function getSnapshot(): FocusSnapshot {
    const active = getRawActive()
    const at = now()
    return {
      settings: settings(),
      active: active
        ? {
            id: active.session_id,
            phase: active.phase,
            status: active.status,
            startedAt: active.started_at,
            durationMs: active.duration_ms,
            elapsedMs: elapsed(active, at),
            remainingMs: Math.max(0, active.duration_ms - elapsed(active, at)),
            target: toTarget(active)
          }
        : null
    }
  }

  function findTarget(type: TaskTargetType, id: string): Result<FocusTarget> {
    let row: Parameters<typeof toTarget>[0] | undefined
    if (type === 'temporaryItem') {
      row = database.prepare(`SELECT 'temporaryItem' AS target_type, i.id AS target_id, i.title AS target_title,
        g.name AS target_group_name, NULL AS parent_task_title FROM temporary_items i
        JOIN groups g ON g.id = i.group_id WHERE i.id = ? AND i.completed_at IS NULL`).get(id) as typeof row
    } else if (type === 'attachmentTask') {
      row = database.prepare(`SELECT 'attachmentTask' AS target_type, t.id AS target_id, t.title AS target_title,
        g.name AS target_group_name, NULL AS parent_task_title FROM attachment_tasks t
        JOIN groups g ON g.id = t.group_id WHERE t.id = ? AND t.completed_at IS NULL AND t.archived_at IS NULL`).get(id) as typeof row
    } else {
      row = database.prepare(`SELECT 'subtask' AS target_type, s.id AS target_id, s.title AS target_title,
        g.name AS target_group_name, t.title AS parent_task_title FROM attachment_subtasks s
        JOIN attachment_tasks t ON t.id = s.task_id JOIN groups g ON g.id = t.group_id
        WHERE s.id = ? AND s.completed_at IS NULL AND t.archived_at IS NULL`).get(id) as typeof row
    }
    const target = row ? toTarget(row) : null
    return target
      ? { ok: true, data: target }
      : failure('NOT_FOUND', '找不到可专注的未完成任务。')
  }

  function createActive(phase: 'focus' | 'break', target: FocusTarget | null): Result<FocusSnapshot> {
    settleExpired()
    if (getRawActive()) return failure('CONFLICT', '当前已有正在进行的计时。')
    const durationMs = (phase === 'focus' ? settings().focusMinutes : settings().breakMinutes) * 60_000
    const startedAt = now()
    const deadline = new Date(startedAt.getTime() + durationMs)
    database.prepare(`INSERT INTO focus_active
      (id, session_id, phase, status, duration_ms, elapsed_ms, started_at, resumed_at, deadline_at,
       target_type, target_id, target_title, target_group_name, parent_task_title)
      VALUES (1, ?, ?, 'running', ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(
        randomUUID(),
        phase,
        durationMs,
        startedAt.toISOString(),
        startedAt.toISOString(),
        deadline.toISOString(),
        target?.type ?? null,
        target?.id ?? null,
        target?.title ?? null,
        target?.groupName ?? null,
        target?.parentTaskTitle ?? null
      )
    scheduleExpiration()
    return { ok: true, data: getSnapshot() }
  }

  function resultAfterState(): Result<FocusSnapshot> {
    settleExpired()
    scheduleExpiration()
    return { ok: true, data: getSnapshot() }
  }

  settleExpired()
  scheduleExpiration()

  return {
    getState: resultAfterState,
    getTargets() {
      const temporary = database.prepare(`SELECT 'temporaryItem' AS type, i.id, i.title, g.name AS group_name,
        NULL AS parent_task_title, i.due_at AS due_at FROM temporary_items i JOIN groups g ON g.id = i.group_id
        WHERE i.completed_at IS NULL`).all() as Array<{ type: TaskTargetType; id: string; title: string; group_name: string; parent_task_title: null; due_at: string }>
      const tasks = database.prepare(`SELECT 'attachmentTask' AS type, t.id, t.title, g.name AS group_name,
        NULL AS parent_task_title, t.due_at AS due_at FROM attachment_tasks t JOIN groups g ON g.id = t.group_id
        WHERE t.completed_at IS NULL AND t.archived_at IS NULL`).all() as typeof temporary
      const subtasks = database.prepare(`SELECT 'subtask' AS type, s.id, s.title, g.name AS group_name,
        t.title AS parent_task_title, s.due_at AS due_at FROM attachment_subtasks s
        JOIN attachment_tasks t ON t.id = s.task_id JOIN groups g ON g.id = t.group_id
        WHERE s.completed_at IS NULL AND t.archived_at IS NULL`).all() as typeof temporary
      const targets: FocusTarget[] = [...temporary, ...tasks, ...subtasks]
        .sort((a, b) => a.due_at.localeCompare(b.due_at) || a.title.localeCompare(b.title))
        .map((row) => ({
          type: row.type,
          id: row.id,
          title: row.title,
          groupName: row.group_name,
          ...(row.parent_task_title ? { parentTaskTitle: row.parent_task_title } : {})
        }))
      return { ok: true, data: targets }
    },
    start(input) {
      if (input?.target != null) {
        if (!['temporaryItem', 'attachmentTask', 'subtask'].includes(input.target.type)) {
          return failure('VALIDATION', '请选择有效的任务类型。')
        }
        const target = findTarget(input.target.type, input.target.id)
        if (!target.ok) return target
        return createActive('focus', target.data)
      }
      return createActive('focus', null)
    },
    startBreak() {
      return createActive('break', null)
    },
    pause() {
      settleExpired()
      const active = getRawActive()
      if (!active || active.status !== 'running') return failure('CONFLICT', '当前没有可暂停的计时。')
      const elapsedMs = elapsed(active, now())
      database.prepare(`UPDATE focus_active SET status = 'paused', elapsed_ms = ?, resumed_at = NULL,
        deadline_at = NULL WHERE id = 1`).run(elapsedMs)
      clearScheduled()
      return { ok: true, data: getSnapshot() }
    },
    resume() {
      settleExpired()
      const active = getRawActive()
      if (!active || active.status !== 'paused') return failure('CONFLICT', '当前没有可继续的计时。')
      const resumedAt = now()
      const deadline = new Date(resumedAt.getTime() + Math.max(0, active.duration_ms - active.elapsed_ms))
      database.prepare(`UPDATE focus_active SET status = 'running', resumed_at = ?, deadline_at = ? WHERE id = 1`)
        .run(resumedAt.toISOString(), deadline.toISOString())
      scheduleExpiration()
      return { ok: true, data: getSnapshot() }
    },
    finish() {
      settleExpired()
      const active = getRawActive()
      if (!active) return { ok: true, data: { state: getSnapshot(), session: null } }
      let session: FocusSession | null = null
      const elapsedMs = Math.min(active.duration_ms, elapsed(active, now()))
      if (active.phase === 'focus' && elapsedMs >= 60_000) {
        const row: SessionRow = {
          id: active.session_id,
          started_at: active.started_at,
          ended_at: now().toISOString(),
          duration_seconds: Math.floor(elapsedMs / 1000),
          completed: 0,
          target_type: active.target_type,
          target_id: active.target_id,
          target_title: active.target_title,
          target_group_name: active.target_group_name,
          parent_task_title: active.parent_task_title
        }
        database.prepare(`INSERT INTO focus_sessions
          (id, started_at, ended_at, duration_seconds, completed, target_type, target_id,
           target_title, target_group_name, parent_task_title)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(row.id, row.started_at, row.ended_at, row.duration_seconds, row.completed,
            row.target_type, row.target_id, row.target_title, row.target_group_name, row.parent_task_title)
        session = toSession(row)
      }
      database.prepare('DELETE FROM focus_active WHERE id = 1').run()
      clearScheduled()
      return { ok: true, data: { state: getSnapshot(), session } }
    },
    setDurations(input) {
      if (!Number.isInteger(input?.focusMinutes) || input.focusMinutes < 1 || input.focusMinutes > 180 ||
          !Number.isInteger(input?.breakMinutes) || input.breakMinutes < 1 || input.breakMinutes > 60) {
        return failure('VALIDATION', '专注时长须为 1 至 180 分钟，休息时长须为 1 至 60 分钟。')
      }
      database.prepare('UPDATE focus_settings SET focus_minutes = ?, break_minutes = ? WHERE id = 1')
        .run(input.focusMinutes, input.breakMinutes)
      return { ok: true, data: settings() }
    },
    listSessions(input) {
      if (input?.startDate && !validDay(input.startDate)) return failure('VALIDATION', '开始日期格式无效。')
      if (input?.endDate && !validDay(input.endDate)) return failure('VALIDATION', '结束日期格式无效。')
      const rows = database.prepare(`SELECT * FROM focus_sessions
        WHERE (? IS NULL OR started_at >= ?) AND (? IS NULL OR started_at < ?)
        ORDER BY started_at DESC, id DESC`).all(
        input?.startDate ? localDayBoundary(input.startDate) : null,
        input?.startDate ? localDayBoundary(input.startDate) : null,
        input?.endDate ? localDayBoundary(input.endDate, 1) : null,
        input?.endDate ? localDayBoundary(input.endDate, 1) : null
      ) as SessionRow[]
      return { ok: true, data: rows.map(toSession) }
    },
    getStats(input) {
      if (!input || !validDay(input.asOfDate)) return failure('VALIDATION', '统计日期格式无效。')
      const [year, month, day] = input.asOfDate.split('-').map(Number)
      const start = new Date(year, month - 1, day).toISOString()
      const end = new Date(year, month - 1, day + 1).toISOString()
      const total = database.prepare(`SELECT
        COALESCE(SUM(CASE WHEN completed = 1 THEN 1 ELSE 0 END), 0) AS pomodoros,
        COALESCE(SUM(duration_seconds), 0) AS seconds FROM focus_sessions`).get() as { pomodoros: number; seconds: number }
      const today = database.prepare(`SELECT
        COALESCE(SUM(CASE WHEN completed = 1 THEN 1 ELSE 0 END), 0) AS pomodoros,
        COALESCE(SUM(duration_seconds), 0) AS seconds FROM focus_sessions
        WHERE started_at >= ? AND started_at < ?`).get(start, end) as { pomodoros: number; seconds: number }
      return {
        ok: true,
        data: {
          todayPomodoros: today.pomodoros,
          todayMinutes: Math.floor(today.seconds / 60),
          totalPomodoros: total.pomodoros,
          totalMinutes: Math.floor(total.seconds / 60)
        }
      }
    },
    dispose() {
      clearScheduled()
    }
  }
}
