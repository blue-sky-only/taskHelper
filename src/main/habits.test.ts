import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppDatabase } from './database'
import { createHabitService } from './habits'

describe('习惯打卡', () => {
  let database: Database.Database
  let habits: ReturnType<typeof createHabitService>

  beforeEach(() => {
    database = createAppDatabase(':memory:')
    habits = createHabitService(database, () => new Date(2026, 9, 30, 12))
  })

  afterEach(() => database.close())

  it('创建每日习惯并按时段和顺序列出，允许编辑计划', () => {
    const first = habits.create({ name: '阅读', icon: '📚', color: '#368A82', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timeSlot: 'evening' })
    const second = habits.create({ name: '运动', icon: '🏃', color: '#5864B3', daysOfWeek: [1, 3, 5], timeSlot: 'morning' })
    expect(first).toMatchObject({ ok: true, data: { name: '阅读', sortOrder: 0 } })
    expect(second).toMatchObject({ ok: true, data: { name: '运动', sortOrder: 0 } })
    if (!first.ok) throw new Error('习惯创建失败')

    expect(habits.update({ id: first.data.id, name: '晚间阅读', icon: '📚', color: '#368A82', daysOfWeek: [1, 2, 3, 4, 5], timeSlot: 'evening' }))
      .toMatchObject({ ok: true, data: { name: '晚间阅读', daysOfWeek: [1, 2, 3, 4, 5] } })
    expect(habits.list()).toMatchObject({ ok: true, data: [{ name: '运动' }, { name: '晚间阅读' }] })
  })

  it('只接受完整且无重复 ID 的排序，并将新顺序持久保存', () => {
    const first = habits.create({ name: '阅读', icon: '📚', color: '#368A82', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timeSlot: 'evening' })
    const second = habits.create({ name: '写作', icon: '✍️', color: '#5864B3', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timeSlot: 'evening' })
    if (!first.ok || !second.ok) throw new Error('习惯应创建成功')
    expect(habits.reorder({ orderedIds: [second.data.id, first.data.id] })).toEqual({ ok: true, data: undefined })
    expect(habits.list()).toMatchObject({ ok: true, data: [{ id: second.data.id }, { id: first.data.id }] })
    expect(habits.reorder({ orderedIds: [first.data.id] })).toMatchObject({ ok: false, error: { code: 'VALIDATION' } })
  })

  it('只接受完整且无重复 ID 的排序，并将新顺序持久保存', () => {
    const first = habits.create({ name: '阅读', icon: '📚', color: '#368A82', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timeSlot: 'evening' })
    const second = habits.create({ name: '写作', icon: '✍️', color: '#5864B3', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timeSlot: 'evening' })
    if (!first.ok || !second.ok) throw new Error('习惯应创建成功')
    expect(habits.reorder({ orderedIds: [second.data.id, first.data.id] })).toEqual({ ok: true, data: undefined })
    expect(habits.list()).toMatchObject({ ok: true, data: [{ id: second.data.id }, { id: first.data.id }] })
    expect(habits.reorder({ orderedIds: [first.data.id] })).toMatchObject({ ok: false, error: { code: 'VALIDATION' } })
  })

  it('拒绝无效名称、星期计划、图标、颜色和时段', () => {
    expect(habits.create({ name: ' ', icon: '📚', color: '#368A82', daysOfWeek: [1], timeSlot: 'evening' })).toMatchObject({ ok: false, error: { code: 'VALIDATION' } })
    expect(habits.create({ name: '习惯', icon: '📚', color: '#368A82', daysOfWeek: [], timeSlot: 'evening' })).toMatchObject({ ok: false, error: { code: 'VALIDATION' } })
    expect(habits.create({ name: '习惯', icon: '📚', color: '#368A82', daysOfWeek: [7], timeSlot: 'evening' })).toMatchObject({ ok: false, error: { code: 'VALIDATION' } })
    expect(habits.create({ name: '习惯', icon: 'not-built-in' as never, color: '#368A82', daysOfWeek: [1], timeSlot: 'evening' })).toMatchObject({ ok: false, error: { code: 'VALIDATION' } })
    expect(habits.create({ name: '习惯', icon: '📚', color: 'red' as never, daysOfWeek: [1], timeSlot: 'evening' })).toMatchObject({ ok: false, error: { code: 'VALIDATION' } })
  })

  it('同一日期只能打卡一次，允许撤销并拒绝未来日期', () => {
    const created = habits.create({ name: '阅读', icon: '📚', color: '#368A82', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timeSlot: 'evening' })
    if (!created.ok) throw new Error('习惯创建失败')
    expect(habits.toggleCheckIn({ habitId: created.data.id, date: '2026-10-30' })).toMatchObject({ ok: true, data: { date: '2026-10-30' } })
    expect(habits.toggleCheckIn({ habitId: created.data.id, date: '2026-10-30' })).toEqual({ ok: true, data: null })
    expect(habits.listCheckIns({ startDate: '2026-10-30', endDate: '2026-10-31' })).toMatchObject({ ok: true, data: [] })
    expect(habits.toggleCheckIn({ habitId: created.data.id, date: '2026-10-31' })).toMatchObject({ ok: false, error: { code: 'VALIDATION' } })
  })

  it('按周计划计算当前/最佳连续数和累计次数，漏掉计划日会中断连续数', () => {
    const created = habits.create({ name: '工作日运动', icon: '🏃', color: '#5864B3', daysOfWeek: [1, 2, 3, 4, 5], timeSlot: 'morning' })
    if (!created.ok) throw new Error('习惯创建失败')
    for (const date of ['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30']) {
      expect(habits.toggleCheckIn({ habitId: created.data.id, date })).toMatchObject({ ok: true })
    }
    expect(habits.getStats({ habitId: created.data.id, asOfDate: '2026-10-30' })).toMatchObject({
      ok: true,
      data: { currentStreak: 5, bestStreak: 5, totalCheckIns: 5, recentCheckIns: ['2026-10-30', '2026-10-29', '2026-10-28', '2026-10-27', '2026-10-26'] }
    })
    expect(habits.getStats({ habitId: created.data.id, asOfDate: '2026-11-02' })).toMatchObject({ ok: true, data: { currentStreak: 0 } })
  })

  it('归档隐藏但保留打卡，可恢复；永久删除时级联清除打卡', () => {
    const created = habits.create({ name: '阅读', icon: '📚', color: '#368A82', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timeSlot: 'evening' })
    if (!created.ok) throw new Error('习惯创建失败')
    habits.toggleCheckIn({ habitId: created.data.id, date: '2026-10-30' })
    expect(habits.archive({ id: created.data.id })).toMatchObject({ ok: true })
    expect(habits.list()).toMatchObject({ ok: true, data: [] })
    expect(habits.list({ includeArchived: true })).toMatchObject({ ok: true, data: [{ archivedAt: expect.any(String) }] })
    expect(habits.listCheckIns({ startDate: '2026-10-30', endDate: '2026-10-31' })).toMatchObject({ ok: true, data: [{ habitId: created.data.id }] })
    expect(habits.restore({ id: created.data.id })).toMatchObject({ ok: true })
    expect(habits.delete({ id: created.data.id })).toEqual({ ok: true, data: undefined })
    expect(habits.listCheckIns({ startDate: '2026-10-30', endDate: '2026-10-31' })).toMatchObject({ ok: true, data: [] })
  })

  it('仅接受有效的本地日期且只返回请求范围内打卡', () => {
    const created = habits.create({ name: '阅读', icon: '📚', color: '#368A82', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timeSlot: 'evening' })
    if (!created.ok) throw new Error('习惯创建失败')
    expect(habits.toggleCheckIn({ habitId: created.data.id, date: '2026-02-30' })).toMatchObject({ ok: false, error: { code: 'VALIDATION' } })
    habits.toggleCheckIn({ habitId: created.data.id, date: '2026-10-29' })
    habits.toggleCheckIn({ habitId: created.data.id, date: '2026-10-30' })
    expect(habits.listCheckIns({ startDate: '2026-10-30', endDate: '2026-10-31' })).toMatchObject({ ok: true, data: [{ date: '2026-10-30' }] })
  })
})
