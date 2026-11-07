import { mkdtempSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createAppDatabase } from './database'
import { createGroupService } from './groups'
import { createAttachmentStorageService } from './attachment-storage'
import { createAttachmentWorkflow } from './attachment-workflow'
import { createTemporaryItemService } from './temporary-items'
import { createTagService } from './tags'
import { createQuadrantService } from './quadrants'

describe('附件任务主进程工作流', () => {
  let directory: string | undefined

  afterEach(() => {
    if (directory) rmSync(directory, { recursive: true, force: true })
    directory = undefined
  })

  function fixture(): {
    database: ReturnType<typeof createAppDatabase>
    groupId: string
    rootPath: string
    storage: ReturnType<typeof createAttachmentStorageService>
    workflow: ReturnType<typeof createAttachmentWorkflow>
  } {
    directory = mkdtempSync(join(tmpdir(), 'taskhelper-workflow-'))
    const database = createAppDatabase(join(directory, 'taskhelper.sqlite'))
    const group = createGroupService(database).create({ name: '产品' })
    if (!group.ok) throw new Error('有效分组应创建成功')
    const rootPath = join(directory, '任务资料')
    mkdirSync(rootPath)
    const storage = createAttachmentStorageService(database)
    const workflow = createAttachmentWorkflow(database, storage)
    return { database, groupId: group.data.id, rootPath, storage, workflow }
  }

  it('未配置资料根目录时不创建任务；配置后由主进程创建目录并维护任务子任务', async () => {
    const { database, groupId, rootPath, storage, workflow } = fixture()
    const input = {
      groupId,
      title: '网页改版',
      introduction: '整理页面资料',
      content: '先完成导航结构',
      dueAt: '2026-11-03T10:00:00.000Z',
      reminderAt: null
    }

    expect(await workflow.create(input)).toMatchObject({
      ok: false,
      error: { code: 'ROOT_NOT_SET' }
    })
    expect(workflow.list({ groupId })).toEqual({ ok: true, data: [] })

    await storage.setRootDirectory({ path: rootPath })
    const created = await workflow.create(input)
    expect(created).toMatchObject({
      ok: true,
      data: { groupId, title: '网页改版', folderPath: expect.stringContaining(rootPath) }
    })
    if (!created.ok) throw new Error('配置根目录后附件任务应创建成功')
    const subtask = workflow.subtasks.create({
      taskId: created.data.id,
      title: '完成导航',
      dueAt: '2026-11-02T10:00:00.000Z',
      reminderAt: null
    })
    expect(subtask).toMatchObject({ ok: true, data: { taskId: created.data.id } })
    expect(workflow.get({ id: created.data.id })).toMatchObject({
      ok: true,
      data: { title: '网页改版', folderPath: created.data.folderPath }
    })
    database.close()
  })

  it('将未完成临时事项转换为附件任务并迁移标签与四象限', async () => {
    const { database, groupId, rootPath, storage, workflow } = fixture()
    await storage.setRootDirectory({ path: rootPath })
    const items = createTemporaryItemService(database)
    const tags = createTagService(database)
    const quadrants = createQuadrantService(database)
    const item = items.create({
      groupId,
      title: '研究模型',
      dueAt: '2026-11-12T09:30:00.000Z',
      reminderAt: '2026-11-12T08:30:00.000Z'
    })
    const tag = tags.create({ name: '研究', color: '#368A82' })
    if (!item.ok || !tag.ok) throw new Error('临时事项和标签应创建成功')
    tags.setForTarget({
      targetType: 'temporaryItem',
      targetId: item.data.id,
      tagIds: [tag.data.id]
    })
    quadrants.set({
      targetType: 'temporaryItem',
      targetId: item.data.id,
      quadrant: 'urgentImportant'
    })

    const converted = await workflow.convertTemporaryItem({
      itemId: item.data.id,
      title: '研究模型方案',
      dueAt: '2026-11-13T10:00:00.000Z',
      reminderAt: '2026-11-13T09:00:00.000Z',
      tagIds: [tag.data.id],
      quadrant: 'importantNotUrgent'
    })

    expect(converted).toMatchObject({
      ok: true,
      data: {
        groupId,
        title: '研究模型方案',
        introduction: '',
        content: '',
        dueAt: '2026-11-13T10:00:00.000Z',
        reminderAt: '2026-11-13T09:00:00.000Z',
        folderPath: expect.stringContaining(rootPath)
      }
    })
    expect(items.list({ groupId })).toEqual({ ok: true, data: [] })
    if (!converted.ok) throw new Error('有效事项应转换成功')
    expect(
      tags.listForTarget({ targetType: 'attachmentTask', targetId: converted.data.id })
    ).toMatchObject({
      ok: true,
      data: [{ id: tag.data.id }]
    })
    expect(quadrants.list({ groupId, targetType: 'attachmentTask' })).toMatchObject({
      ok: true,
      data: [{ id: converted.data.id, quadrant: 'importantNotUrgent' }]
    })
    database.close()
  })

  it('资料根目录未配置时转换失败并保留临时事项', async () => {
    const { database, groupId, storage, workflow } = fixture()
    const items = createTemporaryItemService(database)
    const item = items.create({
      groupId,
      title: '整理资料',
      dueAt: '2026-11-12T09:30:00.000Z',
      reminderAt: null
    })
    if (!item.ok) throw new Error('临时事项应创建成功')

    const converted = await workflow.convertTemporaryItem({
      itemId: item.data.id,
      title: item.data.title,
      dueAt: item.data.dueAt,
      reminderAt: item.data.reminderAt,
      tagIds: [],
      quadrant: null
    })

    expect(converted).toMatchObject({ ok: false, error: { code: 'ROOT_NOT_SET' } })
    expect(items.list({ groupId })).toEqual({ ok: true, data: [item.data] })
    expect(workflow.list({ groupId })).toEqual({ ok: true, data: [] })
    await storage.setRootDirectory({ path: join(directory!, 'unused-root') })
    database.close()
  })

  it('拒绝转换已完成的临时事项并保留原记录', async () => {
    const { database, groupId, rootPath, storage, workflow } = fixture()
    await storage.setRootDirectory({ path: rootPath })
    const items = createTemporaryItemService(database)
    const created = items.create({
      groupId,
      title: '已完成事项',
      dueAt: '2026-11-12T09:30:00.000Z',
      reminderAt: null
    })
    if (!created.ok) throw new Error('临时事项应创建成功')
    const completed = items.setCompleted({ id: created.data.id, completed: true })
    if (!completed.ok) throw new Error('临时事项应完成成功')

    const converted = await workflow.convertTemporaryItem({
      itemId: created.data.id,
      title: created.data.title,
      dueAt: created.data.dueAt,
      reminderAt: null,
      tagIds: [],
      quadrant: null
    })

    expect(converted).toMatchObject({ ok: false, error: { code: 'NOT_READY' } })
    expect(items.list({ groupId })).toMatchObject({
      ok: true,
      data: [{ completedAt: expect.any(String) }]
    })
    expect(workflow.list({ groupId })).toEqual({ ok: true, data: [] })
    database.close()
  })

  it('标签迁移失败时回滚附件任务并保留原事项', async () => {
    const { database, groupId, rootPath, storage, workflow } = fixture()
    await storage.setRootDirectory({ path: rootPath })
    const items = createTemporaryItemService(database)
    const item = items.create({
      groupId,
      title: '保留原事项',
      dueAt: '2026-11-12T09:30:00.000Z',
      reminderAt: null
    })
    if (!item.ok) throw new Error('临时事项应创建成功')

    const converted = await workflow.convertTemporaryItem({
      itemId: item.data.id,
      title: '无效标签的附件任务',
      dueAt: item.data.dueAt,
      reminderAt: null,
      tagIds: ['missing-tag'],
      quadrant: null
    })

    expect(converted).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } })
    expect(items.list({ groupId })).toEqual({ ok: true, data: [item.data] })
    expect(workflow.list({ groupId })).toEqual({ ok: true, data: [] })
    expect(readdirSync(rootPath)).toEqual([])
    database.close()
  })

  it('将附件任务顺序调整委托给任务服务', () => {
    const { database, groupId, workflow } = fixture()
    expect(workflow.reorder({ groupId, orderedIds: [] })).toEqual({ ok: true, data: undefined })
    database.close()
  })
})
