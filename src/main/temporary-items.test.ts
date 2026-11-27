import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppDatabase } from './database'
import { createGroupService } from './groups'
import { createReminderService } from './reminders'
import { createTemporaryItemService } from './temporary-items'

describe('临时事项管理', () => {
  let database: Database.Database
  let groupId: string
  let items: ReturnType<typeof createTemporaryItemService>

  beforeEach(() => {
    database = createAppDatabase(':memory:')
    const group = createGroupService(database).create({ name: '工作' })
    if (!group.ok) throw new Error('测试分组应创建成功')
    groupId = group.data.id
    items = createTemporaryItemService(database)
  })

  afterEach(() => database.close())

  it('创建事项时保存截止时间和可选提醒', () => {
    const result = items.create({
      groupId,
      title: '交付报告',
      dueAt: '2026-10-28T09:00:00.000Z',
      reminderAt: '2026-10-28T08:30:00.000Z'
    })

    expect(result).toMatchObject({
      ok: true,
      data: {
        groupId,
        title: '交付报告',
        dueAt: '2026-10-28T09:00:00.000Z',
        reminderAt: '2026-10-28T08:30:00.000Z',
        completedAt: null
      }
    })
  })

  it('拒绝缺少标题或有效截止时间的事项', () => {
    expect(items.create({ groupId, title: '  ', dueAt: '', reminderAt: null })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
    expect(
      items.create({ groupId, title: '交付报告', dueAt: '明天', reminderAt: null })
    ).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
  })

  it('拒绝创建到不存在的分组', () => {
    expect(
      items.create({
        groupId: 'missing',
        title: '事项',
        dueAt: '2026-10-28T09:00:00.000Z',
        reminderAt: null
      })
    ).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND' }
    })
  })

  it('按显式顺序列出事项，新事项追加并拒绝跨组或不完整顺序', () => {
    const created = ['较晚', '较早', '中间'].map((title, index) =>
      items.create({
        groupId,
        title,
        dueAt: `2026-10-${30 - index}T09:00:00.000Z`,
        reminderAt: null
      })
    )
    if (created.some((item) => !item.ok)) throw new Error('测试事项应创建成功')
    const itemIds = created.map((item) => {
      if (!item.ok) throw new Error('测试事项应创建成功')
      return item.data.id
    })

    expect(items.reorder({ groupId, orderedIds: [itemIds[2], itemIds[0], itemIds[1]] })).toEqual({
      ok: true,
      data: undefined
    })
    expect(items.list({ groupId })).toMatchObject({
      ok: true,
      data: [{ id: itemIds[2] }, { id: itemIds[0] }, { id: itemIds[1] }]
    })
    const appended = items.create({
      groupId,
      title: '追加事项',
      dueAt: '2026-10-01T09:00:00.000Z',
      reminderAt: null
    })
    if (!appended.ok) throw new Error('新事项应创建成功')
    expect(items.list({ groupId })).toMatchObject({
      ok: true,
      data: [{ id: itemIds[2] }, { id: itemIds[0] }, { id: itemIds[1] }, { id: appended.data.id }]
    })

    const otherGroup = createGroupService(database).create({ name: '其他' })
    if (!otherGroup.ok) throw new Error('测试分组应创建成功')
    const foreign = items.create({
      groupId: otherGroup.data.id,
      title: '其他事项',
      dueAt: '2026-10-28T09:00:00.000Z',
      reminderAt: null
    })
    if (!foreign.ok) throw new Error('其他事项应创建成功')
    expect(items.reorder({ groupId, orderedIds: [itemIds[2], itemIds[0], foreign.data.id, itemIds[1], appended.data.id] })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
  })

  it('编辑事项并在列表中返回更新后的内容', () => {
    const created = items.create({
      groupId,
      title: '旧标题',
      dueAt: '2026-10-28T09:00:00.000Z',
      reminderAt: null
    })
    if (!created.ok) throw new Error('有效事项应创建成功')

    const updated = items.update({
      id: created.data.id,
      title: '新标题',
      dueAt: '2026-10-29T09:00:00.000Z',
      reminderAt: null
    })

    expect(updated).toMatchObject({
      ok: true,
      data: { title: '新标题', dueAt: '2026-10-29T09:00:00.000Z' }
    })
    expect(items.list({ groupId })).toMatchObject({ ok: true, data: [{ title: '新标题' }] })
  })

  it('完成事项后记录完成时间并可恢复为未完成', () => {
    const created = items.create({
      groupId,
      title: '交付报告',
      dueAt: '2026-10-28T09:00:00.000Z',
      reminderAt: null
    })
    if (!created.ok) throw new Error('有效事项应创建成功')

    const completed = items.setCompleted({ id: created.data.id, completed: true })
    expect(completed).toMatchObject({ ok: true, data: { completedAt: expect.any(String) } })
    expect(items.setCompleted({ id: created.data.id, completed: false })).toMatchObject({
      ok: true,
      data: { completedAt: null }
    })
  })

  it('完成事项后该提醒不再出现在应用内通知列表中', () => {
    const created = items.create({
      groupId,
      title: '交付报告',
      dueAt: '2026-10-28T09:00:00.000Z',
      reminderAt: null
    })
    if (!created.ok) throw new Error('有效事项应创建成功')
    database
      .prepare(
        'INSERT INTO reminder_notifications (id, target_type, target_id, triggered_at) VALUES (?, ?, ?, ?)'
      )
      .run('notice-1', 'temporaryItem', created.data.id, '2026-10-28T08:00:00.000Z')

    items.setCompleted({ id: created.data.id, completed: true })

    expect(createReminderService(database).listNotifications()).toEqual({ ok: true, data: [] })
  })

  it('删除事项后清除其关联的通知记录', () => {
    const created = items.create({
      groupId,
      title: '交付报告',
      dueAt: '2026-10-28T09:00:00.000Z',
      reminderAt: null
    })
    if (!created.ok) throw new Error('有效事项应创建成功')
    database
      .prepare(
        'INSERT INTO reminder_notifications (id, target_type, target_id, triggered_at) VALUES (?, ?, ?, ?)'
      )
      .run('notice-1', 'temporaryItem', created.data.id, '2026-10-28T08:00:00.000Z')

    expect(items.delete({ id: created.data.id })).toEqual({ ok: true, data: undefined })
    expect(database.prepare('SELECT id FROM reminder_notifications').all()).toEqual([])
  })
})
