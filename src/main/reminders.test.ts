import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppDatabase } from './database'
import { createGroupService } from './groups'
import { createReminderService, createReminderScheduler } from './reminders'
import { createTemporaryItemService } from './temporary-items'

describe('提醒记录与调度', () => {
  let database: Database.Database
  let groupId: string
  let items: ReturnType<typeof createTemporaryItemService>

  beforeEach(() => {
    vi.useFakeTimers()
    database = createAppDatabase(':memory:')
    const group = createGroupService(database).create({ name: '工作' })
    if (!group.ok) throw new Error('测试分组应创建成功')
    groupId = group.data.id
    items = createTemporaryItemService(database)
  })

  afterEach(() => {
    vi.useRealTimers()
    database.close()
  })

  it('提醒到期时生成一次应用内通知，并包含任务与分组文字', () => {
    const item = items.create({
      groupId,
      title: '提交方案',
      dueAt: '2026-10-28T10:00:00.000Z',
      reminderAt: '2026-10-27T10:00:00.000Z'
    })
    if (!item.ok) throw new Error('测试事项应创建成功')
    vi.setSystemTime(new Date('2026-10-27T10:00:00.000Z'))
    const send = vi.fn()
    const scheduler = createReminderScheduler(database, send)
    scheduler.start()

    expect(send).toHaveBeenCalledTimes(1)
    expect(createReminderService(database).listNotifications()).toMatchObject({
      ok: true,
      data: [{ itemId: item.data.id, itemTitle: '提交方案', groupId, groupName: '工作' }]
    })
    scheduler.stop()
  })

  it('应用退出期间错过的提醒在启动时补发一次', () => {
    const item = items.create({
      groupId,
      title: '补发提醒',
      dueAt: '2026-10-28T10:00:00.000Z',
      reminderAt: '2026-10-27T09:00:00.000Z'
    })
    if (!item.ok) throw new Error('测试事项应创建成功')
    vi.setSystemTime(new Date('2026-10-27T10:00:00.000Z'))
    const send = vi.fn()
    const firstRun = createReminderScheduler(database, send)
    firstRun.start()
    firstRun.stop()
    const nextRun = createReminderScheduler(database, send)
    nextRun.start()

    expect(send).toHaveBeenCalledTimes(1)
    nextRun.stop()
  })

  it('提醒触发前完成事项后不会生成通知', () => {
    const item = items.create({
      groupId,
      title: '提前完成',
      dueAt: '2026-10-28T10:00:00.000Z',
      reminderAt: '2026-10-27T11:00:00.000Z'
    })
    if (!item.ok) throw new Error('测试事项应创建成功')
    vi.setSystemTime(new Date('2026-10-27T10:00:00.000Z'))
    const send = vi.fn()
    const scheduler = createReminderScheduler(database, send)
    scheduler.start()
    items.setCompleted({ id: item.data.id, completed: true })
    scheduler.refresh()
    vi.advanceTimersByTime(60 * 60 * 1000)

    expect(send).not.toHaveBeenCalled()
    scheduler.stop()
  })

  it('系统通知发送失败时仍保留应用内提醒记录', () => {
    const item = items.create({
      groupId,
      title: '系统提醒失败',
      dueAt: '2026-10-28T10:00:00.000Z',
      reminderAt: '2026-10-27T09:00:00.000Z'
    })
    if (!item.ok) throw new Error('测试事项应创建成功')
    vi.setSystemTime(new Date('2026-10-27T10:00:00.000Z'))
    const scheduler = createReminderScheduler(database, () => {
      throw new Error('系统通知不可用')
    })

    expect(() => scheduler.start()).not.toThrow()
    expect(createReminderService(database).listNotifications()).toMatchObject({
      ok: true,
      data: [{ itemId: item.data.id, itemTitle: '系统提醒失败' }]
    })
    scheduler.stop()
  })

  it('到达预定提醒时间后仅触发一次', () => {
    const item = items.create({
      groupId,
      title: '定时提醒',
      dueAt: '2026-10-28T10:00:00.000Z',
      reminderAt: '2026-10-27T10:00:00.000Z'
    })
    if (!item.ok) throw new Error('测试事项应创建成功')
    vi.setSystemTime(new Date('2026-10-27T09:59:59.000Z'))
    const send = vi.fn()
    const scheduler = createReminderScheduler(database, send)
    scheduler.start()
    expect(send).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1_000)

    expect(send).toHaveBeenCalledOnce()
    scheduler.refresh()
    expect(send).toHaveBeenCalledOnce()
    scheduler.stop()
  })
})
