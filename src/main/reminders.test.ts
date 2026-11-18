import Database from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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
  let databaseDirectory: string | undefined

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
    if (databaseDirectory) rmSync(databaseDirectory, { recursive: true, force: true })
    databaseDirectory = undefined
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

  it('提醒触发前完成事项后不会生成通知记录', () => {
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

    expect(createReminderService(database).listNotifications()).toEqual({ ok: true, data: [] })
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

  it('到达预定提醒时间后只保存一条通知记录', () => {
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

    expect(createReminderService(database).listNotifications()).toMatchObject({
      ok: true,
      data: [{ itemTitle: '定时提醒' }]
    })
    scheduler.refresh()
    const afterRefresh = createReminderService(database).listNotifications()
    if (!afterRefresh.ok) throw new Error('通知列表应读取成功')
    expect(afterRefresh.data).toHaveLength(1)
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

  it('附件主任务、多个子任务和各临时事项分别生成可独立处理的通知', () => {
    const firstItem = items.create({
      groupId,
      title: '临时事项一',
      dueAt: '2026-10-28T10:00:00.000Z',
      reminderAt: '2026-10-27T09:00:00.000Z'
    })
    const secondItem = items.create({
      groupId,
      title: '临时事项二',
      dueAt: '2026-10-28T10:00:00.000Z',
      reminderAt: '2026-10-27T09:00:00.000Z'
    })
    const task = createAttachmentTaskService(database).create({
      groupId,
      title: '大型任务',
      introduction: '',
      content: '',
      dueAt: '2026-10-28T10:00:00.000Z',
      reminderAt: '2026-10-27T09:00:00.000Z',
      folderPath: '/tmp/large-task'
    })
    if (!firstItem.ok || !secondItem.ok || !task.ok) throw new Error('任务应创建成功')
    const firstSubtask = createAttachmentSubtaskService(database).create({
      taskId: task.data.id,
      title: '子任务一',
      dueAt: '2026-10-28T10:00:00.000Z',
      reminderAt: '2026-10-27T09:00:00.000Z'
    })
    const secondSubtask = createAttachmentSubtaskService(database).create({
      taskId: task.data.id,
      title: '子任务二',
      dueAt: '2026-10-28T10:00:00.000Z',
      reminderAt: '2026-10-27T09:00:00.000Z'
    })
    if (!firstSubtask.ok || !secondSubtask.ok) throw new Error('子任务应创建成功')
    vi.setSystemTime(new Date('2026-10-27T10:00:00.000Z'))
    const scheduler = createReminderScheduler(database, vi.fn())
    scheduler.start()
    const service = createReminderService(database)
    const result = service.listNotifications()
    if (!result.ok) throw new Error('通知列表应读取成功')

    expect(result.data.map(({ itemId }) => itemId)).toEqual(
      expect.arrayContaining([
        firstItem.data.id,
        secondItem.data.id,
        task.data.id,
        firstSubtask.data.id,
        secondSubtask.data.id
      ])
    )
    expect(result.data).toHaveLength(5)
    scheduler.stop()
  })

  it('通知可逐条标为已读或清除，且清除后调度不会重新生成', () => {
    const first = items.create({
      groupId,
      title: '先查看',
      dueAt: '2026-10-28T10:00:00.000Z',
      reminderAt: '2026-10-27T09:00:00.000Z'
    })
    const second = items.create({
      groupId,
      title: '后清除',
      dueAt: '2026-10-28T11:00:00.000Z',
      reminderAt: '2026-10-27T09:00:00.000Z'
    })
    if (!first.ok || !second.ok) throw new Error('测试事项应创建成功')
    vi.setSystemTime(new Date('2026-10-27T10:00:00.000Z'))
    const scheduler = createReminderScheduler(database, vi.fn())
    scheduler.start()
    const service = createReminderService(database)
    const initial = service.listNotifications()
    if (!initial.ok) throw new Error('通知列表应读取成功')
    const firstNotice = initial.data.find(({ itemId }) => itemId === first.data.id)
    const secondNotice = initial.data.find(({ itemId }) => itemId === second.data.id)
    if (!firstNotice || !secondNotice) throw new Error('两条独立通知都应存在')

    expect(service.getUnreadCount()).toEqual({ ok: true, data: 2 })
    expect(service.markNotificationRead({ id: firstNotice.id })).toEqual({
      ok: true,
      data: undefined
    })
    expect(service.dismissNotification({ id: secondNotice.id })).toEqual({
      ok: true,
      data: undefined
    })
    scheduler.refresh()

    expect(service.getUnreadCount()).toEqual({ ok: true, data: 0 })
    expect(service.listNotifications()).toMatchObject({
      ok: true,
      data: [{ id: firstNotice.id, isRead: true }]
    })
    scheduler.stop()
  })

  it('数据库重启后已清除的通知仍不会被重新生成', () => {
    databaseDirectory = mkdtempSync(join(tmpdir(), 'taskhelper-notifications-'))
    const filename = join(databaseDirectory, 'taskhelper.sqlite')
    database.close()
    database = createAppDatabase(filename)
    const group = createGroupService(database).create({ name: '重启验证' })
    if (!group.ok) throw new Error('测试分组应创建成功')
    groupId = group.data.id
    items = createTemporaryItemService(database)
    const item = items.create({
      groupId,
      title: '重启后不重复',
      dueAt: '2026-10-28T10:00:00.000Z',
      reminderAt: '2026-10-27T09:00:00.000Z'
    })
    if (!item.ok) throw new Error('测试事项应创建成功')
    vi.setSystemTime(new Date('2026-10-27T10:00:00.000Z'))

    const firstRun = createReminderScheduler(database, vi.fn())
    firstRun.start()
    const initial = createReminderService(database).listNotifications()
    if (!initial.ok || initial.data.length !== 1) throw new Error('到期提醒应生成一条通知')
    expect(createReminderService(database).dismissNotification({ id: initial.data[0].id })).toEqual({
      ok: true,
      data: undefined
    })
    firstRun.stop()
    database.close()

    database = createAppDatabase(filename)
    const secondRun = createReminderScheduler(database, vi.fn())
    secondRun.start()

    expect(createReminderService(database).listNotifications()).toEqual({ ok: true, data: [] })
    expect(createReminderService(database).getUnreadCount()).toEqual({ ok: true, data: 0 })
    expect(
      database.prepare('SELECT COUNT(*) AS count FROM reminder_notifications').get()
    ).toEqual({ count: 1 })
    secondRun.stop()
  })

  it('任务完成移除通知后刷新通知列表事件', () => {
    const item = items.create({
      groupId,
      title: '完成后移除',
      dueAt: '2026-10-28T10:00:00.000Z',
      reminderAt: '2026-10-27T11:00:00.000Z'
    })
    if (!item.ok) throw new Error('测试事项应创建成功')
    vi.setSystemTime(new Date('2026-10-27T10:00:00.000Z'))
    const onNotificationsChanged = vi.fn()
    const scheduler = createReminderScheduler(database, onNotificationsChanged)
    scheduler.start()

    items.setCompleted({ id: item.data.id, completed: true })
    scheduler.refresh()

    expect(onNotificationsChanged).toHaveBeenCalledOnce()
    expect(createReminderService(database).listNotifications()).toEqual({ ok: true, data: [] })
    scheduler.stop()
  })
})
