import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import type { Result } from './groups'

export const HABIT_ICONS = ['📚', '🏃', '🧘', '💧', '✍️', '🎨', '💪', '🌱', '🎵', '💤', '☀️', '⭐'] as const
export const HABIT_COLORS = ['#368A82', '#C64C4C', '#A85F18', '#5864B3', '#76549A', '#2E7293', '#4E7D4A'] as const
export const HABIT_TIME_SLOTS = ['morning', 'afternoon', 'evening', 'other'] as const
export type HabitIcon = (typeof HABIT_ICONS)[number]
export type HabitColor = (typeof HABIT_COLORS)[number]
export type HabitTimeSlot = (typeof HABIT_TIME_SLOTS)[number]

export interface Habit {
  id: string
  name: string
  icon: HabitIcon
  color: HabitColor
  daysOfWeek: number[]
  timeSlot: HabitTimeSlot
  archivedAt: string | null
  sortOrder: number
  createdAt: string
  updatedAt: string
}

export interface HabitInput {
  name: string
  icon: HabitIcon
  color: HabitColor
  daysOfWeek: number[]
  timeSlot: HabitTimeSlot
}

export interface HabitCheckIn {
  id: string
  habitId: string
  date: string
  createdAt: string
}

export interface HabitStats {
  currentStreak: number
  bestStreak: number
  totalCheckIns: number
  recentCheckIns: string[]
}

export interface HabitService {
  list(input?: { includeArchived?: boolean }): Result<Habit[]>
  create(input: HabitInput): Result<Habit>
  update(input: HabitInput & { id: string }): Result<Habit>
  archive(input: { id: string }): Result<Habit>
  restore(input: { id: string }): Result<Habit>
  delete(input: { id: string }): Result<void>
  reorder(input: { orderedIds: string[] }): Result<void>
  listCheckIns(input: { startDate: string; endDate: string }): Result<HabitCheckIn[]>
  toggleCheckIn(input: { habitId: string; date: string }): Result<HabitCheckIn | null>
  getStats(input: { habitId: string; asOfDate: string }): Result<HabitStats>
}

type HabitRow = {
  id: string
  name: string
  icon: HabitIcon
  color: HabitColor
  days_of_week: string
  time_slot: HabitTimeSlot
  archived_at: string | null
  sort_order: number
  created_at: string
  updated_at: string
}

type CheckInRow = { id: string; habit_id: string; date: string; created_at: string }

const fail = <T>(code: 'VALIDATION' | 'NOT_FOUND', message: string): Result<T> => ({
  ok: false,
  error: { code, message }
})

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function dateFromKey(value: string): Date {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

function dateKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
}

