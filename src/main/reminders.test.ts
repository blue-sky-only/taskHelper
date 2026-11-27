import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppDatabase } from './database'
import { createGroupService } from './groups'
import { createReminderService, createReminderScheduler } from './reminders'
import { createTemporaryItemService } from './temporary-items'
import { createAttachmentTaskService } from './attachment-tasks'
import { createAttachmentSubtaskService } from './attachment-subtasks'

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

  it('应用内列表刷新失败时仍保留已持久化的提醒记录', () => {
    const item = items.create({
      groupId,
      title: '系统提醒失败',
      dueAt: '2026-10-28T10:00:00.000Z',
      reminderAt: '2026-10-27T09:00:00.000Z'
    })
    if (!item.ok) throw new Error('测试事项应创建成功')
    vi.setSystemTime(new Date('2026-10-27T10:00:00.000Z'))
    const scheduler = createReminderScheduler(database, () => {
      throw new Error('窗口已关闭')
    })

    expect(() => scheduler.start()).not.toThrow()
    expect(createReminderService(database).listNotifications()).toMatchObject({
      ok: true,
      data: [{ itemId: item.data.id, itemTitle: '系统提醒失败' }]
    })
    scheduler.stop()
  })

  it('同一时刻的多条提醒只刷新一次应用内通知列表', () => {
    const first = items.create({
      groupId,
      title: '第一条提醒',
      dueAt: '2026-10-28T10:00:00.000Z',
      reminderAt: '2026-10-27T09:00:00.000Z'
    })
    const second = items.create({
      groupId,
      title: '第二条提醒',
      dueAt: '2026-10-28T11:00:00.000Z',
      reminderAt: '2026-10-27T09:00:00.000Z'
    })
    if (!first.ok || !second.ok) throw new Error('测试事项应创建成功')
    vi.setSystemTime(new Date('2026-10-27T10:00:00.000Z'))
    const onNotificationsChanged = vi.fn()
    const scheduler = createReminderScheduler(database, onNotificationsChanged)

    scheduler.start()

    expect(onNotificationsChanged).toHaveBeenCalledOnce()
    const listed = createReminderService(database).listNotifications()
    if (!listed.ok) throw new Error('应用内提醒应读取成功')
    expect(
      listed.data.map(({ itemId, itemTitle }) => ({ itemId, itemTitle }))
    ).toEqual(
      expect.arrayContaining([
        { itemId: first.data.id, itemTitle: '第一条提醒' },
        { itemId: second.data.id, itemTitle: '第二条提醒' }
      ])
    )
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

  it('调度附件任务和子任务提醒一次，并在各自完成后移除通知', () => {
    const task = createAttachmentTaskService(database).create({
      groupId,
      title: '任务提醒',
      introduction: '',
      content: '',
      dueAt: '2026-10-28T10:00:00.000Z',
      reminderAt: '2026-10-27T09:00:00.000Z',
      folderPath: '/tmp/task-reminder'
    })
    if (!task.ok) throw new Error('附件任务应创建成功')
    const subtask = createAttachmentSubtaskService(database).create({
      taskId: task.data.id,
      title: '子任务提醒',
      dueAt: '2026-10-28T11:00:00.000Z',
      reminderAt: '2026-10-27T09:00:00.000Z'
    })
    if (!subtask.ok) throw new Error('子任务应创建成功')
    vi.setSystemTime(new Date('2026-10-27T10:00:00.000Z'))
    const onNotificationsChanged = vi.fn()
    const scheduler = createReminderScheduler(database, onNotificationsChanged)
    scheduler.start()

    expect(onNotificationsChanged).toHaveBeenCalledOnce()
    const listed = createReminderService(database).listNotifications()
    if (!listed.ok) throw new Error('应用内提醒应读取成功')
    expect(
      listed.data.map(({ itemId, targetType, itemTitle }) => ({ itemId, targetType, itemTitle }))
    ).toEqual(
      expect.arrayContaining([
        { itemId: task.data.id, targetType: 'attachmentTask', itemTitle: '任务提醒' },
        { itemId: subtask.data.id, targetType: 'subtask', itemTitle: '子任务提醒' }
      ])
    )

    createAttachmentTaskService(database).setCompleted({ id: task.data.id, completed: true })
    createAttachmentSubtaskService(database).setCompleted({ id: subtask.data.id, completed: true })
    scheduler.refresh()
    expect(createReminderService(database).listNotifications()).toEqual({ ok: true, data: [] })
    scheduler.stop()
  })

  it('提醒触发后完成事项再取消完成，不会重复补发提醒', () => {
    const item = items.create({
      groupId,
      title: '重复提醒',
      dueAt: '2026-10-28T10:00:00.000Z',
      reminderAt: '2026-10-27T09:00:00.000Z'
    })
    if (!item.ok) throw new Error('测试事项应创建成功')
    vi.setSystemTime(new Date('2026-10-27T10:00:00.000Z'))
    const send = vi.fn()
    const scheduler = createReminderScheduler(database, send)
    scheduler.start()
    expect(send).toHaveBeenCalledOnce()

    items.setCompleted({ id: item.data.id, completed: true })
    scheduler.refresh()
    expect(createReminderService(database).listNotifications()).toEqual({ ok: true, data: [] })

    items.setCompleted({ id: item.data.id, completed: false })
    scheduler.refresh()
    vi.advanceTimersByTime(60 * 60 * 1000)

    expect(send).toHaveBeenCalledOnce()
    const listed = createReminderService(database).listNotifications()
    if (!listed.ok) throw new Error('应用内提醒应读取成功')
    expect(listed.data).toHaveLength(1)
    scheduler.stop()
  })

  it('附件任务归档再恢复后不会重复补发提醒', () => {
    const tasks = createAttachmentTaskService(database)
    const task = tasks.create({
      groupId,
      title: '归档恢复提醒',
      introduction: '',
      content: '',
      dueAt: '2026-10-28T10:00:00.000Z',
      reminderAt: '2026-10-27T09:00:00.000Z',
      folderPath: '/tmp/task-restore-reminder'
    })
    if (!task.ok) throw new Error('附件任务应创建成功')
    vi.setSystemTime(new Date('2026-10-27T10:00:00.000Z'))
    const send = vi.fn()
    const scheduler = createReminderScheduler(database, send)
    scheduler.start()
    expect(send).toHaveBeenCalledOnce()

    tasks.setCompleted({ id: task.data.id, completed: true })
    expect(tasks.archive({ id: task.data.id }).ok).toBe(true)
    scheduler.refresh()
    expect(createReminderService(database).listNotifications()).toEqual({ ok: true, data: [] })

    expect(tasks.restore({ id: task.data.id }).ok).toBe(true)
    scheduler.refresh()
    vi.advanceTimersByTime(60 * 60 * 1000)

    expect(send).toHaveBeenCalledOnce()
    const listed = createReminderService(database).listNotifications()
    if (!listed.ok) throw new Error('应用内提醒应读取成功')
    expect(listed.data).toHaveLength(1)
    scheduler.stop()
  })
})
