import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppDatabase } from './database'
import { createGroupService } from './groups'
import { createTemporaryItemService } from './temporary-items'
import { createAttachmentTaskService } from './attachment-tasks'
import { createAttachmentSubtaskService } from './attachment-subtasks'
import { createCalendarService } from './calendar'

describe('全局月历范围查询', () => {
  let database: Database.Database
  let groupId: string
  let calendar: ReturnType<typeof createCalendarService>

  beforeEach(() => {
    database = createAppDatabase(':memory:')
    const group = createGroupService(database).create({ name: '工作' })
    if (!group.ok) throw new Error('测试分组应创建成功')
    groupId = group.data.id
    calendar = createCalendarService(database)
  })

  afterEach(() => database.close())

  it('返回范围内临时事项、附件任务和按自身截止时间排列的子任务', () => {
    const items = createTemporaryItemService(database)
    const temporary = items.create({
      groupId,
      title: '临时事项',
      dueAt: '2026-10-01T00:00:00.000Z',
      reminderAt: null
    })
    if (!temporary.ok) throw new Error('临时事项应创建成功')
    items.setCompleted({ id: temporary.data.id, completed: true })

    const tasks = createAttachmentTaskService(database)
    const task = tasks.create({
      id: 'archived-task',
      groupId,
      title: '归档任务',
      introduction: '',
      content: '',
      dueAt: '2026-10-02T10:00:00.000Z',
      reminderAt: null,
      folderPath: '/tmp/calendar-archived'
    })
    if (!task.ok) throw new Error('附件任务应创建成功')
    const subtask = createAttachmentSubtaskService(database).create({
      taskId: task.data.id,
      title: '按日期显示的子任务',
      dueAt: '2026-10-03T11:00:00.000Z',
      reminderAt: null
    })
    if (!subtask.ok) throw new Error('子任务应创建成功')
    createAttachmentSubtaskService(database).setCompleted({ id: subtask.data.id, completed: true })
    tasks.setCompleted({ id: task.data.id, completed: true })
    tasks.archive({ id: task.data.id })

    const result = calendar.list({ startAt: '2026-10-01T00:00:00.000Z', endAt: '2026-11-01T00:00:00.000Z' })

    expect(result).toMatchObject({
      ok: true,
      data: [
        { id: temporary.data.id, kind: 'temporaryItem', completedAt: expect.any(String), archivedAt: null },
        { id: task.data.id, kind: 'attachmentTask', completedAt: expect.any(String), archivedAt: expect.any(String) },
        {
          id: subtask.data.id,
          kind: 'subtask',
          title: '按日期显示的子任务',
          groupId,
          groupName: '工作',
          dueAt: '2026-10-03T11:00:00.000Z',
          completedAt: expect.any(String),
          archivedAt: expect.any(String),
          parentTaskId: task.data.id,
          parentTaskTitle: '归档任务'
        }
      ]
    })
  })

  it('按实际时间比较偏移时间并使用左闭右开范围', () => {
    const item = createTemporaryItemService(database).create({
      groupId,
      title: '边界事项',
      dueAt: '2026-10-31T23:30:00-02:00',
      reminderAt: null
    })
    if (!item.ok) throw new Error('临时事项应创建成功')

    expect(calendar.list({ startAt: '2026-11-01T01:30:00.000Z', endAt: '2026-11-02T00:00:00.000Z' })).toMatchObject({
      ok: true,
      data: [{ id: item.data.id }]
    })
    expect(calendar.list({ startAt: '2026-11-01T01:00:00.000Z', endAt: '2026-11-01T01:30:00.000Z' })).toMatchObject({
      ok: true,
      data: []
    })
  })

  it('拒绝无效或逆序时间范围', () => {
    expect(calendar.list({ startAt: '今天', endAt: '明天' })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
    expect(calendar.list({ startAt: '2026-11-02T00:00:00Z', endAt: '2026-11-01T00:00:00Z' })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
  })
})