function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function toHabit(row: HabitRow): Habit {
  return {
    id: row.id,
    name: row.name,
    icon: row.icon,
    color: row.color,
    daysOfWeek: JSON.parse(row.days_of_week) as number[],
    timeSlot: row.time_slot,
    archivedAt: row.archived_at,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function toCheckIn(row: CheckInRow): HabitCheckIn {
  return { id: row.id, habitId: row.habit_id, date: row.date, createdAt: row.created_at }
}

function validateInput(input: HabitInput): string | undefined {
  if (!input || typeof input.name !== 'string' || !input.name.trim()) return '请输入习惯名称。'
  if (input.name.trim().length > 80) return '习惯名称不能超过 80 个字符。'
  if (!(HABIT_ICONS as readonly unknown[]).includes(input.icon)) return '请选择内置习惯图标。'
  if (!(HABIT_COLORS as readonly unknown[]).includes(input.color)) return '请选择内置习惯颜色。'
  if (!Array.isArray(input.daysOfWeek) || input.daysOfWeek.length < 1 || input.daysOfWeek.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) {
    return '请选择至少一个有效的计划星期。'
  }
  if (new Set(input.daysOfWeek).size !== input.daysOfWeek.length) return '计划星期不能重复。'
  if (!(HABIT_TIME_SLOTS as readonly unknown[]).includes(input.timeSlot)) return '请选择有效的习惯时段。'
  return undefined
}

export function createHabitService(database: Database.Database, now: () => Date = () => new Date()): HabitService {
  const findHabit = (id: string): HabitRow | undefined => database
    .prepare('SELECT * FROM habits WHERE id = ?')
    .get(id) as HabitRow | undefined

  function applyInput(row: HabitRow, input: HabitInput): void {
    database.prepare(`UPDATE habits SET name = ?, icon = ?, color = ?, days_of_week = ?, time_slot = ?, updated_at = ? WHERE id = ?`)
      .run(input.name.trim(), input.icon, input.color, JSON.stringify([...input.daysOfWeek].sort()), input.timeSlot, now().toISOString(), row.id)
  }

  return {
    list(input = {}) {
      const rows = database.prepare(`SELECT * FROM habits ${input.includeArchived ? '' : 'WHERE archived_at IS NULL'} ORDER BY CASE time_slot WHEN 'morning' THEN 0 WHEN 'afternoon' THEN 1 WHEN 'evening' THEN 2 ELSE 3 END, sort_order, created_at, id`).all() as HabitRow[]
      return { ok: true, data: rows.map(toHabit) }
    },

    create(input) {
      const error = validateInput(input)
      if (error) return fail('VALIDATION', error)
      const timestamp = now().toISOString()
      const sortOrder = (database.prepare('SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM habits WHERE time_slot = ?').get(input.timeSlot) as { next: number }).next
      const id = randomUUID()
      database.prepare(`INSERT INTO habits (id, name, icon, color, days_of_week, time_slot, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, input.name.trim(), input.icon, input.color, JSON.stringify([...input.daysOfWeek].sort()), input.timeSlot, sortOrder, timestamp, timestamp)
      return { ok: true, data: toHabit(findHabit(id)!) }
    },

    update(input) {
      const error = validateInput(input)
      if (error) return fail('VALIDATION', error)
      const row = findHabit(input.id)
      if (!row) return fail('NOT_FOUND', '找不到这个习惯。')
      applyInput(row, input)
      return { ok: true, data: toHabit(findHabit(row.id)!) }
    },

    archive({ id }) {
      const row = findHabit(id)
      if (!row) return fail('NOT_FOUND', '找不到这个习惯。')
      const archivedAt = row.archived_at ?? now().toISOString()
      database.prepare('UPDATE habits SET archived_at = ?, updated_at = ? WHERE id = ?').run(archivedAt, now().toISOString(), id)
      return { ok: true, data: toHabit(findHabit(id)!) }
    },

    restore({ id }) {
      const row = findHabit(id)
      if (!row) return fail('NOT_FOUND', '找不到这个习惯。')
      database.prepare('UPDATE habits SET archived_at = NULL, updated_at = ? WHERE id = ?').run(now().toISOString(), id)
      return { ok: true, data: toHabit(findHabit(id)!) }
    },

    delete({ id }) {
      const result = database.prepare('DELETE FROM habits WHERE id = ?').run(id)
      if (!result.changes) return fail('NOT_FOUND', '找不到这个习惯。')
      return { ok: true, data: undefined }
    },

    reorder({ orderedIds }) {
      const rows = database.prepare('SELECT id FROM habits WHERE archived_at IS NULL ORDER BY time_slot, sort_order, created_at, id').all() as Array<{ id: string }>
      if (!Array.isArray(orderedIds) || orderedIds.length !== rows.length || new Set(orderedIds).size !== rows.length || rows.some(({ id }) => !orderedIds.includes(id))) {
        return fail('VALIDATION', '请提交完整且不重复的习惯顺序。')
      }
      const update = database.prepare('UPDATE habits SET sort_order = ?, updated_at = ? WHERE id = ?')
      const transaction = database.transaction(() => orderedIds.forEach((id, index) => update.run(index, now().toISOString(), id)))
      transaction()
      return { ok: true, data: undefined }
    },

    listCheckIns({ startDate, endDate }) {
      if (!validDate(startDate) || !validDate(endDate) || startDate >= endDate) return fail('VALIDATION', '请选择有效的打卡日期范围。')
      const rows = database.prepare('SELECT * FROM habit_check_ins WHERE date >= ? AND date < ? ORDER BY date DESC, created_at DESC').all(startDate, endDate) as CheckInRow[]
      return { ok: true, data: rows.map(toCheckIn) }
    },

    toggleCheckIn({ habitId, date }) {
      if (!validDate(date)) return fail('VALIDATION', '请选择有效的打卡日期。')
      if (date > localDateKey(now())) return fail('VALIDATION', '不能为未来日期打卡。')
      const habit = findHabit(habitId)
      if (!habit || habit.archived_at) return fail('NOT_FOUND', '找不到这个进行中的习惯。')
      const existing = database.prepare('SELECT * FROM habit_check_ins WHERE habit_id = ? AND date = ?').get(habitId, date) as CheckInRow | undefined
      if (existing) {
        database.prepare('DELETE FROM habit_check_ins WHERE id = ?').run(existing.id)
        return { ok: true, data: null }
      }
      const id = randomUUID()
      const createdAt = now().toISOString()
      database.prepare('INSERT INTO habit_check_ins (id, habit_id, date, created_at) VALUES (?, ?, ?, ?)').run(id, habitId, date, createdAt)
      return { ok: true, data: { id, habitId, date, createdAt } }
    },

    getStats({ habitId, asOfDate }) {
      if (!validDate(asOfDate)) return fail('VALIDATION', '请选择有效的统计日期。')
      const habit = findHabit(habitId)
      if (!habit) return fail('NOT_FOUND', '找不到这个习惯。')
      const plan = new Set<number>(JSON.parse(habit.days_of_week) as number[])
      const checkIns = database.prepare('SELECT date FROM habit_check_ins WHERE habit_id = ? AND date <= ? ORDER BY date').all(habitId, asOfDate) as Array<{ date: string }>
      const checked = new Set(checkIns.map(({ date }) => date))
      const lastDate = dateFromKey(asOfDate)
      const todayIsPlanDay = plan.has(lastDate.getUTCDay())
      let currentStreak = 0
      const currentDateMissed = todayIsPlanDay && !checked.has(asOfDate)
      for (let cursor = new Date(lastDate); !currentDateMissed; cursor.setUTCDate(cursor.getUTCDate() - 1)) {
        const key = dateKey(cursor)
        if (plan.has(cursor.getUTCDay())) {
          if (!checked.has(key)) {
            break
          }
          currentStreak += 1
        }
        if (checkIns.length && key < checkIns[0].date) break
        if (!checkIns.length) break
      }

      let bestStreak = 0
      let running = 0
      if (checkIns.length) {
        const start = dateFromKey(checkIns[0].date)
        for (const cursor = new Date(start); cursor <= lastDate; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
          const key = dateKey(cursor)
          if (!plan.has(cursor.getUTCDay())) continue
          running = checked.has(key) ? running + 1 : 0
          bestStreak = Math.max(bestStreak, running)
        }
      }
      const recentStart = new Date(lastDate)
      recentStart.setUTCDate(recentStart.getUTCDate() - 29)
      return {
        ok: true,
        data: {
          currentStreak,
          bestStreak,
          totalCheckIns: checkIns.length,
          recentCheckIns: checkIns.map(({ date }) => date).filter((date) => date >= dateKey(recentStart)).sort((a, b) => b.localeCompare(a))
        }
      }
    }
  }
}
