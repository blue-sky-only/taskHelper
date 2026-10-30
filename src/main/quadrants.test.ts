import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppDatabase } from './database'
import { createGroupService } from './groups'
import { createTemporaryItemService } from './temporary-items'
import { createAttachmentTaskService } from './attachment-tasks'
import { createAttachmentSubtaskService } from './attachment-subtasks'
import { createTagService } from './tags'
import { createQuadrantService } from './quadrants'

describe('四象限任务查询与分类', () => {
  let database: Database.Database
  let groupId: string

  beforeEach(() => {
    database = createAppDatabase(':memory:')
    const group = createGroupService(database).create({ name: '工作' })
    if (!group.ok) throw new Error('测试分组应创建成功')
    groupId = group.data.id
  })

  afterEach(() => database.close())

  it('汇总三类已分类未完成任务并排除未分类、已完成和已归档对象', () => {
    const items = createTemporaryItemService(database)
    const item = items.create({
      groupId,
      title: '临时事项',
      dueAt: '2026-11-03T09:00:00.000Z',
      reminderAt: null
    })
    const unclassified = items.create({
      groupId,
      title: '尚未分类',
      dueAt: '2026-11-04T09:00:00.000Z',
      reminderAt: null
    })
    const completed = items.create({
      groupId,
      title: '已完成事项',
      dueAt: '2026-11-05T09:00:00.000Z',
      reminderAt: null
    })
    if (!item.ok || !unclassified.ok || !completed.ok) throw new Error('事项应创建成功')
    const attachmentTasks = createAttachmentTaskService(database)
    const task = attachmentTasks.create({
      groupId,
      title: '附件任务',
      introduction: '',
      content: '',
      dueAt: '2026-11-02T09:00:00.000Z',
      reminderAt: null,
      folderPath: '/tmp/quadrant-active'
    })
    const archived = attachmentTasks.create({
      groupId,
      title: '已归档附件任务',
      introduction: '',
      content: '',
      dueAt: '2026-11-06T09:00:00.000Z',
      reminderAt: null,
      folderPath: '/tmp/quadrant-archived'
    })
    if (!task.ok || !archived.ok) throw new Error('附件任务应创建成功')
    const subtasks = createAttachmentSubtaskService(database)
    const subtask = subtasks.create({
      taskId: task.data.id,
      title: '子任务',
      dueAt: '2026-11-01T09:00:00.000Z',
      reminderAt: null
    })
    const archivedSubtask = subtasks.create({
      taskId: archived.data.id,
      title: '已归档主任务的子任务',
      dueAt: '2026-11-07T09:00:00.000Z',
      reminderAt: null
    })
    if (!subtask.ok || !archivedSubtask.ok) throw new Error('子任务应创建成功')
    const quadrants = createQuadrantService(database)
    quadrants.set({
      targetType: 'temporaryItem',
      targetId: item.data.id,
      quadrant: 'urgentImportant'
    })
    quadrants.set({
      targetType: 'temporaryItem',
      targetId: completed.data.id,
      quadrant: 'importantNotUrgent'
    })
    quadrants.set({
      targetType: 'attachmentTask',
      targetId: task.data.id,
      quadrant: 'importantNotUrgent'
    })
    quadrants.set({
      targetType: 'attachmentTask',
      targetId: archived.data.id,
      quadrant: 'notImportantNotUrgent'
    })
    quadrants.set({
      targetType: 'subtask',
      targetId: subtask.data.id,
      quadrant: 'notImportantUrgent'
    })
    quadrants.set({
      targetType: 'subtask',
      targetId: archivedSubtask.data.id,
      quadrant: 'notImportantNotUrgent'
    })
    items.setCompleted({ id: completed.data.id, completed: true })
    subtasks.setCompleted({ id: archivedSubtask.data.id, completed: true })
    attachmentTasks.setCompleted({ id: archived.data.id, completed: true })
    attachmentTasks.archive({ id: archived.data.id })

    expect(quadrants.list()).toMatchObject({
      ok: true,
      data: expect.arrayContaining([
        expect.objectContaining({
          id: item.data.id,
          targetType: 'temporaryItem',
          groupId,
          groupName: '工作',
          title: '临时事项',
          quadrant: 'urgentImportant',
          completedAt: null,
          tags: []
        }),
        expect.objectContaining({
          id: task.data.id,
          targetType: 'attachmentTask',
          title: '附件任务',
          quadrant: 'importantNotUrgent'
        }),
        expect.objectContaining({
          id: subtask.data.id,
          targetType: 'subtask',
          title: '子任务',
          quadrant: 'notImportantUrgent',
          parentTaskId: task.data.id,
          parentTaskTitle: '附件任务'
        })
      ])
    })
    expect(quadrants.list()).toMatchObject({
      ok: true,
      data: expect.not.arrayContaining([
        expect.objectContaining({ id: unclassified.data.id }),
        expect.objectContaining({ id: completed.data.id }),
        expect.objectContaining({ id: archived.data.id }),
        expect.objectContaining({ id: archivedSubtask.data.id })
      ])
    })
  })

  it('按分组、任务类型和自定义分类标签筛选看板任务', () => {
    const item = createTemporaryItemService(database).create({
      groupId,
      title: '分类候选',
      dueAt: '2026-11-03T09:00:00.000Z',
      reminderAt: null
    })
    if (!item.ok) throw new Error('事项应创建成功')
    const quadrants = createQuadrantService(database)
    quadrants.set({
      targetType: 'temporaryItem',
      targetId: item.data.id,
      quadrant: 'urgentImportant'
    })
    const tags = createTagService(database)
    const label = tags.create({ name: '已分配', color: '#368A82' })
    if (!label.ok) throw new Error('分类标签应创建成功')
    tags.setForTarget({
      targetType: 'temporaryItem',
      targetId: item.data.id,
      tagIds: [label.data.id]
    })

    expect(
      quadrants.list({ groupId, targetType: 'temporaryItem', tagId: label.data.id })
    ).toMatchObject({
      ok: true,
      data: [{ id: item.data.id, tags: [{ id: label.data.id, name: '已分配' }] }]
    })
    expect(quadrants.list({ targetType: 'subtask' })).toEqual({ ok: true, data: [] })
    expect(quadrants.list({ targetType: 'toString' as never })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
    expect(quadrants.list({ tagId: 'missing-tag' })).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND' }
    })
  })

  it('统一查询按固定象限顺序返回结果', () => {
    const items = createTemporaryItemService(database)
    const first = items.create({
      groupId,
      title: '不紧急',
      dueAt: '2026-11-03T09:00:00.000Z',
      reminderAt: null
    })
    const second = items.create({
      groupId,
      title: '紧急',
      dueAt: '2026-11-04T09:00:00.000Z',
      reminderAt: null
    })
    if (!first.ok || !second.ok) throw new Error('事项应创建成功')
    const service = createQuadrantService(database)
    service.set({
      targetType: 'temporaryItem',
      targetId: first.data.id,
      quadrant: 'notImportantNotUrgent'
    })
    service.set({
      targetType: 'temporaryItem',
      targetId: second.data.id,
      quadrant: 'urgentImportant'
    })
    const result = service.list()
    expect(result.ok && result.data.map(({ quadrant }) => quadrant)).toEqual([
      'urgentImportant',
      'notImportantNotUrgent'
    ])
  })

  it('允许右键操作清除象限，但拒绝非法象限或更改已完成任务', () => {
    const item = createTemporaryItemService(database).create({
      groupId,
      title: '需要分类',
      dueAt: '2026-11-03T09:00:00.000Z',
      reminderAt: null
    })
    if (!item.ok) throw new Error('事项应创建成功')
    const quadrants = createQuadrantService(database)

    expect(
      quadrants.set({
        targetType: 'temporaryItem',
        targetId: item.data.id,
        quadrant: 'urgentImportant'
      })
    ).toEqual({ ok: true, data: undefined })
    expect(
      quadrants.set({ targetType: 'temporaryItem', targetId: item.data.id, quadrant: null })
    ).toEqual({ ok: true, data: undefined })
    expect(
      database.prepare('SELECT quadrant FROM temporary_items WHERE id = ?').get(item.data.id)
    ).toEqual({ quadrant: null })
    expect(
      quadrants.set({
        targetType: 'temporaryItem',
        targetId: item.data.id,
        quadrant: 'custom' as never
      })
    ).toMatchObject({ ok: false, error: { code: 'VALIDATION' } })
    createTemporaryItemService(database).setCompleted({ id: item.data.id, completed: true })
    expect(
      quadrants.set({
        targetType: 'temporaryItem',
        targetId: item.data.id,
        quadrant: 'importantNotUrgent'
      })
    ).toMatchObject({ ok: false, error: { code: 'CONFLICT' } })
  })
})
