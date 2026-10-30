import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import type { Result } from './groups'

export const COUNTDOWN_STYLES = ['ocean', 'sunrise', 'forest', 'plum', 'graphite'] as const
export type CountdownStyle = (typeof COUNTDOWN_STYLES)[number]

export interface Countdown {
  id: string
  title: string
  targetDate: string
  yearly: boolean
  note: string
  style: CountdownStyle
  sortOrder: number
  createdAt: string
  updatedAt: string
}

export interface CountdownInput {
  title: string
  targetDate: string
  yearly: boolean
  note?: string
  style: CountdownStyle
}

export interface CountdownService {
  list(): Result<Countdown[]>
  create(input: CountdownInput): Result<Countdown>
  update(input: CountdownInput & { id: string }): Result<Countdown>
  delete(input: { id: string }): Result<void>
  reorder(input: { orderedIds: string[] }): Result<void>
}

type CountdownRow = {
  id: string
  title: string
  target_date: string
  yearly: number
  note: string
  style: CountdownStyle
  sort_order: number
  created_at: string
  updated_at: string
}

function toCountdown(row: CountdownRow): Countdown {
  return {
    id: row.id,
    title: row.title,
    targetDate: row.target_date,
    yearly: row.yearly === 1,
    note: row.note,
    style: row.style,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function validate(input: CountdownInput | undefined): string | undefined {
  if (typeof input?.title !== 'string' || !input.title.trim()) return '请输入倒数日名称。'
  if (!validDate(input.targetDate)) return '请选择有效的目标日期。'
  if (typeof input.yearly !== 'boolean') return '请选择日期是否每年重复。'
  if (input.note !== undefined && typeof input.note !== 'string') return '备注格式无效。'
  if (!COUNTDOWN_STYLES.includes(input.style)) return '请选择有效的卡片样式。'
  return undefined
}

export function createCountdownService(database: Database.Database): CountdownService {
  function get(id: string): Countdown | undefined {
    const row = database.prepare('SELECT * FROM countdowns WHERE id = ?').get(id) as CountdownRow | undefined
    return row ? toCountdown(row) : undefined
  }

  return {
    list() {
      const rows = database.prepare('SELECT * FROM countdowns ORDER BY sort_order, created_at, id').all() as CountdownRow[]
      return { ok: true, data: rows.map(toCountdown) }
    },
    create(input) {
      const error = validate(input)
      if (error) return { ok: false, error: { code: 'VALIDATION', message: error } }
      const now = new Date().toISOString()
      const id = randomUUID()
      database.prepare(`INSERT INTO countdowns (id, title, target_date, yearly, note, style, sort_order, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, COALESCE((SELECT MAX(sort_order) + 1 FROM countdowns), 0), ?, ?)`)
        .run(id, input.title.trim(), input.targetDate, input.yearly ? 1 : 0, input.note?.trim() ?? '', input.style, now, now)
      const countdown = get(id)
      return countdown
        ? { ok: true, data: countdown }
        : { ok: false, error: { code: 'INTERNAL', message: '倒数日保存后无法读取。' } }
    },
    update(input) {
      const error = validate(input)
      if (error) return { ok: false, error: { code: 'VALIDATION', message: error } }
      if (typeof input.id !== 'string' || !input.id.trim()) {
        return { ok: false, error: { code: 'VALIDATION', message: '请选择要编辑的倒数日。' } }
      }
      if (!get(input.id)) return { ok: false, error: { code: 'NOT_FOUND', message: '找不到这个倒数日。' } }
      database.prepare(`UPDATE countdowns SET title = ?, target_date = ?, yearly = ?, note = ?, style = ?, updated_at = ? WHERE id = ?`)
        .run(input.title.trim(), input.targetDate, input.yearly ? 1 : 0, input.note?.trim() ?? '', input.style, new Date().toISOString(), input.id)
      const countdown = get(input.id)
      return countdown
        ? { ok: true, data: countdown }
        : { ok: false, error: { code: 'INTERNAL', message: '倒数日更新后无法读取。' } }
    },
    delete(input) {
      if (typeof input?.id !== 'string' || !input.id.trim()) {
        return { ok: false, error: { code: 'VALIDATION', message: '请选择要删除的倒数日。' } }
      }
      const result = database.prepare('DELETE FROM countdowns WHERE id = ?').run(input.id)
      return result.changes === 0
        ? { ok: false, error: { code: 'NOT_FOUND', message: '找不到这个倒数日。' } }
        : { ok: true, data: undefined }
    },
    reorder(input) {
      if (!Array.isArray(input?.orderedIds) || input.orderedIds.some((id) => typeof id !== 'string')) {
        return { ok: false, error: { code: 'VALIDATION', message: '倒数日顺序无效。' } }
      }
      const current = database.prepare('SELECT id FROM countdowns').all() as Array<{ id: string }>
      if (new Set(input.orderedIds).size !== input.orderedIds.length || current.length !== input.orderedIds.length || current.some(({ id }) => !input.orderedIds.includes(id))) {
        return { ok: false, error: { code: 'VALIDATION', message: '倒数日列表已变化，请刷新后重试。' } }
      }
      database.transaction(() => {
        const update = database.prepare('UPDATE countdowns SET sort_order = ? WHERE id = ?')
        input.orderedIds.forEach((id, index) => update.run(index, id))
      })()
      return { ok: true, data: undefined }
    }
  }
}
