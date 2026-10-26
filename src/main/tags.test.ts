import { afterEach, describe, expect, it } from 'vitest'
import { createAppDatabase } from './database'
import { createGroupService } from './groups'
import { createAttachmentWorkflow } from './attachment-workflow'
import { createTagService } from './tags'

describe('全局标签服务', () => {
  const database = createAppDatabase(':memory:')
  afterEach(() => {
    database.exec(
      'DELETE FROM attachment_task_tags; DELETE FROM tags; DELETE FROM attachment_tasks; DELETE FROM groups;'
    )
  })

  it('创建、改名和删除标签时保持任务与关联数据规则', async () => {
    const group = createGroupService(database).create({ name: '工作' })
    if (!group.ok) throw new Error('分组应创建成功')
    const workflow = createAttachmentWorkflow(database, {
      createTaskDirectory: async () => ({ ok: true, data: { folderPath: '/tmp/tag-task' } }),
      discardEmptyTaskDirectory: async () => undefined
    } as never)
    const task = await workflow.create({
      groupId: group.data.id,
      title: '季度复盘',
      introduction: '',
      content: '',
      dueAt: '2026-11-03T10:00:00.000Z',
      reminderAt: null
    })
    if (!task.ok) throw new Error('附件任务应创建成功')
    const tags = createTagService(database)
    const tag = tags.create({ name: '紧急', color: '#e45858' })
    if (!tag.ok) throw new Error('标签应创建成功')

    expect(tags.setForTask({ taskId: task.data.id, tagIds: [tag.data.id] })).toMatchObject({
      ok: true,
      data: [{ id: tag.data.id, name: '紧急', color: '#E45858' }]
    })
    expect(tags.rename({ id: tag.data.id, name: '优先' })).toMatchObject({
      ok: true,
      data: { name: '优先' }
    })
    expect(tags.listForTask({ taskId: task.data.id })).toMatchObject({
      ok: true,
      data: [{ id: tag.data.id, name: '优先' }]
    })
    expect(tags.delete({ id: tag.data.id })).toEqual({ ok: true, data: undefined })
    expect(tags.listForTask({ taskId: task.data.id })).toEqual({ ok: true, data: [] })
    expect(workflow.get({ id: task.data.id })).toMatchObject({
      ok: true,
      data: { title: '季度复盘' }
    })
  })

  it('拒绝重复名称、无效颜色和未定义任务的关联', () => {
    const group = createGroupService(database).create({ name: '颜色检查' })
    if (!group.ok) throw new Error('分组应创建成功')
    const tags = createTagService(database)
    const first = tags.create({ name: '客户', color: '#368A82' })
    if (!first.ok) throw new Error('标签应创建成功')

    expect(tags.create({ name: ' 客户 ', color: '#368A82' })).toMatchObject({
      ok: false,
      error: { code: 'CONFLICT' }
    })
    expect(tags.create({ name: '无效颜色', color: 'blue' })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
    expect(tags.setForTask({ taskId: 'missing', tagIds: [first.data.id] })).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND' }
    })
  })
})
